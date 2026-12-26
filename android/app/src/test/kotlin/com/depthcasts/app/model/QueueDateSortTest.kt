package com.depthcasts.app.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class QueueDateSortTest {

  private fun ep(id: String, pubDate: String?) = EpisodeRecord(
    id = id,
    title = id,
    podcastTitle = "Show",
    pubDate = pubDate,
  )

  @Test
  fun parsesAndFormatsRssAndIsoPublishedDates() {
    assertNotNull(parsePubDateEpochMs("Fri, 18 Dec 2026 12:00:00 GMT"))
    assertNotNull(parsePubDateEpochMs("2026-12-24T15:30:00Z"))
    assertNull(parsePubDateEpochMs(null))
    assertNull(parsePubDateEpochMs("   "))

    val formatted = formatEpisodePubDate("2026-12-24T15:30:00Z")
    assertNotNull(formatted)
    assert(formatted!!.contains("2026"))
  }

  @Test
  fun sortsQueueNewestFirstAndOldestFirstWithUndatedLast() {
    val queue = listOf(
      ep("mid", "Wed, 15 Oct 2025 09:00:00 GMT"),
      ep("undated", null),
      ep("new", "Fri, 18 Dec 2026 12:00:00 GMT"),
      ep("old", "Mon, 01 Jan 2024 10:00:00 GMT"),
    )

    assertEquals(
      listOf("new", "mid", "old", "undated"),
      sortEpisodesByPubDate(queue, QueueDateSort.NewestFirst).map { it.id },
    )
    assertEquals(
      listOf("old", "mid", "new", "undated"),
      sortEpisodesByPubDate(queue, QueueDateSort.OldestFirst).map { it.id },
    )
  }

  @Test
  fun deduplicatesFollowedShowsAndSortsByLatestEpisodeDate() {
    val shows = listOf(
      FollowedPodcast(
        id = "s-old",
        feedUrl = "https://example.com/old.xml",
        podcastTitle = "Old Show",
        latestPubDate = "Mon, 01 Jan 2024 10:00:00 GMT",
      ),
      FollowedPodcast(
        id = "s-new",
        feedUrl = "https://example.com/new.xml",
        podcastTitle = "New Show",
        latestPubDate = "Thu, 24 Dec 2026 12:00:00 GMT",
      ),
      FollowedPodcast(
        id = "s-new-dup",
        feedUrl = "HTTPS://EXAMPLE.COM/NEW.XML",
        podcastTitle = "New Show Duplicate",
        latestPubDate = "Thu, 24 Dec 2026 12:00:00 GMT",
      ),
      FollowedPodcast(
        id = "s-mid",
        feedUrl = "https://example.com/mid.xml",
        podcastTitle = "Mid Show",
        latestPubDate = "Wed, 15 Oct 2025 09:00:00 GMT",
      ),
    )

    val newestFirst = sortFollowedPodcastsByLatestDate(shows, QueueDateSort.NewestFirst)
    assertEquals(listOf("s-new", "s-mid", "s-old"), newestFirst.map { it.id })

    val oldestFirst = sortFollowedPodcastsByLatestDate(shows, QueueDateSort.OldestFirst)
    assertEquals(listOf("s-old", "s-mid", "s-new"), oldestFirst.map { it.id })
  }
}
