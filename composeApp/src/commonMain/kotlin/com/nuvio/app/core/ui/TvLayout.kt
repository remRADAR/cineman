package com.nuvio.app.core.ui

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Shell layout class for the Compose application shell.
 *
 * Width alone cannot describe a television: a 1080p TV is 960dp wide and a 4K TV is 1920dp wide,
 * both of which would otherwise be treated as a desktop window. TV is therefore a separate class
 * driven by platform detection ([isTelevision]) rather than by width.
 */
internal enum class ShellLayoutClass {
    Phone,
    Tablet,
    Desktop,
    Tv,
}

/** TV shell geometry. Focus-driven: no hover, no pointer-sized targets. */
internal object TvShell {
    /** Left rail width on TV. Wider than the 68dp desktop rail to fit a 48dp focus ring. */
    val railWidth: Dp = 96.dp

    /** Navigation item height on TV; meets the 48dp focus target with room for the focus ring. */
    val navItemHeight: Dp = 64.dp

    /** Icon size inside a TV navigation item. */
    val navIconSize: Dp = 32.dp

    /** Horizontal page gutter on TV (10-foot UI). */
    val pageGutter: Dp = 48.dp

    /** Top chrome inset on TV; televisions have no status bar. */
    val topChromePadding: Dp = 24.dp

    /** Maximum content width on TV so controls do not stretch across a 4K panel. */
    val maxContentWidth: Dp = 1600.dp
}

/**
 * Resolves the shell layout class from the viewport width and platform detection.
 *
 * TV wins over width: a television is always [ShellLayoutClass.Tv] regardless of its dp width.
 * Desktop keeps its existing width-based behaviour (tablet at >= 768dp, desktop otherwise).
 */
internal fun shellLayoutClassFor(
    widthDp: Float,
    isTelevision: Boolean,
    isDesktop: Boolean,
): ShellLayoutClass = when {
    isTelevision -> ShellLayoutClass.Tv
    isDesktop -> if (widthDp >= 768f) ShellLayoutClass.Desktop else ShellLayoutClass.Tablet
    widthDp >= 768f -> ShellLayoutClass.Tablet
    else -> ShellLayoutClass.Phone
}

/** Horizontal page gutter for the shell layout class. TV uses the 10-foot gutter. */
internal fun shellPageGutterFor(layoutClass: ShellLayoutClass, widthDp: Float): Dp = when (layoutClass) {
    ShellLayoutClass.Tv -> TvShell.pageGutter
    else -> desktopPageHorizontalPaddingForWidth(widthDp)
}
