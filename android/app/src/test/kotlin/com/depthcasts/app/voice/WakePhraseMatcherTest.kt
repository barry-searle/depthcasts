package com.depthcasts.app.voice

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class WakePhraseMatcherTest {

  @Test
  fun matchesExactWakePhrasesAndExtractsTrailingQuestion() {
    val m1 = WakePhraseMatcher.match(listOf("Depthcast unpack why did they say that"))
    assertNotNull(m1)
    assertEquals("why did they say that", m1!!.trailingQuestion)

    val m2 = WakePhraseMatcher.match(listOf("Hey Depthcast, summarize the last minute"))
    assertNotNull(m2)
    assertEquals("summarize the last minute", m2!!.trailingQuestion)

    val m3 = WakePhraseMatcher.match(listOf("Depthcast unpack"))
    assertNotNull(m3)
    assertNull(m3!!.trailingQuestion)
  }

  @Test
  fun matchesCommonAndroidSttPhoneticMisspellings() {
    assertNotNull(WakePhraseMatcher.match(listOf("death cast unpack")))
    assertNotNull(WakePhraseMatcher.match(listOf("def cast unpack what is his evidence")))
    assertNotNull(WakePhraseMatcher.match(listOf("deep cast on pack")))
    assertNotNull(WakePhraseMatcher.match(listOf("hey death cast")))
    assertNotNull(WakePhraseMatcher.match(listOf("okay deep cast")))
  }

  @Test
  fun ignoresUnrelatedPodcastSpeech() {
    assertNull(WakePhraseMatcher.match(listOf("we need to unpack the macroeconomic data today")))
    assertNull(WakePhraseMatcher.match(listOf("the depth of the ocean is remarkable")))
    assertNull(WakePhraseMatcher.match(emptyList()))
  }
}
