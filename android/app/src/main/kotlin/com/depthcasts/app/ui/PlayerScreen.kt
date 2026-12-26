package com.depthcasts.app.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.CalendarToday
import androidx.compose.material.icons.rounded.Cast
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.DoneAll
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.DragHandle
import androidx.compose.material.icons.rounded.Forward30
import androidx.compose.material.icons.rounded.Headphones
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Replay10
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Subscriptions
import androidx.compose.material.icons.rounded.Undo
import androidx.compose.material.icons.rounded.VerticalAlignBottom
import androidx.compose.material.icons.rounded.VerticalAlignTop
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.zIndex
import coil.compose.AsyncImage
import com.depthcasts.app.R
import com.depthcasts.app.model.AppTab
import com.depthcasts.app.model.EpisodeBookmark
import com.depthcasts.app.model.EpisodeRecord
import com.depthcasts.app.model.FollowedPodcast
import com.depthcasts.app.model.ListeningSummaryResponse
import com.depthcasts.app.model.PlayerLayoutMode
import com.depthcasts.app.model.QueueDateSort
import com.depthcasts.app.model.RssFeedEpisode
import com.depthcasts.app.model.TranscriptSegment
import com.depthcasts.app.model.formatEpisodePubDate
import com.depthcasts.app.model.formatTimeMs
import com.depthcasts.app.ui.theme.AccentAmber
import com.depthcasts.app.ui.theme.AccentCyan
import com.depthcasts.app.ui.theme.AccentIndigo
import com.depthcasts.app.ui.theme.AccentRose
import com.depthcasts.app.ui.theme.DepthcastsTheme
import com.depthcasts.app.ui.theme.ObsidianBg
import com.depthcasts.app.ui.theme.ObsidianBorder
import com.depthcasts.app.ui.theme.ObsidianCard
import com.depthcasts.app.ui.theme.ObsidianSurface
import com.depthcasts.app.ui.theme.TextMuted
import com.depthcasts.app.ui.theme.TextPrimary
import com.depthcasts.app.ui.theme.TextSecondary

@Composable
fun DepthcastsRootScreen(
  state: DepthcastsUiState,
  onSignInClick: () -> Unit,
  onSignOutClick: () -> Unit,
  onRefreshEpisodes: () -> Unit,
  onSelectEpisode: (EpisodeRecord) -> Unit,
  onReorderNextUp: (Int, Int) -> Unit,
  onSortNextUpByDate: (QueueDateSort) -> Unit = {},
  onPlayNext: (EpisodeRecord) -> Unit = {},
  onPlayLast: (EpisodeRecord) -> Unit = {},
  onRemoveFromQueue: (String) -> Unit = {},
  onUndoCompleted: (EpisodeRecord) -> Unit = {},
  onUnpackEpisode: (EpisodeRecord) -> Unit = {},
  onSelectSleepTimer: (Int?, Boolean) -> Unit = { _, _ -> },
  onSelectTab: (AppTab) -> Unit,
  onSelectLayoutMode: (PlayerLayoutMode) -> Unit,
  onToggleTranscriptAutoScroll: () -> Unit = {},
  onTogglePlayPause: () -> Unit,
  onSkipSeconds: (Int) -> Unit,
  onSeekToMs: (Long) -> Unit,
  onCycleSpeed: () -> Unit,
  onMarkAsPlayed: () -> Unit,
  onOpenUnpack: (Long?) -> Unit,
  onCloseUnpack: (Boolean) -> Unit,
  onToggleAutoSpeak: () -> Unit,
  onToggleHandsFreeInvoker: (Boolean) -> Unit,
  onTogglePixelBudsTrigger: (Boolean) -> Unit,
  onSendUnpackPrompt: (String) -> Unit,
  onStartVoiceInput: () -> Unit,
  onCastClick: () -> Unit = {},
  onAddBookmark: (Long, String?) -> Unit = { _, _ -> },
  onOpenListeningSummary: (EpisodeRecord) -> Unit = {},
  onCloseListeningSummary: () -> Unit = {},
  onGenerateListeningSummary: (Boolean) -> Unit = {},
  onOpenShowNotes: (EpisodeRecord) -> Unit = {},
  onCloseShowNotes: () -> Unit = {},
  onRefreshShowNotes: (EpisodeRecord) -> Unit = {},
  onSetFollowingSort: (QueueDateSort) -> Unit = {},
  onToggleShowAutoDownload: (String, Boolean) -> Unit = { _, _ -> },
  onCheckFollowedShows: (String?, Boolean) -> Unit = { _, _ -> },
  onUnfollowShow: (String) -> Unit = {},
  onOpenFollowedShow: (FollowedPodcast) -> Unit = {},
  onCloseFollowedShow: () -> Unit = {},
  onIngestFeedEpisode: (RssFeedEpisode, String, String?, String) -> Unit = { _, _, _, _ -> },
) {
  if (state.currentUser == null) {
    SignInScreen(
      isAuthenticating = state.isAuthenticating,
      error = state.authError,
      onSignInClick = onSignInClick,
    )
    return
  }

  if (state.isLoadingEpisodes && state.episodes.isEmpty() && state.selectedEpisode == null) {
    StartupLoadingScreen()
    return
  }

  Scaffold(
    containerColor = ObsidianBg,
    contentColor = TextPrimary,
    bottomBar = {
      Column {
        // Persistent Pocket Casts-style Mini-Player above NavigationBar when away from Player
        val miniEp = state.selectedEpisode
        if (state.activeTab != AppTab.Player && miniEp != null) {
          val miniFraction = (state.positionMs.toFloat() / state.durationMs.coerceAtLeast(1L).toFloat())
            .coerceIn(0f, 1f)
          Surface(
            color = ObsidianCard,
            border = BorderStroke(1.dp, ObsidianBorder),
            modifier = Modifier.fillMaxWidth(),
          ) {
            Column {
              LinearProgressIndicator(
                progress = { miniFraction },
                color = AccentCyan,
                trackColor = ObsidianBg,
                modifier = Modifier
                  .fillMaxWidth()
                  .height(2.dp),
              )
              Row(
                modifier = Modifier
                  .fillMaxWidth()
                  .clickable { onSelectTab(AppTab.Player) }
                  .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
              ) {
                AsyncImage(
                  model = miniEp.artworkUrl,
                  contentDescription = miniEp.title,
                  contentScale = ContentScale.Crop,
                  modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(ObsidianBg),
                )
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                  Text(
                    text = miniEp.title,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                  )
                  Text(
                    text = "${miniEp.podcastTitle} · ${formatTimeMs(state.positionMs)}",
                    fontSize = 11.sp,
                    color = TextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                  )
                }
                Spacer(Modifier.width(8.dp))
                IconButton(
                  onClick = onTogglePlayPause,
                  modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(TextPrimary),
                ) {
                  Icon(
                    imageVector = if (state.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                    contentDescription = if (state.isPlaying) "Pause" else "Play",
                    tint = ObsidianBg,
                    modifier = Modifier.size(22.dp),
                  )
                }
                Spacer(Modifier.width(6.dp))
                Surface(
                  onClick = { onOpenUnpack(null) },
                  shape = RoundedCornerShape(14.dp),
                  color = Color.Transparent,
                ) {
                  Row(
                    modifier = Modifier
                      .background(
                        Brush.horizontalGradient(listOf(AccentIndigo, AccentCyan)),
                        shape = RoundedCornerShape(14.dp),
                      )
                      .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                  ) {
                    Icon(
                      imageVector = Icons.Rounded.AutoAwesome,
                      contentDescription = "Unpack",
                      tint = Color.White,
                      modifier = Modifier.size(16.dp),
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                      text = "Unpack",
                      color = Color.White,
                      fontWeight = FontWeight.Bold,
                      fontSize = 12.sp,
                    )
                  }
                }
              }
            }
          }
        }

        NavigationBar(
          containerColor = ObsidianSurface,
          contentColor = TextPrimary,
        ) {
        AppTab.entries.forEach { tab ->
          val icon = when (tab) {
            AppTab.Player -> Icons.Rounded.Headphones
            AppTab.NextUp -> Icons.AutoMirrored.Rounded.QueueMusic
            AppTab.Search -> Icons.Rounded.Search
            AppTab.Following -> Icons.Rounded.Subscriptions
            AppTab.Settings -> Icons.Rounded.Settings
          }
          NavigationBarItem(
            selected = state.activeTab == tab,
            onClick = { onSelectTab(tab) },
            icon = { Icon(icon, contentDescription = tab.label) },
            label = { Text(tab.label, fontSize = 10.sp, maxLines = 1) },
            colors = NavigationBarItemDefaults.colors(
              selectedIconColor = AccentCyan,
              selectedTextColor = AccentCyan,
              unselectedIconColor = TextMuted,
              unselectedTextColor = TextMuted,
              indicatorColor = AccentIndigo.copy(alpha = 0.22f),
            ),
          )
        }
      }
      }
    },
  ) { innerPadding ->
    Column(
      modifier = Modifier
        .fillMaxSize()
        .padding(innerPadding),
    ) {
      TopBrandBar(
        layoutMode = state.layoutMode,
        showModeToggle = state.activeTab == AppTab.Player,
        showCastButton = state.hasCastTargets,
        onSelectLayoutMode = onSelectLayoutMode,
        onCastClick = onCastClick,
        onRefresh = onRefreshEpisodes,
      )

      when (state.activeTab) {
        AppTab.Player -> PlayerTabContent(
          state = state,
          onSelectLayoutMode = onSelectLayoutMode,
          onToggleTranscriptAutoScroll = onToggleTranscriptAutoScroll,
          onTogglePlayPause = onTogglePlayPause,
          onSkipSeconds = onSkipSeconds,
          onSeekToMs = onSeekToMs,
          onCycleSpeed = onCycleSpeed,
          onSelectSleepTimer = onSelectSleepTimer,
          onOpenShowNotes = onOpenShowNotes,
          onMarkAsPlayed = onMarkAsPlayed,
          onOpenUnpack = onOpenUnpack,
          onAddBookmark = onAddBookmark,
          modifier = Modifier.weight(1f),
        )

        AppTab.NextUp -> ReorderableNextUpList(
          episodes = state.nextUpQueue,
          allEpisodes = state.episodes,
          playedEpisodeIds = state.playedEpisodeIds,
          bookmarksByEpisode = state.bookmarksByEpisode,
          selectedEpisodeId = state.selectedEpisode?.id,
          transcribingEpisodeId = state.transcribingEpisodeId,
          transcribeProgressPct = state.transcribeProgressPct,
          isLoading = state.isLoadingEpisodes,
          onSelectEpisode = onSelectEpisode,
          onReorder = onReorderNextUp,
          onSortByDate = onSortNextUpByDate,
          onPlayNext = onPlayNext,
          onPlayLast = onPlayLast,
          onRemoveFromQueue = onRemoveFromQueue,
          onUndoCompleted = onUndoCompleted,
          onUnpackEpisode = onUnpackEpisode,
          onOpenListeningSummary = onOpenListeningSummary,
          modifier = Modifier.weight(1f),
        )

        AppTab.Search -> LibraryListContent(
          title = "Discover & Search",
          episodes = state.episodes,
          selectedEpisodeId = state.selectedEpisode?.id,
          transcribingEpisodeId = state.transcribingEpisodeId,
          isLoading = state.isLoadingEpisodes,
          onSelectEpisode = onSelectEpisode,
          onPlayNext = onPlayNext,
          onPlayLast = onPlayLast,
          onOpenShowNotes = onOpenShowNotes,
          modifier = Modifier.weight(1f),
        )

        AppTab.Following -> if (state.selectedFollowedShow != null) {
          FollowedShowDetailContent(
            show = state.selectedFollowedShow,
            episodes = state.selectedShowEpisodes,
            isLoading = state.isLoadingShowEpisodes,
            ingestingGuid = state.ingestingFeedEpisodeGuid,
            onBack = onCloseFollowedShow,
            onToggleAutoDownload = { enabled ->
              onToggleShowAutoDownload(state.selectedFollowedShow.id, enabled)
            },
            onUnfollow = { onUnfollowShow(state.selectedFollowedShow.id) },
            onActOnEpisode = { ep, mode ->
              onIngestFeedEpisode(
                ep,
                state.selectedFollowedShow.podcastTitle,
                state.selectedFollowedShow.artworkUrl,
                mode,
              )
            },
            onOpenEpisodeNotes = { ep ->
              onOpenShowNotes(
                EpisodeRecord(
                  id = ep.guid,
                  guid = ep.guid,
                  title = ep.title,
                  podcastTitle = state.selectedFollowedShow.podcastTitle,
                  description = ep.description,
                  pubDate = ep.pubDate,
                  durationSec = ep.durationSec,
                  artworkUrl = ep.artworkUrl ?: state.selectedFollowedShow.artworkUrl,
                  audioUrl = ep.audioUrl,
                ),
              )
            },
            modifier = Modifier.weight(1f),
          )
        } else {
          FollowingShowsContent(
            shows = state.followedPodcasts,
            sort = state.followingSort,
            isLoading = state.isLoadingEpisodes,
            isChecking = state.isCheckingFollowed,
            statusMessage = state.followingStatusMessage,
            onSetSort = onSetFollowingSort,
            onCheckAll = { onCheckFollowedShows(null, false) },
            onQueueLatest = { show -> onCheckFollowedShows(show.id, true) },
            onToggleAutoDownload = onToggleShowAutoDownload,
            onOpenShow = onOpenFollowedShow,
            modifier = Modifier.weight(1f),
          )
        }

        AppTab.Settings -> SettingsTabContent(
          state = state,
          onToggleHandsFreeInvoker = onToggleHandsFreeInvoker,
          onTogglePixelBudsTrigger = onTogglePixelBudsTrigger,
          onToggleAutoSpeak = onToggleAutoSpeak,
          onSignOutClick = onSignOutClick,
          modifier = Modifier.weight(1f),
        )
      }
    }
  }

  if (state.showNotesEpisode != null) {
    CompleteShowNotesDialog(
      episode = state.showNotesEpisode,
      isLoading = state.isLoadingShowNotes,
      error = state.showNotesError,
      canSeek = state.selectedEpisode?.id == state.showNotesEpisode.id,
      onRefreshFromRss = { onRefreshShowNotes(state.showNotesEpisode) },
      onSeekToMs = { ms ->
        onSeekToMs(ms)
        onCloseShowNotes()
      },
      onDismiss = onCloseShowNotes,
    )
  }

  if (state.summaryEpisode != null) {
    ListeningSummaryDialog(
      episode = state.summaryEpisode,
      data = state.summaryData,
      isLoading = state.isLoadingSummary,
      isGenerating = state.isGeneratingSummary,
      onSummarize = { onGenerateListeningSummary(state.summaryData?.summary != null) },
      onDismiss = onCloseListeningSummary,
    )
  }

  if (state.isUnpackOpen) {
    val activeSeg = state.selectedEpisode?.segments?.lastOrNull { it.startMs <= state.unpackTimestampMs }
      ?: state.selectedEpisode?.segments?.firstOrNull()
    UnpackBottomSheet(
      timestampMs = state.unpackTimestampMs,
      activeSegment = activeSeg,
      messages = state.unpackMessages,
      isStreaming = state.isUnpackStreaming,
      isSpeakingTts = state.isSpeakingTts,
      autoSpeakTts = state.autoSpeakTts,
      onToggleAutoSpeak = onToggleAutoSpeak,
      onSendPrompt = onSendUnpackPrompt,
      onStartVoiceInput = onStartVoiceInput,
      onResumeWithRewind = { onCloseUnpack(true) },
      onDismiss = { onCloseUnpack(false) },
    )
  }
}

@Composable
private fun StartupLoadingScreen() {
  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(ObsidianBg)
      .padding(24.dp),
    contentAlignment = Alignment.Center,
  ) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
      Image(
        painter = painterResource(id = R.drawable.depthcasts_logo),
        contentDescription = "Depthcasts",
        contentScale = ContentScale.Crop,
        modifier = Modifier
          .size(104.dp)
          .clip(RoundedCornerShape(26.dp)),
      )
      Spacer(Modifier.height(16.dp))
      Text(
        text = "Depthcasts",
        fontSize = 22.sp,
        fontWeight = FontWeight.Bold,
        color = TextPrimary,
      )
      Spacer(Modifier.height(14.dp))
      CircularProgressIndicator(
        modifier = Modifier.size(24.dp),
        strokeWidth = 2.5.dp,
        color = AccentIndigo,
      )
    }
  }
}

@Composable
private fun SignInScreen(
  isAuthenticating: Boolean,
  error: String?,
  onSignInClick: () -> Unit,
) {
  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(ObsidianBg)
      .padding(24.dp),
    contentAlignment = Alignment.Center,
  ) {
    Surface(
      color = ObsidianSurface,
      shape = RoundedCornerShape(28.dp),
      border = BorderStroke(1.dp, ObsidianBorder),
      modifier = Modifier.fillMaxWidth(),
    ) {
      Column(
        modifier = Modifier.padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
      ) {
        Image(
          painter = painterResource(id = R.drawable.depthcasts_logo),
          contentDescription = "Depthcasts",
          contentScale = ContentScale.Crop,
          modifier = Modifier
            .size(84.dp)
            .clip(RoundedCornerShape(22.dp)),
        )
        Spacer(Modifier.height(16.dp))
        Text(
          text = "Depthcasts",
          fontSize = 24.sp,
          fontWeight = FontWeight.Bold,
          color = TextPrimary,
        )
        Spacer(Modifier.height(6.dp))
        Text(
          text = "Sign in with your approved Google account to listen and unpack episodes.",
          fontSize = 13.sp,
          color = TextSecondary,
        )

        if (!error.isNullOrBlank()) {
          Spacer(Modifier.height(16.dp))
          Surface(
            color = AccentRose.copy(alpha = 0.14f),
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, AccentRose.copy(alpha = 0.4f)),
            modifier = Modifier.fillMaxWidth(),
          ) {
            Text(
              text = error,
              color = AccentRose,
              fontSize = 12.sp,
              modifier = Modifier.padding(12.dp),
            )
          }
        }

        Spacer(Modifier.height(22.dp))
        Button(
          onClick = onSignInClick,
          enabled = !isAuthenticating,
          shape = RoundedCornerShape(18.dp),
          colors = ButtonDefaults.buttonColors(containerColor = AccentIndigo),
          modifier = Modifier
            .fillMaxWidth()
            .height(50.dp),
        ) {
          if (isAuthenticating) {
            CircularProgressIndicator(
              color = Color.White,
              strokeWidth = 2.dp,
              modifier = Modifier.size(20.dp),
            )
          } else {
            Icon(Icons.Rounded.Lock, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("Continue with Google", fontWeight = FontWeight.SemiBold)
          }
        }
      }
    }
  }
}

@Composable
private fun TopBrandBar(
  layoutMode: PlayerLayoutMode,
  showModeToggle: Boolean,
  showCastButton: Boolean,
  onSelectLayoutMode: (PlayerLayoutMode) -> Unit,
  onCastClick: () -> Unit,
  onRefresh: () -> Unit,
) {
  Row(
    modifier = Modifier
      .fillMaxWidth()
      .padding(horizontal = 16.dp, vertical = 10.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.SpaceBetween,
  ) {
    Row(verticalAlignment = Alignment.CenterVertically) {
      Image(
        painter = painterResource(id = R.drawable.depthcasts_logo),
        contentDescription = "Depthcasts",
        contentScale = ContentScale.Crop,
        modifier = Modifier
          .size(28.dp)
          .clip(RoundedCornerShape(8.dp)),
      )
      Spacer(Modifier.width(8.dp))
      Text(
        text = "Depthcasts",
        fontSize = 18.sp,
        fontWeight = FontWeight.Bold,
        color = TextPrimary,
      )
    }

    Row(verticalAlignment = Alignment.CenterVertically) {
      if (showModeToggle) {
        var viewMenuExpanded by remember { mutableStateOf(false) }
        Box {
          Surface(
            onClick = { viewMenuExpanded = true },
            color = ObsidianSurface,
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, ObsidianBorder),
          ) {
            Row(
              modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Text(
                text = "View: ${layoutMode.label}",
                color = TextPrimary,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
              )
              Spacer(Modifier.width(4.dp))
              Icon(
                imageVector = Icons.Rounded.KeyboardArrowDown,
                contentDescription = "Choose player view",
                tint = TextSecondary,
                modifier = Modifier.size(16.dp),
              )
            }
          }
          DropdownMenu(
            expanded = viewMenuExpanded,
            onDismissRequest = { viewMenuExpanded = false },
            containerColor = ObsidianSurface,
          ) {
            PlayerLayoutMode.entries.forEach { mode ->
              DropdownMenuItem(
                text = {
                  Text(
                    text = mode.label,
                    color = if (layoutMode == mode) AccentCyan else TextPrimary,
                    fontWeight = if (layoutMode == mode) FontWeight.Bold else FontWeight.Normal,
                    fontSize = 13.sp,
                  )
                },
                onClick = {
                  viewMenuExpanded = false
                  onSelectLayoutMode(mode)
                },
              )
            }
          }
        }
        Spacer(Modifier.width(4.dp))
      }
      if (showCastButton) {
        IconButton(onClick = onCastClick) {
          Icon(
            imageVector = Icons.Rounded.Cast,
            contentDescription = "Cast to device",
            tint = TextSecondary,
          )
        }
      }
      IconButton(onClick = onRefresh) {
        Icon(Icons.Rounded.Refresh, contentDescription = "Refresh", tint = TextSecondary)
      }
    }
  }
}

@Composable
private fun PlayerTabContent(
  state: DepthcastsUiState,
  onSelectLayoutMode: (PlayerLayoutMode) -> Unit,
  onToggleTranscriptAutoScroll: () -> Unit,
  onTogglePlayPause: () -> Unit,
  onSkipSeconds: (Int) -> Unit,
  onSeekToMs: (Long) -> Unit,
  onCycleSpeed: () -> Unit,
  onSelectSleepTimer: (Int?, Boolean) -> Unit,
  onOpenShowNotes: (EpisodeRecord) -> Unit,
  onMarkAsPlayed: () -> Unit,
  onOpenUnpack: (Long?) -> Unit,
  onAddBookmark: (Long, String?) -> Unit,
  modifier: Modifier = Modifier,
) {
  val episode = state.selectedEpisode
  Column(modifier = modifier.fillMaxWidth()) {
    if (episode == null) {
      Box(
        modifier = Modifier
          .weight(1f)
          .fillMaxWidth(),
        contentAlignment = Alignment.Center,
      ) {
        if (state.isLoadingEpisodes) {
          CircularProgressIndicator(color = AccentCyan)
        } else {
          Text("Select an episode in Next Up to start listening.", color = TextSecondary)
        }
      }
    } else if (state.layoutMode == PlayerLayoutMode.Artwork) {
      // Clean centered Artwork + Play Controls view (default)
      Column(
        modifier = Modifier
          .weight(1f)
          .fillMaxWidth()
          .padding(horizontal = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
      ) {
        AsyncImage(
          model = episode.artworkUrl,
          contentDescription = episode.title,
          contentScale = ContentScale.Crop,
          modifier = Modifier
            .size(220.dp)
            .clip(RoundedCornerShape(24.dp))
            .background(ObsidianCard),
        )
        Spacer(Modifier.height(18.dp))
        Text(
          text = episode.podcastTitle.uppercase(),
          fontSize = 11.sp,
          fontWeight = FontWeight.SemiBold,
          color = AccentCyan,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(4.dp))
        Text(
          text = episode.title,
          fontSize = 17.sp,
          fontWeight = FontWeight.Bold,
          color = TextPrimary,
          maxLines = 2,
          overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(10.dp))
        Row(
          horizontalArrangement = Arrangement.spacedBy(8.dp),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Surface(
            onClick = onCycleSpeed,
            color = ObsidianCard,
            shape = RoundedCornerShape(12.dp),
            border = BorderStroke(1.dp, ObsidianBorder),
          ) {
            Text(
              text = "${state.playbackSpeed}×",
              fontSize = 12.sp,
              fontWeight = FontWeight.SemiBold,
              color = AccentCyan,
              modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            )
          }

          var sleepExpanded by remember { mutableStateOf(false) }
          Box {
            Surface(
              onClick = { sleepExpanded = true },
              color = if (state.sleepTimerLabel != null) AccentIndigo.copy(alpha = 0.25f) else ObsidianCard,
              shape = RoundedCornerShape(12.dp),
              border = BorderStroke(
                1.dp,
                if (state.sleepTimerLabel != null) AccentIndigo else ObsidianBorder,
              ),
            ) {
              Row(
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Icon(
                  imageVector = Icons.Rounded.Bedtime,
                  contentDescription = "Sleep timer",
                  tint = if (state.sleepTimerLabel != null) AccentCyan else TextSecondary,
                  modifier = Modifier.size(14.dp),
                )
                if (state.sleepTimerLabel != null) {
                  Spacer(Modifier.width(4.dp))
                  Text(
                    text = state.sleepTimerLabel,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = AccentCyan,
                  )
                }
              }
            }
            DropdownMenu(
              expanded = sleepExpanded,
              onDismissRequest = { sleepExpanded = false },
              containerColor = ObsidianSurface,
            ) {
              listOf(
                Triple("Off", null as Int?, false),
                Triple("15 minutes", 15, false),
                Triple("30 minutes", 30, false),
                Triple("45 minutes", 45, false),
                Triple("60 minutes", 60, false),
                Triple("End of episode", null, true),
              ).forEach { (label, mins, endOfEp) ->
                DropdownMenuItem(
                  text = { Text(label, color = TextPrimary, fontSize = 13.sp) },
                  onClick = {
                    sleepExpanded = false
                    onSelectSleepTimer(mins, endOfEp)
                  },
                )
              }
            }
          }

          Surface(
            onClick = { onAddBookmark(state.positionMs, null) },
            color = AccentCyan.copy(alpha = 0.14f),
            shape = RoundedCornerShape(12.dp),
            border = BorderStroke(1.dp, AccentCyan.copy(alpha = 0.45f)),
          ) {
            Row(
              modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Icon(
                imageVector = Icons.Rounded.Bookmark,
                contentDescription = "Bookmark moment",
                tint = AccentCyan,
                modifier = Modifier.size(14.dp),
              )
              Spacer(Modifier.width(4.dp))
              Text(
                text = "Bookmark",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = AccentCyan,
              )
            }
          }

          Surface(
            onClick = { onOpenShowNotes(episode) },
            color = ObsidianCard,
            shape = RoundedCornerShape(12.dp),
            border = BorderStroke(1.dp, ObsidianBorder),
          ) {
            Row(
              modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Icon(
                imageVector = Icons.Rounded.Description,
                contentDescription = "Show Notes",
                tint = TextSecondary,
                modifier = Modifier.size(14.dp),
              )
              Spacer(Modifier.width(4.dp))
              Text(
                text = "Notes",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = TextPrimary,
              )
            }
          }
        }
      }

      // Consistent bottom-docked transport bar (controls on left, Unpack & Mark as Played on right)
      TransportControlsBar(
        positionMs = state.positionMs,
        durationMs = state.durationMs,
        isPlaying = state.isPlaying,
        isPlayed = episode.id in state.playedEpisodeIds,
        onTogglePlayPause = onTogglePlayPause,
        onSkipSeconds = onSkipSeconds,
        onSeekToMs = onSeekToMs,
        onMarkAsPlayed = onMarkAsPlayed,
        onOpenUnpack = { onOpenUnpack(null) },
      )
    } else {
      // Frozen Controls Bar directly above transcript/highlights list so Highlights & Auto-scroll stay reachable
      Row(
        modifier = Modifier
          .fillMaxWidth()
          .padding(horizontal = 16.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        val isHighlights = state.layoutMode == PlayerLayoutMode.Highlights
        Surface(
          onClick = {
            onSelectLayoutMode(
              if (isHighlights) PlayerLayoutMode.Transcript else PlayerLayoutMode.Highlights,
            )
          },
          color = if (isHighlights) AccentCyan.copy(alpha = 0.2f) else ObsidianCard,
          shape = RoundedCornerShape(12.dp),
          border = BorderStroke(1.dp, if (isHighlights) AccentCyan else ObsidianBorder),
        ) {
          Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Icon(
              imageVector = Icons.Rounded.AutoAwesome,
              contentDescription = null,
              tint = AccentCyan,
              modifier = Modifier.size(14.dp),
            )
            Spacer(Modifier.width(5.dp))
            Text(
              text = if (isHighlights) "Full Transcript" else "Show Highlights",
              color = if (isHighlights) TextPrimary else TextSecondary,
              fontSize = 11.sp,
              fontWeight = FontWeight.SemiBold,
            )
          }
        }

        Surface(
          onClick = onToggleTranscriptAutoScroll,
          color = if (state.transcriptAutoScroll) AccentIndigo.copy(alpha = 0.28f) else ObsidianCard,
          shape = RoundedCornerShape(12.dp),
          border = BorderStroke(
            1.dp,
            if (state.transcriptAutoScroll) AccentIndigo else ObsidianBorder,
          ),
        ) {
          Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Icon(
              imageVector = Icons.Rounded.MyLocation,
              contentDescription = null,
              tint = if (state.transcriptAutoScroll) AccentCyan else TextMuted,
              modifier = Modifier.size(14.dp),
            )
            Spacer(Modifier.width(5.dp))
            Text(
              text = if (state.transcriptAutoScroll) "Auto-scroll On" else "Auto-scroll Off",
              color = if (state.transcriptAutoScroll) TextPrimary else TextSecondary,
              fontSize = 11.sp,
              fontWeight = FontWeight.SemiBold,
            )
          }
        }
        Surface(
          onClick = { onOpenShowNotes(episode) },
          color = ObsidianCard,
          shape = RoundedCornerShape(12.dp),
          border = BorderStroke(1.dp, ObsidianBorder),
        ) {
          Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Icon(
              imageVector = Icons.Rounded.Description,
              contentDescription = "Complete Show Notes",
              tint = TextSecondary,
              modifier = Modifier.size(14.dp),
            )
            Spacer(Modifier.width(4.dp))
            Text(
              text = "Notes",
              color = TextPrimary,
              fontSize = 11.sp,
              fontWeight = FontWeight.SemiBold,
            )
          }
        }
      }

      // Split, Transcript, or Highlights view — player docks to the bottom under content
      if (state.layoutMode == PlayerLayoutMode.Split) {
        Surface(
          color = ObsidianSurface,
          shape = RoundedCornerShape(20.dp),
          border = BorderStroke(1.dp, ObsidianBorder),
          modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
        ) {
          Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            AsyncImage(
              model = episode.artworkUrl,
              contentDescription = episode.title,
              contentScale = ContentScale.Crop,
              modifier = Modifier
                .size(56.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(ObsidianCard),
            )
            Spacer(Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
              Text(
                text = episode.title,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
              )
              Spacer(Modifier.height(2.dp))
              Text(
                text = episode.podcastTitle,
                fontSize = 12.sp,
                color = TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
              )
            }
            Spacer(Modifier.width(8.dp))
            Surface(
              onClick = onCycleSpeed,
              color = ObsidianCard,
              shape = RoundedCornerShape(12.dp),
              border = BorderStroke(1.dp, ObsidianBorder),
            ) {
              Text(
                text = "${state.playbackSpeed}×",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = AccentCyan,
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
              )
            }
          }
        }
      }

      val displayedSegments = if (state.layoutMode == PlayerLayoutMode.Highlights) {
        episode.segments.filterIndexed { idx, seg ->
          seg.text.length >= 90 && (idx % 4 == 0 || seg.text.contains("?"))
        }.ifEmpty { episode.segments.take(10) }
      } else {
        episode.segments
      }

      val listState = rememberLazyListState()
      val activeIndex = displayedSegments.indexOfLast { it.startMs <= state.positionMs }
        .coerceAtLeast(0)

      LaunchedEffect(activeIndex, state.isPlaying, state.transcriptAutoScroll) {
        if (
          state.transcriptAutoScroll &&
          state.isPlaying &&
          displayedSegments.isNotEmpty() &&
          state.layoutMode != PlayerLayoutMode.Highlights
        ) {
          listState.animateScrollToItem((activeIndex - 1).coerceAtLeast(0))
        }
      }

      val episodeBookmarks = state.bookmarksByEpisode[episode.id].orEmpty()

      LazyColumn(
        state = listState,
        modifier = Modifier
          .weight(1f)
          .fillMaxWidth()
          .padding(horizontal = 16.dp),
        contentPadding = PaddingValues(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
      ) {
        itemsIndexed(displayedSegments) { idx, seg ->
          val isActive = idx == activeIndex
          val segBookmarks = episodeBookmarks.filter { bm ->
            bm.timestampMs in seg.startMs until (seg.endMs.coerceAtLeast(seg.startMs + 1L))
          }
          TranscriptRow(
            segment = seg,
            isActive = isActive,
            bookmarks = segBookmarks,
            onSeek = { onSeekToMs(seg.startMs) },
            onBookmark = { onAddBookmark(seg.startMs, seg.text) },
            onUnpack = { onOpenUnpack(seg.startMs + 2000L) },
          )
        }
      }

      // Docked transport bar slides under Transcript / Highlights / Split
      TransportControlsBar(
        positionMs = state.positionMs,
        durationMs = state.durationMs,
        isPlaying = state.isPlaying,
        isPlayed = episode.id in state.playedEpisodeIds,
        onTogglePlayPause = onTogglePlayPause,
        onSkipSeconds = onSkipSeconds,
        onSeekToMs = onSeekToMs,
        onMarkAsPlayed = onMarkAsPlayed,
        onOpenUnpack = { onOpenUnpack(null) },
      )
    }
  }
}

@Composable
private fun TranscriptRow(
  segment: TranscriptSegment,
  isActive: Boolean,
  bookmarks: List<EpisodeBookmark> = emptyList(),
  onSeek: () -> Unit,
  onBookmark: () -> Unit = {},
  onUnpack: () -> Unit,
) {
  Surface(
    color = if (isActive) ObsidianCard else Color.Transparent,
    shape = RoundedCornerShape(14.dp),
    border = if (isActive) BorderStroke(1.dp, AccentIndigo.copy(alpha = 0.55f)) else null,
    modifier = Modifier
      .fillMaxWidth()
      .clickable(onClick = onSeek),
  ) {
    Row(
      modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
      verticalAlignment = Alignment.Top,
    ) {
      if (isActive) {
        Box(
          modifier = Modifier
            .width(3.dp)
            .height(38.dp)
            .clip(RoundedCornerShape(4.dp))
            .background(AccentIndigo),
        )
        Spacer(Modifier.width(10.dp))
      }
      Column(modifier = Modifier.weight(1f)) {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
          ) {
            Text(
              text = buildString {
                append(formatTimeMs(segment.startMs))
                if (!segment.speaker.isNullOrBlank()) {
                  append(" · ")
                  append(segment.speaker)
                }
              },
              fontSize = 11.sp,
              fontWeight = FontWeight.SemiBold,
              color = if (isActive) AccentCyan else TextMuted,
            )
            bookmarks.forEach { bm ->
              val isUnpack = bm.attribute == "Unpack"
              Surface(
                color = if (isUnpack) AccentAmber.copy(alpha = 0.2f) else AccentCyan.copy(alpha = 0.18f),
                shape = RoundedCornerShape(10.dp),
              ) {
                Text(
                  text = if (isUnpack) "Unpack" else "Bookmarked",
                  fontSize = 9.sp,
                  fontWeight = FontWeight.Bold,
                  color = if (isUnpack) AccentAmber else AccentCyan,
                  modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                )
              }
            }
          }
          Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
          ) {
            Surface(
              onClick = onBookmark,
              color = ObsidianCard,
              shape = RoundedCornerShape(8.dp),
              border = BorderStroke(1.dp, ObsidianBorder),
            ) {
              Icon(
                imageVector = Icons.Rounded.Bookmark,
                contentDescription = "Bookmark segment",
                tint = if (bookmarks.any { it.attribute != "Unpack" }) AccentCyan else TextSecondary,
                modifier = Modifier
                  .padding(horizontal = 6.dp, vertical = 3.dp)
                  .size(13.dp),
              )
            }
            Surface(
              onClick = onUnpack,
              color = AccentAmber.copy(alpha = 0.14f),
              shape = RoundedCornerShape(8.dp),
            ) {
              Text(
                text = "Unpack",
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = AccentAmber,
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
              )
            }
          }
        }
        Spacer(Modifier.height(4.dp))
        Text(
          text = segment.text,
          fontSize = 14.sp,
          lineHeight = 20.sp,
          color = if (isActive) TextPrimary else TextSecondary,
        )
      }
    }
  }
}

@Composable
private fun TransportControlsBar(
  positionMs: Long,
  durationMs: Long,
  isPlaying: Boolean,
  isPlayed: Boolean,
  onTogglePlayPause: () -> Unit,
  onSkipSeconds: (Int) -> Unit,
  onSeekToMs: (Long) -> Unit,
  onMarkAsPlayed: () -> Unit,
  onOpenUnpack: () -> Unit,
) {
  Surface(
    color = ObsidianSurface,
    border = BorderStroke(1.dp, ObsidianBorder),
    shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
    modifier = Modifier.fillMaxWidth(),
  ) {
    Column(
      modifier = Modifier
        .fillMaxWidth()
        .padding(horizontal = 14.dp, vertical = 12.dp),
    ) {
      val safeDuration = durationMs.coerceAtLeast(1L)
      val fraction = (positionMs.toFloat() / safeDuration.toFloat()).coerceIn(0f, 1f)
      Slider(
        value = fraction,
        onValueChange = { onSeekToMs((it * safeDuration).toLong()) },
        colors = SliderDefaults.colors(
          thumbColor = AccentCyan,
          activeTrackColor = AccentIndigo,
          inactiveTrackColor = ObsidianCard,
        ),
        modifier = Modifier.fillMaxWidth(),
      )
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        Text(formatTimeMs(positionMs), fontSize = 11.sp, color = TextSecondary)
        Text(formatTimeMs(durationMs), fontSize = 11.sp, color = TextSecondary)
      }
      Spacer(Modifier.height(8.dp))
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
          IconButton(
            onClick = { onSkipSeconds(-10) },
            modifier = Modifier.size(52.dp),
          ) {
            Icon(
              imageVector = Icons.Rounded.Replay10,
              contentDescription = "Rewind 10s",
              tint = TextPrimary,
              modifier = Modifier.size(31.dp),
            )
          }
          Spacer(Modifier.width(2.dp))
          IconButton(
            onClick = onTogglePlayPause,
            modifier = Modifier
              .size(66.dp)
              .clip(CircleShape)
              .background(TextPrimary),
          ) {
            Icon(
              imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
              contentDescription = if (isPlaying) "Pause" else "Play",
              tint = ObsidianBg,
              modifier = Modifier.size(39.dp),
            )
          }
          Spacer(Modifier.width(2.dp))
          IconButton(
            onClick = { onSkipSeconds(30) },
            modifier = Modifier.size(52.dp),
          ) {
            Icon(
              imageVector = Icons.Rounded.Forward30,
              contentDescription = "Forward 30s",
              tint = TextPrimary,
              modifier = Modifier.size(31.dp),
            )
          }
        }

        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          Surface(
            onClick = onOpenUnpack,
            shape = RoundedCornerShape(26.dp),
            color = Color.Transparent,
          ) {
            Row(
              modifier = Modifier
                .background(
                  Brush.horizontalGradient(listOf(AccentIndigo, AccentCyan)),
                  shape = RoundedCornerShape(26.dp),
                )
                .padding(horizontal = 18.dp, vertical = 14.dp),
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Icon(
                imageVector = Icons.Rounded.AutoAwesome,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(22.dp),
              )
              Spacer(Modifier.width(6.dp))
              Text(
                text = "Unpack",
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp,
                maxLines = 1,
              )
            }
          }

          Surface(
            onClick = onMarkAsPlayed,
            color = if (isPlayed) AccentCyan.copy(alpha = 0.2f) else ObsidianCard,
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, if (isPlayed) AccentCyan else ObsidianBorder),
          ) {
            Box(
              modifier = Modifier.size(50.dp),
              contentAlignment = Alignment.Center,
            ) {
              Icon(
                imageVector = Icons.Rounded.DoneAll,
                contentDescription = "Mark as played",
                tint = if (isPlayed) AccentCyan else TextSecondary,
                modifier = Modifier.size(24.dp),
              )
            }
          }
        }
      }
    }
  }
}

@Composable
private fun TranscriptStatusPill(
  isReady: Boolean,
  isTranscribing: Boolean,
  progressPct: Int = 0,
) {
  val (bg, border, fg, label) = when {
    isReady -> listOf(
      Color(0xFF10B981).copy(alpha = 0.16f),
      Color(0xFF34D399).copy(alpha = 0.45f),
      Color(0xFF6EE7B7),
      "Unpack Ready",
    )
    isTranscribing -> listOf(
      AccentIndigo.copy(alpha = 0.22f),
      AccentIndigo.copy(alpha = 0.55f),
      AccentCyan,
      if (progressPct in 1..99) "Transcribing $progressPct%" else "Transcribing…",
    )
    else -> listOf(
      AccentAmber.copy(alpha = 0.14f),
      AccentAmber.copy(alpha = 0.4f),
      AccentAmber,
      "Transcribe",
    )
  }
  Surface(
    color = bg as Color,
    shape = RoundedCornerShape(10.dp),
    border = BorderStroke(1.dp, border as Color),
  ) {
    Text(
      text = label as String,
      fontSize = 10.sp,
      fontWeight = FontWeight.Bold,
      color = fg as Color,
      modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
    )
  }
}

@Composable
private fun ReorderableNextUpList(
  episodes: List<EpisodeRecord>,
  allEpisodes: List<EpisodeRecord> = emptyList(),
  playedEpisodeIds: Set<String> = emptySet(),
  bookmarksByEpisode: Map<String, List<EpisodeBookmark>> = emptyMap(),
  selectedEpisodeId: String?,
  transcribingEpisodeId: String?,
  transcribeProgressPct: Int,
  isLoading: Boolean,
  onSelectEpisode: (EpisodeRecord) -> Unit,
  onReorder: (Int, Int) -> Unit,
  onSortByDate: (QueueDateSort) -> Unit = {},
  onPlayNext: (EpisodeRecord) -> Unit = {},
  onPlayLast: (EpisodeRecord) -> Unit = {},
  onRemoveFromQueue: (String) -> Unit = {},
  onUndoCompleted: (EpisodeRecord) -> Unit = {},
  onUnpackEpisode: (EpisodeRecord) -> Unit = {},
  onOpenListeningSummary: (EpisodeRecord) -> Unit = {},
  modifier: Modifier = Modifier,
) {
  var draggingIndex by remember { mutableStateOf<Int?>(null) }
  var dragOffsetY by remember { mutableFloatStateOf(0f) }
  var recentlyFinishedExpanded by remember { mutableStateOf(false) }
  val itemHeightPx = with(LocalDensity.current) { 108.dp.toPx() }
  val recentlyFinished = remember(allEpisodes, playedEpisodeIds) {
    allEpisodes.filter { it.id in playedEpisodeIds }.take(10)
  }

  Column(modifier = modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(top = 8.dp),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text(
        text = "Up Next (${episodes.size})",
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold,
        color = TextPrimary,
      )
      if (episodes.size > 1) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
          Surface(
            onClick = { onSortByDate(QueueDateSort.NewestFirst) },
            color = AccentIndigo.copy(alpha = 0.22f),
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, AccentIndigo.copy(alpha = 0.45f)),
          ) {
            Text(
              text = "Newest",
              fontSize = 11.sp,
              fontWeight = FontWeight.SemiBold,
              color = AccentCyan,
              modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            )
          }
          Surface(
            onClick = { onSortByDate(QueueDateSort.OldestFirst) },
            color = ObsidianSurface,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, ObsidianBorder),
          ) {
            Text(
              text = "Oldest",
              fontSize = 11.sp,
              fontWeight = FontWeight.SemiBold,
              color = TextSecondary,
              modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            )
          }
        }
      }
    }
    Text(
      text = "Drag handles, sort by date, or use Play Next / Play Last · Auto-removes when finished",
      fontSize = 11.sp,
      color = TextSecondary,
      modifier = Modifier.padding(top = 2.dp, bottom = 10.dp),
    )

    if (isLoading && episodes.isEmpty()) {
      Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(color = AccentCyan)
      }
    } else {
      LazyColumn(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = PaddingValues(bottom = 16.dp),
      ) {
        if (episodes.isEmpty()) {
          item(key = "empty-queue") {
            Surface(
              color = ObsidianSurface,
              shape = RoundedCornerShape(16.dp),
              border = BorderStroke(1.dp, ObsidianBorder),
              modifier = Modifier.fillMaxWidth(),
            ) {
              Text(
                text = "Your Up Next queue is empty. Use Play Next or Play Last on any episode in Discover or Following.",
                fontSize = 12.sp,
                color = TextSecondary,
                modifier = Modifier.padding(16.dp),
              )
            }
          }
        }

        itemsIndexed(episodes, key = { _, ep -> ep.id }) { idx, ep ->
          val isCurrent = ep.id == selectedEpisodeId
          val isDragging = draggingIndex == idx
          val isTranscribing = ep.id == transcribingEpisodeId
          val isReady = ep.segments.isNotEmpty() || ep.transcriptStatus == "ready"

          Surface(
            onClick = { onSelectEpisode(ep) },
            color = if (isDragging) ObsidianCard else if (isCurrent) ObsidianCard else ObsidianSurface,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(
              1.dp,
              when {
                isDragging -> AccentCyan
                isCurrent -> AccentIndigo
                else -> ObsidianBorder
              },
            ),
            modifier = Modifier
              .fillMaxWidth()
              .zIndex(if (isDragging) 10f else 0f)
              .graphicsLayer {
                translationY = if (isDragging) dragOffsetY else 0f
                scaleX = if (isDragging) 1.02f else 1f
                scaleY = if (isDragging) 1.02f else 1f
                shadowElevation = if (isDragging) 20f else 0f
              },
          ) {
            Column(modifier = Modifier.padding(12.dp)) {
              Row(verticalAlignment = Alignment.CenterVertically) {
                Column(
                  horizontalAlignment = Alignment.CenterHorizontally,
                  modifier = Modifier
                    .padding(end = 8.dp)
                    .pointerInput(ep.id, episodes.size) {
                      detectDragGestures(
                        onDragStart = {
                          draggingIndex = idx
                          dragOffsetY = 0f
                        },
                        onDragEnd = {
                          draggingIndex = null
                          dragOffsetY = 0f
                        },
                        onDragCancel = {
                          draggingIndex = null
                          dragOffsetY = 0f
                        },
                        onDrag = { change, dragAmount ->
                          change.consume()
                          val currentIdx = draggingIndex ?: return@detectDragGestures
                          dragOffsetY += dragAmount.y
                          val steps = (dragOffsetY / itemHeightPx).toInt()
                          if (steps != 0) {
                            val targetIdx = (currentIdx + steps).coerceIn(0, episodes.lastIndex)
                            if (targetIdx != currentIdx) {
                              onReorder(currentIdx, targetIdx)
                              draggingIndex = targetIdx
                              dragOffsetY -= (targetIdx - currentIdx) * itemHeightPx
                            }
                          }
                        },
                      )
                    },
                ) {
                  Icon(
                    imageVector = Icons.Rounded.DragHandle,
                    contentDescription = "Drag to reorder",
                    tint = if (isDragging) AccentCyan else TextSecondary,
                    modifier = Modifier.size(22.dp),
                  )
                  Text(
                    text = "#${idx + 1}",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = TextMuted,
                  )
                }

                AsyncImage(
                  model = ep.artworkUrl,
                  contentDescription = ep.title,
                  contentScale = ContentScale.Crop,
                  modifier = Modifier
                    .size(48.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(ObsidianBg),
                )
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                  Text(
                    text = ep.title,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = TextPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                  )
                  Spacer(Modifier.height(3.dp))
                  Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                  ) {
                    TranscriptStatusPill(
                      isReady = isReady,
                      isTranscribing = isTranscribing,
                      progressPct = transcribeProgressPct,
                    )
                    Text(
                      text = ep.podcastTitle,
                      fontSize = 11.sp,
                      color = TextSecondary,
                      maxLines = 1,
                      overflow = TextOverflow.Ellipsis,
                    )
                  }
                  val pubLabel = formatEpisodePubDate(ep.pubDate)
                  val durLabel = ep.durationSec?.takeIf { it > 0 }?.let {
                    formatTimeMs((it * 1000.0).toLong())
                  }
                  if (pubLabel != null || durLabel != null) {
                    Spacer(Modifier.height(3.dp))
                    Row(
                      verticalAlignment = Alignment.CenterVertically,
                      horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                      if (pubLabel != null) {
                        Icon(
                          imageVector = Icons.Rounded.CalendarToday,
                          contentDescription = "Published date",
                          tint = TextMuted,
                          modifier = Modifier.size(11.dp),
                        )
                        Text(
                          text = pubLabel,
                          fontSize = 11.sp,
                          color = TextMuted,
                          maxLines = 1,
                        )
                      }
                      if (durLabel != null) {
                        Text(
                          text = if (pubLabel != null) "· $durLabel" else durLabel,
                          fontSize = 11.sp,
                          color = TextMuted,
                          maxLines = 1,
                        )
                      }
                    }
                  }
                }
              }

              // Quick Queue Actions: Play Next, Play Last, Unpack, Remove
              Spacer(Modifier.height(8.dp))
              Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
              ) {
                if (idx > 0) {
                  Surface(
                    onClick = { onPlayNext(ep) },
                    color = ObsidianBg,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, ObsidianBorder),
                  ) {
                    Row(
                      modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                      verticalAlignment = Alignment.CenterVertically,
                    ) {
                      Icon(Icons.Rounded.VerticalAlignTop, null, tint = AccentCyan, modifier = Modifier.size(13.dp))
                      Spacer(Modifier.width(3.dp))
                      Text("Play Next", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = TextPrimary)
                    }
                  }
                }
                if (idx < episodes.lastIndex) {
                  Surface(
                    onClick = { onPlayLast(ep) },
                    color = ObsidianBg,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, ObsidianBorder),
                  ) {
                    Row(
                      modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                      verticalAlignment = Alignment.CenterVertically,
                    ) {
                      Icon(Icons.Rounded.VerticalAlignBottom, null, tint = TextSecondary, modifier = Modifier.size(13.dp))
                      Spacer(Modifier.width(3.dp))
                      Text("Play Last", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = TextSecondary)
                    }
                  }
                }
                if (isReady) {
                  Surface(
                    onClick = { onUnpackEpisode(ep) },
                    color = AccentAmber.copy(alpha = 0.14f),
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, AccentAmber.copy(alpha = 0.4f)),
                  ) {
                    Text(
                      text = "Unpack",
                      fontSize = 10.sp,
                      fontWeight = FontWeight.Bold,
                      color = AccentAmber,
                      modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                  }
                }
                Spacer(Modifier.weight(1f))
                Surface(
                  onClick = { onRemoveFromQueue(ep.id) },
                  color = AccentRose.copy(alpha = 0.14f),
                  shape = RoundedCornerShape(10.dp),
                  border = BorderStroke(1.dp, AccentRose.copy(alpha = 0.35f)),
                ) {
                  Icon(
                    imageVector = Icons.Rounded.Close,
                    contentDescription = "Remove from queue",
                    tint = AccentRose,
                    modifier = Modifier
                      .padding(horizontal = 6.dp, vertical = 4.dp)
                      .size(14.dp),
                  )
                }
              }

              if (isTranscribing) {
                Spacer(Modifier.height(8.dp))
                LinearProgressIndicator(
                  progress = { (transcribeProgressPct / 100f).coerceIn(0.05f, 1f) },
                  color = AccentCyan,
                  trackColor = ObsidianBg,
                  modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(RoundedCornerShape(4.dp)),
                )
              }
            }
          }
        }

        // Collapsible "Recently Finished" tray (collapsed by default, last 10 completed episodes)
        item(key = "recently-finished-tray") {
          Spacer(Modifier.height(8.dp))
          Surface(
            onClick = { recentlyFinishedExpanded = !recentlyFinishedExpanded },
            color = ObsidianSurface,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, ObsidianBorder),
            modifier = Modifier.fillMaxWidth(),
          ) {
            Row(
              modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.SpaceBetween,
            ) {
              Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.History, null, tint = AccentCyan, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(
                  text = "Recently Finished (${recentlyFinished.size} / 10)",
                  fontSize = 13.sp,
                  fontWeight = FontWeight.Bold,
                  color = TextPrimary,
                )
              }
              Icon(
                imageVector = if (recentlyFinishedExpanded) {
                  Icons.Rounded.KeyboardArrowUp
                } else {
                  Icons.Rounded.KeyboardArrowDown
                },
                contentDescription = if (recentlyFinishedExpanded) "Collapse" else "Expand",
                tint = TextSecondary,
              )
            }
          }
        }

        if (recentlyFinishedExpanded) {
          if (recentlyFinished.isEmpty()) {
            item(key = "recently-finished-empty") {
              Text(
                text = "Completed episodes automatically move here for one-tap Undo or Unpack review.",
                fontSize = 12.sp,
                color = TextSecondary,
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
              )
            }
          } else {
            itemsIndexed(recentlyFinished, key = { _, ep -> "finished-${ep.id}" }) { _, ep ->
              val bms = bookmarksByEpisode[ep.id].orEmpty()
              val qCount = bms.count { it.attribute == "Unpack" }
              Surface(
                color = ObsidianSurface,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, ObsidianBorder),
                modifier = Modifier.fillMaxWidth(),
              ) {
                Column(modifier = Modifier.padding(12.dp)) {
                  Text(
                    text = ep.title,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                  )
                  Text(
                    text = "${ep.podcastTitle} · ${bms.size} bookmarks · $qCount Unpacks",
                    fontSize = 11.sp,
                    color = TextSecondary,
                    maxLines = 1,
                  )
                  Spacer(Modifier.height(8.dp))
                  Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Surface(
                      onClick = { onUndoCompleted(ep) },
                      color = ObsidianCard,
                      shape = RoundedCornerShape(10.dp),
                      border = BorderStroke(1.dp, ObsidianBorder),
                    ) {
                      Row(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                      ) {
                        Icon(Icons.Rounded.Undo, null, tint = TextPrimary, modifier = Modifier.size(13.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Undo", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = TextPrimary)
                      }
                    }
                    Surface(
                      onClick = { onUnpackEpisode(ep) },
                      color = AccentAmber.copy(alpha = 0.16f),
                      shape = RoundedCornerShape(10.dp),
                      border = BorderStroke(1.dp, AccentAmber.copy(alpha = 0.45f)),
                    ) {
                      Text(
                        text = "Unpack",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = AccentAmber,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                      )
                    }
                    Surface(
                      onClick = { onOpenListeningSummary(ep) },
                      color = AccentIndigo.copy(alpha = 0.2f),
                      shape = RoundedCornerShape(10.dp),
                      border = BorderStroke(1.dp, AccentIndigo.copy(alpha = 0.45f)),
                    ) {
                      Text(
                        text = "Summary",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = AccentCyan,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                      )
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}

@Composable
private fun ListeningSummaryDialog(
  episode: EpisodeRecord,
  data: ListeningSummaryResponse?,
  isLoading: Boolean,
  isGenerating: Boolean,
  onSummarize: () -> Unit,
  onDismiss: () -> Unit,
) {
  var expandedId by remember { mutableStateOf<String?>(null) }

  AlertDialog(
    onDismissRequest = onDismiss,
    containerColor = ObsidianSurface,
    titleContentColor = TextPrimary,
    textContentColor = TextSecondary,
    title = {
      Column {
        Text("Listening Summary", fontSize = 12.sp, color = AccentAmber, fontWeight = FontWeight.Bold)
        Text(episode.title, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 2)
      }
    },
    text = {
      if (isLoading) {
        Box(modifier = Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
          CircularProgressIndicator(color = AccentCyan)
        }
      } else {
        LazyColumn(
          modifier = Modifier.fillMaxWidth(),
          verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          item {
            Text(
              text = "Listened: ${data?.lastListenedAt?.take(16)?.replace('T', ' ') ?: "Recorded"} · " +
                "${((data?.listenedSec ?: 0L) / 60L)}m · ${data?.questionCount ?: 0} Q&A",
              fontSize = 12.sp,
              color = AccentCyan,
              fontWeight = FontWeight.SemiBold,
            )
          }
          val bms = data?.bookmarks.orEmpty()
          itemsIndexed(bms) { _, bm ->
            val isUnpack = bm.attribute == "Unpack"
            val isExpanded = expandedId == bm.id
            Surface(
              onClick = { if (isUnpack) expandedId = if (isExpanded) null else bm.id },
              color = ObsidianCard,
              shape = RoundedCornerShape(12.dp),
              border = BorderStroke(1.dp, if (isUnpack) AccentAmber.copy(alpha = 0.45f) else ObsidianBorder),
              modifier = Modifier.fillMaxWidth(),
            ) {
              Column(modifier = Modifier.padding(10.dp)) {
                Text(
                  text = "${formatTimeMs(bm.timestampMs)} · ${bm.attribute}",
                  fontSize = 11.sp,
                  fontWeight = FontWeight.Bold,
                  color = if (isUnpack) AccentAmber else AccentCyan,
                )
                if (!bm.question.isNullOrBlank()) {
                  Text(bm.question, fontSize = 12.sp, color = TextPrimary, fontWeight = FontWeight.SemiBold)
                } else if (!bm.segmentText.isNullOrBlank()) {
                  Text(bm.segmentText, fontSize = 11.sp, color = TextSecondary, maxLines = 2)
                }
                if (isUnpack && isExpanded && !bm.response.isNullOrBlank()) {
                  Spacer(Modifier.height(6.dp))
                  Text(bm.response, fontSize = 12.sp, color = TextSecondary)
                }
              }
            }
          }
          val summary = data?.summary
          if (summary != null) {
            item {
              Surface(
                color = AccentIndigo.copy(alpha = 0.18f),
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(1.dp, AccentIndigo.copy(alpha = 0.45f)),
                modifier = Modifier.fillMaxWidth(),
              ) {
                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                  Text(summary.verdictLabel, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = AccentAmber)
                  Text("Thesis: ${summary.thesis}", fontSize = 12.sp, color = TextPrimary)
                  Text("Perspective Shift: ${summary.perspectiveShift}", fontSize = 12.sp, color = TextSecondary)
                  Text(summary.verdictExplanation, fontSize = 12.sp, color = TextSecondary)
                }
              }
            }
          }
        }
      }
    },
    confirmButton = {
      Button(
        onClick = onSummarize,
        enabled = !isGenerating && !isLoading,
        colors = ButtonDefaults.buttonColors(containerColor = AccentAmber, contentColor = ObsidianBg),
      ) {
        Text(if (isGenerating) "Summarizing..." else "Summarize", fontWeight = FontWeight.Bold)
      }
    },
    dismissButton = {
      OutlinedButton(onClick = onDismiss) {
        Text("Close", color = TextPrimary)
      }
    },
  )
}

@Composable
private fun FollowingShowsContent(
  shows: List<FollowedPodcast>,
  sort: QueueDateSort,
  isLoading: Boolean,
  isChecking: Boolean,
  statusMessage: String?,
  onSetSort: (QueueDateSort) -> Unit,
  onCheckAll: () -> Unit,
  onQueueLatest: (FollowedPodcast) -> Unit,
  onToggleAutoDownload: (String, Boolean) -> Unit,
  onOpenShow: (FollowedPodcast) -> Unit,
  modifier: Modifier = Modifier,
) {
  Column(modifier = modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(top = 8.dp),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text(
        text = "Following (${shows.size})",
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold,
        color = TextPrimary,
      )
      Row(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        if (shows.size > 1) {
          Surface(
            onClick = { onSetSort(QueueDateSort.NewestFirst) },
            color = if (sort == QueueDateSort.NewestFirst) AccentIndigo.copy(alpha = 0.25f) else ObsidianSurface,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(
              1.dp,
              if (sort == QueueDateSort.NewestFirst) AccentIndigo.copy(alpha = 0.5f) else ObsidianBorder,
            ),
          ) {
            Text(
              text = "Newest",
              fontSize = 11.sp,
              fontWeight = FontWeight.SemiBold,
              color = if (sort == QueueDateSort.NewestFirst) AccentCyan else TextSecondary,
              modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
            )
          }
          Surface(
            onClick = { onSetSort(QueueDateSort.OldestFirst) },
            color = if (sort == QueueDateSort.OldestFirst) AccentIndigo.copy(alpha = 0.25f) else ObsidianSurface,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(
              1.dp,
              if (sort == QueueDateSort.OldestFirst) AccentIndigo.copy(alpha = 0.5f) else ObsidianBorder,
            ),
          ) {
            Text(
              text = "Oldest",
              fontSize = 11.sp,
              fontWeight = FontWeight.SemiBold,
              color = if (sort == QueueDateSort.OldestFirst) AccentCyan else TextSecondary,
              modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
            )
          }
        }
        Surface(
          onClick = { if (!isChecking) onCheckAll() },
          color = ObsidianSurface,
          shape = RoundedCornerShape(10.dp),
          border = BorderStroke(1.dp, ObsidianBorder),
        ) {
          Row(
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            if (isChecking) {
              CircularProgressIndicator(
                modifier = Modifier.size(12.dp),
                strokeWidth = 2.dp,
                color = AccentCyan,
              )
            } else {
              Icon(
                imageVector = Icons.Rounded.Refresh,
                contentDescription = "Check for new episodes",
                tint = AccentCyan,
                modifier = Modifier.size(13.dp),
              )
            }
            Spacer(Modifier.width(4.dp))
            Text(
              text = "Check",
              fontSize = 11.sp,
              fontWeight = FontWeight.SemiBold,
              color = TextPrimary,
            )
          }
        }
      }
    }

    Text(
      text = "Ordered by most recent episode · Auto-downloaded episodes are added to Up Next",
      fontSize = 11.sp,
      color = TextSecondary,
      modifier = Modifier.padding(top = 2.dp, bottom = 10.dp),
    )

    if (!statusMessage.isNullOrBlank()) {
      Surface(
        color = AccentCyan.copy(alpha = 0.12f),
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, AccentCyan.copy(alpha = 0.35f)),
        modifier = Modifier
          .fillMaxWidth()
          .padding(bottom = 10.dp),
      ) {
        Text(
          text = statusMessage,
          fontSize = 11.sp,
          color = AccentCyan,
          modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
        )
      }
    }

    if (isLoading && shows.isEmpty()) {
      Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(color = AccentCyan)
      }
    } else if (shows.isEmpty()) {
      Surface(
        color = ObsidianSurface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, ObsidianBorder),
        modifier = Modifier.fillMaxWidth(),
      ) {
        Text(
          text = "No followed shows yet. Follow podcasts in Depthcasts to see them here ordered by their newest episode.",
          fontSize = 12.sp,
          color = TextSecondary,
          modifier = Modifier.padding(16.dp),
        )
      }
    } else {
      LazyColumn(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = PaddingValues(bottom = 16.dp),
      ) {
        itemsIndexed(shows, key = { _, s -> s.id }) { _, show ->
          val latestDate = formatEpisodePubDate(show.latestPubDate)
          Surface(
            onClick = { onOpenShow(show) },
            color = ObsidianSurface,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, ObsidianBorder),
            modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(12.dp)) {
              Row(verticalAlignment = Alignment.CenterVertically) {
                AsyncImage(
                  model = show.artworkUrl,
                  contentDescription = show.podcastTitle,
                  contentScale = ContentScale.Crop,
                  modifier = Modifier
                    .size(56.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(ObsidianBg),
                )
                Spacer(Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                  Text(
                    text = show.podcastTitle,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                  )
                  if (latestDate != null) {
                    Spacer(Modifier.height(3.dp))
                    Row(
                      verticalAlignment = Alignment.CenterVertically,
                      horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                      Icon(
                        imageVector = Icons.Rounded.CalendarToday,
                        contentDescription = "Most recent episode date",
                        tint = AccentCyan,
                        modifier = Modifier.size(11.dp),
                      )
                      Text(
                        text = "Latest: $latestDate",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = AccentCyan,
                        maxLines = 1,
                      )
                    }
                  }
                  if (!show.latestEpisodeTitle.isNullOrBlank()) {
                    Spacer(Modifier.height(2.dp))
                    Text(
                      text = show.latestEpisodeTitle,
                      fontSize = 11.sp,
                      color = TextSecondary,
                      maxLines = 1,
                      overflow = TextOverflow.Ellipsis,
                    )
                  }
                }
              }

              Spacer(Modifier.height(8.dp))
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Row(
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                  Icon(
                    imageVector = Icons.Rounded.Download,
                    contentDescription = null,
                    tint = if (show.autoTranscribe) AccentCyan else TextMuted,
                    modifier = Modifier.size(15.dp),
                  )
                  Column {
                    Text(
                      text = "Auto-download new episodes",
                      fontSize = 11.sp,
                      fontWeight = FontWeight.SemiBold,
                      color = TextPrimary,
                    )
                    Text(
                      text = "Automatically adds to Up Next",
                      fontSize = 10.sp,
                      color = TextMuted,
                    )
                  }
                }
                Switch(
                  checked = show.autoTranscribe,
                  onCheckedChange = { enabled -> onToggleAutoDownload(show.id, enabled) },
                  colors = SwitchDefaults.colors(
                    checkedThumbColor = Color.White,
                    checkedTrackColor = AccentIndigo,
                    uncheckedThumbColor = TextSecondary,
                    uncheckedTrackColor = ObsidianCard,
                  ),
                )
              }

              Spacer(Modifier.height(4.dp))
              Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Surface(
                  onClick = { onOpenShow(show) },
                  color = ObsidianBg,
                  shape = RoundedCornerShape(10.dp),
                  border = BorderStroke(1.dp, ObsidianBorder),
                ) {
                  Text(
                    text = "Episodes",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = TextPrimary,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                  )
                }
                Surface(
                  onClick = { onQueueLatest(show) },
                  color = AccentIndigo.copy(alpha = 0.2f),
                  shape = RoundedCornerShape(10.dp),
                  border = BorderStroke(1.dp, AccentIndigo.copy(alpha = 0.45f)),
                ) {
                  Text(
                    text = "+ Queue Latest",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = AccentCyan,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                  )
                }
              }
            }
          }
        }
      }
    }
  }
}

@Composable
private fun FollowedShowDetailContent(
  show: FollowedPodcast,
  episodes: List<RssFeedEpisode>,
  isLoading: Boolean,
  ingestingGuid: String?,
  onBack: () -> Unit,
  onToggleAutoDownload: (Boolean) -> Unit,
  onUnfollow: () -> Unit,
  onActOnEpisode: (RssFeedEpisode, String) -> Unit,
  onOpenEpisodeNotes: (RssFeedEpisode) -> Unit,
  modifier: Modifier = Modifier,
) {
  Column(modifier = modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(top = 6.dp, bottom = 8.dp),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Surface(
        onClick = onBack,
        color = ObsidianSurface,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, ObsidianBorder),
      ) {
        Row(
          modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
            contentDescription = "Back to Following",
            tint = TextPrimary,
            modifier = Modifier.size(16.dp),
          )
          Spacer(Modifier.width(5.dp))
          Text("Following", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = TextPrimary)
        }
      }

      Surface(
        onClick = onUnfollow,
        color = AccentRose.copy(alpha = 0.14f),
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, AccentRose.copy(alpha = 0.4f)),
      ) {
        Row(
          modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Icon(
            imageVector = Icons.Rounded.DeleteOutline,
            contentDescription = "Unfollow",
            tint = AccentRose,
            modifier = Modifier.size(15.dp),
          )
          Spacer(Modifier.width(4.dp))
          Text("Unfollow", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = AccentRose)
        }
      }
    }

    // Show Hero & Show-level Auto-Download Toggle
    Surface(
      color = ObsidianSurface,
      shape = RoundedCornerShape(18.dp),
      border = BorderStroke(1.dp, ObsidianBorder),
      modifier = Modifier
        .fillMaxWidth()
        .padding(bottom = 10.dp),
    ) {
      Column(modifier = Modifier.padding(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
          AsyncImage(
            model = show.artworkUrl,
            contentDescription = show.podcastTitle,
            contentScale = ContentScale.Crop,
            modifier = Modifier
              .size(60.dp)
              .clip(RoundedCornerShape(14.dp))
              .background(ObsidianBg),
          )
          Spacer(Modifier.width(12.dp))
          Column(modifier = Modifier.weight(1f)) {
            Text(
              text = show.podcastTitle,
              fontSize = 16.sp,
              fontWeight = FontWeight.Bold,
              color = TextPrimary,
            )
            if (!show.author.isNullOrBlank()) {
              Text(
                text = show.author,
                fontSize = 12.sp,
                color = AccentCyan,
              )
            }
            Text(
              text = if (isLoading) "Loading episodes…" else "${episodes.size} episodes (newest first)",
              fontSize = 11.sp,
              color = TextSecondary,
            )
          }
        }
        Spacer(Modifier.height(10.dp))
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Column(modifier = Modifier.weight(1f)) {
            Text(
              text = "Auto-download new episodes",
              fontSize = 12.sp,
              fontWeight = FontWeight.SemiBold,
              color = TextPrimary,
            )
            Text(
              text = "Automatically downloads & adds new episodes to Up Next",
              fontSize = 10.sp,
              color = TextSecondary,
            )
          }
          Switch(
            checked = show.autoTranscribe,
            onCheckedChange = onToggleAutoDownload,
            colors = SwitchDefaults.colors(
              checkedThumbColor = Color.White,
              checkedTrackColor = AccentIndigo,
              uncheckedThumbColor = TextSecondary,
              uncheckedTrackColor = ObsidianCard,
            ),
          )
        }
      }
    }

    if (isLoading) {
      Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(color = AccentCyan)
      }
    } else {
      LazyColumn(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = PaddingValues(bottom = 16.dp),
      ) {
        itemsIndexed(episodes, key = { idx, ep -> "${ep.guid}_$idx" }) { _, ep ->
          val key = ep.guid.ifBlank { ep.audioUrl }
          val busy = ingestingGuid == key
          val pubLabel = formatEpisodePubDate(ep.pubDate)
          val durLabel = ep.durationSec?.takeIf { it > 0 }?.let {
            formatTimeMs((it * 1000.0).toLong())
          }

          Surface(
            color = ObsidianSurface,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, ObsidianBorder),
            modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(12.dp)) {
              Text(
                text = ep.title,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
              )
              if (pubLabel != null || durLabel != null) {
                Spacer(Modifier.height(3.dp))
                Row(
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                  if (pubLabel != null) {
                    Icon(
                      imageVector = Icons.Rounded.CalendarToday,
                      contentDescription = "Published date",
                      tint = TextMuted,
                      modifier = Modifier.size(11.dp),
                    )
                    Text(pubLabel, fontSize = 11.sp, color = TextMuted)
                  }
                  if (durLabel != null) {
                    Text(
                      text = if (pubLabel != null) "· $durLabel" else durLabel,
                      fontSize = 11.sp,
                      color = TextMuted,
                    )
                  }
                }
              }
              Spacer(Modifier.height(8.dp))
              Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Surface(
                  onClick = { if (!busy) onActOnEpisode(ep, "play") },
                  color = AccentIndigo,
                  shape = RoundedCornerShape(10.dp),
                ) {
                  Text(
                    text = if (busy) "Loading…" else "Play",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                  )
                }
                Surface(
                  onClick = { if (!busy) onActOnEpisode(ep, "next") },
                  color = ObsidianBg,
                  shape = RoundedCornerShape(10.dp),
                  border = BorderStroke(1.dp, ObsidianBorder),
                ) {
                  Text(
                    text = "Play Next",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = AccentCyan,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                  )
                }
                Surface(
                  onClick = { if (!busy) onActOnEpisode(ep, "last") },
                  color = ObsidianBg,
                  shape = RoundedCornerShape(10.dp),
                  border = BorderStroke(1.dp, ObsidianBorder),
                ) {
                  Text(
                    text = "Play Last",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = TextSecondary,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                  )
                }
                Surface(
                  onClick = { onOpenEpisodeNotes(ep) },
                  color = ObsidianBg,
                  shape = RoundedCornerShape(10.dp),
                  border = BorderStroke(1.dp, ObsidianBorder),
                ) {
                  Text(
                    text = "Notes",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = TextPrimary,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                  )
                }
              }
            }
          }
        }
      }
    }
  }
}

@Composable
private fun LibraryListContent(
  title: String,
  episodes: List<EpisodeRecord>,
  selectedEpisodeId: String?,
  transcribingEpisodeId: String? = null,
  isLoading: Boolean,
  onSelectEpisode: (EpisodeRecord) -> Unit,
  onPlayNext: (EpisodeRecord) -> Unit = {},
  onPlayLast: (EpisodeRecord) -> Unit = {},
  onOpenShowNotes: (EpisodeRecord) -> Unit = {},
  modifier: Modifier = Modifier,
) {
  Column(modifier = modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
    Text(
      text = title,
      fontSize = 16.sp,
      fontWeight = FontWeight.Bold,
      color = TextPrimary,
      modifier = Modifier.padding(vertical = 8.dp),
    )
    if (isLoading && episodes.isEmpty()) {
      Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(color = AccentCyan)
      }
    } else {
      LazyColumn(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = PaddingValues(bottom = 16.dp),
      ) {
        itemsIndexed(episodes) { _, ep ->
          val isCurrent = ep.id == selectedEpisodeId
          val isReady = ep.segments.isNotEmpty() || ep.transcriptStatus == "ready"
          val isTranscribing = ep.id == transcribingEpisodeId
          Surface(
            onClick = { onSelectEpisode(ep) },
            color = if (isCurrent) ObsidianCard else ObsidianSurface,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, if (isCurrent) AccentIndigo else ObsidianBorder),
            modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(12.dp)) {
              Row(verticalAlignment = Alignment.CenterVertically) {
                AsyncImage(
                  model = ep.artworkUrl,
                  contentDescription = ep.title,
                  contentScale = ContentScale.Crop,
                  modifier = Modifier
                    .size(52.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(ObsidianBg),
                )
                Spacer(Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                  Text(
                    text = ep.title,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = TextPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                  )
                  Spacer(Modifier.height(3.dp))
                  Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                  ) {
                    TranscriptStatusPill(isReady = isReady, isTranscribing = isTranscribing)
                    Text(
                      text = ep.podcastTitle,
                      fontSize = 11.sp,
                      color = TextSecondary,
                      maxLines = 1,
                      overflow = TextOverflow.Ellipsis,
                    )
                  }
                  val libPubLabel = formatEpisodePubDate(ep.pubDate)
                  if (libPubLabel != null) {
                    Spacer(Modifier.height(2.dp))
                    Row(
                      verticalAlignment = Alignment.CenterVertically,
                      horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                      Icon(
                        imageVector = Icons.Rounded.CalendarToday,
                        contentDescription = "Published date",
                        tint = TextMuted,
                        modifier = Modifier.size(11.dp),
                      )
                      Text(
                        text = libPubLabel,
                        fontSize = 11.sp,
                        color = TextMuted,
                        maxLines = 1,
                      )
                    }
                  }
                }
              }
              Spacer(Modifier.height(8.dp))
              Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Surface(
                  onClick = { onPlayNext(ep) },
                  color = ObsidianBg,
                  shape = RoundedCornerShape(10.dp),
                  border = BorderStroke(1.dp, ObsidianBorder),
                ) {
                  Text(
                    text = "Play Next",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = AccentCyan,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                  )
                }
                Surface(
                  onClick = { onPlayLast(ep) },
                  color = ObsidianBg,
                  shape = RoundedCornerShape(10.dp),
                  border = BorderStroke(1.dp, ObsidianBorder),
                ) {
                  Text(
                    text = "Play Last",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = TextSecondary,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                  )
                }
                Surface(
                  onClick = { onOpenShowNotes(ep) },
                  color = ObsidianBg,
                  shape = RoundedCornerShape(10.dp),
                  border = BorderStroke(1.dp, ObsidianBorder),
                ) {
                  Text(
                    text = "Show Notes",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = TextPrimary,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                  )
                }
              }
            }
          }
        }
      }
    }
  }
}

@Composable
private fun SettingsTabContent(
  state: DepthcastsUiState,
  onToggleHandsFreeInvoker: (Boolean) -> Unit,
  onTogglePixelBudsTrigger: (Boolean) -> Unit,
  onToggleAutoSpeak: () -> Unit,
  onSignOutClick: () -> Unit,
  modifier: Modifier = Modifier,
) {
  LazyColumn(
    modifier = modifier.fillMaxWidth().padding(horizontal = 16.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp),
    contentPadding = PaddingValues(vertical = 10.dp),
  ) {
    item {
      Text(
        text = "Settings",
        fontSize = 18.sp,
        fontWeight = FontWeight.Bold,
        color = TextPrimary,
      )
    }

    // Hands-Free Keyword Invoker Setting (OFF by default)
    item {
      Surface(
        color = ObsidianSurface,
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(
          1.dp,
          if (state.handsFreeInvokerEnabled) AccentCyan.copy(alpha = 0.5f) else ObsidianBorder,
        ),
        modifier = Modifier.fillMaxWidth(),
      ) {
        Column(modifier = Modifier.padding(16.dp)) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
          ) {
            Row(
              verticalAlignment = Alignment.CenterVertically,
              modifier = Modifier.weight(1f).padding(end = 12.dp),
            ) {
              Box(
                modifier = Modifier
                  .size(38.dp)
                  .clip(RoundedCornerShape(12.dp))
                  .background(AccentIndigo.copy(alpha = 0.2f)),
                contentAlignment = Alignment.Center,
              ) {
                Icon(
                  imageVector = Icons.Rounded.Mic,
                  contentDescription = null,
                  tint = AccentCyan,
                  modifier = Modifier.size(20.dp),
                )
              }
              Spacer(Modifier.width(12.dp))
              Column {
                Text(
                  text = "Hands-Free Voice Invoker",
                  fontSize = 14.sp,
                  fontWeight = FontWeight.SemiBold,
                  color = TextPrimary,
                )
                Text(
                  text = "Say \"Depthcast unpack\" while listening to pause and talk without tapping.",
                  fontSize = 11.sp,
                  lineHeight = 15.sp,
                  color = TextSecondary,
                )
              }
            }

            Switch(
              checked = state.handsFreeInvokerEnabled,
              onCheckedChange = onToggleHandsFreeInvoker,
              colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = AccentIndigo,
                uncheckedThumbColor = TextSecondary,
                uncheckedTrackColor = ObsidianCard,
              ),
            )
          }

          Spacer(Modifier.height(10.dp))
          Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Surface(
              color = ObsidianCard,
              shape = RoundedCornerShape(10.dp),
              border = BorderStroke(1.dp, ObsidianBorder),
            ) {
              Text(
                text = "Wake phrases: \"Depthcast unpack\" or \"Hey Depthcast\"",
                fontSize = 11.sp,
                color = AccentCyan,
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
              )
            }
            Text(
              text = state.handsFreeStatus,
              fontSize = 11.sp,
              fontWeight = FontWeight.Medium,
              color = if (state.handsFreeInvokerEnabled) AccentCyan else TextMuted,
            )
          }
          Spacer(Modifier.height(6.dp))
          Text(
            text = "Listens while enabled (pauses automatically during Unpack & voice replies; off by default).",
            fontSize = 10.sp,
            color = TextMuted,
          )
        }
      }
    }

    // Pixel Buds / Bluetooth Media Button Backup Trigger
    item {
      Surface(
        color = ObsidianSurface,
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(
          1.dp,
          if (state.pixelBudsTriggerEnabled) AccentIndigo.copy(alpha = 0.5f) else ObsidianBorder,
        ),
        modifier = Modifier.fillMaxWidth(),
      ) {
        Row(
          modifier = Modifier.padding(16.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.SpaceBetween,
        ) {
          Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.weight(1f).padding(end = 12.dp),
          ) {
            Box(
              modifier = Modifier
                .size(38.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(AccentIndigo.copy(alpha = 0.2f)),
              contentAlignment = Alignment.Center,
            ) {
              Icon(
                imageVector = Icons.Rounded.Headphones,
                contentDescription = null,
                tint = AccentCyan,
                modifier = Modifier.size(20.dp),
              )
            }
            Spacer(Modifier.width(12.dp))
            Column {
              Text(
                text = "Pixel Buds Button Trigger",
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = TextPrimary,
              )
              Text(
                text = "Double-tap Pixel Buds (Next Track) or double-press Bluetooth Play/Pause to pause and open voice Unpack.",
                fontSize = 11.sp,
                lineHeight = 15.sp,
                color = TextSecondary,
              )
            }
          }
          Switch(
            checked = state.pixelBudsTriggerEnabled,
            onCheckedChange = onTogglePixelBudsTrigger,
            colors = SwitchDefaults.colors(
              checkedThumbColor = Color.White,
              checkedTrackColor = AccentIndigo,
              uncheckedThumbColor = TextSecondary,
              uncheckedTrackColor = ObsidianCard,
            ),
          )
        }
      }
    }

    // Spoken Chirp 3: HD Responses
    item {
      Surface(
        color = ObsidianSurface,
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, ObsidianBorder),
        modifier = Modifier.fillMaxWidth(),
      ) {
        Row(
          modifier = Modifier.padding(16.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.SpaceBetween,
        ) {
          Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
            Text(
              text = "Speak Unpack Responses",
              fontSize = 14.sp,
              fontWeight = FontWeight.SemiBold,
              color = TextPrimary,
            )
            Text(
              text = "Read AI responses aloud using Google Cloud Chirp 3: HD voices.",
              fontSize = 11.sp,
              color = TextSecondary,
            )
          }
          Switch(
            checked = state.autoSpeakTts,
            onCheckedChange = { onToggleAutoSpeak() },
            colors = SwitchDefaults.colors(
              checkedThumbColor = Color.White,
              checkedTrackColor = AccentIndigo,
              uncheckedThumbColor = TextSecondary,
              uncheckedTrackColor = ObsidianCard,
            ),
          )
        }
      }
    }

    // Account Card
    item {
      Surface(
        color = ObsidianSurface,
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, ObsidianBorder),
        modifier = Modifier.fillMaxWidth(),
      ) {
        Column(modifier = Modifier.padding(16.dp)) {
          Text(
            text = "Signed In Account",
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = TextSecondary,
          )
          Spacer(Modifier.height(4.dp))
          Text(
            text = state.currentUser?.email ?: "",
            fontSize = 14.sp,
            fontWeight = FontWeight.Medium,
            color = TextPrimary,
          )
          Text(
            text = "Role: ${state.currentUser?.level ?: "user"}",
            fontSize = 11.sp,
            color = TextMuted,
          )
          Spacer(Modifier.height(12.dp))
          OutlinedButton(
            onClick = onSignOutClick,
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, AccentRose.copy(alpha = 0.5f)),
            modifier = Modifier.fillMaxWidth(),
          ) {
            Text("Sign Out", color = AccentRose, fontSize = 13.sp)
          }
        }
      }
    }
  }
}

private fun parseShowNotesTimestampMs(token: String): Long? {
  val parts = token.split(":").mapNotNull { it.toLongOrNull() }
  return when (parts.size) {
    2 -> {
      val (mins, secs) = parts
      if (secs >= 60L) null else (mins * 60L + secs) * 1000L
    }
    3 -> {
      val (hours, mins, secs) = parts
      if (mins >= 60L || secs >= 60L) null else (hours * 3600L + mins * 60L + secs) * 1000L
    }
    else -> null
  }
}

@Composable
private fun CompleteShowNotesDialog(
  episode: EpisodeRecord,
  isLoading: Boolean,
  error: String?,
  canSeek: Boolean,
  onRefreshFromRss: () -> Unit,
  onSeekToMs: (Long) -> Unit,
  onDismiss: () -> Unit,
) {
  val context = LocalContext.current
  val rawNotes = episode.description?.trim().orEmpty()
  val urlRegex = remember { Regex("""https?://[^\s<>()]+""") }
  val timestampRegex = remember { Regex("""\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b""") }

  val annotatedNotes = remember(rawNotes, canSeek) {
    buildAnnotatedString {
      var cursor = 0
      val urlMatches = urlRegex.findAll(rawNotes).toList()

      fun appendSegmentWithTimestamps(segment: String) {
        if (!canSeek) {
          append(segment)
          return
        }
        var tsCursor = 0
        for (tsMatch in timestampRegex.findAll(segment)) {
          if (tsMatch.range.first > tsCursor) {
            append(segment.substring(tsCursor, tsMatch.range.first))
          }
          val token = tsMatch.value
          val seekMs = parseShowNotesTimestampMs(token)
          if (seekMs != null) {
            val start = length
            append(token)
            val end = length
            addLink(
              clickable = LinkAnnotation.Clickable(
                tag = "ts_$seekMs",
                styles = TextLinkStyles(
                  style = SpanStyle(
                    color = AccentCyan,
                    fontWeight = FontWeight.Bold,
                  ),
                ),
                linkInteractionListener = { onSeekToMs(seekMs) },
              ),
              start = start,
              end = end,
            )
          } else {
            append(token)
          }
          tsCursor = tsMatch.range.last + 1
        }
        if (tsCursor < segment.length) {
          append(segment.substring(tsCursor))
        }
      }

      for (match in urlMatches) {
        if (match.range.first > cursor) {
          appendSegmentWithTimestamps(rawNotes.substring(cursor, match.range.first))
        }
        val rawUrl = match.value
        val trimmedUrl = rawUrl.trimEnd('.', ',', ';', ':', '!', '?', ')', ']')
        val trailing = rawUrl.removePrefix(trimmedUrl)
        val start = length
        append(trimmedUrl)
        val end = length
        addLink(
          url = LinkAnnotation.Url(
            url = trimmedUrl,
            styles = TextLinkStyles(
              style = SpanStyle(
                color = AccentCyan,
                textDecoration = TextDecoration.Underline,
              ),
            ),
          ),
          start = start,
          end = end,
        )
        if (trailing.isNotEmpty()) append(trailing)
        cursor = match.range.last + 1
      }
      if (cursor < rawNotes.length) {
        appendSegmentWithTimestamps(rawNotes.substring(cursor))
      }
    }
  }

  Dialog(
    onDismissRequest = onDismiss,
    properties = DialogProperties(usePlatformDefaultWidth = false),
  ) {
    Surface(
      color = ObsidianSurface,
      shape = RoundedCornerShape(24.dp),
      border = BorderStroke(1.dp, ObsidianBorder),
      modifier = Modifier
        .fillMaxSize()
        .padding(12.dp),
    ) {
      Column(modifier = Modifier.fillMaxSize()) {
        // Header with artwork, full episode title, metadata, and close button
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .background(ObsidianCard)
            .padding(horizontal = 16.dp, vertical = 14.dp),
          verticalAlignment = Alignment.Top,
        ) {
          if (!episode.artworkUrl.isNullOrBlank()) {
            AsyncImage(
              model = episode.artworkUrl,
              contentDescription = episode.podcastTitle,
              contentScale = ContentScale.Crop,
              modifier = Modifier
                .size(52.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(ObsidianBg),
            )
            Spacer(Modifier.width(12.dp))
          }
          Column(modifier = Modifier.weight(1f)) {
            Text(
              text = "COMPLETE SHOW NOTES",
              fontSize = 11.sp,
              fontWeight = FontWeight.Bold,
              color = AccentCyan,
            )
            Spacer(Modifier.height(2.dp))
            Text(
              text = episode.title,
              fontSize = 16.sp,
              fontWeight = FontWeight.Bold,
              color = TextPrimary,
            )
            Spacer(Modifier.height(2.dp))
            Text(
              text = buildString {
                append(episode.podcastTitle)
                episode.durationSec?.takeIf { it > 0 }?.let { sec ->
                  append(" · ")
                  append(formatTimeMs((sec * 1000.0).toLong()))
                }
              },
              fontSize = 12.sp,
              color = TextSecondary,
            )
          }
          IconButton(onClick = onDismiss) {
            Icon(
              imageVector = Icons.Rounded.Close,
              contentDescription = "Close show notes",
              tint = TextSecondary,
            )
          }
        }

        // Scrollable full untruncated show notes body
        Column(
          modifier = Modifier
            .weight(1f)
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 18.dp, vertical = 16.dp),
        ) {
          if (isLoading) {
            Surface(
              color = AccentIndigo.copy(alpha = 0.16f),
              shape = RoundedCornerShape(12.dp),
              border = BorderStroke(1.dp, AccentIndigo.copy(alpha = 0.4f)),
              modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 12.dp),
            ) {
              Row(
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
              ) {
                CircularProgressIndicator(
                  modifier = Modifier.size(16.dp),
                  strokeWidth = 2.dp,
                  color = AccentCyan,
                )
                Spacer(Modifier.width(10.dp))
                Text(
                  text = "Loading complete show notes from RSS feed…",
                  fontSize = 12.sp,
                  color = TextPrimary,
                )
              }
            }
          }

          if (!error.isNullOrBlank()) {
            Surface(
              color = AccentRose.copy(alpha = 0.14f),
              shape = RoundedCornerShape(12.dp),
              border = BorderStroke(1.dp, AccentRose.copy(alpha = 0.4f)),
              modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 12.dp),
            ) {
              Text(
                text = error,
                fontSize = 12.sp,
                color = AccentRose,
                modifier = Modifier.padding(12.dp),
              )
            }
          }

          if (rawNotes.isNotEmpty()) {
            SelectionContainer {
              Text(
                text = annotatedNotes,
                fontSize = 14.sp,
                lineHeight = 22.sp,
                color = TextPrimary,
              )
            }
          } else if (!isLoading) {
            Text(
              text = "No show notes were provided in this episode's RSS feed.",
              fontSize = 14.sp,
              color = TextSecondary,
            )
          }
        }

        // Bottom toolbar: Refresh full notes from RSS, Copy, Close
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .background(ObsidianCard)
            .padding(horizontal = 14.dp, vertical = 10.dp),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
              onClick = onRefreshFromRss,
              enabled = !isLoading,
              shape = RoundedCornerShape(12.dp),
              border = BorderStroke(1.dp, AccentCyan.copy(alpha = 0.45f)),
              contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
            ) {
              Icon(
                imageVector = Icons.Rounded.Refresh,
                contentDescription = null,
                tint = AccentCyan,
                modifier = Modifier.size(16.dp),
              )
              Spacer(Modifier.width(6.dp))
              Text("Full Notes", color = AccentCyan, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }

            OutlinedButton(
              onClick = {
                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                cm?.setPrimaryClip(ClipData.newPlainText("Show Notes", rawNotes))
                Toast.makeText(context, "Show notes copied", Toast.LENGTH_SHORT).show()
              },
              enabled = rawNotes.isNotEmpty(),
              shape = RoundedCornerShape(12.dp),
              border = BorderStroke(1.dp, ObsidianBorder),
              contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
            ) {
              Icon(
                imageVector = Icons.Rounded.ContentCopy,
                contentDescription = null,
                tint = TextSecondary,
                modifier = Modifier.size(15.dp),
              )
              Spacer(Modifier.width(5.dp))
              Text("Copy", color = TextPrimary, fontSize = 12.sp)
            }
          }

          Button(
            onClick = onDismiss,
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = AccentIndigo),
            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 8.dp),
          ) {
            Text("Close", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
          }
        }
      }
    }
  }
}

@Preview(showBackground = true, backgroundColor = 0xFF090B10)
@Composable
private fun DepthcastsPlayerPreview() {
  DepthcastsTheme {
    DepthcastsRootScreen(
      state = DepthcastsUiState(
        currentUser = com.depthcasts.app.model.MobileUser(email = "listener@example.com"),
        selectedEpisode = EpisodeRecord(
          id = "preview-1",
          title = "Episode 1: Designing Voice-First Podcast Apps",
          podcastTitle = "Depthcasts Studio",
          durationSec = 3600.0,
          segments = listOf(
            TranscriptSegment(0L, 12000L, "Host", "Welcome to the show. Today we explore interactive audio design."),
            TranscriptSegment(12000L, 26000L, "Guest", "When listeners can pause and unpack an idea mid-episode, retention doubles."),
          ),
        ),
        positionMs = 14000L,
        durationMs = 3600000L,
        playbackSpeed = 1.5f,
      ),
      onSignInClick = {},
      onSignOutClick = {},
      onRefreshEpisodes = {},
      onSelectEpisode = {},
      onReorderNextUp = { _, _ -> },
      onSelectTab = {},
      onSelectLayoutMode = {},
      onTogglePlayPause = {},
      onSkipSeconds = {},
      onSeekToMs = {},
      onCycleSpeed = {},
      onMarkAsPlayed = {},
      onOpenUnpack = {},
      onCloseUnpack = {},
      onToggleAutoSpeak = {},
      onToggleHandsFreeInvoker = {},
      onTogglePixelBudsTrigger = {},
      onSendUnpackPrompt = {},
      onStartVoiceInput = {},
    )
  }
}
