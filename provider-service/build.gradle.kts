plugins {
    id("org.jetbrains.kotlin.jvm") version "2.5.0"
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
