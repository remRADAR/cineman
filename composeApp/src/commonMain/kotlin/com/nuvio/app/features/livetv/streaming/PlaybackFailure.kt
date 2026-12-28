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
    private val authRe = Regex("401|unauthori[sz]ed|forbidden|token expired|signature expired", RegexOption.IGNORE_CASE)
    private val expiredRe = Regex("expired|stale|no longer valid", RegexOption.IGNORE_CASE)

    fun classify(reason: String): PlaybackFailure {
        val text = reason
        if (regionRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.REGIONAL_RESTRICTION, retryable = false, permanent = true, reason = "Restricted in this region")
        }
        if (Regex("HTTP 403|\\b403\\b").containsMatchIn(text)) {
            return if (expiredRe.containsMatchIn(text)) {
                PlaybackFailure(PlaybackFailureKind.EXPIRED_URL, retryable = true, permanent = false, reason = "Stream URL expired")
            } else {
                PlaybackFailure(PlaybackFailureKind.HTTP_403, retryable = false, permanent = true, reason = "Source refused access (HTTP 403)")
            }
        }
        if (Regex("HTTP 404|\\b404\\b").containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.HTTP_404, retryable = false, permanent = true, reason = "Source not found (HTTP 404)")
        }
        if (Regex("HTTP 429|\\b429\\b").containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.HTTP_429, retryable = true, permanent = false, reason = "Source is rate limiting (HTTP 429)")
        }
        if (Regex("HTTP 5\\d\\d").containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.HTTP_5XX, retryable = true, permanent = false, reason = "Source server error")
        }
        if (authRe.containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.AUTH, retryable = false, permanent = true, reason = "Source requires authentication")
        }
        if (Regex("timeout|timed out", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.STARTUP_TIMEOUT, retryable = true, permanent = false, reason = "Stream did not start in time")
        }
        if (Regex("manifest", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.MANIFEST_ERROR, retryable = true, permanent = false, reason = "Stream manifest could not be loaded")
        }
        if (Regex("segment|frag", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.SEGMENT_ERROR, retryable = true, permanent = false, reason = "Media segment could not be loaded")
        }
        if (Regex("decod", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.DECODER_ERROR, retryable = true, permanent = false, reason = "This device could not decode the stream")
        }
        if (Regex("audio", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.AUDIO_ERROR, retryable = true, permanent = false, reason = "Audio could not be initialised")
        }
        if (Regex("stall|buffer", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.STALL, retryable = true, permanent = false, reason = "Playback stalled")
        }
        if (Regex("network", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            return PlaybackFailure(PlaybackFailureKind.NETWORK, retryable = true, permanent = false, reason = "Network interruption")
        }
        return PlaybackFailure(PlaybackFailureKind.UNKNOWN, retryable = true, permanent = false, reason = reason.ifBlank { "Playback failed" })
    }
}
