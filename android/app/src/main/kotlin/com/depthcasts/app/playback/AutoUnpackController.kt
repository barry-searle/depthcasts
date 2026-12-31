package com.depthcasts.app.playback

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.ToneGenerator
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.media3.common.Player
import com.depthcasts.app.auth.SessionPersistence
import com.depthcasts.app.model.UnpackMessage
import com.depthcasts.app.network.DepthcastsApiClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File
import java.util.Locale

/**
 * Self-contained headless voice Unpack session controller owned by [PlaybackService].
 *
 * Enables tapping "Unpack" directly on Android Auto (or double-tapping Pixel Buds with the phone
 * locked in a pocket) without requiring [MainActivity] to be open or unlocked:
 *   1. Pauses the podcast and plays a media-routed confirmation chime.
 *   2. Captures the driver's spoken question via [SpeechRecognizer] (standard with on-device fallback).
 *   3. Streams Gemini's grounded answer from `/api/unpack` using the persisted 30-day Bearer token.
 *   4. Speaks the answer over car speakers via `/api/tts` with `USAGE_MEDIA` / `CONTENT_TYPE_SPEECH`.
 *   5. Automatically resumes the podcast (with a 3s context rewind) when finished.
 */
class AutoUnpackController(
  private val context: Context,
  private val serviceScope: CoroutineScope,
  private val onStateChanged: (State) -> Unit,
) {
  enum class State {
    IDLE,
    LISTENING,
    THINKING,
    SPEAKING,
  }

  companion object {
    private const val TAG = "AutoUnpackController"
    private const val LISTEN_TIMEOUT_MS = 12_000L
    private const val RESUME_REWIND_MS = 3_000L
    private const val MAX_HISTORY_TURNS = 8
  }

  private val mainHandler = Handler(Looper.getMainLooper())
  private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  private val ttsAudioAttributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_MEDIA)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

  @Volatile
  var state: State = State.IDLE
    private set

  val isActive: Boolean
    get() = state != State.IDLE

  private var recognizer: SpeechRecognizer? = null
  private var activePlayer: Player? = null
  private var wasPlayingBeforeUnpack: Boolean = false
  private var activeEpisodeId: String? = null
  private var activeTimestampMs: Long = 0L
  private var latestPartialTranscript: String = ""
  private var triedFallbackRecognizer: Boolean = false
  private var useOnDeviceRecognizer: Boolean = false

  private var sessionGeneration: Long = 0L
  private var unpackJob: Job? = null
  private var listenTimeoutRunnable: Runnable? = null
  private var ttsPlayer: MediaPlayer? = null
  private var ttsTempFile: File? = null
  private var ttsAudioFocusRequest: AudioFocusRequest? = null

  private var historyEpisodeId: String? = null
  private val history: MutableList<UnpackMessage> = mutableListOf()

  private fun setState(next: State) {
    if (state == next) return
    state = next
    mainHandler.post { onStateChanged(next) }
  }

  /**
   * Handles tapping the "Unpack" button on Android Auto or double-tapping a headset button while
   * the phone UI is not in the foreground.
   */
  fun onUnpackPressed(player: Player) {
    mainHandler.post {
      if (state != State.IDLE) {
        Log.i(TAG, "Unpack tapped again while in $state — cancelling and resuming podcast")
        cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
        return@post
      }

      val episodeId = player.currentMediaItem?.mediaId
        ?.takeIf { it.isNotBlank() }
        ?: AutoMediaLibrary.getResumptionPlaylist().firstOrNull()?.mediaId

      if (episodeId.isNullOrBlank()) {
        Log.w(TAG, "Cannot start Auto Unpack: no active episode loaded")
        playCueTone(ToneGenerator.TONE_PROP_NACK, 180)
        return@post
      }

      val hasMic = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.RECORD_AUDIO,
      ) == PackageManager.PERMISSION_GRANTED
      if (!hasMic) {
        Log.w(TAG, "Cannot start Auto Unpack: RECORD_AUDIO permission not granted")
        playCueTone(ToneGenerator.TONE_PROP_NACK, 200)
        return@post
      }

      val prefs = context.getSharedPreferences(PlaybackService.PREFS_NAME, Context.MODE_PRIVATE)
      val session = SessionPersistence.load(prefs)
      if (session == null) {
        Log.w(TAG, "Cannot start Auto Unpack: user session not signed in")
        playCueTone(ToneGenerator.TONE_PROP_NACK, 200)
        return@post
      }

      sessionGeneration += 1
      val gen = sessionGeneration
      activePlayer = player
      activeEpisodeId = episodeId
      activeTimestampMs = player.currentPosition.coerceAtLeast(0L)
      wasPlayingBeforeUnpack = player.playWhenReady || player.isPlaying
      latestPartialTranscript = ""
      triedFallbackRecognizer = false
      useOnDeviceRecognizer = !SpeechRecognizer.isRecognitionAvailable(context) &&
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

      if (historyEpisodeId != episodeId) {
        historyEpisodeId = episodeId
        history.clear()
      }

      player.pause()
      setState(State.LISTENING)
      playCueTone(ToneGenerator.TONE_PROP_ACK, 140)

      // Brief delay after chime so the beep does not bleed into the microphone
      mainHandler.postDelayed({
        if (sessionGeneration == gen && state == State.LISTENING) {
          startListeningInternal(gen)
        }
      }, 220L)
    }
  }

  /**
   * Called if the user explicitly presses Play on Android Auto while Unpack is active.
   */
  fun onExternalPlayRequested() {
    if (state == State.IDLE) return
    mainHandler.post {
      if (state == State.IDLE) return@post
      Log.i(TAG, "External play requested while in $state — cancelling Auto Unpack")
      cancelAndFinish(resumePodcast = false)
    }
  }

  fun release() {
    mainHandler.post {
      cancelInternal()
      setState(State.IDLE)
    }
  }

  private fun cancelAndFinish(resumePodcast: Boolean) {
    val playerToResume = activePlayer
    val resumePos = (activeTimestampMs - RESUME_REWIND_MS).coerceAtLeast(0L)
    cancelInternal()
    setState(State.IDLE)
    if (resumePodcast && playerToResume != null) {
      runCatching {
        if (playerToResume.mediaItemCount > 0) {
          playerToResume.seekTo(resumePos)
          playerToResume.playWhenReady = true
          playerToResume.play()
        }
      }
    }
  }

  private fun cancelInternal() {
    sessionGeneration += 1
    listenTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
    listenTimeoutRunnable = null
    unpackJob?.cancel()
    unpackJob = null
    destroyRecognizer()
    stopTtsPlayback()
  }

  private fun destroyRecognizer() {
    runCatching {
      recognizer?.stopListening()
      recognizer?.cancel()
      recognizer?.destroy()
    }
    recognizer = null
  }

  private fun startListeningInternal(gen: Long) {
    if (sessionGeneration != gen) return
    destroyRecognizer()

    val created = runCatching {
      if (useOnDeviceRecognizer &&
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
      ) {
        SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
      } else {
        SpeechRecognizer.createSpeechRecognizer(context)
      }
    }.getOrNull()

    if (created == null) {
      Log.e(TAG, "SpeechRecognizer failed to initialize")
      playCueTone(ToneGenerator.TONE_PROP_NACK, 180)
      cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
      return
    }

    recognizer = created
    created.setRecognitionListener(object : RecognitionListener {
      override fun onReadyForSpeech(params: Bundle?) {
        Log.i(TAG, "Auto Unpack ready for speech (onDevice=$useOnDeviceRecognizer)")
      }

      override fun onBeginningOfSpeech() {}
      override fun onRmsChanged(rmsdB: Float) {}
      override fun onBufferReceived(buffer: ByteArray?) {}
      override fun onEndOfSpeech() {}
      override fun onEvent(eventType: Int, params: Bundle?) {}

      override fun onPartialResults(partialResults: Bundle?) {
        if (sessionGeneration != gen) return
        val text = partialResults
          ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
          ?.firstOrNull()
          ?.trim()
          .orEmpty()
        if (text.isNotEmpty()) {
          latestPartialTranscript = text
        }
      }

      override fun onResults(results: Bundle?) {
        if (sessionGeneration != gen) return
        listenTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
        listenTimeoutRunnable = null
        val spoken = results
          ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
          ?.firstOrNull()
          ?.trim()
          .orEmpty()
          .ifBlank { latestPartialTranscript }
        destroyRecognizer()

        if (spoken.isBlank()) {
          Log.i(TAG, "Auto Unpack heard empty transcript — resuming podcast")
          playCueTone(ToneGenerator.TONE_PROP_NACK, 150)
          cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
          return
        }

        Log.i(TAG, "Auto Unpack heard question: \"$spoken\"")
        submitQuestionAndSpeak(gen, spoken)
      }

      override fun onError(error: Int) {
        if (sessionGeneration != gen) return
        listenTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
        listenTimeoutRunnable = null
        Log.w(TAG, "Auto Unpack SpeechRecognizer error=$error (onDevice=$useOnDeviceRecognizer)")

        // If we already captured partial speech before timeout/no-match, use it!
        if (latestPartialTranscript.isNotBlank() &&
          (error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ||
            error == SpeechRecognizer.ERROR_NO_MATCH)
        ) {
          val question = latestPartialTranscript
          destroyRecognizer()
          submitQuestionAndSpeak(gen, question)
          return
        }

        // Try fallback recognizer once on client/service/language error
        if (!triedFallbackRecognizer &&
          error != SpeechRecognizer.ERROR_NO_MATCH &&
          error != SpeechRecognizer.ERROR_SPEECH_TIMEOUT &&
          error != SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS
        ) {
          val canTryAlt = if (useOnDeviceRecognizer) {
            SpeechRecognizer.isRecognitionAvailable(context)
          } else {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
              SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
          }
          if (canTryAlt) {
            triedFallbackRecognizer = true
            useOnDeviceRecognizer = !useOnDeviceRecognizer
            startListeningInternal(gen)
            return
          }
        }

        destroyRecognizer()
        playCueTone(ToneGenerator.TONE_PROP_NACK, 160)
        cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
      }
    })

    val languageTag = Locale.getDefault().toLanguageTag().ifBlank { "en-US" }
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, languageTag)
      putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
      putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1600L)
      putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1300L)
      if (useOnDeviceRecognizer) {
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      }
    }

    val timeout = Runnable {
      if (sessionGeneration != gen || state != State.LISTENING) return@Runnable
      val fallbackQuestion = latestPartialTranscript
      destroyRecognizer()
      if (fallbackQuestion.isNotBlank()) {
        submitQuestionAndSpeak(gen, fallbackQuestion)
      } else {
        Log.i(TAG, "Auto Unpack listen timeout — resuming podcast")
        playCueTone(ToneGenerator.TONE_PROP_NACK, 150)
        cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
      }
    }
    listenTimeoutRunnable = timeout
    mainHandler.postDelayed(timeout, LISTEN_TIMEOUT_MS)

    runCatching { created.startListening(intent) }
      .onFailure { err ->
        Log.e(TAG, "Failed to start SpeechRecognizer", err)
        mainHandler.removeCallbacks(timeout)
        listenTimeoutRunnable = null
        destroyRecognizer()
        playCueTone(ToneGenerator.TONE_PROP_NACK, 180)
        cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
      }
  }

  private fun submitQuestionAndSpeak(gen: Long, question: String) {
    val episodeId = activeEpisodeId ?: return
    val timestampMs = activeTimestampMs
    setState(State.THINKING)
    playCueTone(ToneGenerator.TONE_PROP_BEEP, 90, volume = 50)

    unpackJob?.cancel()
    unpackJob = serviceScope.launch {
      val prefs = context.getSharedPreferences(PlaybackService.PREFS_NAME, Context.MODE_PRIVATE)
      val session = SessionPersistence.load(prefs)
      if (session == null) {
        mainHandler.post {
          if (sessionGeneration == gen) {
            playCueTone(ToneGenerator.TONE_PROP_NACK, 180)
            cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
          }
        }
        return@launch
      }

      val api = DepthcastsApiClient().apply { sessionToken = session.token }
      val replyBuilder = StringBuilder()

      val streamResult = runCatching {
        api.streamUnpack(
          episodeId = episodeId,
          currentTimestampMs = timestampMs,
          userMessage = question,
          history = history.toList(),
        ).collect { delta ->
          if (isActive && sessionGeneration == gen) {
            replyBuilder.append(delta)
          }
        }
      }

      if (!isActive || sessionGeneration != gen) return@launch

      val reply = replyBuilder.toString().trim()
      if (streamResult.isFailure || reply.isEmpty()) {
        Log.w(TAG, "Auto Unpack API failed: ${streamResult.exceptionOrNull()?.message}")
        mainHandler.post {
          if (sessionGeneration == gen) {
            playCueTone(ToneGenerator.TONE_PROP_NACK, 200)
            cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
          }
        }
        return@launch
      }

      // Preserve short conversation context for follow-up questions in the car
      history.add(UnpackMessage(role = "user", content = question, timestampMs = timestampMs))
      history.add(UnpackMessage(role = "assistant", content = reply, timestampMs = timestampMs))
      while (history.size > MAX_HISTORY_TURNS * 2) {
        history.removeAt(0)
      }

      val audioBytes = runCatching { api.synthesizeSpeech(reply) }.getOrNull()
      if (!isActive || sessionGeneration != gen) return@launch

      if (audioBytes == null || audioBytes.isEmpty()) {
        Log.w(TAG, "Auto Unpack TTS returned empty audio")
        mainHandler.post {
          if (sessionGeneration == gen) {
            playCueTone(ToneGenerator.TONE_PROP_NACK, 180)
            cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
          }
        }
        return@launch
      }

      prepareCarMediaRoute()
      if (!isActive || sessionGeneration != gen) return@launch

      playTtsAudio(gen, audioBytes)
    }
  }

  private suspend fun prepareCarMediaRoute() {
    val am = audioManager ?: return
    runCatching {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val commType = am.communicationDevice?.type
        if (commType == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
          commType == AudioDeviceInfo.TYPE_BLE_HEADSET
        ) {
          am.clearCommunicationDevice()
        }
      } else {
        @Suppress("DEPRECATION")
        if (am.isBluetoothScoOn) {
          am.stopBluetoothSco()
          am.isBluetoothScoOn = false
        }
      }
    }

    var waited = 0
    while (am.mode != AudioManager.MODE_NORMAL && waited < 12) {
      delay(100L)
      waited += 1
    }

    val hasBluetoothOutput = runCatching {
      am.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { dev ->
        dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
          dev.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
          dev.type == AudioDeviceInfo.TYPE_BLE_SPEAKER
      }
    }.getOrDefault(false)
    if (hasBluetoothOutput) {
      delay(350L)
    }
  }

  private fun playTtsAudio(gen: Long, bytes: ByteArray) {
    val tmp = File.createTempFile("depthcasts_auto_tts_", ".mp3", context.cacheDir)
    tmp.writeBytes(bytes)

    mainHandler.post {
      if (sessionGeneration != gen) {
        runCatching { tmp.delete() }
        return@post
      }

      stopTtsPlayback()
      setState(State.SPEAKING)
      requestTtsAudioFocus(gen)

      val mp = MediaPlayer()
      ttsPlayer = mp
      ttsTempFile = tmp

      runCatching {
        mp.setAudioAttributes(ttsAudioAttributes)
        mp.setDataSource(tmp.absolutePath)
        mp.setOnCompletionListener {
          if (sessionGeneration == gen) {
            Log.i(TAG, "Auto Unpack TTS finished — resuming podcast")
            cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
          }
        }
        mp.setOnErrorListener { _, what, extra ->
          Log.w(TAG, "Auto Unpack MediaPlayer error what=$what extra=$extra")
          if (sessionGeneration == gen) {
            cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
          }
          true
        }
        mp.prepare()
        mp.start()
      }.onFailure { err ->
        Log.e(TAG, "Failed to play Auto Unpack TTS", err)
        if (sessionGeneration == gen) {
          cancelAndFinish(resumePodcast = wasPlayingBeforeUnpack)
        }
      }
    }
  }

  private fun requestTtsAudioFocus(gen: Long) {
    val am = audioManager ?: return
    abandonTtsAudioFocus()
    val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      .setAudioAttributes(ttsAudioAttributes)
      .setWillPauseWhenDucked(false)
      .setAcceptsDelayedFocusGain(false)
      .setOnAudioFocusChangeListener { focusChange ->
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS && sessionGeneration == gen) {
          mainHandler.post { cancelAndFinish(resumePodcast = false) }
        }
      }
      .build()
    ttsAudioFocusRequest = req
    runCatching { am.requestAudioFocus(req) }
  }

  private fun abandonTtsAudioFocus() {
    val req = ttsAudioFocusRequest ?: return
    ttsAudioFocusRequest = null
    runCatching { audioManager?.abandonAudioFocusRequest(req) }
  }

  private fun stopTtsPlayback() {
    runCatching {
      ttsPlayer?.stop()
      ttsPlayer?.release()
    }
    ttsPlayer = null
    runCatching { ttsTempFile?.delete() }
    ttsTempFile = null
    abandonTtsAudioFocus()
  }

  private fun playCueTone(toneType: Int, durationMs: Int, volume: Int = 75) {
    runCatching {
      val tone = ToneGenerator(AudioManager.STREAM_MUSIC, volume)
      tone.startTone(toneType, durationMs)
      mainHandler.postDelayed({ runCatching { tone.release() } }, durationMs + 100L)
    }
  }
}
