package com.depthcasts.app

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognizerIntent
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.core.content.ContextCompat
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.depthcasts.app.playback.PlaybackService
import com.depthcasts.app.ui.DepthcastsRootScreen
import com.depthcasts.app.ui.DepthcastsViewModel
import com.depthcasts.app.ui.theme.DepthcastsTheme
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
  private val viewModel: DepthcastsViewModel by viewModels()

  private val voiceLauncher = registerForActivityResult(
    ActivityResultContracts.StartActivityForResult(),
  ) { result ->
    if (result.resultCode == Activity.RESULT_OK) {
      val spoken = result.data
        ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
        ?.firstOrNull()
        ?.trim()
      if (!spoken.isNullOrEmpty()) {
        viewModel.sendUnpackPrompt(spoken)
      }
    }
  }

  private val micPermissionLauncher = registerForActivityResult(
    ActivityResultContracts.RequestPermission(),
  ) { granted ->
    if (granted) {
      viewModel.setHandsFreeInvokerEnabled(true)
    } else {
      viewModel.setHandsFreeInvokerEnabled(false)
    }
  }

  private val notificationPermissionLauncher = registerForActivityResult(
    ActivityResultContracts.RequestPermission(),
  ) { /* Media3 playback notification works automatically once granted */ }

  override fun onStart() {
    super.onStart()
    PlaybackService.isAppInForeground.set(true)
  }

  override fun onStop() {
    PlaybackService.isAppInForeground.set(false)
    super.onStop()
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()
    requestNotificationPermissionIfNeeded()

    setContent {
      DepthcastsTheme {
        val state by viewModel.uiState.collectAsStateWithLifecycle()

        // Automatically open voice capture when triggered via "Depthcast unpack" keyword
        LaunchedEffect(state.pendingAutoVoiceCapture) {
          if (state.pendingAutoVoiceCapture) {
            viewModel.consumeAutoVoiceCapture()
            launchVoiceRecognition()
          }
        }

        DepthcastsRootScreen(
          state = state,
          onSignInClick = { launchGoogleSignIn() },
          onSignOutClick = { viewModel.signOut() },
          onRefreshEpisodes = { viewModel.refreshEpisodes() },
          onSelectEpisode = { viewModel.selectEpisode(it) },
          onReorderNextUp = { from, to -> viewModel.reorderNextUp(from, to) },
          onSortNextUpByDate = { sort -> viewModel.sortNextUpByDate(sort) },
          onPlayNext = { viewModel.playNext(it) },
          onPlayLast = { viewModel.playLast(it) },
          onRemoveFromQueue = { viewModel.removeFromQueue(it) },
          onUndoCompleted = { viewModel.undoCompleted(it) },
          onUnpackEpisode = { viewModel.openUnpackForEpisode(it) },
          onSelectSleepTimer = { mins, endOfEp -> viewModel.setSleepTimer(mins, endOfEp) },
          onSelectTab = { viewModel.setTab(it) },
          onSelectLayoutMode = { viewModel.setLayoutMode(it) },
          onToggleTranscriptAutoScroll = { viewModel.toggleTranscriptAutoScroll() },
          onTogglePlayPause = { viewModel.togglePlayPause() },
          onSkipSeconds = { viewModel.skipSeconds(it) },
          onSeekToMs = { viewModel.seekToMs(it) },
          onCycleSpeed = { viewModel.cyclePlaybackSpeed() },
          onMarkAsPlayed = { viewModel.markCurrentEpisodeAsPlayed() },
          onOpenUnpack = { viewModel.openUnpack(it) },
          onCloseUnpack = { resume -> viewModel.closeUnpack(resume) },
          onToggleAutoSpeak = { viewModel.toggleAutoSpeak() },
          onToggleHandsFreeInvoker = { enabled -> handleHandsFreeToggle(enabled) },
          onTogglePixelBudsTrigger = { enabled -> viewModel.setPixelBudsTriggerEnabled(enabled) },
          onSendUnpackPrompt = { viewModel.sendUnpackPrompt(it) },
          onStartVoiceInput = { launchVoiceRecognition() },
          onCastClick = { openCastPicker() },
          onAddBookmark = { ts, text -> viewModel.addBookmark(ts, text) },
          onOpenListeningSummary = { viewModel.openListeningSummary(it) },
          onCloseListeningSummary = { viewModel.closeListeningSummary() },
          onGenerateListeningSummary = { force -> viewModel.generateListeningSummary(force) },
          onOpenShowNotes = { viewModel.openShowNotes(it) },
          onCloseShowNotes = { viewModel.closeShowNotes() },
          onRefreshShowNotes = { viewModel.loadCompleteShowNotes(it, force = true) },
          onSetFollowingSort = { viewModel.setFollowingSort(it) },
          onToggleShowAutoDownload = { id, enabled -> viewModel.toggleShowAutoDownload(id, enabled) },
          onCheckFollowedShows = { id, queueLatest -> viewModel.checkFollowedForNewEpisodes(id, queueLatest) },
          onUnfollowShow = { viewModel.unfollowShow(it) },
          onOpenFollowedShow = { viewModel.openFollowedShow(it) },
          onCloseFollowedShow = { viewModel.closeFollowedShow() },
          onIngestFeedEpisode = { ep, title, art, mode -> viewModel.ingestFeedEpisode(ep, title, art, mode) },
        )
      }
    }
  }

  private fun requestNotificationPermissionIfNeeded() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
    val granted = ContextCompat.checkSelfPermission(
      this,
      Manifest.permission.POST_NOTIFICATIONS,
    ) == PackageManager.PERMISSION_GRANTED
    if (!granted) {
      notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
  }

  private fun handleHandsFreeToggle(enabled: Boolean) {
    if (!enabled) {
      viewModel.setHandsFreeInvokerEnabled(false)
      return
    }
    val hasMic = ContextCompat.checkSelfPermission(
      this,
      Manifest.permission.RECORD_AUDIO,
    ) == PackageManager.PERMISSION_GRANTED
    if (hasMic) {
      viewModel.setHandsFreeInvokerEnabled(true)
    } else {
      micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
    }
  }

  private fun launchGoogleSignIn() {
    val credentialManager = CredentialManager.create(this)
    val googleIdOption = GetGoogleIdOption.Builder()
      .setFilterByAuthorizedAccounts(false)
      .setServerClientId(BuildConfig.GOOGLE_WEB_CLIENT_ID)
      .build()
    val request = GetCredentialRequest.Builder()
      .addCredentialOption(googleIdOption)
      .build()

    lifecycleScope.launch {
      runCatching {
        val response = credentialManager.getCredential(
          context = this@MainActivity,
          request = request,
        )
        val googleCred = GoogleIdTokenCredential.createFrom(response.credential.data)
        viewModel.signInWithGoogleIdToken(googleCred.idToken)
      }.onFailure { err ->
        viewModel.setAuthError(err.message ?: "Google Sign-In was cancelled or unavailable.")
      }
    }
  }

  private fun launchVoiceRecognition() {
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_PROMPT, "What would you like to unpack?")
    }
    runCatching { voiceLauncher.launch(intent) }
  }

  private fun openCastPicker() {
    val castIntent = Intent(Settings.ACTION_CAST_SETTINGS)
    val launched = runCatching {
      startActivity(castIntent)
      true
    }.getOrDefault(false)
    if (!launched) {
      Toast.makeText(
        this,
        "Open Quick Settings → Cast to stream to a Cast-enabled device on your Wi-Fi.",
        Toast.LENGTH_LONG,
      ).show()
    }
  }
}
