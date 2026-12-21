package com.depthcasts.app.playback

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import com.depthcasts.app.MainActivity
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/**
 * Background Media3 MediaSessionService for Depthcasts.
 * Powers lock-screen controls, Pixel Buds / Bluetooth media buttons, and Android Auto.
 *
 * Also supports triggering hands-free Unpack via:
 * - Pixel Buds double-tap (KEYCODE_MEDIA_NEXT) when enabled in Settings
 * - Rapid double-press (<550ms) of Bluetooth Play/Pause or Headset Hook
 */
class PlaybackService : MediaSessionService() {
  private var mediaSession: MediaSession? = null
  private var lastPlayPauseTapMs: Long = 0L
  private val mainHandler = Handler(Looper.getMainLooper())

  companion object {
    const val PREFS_NAME = "depthcasts_prefs"
    const val KEY_PIXEL_BUDS_TRIGGER = "pixel_buds_trigger_enabled"
    private const val DOUBLE_TAP_WINDOW_MS = 550L

    private val _unpackTriggerEvents = MutableSharedFlow<Long>(extraBufferCapacity = 4)
    val unpackTriggerEvents: SharedFlow<Long> = _unpackTriggerEvents.asSharedFlow()
  }

  @OptIn(UnstableApi::class)
  override fun onCreate() {
    super.onCreate()
    val audioAttributes = AudioAttributes.Builder()
      .setUsage(C.USAGE_MEDIA)
      .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
      .build()

    val player = ExoPlayer.Builder(this)
      .setAudioAttributes(audioAttributes, /* handleAudioFocus = */ true)
      .setHandleAudioBecomingNoisy(true)
      .setSeekBackIncrementMs(10_000L)
      .setSeekForwardIncrementMs(30_000L)
      .build()

    val launchIntent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val sessionActivityPendingIntent = PendingIntent.getActivity(
      this,
      0,
      launchIntent,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    mediaSession = MediaSession.Builder(this, player)
      .setSessionActivity(sessionActivityPendingIntent)
      .setCallback(object : MediaSession.Callback {
        override fun onMediaButtonEvent(
          session: MediaSession,
          controllerInfo: MediaSession.ControllerInfo,
          intent: Intent,
        ): Boolean {
          val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
          val triggerEnabled = prefs.getBoolean(KEY_PIXEL_BUDS_TRIGGER, true)
          if (!triggerEnabled) {
            return super.onMediaButtonEvent(session, controllerInfo, intent)
          }

          val keyEvent: KeyEvent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent::class.java)
          } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT)
          }

          if (keyEvent != null && keyEvent.action == KeyEvent.ACTION_DOWN && keyEvent.repeatCount == 0) {
            val code = keyEvent.keyCode
            val now = System.currentTimeMillis()

            // Pixel Buds Pro default double-tap gesture sends KEYCODE_MEDIA_NEXT
            if (code == KeyEvent.KEYCODE_MEDIA_NEXT) {
              triggerUnpackFromHardwareButton(session)
              return true
            }

            // Rapid double-press on Play/Pause or Headset Hook
            if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE ||
              code == KeyEvent.KEYCODE_HEADSETHOOK ||
              code == KeyEvent.KEYCODE_MEDIA_PAUSE ||
              code == KeyEvent.KEYCODE_MEDIA_PLAY
            ) {
              if (now - lastPlayPauseTapMs in 1..DOUBLE_TAP_WINDOW_MS) {
                lastPlayPauseTapMs = 0L
                triggerUnpackFromHardwareButton(session)
                return true
              }
              lastPlayPauseTapMs = now
            }
          }

          return super.onMediaButtonEvent(session, controllerInfo, intent)
        }
      })
      .build()
  }

  private fun triggerUnpackFromHardwareButton(session: MediaSession) {
    val timestampMs = session.player.currentPosition.coerceAtLeast(0L)
    session.player.pause()
    playConfirmationChime()
    _unpackTriggerEvents.tryEmit(timestampMs)
  }

  private fun playConfirmationChime() {
    runCatching {
      val tone = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 75)
      tone.startTone(ToneGenerator.TONE_PROP_ACK, 160)
      mainHandler.postDelayed({ runCatching { tone.release() } }, 250L)
    }
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
    return mediaSession
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    val player = mediaSession?.player
    if (player == null || !player.playWhenReady || player.mediaItemCount == 0 ||
      player.playbackState == Player.STATE_ENDED
    ) {
      stopSelf()
    }
  }

  override fun onDestroy() {
    mainHandler.removeCallbacksAndMessages(null)
    mediaSession?.run {
      player.release()
      release()
      mediaSession = null
    }
    super.onDestroy()
  }
}
