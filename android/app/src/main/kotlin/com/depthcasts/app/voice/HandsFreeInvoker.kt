package com.depthcasts.app.voice

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat
import java.util.Locale

data class WakePhraseMatch(
  val matchedPhrase: String,
  val trailingQuestion: String?,
)

/**
 * Pure Kotlin matcher for Depthcasts wake phrases, resilient to common Android STT
 * phonetic misspellings of "Depthcast" (e.g., "death cast", "def cast", "deep cast").
 */
object WakePhraseMatcher {
  private val wakePatterns: List<Regex> = listOf(
    // "Depthcast unpack" and phonetic STT variants
    Regex(
      """\b(?:depth|death|def|deaf|dep|deb|deep|dev|step|desk)\s*casts?(?:\s+(?:please|now))?\s+(?:un\s*pack|on\s*pack|and\s*pack|in\s*pack|unpacks?)\b""",
      RegexOption.IGNORE_CASE,
    ),
    // "Hey Depthcast" / "OK Depthcast" and phonetic STT variants
    Regex(
      """\b(?:hey|ok|okay)\s+(?:depth|death|def|deaf|dep|deb|deep|dev|step)\s*casts?\b""",
      RegexOption.IGNORE_CASE,
    ),
    // "Unpack Depthcast" / "Depthcast pause"
    Regex(
      """\bun\s*pack\s+(?:depth|death|def|deaf|deep)\s*casts?\b""",
      RegexOption.IGNORE_CASE,
    ),
  )

  fun match(candidates: List<String>?): WakePhraseMatch? {
    if (candidates.isNullOrEmpty()) return null
    for (raw in candidates) {
      val trimmed = raw.trim()
      if (trimmed.isEmpty()) continue
      for (pattern in wakePatterns) {
        val hit = pattern.find(trimmed)
        if (hit != null) {
          val after = trimmed
            .substring((hit.range.last + 1).coerceAtMost(trimmed.length))
            .trimStart(' ', ',', '.', ':', ';', '-', '?', '!')
            .trim()
          return WakePhraseMatch(
            matchedPhrase = hit.value,
            trailingQuestion = after.ifBlank { null },
          )
        }
      }
    }
    return null
  }
}

/**
 * Hands-free keyword invoker for Android.
 *
 * Prefers Android's on-device SpeechRecognizer (API 31+) so it does not steal media audio focus,
 * automatically falls back to the standard SpeechRecognizer if on-device recognition is
 * unavailable or returns a language/client error, recreates the recognizer after fatal errors,
 * and uses [WakePhraseMatcher] for resilient detection of "Depthcast unpack" / "Hey Depthcast".
 */
class HandsFreeInvoker(
  private val context: Context,
  private val onStatusChanged: (String) -> Unit,
  private val onTrigger: (trailingQuestion: String?) -> Unit,
) {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var active = false
  private var restartScheduled = false
  private var useOnDevice = true
  private var consecutiveErrors = 0

  fun start() {
    mainHandler.post {
      if (active) return@post
      val hasMic = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.RECORD_AUDIO,
      ) == PackageManager.PERMISSION_GRANTED
      if (!hasMic) {
        onStatusChanged("Microphone permission required")
        return@post
      }

      val onDeviceAvailable = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
      val standardAvailable = SpeechRecognizer.isRecognitionAvailable(context)
      if (!onDeviceAvailable && !standardAvailable) {
        onStatusChanged("Speech recognition unavailable on this device")
        return@post
      }

      useOnDevice = onDeviceAvailable
      consecutiveErrors = 0
      active = true
      onStatusChanged(listeningStatusLabel())
      ensureRecognizer()
      beginListening()
    }
  }

  fun stop() {
    mainHandler.post {
      active = false
      restartScheduled = false
      mainHandler.removeCallbacksAndMessages(null)
      destroyRecognizer()
      onStatusChanged("Standby")
    }
  }

  private fun listeningStatusLabel(): String =
    if (useOnDevice) {
      "Listening for \"Depthcast unpack\" (on-device)…"
    } else {
      "Listening for \"Depthcast unpack\"…"
    }

  private fun destroyRecognizer() {
    runCatching {
      recognizer?.stopListening()
      recognizer?.cancel()
      recognizer?.destroy()
    }
    recognizer = null
  }

  private fun ensureRecognizer() {
    if (recognizer != null) return
    recognizer = runCatching {
      if (useOnDevice &&
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
      ) {
        SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
      } else {
        useOnDevice = false
        SpeechRecognizer.createSpeechRecognizer(context)
      }
    }.getOrElse {
      useOnDevice = false
      runCatching { SpeechRecognizer.createSpeechRecognizer(context) }.getOrNull()
    }
    recognizer?.setRecognitionListener(listener)
  }

  private fun beginListening() {
    if (!active) return
    ensureRecognizer()
    val currentRecognizer = recognizer
    if (currentRecognizer == null) {
      active = false
      onStatusChanged("Speech recognizer failed to initialize")
      return
    }

    val languageTag = Locale.getDefault().toLanguageTag().ifBlank { "en-US" }
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, languageTag)
      putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
      putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
      putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
      if (useOnDevice) {
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      }
    }

    runCatching { currentRecognizer.startListening(intent) }
      .onFailure {
        destroyRecognizer()
        scheduleRestart(1000L)
      }
  }

  private fun scheduleRestart(delayMs: Long = 350L) {
    if (!active || restartScheduled) return
    restartScheduled = true
    mainHandler.postDelayed({
      restartScheduled = false
      if (active) {
        beginListening()
      }
    }, delayMs)
  }

  private fun inspectCandidates(candidates: List<String>?): Boolean {
    if (!active) return false
    val match = WakePhraseMatcher.match(candidates)
    if (match != null) {
      active = false
      restartScheduled = false
      mainHandler.removeCallbacksAndMessages(null)
      destroyRecognizer()
      playConfirmationChime()
      onStatusChanged("Triggered: \"${match.matchedPhrase}\"")
      onTrigger(match.trailingQuestion)
      return true
    }

    val preview = candidates?.firstOrNull()?.trim().orEmpty()
    if (preview.isNotEmpty()) {
      val clipped = if (preview.length > 28) "${preview.take(27)}…" else preview
      onStatusChanged("Listening… (heard: \"$clipped\")")
    }
    return false
  }

  private fun playConfirmationChime() {
    runCatching {
      val tone = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 75)
      tone.startTone(ToneGenerator.TONE_PROP_ACK, 160)
      mainHandler.postDelayed({ runCatching { tone.release() } }, 250L)
    }
  }

  private fun errorLabel(error: Int): String = when (error) {
    SpeechRecognizer.ERROR_AUDIO -> "Audio error"
    SpeechRecognizer.ERROR_CLIENT -> "Client error"
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Mic permission denied"
    SpeechRecognizer.ERROR_NETWORK -> "Network error"
    SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Network timeout"
    SpeechRecognizer.ERROR_NO_MATCH -> "No match"
    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Recognizer busy"
    SpeechRecognizer.ERROR_SERVER -> "Server error"
    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Silence timeout"
    11 -> "Server disconnected"
    12 -> "Language not supported"
    13 -> "Language unavailable"
    else -> "Error $error"
  }

  private val listener = object : RecognitionListener {
    override fun onReadyForSpeech(params: Bundle?) {
      if (!active) return
      consecutiveErrors = 0
      onStatusChanged(listeningStatusLabel())
    }

    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEndOfSpeech() {}
    override fun onEvent(eventType: Int, params: Bundle?) {}

    override fun onPartialResults(partialResults: Bundle?) {
      if (!active) return
      val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
      inspectCandidates(matches)
    }

    override fun onResults(results: Bundle?) {
      if (!active) return
      val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
      if (!inspectCandidates(matches)) {
        scheduleRestart(250L)
      }
    }

    override fun onError(error: Int) {
      if (!active) return

      if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
        active = false
        destroyRecognizer()
        onStatusChanged("Microphone permission required")
        return
      }

      if (error == SpeechRecognizer.ERROR_NO_MATCH ||
        error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
      ) {
        // Normal silence/no-speech cycle — keep listening quietly
        scheduleRestart(250L)
        return
      }

      consecutiveErrors += 1

      // If on-device recognizer fails due to missing offline pack / client / disconnect,
      // automatically fall back to the standard SpeechRecognizer.
      if (useOnDevice &&
        (error == 12 || error == 13 || error == 14 || error == 11 ||
          error == SpeechRecognizer.ERROR_CLIENT || consecutiveErrors >= 2) &&
        SpeechRecognizer.isRecognitionAvailable(context)
      ) {
        useOnDevice = false
        consecutiveErrors = 0
        destroyRecognizer()
        onStatusChanged("Switching to standard voice recognizer…")
        scheduleRestart(400L)
        return
      }

      // Recreate recognizer cleanly after busy / client / audio / disconnect errors
      if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY ||
        error == SpeechRecognizer.ERROR_CLIENT ||
        error == SpeechRecognizer.ERROR_AUDIO ||
        error == 11
      ) {
        destroyRecognizer()
      }

      onStatusChanged("Retrying (${errorLabel(error)})…")
      val backoffMs = (800L * consecutiveErrors.coerceAtMost(4))
      scheduleRestart(backoffMs)
    }
  }
}
