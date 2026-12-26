package com.nuvio.app.core.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow

/**
 * The single typography scale for the application (see docs/design/DESIGN_SYSTEM.md §2).
 *
 * Every role maps to one [NuvioTokens.Type] size, one [NuvioTokens.LineHeight] and one weight.
 * [nuvioTypeScaleFor] is the only place the roles are assembled; [Theme.kt] passes the JetBrains
 * Sans family and the default local uses the platform family, so the two can never drift apart.
 */
data class NuvioTypeScale(
    val labelXs: TextStyle,
    val labelSm: TextStyle,
    val bodySm: TextStyle,
    val bodyMd: TextStyle,
    val bodyApp: TextStyle,
    val bodyLg: TextStyle,
    val titleSm: TextStyle,
    val titleMd: TextStyle,
    val titleLg: TextStyle,
    val headline: TextStyle,
    val displaySm: TextStyle,
    val pageDisplay: TextStyle,
    val displayMd: TextStyle,
)

/** Truncation and wrapping rules from the design specification. */
object NuvioTextRules {
    /** Card and list titles: one line, ellipsis. */
    const val titleMaxLines: Int = 1

    /** Descriptions and synopses: wrap, bounded so a card cannot grow without limit. */
    const val bodyMaxLines: Int = 3

    /** Navigation labels: one line, ellipsis (never clipped mid-glyph). */
    const val navLabelMaxLines: Int = 1

    val titleOverflow: TextOverflow = TextOverflow.Ellipsis
    val bodyOverflow: TextOverflow = TextOverflow.Ellipsis
    val navLabelOverflow: TextOverflow = TextOverflow.Ellipsis
}

internal fun nuvioTypeScaleFor(fontFamily: FontFamily): NuvioTypeScale = NuvioTypeScale(
    labelXs = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.labelXs,
        lineHeight = NuvioTokens.LineHeight.labelXs,
        fontWeight = FontWeight.Medium,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
    labelSm = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.labelSm,
        lineHeight = NuvioTokens.LineHeight.labelSm,
        fontWeight = FontWeight.Medium,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
    bodySm = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.bodySm,
        lineHeight = NuvioTokens.LineHeight.bodySm,
        fontWeight = FontWeight.Normal,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
    bodyMd = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.bodyMd,
        lineHeight = NuvioTokens.LineHeight.bodyMd,
        fontWeight = FontWeight.Normal,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
    bodyApp = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.bodyApp,
        lineHeight = NuvioTokens.LineHeight.bodyApp,
        fontWeight = FontWeight.Normal,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
    bodyLg = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.bodyLg,
        lineHeight = NuvioTokens.LineHeight.bodyLg,
        fontWeight = FontWeight.Medium,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
    titleSm = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.titleSm,
        lineHeight = NuvioTokens.LineHeight.titleSm,
        fontWeight = FontWeight.Bold,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
    titleMd = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.titleMd,
        lineHeight = NuvioTokens.LineHeight.titleMd,
        fontWeight = FontWeight.Bold,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
    titleLg = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.titleLg,
        lineHeight = NuvioTokens.LineHeight.titleLg,
        fontWeight = FontWeight.Bold,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
    headline = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.headline,
        lineHeight = NuvioTokens.LineHeight.headline,
        fontWeight = FontWeight.Bold,
        letterSpacing = NuvioTokens.LetterSpacing.headline,
    ),
    displaySm = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.displaySm,
        lineHeight = NuvioTokens.LineHeight.displaySm,
        fontWeight = FontWeight.ExtraBold,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
    pageDisplay = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.pageDisplay,
        lineHeight = NuvioTokens.LineHeight.pageDisplay,
        fontWeight = FontWeight.ExtraBold,
        letterSpacing = NuvioTokens.LetterSpacing.pageDisplay,
    ),
    displayMd = TextStyle(
        fontFamily = fontFamily,
        fontSize = NuvioTokens.Type.displayMd,
        lineHeight = NuvioTokens.LineHeight.displayMd,
        fontWeight = FontWeight.ExtraBold,
        letterSpacing = NuvioTokens.LetterSpacing.none,
    ),
)

internal val LocalNuvioTypeScale = staticCompositionLocalOf {
    nuvioTypeScaleFor(FontFamily.Default)
}

val MaterialTheme.nuvioTypeScale: NuvioTypeScale
    @Composable
    get() = LocalNuvioTypeScale.current
