package com.nuvio.app.features.livetv.streaming

import com.nuvio.app.core.network.createApiHttpClient
import com.nuvio.app.core.network.readBoundedResponseBody
import io.ktor.client.request.header
import io.ktor.client.request.prepareRequest
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.HttpMethod
import io.ktor.http.contentLength
import io.ktor.utils.io.errors.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withTimeout

/**
 * One platform-agnostic probe for every target.
 *
 * It uses the project's existing [createApiHttpClient] actuals (OkHttp on Android and
 * desktop, Darwin on iOS), so the routing policy stays in commonMain and no platform
 * duplicates the probe. The probe is a single bounded ranged GET: it never downloads a
 * full stream and never invents a source.
 */
class HttpStreamValidator(
    private val timeoutMs: Long = 4_000L,
    private val maxProbeBytes: Int = 2_048,
) : StreamValidator {
    private val client by lazy { createApiHttpClient() }

    override suspend fun validate(source: StreamSource): StreamValidation {
        val url = source.url.trim()
        if (url.isEmpty()) return StreamValidation.Permanent("empty source url")
        val scheme = url.substringBefore("://", "").lowercase()
        if (scheme != "http" && scheme != "https") {
            return StreamValidation.Permanent("unsupported scheme: $scheme")
        }
        return try {
            withTimeout(timeoutMs) { probe(url, source.headers) }
        } catch (timeout: TimeoutCancellationException) {
            StreamValidation.Retryable("probe timed out after ${timeoutMs}ms")
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            StreamValidation.Retryable(error.message ?: "probe failed")
        }
    }

    private suspend fun probe(url: String, requestHeaders: Map<String, String>): StreamValidation =
        client.prepareRequest(url) {
            method = HttpMethod.Get
            header("Range", "bytes=0-$maxProbeBytes")
            header("Accept", "*/*")
            requestHeaders.forEach { (key, value) -> header(key, value) }
        }.execute { response ->
            val status = response.status.value
            when {
                status in 200..299 -> {
                    val body = try {
                        readBoundedResponseBody(
                            response.bodyAsChannel(),
                            response.contentLength(),
                            maxProbeBytes,
                        )
                    } catch (tooLarge: IOException) {
                        // A server that ignores Range may send the whole body; the
                        // content type is still enough to classify the source.
                        ""
                    }
                    val contentType = response.headers["Content-Type"]?.lowercase().orEmpty()
                    classifyBody(body, contentType, url)
                }
                // 408/429 are transient; other 4xx mean the source will not work.
                status in 400..499 && status != 408 && status != 429 ->
                    StreamValidation.Permanent("http $status")
                else -> StreamValidation.Retryable("http $status")
            }
        }

    private fun classifyBody(body: String, contentType: String, url: String): StreamValidation {
        val trimmed = body.trimStart()
        return when {
            trimmed.startsWith("#EXTM3U") -> StreamValidation.Valid(StreamFormat.HLS)
            trimmed.contains("<MPD") -> StreamValidation.Valid(StreamFormat.DASH)
            contentType.contains("mpegurl") -> StreamValidation.Valid(StreamFormat.HLS)
            contentType.contains("dash+xml") -> StreamValidation.Valid(StreamFormat.DASH)
            contentType.startsWith("video/") || contentType.contains("octet-stream") -> {
                val detected = detectStreamFormat(url)
                StreamValidation.Valid(
                    if (detected == StreamFormat.UNKNOWN) StreamFormat.PROGRESSIVE else detected,
                )
            }
            trimmed.startsWith("<html") || trimmed.startsWith("<!doctype") ->
                StreamValidation.Permanent("html response, not a stream")
            else -> {
                val detected = detectStreamFormat(url)
                if (detected != StreamFormat.UNKNOWN) {
                    StreamValidation.Valid(detected)
                } else {
                    StreamValidation.Retryable("unrecognised stream body")
                }
            }
        }
    }
}
