package com.depthcasts.app.voice

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

/**
 * Hands-free keyword invoker that listens ONLY while podcast playback is active
 * and the user has explicitly enabled the setting.
 *
 * Detects "Depthcast unpack" / "Hey Depthcast" (case-insensitive), plays a brief
 * confirmation chime, and invokes [onTrigger] with any trailing question spoken
 * right after the keyword.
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

  private val wakePhrases = listOf(
    "depthcast unpack",
    "depthcasts unpack",
    "depth cast unpack",
    "hey depthcast",
    "hey depthcasts",
    "hey depth cast",
  )

  fun start() {
    mainHandler.post {
      if (active) return@post
      if (!SpeechRecognizer.isRecognitionAvailable(context)) {
        onStatusChanged("Speech recognition unavailable on this device")
        return@post
      }
      active = true
      onStatusChanged("Listening for \"Depthcast unpack\"…")
      ensureRecognizer()
      beginListening()
    }
  }

  fun stop() {
    mainHandler.post {
      active = false
      restartScheduled = false
      mainHandler.removeCallbacksAndMessages(null)
      runCatching {
        recognizer?.stopListening()
        recognizer?.cancel()
        recognizer?.destroy()
      }
      recognizer = null
      onStatusChanged("Standby")
    }
  }

  private fun ensureRecognizer() {
    if (recognizer != null) return
    recognizer = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
      SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
    ) {
      SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
    } else {
      SpeechRecognizer.createSpeechRecognizer(context)
    }
    recognizer?.setRecognitionListener(listener)
  }

  private fun beginListening() {
    if (!active) return
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
      putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
    }
    runCatching { recognizer?.startListening(intent) }
      .onFailure { scheduleRestart(1200L) }
  }

  private fun scheduleRestart(delayMs: Long = 500L) {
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
    if (candidates.isNullOrEmpty()) return false
    for (raw in candidates) {
      val lower = raw.lowercase().trim()
      for (phrase in wakePhrases) {
        val idx = lower.indexOf(phrase)
        if (idx >= 0) {
          val after = raw.substring((idx + phrase.length).coerceAtMost(raw.length)).trim()
          playConfirmationChime()
          stop()
          onTrigger(after.ifBlank { null })
          return true
        }
      }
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

  private val listener = object : RecognitionListener {
    override fun onReadyForSpeech(params: Bundle?) {}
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
        scheduleRestart(350L)
      }
    }

    override fun onError(error: Int) {
      if (!active) return
      val delayMs = when (error) {
        SpeechRecognizer.ERROR_NO_MATCH,
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT,
        -> 300L
        else -> 1200L
      }
      scheduleRestart(delayMs)
    }
  }
}
