package com.nuvio.app.core.ui

import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class TypeScaleTest {
    private val scale = nuvioTypeScaleFor(FontFamily.Default)

    @Test
    fun `every role uses the token size and line height`() {
        assertEquals(NuvioTokens.Type.labelXs.value, scale.labelXs.fontSize.value)
        assertEquals(NuvioTokens.LineHeight.labelXs.value, scale.labelXs.lineHeight.value)
        assertEquals(NuvioTokens.Type.bodyMd.value, scale.bodyMd.fontSize.value)
        assertEquals(NuvioTokens.LineHeight.bodyMd.value, scale.bodyMd.lineHeight.value)
        assertEquals(NuvioTokens.Type.titleSm.value, scale.titleSm.fontSize.value)
        assertEquals(NuvioTokens.LineHeight.titleSm.value, scale.titleSm.lineHeight.value)
        assertEquals(NuvioTokens.Type.pageDisplay.value, scale.pageDisplay.fontSize.value)
        assertEquals(NuvioTokens.LineHeight.pageDisplay.value, scale.pageDisplay.lineHeight.value)
        assertEquals(NuvioTokens.Type.displayMd.value, scale.displayMd.fontSize.value)
        assertEquals(NuvioTokens.LineHeight.displayMd.value, scale.displayMd.lineHeight.value)
    }

    @Test
    fun `weights and letter spacing follow the specification`() {
        assertEquals(FontWeight.Medium, scale.labelXs.fontWeight)
        assertEquals(FontWeight.Normal, scale.bodyMd.fontWeight)
        assertEquals(FontWeight.Bold, scale.titleSm.fontWeight)
        assertEquals(FontWeight.ExtraBold, scale.pageDisplay.fontWeight)
        assertEquals(NuvioTokens.LetterSpacing.pageDisplay.value, scale.pageDisplay.letterSpacing.value)
        assertEquals(NuvioTokens.LetterSpacing.headline.value, scale.headline.letterSpacing.value)
        assertEquals(NuvioTokens.LetterSpacing.none.value, scale.bodyMd.letterSpacing.value)
    }

    @Test
    fun `line height is never smaller than the font size`() {
        val roles = listOf(
            scale.labelXs, scale.labelSm, scale.bodySm, scale.bodyMd, scale.bodyApp,
            scale.bodyLg, scale.titleSm, scale.titleMd, scale.titleLg, scale.headline,
            scale.displaySm, scale.pageDisplay, scale.displayMd,
        )
        roles.forEach { style ->
            assertTrue(
                style.lineHeight.value >= style.fontSize.value,
                "lineHeight ${style.lineHeight} < fontSize ${style.fontSize}",
            )
        }
    }

    @Test
    fun `truncation rules use ellipsis and single-line titles`() {
        assertEquals(1, NuvioTextRules.titleMaxLines)
        assertEquals(1, NuvioTextRules.navLabelMaxLines)
        assertTrue(NuvioTextRules.bodyMaxLines > 1)
    }
}
