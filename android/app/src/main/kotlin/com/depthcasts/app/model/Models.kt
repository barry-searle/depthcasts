package com.depthcasts.app.model

import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

@Serializable
data class TranscriptSegment(
  val startMs: Long = 0L,
  val endMs: Long = 0L,
  val speaker: String? = null,
  val text: String = "",
)

@Serializable
data class EpisodeRecord(
  val id: String,
  val guid: String = "",
  val title: String,
  val podcastTitle: String,
  val description: String? = null,
  val pubDate: String? = null,
  val durationSec: Double? = null,
  val artworkUrl: String? = null,
  val audioUrl: String = "",
  val transcriptStatus: String = "ready",
  val segments: List<TranscriptSegment> = emptyList(),
)

@Serializable
data class EpisodesResponse(
  val episodes: List<EpisodeRecord> = emptyList(),
)

@Serializable
data class UnpackMessage(
  val role: String, // "user" | "assistant"
  val content: String,
  val timestampMs: Long? = null,
)

@Serializable
data class MobileAuthRequest(
  val idToken: String,
)

@Serializable
data class MobileUser(
  val email: String,
  val name: String? = null,
  val level: String = "user",
)

@Serializable
data class MobileAuthResponse(
  val token: String,
  val user: MobileUser,
)

@Serializable
data class UnpackRequest(
  val episodeId: String,
  val currentTimestampMs: Long,
  val userMessage: String,
  val history: List<UnpackMessage> = emptyList(),
)

@Serializable
data class TtsRequest(
  val text: String,
)

@Serializable
data class EpisodePlaybackProgress(
  val episodeId: String = "",
  val positionMs: Long = 0L,
  val durationMs: Long? = null,
  val playbackRate: Float? = null,
  val completed: Boolean? = null,
  val updatedAt: String = "",
)

@Serializable
data class UserPlaybackState(
  val lastEpisodeId: String? = null,
  val nextUpOrder: List<String>? = null,
  val playedEpisodeIds: List<String> = emptyList(),
  val transcriptAutoScroll: Boolean? = null,
  val progressByEpisode: Map<String, EpisodePlaybackProgress> = emptyMap(),
  val updatedAt: String = "",
)

@Serializable
data class PlaybackStateResponse(
  val email: String = "",
  val state: UserPlaybackState = UserPlaybackState(),
)

@Serializable
data class PlaybackUpdateRequest(
  val episodeId: String? = null,
  val positionMs: Long? = null,
  val durationMs: Long? = null,
  val playbackRate: Float? = null,
  val completed: Boolean? = null,
  val sessionEnded: Boolean? = null,
  val markPlayedEpisodeId: String? = null,
  val lastEpisodeId: String? = null,
  val nextUpOrder: List<String>? = null,
  val transcriptAutoScroll: Boolean? = null,
)

@Serializable
data class EpisodeBookmark(
  val id: String = "",
  val episodeId: String = "",
  val podcastTitle: String = "",
  val episodeTitle: String = "",
  val timestampMs: Long = 0L,
  val segmentText: String? = null,
  val attribute: String = "Bookmark",
  val question: String? = null,
  val response: String? = null,
  val createdAt: String = "",
)

@Serializable
data class BookmarksResponse(
  val bookmarks: List<EpisodeBookmark> = emptyList(),
)

@Serializable
data class CreateBookmarkRequest(
  val episodeId: String,
  val podcastTitle: String,
  val episodeTitle: String,
  val artworkUrl: String? = null,
  val timestampMs: Long,
  val segmentText: String? = null,
  val attribute: String = "Bookmark",
)

@Serializable
data class CreateBookmarkResponse(
  val bookmark: EpisodeBookmark? = null,
)

@Serializable
data class ListeningSummaryResult(
  val episodeId: String = "",
  val podcastTitle: String = "",
  val episodeTitle: String = "",
  val thesis: String = "",
  val perspectiveShift: String = "",
  val verdict: String = "nuanced",
  val verdictLabel: String = "",
  val verdictExplanation: String = "",
  val generatedAt: String = "",
)

@Serializable
data class ListeningSummaryResponse(
  val episodeId: String = "",
  val podcastTitle: String = "",
  val episodeTitle: String = "",
  val lastListenedAt: String? = null,
  val completedAt: String? = null,
  val listenedSec: Long = 0L,
  val durationSec: Long = 0L,
  val questionCount: Int = 0,
  val bookmarkCount: Int = 0,
  val bookmarks: List<EpisodeBookmark> = emptyList(),
  val summary: ListeningSummaryResult? = null,
)

@Serializable
data class GenerateSummaryResponse(
  val summary: ListeningSummaryResult? = null,
)

@Serializable
data class ShowNotesRequest(
  val episodeId: String? = null,
  val podcastTitle: String,
  val title: String,
  val guid: String? = null,
  val audioUrl: String? = null,
)

@Serializable
data class ShowNotesResponse(
  val found: Boolean = false,
  val feedUrl: String? = null,
  val description: String? = null,
  val pubDate: String? = null,
  val durationSec: Double? = null,
)

@Serializable
data class FollowedPodcast(
  val id: String,
  val feedUrl: String,
  val podcastTitle: String,
  val author: String? = null,
  val artworkUrl: String? = null,
  val description: String? = null,
  val autoTranscribe: Boolean = true,
  val lastCheckedAt: String? = null,
  val latestEpisodeTitle: String? = null,
  val latestPubDate: String? = null,
  val followedAt: String = "",
)

@Serializable
data class FollowedPodcastsResponse(
  val podcasts: List<FollowedPodcast> = emptyList(),
)

@Serializable
data class UpdateFollowingRequest(
  val id: String,
  val autoTranscribe: Boolean,
  val autoDownload: Boolean,
)

@Serializable
data class UpdateFollowingResponse(
  val podcast: FollowedPodcast? = null,
)

@Serializable
data class CheckFollowingRequest(
  val id: String? = null,
  val queueLatestIfNoneNew: Boolean = false,
)

@Serializable
data class CheckFollowingResponse(
  val checkedCount: Int = 0,
  val newEpisodes: List<EpisodeRecord> = emptyList(),
  val podcasts: List<FollowedPodcast> = emptyList(),
)

@Serializable
data class RssFeedEpisode(
  val guid: String,
  val title: String,
  val description: String? = null,
  val pubDate: String? = null,
  val durationSec: Double? = null,
  val artworkUrl: String? = null,
  val audioUrl: String = "",
  val transcriptUrl: String? = null,
  val transcriptType: String? = null,
)

@Serializable
data class RssFeedResponse(
  val podcastTitle: String = "",
  val podcastDescription: String? = null,
  val artworkUrl: String? = null,
  val feedUrl: String = "",
  val episodes: List<RssFeedEpisode> = emptyList(),
)

@Serializable
data class IngestEpisodeRequest(
  val guid: String,
  val audioUrl: String,
  val transcriptUrl: String? = null,
  val transcriptType: String? = null,
  val title: String,
  val podcastTitle: String,
  val description: String? = null,
  val pubDate: String? = null,
  val durationSec: Double? = null,
  val artworkUrl: String? = null,
)

@Serializable
data class IngestEpisodeResponse(
  val episode: EpisodeRecord? = null,
)

fun sortFollowedPodcastsByLatestDate(
  shows: List<FollowedPodcast>,
  sort: QueueDateSort = QueueDateSort.NewestFirst,
): List<FollowedPodcast> {
  // Ensure each followed show appears exactly once (deduplicated by normalized feedUrl)
  val unique = LinkedHashMap<String, FollowedPodcast>()
  for (show in shows) {
    val key = show.feedUrl.trim().lowercase().ifEmpty { show.id }
    if (!unique.containsKey(key)) unique[key] = show
  }
  return unique.values
    .mapIndexed { idx, show ->
      Triple(show, idx, parsePubDateEpochMs(show.latestPubDate ?: show.followedAt))
    }
    .sortedWith { a, b ->
      val ta = a.third
      val tb = b.third
      when {
        ta != null && tb != null -> {
          val cmp = if (sort == QueueDateSort.NewestFirst) tb.compareTo(ta) else ta.compareTo(tb)
          if (cmp != 0) cmp else a.second.compareTo(b.second)
        }
        ta != null -> -1
        tb != null -> 1
        else -> a.second.compareTo(b.second)
      }
    }
    .map { it.first }
}

enum class PlayerLayoutMode(val label: String) {
  Artwork("Artwork"),
  Transcript("Transcript"),
  Highlights("Highlights"),
  Split("Split"),
}

enum class AppTab(val label: String) {
  Player("Player"),
  NextUp("Next Up"),
  Search("Search"),
  Following("Following"),
  Settings("Settings"),
}

enum class QueueDateSort {
  NewestFirst,
  OldestFirst,
}

private val displayPubDateFormatter: DateTimeFormatter =
  DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)

private val fallbackRssDateFormatters: List<DateTimeFormatter> = listOf(
  DateTimeFormatter.RFC_1123_DATE_TIME,
  DateTimeFormatter.ofPattern("EEE, d MMM yyyy HH:mm:ss zzz", Locale.US),
  DateTimeFormatter.ofPattern("EEE, dd MMM yyyy HH:mm:ss Z", Locale.US),
  DateTimeFormatter.ofPattern("d MMM yyyy HH:mm:ss zzz", Locale.US),
  DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss", Locale.US),
)

fun parsePubDateEpochMs(raw: String?): Long? {
  val trimmed = raw?.trim().orEmpty()
  if (trimmed.isEmpty()) return null
  runCatching { Instant.parse(trimmed).toEpochMilli() }.getOrNull()?.let { return it }
  runCatching { OffsetDateTime.parse(trimmed).toInstant().toEpochMilli() }.getOrNull()?.let { return it }
  runCatching { ZonedDateTime.parse(trimmed).toInstant().toEpochMilli() }.getOrNull()?.let { return it }
  for (fmt in fallbackRssDateFormatters) {
    runCatching { ZonedDateTime.parse(trimmed, fmt).toInstant().toEpochMilli() }.getOrNull()?.let { return it }
  }
  runCatching {
    LocalDate.parse(trimmed.take(10)).atStartOfDay(ZoneId.of("UTC")).toInstant().toEpochMilli()
  }.getOrNull()?.let { return it }
  return null
}

fun formatEpisodePubDate(raw: String?): String? {
  val trimmed = raw?.trim().orEmpty()
  if (trimmed.isEmpty()) return null
  val epochMs = parsePubDateEpochMs(trimmed) ?: return trimmed
  return runCatching {
    Instant.ofEpochMilli(epochMs).atZone(ZoneId.systemDefault()).format(displayPubDateFormatter)
  }.getOrDefault(trimmed)
}

fun sortEpisodesByPubDate(
  episodes: List<EpisodeRecord>,
  sort: QueueDateSort,
): List<EpisodeRecord> {
  return episodes
    .mapIndexed { idx, ep -> Triple(ep, idx, parsePubDateEpochMs(ep.pubDate)) }
    .sortedWith { a, b ->
      val ta = a.third
      val tb = b.third
      when {
        ta != null && tb != null -> {
          val cmp = if (sort == QueueDateSort.NewestFirst) tb.compareTo(ta) else ta.compareTo(tb)
          if (cmp != 0) cmp else a.second.compareTo(b.second)
        }
        ta != null -> -1
        tb != null -> 1
        else -> a.second.compareTo(b.second)
      }
    }
    .map { it.first }
}

fun formatTimeMs(ms: Long): String {
  val totalSec = (ms.coerceAtLeast(0L) / 1000L)
  val hours = totalSec / 3600
  val minutes = (totalSec % 3600) / 60
  val seconds = totalSec % 60
  return if (hours > 0) {
    "%d:%02d:%02d".format(hours, minutes, seconds)
  } else {
    "%d:%02d".format(minutes, seconds)
  }
}
