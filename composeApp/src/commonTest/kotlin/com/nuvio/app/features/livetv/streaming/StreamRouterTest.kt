package com.nuvio.app.features.livetv.streaming

import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue

class StreamRouterTest {
    private fun source(url: String, primary: Boolean = false) =
        StreamSource(url = url, isPrimary = primary)

    @Test
    fun routesPrimarySourceWhenValid() = runTest {
        val router = StreamRouter(
            validator = StreamValidator { StreamValidation.Valid(StreamFormat.HLS) },
            sleep = {},
        )
        val result = router.route("ch1", listOf(source("https://a.example/live.m3u8", primary = true)))
        val routed = assertIs<RouteResult.Routed>(result)
        assertEquals("https://a.example/live.m3u8", routed.source.url)
        assertEquals(StreamFormat.HLS, routed.format)
        assertEquals(1, routed.attempts)
    }

    @Test
    fun retriesAreBoundedForTransientFailures() = runTest {
        var calls = 0
        val router = StreamRouter(
            validator = StreamValidator { calls += 1; StreamValidation.Retryable("timeout") },
            policy = StreamRouterPolicy(maxAttemptsPerSource = 3),
            sleep = {},
        )
        val result = router.route("ch1", listOf(source("https://a.example/live.m3u8", primary = true)))
        assertIs<RouteResult.Failed>(result)
        assertEquals(3, calls)
        assertEquals(3, (result as RouteResult.Failed).attempts)
    }

    @Test
    fun permanentlyInvalidSourceIsNeverRetried() = runTest {
        var calls = 0
        val store = InMemorySourceHealthStore()
        val router = StreamRouter(
            validator = StreamValidator { calls += 1; StreamValidation.Permanent("404") },
            healthStore = store,
            policy = StreamRouterPolicy(maxAttemptsPerSource = 3),
            sleep = {},
        )
        val first = router.route("ch1", listOf(source("https://a.example/live.m3u8", primary = true)))
        assertIs<RouteResult.Failed>(first)
        assertEquals(1, calls)
        assertTrue(store.get("https://a.example/live.m3u8").permanentlyInvalid)

        val second = router.route("ch1", listOf(source("https://a.example/live.m3u8", primary = true)))
        assertIs<RouteResult.Failed>(second)
        assertEquals(1, calls, "permanently invalid source must not be probed again")
    }

    @Test
    fun fallsBackToPlaylistSuppliedAlternate() = runTest {
        val router = StreamRouter(
            validator = StreamValidator { s ->
                if (s.url.contains("primary")) StreamValidation.Permanent("403")
                else StreamValidation.Valid(StreamFormat.HLS)
            },
            sleep = {},
        )
        val result = router.route(
            "ch1",
            listOf(
                source("https://a.example/primary.m3u8", primary = true),
                source("https://b.example/alt.m3u8"),
            ),
        )
        val routed = assertIs<RouteResult.Routed>(result)
        assertEquals("https://b.example/alt.m3u8", routed.source.url)
    }

    @Test
    fun healthSelectionPrefersMeasuredHealthySource() = runTest {
        val store = InMemorySourceHealthStore()
        store.recordSuccess("https://b.example/alt.m3u8", 50, 1)
        store.recordFailure("https://a.example/primary.m3u8", 1)
        val router = StreamRouter(
            validator = StreamValidator { StreamValidation.Valid(StreamFormat.HLS) },
            healthStore = store,
            sleep = {},
        )
        val ordered = router.orderCandidates(
            listOf(
                source("https://a.example/primary.m3u8", primary = true),
                source("https://b.example/alt.m3u8"),
            ),
        )
        assertEquals("https://b.example/alt.m3u8", ordered.first().url)
    }

    @Test
    fun routeCacheAvoidsRepeatedDiscovery() = runTest {
        var calls = 0
        var now = 1_000L
        val router = StreamRouter(
            validator = StreamValidator { calls += 1; StreamValidation.Valid(StreamFormat.HLS) },
            nowMs = { now },
            sleep = {},
        )
        val sources = listOf(source("https://a.example/live.m3u8", primary = true))
        val first = assertIs<RouteResult.Routed>(router.route("ch1", sources))
        val second = assertIs<RouteResult.Routed>(router.route("ch1", sources))
        assertEquals(1, calls)
        assertTrue(second.fromCache)
        assertEquals(first.source.url, second.source.url)

        now += 10 * 60 * 1000L
        router.route("ch1", sources)
        assertEquals(2, calls, "expired cache entry must be re-resolved")
    }

    @Test
    fun backoffIsExponentialAndCapped() {
        val router = StreamRouter(
            validator = StreamValidator { StreamValidation.Valid(StreamFormat.HLS) },
            policy = StreamRouterPolicy(baseBackoffMs = 100, maxBackoffMs = 500, jitterMs = 0),
            jitter = { 0 },
        )
        assertEquals(100, router.backoffMs(1))
        assertEquals(200, router.backoffMs(2))
        assertEquals(400, router.backoffMs(3))
        assertEquals(500, router.backoffMs(4))
        assertEquals(500, router.backoffMs(9))
    }

    @Test
    fun recordPlaybackOutcomeFailureInvalidatesCachedRoute() = runTest {
        var calls = 0
        var now = 1_000L
        val store = InMemorySourceHealthStore()
        val router = StreamRouter(
            validator = StreamValidator { calls += 1; StreamValidation.Valid(StreamFormat.HLS) },
            healthStore = store,
            nowMs = { now },
            sleep = {},
        )
        val sources = listOf(
            source("https://a.example/primary.m3u8", primary = true),
            source("https://b.example/alt.m3u8"),
        )
        val first = assertIs<RouteResult.Routed>(router.route("ch1", sources))
        assertEquals("https://a.example/primary.m3u8", first.source.url)

        // Cached: a second selection does not re-probe.
        val cached = assertIs<RouteResult.Routed>(router.route("ch1", sources))
        assertTrue(cached.fromCache)
        assertEquals(1, calls)

        // Real playback failed on the cached source: the cache entry must be dropped.
        router.recordPlaybackOutcome("https://a.example/primary.m3u8", success = false, atMs = now)

        val afterFailure = assertIs<RouteResult.Routed>(router.route("ch1", sources))
        assertTrue(!afterFailure.fromCache, "failed source must not be served from cache")
        assertEquals("https://b.example/alt.m3u8", afterFailure.source.url)
        assertEquals(2, calls)
    }

    @Test
    fun recordPlaybackOutcomeSuccessMakesRecoveredSourceEligibleAgain() = runTest {
        var calls = 0
        var now = 1_000L
        val store = InMemorySourceHealthStore()
        var primaryRecovered = false
        val router = StreamRouter(
            validator = StreamValidator { s ->
                calls += 1
                if (s.url.contains("primary") && !primaryRecovered) StreamValidation.Permanent("404")
                else StreamValidation.Valid(StreamFormat.HLS)
            },
            healthStore = store,
            nowMs = { now },
            sleep = {},
        )
        val sources = listOf(
            source("https://a.example/primary.m3u8", primary = true),
            source("https://b.example/alt.m3u8"),
        )
        val first = assertIs<RouteResult.Routed>(router.route("ch1", sources))
        assertEquals("https://b.example/alt.m3u8", first.source.url)
        assertTrue(store.get("https://a.example/primary.m3u8").permanentlyInvalid)

        // The provider restores the primary and it plays successfully: it must become
        // eligible again (a playback success clears the permanent-invalid mark).
        primaryRecovered = true
        router.recordPlaybackOutcome("https://a.example/primary.m3u8", success = true, atMs = now)
        assertTrue(!store.get("https://a.example/primary.m3u8").permanentlyInvalid)

        // Routing the primary on its own must now probe it instead of skipping it.
        val recovered = assertIs<RouteResult.Routed>(
            router.route("ch2", listOf(source("https://a.example/primary.m3u8", primary = true))),
        )
        assertEquals("https://a.example/primary.m3u8", recovered.source.url)
        assertTrue(!recovered.fromCache)
    }

    @Test
    fun detectsFormatsFromUrl() {
        assertEquals(StreamFormat.HLS, detectStreamFormat("https://x.example/live/master.m3u8?token=1"))
        assertEquals(StreamFormat.DASH, detectStreamFormat("https://x.example/live/manifest.mpd"))
        assertEquals(StreamFormat.PROGRESSIVE, detectStreamFormat("https://x.example/live/clip.mp4"))
        assertEquals(StreamFormat.UNKNOWN, detectStreamFormat("https://x.example/live/stream"))
    }
}
