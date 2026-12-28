package com.nuvio.app.features.livetv.streaming

/**
 * Regional routing policy.
 *
 * Only endpoints that are explicitly configured and authorized are used. There
 * is no proxy rotation, no location spoofing and no attempt to defeat a
 * broadcaster's regional restriction: a restricted source is classified as
 * such and the engine looks for another authorized candidate.
 */
data class RegionalEndpoint(
    val id: String,
    val region: String,
    val baseUrl: String,
    val serves: List<String>,
    val latencyMs: Long? = null,
    val healthy: Boolean = true,
)

data class RegionalRoutingPolicy(
    val viewerRegion: String? = null,
    val endpoints: List<RegionalEndpoint> = emptyList(),
) {
    companion object {
        val EMPTY = RegionalRoutingPolicy()
    }
}

/**
 * Best authorized endpoint for a region: healthy first, then lowest measured
 * latency. Null when nothing is configured — the caller then uses the source
 * URL directly rather than inventing a gateway.
 */
fun selectEndpoint(policy: RegionalRoutingPolicy, region: String?): RegionalEndpoint? {
    val target = region ?: policy.viewerRegion
    val eligible = policy.endpoints.filter { endpoint ->
        endpoint.healthy && (target == null || endpoint.serves.contains(target) || endpoint.serves.contains("*"))
    }
    return eligible.minWithOrNull(
        compareBy<RegionalEndpoint> { it.latencyMs ?: Long.MAX_VALUE }.thenBy { it.id },
    )
}

/**
 * Rank candidates for a viewer region: verified-playable first, then untested,
 * then degraded, then regionally restricted, then unavailable. Format
 * compatibility and measured latency break ties. Restricted sources are
 * demoted, never bypassed.
 */
fun rankCandidates(
    candidates: List<ChannelCandidate>,
    viewerRegion: String? = null,
    preferredFormats: Set<StreamFormat> = setOf(StreamFormat.HLS, StreamFormat.DASH, StreamFormat.PROGRESSIVE),
    latencyByUrl: Map<String, Long> = emptyMap(),
): List<ChannelCandidate> {
    fun availabilityScore(c: ChannelCandidate): Int = when (c.availability) {
        AvailabilityClass.VERIFIED_PLAYABLE -> 4
        AvailabilityClass.UNTESTED -> 3
        AvailabilityClass.DEGRADED -> 2
        AvailabilityClass.REGIONALLY_RESTRICTED -> 1
        AvailabilityClass.UNAVAILABLE -> 0
    }
    return candidates.sortedWith(
        compareByDescending<ChannelCandidate> { availabilityScore(it) }
            .thenByDescending { if (it.format in preferredFormats) 1 else 0 }
            .thenBy { latencyByUrl[it.source.url] ?: Long.MAX_VALUE }
            .thenBy { it.priority },
    )
}
