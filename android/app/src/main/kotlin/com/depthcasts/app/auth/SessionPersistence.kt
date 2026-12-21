package com.depthcasts.app.auth

import android.content.SharedPreferences
import com.depthcasts.app.model.MobileUser
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.util.Base64

data class PersistedSession(
  val token: String,
  val user: MobileUser,
)

/**
 * Persists the signed Depthcasts Bearer session token and user profile in SharedPreferences
 * so users stay logged in across app restarts until the token expires or they explicitly sign out.
 */
object SessionPersistence {
  private const val KEY_TOKEN = "auth_session_token"
  private const val KEY_EMAIL = "auth_user_email"
  private const val KEY_NAME = "auth_user_name"
  private const val KEY_LEVEL = "auth_user_level"

  private val json = Json {
    ignoreUnknownKeys = true
    isLenient = true
  }

  fun save(prefs: SharedPreferences, token: String, user: MobileUser) {
    prefs.edit()
      .putString(KEY_TOKEN, token)
      .putString(KEY_EMAIL, user.email)
      .putString(KEY_NAME, user.name)
      .putString(KEY_LEVEL, user.level)
      .apply()
  }

  fun load(
    prefs: SharedPreferences,
    nowEpochSec: Long = System.currentTimeMillis() / 1000L,
  ): PersistedSession? {
    val token = prefs.getString(KEY_TOKEN, null)?.trim().orEmpty()
    val email = prefs.getString(KEY_EMAIL, null)?.trim().orEmpty()
    if (token.isEmpty() || email.isEmpty()) return null
    if (!isTokenUnexpired(token, nowEpochSec)) {
      clear(prefs)
      return null
    }
    val name = prefs.getString(KEY_NAME, null)?.takeIf { it.isNotBlank() }
    val level = prefs.getString(KEY_LEVEL, null)?.takeIf { it.isNotBlank() } ?: "user"
    return PersistedSession(
      token = token,
      user = MobileUser(email = email, name = name, level = level),
    )
  }

  fun clear(prefs: SharedPreferences) {
    prefs.edit()
      .remove(KEY_TOKEN)
      .remove(KEY_EMAIL)
      .remove(KEY_NAME)
      .remove(KEY_LEVEL)
      .apply()
  }

  /**
   * Decodes the unsigned base64url JSON payload of `<payload>.<hmacSig>` and verifies `exp`
   * is still in the future (with a 30-second safety margin).
   */
  fun isTokenUnexpired(
    token: String,
    nowEpochSec: Long = System.currentTimeMillis() / 1000L,
  ): Boolean {
    val parts = token.split(".")
    if (parts.size != 2 || parts[0].isBlank() || parts[1].isBlank()) return false
    return runCatching {
      val decoded = Base64.getUrlDecoder().decode(parts[0]).toString(Charsets.UTF_8)
      val payload = json.parseToJsonElement(decoded).jsonObject
      val exp = payload["exp"]?.jsonPrimitive?.longOrNull ?: return false
      exp > nowEpochSec + 30L
    }.getOrDefault(false)
  }
}
