package com.nuvio.app.features.settings

import com.nuvio.app.core.ui.AppTheme
import nuvio.composeapp.generated.resources.*
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

internal val AppIconOption.labelResource: StringResource
    get() = when (this) {
        AppIconOption.ORIGINAL -> Res.string.settings_appearance_app_icon_original
        AppIconOption.GOLD -> Res.string.settings_appearance_app_icon_gold
        AppIconOption.ARCTIC_BLUE -> Res.string.settings_appearance_app_icon_arctic_blue
        AppIconOption.EMERALD -> Res.string.settings_appearance_app_icon_emerald
        AppIconOption.ROSE_GOLD -> Res.string.settings_appearance_app_icon_rose_gold
        AppIconOption.COPPER -> Res.string.settings_appearance_app_icon_copper
        AppIconOption.GRAPHITE -> Res.string.settings_appearance_app_icon_graphite
    }

internal val AppIconOption.previewResource: DrawableResource
    get() = when (this) {
        AppIconOption.ORIGINAL -> Res.drawable.ipman_icon
        AppIconOption.GOLD -> Res.drawable.ipman_icon
        AppIconOption.ARCTIC_BLUE -> Res.drawable.ipman_icon
        AppIconOption.EMERALD -> Res.drawable.ipman_icon
        AppIconOption.ROSE_GOLD -> Res.drawable.ipman_icon
        AppIconOption.COPPER -> Res.drawable.ipman_icon
        AppIconOption.GRAPHITE -> Res.drawable.ipman_icon
    }

internal val AppIconOption.wordmarkResource: DrawableResource
    get() = when (this) {
        AppIconOption.ORIGINAL -> Res.drawable.ipman_wordmark
        AppIconOption.GOLD -> Res.drawable.ipman_wordmark
        AppIconOption.ARCTIC_BLUE -> Res.drawable.ipman_wordmark
        AppIconOption.EMERALD -> Res.drawable.ipman_wordmark
        AppIconOption.ROSE_GOLD -> Res.drawable.ipman_wordmark
        AppIconOption.COPPER -> Res.drawable.ipman_wordmark
        AppIconOption.GRAPHITE -> Res.drawable.ipman_wordmark
    }


internal val AppIconOption.transparentPreviewResource: DrawableResource
    get() = when (this) {
        AppIconOption.ORIGINAL -> Res.drawable.ipman_icon
        AppIconOption.GOLD -> Res.drawable.ipman_icon
        AppIconOption.ARCTIC_BLUE -> Res.drawable.ipman_icon
        AppIconOption.EMERALD -> Res.drawable.ipman_icon
        AppIconOption.ROSE_GOLD -> Res.drawable.ipman_icon
        AppIconOption.COPPER -> Res.drawable.ipman_icon
        AppIconOption.GRAPHITE -> Res.drawable.ipman_icon
    }

internal fun AppTheme.wordmarkResource(fallback: AppIconOption): DrawableResource =
    when (this) {
        AppTheme.GOLD -> AppIconOption.GOLD.wordmarkResource
        AppTheme.JADE -> AppIconOption.EMERALD.wordmarkResource
        AppTheme.ROSE_GOLD -> AppIconOption.ROSE_GOLD.wordmarkResource
        AppTheme.ARCTIC_BLUE -> AppIconOption.ARCTIC_BLUE.wordmarkResource
        AppTheme.GRAPHITE -> AppIconOption.GRAPHITE.wordmarkResource
        else -> fallback.wordmarkResource
    }
