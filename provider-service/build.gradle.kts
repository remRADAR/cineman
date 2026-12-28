plugins {
    id("org.jetbrains.kotlin.jvm")
    application
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    implementation(project(":composeApp"))
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2")
    implementation("org.json:json:20240303")
}

application {
    mainClass.set("com.ipman.provider.ProviderServiceMainKt")
}

// The application distribution can encounter the same transitive desktop JAR
// through the shared Compose application module. Keep one copy in the package.
tasks.withType<Sync>().configureEach {
    duplicatesStrategy = DuplicatesStrategy.EXCLUDE
}
