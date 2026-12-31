package com.depthcasts.app.playback

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.CommandButton
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.depthcasts.app.MainActivity
import com.depthcasts.app.R
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.SettableFuture
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Background Media3 MediaLibraryService for Depthcasts.
 * Powers Android Auto (browseable Up Next, Following, All Episodes + custom Unpack action),
 * lock-screen controls, Wear OS / Pixel Watch, and Pixel Buds / Bluetooth media buttons.
 */
@OptIn(UnstableApi::class)
class PlaybackService : MediaLibraryService() {
  private var mediaLibrarySession: MediaLibrarySession? = null
  private var autoUnpackController: AutoUnpackController? = null
  private var lastPlayPauseTapMs: Long = 0L
  private val mainHandler = Handler(Looper.getMainLooper())
  private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

  companion object {
    const val PREFS_NAME = "depthcasts_prefs"
    const val KEY_PIXEL_BUDS_TRIGGER = "pixel_buds_trigger_enabled"
    const val ACTION_UNPACK = "com.depthcasts.app.ACTION_UNPACK"
    private const val DOUBLE_TAP_WINDOW_MS = 550L

    val isAppInForeground = AtomicBoolean(false)

    private val _unpackTriggerEvents = MutableSharedFlow<Long>(extraBufferCapacity = 4)
    val unpackTriggerEvents: SharedFlow<Long> = _unpackTriggerEvents.asSharedFlow()

    private val _isHeadlessUnpackActive = MutableStateFlow(false)
    val isHeadlessUnpackActive: StateFlow<Boolean> = _isHeadlessUnpackActive.asStateFlow()
  }

  private val unpackCommand = SessionCommand(ACTION_UNPACK, Bundle.EMPTY)

  private fun buildUnpackButton(
    state: AutoUnpackController.State = AutoUnpackController.State.IDLE,
  ): CommandButton {
    val label = when (state) {
      AutoUnpackController.State.IDLE -> "Unpack"
      AutoUnpackController.State.LISTENING -> "Listening…"
      AutoUnpackController.State.THINKING -> "Thinking…"
      AutoUnpackController.State.SPEAKING -> "Stop Unpack"
    }
    return CommandButton.Builder(CommandButton.ICON_UNDEFINED)
      .setCustomIconResId(R.drawable.ic_unpack_auto)
      .setDisplayName(label)
      .setSessionCommand(unpackCommand)
      .build()
  }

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

    val unpackButton = buildUnpackButton()
    val customLayout = listOf(unpackButton)

    val callback = object : MediaLibrarySession.Callback {
      override fun onConnect(
        session: MediaSession,
        controller: MediaSession.ControllerInfo,
      ): MediaSession.ConnectionResult {
        val availableSessionCommands = MediaSession.ConnectionResult
          .DEFAULT_SESSION_AND_LIBRARY_COMMANDS
          .buildUpon()
          .add(unpackCommand)
          .build()
        return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
          .setAvailableSessionCommands(availableSessionCommands)
          .setCustomLayout(customLayout)
          .build()
      }

      override fun onCustomCommand(
        session: MediaSession,
        controller: MediaSession.ControllerInfo,
        customCommand: SessionCommand,
        args: Bundle,
      ): ListenableFuture<SessionResult> {
        if (customCommand.customAction == ACTION_UNPACK) {
          val fromExternalClient = controller.packageName != packageName
          triggerUnpack(session, preferHeadless = fromExternalClient || !isAppInForeground.get())
          return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
        }
        return super.onCustomCommand(session, controller, customCommand, args)
      }

      override fun onGetLibraryRoot(
        session: MediaLibrarySession,
        browser: MediaSession.ControllerInfo,
        params: LibraryParams?,
      ): ListenableFuture<LibraryResult<MediaItem>> {
        val rootParams = LibraryParams.Builder()
          .setExtras(AutoMediaLibrary.buildRootExtras())
          .build()
        return Futures.immediateFuture(
          LibraryResult.ofItem(AutoMediaLibrary.getRootItem(), rootParams),
        )
      }

      override fun onGetChildren(
        session: MediaLibrarySession,
        browser: MediaSession.ControllerInfo,
        parentId: String,
        page: Int,
        pageSize: Int,
        params: LibraryParams?,
      ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
        if (parentId == AutoMediaLibrary.ROOT_ID) {
          // Return root tabs immediately so Android Auto never stalls on cold start,
          // while hydrating the catalog in the background.
          serviceScope.launch { AutoMediaLibrary.ensureHydrated(this@PlaybackService) }
          val rootTabs = AutoMediaLibrary.getRootChildren()
          return Futures.immediateFuture(
            LibraryResult.ofItemList(ImmutableList.copyOf(rootTabs), params),
          )
        }
        val future = SettableFuture.create<LibraryResult<ImmutableList<MediaItem>>>()
        serviceScope.launch {
          runCatching {
            val all = AutoMediaLibrary.getChildren(this@PlaybackService, parentId)
            val safePage = page.coerceAtLeast(0)
            val safeSize = pageSize.coerceAtLeast(1)
            val fromIndex = (safePage * safeSize).coerceAtMost(all.size)
            val toIndex = (fromIndex + safeSize).coerceAtMost(all.size)
            val slice = all.subList(fromIndex, toIndex)
            LibraryResult.ofItemList(ImmutableList.copyOf(slice), params)
          }.onSuccess { result ->
            future.set(result)
          }.onFailure {
            future.set(LibraryResult.ofItemList(ImmutableList.of(), params))
          }
        }
        return future
      }

      override fun onGetItem(
        session: MediaLibrarySession,
        browser: MediaSession.ControllerInfo,
        mediaId: String,
      ): ListenableFuture<LibraryResult<MediaItem>> {
        val future = SettableFuture.create<LibraryResult<MediaItem>>()
        serviceScope.launch {
          AutoMediaLibrary.ensureHydrated(this@PlaybackService)
          val item = when (mediaId) {
            AutoMediaLibrary.ROOT_ID -> AutoMediaLibrary.getRootItem()
            else -> AutoMediaLibrary.findPlayableItemById(mediaId)
          }
          if (item != null) {
            future.set(LibraryResult.ofItem(item, null))
          } else {
            future.set(LibraryResult.ofError(SessionResult.RESULT_ERROR_BAD_VALUE))
          }
        }
        return future
      }

      override fun onAddMediaItems(
        mediaSession: MediaSession,
        controller: MediaSession.ControllerInfo,
        mediaItems: MutableList<MediaItem>,
      ): ListenableFuture<MutableList<MediaItem>> {
        val future = SettableFuture.create<MutableList<MediaItem>>()
        serviceScope.launch {
          AutoMediaLibrary.ensureHydrated(this@PlaybackService)
          val resolved = AutoMediaLibrary.resolveMediaItems(mediaItems).toMutableList()
          future.set(resolved)
        }
        return future
      }

      override fun onSetMediaItems(
        mediaSession: MediaSession,
        controller: MediaSession.ControllerInfo,
        mediaItems: MutableList<MediaItem>,
        startIndex: Int,
        startPositionMs: Long,
      ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
        val future = SettableFuture.create<MediaSession.MediaItemsWithStartPosition>()
        serviceScope.launch {
          AutoMediaLibrary.ensureHydrated(this@PlaybackService)
          val resolved = AutoMediaLibrary.resolveMediaItems(mediaItems)
          // When Android Auto taps a single episode, also append remaining Up Next items
          // so ExoPlayer seamlessly continues to the next episode when it ends.
          val playlist = if (resolved.size == 1 && controller.packageName != packageName) {
            val tapped = resolved.first()
            val queueTail = AutoMediaLibrary.getResumptionPlaylist()
              .filterNot { it.mediaId == tapped.mediaId }
            listOf(tapped) + queueTail
          } else {
            resolved
          }
          val safeStart = startIndex.coerceIn(0, (playlist.size - 1).coerceAtLeast(0))
          future.set(
            MediaSession.MediaItemsWithStartPosition(
              playlist,
              safeStart,
              startPositionMs,
            ),
          )
        }
        return future
      }

      override fun onPlaybackResumption(
        mediaSession: MediaSession,
        controller: MediaSession.ControllerInfo,
      ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
        val future = SettableFuture.create<MediaSession.MediaItemsWithStartPosition>()
        serviceScope.launch {
          AutoMediaLibrary.ensureHydrated(this@PlaybackService)
          val items = AutoMediaLibrary.getResumptionPlaylist()
          future.set(MediaSession.MediaItemsWithStartPosition(items, 0, 0L))
        }
        return future
      }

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
            triggerUnpack(session, preferHeadless = !isAppInForeground.get())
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
              triggerUnpack(session, preferHeadless = !isAppInForeground.get())
              return true
            }
            lastPlayPauseTapMs = now
          }
        }

        return super.onMediaButtonEvent(session, controllerInfo, intent)
      }
    }

    autoUnpackController = AutoUnpackController(
      context = this,
      serviceScope = serviceScope,
      onStateChanged = { unpackState ->
        _isHeadlessUnpackActive.value = unpackState != AutoUnpackController.State.IDLE
        mediaLibrarySession?.setCustomLayout(listOf(buildUnpackButton(unpackState)))
      },
    )

    player.addListener(object : Player.Listener {
      override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
        if (playWhenReady && autoUnpackController?.isActive == true) {
          autoUnpackController?.onExternalPlayRequested()
        }
      }
    })

    mediaLibrarySession = MediaLibrarySession.Builder(this, player, callback)
      .setSessionActivity(sessionActivityPendingIntent)
      .setCustomLayout(customLayout)
      .build()

    AutoMediaLibrary.setOnCatalogUpdatedListener {
      mainHandler.post {
        val session = mediaLibrarySession ?: return@post
        session.notifyChildrenChanged(AutoMediaLibrary.ROOT_ID, 3, null)
        session.notifyChildrenChanged(AutoMediaLibrary.NODE_UP_NEXT, Int.MAX_VALUE, null)
        session.notifyChildrenChanged(AutoMediaLibrary.NODE_FOLLOWING, Int.MAX_VALUE, null)
        session.notifyChildrenChanged(AutoMediaLibrary.NODE_ALL_EPISODES, Int.MAX_VALUE, null)
      }
    }
  }

  private fun triggerUnpack(session: MediaSession, preferHeadless: Boolean) {
    if (preferHeadless) {
      autoUnpackController?.onUnpackPressed(session.player)
      return
    }
    val timestampMs = session.player.currentPosition.coerceAtLeast(0L)
    session.player.pause()
    playConfirmationChime()
    _unpackTriggerEvents.tryEmit(timestampMs)
  }

  private fun playConfirmationChime() {
    runCatching {
      val tone = ToneGenerator(AudioManager.STREAM_MUSIC, 75)
      tone.startTone(ToneGenerator.TONE_PROP_ACK, 160)
      mainHandler.postDelayed({ runCatching { tone.release() } }, 250L)
    }
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? {
    return mediaLibrarySession
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    val player = mediaLibrarySession?.player
    if (autoUnpackController?.isActive == true) return
    if (player == null || !player.playWhenReady || player.mediaItemCount == 0 ||
      player.playbackState == Player.STATE_ENDED
    ) {
      stopSelf()
    }
  }

  override fun onDestroy() {
    autoUnpackController?.release()
    autoUnpackController = null
    _isHeadlessUnpackActive.value = false
    AutoMediaLibrary.setOnCatalogUpdatedListener(null)
    serviceScope.cancel()
    mainHandler.removeCallbacksAndMessages(null)
    mediaLibrarySession?.run {
      player.release()
      release()
      mediaLibrarySession = null
    }
    super.onDestroy()
  }
}
