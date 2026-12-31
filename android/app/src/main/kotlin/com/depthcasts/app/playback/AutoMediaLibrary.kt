package com.depthcasts.app.playback

import android.content.Context
import android.net.Uri
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import com.depthcasts.app.BuildConfig
import com.depthcasts.app.auth.SessionPersistence
import com.depthcasts.app.model.EpisodeRecord
import com.depthcasts.app.model.FollowedPodcast
import com.depthcasts.app.model.QueueDateSort
import com.depthcasts.app.model.formatEpisodePubDate
import com.depthcasts.app.model.sortFollowedPodcastsByLatestDate
import com.depthcasts.app.network.DepthcastsApiClient
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Shared in-process media catalog for Android Auto / MediaLibraryService browsing.
 * Kept live-synced by DepthcastsViewModel and capable of self-hydrating directly from
 * the Depthcasts API on a cold Android Auto launch (when the phone UI hasn't opened yet).
 */
object AutoMediaLibrary {
  const val ROOT_ID = "depthcasts_root"
  const val NODE_UP_NEXT = "depthcasts_up_next"
  const val NODE_FOLLOWING = "depthcasts_following"
  const val NODE_ALL_EPISODES = "depthcasts_all_episodes"
  const val SHOW_PREFIX = "show:"

  // Android Auto MediaConstants content style hints (list vs grid)
  const val CONTENT_STYLE_SUPPORTED = "android.media.browse.CONTENT_STYLE_SUPPORTED"
  const val CONTENT_STYLE_BROWSABLE_HINT = "android.media.browse.CONTENT_STYLE_BROWSABLE_HINT"
  const val CONTENT_STYLE_PLAYABLE_HINT = "android.media.browse.CONTENT_STYLE_PLAYABLE_HINT"
  const val CONTENT_STYLE_LIST_ITEM_HINT_VALUE = 1

  @Volatile
  private var nextUpQueue: List<EpisodeRecord> = emptyList()

  @Volatile
  private var allEpisodes: List<EpisodeRecord> = emptyList()

  @Volatile
  private var followedShows: List<FollowedPodcast> = emptyList()

  @Volatile
  private var onCatalogUpdatedListener: (() -> Unit)? = null

  private val hydrateMutex = Mutex()
  private val showEpisodesCache = mutableMapOf<String, List<EpisodeRecord>>()

  fun setOnCatalogUpdatedListener(listener: (() -> Unit)?) {
    onCatalogUpdatedListener = listener
  }

  fun updateCatalog(
    nextUp: List<EpisodeRecord>,
    episodes: List<EpisodeRecord>,
    shows: List<FollowedPodcast>,
  ) {
    nextUpQueue = nextUp
    allEpisodes = episodes
    followedShows = sortFollowedPodcastsByLatestDate(shows, QueueDateSort.NewestFirst)
    onCatalogUpdatedListener?.invoke()
  }

  fun clear() {
    nextUpQueue = emptyList()
    allEpisodes = emptyList()
    followedShows = emptyList()
    showEpisodesCache.clear()
    onCatalogUpdatedListener?.invoke()
  }

  /**
   * If Android Auto connects on a cold boot before MainActivity has fetched episodes,
   * hydrate directly from the persisted 30-day mobile Bearer session token.
   */
  suspend fun ensureHydrated(context: Context) {
    if (allEpisodes.isNotEmpty() || nextUpQueue.isNotEmpty() || followedShows.isNotEmpty()) return
    hydrateMutex.withLock {
      if (allEpisodes.isNotEmpty() || nextUpQueue.isNotEmpty() || followedShows.isNotEmpty()) return
      val prefs = context.getSharedPreferences(PlaybackService.PREFS_NAME, Context.MODE_PRIVATE)
      val session = SessionPersistence.load(prefs) ?: return
      val api = DepthcastsApiClient().apply { sessionToken = session.token }

      val eps = runCatching { api.fetchEpisodes() }.getOrDefault(emptyList())
      val playback = runCatching { api.fetchPlaybackState() }.getOrNull()
      val shows = runCatching { api.fetchFollowedPodcasts() }.getOrDefault(emptyList())

      val byId = eps.associateBy { it.id }
      val playedIds = playback?.playedEpisodeIds.orEmpty().toSet()
      val mergedQueue = if (playback?.nextUpOrder != null) {
        playback.nextUpOrder.mapNotNull { byId[it] }.filter { it.id !in playedIds }
      } else {
        eps.filter { it.id !in playedIds }
      }

      nextUpQueue = mergedQueue
      allEpisodes = eps
      followedShows = sortFollowedPodcastsByLatestDate(shows, QueueDateSort.NewestFirst)
      onCatalogUpdatedListener?.invoke()
    }
  }

  fun getRootItem(): MediaItem = buildFolderItem(
    mediaId = ROOT_ID,
    title = "Depthcasts",
    subtitle = "AI Podcast Player",
    mediaType = MediaMetadata.MEDIA_TYPE_FOLDER_MIXED,
  )

  fun getRootChildren(): List<MediaItem> = listOf(
    buildFolderItem(
      mediaId = NODE_UP_NEXT,
      title = "Up Next (${nextUpQueue.size})",
      subtitle = "Your playback queue",
      mediaType = MediaMetadata.MEDIA_TYPE_FOLDER_PLAYLISTS,
    ),
    buildFolderItem(
      mediaId = NODE_FOLLOWING,
      title = "Following (${followedShows.size})",
      subtitle = "Ordered by latest episode",
      mediaType = MediaMetadata.MEDIA_TYPE_FOLDER_PODCASTS,
    ),
    buildFolderItem(
      mediaId = NODE_ALL_EPISODES,
      title = "All Episodes (${allEpisodes.size})",
      subtitle = "Your Depthcasts library",
      mediaType = MediaMetadata.MEDIA_TYPE_FOLDER_PODCASTS,
    ),
  )

  suspend fun getChildren(context: Context, parentId: String): List<MediaItem> {
    if (parentId == ROOT_ID) {
      return getRootChildren()
    }
    ensureHydrated(context)
    return when {
      parentId == ROOT_ID -> getRootChildren()
      parentId == NODE_UP_NEXT -> nextUpQueue.filter { it.audioUrl.isNotBlank() }.map(::toPlayableMediaItem)
      parentId == NODE_ALL_EPISODES -> allEpisodes.filter { it.audioUrl.isNotBlank() }.map(::toPlayableMediaItem)
      parentId == NODE_FOLLOWING -> followedShows.map(::toShowFolderItem)
      parentId.startsWith(SHOW_PREFIX) -> {
        val showId = parentId.removePrefix(SHOW_PREFIX)
        getEpisodesForShow(context, showId).map(::toPlayableMediaItem)
      }
      else -> emptyList()
    }
  }

  private suspend fun getEpisodesForShow(context: Context, showId: String): List<EpisodeRecord> {
    showEpisodesCache[showId]?.let { cached -> if (cached.isNotEmpty()) return cached }
    val show = followedShows.find { it.id == showId } ?: return emptyList()

    // First look in already-loaded library episodes for this show
    val localMatches = allEpisodes.filter {
      it.podcastTitle.equals(show.podcastTitle, ignoreCase = true) && it.audioUrl.isNotBlank()
    }

    // Fetch fresh reverse-chronological RSS episodes via backend if authenticated
    val prefs = context.getSharedPreferences(PlaybackService.PREFS_NAME, Context.MODE_PRIVATE)
    val session = SessionPersistence.load(prefs)
    if (session != null && show.feedUrl.isNotBlank()) {
      val api = DepthcastsApiClient().apply { sessionToken = session.token }
      val feed = runCatching { api.fetchRssFeed(show.feedUrl) }.getOrNull()
      if (feed != null && feed.episodes.isNotEmpty()) {
        val mapped = feed.episodes
          .filter { it.audioUrl.isNotBlank() }
          .take(40)
          .map { ep ->
            val existing = allEpisodes.find {
              it.guid == ep.guid || it.audioUrl == ep.audioUrl
            }
            existing ?: EpisodeRecord(
              id = ep.guid.ifBlank { ep.audioUrl },
              guid = ep.guid,
              title = ep.title,
              podcastTitle = show.podcastTitle,
              description = ep.description,
              pubDate = ep.pubDate,
              durationSec = ep.durationSec,
              artworkUrl = ep.artworkUrl ?: show.artworkUrl,
              audioUrl = ep.audioUrl,
            )
          }
        showEpisodesCache[showId] = mapped
        return mapped
      }
    }

    return localMatches
  }

  fun findPlayableItemById(mediaId: String): MediaItem? {
    val fromQueue = nextUpQueue.find { it.id == mediaId }
    if (fromQueue != null && fromQueue.audioUrl.isNotBlank()) {
      return toPlayableMediaItem(fromQueue)
    }
    val fromAll = allEpisodes.find { it.id == mediaId }
    if (fromAll != null && fromAll.audioUrl.isNotBlank()) {
      return toPlayableMediaItem(fromAll)
    }
    for (eps in showEpisodesCache.values) {
      val hit = eps.find { it.id == mediaId || it.guid == mediaId }
      if (hit != null && hit.audioUrl.isNotBlank()) {
        return toPlayableMediaItem(hit)
      }
    }
    return null
  }

  fun getResumptionPlaylist(): List<MediaItem> {
    val list = if (nextUpQueue.isNotEmpty()) nextUpQueue else allEpisodes
    return list.filter { it.audioUrl.isNotBlank() }.take(15).map(::toPlayableMediaItem)
  }

  fun resolveMediaItems(requested: List<MediaItem>): List<MediaItem> {
    return requested.map { item ->
      if (item.localConfiguration?.uri != null) {
        item
      } else {
        findPlayableItemById(item.mediaId) ?: item
      }
    }
  }

  fun buildRootExtras(): Bundle = Bundle().apply {
    putBoolean(CONTENT_STYLE_SUPPORTED, true)
    putInt(CONTENT_STYLE_BROWSABLE_HINT, CONTENT_STYLE_LIST_ITEM_HINT_VALUE)
    putInt(CONTENT_STYLE_PLAYABLE_HINT, CONTENT_STYLE_LIST_ITEM_HINT_VALUE)
  }

  private fun resolveArtworkUri(rawUrl: String?): Uri {
    val raw = rawUrl?.trim().orEmpty()
    val resolved = when {
      raw.startsWith("http://") || raw.startsWith("https://") -> raw
      raw.startsWith("/") -> "${BuildConfig.API_BASE_URL.trimEnd('/')}$raw"
      raw.isNotEmpty() -> "${BuildConfig.API_BASE_URL.trimEnd('/')}/$raw"
      else -> "${BuildConfig.API_BASE_URL.trimEnd('/')}/icons/icon-512.png"
    }
    return Uri.parse(resolved)
  }

  private fun buildFolderItem(
    mediaId: String,
    title: String,
    subtitle: String? = null,
    artworkUrl: String? = null,
    mediaType: Int = MediaMetadata.MEDIA_TYPE_FOLDER_MIXED,
  ): MediaItem {
    val metadata = MediaMetadata.Builder()
      .setTitle(title)
      .setDisplayTitle(title)
      .setSubtitle(subtitle)
      .setArtworkUri(resolveArtworkUri(artworkUrl))
      .setIsBrowsable(true)
      .setIsPlayable(false)
      .setMediaType(mediaType)
      .build()
    return MediaItem.Builder()
      .setMediaId(mediaId)
      .setMediaMetadata(metadata)
      .build()
  }

  private fun toShowFolderItem(show: FollowedPodcast): MediaItem {
    val latestDate = formatEpisodePubDate(show.latestPubDate)
    val subtitle = buildString {
      if (latestDate != null) append("Latest: $latestDate")
      if (!show.latestEpisodeTitle.isNullOrBlank()) {
        if (isNotEmpty()) append(" · ")
        append(show.latestEpisodeTitle)
      }
    }.ifBlank { show.author }

    return buildFolderItem(
      mediaId = "$SHOW_PREFIX${show.id}",
      title = show.podcastTitle,
      subtitle = subtitle,
      artworkUrl = show.artworkUrl,
      mediaType = MediaMetadata.MEDIA_TYPE_PODCAST,
    )
  }

  fun toPlayableMediaItem(episode: EpisodeRecord): MediaItem {
    val pubDate = formatEpisodePubDate(episode.pubDate)
    val subtitle = if (pubDate != null) {
      "${episode.podcastTitle} · $pubDate"
    } else {
      episode.podcastTitle
    }
    val metadata = MediaMetadata.Builder()
      .setTitle(episode.title)
      .setDisplayTitle(episode.title)
      .setArtist(episode.podcastTitle)
      .setSubtitle(subtitle)
      .setAlbumTitle("Depthcasts")
      .setArtworkUri(resolveArtworkUri(episode.artworkUrl))
      .setIsBrowsable(false)
      .setIsPlayable(true)
      .setMediaType(MediaMetadata.MEDIA_TYPE_PODCAST_EPISODE)
      .build()
    return MediaItem.Builder()
      .setMediaId(episode.id)
      .setUri(episode.audioUrl)
      .setMediaMetadata(metadata)
      .build()
  }
}
