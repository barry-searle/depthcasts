package com.depthcasts.app.model

import kotlinx.serialization.Serializable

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
  val lastEpisodeId: String? = null,
  val nextUpOrder: List<String>? = null,
  val transcriptAutoScroll: Boolean? = null,
)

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
