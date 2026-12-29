package com.nuvio.app.features.livetv

import androidx.compose.ui.unit.dp
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class LiveTvLayoutTest {
    @Test
    fun handsetViewportUsesCompactGutters() {
        assertEquals(16.dp, liveTvHorizontalPadding(390.dp))
    }

    @Test
    fun tabletViewportScalesGuttersWithoutStretchingContent() {
        assertEquals(16.dp, liveTvHorizontalPadding(700.dp))
        assertEquals(28.dp, liveTvHorizontalPadding(1024.dp))
    }

    @Test
    fun largeDisplayViewportUsesWiderGuttersAndFixedContentMaximum() {
        assertEquals(28.dp, liveTvHorizontalPadding(1366.dp))
        assertEquals(32.dp, liveTvHorizontalPadding(1920.dp))
        assertEquals(1440.dp, LiveTvMaxContentWidth)
    }

    @Test
    fun televisionAndWideScreenViewportsUseTheGridLayout() {
        assertFalse(liveTvUsesWideLayout(799.dp))
        assertTrue(liveTvUsesWideLayout(800.dp))
        assertTrue(liveTvUsesWideLayout(1280.dp))
    }
}