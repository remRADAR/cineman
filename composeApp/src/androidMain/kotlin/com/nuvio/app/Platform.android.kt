package com.nuvio.app

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build

class AndroidPlatform : Platform {
    override val name: String = "Android ${Build.VERSION.SDK_INT}"
}

actual fun getPlatform(): Platform = AndroidPlatform()

internal actual val isIos: Boolean = false
internal actual val isDesktop: Boolean = false
internal actual val isWindows: Boolean = false

internal actual val isTelevision: Boolean get() = TelevisionPlatform.isTelevision

internal actual val supportsPosterNavigationMotion: Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

/**
 * Android TV detection. A device is a television when it declares the Leanback or television
 * feature, or when its UI mode is [android.content.res.Configuration.UI_MODE_TYPE_TELEVISION].
 * Initialised from the application context in MainActivity; defaults to false before that.
 */
internal object TelevisionPlatform {
    @Volatile
    var isTelevision: Boolean = false
        private set

    fun initialize(context: Context) {
        val app = context.applicationContext
        val pm = app.packageManager
        val hasTvFeature = pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK) ||
            pm.hasSystemFeature(PackageManager.FEATURE_TELEVISION)
        val uiMode = app.resources.configuration.uiMode and
            android.content.res.Configuration.UI_MODE_TYPE_MASK
        isTelevision = hasTvFeature ||
            uiMode == android.content.res.Configuration.UI_MODE_TYPE_TELEVISION
    }
}
