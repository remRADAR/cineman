package com.nuvio.app.features.livetv.streaming

import com.nuvio.app.features.livetv.LiveTvChannel

/** How a candidate source is currently classified. */
enum class AvailabilityClass {
    VERIFIED_PLAYABLE,
    UNTESTED,
    DEGRADED,
    UNAVAILABLE,
    REGIONALLY_RESTRICTED,
}

/** One authorized candidate for a channel, with the provider that supplied it. */
data class ChannelCandidate(
    val source: StreamSource,
    val provider: String,
    val format: StreamFormat,
    val priority: Int,
    val availability: AvailabilityClass,
)

/**
 * A provider adapter resolves authorized candidates for a channel.
 * Implementations must never invent URLs or providers.
 */
fun interface ProviderAdapter {
    fun resolve(channel: LiveTvChannel, region: String?): List<ChannelCandidate>
}

fun detectFormatFromUrl(url: String): StreamFormat {
    val path = url.substringBefore('?').substringBefore('#').lowercase()
    return when {
        path.contains(".m3u8") -> StreamFormat.HLS
        path.endsWith(".mpd") -> StreamFormat.DASH
        path.endsWith(".mp4") || path.endsWith(".webm") || path.endsWith(".mkv") || path.endsWith(".ts") ->
            StreamFormat.PROGRESSIVE
        else -> StreamFormat.UNKNOWN
    }
}

private fun hostOf(url: String): String =
    url.substringAfter("://", url).substringBefore('/').substringBefore('?').ifBlank { "unknown" }

/** The channel's own snapshot URL: always present, lowest priority. */
class SnapshotProviderAdapter : ProviderAdapter {
    override fun resolve(channel: LiveTvChannel, region: String?): List<ChannelCandidate> {
        if (channel.streamUrl.isBlank()) return emptyList()
        val availability = when {
            channel.isOffline -> AvailabilityClass.UNAVAILABLE
            channel.isVerifiedLive -> AvailabilityClass.VERIFIED_PLAYABLE
            else -> AvailabilityClass.UNTESTED
        }
        return listOf(
            ChannelCandidate(
                source = StreamSource(
                    url = channel.streamUrl,
                    headers = channel.sourceHeaders,
                    label = channel.name,
                    isPrimary = true,
                ),
                provider = "snapshot:${hostOf(channel.streamUrl)}",
                format = detectFormatFromUrl(channel.streamUrl),
                priority = 10,
                availability = availability,
            ),
        )
    }
}

/** Alternates supplied by an imported playlist for the same channel. */
class PlaylistAlternatesAdapter(
    private val alternates: Map<String, List<StreamSource>> = emptyMap(),
) : ProviderAdapter {
    override fun resolve(channel: LiveTvChannel, region: String?): List<ChannelCandidate> =
        (alternates[channel.id] ?: emptyList())
            .filter { it.url.isNotBlank() && it.url != channel.streamUrl }
            .mapIndexed { index, source ->
                ChannelCandidate(
                    source = source.copy(isPrimary = false),
                    provider = "playlist:${hostOf(source.url)}",
                    format = detectFormatFromUrl(source.url),
                    priority = 20 + index,
                    availability = AvailabilityClass.UNTESTED,
                )
            }
}

data class ResolvedCandidates(
    val channelId: String,
    val candidates: List<ChannelCandidate>,
) {
    val hasFailover: Boolean get() = candidates.size > 1
}

/** Runs every adapter and de-duplicates by URL, keeping the best priority. */
fun resolveCandidates(
    channel: LiveTvChannel,
    adapters: List<ProviderAdapter>,
    region: String? = null,
): ResolvedCandidates {
    val byUrl = LinkedHashMap<String, ChannelCandidate>()
    for (adapter in adapters) {
        for (candidate in adapter.resolve(channel, region)) {
            val existing = byUrl[candidate.source.url]
            if (existing == null || candidate.priority < existing.priority) {
                byUrl[candidate.source.url] = candidate
            }
        }
    }
    return ResolvedCandidates(channel.id, byUrl.values.sortedBy { it.priority })
}

fun defaultAdapters(alternates: Map<String, List<StreamSource>> = emptyMap()): List<ProviderAdapter> =
    listOf(SnapshotProviderAdapter(), PlaylistAlternatesAdapter(alternates))
