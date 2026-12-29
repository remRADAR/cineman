package com.nuvio.android

import android.content.Context
import android.graphics.Color
import android.content.Intent
import android.content.pm.PackageManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.nuvio.app.R
import com.nuvio.app.features.streams.NativeCinemaSources
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.math.abs

/** Verifies the actual Android package exposes its iPMAN TV Leanback entry point and Cinema sources. */
@RunWith(AndroidJUnit4::class)
class AndroidTvLauncherSmokeTest {
    @Test
    fun leanbackLauncherResolvesAndStartsTheApplication() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val intent = Intent(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER)
            .setPackage(context.packageName)

        val resolved = context.packageManager.resolveActivity(intent, PackageManager.MATCH_ALL)
        assertNotNull("The iPMAN TV Leanback launcher entry point is missing.", resolved)

        val activity = InstrumentationRegistry.getInstrumentation().startActivitySync(
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        try {
            assertFalse("The iPMAN TV launcher activity immediately finished.", activity.isFinishing)
            assertEquals("iPMAN TV", context.applicationInfo.loadLabel(context.packageManager).toString())
            assertEquals(Color.BLACK, context.getColor(R.color.app_icon_background))
            val banner = context.getDrawable(R.drawable.leanback_banner)
            assertNotNull(banner)
            assertTrue("The Android TV banner must be 16:9.", abs(
                banner!!.intrinsicWidth.toFloat() / banner.intrinsicHeight - (16f / 9f),
            ) < 0.02f)
            assertNotNull(context.getDrawable(R.drawable.ipman_icon))
        } finally {
            InstrumentationRegistry.getInstrumentation().runOnMainSync { activity.finish() }
        }
    }

    @Test
    fun nativeCinemaProvidersArePackagedWithTheAndroidApplication() {
        val providers = NativeCinemaSources.providers()
        assertEquals("All 17 built-in Cinema source adapters must be registered.", 17, providers.size)
        assertTrue("Every Cinema source must have an ID and display name.", providers.all {
            it.id.isNotBlank() && it.name.isNotBlank()
        })
        assertFalse(
            "Legacy CinemaOS branding must not appear in provider labels.",
            providers.any { it.name.contains("CinemaOS", ignoreCase = true) },
        )
    }
}
