package com.depthcasts.app.network

import com.depthcasts.app.BuildConfig
import com.depthcasts.app.model.BookmarksResponse
import com.depthcasts.app.model.CheckFollowingRequest
import com.depthcasts.app.model.CheckFollowingResponse
import com.depthcasts.app.model.CreateBookmarkRequest
import com.depthcasts.app.model.CreateBookmarkResponse
import com.depthcasts.app.model.EpisodeBookmark
import com.depthcasts.app.model.EpisodeRecord
import com.depthcasts.app.model.EpisodesResponse
import com.depthcasts.app.model.FollowedPodcast
import com.depthcasts.app.model.FollowedPodcastsResponse
import com.depthcasts.app.model.GenerateSummaryResponse
import com.depthcasts.app.model.IngestEpisodeRequest
import com.depthcasts.app.model.IngestEpisodeResponse
import com.depthcasts.app.model.ListeningSummaryResponse
import com.depthcasts.app.model.ListeningSummaryResult
import com.depthcasts.app.model.MobileAuthRequest
import com.depthcasts.app.model.MobileAuthResponse
import com.depthcasts.app.model.PlaybackStateResponse
import com.depthcasts.app.model.PlaybackUpdateRequest
import com.depthcasts.app.model.RssFeedEpisode
import com.depthcasts.app.model.RssFeedResponse
import com.depthcasts.app.model.ShowNotesRequest
import com.depthcasts.app.model.ShowNotesResponse
import com.depthcasts.app.model.TtsRequest
import com.depthcasts.app.model.UnpackMessage
import com.depthcasts.app.model.UnpackRequest
import com.depthcasts.app.model.UpdateFollowingRequest
import com.depthcasts.app.model.UpdateFollowingResponse
import com.depthcasts.app.model.UserPlaybackState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

class UnauthorizedException(message: String) : IOException(message)

class DepthcastsApiClient(
  private val baseUrl: String = BuildConfig.API_BASE_URL.trimEnd('/'),
) {
  private val json = Json {
    ignoreUnknownKeys = true
    isLenient = true
  }

  private val client = OkHttpClient.Builder()
    .connectTimeout(20, TimeUnit.SECONDS)
    .readTimeout(120, TimeUnit.SECONDS)
    .writeTimeout(30, TimeUnit.SECONDS)
    .build()

  @Volatile
  var sessionToken: String? = null

  private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

  private fun Request.Builder.withAuth(): Request.Builder {
    sessionToken?.let { token ->
      header("Authorization", "Bearer $token")
    }
    return this
  }

  suspend fun exchangeGoogleIdToken(idToken: String): MobileAuthResponse = withContext(Dispatchers.IO) {
    val bodyStr = json.encodeToString(MobileAuthRequest.serializer(), MobileAuthRequest(idToken))
    val req = Request.Builder()
      .url("$baseUrl/api/admin/auth/mobile")
      .post(bodyStr.toRequestBody(jsonMediaType))
      .build()

    client.newCall(req).execute().use { res ->
      val text = res.body?.string().orEmpty()
      if (!res.isSuccessful) {
        throw IOException("Sign-in failed (${res.code}): $text")
      }
      val auth = json.decodeFromString(MobileAuthResponse.serializer(), text)
      sessionToken = auth.token
      auth
    }
  }

  suspend fun fetchEpisodes(): List<EpisodeRecord> = withContext(Dispatchers.IO) {
    val req = Request.Builder()
      .url("$baseUrl/api/episodes")
      .withAuth()
      .get()
      .build()

    client.newCall(req).execute().use { res ->
      val text = res.body?.string().orEmpty()
      if (res.code == 401) {
        throw UnauthorizedException("Your session expired. Please sign in again.")
      }
      if (!res.isSuccessful) {
        throw IOException("Failed to load episodes (${res.code}): $text")
      }
      json.decodeFromString(EpisodesResponse.serializer(), text).episodes
    }
  }

  fun streamUnpack(
    episodeId: String,
    currentTimestampMs: Long,
    userMessage: String,
    history: List<UnpackMessage>,
  ): Flow<String> = flow {
    val payload = UnpackRequest(
      episodeId = episodeId,
      currentTimestampMs = currentTimestampMs,
      userMessage = userMessage,
      history = history,
    )
    val bodyStr = json.encodeToString(UnpackRequest.serializer(), payload)
    val req = Request.Builder()
      .url("$baseUrl/api/unpack")
      .withAuth()
      .post(bodyStr.toRequestBody(jsonMediaType))
      .build()

    client.newCall(req).execute().use { res ->
      if (!res.isSuccessful) {
        val err = res.body?.string().orEmpty()
        throw IOException("Unpack request failed (${res.code}): $err")
      }
      val source = res.body?.source() ?: return@use
      while (!source.exhausted()) {
        val line = source.readUtf8Line() ?: break
        if (!line.startsWith("data:")) continue
        val dataStr = line.removePrefix("data:").trim()
        if (dataStr.isEmpty() || dataStr == "[DONE]") continue
        runCatching {
          val obj = json.parseToJsonElement(dataStr).jsonObject
          val eventType = obj["event"]?.jsonPrimitive?.content
          val delta = obj["delta"]?.jsonPrimitive?.content
            ?: obj["text"]?.jsonPrimitive?.content
          if ((eventType == "delta" || eventType == "chunk" || eventType == null) && !delta.isNullOrEmpty()) {
            emit(delta)
          }
        }
      }
    }
  }.flowOn(Dispatchers.IO)

  suspend fun synthesizeSpeech(text: String): ByteArray = withContext(Dispatchers.IO) {
    val bodyStr = json.encodeToString(TtsRequest.serializer(), TtsRequest(text))
    val req = Request.Builder()
      .url("$baseUrl/api/tts")
      .withAuth()
      .post(bodyStr.toRequestBody(jsonMediaType))
      .build()

    client.newCall(req).execute().use { res ->
      if (!res.isSuccessful) {
        throw IOException("TTS failed (${res.code})")
      }
      res.body?.bytes() ?: ByteArray(0)
    }
  }

  suspend fun fetchPlaybackState(): UserPlaybackState = withContext(Dispatchers.IO) {
    val req = Request.Builder()
      .url("$baseUrl/api/playback")
      .withAuth()
      .get()
      .build()

    client.newCall(req).execute().use { res ->
      val text = res.body?.string().orEmpty()
      if (res.code == 401) {
        throw UnauthorizedException("Your session expired. Please sign in again.")
      }
      if (!res.isSuccessful) {
        throw IOException("Failed to fetch playback state (${res.code})")
      }
      json.decodeFromString(PlaybackStateResponse.serializer(), text).state
    }
  }

  suspend fun savePlaybackState(update: PlaybackUpdateRequest): Unit = withContext(Dispatchers.IO) {
    val bodyStr = json.encodeToString(PlaybackUpdateRequest.serializer(), update)
    val req = Request.Builder()
      .url("$baseUrl/api/playback")
      .withAuth()
      .put(bodyStr.toRequestBody(jsonMediaType))
      .build()

    client.newCall(req).execute().use { /* fire-and-forget sync */ }
  }

  suspend fun fetchBookmarks(): List<EpisodeBookmark> = withContext(Dispatchers.IO) {
    val req = Request.Builder()
      .url("$baseUrl/api/bookmarks")
      .withAuth()
      .get()
      .build()
    client.newCall(req).execute().use { res ->
      val text = res.body?.string().orEmpty()
      if (!res.isSuccessful) return@withContext emptyList()
      json.decodeFromString(BookmarksResponse.serializer(), text).bookmarks
    }
  }

  suspend fun createBookmark(body: CreateBookmarkRequest): EpisodeBookmark? = withContext(Dispatchers.IO) {
    val bodyStr = json.encodeToString(CreateBookmarkRequest.serializer(), body)
    val req = Request.Builder()
      .url("$baseUrl/api/bookmarks")
      .withAuth()
      .post(bodyStr.toRequestBody(jsonMediaType))
      .build()
    client.newCall(req).execute().use { res ->
      val text = res.body?.string().orEmpty()
      if (!res.isSuccessful) return@withContext null
      json.decodeFromString(CreateBookmarkResponse.serializer(), text).bookmark
    }
  }

  suspend fun fetchListeningSummary(episodeId: String): ListeningSummaryResponse? =
    withContext(Dispatchers.IO) {
      val req = Request.Builder()
        .url("$baseUrl/api/listening-summary?episodeId=$episodeId")
        .withAuth()
        .get()
        .build()
      client.newCall(req).execute().use { res ->
        val text = res.body?.string().orEmpty()
        if (!res.isSuccessful) return@withContext null
        json.decodeFromString(ListeningSummaryResponse.serializer(), text)
      }
    }

  suspend fun generateListeningSummary(
    episodeId: String,
    forceRefresh: Boolean = false,
  ): ListeningSummaryResult? = withContext(Dispatchers.IO) {
    val bodyStr = """{"episodeId":"$episodeId","forceRefresh":$forceRefresh}"""
    val req = Request.Builder()
      .url("$baseUrl/api/listening-summary")
      .withAuth()
      .post(bodyStr.toRequestBody(jsonMediaType))
      .build()
    client.newCall(req).execute().use { res ->
      val text = res.body?.string().orEmpty()
      if (!res.isSuccessful) return@withContext null
      json.decodeFromString(GenerateSummaryResponse.serializer(), text).summary
    }
  }

  suspend fun fetchCompleteShowNotes(episode: EpisodeRecord): ShowNotesResponse? =
    withContext(Dispatchers.IO) {
      val payload = ShowNotesRequest(
        episodeId = episode.id,
        podcastTitle = episode.podcastTitle,
        title = episode.title,
        guid = episode.guid.takeIf { it.isNotBlank() },
        audioUrl = episode.audioUrl.takeIf { it.isNotBlank() },
      )
      val bodyStr = json.encodeToString(ShowNotesRequest.serializer(), payload)
      val req = Request.Builder()
        .url("$baseUrl/api/episodes/show-notes")
        .withAuth()
        .post(bodyStr.toRequestBody(jsonMediaType))
        .build()
      client.newCall(req).execute().use { res ->
        val text = res.body?.string().orEmpty()
        if (!res.isSuccessful) return@withContext null
        json.decodeFromString(ShowNotesResponse.serializer(), text)
      }
    }

  suspend fun fetchFollowedPodcasts(): List<FollowedPodcast> = withContext(Dispatchers.IO) {
    val req = Request.Builder()
      .url("$baseUrl/api/following")
      .withAuth()
      .get()
      .build()
    client.newCall(req).execute().use { res ->
      val text = res.body?.string().orEmpty()
      if (!res.isSuccessful) return@withContext emptyList()
      json.decodeFromString(FollowedPodcastsResponse.serializer(), text).podcasts
    }
  }

  suspend fun setShowAutoDownload(id: String, enabled: Boolean): FollowedPodcast? =
    withContext(Dispatchers.IO) {
      val bodyStr = json.encodeToString(
        UpdateFollowingRequest.serializer(),
        UpdateFollowingRequest(id = id, autoTranscribe = enabled, autoDownload = enabled),
      )
      val req = Request.Builder()
        .url("$baseUrl/api/following")
        .withAuth()
        .patch(bodyStr.toRequestBody(jsonMediaType))
        .build()
      client.newCall(req).execute().use { res ->
        val text = res.body?.string().orEmpty()
        if (!res.isSuccessful) return@withContext null
        json.decodeFromString(UpdateFollowingResponse.serializer(), text).podcast
      }
    }

  suspend fun unfollowPodcast(id: String): Boolean = withContext(Dispatchers.IO) {
    val req = Request.Builder()
      .url("$baseUrl/api/following?id=$id")
      .withAuth()
      .delete()
      .build()
    client.newCall(req).execute().use { res -> res.isSuccessful }
  }

  suspend fun checkFollowedPodcasts(
    id: String? = null,
    queueLatestIfNoneNew: Boolean = false,
  ): CheckFollowingResponse? = withContext(Dispatchers.IO) {
    val bodyStr = json.encodeToString(
      CheckFollowingRequest.serializer(),
      CheckFollowingRequest(id = id, queueLatestIfNoneNew = queueLatestIfNoneNew),
    )
    val req = Request.Builder()
      .url("$baseUrl/api/following/check")
      .withAuth()
      .post(bodyStr.toRequestBody(jsonMediaType))
      .build()
    client.newCall(req).execute().use { res ->
      val text = res.body?.string().orEmpty()
      if (!res.isSuccessful) return@withContext null
      json.decodeFromString(CheckFollowingResponse.serializer(), text)
    }
  }

  suspend fun fetchRssFeed(feedUrl: String): RssFeedResponse? = withContext(Dispatchers.IO) {
    val escaped = feedUrl.replace("\\", "\\\\").replace("\"", "\\\"")
    val bodyStr = """{"feedUrl":"$escaped"}"""
    val req = Request.Builder()
      .url("$baseUrl/api/rss")
      .withAuth()
      .post(bodyStr.toRequestBody(jsonMediaType))
      .build()
    client.newCall(req).execute().use { res ->
      val text = res.body?.string().orEmpty()
      if (!res.isSuccessful) return@withContext null
      json.decodeFromString(RssFeedResponse.serializer(), text)
    }
  }

  suspend fun ingestFeedEpisode(
    ep: RssFeedEpisode,
    podcastTitle: String,
    fallbackArt: String? = null,
  ): EpisodeRecord? = withContext(Dispatchers.IO) {
    val payload = IngestEpisodeRequest(
      guid = ep.guid,
      audioUrl = ep.audioUrl,
      transcriptUrl = ep.transcriptUrl,
      transcriptType = ep.transcriptType,
      title = ep.title,
      podcastTitle = podcastTitle,
      description = ep.description,
      pubDate = ep.pubDate,
      durationSec = ep.durationSec,
      artworkUrl = ep.artworkUrl ?: fallbackArt,
    )
    val bodyStr = json.encodeToString(IngestEpisodeRequest.serializer(), payload)
    val req = Request.Builder()
      .url("$baseUrl/api/episodes/ingest")
      .withAuth()
      .post(bodyStr.toRequestBody(jsonMediaType))
      .build()
    client.newCall(req).execute().use { res ->
      val text = res.body?.string().orEmpty()
      if (!res.isSuccessful) return@withContext null
      json.decodeFromString(IngestEpisodeResponse.serializer(), text).episode
    }
  }

  /**
   * Triggers background transcription for the highest-priority untranscribed
   * episode in the Next Up queue and emits progress updates (0..100).
   */
  fun streamTranscribeEpisode(episodeId: String): Flow<Int> = flow {
    val bodyStr = """{"episodeId":"$episodeId"}"""
    val req = Request.Builder()
      .url("$baseUrl/api/episodes/transcribe")
      .withAuth()
      .post(bodyStr.toRequestBody(jsonMediaType))
      .build()

    client.newCall(req).execute().use { res ->
      if (!res.isSuccessful) {
        throw IOException("Transcribe failed (${res.code})")
      }
      val source = res.body?.source() ?: return@use
      while (!source.exhausted()) {
        val line = source.readUtf8Line() ?: break
        if (!line.startsWith("data:")) continue
        val dataStr = line.removePrefix("data:").trim()
        if (dataStr.isEmpty()) continue
        runCatching {
          val obj = json.parseToJsonElement(dataStr).jsonObject
          val event = obj["event"]?.jsonPrimitive?.content
          val pct = obj["progressPct"]?.jsonPrimitive?.content?.toIntOrNull()
          if (pct != null) emit(pct.coerceIn(0, 100))
          if (event == "done") emit(100)
        }
      }
    }
  }.flowOn(Dispatchers.IO)
}
