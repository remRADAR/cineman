package com.nuvio.app

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.Image
import androidx.compose.material3.MaterialTheme
import nuvio.composeapp.generated.resources.Res
import nuvio.composeapp.generated.resources.ipman_wordmark
import org.jetbrains.compose.resources.painterResource
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private const val IntroDurationMs = 2600f
private val introClock = Animatable(0f)

/** iPMAN TV launch presentation. The product identity is iPMAN TV across every platform. */
@Composable
internal fun rememberIntroPending(): Boolean {
    val show by com.nuvio.app.features.settings.CinemaSettingsRepository.showIntro.collectAsState()
    return show && introClock.value < IntroDurationMs
}

@Composable
internal fun CinemaOsSplash(modifier: Modifier = Modifier) {
    LaunchedEffect(Unit) {
        val remaining = IntroDurationMs - introClock.value
        if (remaining > 0f) {
            introClock.animateTo(
                IntroDurationMs,
                tween(durationMillis = remaining.toInt().coerceAtLeast(1)),
            )
        }
    }
    val colors = MaterialTheme.colorScheme
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.background),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Image(
                painter = painterResource(Res.drawable.ipman_wordmark),
                contentDescription = "iPMAN TV",
                modifier = Modifier.width(260.dp),
            )
            Spacer(Modifier.height(10.dp))
            Text(
                text = "ONE PLATFORM. TWO ENTERTAINMENT WORLDS.",
                color = colors.onBackground.copy(alpha = 0.72f),
                fontSize = 10.sp,
                fontWeight = FontWeight.Medium,
                letterSpacing = 1.4.sp,
            )
        }
    }
}
