package com.nuvio.app.features.addons

import com.sun.net.httpserver.HttpServer
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import java.net.InetSocketAddress
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

/**
 * Regression test for the desktop HTTP client: OkHttp's blocking `execute()` ignored coroutine
 * cancellation, so a `withTimeout` around a request to a stalled server did not fire until the
 * 60 s socket timeout elapsed. That is what made the ServerMatcher/ServerWatched tests hang.
 */
class DesktopHttpCancellationTest {
    private val release = CountDownLatch(1)
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
        createContext("/stall") { exchange ->
            // Hold the connection open until the test is done, like a stalled provider.
            release.await(30, TimeUnit.SECONDS)
            exchange.sendResponseHeaders(200, -1)
            exchange.close()
        }
        executor = null
        start()
    }

    @AfterTest
    fun tearDown() {
        release.countDown()
        server.stop(0)
    }

    @Test
    fun `a stalled request is cancelled by the coroutine timeout`() = runBlocking {
        val url = "http://127.0.0.1:${server.address.port}/stall"
        val startedAt = System.nanoTime()
        assertFailsWith<TimeoutCancellationException> {
            withTimeout(500L) { httpGetText(url) }
        }
        val elapsedMs = (System.nanoTime() - startedAt) / 1_000_000
        assertTrue(elapsedMs < 5_000, "cancellation took ${elapsedMs}ms; the HTTP call is not cancellable")
    }
}
