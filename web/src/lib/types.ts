/**
 * Shared contracts mirrored from commonMain:
 * composeApp/src/commonMain/kotlin/com/nuvio/app/features/livetv/LiveTvChannel.kt
 * Keep field names identical to the Kotlin @Serializable models.
 */

export interface LiveTvChannel {
  id: string
  name: string
  streamUrl: string
  sourceHeaders: Record<string, string>
  group: string
  logoUrl: string | null
  tvgId: string | null
  tvgName: string | null
  country: string | null
  countryCode: string | null
  city: string | null
  region: string | null
  language: string
  quality: string
  isFavorite: boolean
  featured: boolean
  description: string | null
  backdropUrl: string | null
  website: string | null
  network: string | null
  playlistId: string | null
  isOffline: boolean
  isVerifiedLive: boolean
}

export interface LiveTvPlaylist {
  id: string
  name: string
  sourceUrl: string | null
  channelCount: number
  addedAtEpochMs: number
  isActive: boolean
}

export interface LiveTvSnapshotChannel {
  id: string
  name: string
  group: string
  url: string
  logo: string | null
  quality: string | null
  country: string | null
  language: string | null
  featured: boolean
  description: string | null
  backdrop: string | null
  website: string | null
  network: string | null
}

export interface LiveTvChannelSnapshot {
  version: number
  lastUpdated: number
  totalChannels: number
  verifiedLiveCount: number
  offlineCount: number
  verifiedLiveChannelIds: string[]
  offlineChannelIds: string[]
  channels: LiveTvSnapshotChannel[]
}

export type StreamFormat = 'hls' | 'dash' | 'progressive' | 'unknown'

export type StreamValidation =
  | { kind: 'valid'; format: StreamFormat }
  | { kind: 'retryable'; reason: string }
  | { kind: 'permanent'; reason: string }

export interface StreamSource {
  url: string
  headers: Record<string, string>
  label: string
  isPrimary: boolean
}

export interface SourceHealth {
  url: string
  successes: number
  failures: number
  consecutiveFailures: number
  permanentlyInvalid: boolean
  lastFailureAt: number | null
  lastSuccessAt: number | null
  lastLatencyMs: number | null
  lastFailureKind?: string | null
}

export interface RouteResult {
  source: StreamSource
  format: StreamFormat
  attempts: number
  fromCache: boolean
  resolutionMs: number
}
