package com.depthcasts.app.ui

import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.depthcasts.app.BuildConfig
import com.depthcasts.app.auth.SessionPersistence
import com.depthcasts.app.cast.CastTargetMonitor
import com.depthcasts.app.model.AppTab
import com.depthcasts.app.model.CreateBookmarkRequest
import com.depthcasts.app.model.EpisodeBookmark
import com.depthcasts.app.model.EpisodePlaybackProgress
import com.depthcasts.app.model.EpisodeRecord
import com.depthcasts.app.model.FollowedPodcast
import com.depthcasts.app.model.ListeningSummaryResponse
import com.depthcasts.app.model.MobileUser
import com.depthcasts.app.model.PlaybackUpdateRequest
import com.depthcasts.app.model.PlayerLayoutMode
import com.depthcasts.app.model.QueueDateSort
import com.depthcasts.app.model.RssFeedEpisode
import com.depthcasts.app.model.TranscriptSegment
import com.depthcasts.app.model.UnpackMessage
import com.depthcasts.app.model.sortEpisodesByPubDate
import com.depthcasts.app.model.sortFollowedPodcastsByLatestDate
import com.depthcasts.app.network.DepthcastsApiClient
import com.depthcasts.app.network.UnauthorizedException
import com.depthcasts.app.playback.AutoMediaLibrary
import com.depthcasts.app.playback.PlaybackService
import com.depthcasts.app.voice.HandsFreeInvoker
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.MoreExecutors
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File

data class DepthcastsUiState(
  val currentUser: MobileUser? = null,
  val isAuthenticating: Boolean = false,
  val authError: String? = null,
  val isLoadingEpisodes: Boolean = false,
  val episodes: List<EpisodeRecord> = emptyList(),
  val nextUpQueue: List<EpisodeRecord> = emptyList(),
  val followedPodcasts: List<FollowedPodcast> = emptyList(),
  val followingSort: QueueDateSort = QueueDateSort.NewestFirst,
  val isCheckingFollowed: Boolean = false,
  val followingStatusMessage: String? = null,
  val selectedFollowedShow: FollowedPodcast? = null,
  val selectedShowEpisodes: List<RssFeedEpisode> = emptyList(),
  val isLoadingShowEpisodes: Boolean = false,
  val ingestingFeedEpisodeGuid: String? = null,
  val playedEpisodeIds: Set<String> = emptySet(),
  val bookmarksByEpisode: Map<String, List<EpisodeBookmark>> = emptyMap(),
  val summaryEpisode: EpisodeRecord? = null,
  val summaryData: ListeningSummaryResponse? = null,
  val isLoadingSummary: Boolean = false,
  val isGeneratingSummary: Boolean = false,
  val showNotesEpisode: EpisodeRecord? = null,
  val isLoadingShowNotes: Boolean = false,
  val showNotesError: String? = null,
  val transcribingEpisodeId: String? = null,
  val transcribeProgressPct: Int = 0,
  val selectedEpisode: EpisodeRecord? = null,
  val activeTab: AppTab = AppTab.Player,
  val layoutMode: PlayerLayoutMode = PlayerLayoutMode.Artwork,
  val transcriptAutoScroll: Boolean = false,
  val highlightsEnabled: Boolean = true,
  val isPlaying: Boolean = false,
  val positionMs: Long = 0L,
  val durationMs: Long = 0L,
  val playbackSpeed: Float = 1.0f,
  val sleepTimerLabel: String? = null,
  val sleepTimerEndOfEpisode: Boolean = false,
  val isUnpackOpen: Boolean = false,
  val unpackTimestampMs: Long = 0L,
  val unpackMessages: List<UnpackMessage> = emptyList(),
  val isUnpackStreaming: Boolean = false,
  val isSpeakingTts: Boolean = false,
  val autoSpeakTts: Boolean = true,
  val handsFreeInvokerEnabled: Boolean = false,
  val handsFreeStatus: String = "Off",
  val pixelBudsTriggerEnabled: Boolean = true,
  val hasCastTargets: Boolean = false,
  val pendingAutoVoiceCapture: Boolean = false,
  val statusMessage: String? = null,
)

class DepthcastsViewModel(application: Application) : AndroidViewModel(application) {
  private val prefs = application.getSharedPreferences("depthcasts_prefs", Context.MODE_PRIVATE)
  private val api = DepthcastsApiClient()
  private val restoredSession = SessionPersistence.load(prefs)?.also {
    api.sessionToken = it.token
  }

  private val _uiState = MutableStateFlow(
    DepthcastsUiState(
      currentUser = restoredSession?.user,
      isLoadingEpisodes = restoredSession != null,
      transcriptAutoScroll = prefs.getBoolean("transcript_auto_scroll", false),
      handsFreeInvokerEnabled = prefs.getBoolean("hands_free_invoker_enabled", false),
      handsFreeStatus = if (prefs.getBoolean("hands_free_invoker_enabled", false)) {
        "Starting listener…"
      } else {
        "Off"
      },
      pixelBudsTriggerEnabled = prefs.getBoolean(PlaybackService.KEY_PIXEL_BUDS_TRIGGER, true),
    ),
  )
  val uiState: StateFlow<DepthcastsUiState> = _uiState.asStateFlow()

  private var controllerFuture: ListenableFuture<MediaController>? = null
  private var mediaController: MediaController? = null
  private var ttsPlayer: MediaPlayer? = null
  private var ttsAudioFocusRequest: AudioFocusRequest? = null
  private var ttsJob: Job? = null
  private var sleepTimerJob: Job? = null
  private var ttsGeneration: Long = 0L
  private val audioManager: AudioManager? =
    application.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  private val ttsAudioAttributes: AudioAttributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_MEDIA)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()
  private var cloudProgressByEpisode: MutableMap<String, EpisodePlaybackProgress> = mutableMapOf()
  private var lastCloudSyncAtMs: Long = 0L
  private var hasAutoCheckedFollowed = false
  private val fetchedFullShowNotesIds: MutableSet<String> = mutableSetOf()

  private val handsFreeInvoker = HandsFreeInvoker(
    context = application,
    onStatusChanged = { status ->
      _uiState.update { state ->
        state.copy(
          handsFreeStatus = if (state.handsFreeInvokerEnabled) status else "Off",
        )
      }
    },
    onTrigger = { trailingQuestion ->
      onHandsFreeKeywordTriggered(trailingQuestion)
    },
  )

  private val castTargetMonitor = CastTargetMonitor(
    context = application,
    onTargetsChanged = { available ->
      _uiState.update { it.copy(hasCastTargets = available) }
    },
  )

  private val speeds = listOf(1.0f, 1.25f, 1.5f, 1.75f, 2.0f, 2.5f)

  init {
    connectMediaController()
    startPositionTicker()
    observeHardwareButtonTriggers()
    castTargetMonitor.start()
    if (restoredSession != null) {
      refreshEpisodes()
      syncHandsFreeListener()
    }
  }

  private fun observeHardwareButtonTriggers() {
    viewModelScope.launch {
      PlaybackService.unpackTriggerEvents.collect { timestampMs ->
        openUnpack(atTimestampMs = timestampMs)
        _uiState.update { it.copy(pendingAutoVoiceCapture = true) }
      }
    }
    viewModelScope.launch {
      PlaybackService.isHeadlessUnpackActive.collect {
        syncHandsFreeListener()
      }
    }
  }

  private fun connectMediaController() {
    val context = getApplication<Application>()
    val sessionToken = SessionToken(context, ComponentName(context, PlaybackService::class.java))
    val future = MediaController.Builder(context, sessionToken).buildAsync()
    controllerFuture = future
    future.addListener(
      {
        runCatching {
          val controller = future.get()
          mediaController = controller
          controller.addListener(object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
              if (isPlaying && (_uiState.value.isUnpackOpen || _uiState.value.isSpeakingTts)) {
                controller.pause()
                _uiState.update { it.copy(isPlaying = false) }
                return
              }
              _uiState.update { it.copy(isPlaying = isPlaying) }
              syncHandsFreeListener()
              if (!isPlaying) {
                syncPlaybackToCloud(force = true)
              }
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
              if (playbackState == Player.STATE_ENDED) {
                playNextInQueue()
              }
            }

            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
              if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO && mediaItem != null) {
                handleAutoTransitionToEpisode(mediaItem.mediaId)
              }
            }
          })
          // If a persisted session already fetched episodes before MediaController connected,
          // prepare the selected episode now so Play works immediately.
          val selected = _uiState.value.selectedEpisode
          if (controller.mediaItemCount == 0 && selected != null) {
            loadEpisodeAudio(selected, autoPlay = false, startPositionMs = _uiState.value.positionMs)
          }
        }
      },
      MoreExecutors.directExecutor(),
    )
  }

  private fun startPositionTicker() {
    viewModelScope.launch {
      while (true) {
        mediaController?.let { player ->
          val pos = player.currentPosition.coerceAtLeast(0L)
          val dur = player.duration.takeIf { it > 0 }
            ?: ((_uiState.value.selectedEpisode?.durationSec ?: 0.0) * 1000.0).toLong()
          _uiState.update {
            if (it.positionMs != pos || it.durationMs != dur) {
              it.copy(positionMs = pos, durationMs = dur)
            } else {
              it
            }
          }
          if (player.isPlaying && pos > 0L) {
            syncPlaybackToCloud(force = false)
          }
        }
        delay(500)
      }
    }
  }

  fun signInWithGoogleIdToken(idToken: String) {
    viewModelScope.launch {
      _uiState.update { it.copy(isAuthenticating = true, authError = null) }
      runCatching { api.exchangeGoogleIdToken(idToken) }
        .onSuccess { auth ->
          SessionPersistence.save(prefs, auth.token, auth.user)
          _uiState.update {
            it.copy(
              currentUser = auth.user,
              isAuthenticating = false,
              authError = null,
            )
          }
          refreshEpisodes()
          syncHandsFreeListener()
        }
        .onFailure { err ->
          _uiState.update {
            it.copy(
              isAuthenticating = false,
              authError = err.message ?: "Google Sign-In failed.",
            )
          }
        }
    }
  }

  fun setAuthError(message: String) {
    _uiState.update { it.copy(isAuthenticating = false, authError = message) }
  }

  fun signOut() {
    handsFreeInvoker.stop()
    AutoMediaLibrary.clear()
    SessionPersistence.clear(prefs)
    api.sessionToken = null
    mediaController?.pause()
    stopTts()
    _uiState.update {
      DepthcastsUiState(
        transcriptAutoScroll = prefs.getBoolean("transcript_auto_scroll", false),
        handsFreeInvokerEnabled = prefs.getBoolean("hands_free_invoker_enabled", false),
        handsFreeStatus = if (prefs.getBoolean("hands_free_invoker_enabled", false)) {
          "Standby"
        } else {
          "Off"
        },
        pixelBudsTriggerEnabled = prefs.getBoolean(PlaybackService.KEY_PIXEL_BUDS_TRIGGER, true),
        hasCastTargets = it.hasCastTargets,
      )
    }
  }

  fun refreshEpisodes() {
    viewModelScope.launch {
      _uiState.update { it.copy(isLoadingEpisodes = true, statusMessage = null) }
      runCatching { api.fetchEpisodes() }
        .onSuccess { list ->
          val playbackState = runCatching { api.fetchPlaybackState() }.getOrNull()
          val allBookmarks = runCatching { api.fetchBookmarks() }.getOrDefault(emptyList())
          val followedRaw = runCatching { api.fetchFollowedPodcasts() }.getOrDefault(emptyList())
          val sortedFollowed = sortFollowedPodcastsByLatestDate(followedRaw, _uiState.value.followingSort)
          val groupedBookmarks = allBookmarks.groupBy { it.episodeId }
          if (playbackState != null) {
            cloudProgressByEpisode.putAll(playbackState.progressByEpisode)
          }

          val current = _uiState.value.selectedEpisode
          val byId = list.associateBy { it.id }
          val playedIds = (playbackState?.playedEpisodeIds?.toSet() ?: emptySet()) +
            _uiState.value.playedEpisodeIds

          // Restore cloud-synced Next Up order if present; never re-add played/completed episodes
          val existingQueue = _uiState.value.nextUpQueue
          val mergedQueue = when {
            existingQueue.isNotEmpty() -> {
              existingQueue.mapNotNull { byId[it.id] }.filter { it.id !in playedIds }
            }
            playbackState?.nextUpOrder != null -> {
              playbackState.nextUpOrder.mapNotNull { byId[it] }.filter { it.id !in playedIds }
            }
            else -> list.filter { it.id !in playedIds }
          }

          // Pick last played episode from Firestore on initial load
          val nextSelected = current?.let { sel -> byId[sel.id] }
            ?: playbackState?.lastEpisodeId?.let { byId[it] }
            ?: mergedQueue.firstOrNull()
            ?: list.firstOrNull()

          val restoredPosMs = nextSelected?.let { cloudProgressByEpisode[it.id]?.positionMs } ?: 0L
          val cloudAutoScroll = playbackState?.transcriptAutoScroll
          if (cloudAutoScroll != null) {
            prefs.edit().putBoolean("transcript_auto_scroll", cloudAutoScroll).apply()
          }

          _uiState.update {
            it.copy(
              isLoadingEpisodes = false,
              episodes = list,
              nextUpQueue = mergedQueue,
              followedPodcasts = sortedFollowed,
              playedEpisodeIds = playedIds,
              bookmarksByEpisode = groupedBookmarks,
              transcriptAutoScroll = cloudAutoScroll ?: it.transcriptAutoScroll,
              selectedEpisode = nextSelected,
              positionMs = if (current == null) restoredPosMs else it.positionMs,
            )
          }
          syncAutoMediaLibrary()
          if (current == null && nextSelected != null) {
            loadEpisodeAudio(nextSelected, autoPlay = false, startPositionMs = restoredPosMs)
          } else {
            syncUpcomingQueueToPlayer()
          }
          processNextPendingTranscription()
          if (!hasAutoCheckedFollowed && sortedFollowed.isNotEmpty()) {
            hasAutoCheckedFollowed = true
            checkFollowedForNewEpisodes(silent = true)
          }
        }
        .onFailure { err ->
          if (err is UnauthorizedException) {
            SessionPersistence.clear(prefs)
            api.sessionToken = null
            _uiState.update {
              it.copy(
                currentUser = null,
                isLoadingEpisodes = false,
                authError = err.message ?: "Your session expired. Please sign in again.",
              )
            }
          } else {
            _uiState.update {
              it.copy(
                isLoadingEpisodes = false,
                statusMessage = err.message ?: "Could not load episodes.",
              )
            }
          }
        }
    }
  }

  fun selectEpisode(episode: EpisodeRecord, autoPlay: Boolean = true) {
    val savedPosMs = cloudProgressByEpisode[episode.id]?.positionMs ?: 0L
    _uiState.update {
      it.copy(
        selectedEpisode = episode,
        activeTab = AppTab.Player,
        unpackMessages = emptyList(),
        positionMs = savedPosMs,
        durationMs = ((episode.durationSec ?: 0.0) * 1000.0).toLong(),
      )
    }
    loadEpisodeAudio(episode, autoPlay = autoPlay, startPositionMs = savedPosMs)
    syncPlaybackToCloud(force = true)
  }

  private fun buildMediaItem(episode: EpisodeRecord): MediaItem {
    val rawArt = episode.artworkUrl?.trim().orEmpty()
    val resolvedArt = when {
      rawArt.startsWith("http://") || rawArt.startsWith("https://") -> rawArt
      rawArt.startsWith("/") -> "${BuildConfig.API_BASE_URL.trimEnd('/')}$rawArt"
      rawArt.isNotEmpty() -> "${BuildConfig.API_BASE_URL.trimEnd('/')}/$rawArt"
      else -> "${BuildConfig.API_BASE_URL.trimEnd('/')}/icons/icon-512.png"
    }
    val metadata = MediaMetadata.Builder()
      .setTitle(episode.title)
      .setDisplayTitle(episode.title)
      .setArtist(episode.podcastTitle)
      .setSubtitle(episode.podcastTitle)
      .setAlbumTitle("Depthcasts")
      .setMediaType(MediaMetadata.MEDIA_TYPE_PODCAST_EPISODE)
      .setArtworkUri(Uri.parse(resolvedArt))
      .build()
    return MediaItem.Builder()
      .setMediaId(episode.id)
      .setUri(episode.audioUrl)
      .setMediaMetadata(metadata)
      .build()
  }

  private fun computeUpcomingEpisodes(
    currentEpisode: EpisodeRecord,
    queue: List<EpisodeRecord>,
  ): List<EpisodeRecord> {
    val currentIdx = queue.indexOfFirst { it.id == currentEpisode.id }
    val remaining = queue.filter { it.id != currentEpisode.id && it.audioUrl.isNotBlank() }
    return if (currentIdx > 0 && currentIdx < remaining.size) {
      remaining.drop(currentIdx) + remaining.take(currentIdx)
    } else {
      remaining
    }
  }

  private fun syncAutoMediaLibrary() {
    val s = _uiState.value
    AutoMediaLibrary.updateCatalog(
      nextUp = s.nextUpQueue,
      episodes = s.episodes,
      shows = s.followedPodcasts,
    )
  }

  /**
   * Keeps ExoPlayer's native playlist after the currently playing item in sync with Next Up
   * so the next episode automatically starts playing even when the screen is off in the car.
   */
  private fun syncUpcomingQueueToPlayer() {
    syncAutoMediaLibrary()
    val controller = mediaController ?: return
    val currentEp = _uiState.value.selectedEpisode ?: return
    if (controller.mediaItemCount == 0 || controller.currentMediaItem?.mediaId != currentEp.id) return

    val upcoming = computeUpcomingEpisodes(currentEp, _uiState.value.nextUpQueue)
    val afterIndex = controller.currentMediaItemIndex + 1
    if (afterIndex < controller.mediaItemCount) {
      controller.removeMediaItems(afterIndex, controller.mediaItemCount)
    }
    if (upcoming.isNotEmpty()) {
      controller.addMediaItems(upcoming.map(::buildMediaItem))
    }
  }

  private fun loadEpisodeAudio(
    episode: EpisodeRecord,
    autoPlay: Boolean,
    startPositionMs: Long = 0L,
  ) {
    syncAutoMediaLibrary()
    if (episode.audioUrl.isBlank()) return
    val controller = mediaController ?: return
    val upcoming = computeUpcomingEpisodes(episode, _uiState.value.nextUpQueue)
    val items = listOf(buildMediaItem(episode)) + upcoming.map(::buildMediaItem)
    controller.setMediaItems(items, /* startIndex = */ 0, startPositionMs.coerceAtLeast(0L))
    controller.playWhenReady = autoPlay
    controller.prepare()
    controller.setPlaybackSpeed(_uiState.value.playbackSpeed)
    if (autoPlay) controller.play()
  }

  fun togglePlayPause() {
    val controller = mediaController ?: return
    if (_uiState.value.isUnpackOpen || _uiState.value.isSpeakingTts) {
      controller.pause()
      _uiState.update { it.copy(isPlaying = false) }
      return
    }
    if (controller.isPlaying) {
      controller.pause()
    } else {
      if (controller.mediaItemCount == 0) {
        _uiState.value.selectedEpisode?.let { loadEpisodeAudio(it, autoPlay = true) }
      } else {
        controller.play()
      }
    }
  }

  fun skipSeconds(deltaSec: Int) {
    val controller = mediaController ?: return
    val target = (controller.currentPosition + deltaSec * 1000L).coerceAtLeast(0L)
    controller.seekTo(target)
    _uiState.update { it.copy(positionMs = target) }
    syncPlaybackToCloud(force = true)
  }

  fun seekToMs(ms: Long) {
    val target = ms.coerceAtLeast(0L)
    mediaController?.seekTo(target)
    _uiState.update { it.copy(positionMs = target) }
    syncPlaybackToCloud(force = true)
  }

  fun cyclePlaybackSpeed() {
    val idx = speeds.indexOf(_uiState.value.playbackSpeed)
    val next = speeds[(idx + 1) % speeds.size]
    mediaController?.setPlaybackSpeed(next)
    _uiState.update { it.copy(playbackSpeed = next) }
  }

  fun setSleepTimer(minutes: Int?, endOfEpisode: Boolean = false) {
    sleepTimerJob?.cancel()
    sleepTimerJob = null
    if (endOfEpisode) {
      _uiState.update { it.copy(sleepTimerLabel = "End", sleepTimerEndOfEpisode = true) }
      return
    }
    if (minutes == null || minutes <= 0) {
      _uiState.update { it.copy(sleepTimerLabel = null, sleepTimerEndOfEpisode = false) }
      return
    }
    _uiState.update { it.copy(sleepTimerLabel = "${minutes}m", sleepTimerEndOfEpisode = false) }
    sleepTimerJob = viewModelScope.launch {
      var remainingSec = minutes * 60
      while (remainingSec > 0) {
        delay(1000L)
        remainingSec -= 1
        val displayMin = ((remainingSec + 59) / 60).coerceAtLeast(1)
        _uiState.update { it.copy(sleepTimerLabel = if (remainingSec > 0) "${displayMin}m" else null) }
      }
      mediaController?.pause()
      _uiState.update { it.copy(isPlaying = false, sleepTimerLabel = null, sleepTimerEndOfEpisode = false) }
    }
  }

  fun playNext(episode: EpisodeRecord) {
    _uiState.update { state ->
      val filtered = state.nextUpQueue.filterNot { it.id == episode.id }
      state.copy(nextUpQueue = listOf(episode) + filtered)
    }
    syncUpcomingQueueToPlayer()
    syncPlaybackToCloud(force = true, includeNextUpOrder = true)
    processNextPendingTranscription()
  }

  fun playLast(episode: EpisodeRecord) {
    _uiState.update { state ->
      val filtered = state.nextUpQueue.filterNot { it.id == episode.id }
      state.copy(nextUpQueue = filtered + episode)
    }
    syncUpcomingQueueToPlayer()
    syncPlaybackToCloud(force = true, includeNextUpOrder = true)
    processNextPendingTranscription()
  }

  fun removeFromQueue(episodeId: String) {
    _uiState.update { state ->
      state.copy(nextUpQueue = state.nextUpQueue.filterNot { it.id == episodeId })
    }
    syncUpcomingQueueToPlayer()
    syncPlaybackToCloud(force = true, includeNextUpOrder = true)
  }

  fun undoCompleted(episode: EpisodeRecord) {
    _uiState.update { state ->
      val filtered = state.nextUpQueue.filterNot { it.id == episode.id }
      state.copy(
        playedEpisodeIds = state.playedEpisodeIds - episode.id,
        nextUpQueue = listOf(episode) + filtered,
      )
    }
    syncUpcomingQueueToPlayer()
    viewModelScope.launch {
      runCatching {
        api.savePlaybackState(
          PlaybackUpdateRequest(
            episodeId = episode.id,
            completed = false,
            positionMs = 0L,
            nextUpOrder = _uiState.value.nextUpQueue.map { it.id },
          ),
        )
      }
    }
  }

  fun openUnpackForEpisode(episode: EpisodeRecord) {
    if (_uiState.value.selectedEpisode?.id != episode.id) {
      selectEpisode(episode, autoPlay = false)
    } else {
      setTab(AppTab.Player)
    }
    openUnpack(atTimestampMs = null, autoStartMic = true)
  }

  fun setFollowingSort(sort: QueueDateSort) {
    _uiState.update { state ->
      state.copy(
        followingSort = sort,
        followedPodcasts = sortFollowedPodcastsByLatestDate(state.followedPodcasts, sort),
      )
    }
  }

  fun toggleShowAutoDownload(showId: String, enabled: Boolean) {
    _uiState.update { state ->
      val updatedList = state.followedPodcasts.map {
        if (it.id == showId) it.copy(autoTranscribe = enabled) else it
      }
      val updatedSelected = state.selectedFollowedShow?.let { sel ->
        if (sel.id == showId) sel.copy(autoTranscribe = enabled) else sel
      }
      state.copy(
        followedPodcasts = updatedList,
        selectedFollowedShow = updatedSelected,
      )
    }
    viewModelScope.launch {
      runCatching { api.setShowAutoDownload(showId, enabled) }
        .onSuccess { updated ->
          if (updated != null) {
            _uiState.update { state ->
              val refreshed = state.followedPodcasts.map {
                if (it.id == updated.id) updated else it
              }
              state.copy(
                followedPodcasts = sortFollowedPodcastsByLatestDate(refreshed, state.followingSort),
                selectedFollowedShow = state.selectedFollowedShow?.let { sel ->
                  if (sel.id == updated.id) updated else sel
                },
              )
            }
          }
        }
    }
  }

  fun unfollowShow(showId: String) {
    _uiState.update { state ->
      state.copy(
        followedPodcasts = state.followedPodcasts.filterNot { it.id == showId },
        selectedFollowedShow = state.selectedFollowedShow?.takeUnless { it.id == showId },
      )
    }
    syncAutoMediaLibrary()
    viewModelScope.launch {
      runCatching { api.unfollowPodcast(showId) }
    }
  }

  /**
   * Checks followed shows for newly published episodes. Any new episodes from shows
   * with Auto-download enabled are automatically added to Up Next and synced to ExoPlayer.
   */
  fun checkFollowedForNewEpisodes(
    showId: String? = null,
    queueLatestIfNoneNew: Boolean = false,
    silent: Boolean = false,
  ) {
    viewModelScope.launch {
      if (!silent) {
        _uiState.update { it.copy(isCheckingFollowed = true, followingStatusMessage = null) }
      }
      runCatching { api.checkFollowedPodcasts(showId, queueLatestIfNoneNew) }
        .onSuccess { res ->
          if (res == null) {
            if (!silent) {
              _uiState.update {
                it.copy(
                  isCheckingFollowed = false,
                  followingStatusMessage = "Could not check followed shows.",
                )
              }
            }
            return@onSuccess
          }

          val newEps = res.newEpisodes
          _uiState.update { state ->
            val sortedShows = if (res.podcasts.isNotEmpty()) {
              sortFollowedPodcastsByLatestDate(res.podcasts, state.followingSort)
            } else {
              state.followedPodcasts
            }
            val existingEpIds = state.episodes.map { it.id }.toSet()
            val mergedEpisodes = state.episodes + newEps.filter { it.id !in existingEpIds }

            val existingQueueIds = state.nextUpQueue.map { it.id }.toSet()
            val newlyQueued = newEps.filter { it.id !in existingQueueIds }
            // Auto-downloaded new episodes are automatically added to Up Next
            val updatedQueue = state.nextUpQueue + newlyQueued

            val msg = when {
              silent && newlyQueued.isEmpty() -> state.followingStatusMessage
              newlyQueued.isNotEmpty() ->
                "Auto-downloaded ${newlyQueued.size} new episode${if (newlyQueued.size == 1) "" else "s"} to Up Next."
              else ->
                "Checked ${res.checkedCount} show${if (res.checkedCount == 1) "" else "s"} — all caught up."
            }

            state.copy(
              isCheckingFollowed = false,
              followedPodcasts = sortedShows,
              episodes = mergedEpisodes,
              nextUpQueue = updatedQueue,
              followingStatusMessage = msg,
            )
          }

          if (newEps.isNotEmpty()) {
            syncUpcomingQueueToPlayer()
            syncPlaybackToCloud(force = true, includeNextUpOrder = true)
            processNextPendingTranscription()
          } else {
            syncAutoMediaLibrary()
          }
        }
        .onFailure { err ->
          if (!silent) {
            _uiState.update {
              it.copy(
                isCheckingFollowed = false,
                followingStatusMessage = err.message ?: "Failed to check followed shows.",
              )
            }
          }
        }
    }
  }

  fun openFollowedShow(show: FollowedPodcast) {
    _uiState.update {
      it.copy(
        selectedFollowedShow = show,
        selectedShowEpisodes = emptyList(),
        isLoadingShowEpisodes = true,
      )
    }
    viewModelScope.launch {
      runCatching { api.fetchRssFeed(show.feedUrl) }
        .onSuccess { feed ->
          _uiState.update { state ->
            if (state.selectedFollowedShow?.id != show.id) return@update state
            state.copy(
              selectedShowEpisodes = feed?.episodes ?: emptyList(),
              isLoadingShowEpisodes = false,
            )
          }
        }
        .onFailure {
          _uiState.update { it.copy(isLoadingShowEpisodes = false) }
        }
    }
  }

  fun closeFollowedShow() {
    _uiState.update {
      it.copy(
        selectedFollowedShow = null,
        selectedShowEpisodes = emptyList(),
        isLoadingShowEpisodes = false,
      )
    }
  }

  fun ingestFeedEpisode(
    ep: RssFeedEpisode,
    podcastTitle: String,
    fallbackArt: String?,
    mode: String, // "play" | "next" | "last"
  ) {
    val key = ep.guid.ifBlank { ep.audioUrl }
    viewModelScope.launch {
      _uiState.update { it.copy(ingestingFeedEpisodeGuid = key) }
      runCatching { api.ingestFeedEpisode(ep, podcastTitle, fallbackArt) }
        .onSuccess { record ->
          _uiState.update { it.copy(ingestingFeedEpisodeGuid = null) }
          if (record != null) {
            _uiState.update { state ->
              val updatedEps = if (state.episodes.any { it.id == record.id }) {
                state.episodes.map { if (it.id == record.id) record else it }
              } else {
                listOf(record) + state.episodes
              }
              state.copy(episodes = updatedEps)
            }
            when (mode) {
              "next" -> playNext(record)
              "last" -> playLast(record)
              else -> {
                closeFollowedShow()
                selectEpisode(record, autoPlay = true)
              }
            }
          }
        }
        .onFailure {
          _uiState.update { it.copy(ingestingFeedEpisodeGuid = null) }
        }
    }
  }

  fun setTab(tab: AppTab) {
    _uiState.update { it.copy(activeTab = tab) }
  }

  /**
   * Reorders the Next Up queue. Both automatic playback progression and
   * background transcription priority follow this exact order.
   */
  fun reorderNextUp(fromIndex: Int, toIndex: Int) {
    _uiState.update { state ->
      val list = state.nextUpQueue.toMutableList()
      if (fromIndex !in list.indices || toIndex !in list.indices || fromIndex == toIndex) {
        return@update state
      }
      val moved = list.removeAt(fromIndex)
      list.add(toIndex, moved)
      state.copy(nextUpQueue = list)
    }
    syncUpcomingQueueToPlayer()
    syncPlaybackToCloud(force = true, includeNextUpOrder = true)
    processNextPendingTranscription()
  }

  /**
   * Sorts the Next Up queue by episode publish date (newest or oldest first),
   * immediately updating ExoPlayer's native playlist and syncing to Firestore.
   */
  fun sortNextUpByDate(sort: QueueDateSort) {
    _uiState.update { state ->
      if (state.nextUpQueue.size < 2) return@update state
      state.copy(nextUpQueue = sortEpisodesByPubDate(state.nextUpQueue, sort))
    }
    syncUpcomingQueueToPlayer()
    syncPlaybackToCloud(force = true, includeNextUpOrder = true)
    processNextPendingTranscription()
  }

  private fun syncPlaybackToCloud(force: Boolean = false, includeNextUpOrder: Boolean = false) {
    val state = _uiState.value
    if (state.currentUser == null) return
    val now = System.currentTimeMillis()
    if (!force && now - lastCloudSyncAtMs < 10_000L) return
    lastCloudSyncAtMs = now

    val epId = state.selectedEpisode?.id
    val pos = state.positionMs
    if (epId != null) {
      cloudProgressByEpisode[epId] = EpisodePlaybackProgress(
        episodeId = epId,
        positionMs = pos,
        durationMs = state.durationMs,
        playbackRate = state.playbackSpeed,
      )
    }

    val req = PlaybackUpdateRequest(
      episodeId = epId,
      positionMs = if (epId != null) pos else null,
      durationMs = if (epId != null && state.durationMs > 0) state.durationMs else null,
      playbackRate = state.playbackSpeed,
      lastEpisodeId = epId,
      nextUpOrder = if (includeNextUpOrder) state.nextUpQueue.map { it.id } else null,
    )
    viewModelScope.launch {
      runCatching { api.savePlaybackState(req) }
    }
  }

  fun markCurrentEpisodeAsPlayed() {
    val state = _uiState.value
    val ep = state.selectedEpisode ?: return
    val wasPlaying = state.isPlaying || (mediaController?.isPlaying == true)
    mediaController?.pause()

    fun matchesCompleted(candidate: EpisodeRecord): Boolean =
      candidate.id == ep.id ||
        (ep.guid.isNotBlank() && candidate.guid == ep.guid) ||
        (ep.audioUrl.isNotBlank() && candidate.audioUrl == ep.audioUrl)

    val currentIdx = state.nextUpQueue.indexOfFirst(::matchesCompleted)
    val remaining = state.nextUpQueue.filterNot(::matchesCompleted)
    val nextEp = if (currentIdx >= 0) {
      remaining.getOrNull(currentIdx) ?: remaining.firstOrNull()
    } else {
      remaining.firstOrNull()
    }

    val finalDur = state.durationMs.takeIf { it > 0 }
      ?: ((ep.durationSec ?: 0.0) * 1000.0).toLong()

    cloudProgressByEpisode[ep.id] = EpisodePlaybackProgress(
      episodeId = ep.id,
      positionMs = finalDur,
      durationMs = finalDur,
      playbackRate = state.playbackSpeed,
      completed = true,
    )

    if (nextEp != null) {
      val nextSavedPos = cloudProgressByEpisode[nextEp.id]?.positionMs ?: 0L
      val nextDurMs = ((nextEp.durationSec ?: 0.0) * 1000.0).toLong()
      _uiState.update {
        it.copy(
          isPlaying = false,
          playedEpisodeIds = it.playedEpisodeIds + ep.id,
          nextUpQueue = remaining,
          selectedEpisode = nextEp,
          unpackMessages = emptyList(),
          positionMs = nextSavedPos,
          durationMs = nextDurMs,
        )
      }
      loadEpisodeAudio(nextEp, autoPlay = wasPlaying, startPositionMs = nextSavedPos)
    } else {
      // No next episode in Up Next: finish & clear playback immediately
      mediaController?.stop()
      mediaController?.clearMediaItems()
      _uiState.update {
        it.copy(
          isPlaying = false,
          playedEpisodeIds = it.playedEpisodeIds + ep.id,
          nextUpQueue = emptyList(),
          positionMs = finalDur,
          durationMs = finalDur,
        )
      }
      syncAutoMediaLibrary()
    }

    val req = PlaybackUpdateRequest(
      episodeId = ep.id,
      positionMs = finalDur,
      durationMs = finalDur,
      completed = true,
      sessionEnded = true,
      markPlayedEpisodeId = ep.id,
      lastEpisodeId = nextEp?.id ?: ep.id,
      nextUpOrder = remaining.map { it.id },
    )
    viewModelScope.launch {
      runCatching { api.savePlaybackState(req) }
    }
  }

  /**
   * Called when ExoPlayer automatically advances from a finished episode to the next queued
   * MediaItem inside PlaybackService (works even with screen locked in the car).
   */
  private fun handleAutoTransitionToEpisode(nextEpisodeId: String) {
    val state = _uiState.value
    val finishedEp = state.selectedEpisode
    if (finishedEp?.id == nextEpisodeId) return

    val nextEp = state.nextUpQueue.find { it.id == nextEpisodeId }
      ?: state.episodes.find { it.id == nextEpisodeId }
      ?: return

    val remaining = if (finishedEp != null) {
      state.nextUpQueue.filterNot { it.id == finishedEp.id }
    } else {
      state.nextUpQueue
    }

    if (finishedEp != null) {
      val finalDur = state.durationMs.takeIf { it > 0 }
        ?: ((finishedEp.durationSec ?: 0.0) * 1000.0).toLong()
      viewModelScope.launch {
        runCatching {
          api.savePlaybackState(
            PlaybackUpdateRequest(
              episodeId = finishedEp.id,
              positionMs = finalDur,
              durationMs = finalDur,
              completed = true,
              sessionEnded = true,
              markPlayedEpisodeId = finishedEp.id,
              lastEpisodeId = nextEp.id,
              nextUpOrder = remaining.map { it.id },
            ),
          )
        }
      }
    }

    if (state.sleepTimerEndOfEpisode) {
      mediaController?.pause()
      _uiState.update {
        it.copy(
          isPlaying = false,
          sleepTimerLabel = null,
          sleepTimerEndOfEpisode = false,
          playedEpisodeIds = if (finishedEp != null) it.playedEpisodeIds + finishedEp.id else it.playedEpisodeIds,
          nextUpQueue = remaining,
          selectedEpisode = nextEp,
          unpackMessages = emptyList(),
          positionMs = 0L,
          durationMs = ((nextEp.durationSec ?: 0.0) * 1000.0).toLong(),
        )
      }
      return
    }

    val savedPosMs = cloudProgressByEpisode[nextEp.id]?.positionMs ?: 0L
    val nextDurMs = ((nextEp.durationSec ?: 0.0) * 1000.0).toLong()
    val resumePosMs = if (savedPosMs > 2_000L && (nextDurMs == 0L || savedPosMs < nextDurMs - 15_000L)) {
      savedPosMs
    } else {
      0L
    }

    _uiState.update {
      it.copy(
        playedEpisodeIds = if (finishedEp != null) it.playedEpisodeIds + finishedEp.id else it.playedEpisodeIds,
        nextUpQueue = remaining,
        selectedEpisode = nextEp,
        unpackMessages = emptyList(),
        positionMs = resumePosMs,
        durationMs = nextDurMs,
        isPlaying = true,
      )
    }

    mediaController?.let { controller ->
      if (resumePosMs > 0L) {
        controller.seekTo(resumePosMs)
      }
      controller.setPlaybackSpeed(_uiState.value.playbackSpeed)
      if (!controller.playWhenReady) {
        controller.playWhenReady = true
        controller.play()
      }
    }
  }

  private fun playNextInQueue() {
    val state = _uiState.value
    val finishedEp = state.selectedEpisode
    val currentIdx = if (finishedEp != null) {
      state.nextUpQueue.indexOfFirst { it.id == finishedEp.id }
    } else {
      -1
    }
    val remaining = if (finishedEp != null) {
      state.nextUpQueue.filterNot { it.id == finishedEp.id }
    } else {
      state.nextUpQueue
    }
    val nextEp = if (currentIdx >= 0) {
      remaining.getOrNull(currentIdx) ?: remaining.firstOrNull()
    } else {
      remaining.firstOrNull()
    }

    if (finishedEp != null) {
      val finalDur = state.durationMs.takeIf { it > 0 }
        ?: ((finishedEp.durationSec ?: 0.0) * 1000.0).toLong()
      _uiState.update {
        it.copy(
          isPlaying = false,
          playedEpisodeIds = it.playedEpisodeIds + finishedEp.id,
          nextUpQueue = remaining,
        )
      }
      viewModelScope.launch {
        runCatching {
          api.savePlaybackState(
            PlaybackUpdateRequest(
              episodeId = finishedEp.id,
              positionMs = finalDur,
              durationMs = finalDur,
              completed = true,
              sessionEnded = true,
              markPlayedEpisodeId = finishedEp.id,
              lastEpisodeId = nextEp?.id ?: finishedEp.id,
              nextUpOrder = remaining.map { it.id },
            ),
          )
        }
      }
    }

    if (state.sleepTimerEndOfEpisode) {
      _uiState.update { it.copy(sleepTimerLabel = null, sleepTimerEndOfEpisode = false) }
      return
    }

    if (nextEp != null) {
      selectEpisode(nextEp, autoPlay = true)
    }
  }

  private fun processNextPendingTranscription() {
    val state = _uiState.value
    if (state.transcribingEpisodeId != null) return
    val nextPending = state.nextUpQueue.firstOrNull {
      it.segments.isEmpty() && it.audioUrl.isNotBlank()
    } ?: return

    _uiState.update {
      it.copy(transcribingEpisodeId = nextPending.id, transcribeProgressPct = 5)
    }
    viewModelScope.launch {
      runCatching {
        api.streamTranscribeEpisode(nextPending.id).collect { pct ->
          _uiState.update { it.copy(transcribeProgressPct = pct) }
        }
      }
      _uiState.update { it.copy(transcribingEpisodeId = null, transcribeProgressPct = 0) }
      refreshEpisodes()
    }
  }

  fun setLayoutMode(mode: PlayerLayoutMode) {
    _uiState.update { it.copy(layoutMode = mode) }
  }

  fun toggleTranscriptAutoScroll() {
    val next = !_uiState.value.transcriptAutoScroll
    prefs.edit().putBoolean("transcript_auto_scroll", next).apply()
    _uiState.update { it.copy(transcriptAutoScroll = next) }
    viewModelScope.launch {
      runCatching { api.savePlaybackState(PlaybackUpdateRequest(transcriptAutoScroll = next)) }
    }
  }

  fun addBookmark(timestampMs: Long, segmentText: String? = null) {
    val ep = _uiState.value.selectedEpisode ?: return
    viewModelScope.launch {
      val created = runCatching {
        api.createBookmark(
          CreateBookmarkRequest(
            episodeId = ep.id,
            podcastTitle = ep.podcastTitle,
            episodeTitle = ep.title,
            artworkUrl = ep.artworkUrl,
            timestampMs = timestampMs,
            segmentText = segmentText,
            attribute = "Bookmark",
          ),
        )
      }.getOrNull()
      if (created != null) {
        _uiState.update { state ->
          val existing = state.bookmarksByEpisode[ep.id].orEmpty()
          val updated = (existing + created).sortedBy { it.timestampMs }
          state.copy(
            bookmarksByEpisode = state.bookmarksByEpisode + (ep.id to updated),
            statusMessage = "Bookmarked at ${com.depthcasts.app.model.formatTimeMs(timestampMs)}",
          )
        }
      }
    }
  }

  fun openListeningSummary(episode: EpisodeRecord) {
    _uiState.update {
      it.copy(summaryEpisode = episode, summaryData = null, isLoadingSummary = true)
    }
    viewModelScope.launch {
      val data = runCatching { api.fetchListeningSummary(episode.id) }.getOrNull()
      _uiState.update {
        it.copy(summaryData = data, isLoadingSummary = false)
      }
    }
  }

  fun closeListeningSummary() {
    _uiState.update {
      it.copy(summaryEpisode = null, summaryData = null, isLoadingSummary = false, isGeneratingSummary = false)
    }
  }

  fun generateListeningSummary(forceRefresh: Boolean = false) {
    val ep = _uiState.value.summaryEpisode ?: return
    _uiState.update { it.copy(isGeneratingSummary = true) }
    viewModelScope.launch {
      val result = runCatching { api.generateListeningSummary(ep.id, forceRefresh) }.getOrNull()
      _uiState.update { state ->
        val nextData = state.summaryData?.copy(summary = result)
        state.copy(
          summaryData = nextData,
          isGeneratingSummary = false,
        )
      }
    }
  }

  fun toggleHighlights() {
    _uiState.update { it.copy(highlightsEnabled = !it.highlightsEnabled) }
  }

  fun toggleAutoSpeak() {
    val next = !_uiState.value.autoSpeakTts
    if (!next) stopTts()
    _uiState.update { it.copy(autoSpeakTts = next) }
  }

  fun setHandsFreeInvokerEnabled(enabled: Boolean) {
    prefs.edit().putBoolean("hands_free_invoker_enabled", enabled).apply()
    _uiState.update {
      it.copy(
        handsFreeInvokerEnabled = enabled,
        handsFreeStatus = if (enabled) "Starting listener…" else "Off",
      )
    }
    syncHandsFreeListener()
  }

  fun setPixelBudsTriggerEnabled(enabled: Boolean) {
    prefs.edit().putBoolean(PlaybackService.KEY_PIXEL_BUDS_TRIGGER, enabled).apply()
    _uiState.update { it.copy(pixelBudsTriggerEnabled = enabled) }
  }

  fun consumeAutoVoiceCapture() {
    _uiState.update { it.copy(pendingAutoVoiceCapture = false) }
  }

  private fun syncHandsFreeListener() {
    val s = _uiState.value
    // Keep listening whenever the user has enabled Hands-Free Invoker and Unpack/TTS isn't active,
    // so brief ExoPlayer audio-focus ducks or paused episodes don't self-cancel wake-phrase detection.
    if (s.handsFreeInvokerEnabled &&
      s.currentUser != null &&
      !s.isUnpackOpen &&
      !s.isSpeakingTts &&
      !PlaybackService.isHeadlessUnpackActive.value
    ) {
      handsFreeInvoker.start()
    } else {
      handsFreeInvoker.stop()
      if (s.handsFreeInvokerEnabled) {
        _uiState.update {
          it.copy(
            handsFreeStatus = if (s.isUnpackOpen) "Paused during Unpack" else "Standby",
          )
        }
      }
    }
  }

  private fun onHandsFreeKeywordTriggered(trailingQuestion: String?) {
    val hasQuestion = !trailingQuestion.isNullOrBlank()
    openUnpack(atTimestampMs = null, autoStartMic = false)
    if (hasQuestion) {
      sendUnpackPrompt(trailingQuestion!!)
    } else {
      // Wait briefly for HandsFreeInvoker to finish releasing the mic & playing the 160ms ack chime
      // before opening RecognizerIntent for the user's question.
      viewModelScope.launch {
        delay(320L)
        if (_uiState.value.isUnpackOpen) {
          _uiState.update { it.copy(pendingAutoVoiceCapture = true) }
        }
      }
    }
  }

  fun openUnpack(atTimestampMs: Long? = null, autoStartMic: Boolean = true) {
    handsFreeInvoker.stop()
    val anchor = atTimestampMs ?: _uiState.value.positionMs
    _uiState.update {
      it.copy(
        isUnpackOpen = true,
        isPlaying = false,
        unpackTimestampMs = anchor,
        pendingAutoVoiceCapture = autoStartMic,
      )
    }
    mediaController?.pause()
  }

  fun closeUnpack(resumeWithRewind: Boolean = false) {
    stopTts()
    val state = _uiState.value
    val rewindPos = if (resumeWithRewind) {
      (state.unpackTimestampMs - 5_000L).coerceAtLeast(0L)
    } else {
      state.positionMs
    }
    _uiState.update { it.copy(isUnpackOpen = false, pendingAutoVoiceCapture = false) }
    if (resumeWithRewind) {
      seekToMs(rewindPos)
    }
    val controller = mediaController
    val selected = state.selectedEpisode
    if (controller != null && selected != null) {
      if (controller.mediaItemCount == 0) {
        loadEpisodeAudio(selected, autoPlay = true, startPositionMs = rewindPos)
      } else {
        controller.playWhenReady = true
        controller.play()
      }
    }
    syncHandsFreeListener()
  }

  fun sendUnpackPrompt(prompt: String) {
    val trimmed = prompt.trim()
    val episode = _uiState.value.selectedEpisode ?: return
    if (trimmed.isEmpty() || _uiState.value.isUnpackStreaming) return

    stopTts()
    mediaController?.pause()
    val anchorMs = _uiState.value.unpackTimestampMs
    val priorHistory = _uiState.value.unpackMessages
    val userMsg = UnpackMessage(role = "user", content = trimmed, timestampMs = anchorMs)
    val assistantPlaceholder = UnpackMessage(role = "assistant", content = "", timestampMs = anchorMs)

    _uiState.update {
      it.copy(
        unpackMessages = priorHistory + userMsg + assistantPlaceholder,
        isUnpackStreaming = true,
      )
    }

    viewModelScope.launch {
      val buffer = StringBuilder()
      runCatching {
        api.streamUnpack(
          episodeId = episode.id,
          currentTimestampMs = anchorMs,
          userMessage = trimmed,
          history = priorHistory,
        ).collect { delta ->
          buffer.append(delta)
          val updatedText = buffer.toString()
          _uiState.update { state ->
            val msgs = state.unpackMessages.toMutableList()
            if (msgs.isNotEmpty()) {
              msgs[msgs.lastIndex] = msgs.last().copy(content = updatedText)
            }
            state.copy(unpackMessages = msgs)
          }
        }
      }.onFailure { err ->
        val errMsg = err.message ?: "Unpack request failed."
        _uiState.update { state ->
          val msgs = state.unpackMessages.toMutableList()
          if (msgs.isNotEmpty()) {
            msgs[msgs.lastIndex] = msgs.last().copy(content = "Error: $errMsg")
          }
          state.copy(unpackMessages = msgs)
        }
      }

      _uiState.update { it.copy(isUnpackStreaming = false) }

      val finalReply = buffer.toString().trim()
      if (finalReply.isNotEmpty() && _uiState.value.autoSpeakTts) {
        speakWithChirpTts(finalReply)
      }
    }
  }

  /**
   * Ensures any lingering Bluetooth HFP/SCO voice-call route from speech recognition has torn down
   * and gives car Bluetooth head units a brief moment to switch back to A2DP stereo media audio.
   */
  private suspend fun prepareBluetoothMediaRoute() {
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

    // Wait up to 1.2s if the system is still transitioning out of MODE_IN_COMMUNICATION / CALL
    var waited = 0
    while (am.mode != AudioManager.MODE_NORMAL && waited < 12) {
      delay(100L)
      waited += 1
    }

    // Car Bluetooth head units need a short settle window after HFP teardown to unmute A2DP
    val hasBluetoothA2dp = runCatching {
      am.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { dev ->
        dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
          dev.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
          dev.type == AudioDeviceInfo.TYPE_BLE_SPEAKER
      }
    }.getOrDefault(false)
    if (hasBluetoothA2dp) {
      delay(400L)
    }
  }

  private fun requestTtsAudioFocus() {
    val am = audioManager ?: return
    abandonTtsAudioFocus()
    val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      .setAudioAttributes(ttsAudioAttributes)
      .setWillPauseWhenDucked(false)
      .setAcceptsDelayedFocusGain(false)
      .setOnAudioFocusChangeListener { focusChange ->
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
          stopTts()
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

  private fun speakWithChirpTts(text: String) {
    stopTts()
    mediaController?.pause()
    val myGen = ttsGeneration
    ttsJob = viewModelScope.launch {
      _uiState.update { it.copy(isSpeakingTts = true) }
      runCatching {
        val bytes = api.synthesizeSpeech(text)
        if (!isActive || myGen != ttsGeneration) return@runCatching
        if (bytes.isEmpty()) {
          _uiState.update { it.copy(isSpeakingTts = false) }
          return@runCatching
        }
        val tmpFile = File.createTempFile("depthcasts_tts_", ".mp3", getApplication<Application>().cacheDir)
        tmpFile.writeBytes(bytes)
        if (!isActive || myGen != ttsGeneration) {
          tmpFile.delete()
          return@runCatching
        }

        // Release any lingering Bluetooth HFP/SCO mic channel and acquire USAGE_MEDIA focus
        // so car Bluetooth A2DP speakers actively route the TTS response.
        mediaController?.pause()
        prepareBluetoothMediaRoute()
        if (!isActive || myGen != ttsGeneration) {
          tmpFile.delete()
          return@runCatching
        }
        requestTtsAudioFocus()

        val mp = MediaPlayer().apply {
          setAudioAttributes(ttsAudioAttributes)
          setDataSource(tmpFile.absolutePath)
          setVolume(1.0f, 1.0f)
          setOnCompletionListener {
            abandonTtsAudioFocus()
            if (myGen == ttsGeneration) {
              _uiState.update { s -> s.copy(isSpeakingTts = false) }
            }
            tmpFile.delete()
          }
          setOnErrorListener { _, _, _ ->
            abandonTtsAudioFocus()
            if (myGen == ttsGeneration) {
              _uiState.update { s -> s.copy(isSpeakingTts = false) }
            }
            tmpFile.delete()
            true
          }
          prepare()
          mediaController?.pause()
          start()
        }
        if (!isActive || myGen != ttsGeneration) {
          abandonTtsAudioFocus()
          runCatching {
            mp.stop()
            mp.release()
          }
          tmpFile.delete()
          return@runCatching
        }
        ttsPlayer = mp
      }.onFailure {
        abandonTtsAudioFocus()
        if (myGen == ttsGeneration) {
          _uiState.update { it.copy(isSpeakingTts = false) }
        }
      }
    }
  }

  fun stopTts() {
    ttsGeneration += 1L
    ttsJob?.cancel()
    ttsJob = null
    abandonTtsAudioFocus()
    runCatching {
      ttsPlayer?.stop()
      ttsPlayer?.release()
    }
    ttsPlayer = null
    _uiState.update { it.copy(isSpeakingTts = false) }
  }

  fun openShowNotes(episode: EpisodeRecord) {
    val latest = _uiState.value.episodes.find { it.id == episode.id }
      ?: _uiState.value.selectedEpisode?.takeIf { it.id == episode.id }
      ?: episode
    _uiState.update {
      it.copy(
        showNotesEpisode = latest,
        showNotesError = null,
      )
    }
    loadCompleteShowNotes(latest, force = false)
  }

  fun closeShowNotes() {
    _uiState.update {
      it.copy(
        showNotesEpisode = null,
        isLoadingShowNotes = false,
        showNotesError = null,
      )
    }
  }

  fun loadCompleteShowNotes(episode: EpisodeRecord, force: Boolean = false) {
    if (!force && episode.id in fetchedFullShowNotesIds) return
    fetchedFullShowNotesIds.add(episode.id)
    viewModelScope.launch {
      _uiState.update { it.copy(isLoadingShowNotes = true, showNotesError = null) }
      runCatching { api.fetchCompleteShowNotes(episode) }
        .onSuccess { res ->
          val fullDesc = res?.description?.trim().orEmpty()
          if (res?.found == true && fullDesc.isNotEmpty()) {
            _uiState.update { state ->
              val currentDesc = state.showNotesEpisode
                ?.takeIf { it.id == episode.id }
                ?.description
                ?.trim()
                .orEmpty()
              val bestDesc = if (fullDesc.length >= currentDesc.length) fullDesc else currentDesc
              fun upgrade(ep: EpisodeRecord): EpisodeRecord =
                if (ep.id == episode.id) {
                  ep.copy(
                    description = bestDesc,
                    pubDate = ep.pubDate ?: res.pubDate,
                    durationSec = ep.durationSec ?: res.durationSec,
                  )
                } else {
                  ep
                }
              state.copy(
                episodes = state.episodes.map(::upgrade),
                nextUpQueue = state.nextUpQueue.map(::upgrade),
                selectedEpisode = state.selectedEpisode?.let(::upgrade),
                showNotesEpisode = state.showNotesEpisode?.let(::upgrade),
                isLoadingShowNotes = false,
                showNotesError = null,
              )
            }
          } else {
            _uiState.update { it.copy(isLoadingShowNotes = false) }
          }
        }
        .onFailure { err ->
          fetchedFullShowNotesIds.remove(episode.id)
          _uiState.update {
            it.copy(
              isLoadingShowNotes = false,
              showNotesError = err.message ?: "Could not load full show notes from RSS.",
            )
          }
        }
    }
  }

  fun activeSegmentFor(episode: EpisodeRecord?, timeMs: Long): TranscriptSegment? {
    val segs = episode?.segments ?: return null
    return segs.lastOrNull { it.startMs <= timeMs } ?: segs.firstOrNull()
  }

  override fun onCleared() {
    sleepTimerJob?.cancel()
    castTargetMonitor.stop()
    handsFreeInvoker.stop()
    stopTts()
    controllerFuture?.let { MediaController.releaseFuture(it) }
    super.onCleared()
  }
}
