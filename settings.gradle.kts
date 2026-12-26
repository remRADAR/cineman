pluginManagement {
    repositories {
        google {
            mavenContent {
                includeGroupAndSubgroups("androidx")
                includeGroupAndSubgroups("com.android")
                includeGroupAndSubgroups("com.google")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

plugins {
    id("org.gradle.toolchains.foojay-resolver-convention") version "1.0.0"
}

rootProject.name = "Nuvio"
enableFeaturePreview("TYPESAFE_PROJECT_ACCESSORS")

dependencyResolutionManagement {
    repositories {
        google {
            mavenContent {
                includeGroupAndSubgroups("androidx")
                includeGroupAndSubgroups("com.android")
                includeGroupAndSubgroups("com.google")
            }
        }
        mavenCentral()
    }
}

val providerServiceOnly = providers.gradleProperty("ipmanProviderServiceOnly")
    .map(String::toBoolean)
    .getOrElse(false)

include(":composeApp")
include(":provider-service")

// The standalone provider API only needs the desktop JVM variant of composeApp.
// Do not configure Android application / baseline-profile projects in this build:
// androidApp eagerly resolves the Android SDK during configuration, even though
// no Android task is part of the provider-service distribution.
if (!providerServiceOnly) {
    include(":androidApp")
    include(":desktopSentry")
    include(":baselineprofile")
}

if (!System.getProperty("os.name").contains("win", ignoreCase = true)) {
    include(":composeMediaPlayer")
    project(":composeMediaPlayer").projectDir = file("vendor/compose-media-player/mediaplayer")
}
