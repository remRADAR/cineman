package com.nuvio.app.features.livetv.streaming

/**
 * Bridge between the shared player screen and the Live TV playback coordinator.
 *
 * The player is used by CinemaOS and Live TV alike, so it reports events here and the
 * coordinator ignores them unless a Live TV session is active. No-op when Live TV is
 * not playing.
 */
object LiveTvPlaybackEvents {
    private var coordinator: LiveTvPlaybackCoordinator? = null

    fun attach(target: LiveTvPlaybackCoordinator?) {
        coordinator = target
    }

    fun onPlayerReady() { coordinator?.onPlayerReady() }
    fun onFirstFrame() { coordinator?.onFirstFrame() }
    fun onBufferingStart() { coordinator?.onBufferingStart() }
    fun onBufferingEnd() { coordinator?.onBufferingEnd() }
    fun onPlaybackProgress(deltaMs: Long) { coordinator?.onPlaybackProgress(deltaMs) }
    fun onPlaybackFailure(reason: String) { coordinator?.onPlaybackFailure(reason) }
    fun onPlaybackSuccess() { coordinator?.onPlaybackSuccess() }
    fun onRecovery(recoveryMs: Long) { coordinator?.onRecovery(recoveryMs) }
}
