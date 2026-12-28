/**
 * TypeScript port of M3uPlaylistParser.kt (commonMain).
 * The Kotlin test vectors in M3uPlaylistParserTest.kt are the conformance suite
 * (see src/lib/m3u.test.ts).
 */
import type { LiveTvChannel } from './types'

const ATTRIBUTE_RE = /([A-Za-z0-9_-]+)="([^"]*)"/g
const BRACKET_QUALITY_RE =
  /\s*[([{]\s*(\d{3,4}p|\d{3,4}i|\d{1,2}k|4k|uhd|fhd|hd|sd|hevc|h\.?26[45]|raw|60fps|50fps)\s*[)\]}]/gi
const TRAILING_QUALITY_RE = /\s+(\d{3,4}p|\d{3,4}i|4k|uhd|fhd|hd)$/i

const COUNTRY_NAMES: Record<string, string> = {
  us: 'United States', uk: 'United Kingdom', gb: 'United Kingdom',
  pk: 'Pakistan', in: 'India', ca: 'Canada', au: 'Australia',
  fr: 'France', de: 'Germany', it: 'Italy', es: 'Spain',
  nl: 'Netherlands', br: 'Brazil', mx: 'Mexico', ar: 'Argentina',
  tr: 'Turkey', sa: 'Saudi Arabia', ae: 'United Arab Emirates',
  qa: 'Qatar', za: 'South Africa', at: 'Austria', sk: 'Slovakia',
  jp: 'Japan', kr: 'South Korea', cn: 'China', ru: 'Russia',
}

const COUNTRY_LANGUAGES: Record<string, string> = {
  pakistan: 'Urdu', pk: 'Urdu',
  'united states': 'English', us: 'English',
  'united kingdom': 'English', uk: 'English', gb: 'English',
  canada: 'English', ca: 'English', australia: 'English', au: 'English',
  france: 'French', fr: 'French', germany: 'German', de: 'German',
  italy: 'Italian', it: 'Italian', spain: 'Spanish', es: 'Spanish',
  mexico: 'Spanish', mx: 'Spanish', argentina: 'Spanish', ar: 'Spanish',
  brazil: 'Portuguese', br: 'Portuguese', turkey: 'Turkish', tr: 'Turkish',
  'saudi arabia': 'Arabic', sa: 'Arabic', 'united arab emirates': 'Arabic', ae: 'Arabic',
  qatar: 'Arabic', qa: 'Arabic', russia: 'Russian', ru: 'Russian',
  china: 'Chinese', cn: 'Chinese', japan: 'Japanese', jp: 'Japanese',
  'south korea': 'Korean', kr: 'Korean', india: 'Hindi', in: 'Hindi',
}

const LANGUAGE_NAMES: Record<string, string> = {
  eng: 'English', en: 'English', urd: 'Urdu', ur: 'Urdu',
  hin: 'Hindi', hi: 'Hindi', ara: 'Arabic', ar: 'Arabic',
  fra: 'French', fre: 'French', fr: 'French', deu: 'German',
  ger: 'German', de: 'German', spa: 'Spanish', es: 'Spanish',
  ita: 'Italian', it: 'Italian', por: 'Portuguese', pt: 'Portuguese',
  tur: 'Turkish', tr: 'Turkish', rus: 'Russian', ru: 'Russian',
  zho: 'Chinese', chi: 'Chinese', zh: 'Chinese', jpn: 'Japanese',
  ja: 'Japanese', kor: 'Korean', ko: 'Korean', ben: 'Bengali',
  bn: 'Bengali', pan: 'Punjabi', pa: 'Punjabi',
}

interface PendingChannel {
  name: string
  group: string
  logo: string | null
  tvgId: string | null
  tvgName: string | null
  country: string | null
  countryCode: string | null
  language: string
  quality: string
}

function displayName(extinfLine: string): string {
  let insideQuotes = false
  for (let i = 0; i < extinfLine.length; i++) {
    const ch = extinfLine[i]
    if (ch === '"') insideQuotes = !insideQuotes
    else if (ch === ',' && !insideQuotes) return extinfLine.slice(i + 1).trim()
  }
  return 'Live Channel'
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function stableHash(value: string): string {
  let hash = 0
  for (let i = 0; i < value.length; i++) {
    hash = ((hash << 5) - hash + value.charCodeAt(i)) | 0
  }
  const unsigned = hash === -2147483648 ? 2147483647 : Math.abs(hash)
  return unsigned.toString(36).slice(0, 4)
}

function resolveCountry(rawCountry: string | null, tvgId: string | null): string | null {
  const raw = rawCountry?.trim() || tvgId?.match(/\.([a-z]{2})(?:@|\.|$)/i)?.[1] || null
  if (!raw) return null
  const key = raw.toLowerCase()
  return COUNTRY_NAMES[key] ?? (raw.length >= 2 && raw.length <= 3 ? raw.toUpperCase() : raw)
}

export function cleanNameAndQuality(rawName: string, rawGroup = ''): [string, string] {
  let name = rawName.trim()
  let extracted: string | null = null
  const bracket = new RegExp(BRACKET_QUALITY_RE.source, 'i').exec(name)
  if (bracket) {
    extracted = bracket[1].toUpperCase()
    name = name.replace(BRACKET_QUALITY_RE, '').trim()
  }
  const trailing = name.match(TRAILING_QUALITY_RE)
  if (trailing) {
    if (extracted === null) extracted = trailing[1].toUpperCase()
    name = name.replace(TRAILING_QUALITY_RE, '').trim()
  }
  const combined = `${rawName} ${rawGroup}`.toLowerCase()
  const quality =
    extracted ??
    (combined.includes('4k') || combined.includes('uhd') || combined.includes('2160')
      ? '4K'
      : combined.includes('fhd') || combined.includes('1080')
        ? '1080p'
        : combined.includes('720') || combined.includes('hd')
          ? 'HD'
          : combined.includes('576')
            ? '576p'
            : combined.includes('480')
              ? '480p'
              : combined.includes('360')
                ? '360p'
                : combined.includes('240')
                  ? '240p'
                  : combined.includes('sd')
                    ? 'SD'
                    : 'HD')
  name = name
    .replace(/\[\s*not\s*24\/7\s*\]|\(\s*not\s*24\/7\s*\)/gi, '')
    .replace(/\[\s*geo[- ]?blocked\s*\]|\(\s*geo[- ]?blocked\s*\)/gi, '')
    .replace(/\s*\(\s*\)|\s*\[\s*\]|\s*\{\s*\}/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return [name || rawName, quality]
}

export function parseM3u(content: string, playlistId: string | null = null): LiveTvChannel[] {
  const channels: LiveTvChannel[] = []
  let pending: PendingChannel | null = null
  let pendingHeaders: Record<string, string> = {}

  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue

    if (line.toUpperCase().startsWith('#EXTINF:')) {
      const attrs: Record<string, string> = {}
      for (const m of line.matchAll(ATTRIBUTE_RE)) attrs[m[1].toLowerCase()] = m[2]
      const rawName = displayName(line) || attrs['tvg-name'] || 'Live Channel'
      const group = attrs['group-title']?.trim() || 'Popular'
      const tvgId = attrs['tvg-id'] ?? null
      const rawCountry = attrs['tvg-country']?.trim() || null
      const countryCode =
        rawCountry && rawCountry.length >= 2 && rawCountry.length <= 3
          ? rawCountry.toUpperCase()
          : tvgId?.match(/\.([a-z]{2})(?:@|\.|$)/i)?.[1]?.toUpperCase() ?? null
      const country = resolveCountry(rawCountry, tvgId)
      const language =
        (attrs['tvg-language'] ? LANGUAGE_NAMES[attrs['tvg-language'].toLowerCase()] ?? attrs['tvg-language'] : null) ??
        (country ? COUNTRY_LANGUAGES[country.toLowerCase()] : null) ??
        'English'
      const [cleanName, quality] = cleanNameAndQuality(rawName, group)
      pendingHeaders = {}
      pending = {
        name: cleanName,
        group,
        logo: attrs['tvg-logo']?.trim() || null,
        tvgId,
        tvgName: attrs['tvg-name'] ?? null,
        country,
        countryCode,
        language,
        quality,
      }
    } else if (pending && line.toUpperCase().startsWith('#EXTVLCOPT:')) {
      const option = line.slice(line.indexOf(':') + 1).split('=')[0].trim().toLowerCase()
      const value = line.split('=').slice(1).join('=').trim().replace(/^"|"$/g, '')
      const headerName =
        option === 'http-user-agent'
          ? 'User-Agent'
          : option === 'http-referrer' || option === 'http-referer'
            ? 'Referer'
            : option === 'http-origin'
              ? 'Origin'
              : null
      if (headerName && value) pendingHeaders[headerName] = value
    } else if (!line.startsWith('#') && pending) {
      if (/^(https?|rtmp):\/\//i.test(line)) {
        const info = pending
        const base =
          slug(info.tvgId ?? '') ||
          [info.name, info.country ?? '', info.quality]
            .filter(Boolean)
            .map(slug)
            .join('-') ||
          'channel'
        const hash = stableHash(line)
        const playlistPrefix = playlistId ? `${slug(playlistId)}-` : ''
        channels.push({
          id: `${playlistPrefix}${base}-${hash}`,
          name: info.name,
          streamUrl: line,
          sourceHeaders: { ...pendingHeaders },
          group: info.group,
          logoUrl: info.logo,
          tvgId: info.tvgId,
          tvgName: info.tvgName,
          country: info.country,
          countryCode: info.countryCode,
          city: null,
          region: null,
          language: info.language,
          quality: info.quality,
          isFavorite: false,
          featured: false,
          description: `Live broadcast stream on ${info.group} network.`,
          backdropUrl: null,
          website: null,
          network: null,
          playlistId,
          isOffline: false,
          isVerifiedLive: false,
        })
      }
      pending = null
      pendingHeaders = {}
    }
  }

  const seen = new Set<string>()
  return channels.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
}
