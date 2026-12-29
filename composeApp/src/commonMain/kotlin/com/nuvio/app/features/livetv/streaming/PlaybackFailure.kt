package com.nuvio.app.features.livetv.streaming

/** Classification of a playback failure, used to decide whether to recover. */
enum class PlaybackFailureKind {
    STARTUP_TIMEOUT,
    MANIFEST_ERROR,
    SEGMENT_ERROR,
    DECODER_ERROR,
    AUDIO_ERROR,
    STALL,
    NETWORK,
    HTTP_403,
    HTTP_404,
    HTTP_429,
    HTTP_5XX,
    EXPIRED_URL,
    AUTH,
    REGIONAL_RESTRICTION,
    UNKNOWN,
}

data class PlaybackFailure(
    val kind: PlaybackFailureKind,
    val retryable: Boolean,
    val permanent: Boolean,
    val reason: String,
)

/**
 * Classifies a player error string into a recovery decision. A source is only
 * healthy after real playback evidence; a failure here marks it unhealthy.
 */
object PlaybackFailureClassifier {
    private val regionRe = Regex("geo[- ]?block|not available in your (country|region)|regional restriction", RegexOption.IGNORE_CASE)
    private val manifestRe = Regex("manifest", RegexOption.IGNORE_CASE)
    private val segmentRe = Regex("segment|frag", RegexOption.IGNORE_CASE)
    private val decoderRe = Regex("decod|MEDIA_ERR_DECODE", RegexOption.IGNORE_CASE)
    private val audioRe = Regex("audio", RegexOption.IGNORE_CASE)
    private val stallRe = Regex("stall|buffer|rebuffer", RegexOption.IGNORE_CASE)
    private val expiredRe = Regex("expired|stale|no longer valid", RegexOption.IGNORE_CASE)
    private val expiredUrlRe = Regex("url|uri|source|stream|http 403|\\b403\\b", RegexOption.IGNORE_CASE)
    private val authRe = Regex("401|unauthori[sz]ed|forbidden|token expired|signature expired", RegexOption.IGNORE_CASE)
    private val http403Re = Regex("HTTP 403|\\b403\\b", RegexOption.IGNORE_CASE)
    private val http404Re = Regex("HTTP 404|\\b404\\b", RegexOption.IGNORE_CASE)
    private val http429Re = Regex("HTTP 429|\\b429\\b", RegexOption.IGNORE_CASE)
    private val http5xxRe = Regex("HTTP 5\\d\\d", RegexOption.IGNORE_CASE)
    private val timeoutRe = Regex("timeout|timed out", RegexOption.IGNORE_CASE)
    private val networkRe = Regex("network", RegexOption.IGNORE_CASE)

    fun classify(reason: String): PlaybackFailure {
        val text = reason
        if (regionRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.REGIONAL_RESTRICTION, retryable = false, permanent = true, reason = "Restricted in this region")
        }
        if (manifestRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.MANIFEST_ERROR, retryable = true, permanent = false, reason = "Stream manifest could not be loaded")
        }
        if (segmentRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.SEGMENT_ERROR, retryable = true, permanent = false, reason = "Media segment could not be loaded")
        }
        if (decoderRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.DECODER_ERROR, retryable = true, permanent = false, reason = "This device could not decode the stream")
        }
        if (audioRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.AUDIO_ERROR, retryable = true, permanent = false, reason = "Audio could not be initialised")
        }
        if (stallRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.STALL, retryable = true, permanent = false, reason = "Playback stalled")
        }
        if (expiredRe.containsMatchIn(text) && expiredUrlRe.containsMatchIn(text)) {
            return expiredUrlFailure()
        }
        if (http403Re.containsMatchIn(text)) {
            return if (expiredRe.containsMatchIn(text)) {
                expiredUrlFailure()
            } else {
                PlaybackFailure(PlaybackFailureKind.HTTP_403, retryable = false, permanent = true, reason = "Source refused access (HTTP 403)")
            }
        }
        if (authRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.AUTH, retryable = false, permanent = true, reason = "Source requires authentication")
        }
        if (http404Re.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.HTTP_404, retryable = false, permanent = true, reason = "Source not found (HTTP 404)")
        }
        if (http429Re.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.HTTP_429, retryable = true, permanent = false, reason = "Source is rate limiting (HTTP 429)")
        }
        if (http5xxRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.HTTP_5XX, retryable = true, permanent = false, reason = "Source server error")
        }
        if (expiredRe.containsMatchIn(text)) {
            return expiredUrlFailure()
        }
        if (timeoutRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.STARTUP_TIMEOUT, retryable = true, permanent = false, reason = "Stream did not start in time")
        }
        if (networkRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.NETWORK, retryable = true, permanent = false, reason = "Network interruption")
        }
        return PlaybackFailure(PlaybackFailureKind.UNKNOWN, retryable = true, permanent = false, reason = reason.ifBlank { "Playback failed" })
    }

    private fun expiredUrlFailure() = PlaybackFailure(
        PlaybackFailureKind.EXPIRED_URL,
        retryable = true,
        permanent = false,
        reason = "Stream URL expired",
    )
}
