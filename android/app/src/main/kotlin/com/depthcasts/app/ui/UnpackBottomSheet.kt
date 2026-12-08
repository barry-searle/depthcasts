package com.depthcasts.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Replay5
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.depthcasts.app.model.TranscriptSegment
import com.depthcasts.app.model.UnpackMessage
import com.depthcasts.app.model.formatTimeMs
import com.depthcasts.app.ui.theme.AccentAmber
import com.depthcasts.app.ui.theme.AccentCyan
import com.depthcasts.app.ui.theme.AccentIndigo
import com.depthcasts.app.ui.theme.ObsidianBg
import com.depthcasts.app.ui.theme.ObsidianBorder
import com.depthcasts.app.ui.theme.ObsidianCard
import com.depthcasts.app.ui.theme.ObsidianSurface
import com.depthcasts.app.ui.theme.TextPrimary
import com.depthcasts.app.ui.theme.TextSecondary

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun UnpackBottomSheet(
  timestampMs: Long,
  activeSegment: TranscriptSegment?,
  messages: List<UnpackMessage>,
  isStreaming: Boolean,
  isSpeakingTts: Boolean,
  autoSpeakTts: Boolean,
  onToggleAutoSpeak: () -> Unit,
  onSendPrompt: (String) -> Unit,
  onStartVoiceInput: () -> Unit,
  onResumeWithRewind: () -> Unit,
  onDismiss: () -> Unit,
) {
  val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
  var draft by remember { mutableStateOf("") }

  ModalBottomSheet(
    onDismissRequest = onDismiss,
    sheetState = sheetState,
    containerColor = ObsidianSurface,
    contentColor = TextPrimary,
    shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
  ) {
    Column(
      modifier = Modifier
        .fillMaxWidth()
        .imePadding()
        .navigationBarsPadding()
        .padding(horizontal = 20.dp)
        .padding(bottom = 16.dp),
    ) {
      // Header
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Box(
            modifier = Modifier
              .size(36.dp)
              .clip(RoundedCornerShape(12.dp))
              .background(AccentAmber.copy(alpha = 0.16f)),
            contentAlignment = Alignment.Center,
          ) {
            Icon(
              imageVector = Icons.Rounded.AutoAwesome,
              contentDescription = null,
              tint = AccentAmber,
              modifier = Modifier.size(20.dp),
            )
          }
          Spacer(Modifier.width(10.dp))
          Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
              Text(
                text = "Unpack",
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp,
                color = TextPrimary,
              )
              Spacer(Modifier.width(8.dp))
              Surface(
                color = AccentIndigo.copy(alpha = 0.22f),
                shape = RoundedCornerShape(8.dp),
              ) {
                Text(
                  text = "@${formatTimeMs(timestampMs)}",
                  color = AccentCyan,
                  fontSize = 11.sp,
                  fontWeight = FontWeight.SemiBold,
                  modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                )
              }
            }
            Text(
              text = "90s context window · Full transcript loaded lazily",
              fontSize = 11.sp,
              color = TextSecondary,
            )
          }
        }

        Row(verticalAlignment = Alignment.CenterVertically) {
          IconButton(onClick = onToggleAutoSpeak) {
            Icon(
              imageVector = if (autoSpeakTts) Icons.AutoMirrored.Rounded.VolumeUp else Icons.AutoMirrored.Rounded.VolumeOff,
              contentDescription = "Toggle voice playback",
              tint = if (isSpeakingTts) AccentCyan else if (autoSpeakTts) TextPrimary else TextSecondary,
            )
          }
          IconButton(onClick = onDismiss) {
            Icon(
              imageVector = Icons.Rounded.Close,
              contentDescription = "Close Unpack",
              tint = TextSecondary,
            )
          }
        }
      }

      // Anchored context quote
      if (activeSegment != null && activeSegment.text.isNotBlank()) {
        Spacer(Modifier.height(12.dp))
        Surface(
          color = ObsidianCard,
          shape = RoundedCornerShape(16.dp),
          border = BorderStroke(1.dp, ObsidianBorder),
          modifier = Modifier.fillMaxWidth(),
        ) {
          Text(
            text = "“${activeSegment.text.trim()}”",
            color = TextSecondary,
            fontSize = 13.sp,
            lineHeight = 18.sp,
            modifier = Modifier.padding(12.dp),
          )
        }
      }

      Spacer(Modifier.height(12.dp))

      // Messages list
      LazyColumn(
        modifier = Modifier
          .fillMaxWidth()
          .heightIn(min = 140.dp, max = 320.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = PaddingValues(vertical = 4.dp),
      ) {
        if (messages.isEmpty()) {
          item {
            Text(
              text = "Tap the mic or type a question to unpack, fact-check, or explore what was just said.",
              color = TextSecondary,
              fontSize = 13.sp,
              modifier = Modifier.padding(vertical = 12.dp),
            )
          }
        } else {
          items(messages) { msg ->
            val isUser = msg.role == "user"
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start,
            ) {
              Surface(
                color = if (isUser) AccentIndigo else ObsidianCard,
                shape = RoundedCornerShape(18.dp),
                border = if (isUser) null else BorderStroke(1.dp, AccentCyan.copy(alpha = 0.35f)),
                modifier = Modifier.fillMaxWidth(0.88f),
              ) {
                Column(modifier = Modifier.padding(12.dp)) {
                  if (!isUser) {
                    Text(
                      text = if (isSpeakingTts) "Depthcasts · Chirp 3: HD Speaking" else "Depthcasts",
                      fontSize = 11.sp,
                      fontWeight = FontWeight.SemiBold,
                      color = AccentCyan,
                    )
                    Spacer(Modifier.height(4.dp))
                  }
                  Text(
                    text = msg.content.ifBlank { if (isStreaming) "Thinking…" else "" },
                    color = TextPrimary,
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                  )
                }
              }
            }
          }
        }
      }

      Spacer(Modifier.height(12.dp))

      // Input row
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        OutlinedTextField(
          value = draft,
          onValueChange = { draft = it },
          placeholder = { Text("Ask or unpack this moment…", color = TextSecondary, fontSize = 13.sp) },
          singleLine = true,
          shape = RoundedCornerShape(20.dp),
          colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = AccentIndigo,
            unfocusedBorderColor = ObsidianBorder,
            focusedContainerColor = ObsidianBg,
            unfocusedContainerColor = ObsidianBg,
            focusedTextColor = TextPrimary,
            unfocusedTextColor = TextPrimary,
          ),
          modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(8.dp))
        IconButton(
          onClick = {
            if (draft.isNotBlank() && !isStreaming) {
              onSendPrompt(draft)
              draft = ""
            }
          },
          modifier = Modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(AccentIndigo),
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Rounded.Send,
            contentDescription = "Send",
            tint = Color.White,
            modifier = Modifier.size(20.dp),
          )
        }
      }

      Spacer(Modifier.height(12.dp))

      // Voice capture + Resume (-5s) row
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Surface(
          onClick = onStartVoiceInput,
          shape = RoundedCornerShape(24.dp),
          color = Color.Transparent,
        ) {
          Row(
            modifier = Modifier
              .background(
                Brush.horizontalGradient(listOf(AccentIndigo, AccentCyan)),
                shape = RoundedCornerShape(24.dp),
              )
              .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Icon(
              imageVector = Icons.Rounded.Mic,
              contentDescription = "Speak",
              tint = Color.White,
              modifier = Modifier.size(18.dp),
            )
            Spacer(Modifier.width(8.dp))
            Text(
              text = "Speak to Unpack",
              color = Color.White,
              fontWeight = FontWeight.SemiBold,
              fontSize = 13.sp,
            )
          }
        }

        FilledTonalButton(
          onClick = onResumeWithRewind,
          shape = RoundedCornerShape(24.dp),
          colors = ButtonDefaults.filledTonalButtonColors(
            containerColor = ObsidianCard,
            contentColor = TextPrimary,
          ),
        ) {
          Icon(
            imageVector = Icons.Rounded.Replay5,
            contentDescription = null,
            modifier = Modifier.size(18.dp),
          )
          Spacer(Modifier.width(6.dp))
          Text("Resume (−5s)", fontSize = 13.sp)
        }
      }
    }
  }
}
