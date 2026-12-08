package com.depthcasts.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.speech.RecognizerIntent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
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

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()

    setContent {
      DepthcastsTheme {
        val state by viewModel.uiState.collectAsStateWithLifecycle()
        DepthcastsRootScreen(
          state = state,
          onSignInClick = { launchGoogleSignIn() },
          onRefreshEpisodes = { viewModel.refreshEpisodes() },
          onSelectEpisode = { viewModel.selectEpisode(it) },
          onReorderNextUp = { from, to -> viewModel.reorderNextUp(from, to) },
          onSelectTab = { viewModel.setTab(it) },
          onSelectLayoutMode = { viewModel.setLayoutMode(it) },
          onTogglePlayPause = { viewModel.togglePlayPause() },
          onSkipSeconds = { viewModel.skipSeconds(it) },
          onSeekToMs = { viewModel.seekToMs(it) },
          onCycleSpeed = { viewModel.cyclePlaybackSpeed() },
          onOpenUnpack = { viewModel.openUnpack(it) },
          onCloseUnpack = { resume -> viewModel.closeUnpack(resume) },
          onToggleAutoSpeak = { viewModel.toggleAutoSpeak() },
          onSendUnpackPrompt = { viewModel.sendUnpackPrompt(it) },
          onStartVoiceInput = { launchVoiceRecognition() },
        )
      }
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
}
