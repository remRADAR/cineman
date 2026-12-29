package com.nuvio.app.features.livetv

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.nuvio.app.core.ui.desktopPageHorizontalPaddingForWidth

/** Fixed content canvas limit prevents Live TV controls from stretching on ultrawide displays. */
internal val LiveTvMaxContentWidth = 1440.dp

/**
 * Viewport gutters for Live TV. Consolidated onto the shared [desktopPageHorizontalPaddingForWidth]
 * ladder (16 / 24 / 28 / 32) so Live TV aligns with every other top-level page.
 */
internal fun liveTvHorizontalPadding(maxWidth: Dp): Dp =
    desktopPageHorizontalPaddingForWidth(maxWidth.value)

/** Switch to a spacious card grid on television and wide-screen viewports. */
internal fun liveTvUsesWideLayout(maxWidth: Dp): Boolean = maxWidth >= 800.dp
