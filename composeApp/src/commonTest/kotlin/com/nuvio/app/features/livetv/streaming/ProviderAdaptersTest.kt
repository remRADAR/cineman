package com.nuvio.app.features.livetv.streaming

import com.nuvio.app.features.livetv.LiveTvChannel
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ProviderAdaptersTest {
    private fun channel(
        id: String = "c1",
        url: String = "https://a.example/live.m3u8",
        offline: Boolean = false,
        verified: Boolean = false,
    ) = LiveTvChannel(
        id = id,
        name = "Channel One",
        streamUrl = url,
        isOffline = offline,
        isVerifiedLive = verified,
    )

    @Test
    fun snapshotUrlIsTheOnlyCandidateWithoutAlternates() {
        val resolved = resolveCandidates(channel(), defaultAdapters())
        assertEquals(1, resolved.candidates.size)
        assertFalse(resolved.hasFailover)
        assertEquals(StreamFormat.HLS, resolved.candidates.first().format)
    }

    @Test
    fun playlistAlternatesAddFailover() {
        val alternates = mapOf(
            "c1" to listOf(StreamSource(url = "https://b.example/live.m3u8")),
        )
        val resolved = resolveCandidates(channel(), defaultAdapters(alternates))
        assertEquals(2, resolved.candidates.size)
        assertTrue(resolved.hasFailover)
        assertEquals("https://a.example/live.m3u8", resolved.candidates.first().source.url)
    }

    @Test
    fun noUrlMeansNoCandidate() {
        val resolved = resolveCandidates(channel(url = ""), defaultAdapters())
        assertTrue(resolved.candidates.isEmpty())
    }

    @Test
    fun offlineChannelIsUnavailable() {
        val candidate = SnapshotProviderAdapter().resolve(channel(offline = true), null).single()
        assertEquals(AvailabilityClass.UNAVAILABLE, candidate.availability)
    }

    @Test
    fun noConfiguredEndpointMeansNoGateway() {
        assertNull(selectEndpoint(RegionalRoutingPolicy.EMPTY, "NG"))
    }

    @Test
    fun selectsHealthiestLowestLatencyAuthorizedEndpoint() {
        val endpoint = selectEndpoint(
            RegionalRoutingPolicy(
                viewerRegion = "NG",
                endpoints = listOf(
                    RegionalEndpoint("a", "NG", "https://a", listOf("NG"), latencyMs = 90),
                    RegionalEndpoint("b", "NG", "https://b", listOf("NG"), latencyMs = 40),
                    RegionalEndpoint("c", "NG", "https://c", listOf("NG"), latencyMs = 10, healthy = false),
                    RegionalEndpoint("d", "ZA", "https://d", listOf("ZA"), latencyMs = 5),
                ),
            ),
            "NG",
        )
        assertEquals("b", endpoint?.id)
    }

    @Test
    fun rankingPrefersVerifiedAndDemotesRestricted() {
        fun candidate(url: String, availability: AvailabilityClass, priority: Int) = ChannelCandidate(
            source = StreamSource(url = url),
            provider = "p",
            format = StreamFormat.HLS,
            priority = priority,
            availability = availability,
        )
        val ranked = rankCandidates(
            listOf(
                candidate("https://r.example", AvailabilityClass.REGIONALLY_RESTRICTED, 1),
                candidate("https://u.example", AvailabilityClass.UNTESTED, 2),
                candidate("https://v.example", AvailabilityClass.VERIFIED_PLAYABLE, 3),
            ),
        )
        assertEquals(
            listOf("https://v.example", "https://u.example", "https://r.example"),
            ranked.map { it.source.url },
        )
    }
}
