package com.nuvio.app.features.streams

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class NativeCinemaProviderFailureTest {
    @Test
    fun oneProviderFailureDoesNotCancelOtherProviderLookups() = runTest {
        val results = listOf(
            async { fetchCinemaProviderSafely { listOf("first-stream") } },
            async {
                fetchCinemaProviderSafely<String> {
                    throw IllegalStateException("simulated provider parsing failure")
                }
            },
            async { fetchCinemaProviderSafely { listOf("third-stream") } },
        ).awaitAll()

        assertEquals(listOf("first-stream"), results[0])
        assertTrue(results[1].isEmpty())
        assertEquals(listOf("third-stream"), results[2])
    }
}
