/**
 * Port of commonMain streaming/ZapSessionGuard.kt.
 * Generation tokens + AbortController: an older preparation can never replace
 * a newer channel selection, and obsolete work is cancelled on switch.
 */

export interface ZapToken {
  generation: number
  channelId: string
  signal: AbortSignal
}

export class ZapSessionGuard {
  private generation = 0
  private controller: AbortController | null = null
  private activeChannelId: string | null = null

  /** Begin a new selection; cancels any in-flight preparation. */
  begin(channelId: string): ZapToken {
    this.controller?.abort()
    this.controller = new AbortController()
    this.generation += 1
    return { generation: this.generation, channelId, signal: this.controller.signal }
  }

  /** True only for the newest selection. */
  isCurrent(token: ZapToken): boolean {
    return token.generation === this.generation && !token.signal.aborted
  }

  /** Commit a prepared channel as the playing one. Returns false if stale. */
  commit(token: ZapToken): boolean {
    if (!this.isCurrent(token)) return false
    this.activeChannelId = token.channelId
    return true
  }

  /** Cancel pending preparation without changing the playing channel. */
  cancelPending(): void {
    this.controller?.abort()
    this.controller = null
    this.generation += 1
  }

  get playingChannelId(): string | null {
    return this.activeChannelId
  }
}
