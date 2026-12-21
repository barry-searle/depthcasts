package com.depthcasts.app.auth

import android.content.SharedPreferences
import com.depthcasts.app.model.MobileUser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Base64

class SessionPersistenceTest {

  private fun makeToken(expEpochSec: Long): String {
    val payload = """{"email":"barry@example.com","name":"Barry","level":"admin","exp":$expEpochSec}"""
    val encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(payload.toByteArray(Charsets.UTF_8))
    return "$encoded.fakesig"
  }

  @Test
  fun validFutureTokenPassesExpirationCheck() {
    val now = 1_800_000_000L
    val token = makeToken(now + 3600L)
    assertTrue(SessionPersistence.isTokenUnexpired(token, nowEpochSec = now))
  }

  @Test
  fun expiredOrMalformedTokenFailsExpirationCheck() {
    val now = 1_800_000_000L
    assertFalse(SessionPersistence.isTokenUnexpired(makeToken(now - 10L), nowEpochSec = now))
    assertFalse(SessionPersistence.isTokenUnexpired(makeToken(now + 10L), nowEpochSec = now))
    assertFalse(SessionPersistence.isTokenUnexpired("not-a-valid-token", nowEpochSec = now))
  }

  @Test
  fun saveLoadAndClearRoundTripPersistsLoginAcrossRestarts() {
    val prefs = InMemorySharedPreferences()
    val now = 1_800_000_000L
    val token = makeToken(now + 86_400L * 30)
    val user = MobileUser(email = "barry@example.com", name = "Barry", level = "admin")

    SessionPersistence.save(prefs, token, user)
    val restored = SessionPersistence.load(prefs, nowEpochSec = now)
    assertNotNull(restored)
    assertEquals(token, restored!!.token)
    assertEquals(user, restored.user)

    // Expired session clears stored credentials automatically
    val expired = SessionPersistence.load(prefs, nowEpochSec = now + 86_400L * 31)
    assertNull(expired)
    assertNull(prefs.getString("auth_session_token", null))

    // Explicit clear removes auth keys without wiping other preferences
    prefs.edit().putBoolean("transcript_auto_scroll", true).apply()
    SessionPersistence.save(prefs, token, user)
    SessionPersistence.clear(prefs)
    assertNull(SessionPersistence.load(prefs, nowEpochSec = now))
    assertTrue(prefs.getBoolean("transcript_auto_scroll", false))
  }

  private class InMemorySharedPreferences : SharedPreferences {
    private val map = mutableMapOf<String, Any?>()

    override fun getAll(): MutableMap<String, *> = map.toMutableMap()
    override fun getString(key: String?, defValue: String?): String? =
      if (map.containsKey(key)) map[key] as? String else defValue
    override fun getStringSet(key: String?, defValues: MutableSet<String>?): MutableSet<String>? = defValues
    override fun getInt(key: String?, defValue: Int): Int = (map[key] as? Int) ?: defValue
    override fun getLong(key: String?, defValue: Long): Long = (map[key] as? Long) ?: defValue
    override fun getFloat(key: String?, defValue: Float): Float = (map[key] as? Float) ?: defValue
    override fun getBoolean(key: String?, defValue: Boolean): Boolean = (map[key] as? Boolean) ?: defValue
    override fun contains(key: String?): Boolean = map.containsKey(key)
    override fun registerOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) {}
    override fun unregisterOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) {}

    override fun edit(): SharedPreferences.Editor = object : SharedPreferences.Editor {
      private val pending = mutableMapOf<String, Any?>()
      private val removals = mutableSetOf<String>()
      private var clearAll = false

      override fun putString(key: String?, value: String?) = apply { if (key != null) pending[key] = value }
      override fun putStringSet(key: String?, values: MutableSet<String>?) = apply {}
      override fun putInt(key: String?, value: Int) = apply { if (key != null) pending[key] = value }
      override fun putLong(key: String?, value: Long) = apply { if (key != null) pending[key] = value }
      override fun putFloat(key: String?, value: Float) = apply { if (key != null) pending[key] = value }
      override fun putBoolean(key: String?, value: Boolean) = apply { if (key != null) pending[key] = value }
      override fun remove(key: String?) = apply { if (key != null) removals.add(key) }
      override fun clear() = apply { clearAll = true }
      override fun commit(): Boolean { apply(); return true }
      override fun apply() {
        if (clearAll) map.clear()
        removals.forEach { map.remove(it) }
        map.putAll(pending)
      }
    }
  }
}
