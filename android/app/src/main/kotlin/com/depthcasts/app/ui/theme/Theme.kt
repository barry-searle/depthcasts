package com.depthcasts.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val DepthcastsDarkScheme = darkColorScheme(
  primary = AccentIndigo,
  onPrimary = TextPrimary,
  secondary = AccentCyan,
  onSecondary = ObsidianBg,
  tertiary = AccentAmber,
  background = ObsidianBg,
  onBackground = TextPrimary,
  surface = ObsidianSurface,
  onSurface = TextPrimary,
  surfaceVariant = ObsidianCard,
  onSurfaceVariant = TextSecondary,
  outline = ObsidianBorder,
  error = AccentRose,
)

@Composable
fun DepthcastsTheme(
  content: @Composable () -> Unit,
) {
  MaterialTheme(
    colorScheme = DepthcastsDarkScheme,
    typography = Typography,
    content = content,
  )
}
