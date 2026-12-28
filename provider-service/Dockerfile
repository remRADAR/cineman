# Build the existing JVM-native provider adapters and the standalone HTTP distribution.
FROM eclipse-temurin:17-jdk-noble AS build
WORKDIR /workspace

RUN apt-get update && apt-get install --yes --no-install-recommends \
    build-essential pkg-config libmpv-dev libwebkit2gtk-4.1-dev libgtk-3-dev \
    libx11-dev libxcomposite-dev libxext-dev \
    libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev \
    && rm -rf /var/lib/apt/lists/*

COPY . .
# Configure only the modules required by the JVM provider service. The Android
# application and baseline-profile modules eagerly require a local Android SDK.
# Cap the Gradle and Kotlin compiler heaps: the repository defaults (4 GiB each)
# exceed the 8 GiB build container and the build is OOM-killed.
ENV GRADLE_OPTS="-Xmx2g -Dorg.gradle.daemon=false"
RUN ./gradlew -PipmanProviderServiceOnly=true :provider-service:installDist --no-daemon \
    -Dorg.gradle.jvmargs="-Xmx2g -XX:MaxMetaspaceSize=512m" \
    -Dkotlin.daemon.jvmargs="-Xmx2g" \
    --max-workers=2

# Keep the runtime image free of compilers and development headers.
FROM eclipse-temurin:17-jre-noble AS runtime
RUN apt-get update && apt-get install --yes --no-install-recommends \
    libmpv2 libwebkit2gtk-4.1-0 libgtk-3-0 \
    libx11-6 libxcomposite1 libxext6 \
    libgstreamer1.0-0 libgstreamer-plugins-base1.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /workspace/provider-service/build/install/provider-service/ /app/
ENV PORT=8787
EXPOSE 8787
ENTRYPOINT ["/app/bin/provider-service"]
