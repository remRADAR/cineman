package com.nuvio.app.features.livetv

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.nuvio.app.core.ui.desktopPageHorizontalPaddingForWidth

/** Fixed content canvas limit prevents Live TV controls from stretching on ultrawide displays. */
internal val LiveTvMaxContentWidth = 1440.dp

/**
 * Viewport gutters for Live TV. Reuse the shared page gutter ladder so Live TV
 * aligns with the rest of the CinemaOS surfaces across handset, tablet and desktop.
 */
internal fun liveTvHorizontalPadding(maxWidth: Dp): Dp =
    desktopPageHorizontalPaddingForWidth(maxWidth.value)
