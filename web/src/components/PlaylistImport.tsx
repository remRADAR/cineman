import { useRef, useState } from 'react'
import {
  fetchPlaylistFromUrl,
  newPlaylistId,
  parsePlaylistText,
  PlaylistImportError,
  type ImportedPlaylist,
} from '../lib/playlists'

interface PlaylistImportProps {
  onImported: (playlist: ImportedPlaylist) => void
}

/** Import an M3U playlist from a local file or a URL. */
export function PlaylistImport({ onImported }: PlaylistImportProps) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const report = (e: unknown) => {
    setError(e instanceof PlaylistImportError ? e.message : e instanceof Error ? e.message : 'Import failed')
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const text = await file.text()
      const playlist = parsePlaylistText(text, newPlaylistId(), file.name)
      onImported(playlist)
    } catch (e) {
      report(e)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const onUrl = async () => {
    if (!url.trim()) {
      setError('Enter a playlist URL first.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const playlist = await fetchPlaylistFromUrl(url, newPlaylistId())
      onImported(playlist)
      setUrl('')
    } catch (e) {
      report(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="playlist-import">
      <div className="import-row">
        <label className="file-button">
          Import M3U file
          <input
            ref={fileRef}
            type="file"
            accept=".m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain"
            data-testid="playlist-file-input"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
        </label>
        <input
          className="url-input"
          placeholder="https://example.com/playlist.m3u"
          value={url}
          data-testid="playlist-url-input"
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onUrl()}
        />
        <button className="import-button" onClick={onUrl} disabled={busy} data-testid="playlist-url-import">
          {busy ? 'Importing…' : 'Import URL'}
        </button>
      </div>
      {error && (
        <div className="import-error" role="alert" data-testid="playlist-import-error">
          {error}
        </div>
      )}
    </div>
  )
}
