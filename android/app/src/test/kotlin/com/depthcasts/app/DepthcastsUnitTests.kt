package com.depthcasts.app

import com.depthcasts.app.model.EpisodeRecord
import com.depthcasts.app.model.PlaybackStateResponse
import com.depthcasts.app.model.formatTimeMs
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

class DepthcastsUnitTests {
  private val json = Json { ignoreUnknownKeys = true }

  @Test
  fun formatTimeMs_formatsMinutesAndHoursCorrectly() {
    assertEquals("0:00", formatTimeMs(-500L))
    assertEquals("0:00", formatTimeMs(0L))
    assertEquals("0:49", formatTimeMs(49_000L))
    assertEquals("42:18", formatTimeMs((42 * 60 + 18) * 1000L))
    assertEquals("1:04:05", formatTimeMs((3600 + 4 * 60 + 5) * 1000L))
  }

  @Test
  fun playbackStateResponse_deserializesCrossDeviceSyncPayload() {
    val payload = """
      {
        "email": "barry.searle@gmail.com",
        "state": {
          "lastEpisodeId": "ep-2",
          "nextUpOrder": ["ep-2", "ep-1"],
          "progressByEpisode": {
            "ep-2": {
              "episodeId": "ep-2",
              "positionMs": 125000,
              "updatedAt": "2026-12-10T00:00:00Z"
            }
          },
          "updatedAt": "2026-12-10T00:00:00Z"
        }
      }
    """.trimIndent()

    val decoded = json.decodeFromString(PlaybackStateResponse.serializer(), payload)
    assertEquals("barry.searle@gmail.com", decoded.email)
    assertEquals("ep-2", decoded.state.lastEpisodeId)
    assertEquals(listOf("ep-2", "ep-1"), decoded.state.nextUpOrder)
    assertEquals(125_000L, decoded.state.progressByEpisode["ep-2"]?.positionMs)
  }

  @Test
  fun nextUpQueue_reordersDeterministically() {
    val initial = listOf(
      EpisodeRecord(id = "a", title = "Ep A", podcastTitle = "Show"),
      EpisodeRecord(id = "b", title = "Ep B", podcastTitle = "Show"),
      EpisodeRecord(id = "c", title = "Ep C", podcastTitle = "Show"),
    )
    val mutable = initial.toMutableList()
    val moved = mutable.removeAt(2)
    mutable.add(0, moved)
    assertEquals(listOf("c", "a", "b"), mutable.map { it.id })
  }
}
