package com.nuvio.app.features.streams

import com.nuvio.app.features.plugins.PluginRuntimeResult
import kotlinx.coroutines.CancellationException

/** A built-in (native) movie / series source, queried in addition to addons and JS plugins. */
data class NativeCinemaProvider(
    val id: String,
    /** Display name, e.g. "iPMAN TV · Movy". */
    val name: String,
    val budgetMs: Long,
)

/**
 * Built-in native sources (Movy > HdHub > Wing > MovieBox > Hindmoviez > 4KHDHub > VegaMovies > HDhub4u > Movies4u, in priority order). Implemented on Android;
 * other platforms expose none.
 */
expect object NativeCinemaSources {
    fun providers(): List<NativeCinemaProvider>

    suspend fun fetch(
        providerId: String,
        tmdbId: String,
        mediaType: String,
        season: Int?,
        episode: Int?,
    ): List<PluginRuntimeResult>

    /** True when the TMDB id is an anime title (those belong to the anime sources). */
    suspend fun isAnimeTmdb(tmdbId: String, mediaType: String): Boolean
}

/**
 * Isolates an individual native Cinema provider so one broken scraper cannot cancel
 * the other providers' lookups. Coroutine cancellation/timeouts still propagate.
 */
internal suspend fun <T> fetchCinemaProviderSafely(
    fetch: suspend () -> List<T>,
): List<T> = try {
    fetch()
} catch (cancelled: CancellationException) {
    throw cancelled
} catch (_: Exception) {
    emptyList()
}
