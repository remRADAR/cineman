import { useEffect, useState } from 'react'
import type { LiveTvChannel } from '../lib/types'

type LiveTvHeroProps = {
  channels: LiveTvChannel[]
  onPlay: (channel: LiveTvChannel) => void
  onDetails: (channel: LiveTvChannel) => void
}

export function LiveTvHero({ channels, onPlay, onDetails }: LiveTvHeroProps) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const active = channels.length ? channels[index % channels.length] : null

  useEffect(() => {
    if (paused || channels.length < 2) return
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % channels.length), 8000)
    return () => window.clearInterval(timer)
  }, [channels.length, paused])

  if (!active) return null
  const image = active.backdropUrl || active.logoUrl
  return (
    <section
      className="live-tv-hero"
      data-testid="live-tv-hero"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false)
      }}
    >
      {image && <img src={image} alt="" />}
      <div className="live-tv-hero__content">
        <span>LIVE TV · FEATURED</span>
        <h2>{active.name}</h2>
        <p>{[active.group, active.country, active.quality].filter(Boolean).join(' · ')}</p>
        <div>
          <button onClick={() => onPlay(active)}>Play channel</button>
          <button onClick={() => onDetails(active)}>Channel details</button>
        </div>
      </div>
      {channels.length > 1 && (
        <div className="live-tv-hero__pager" aria-label="Featured channels">
          {channels.map((channel, channelIndex) => (
            <button
              key={channel.id}
              className={channelIndex === index % channels.length ? 'active' : ''}
              aria-label={`Show ${channel.name}`}
              onClick={() => setIndex(channelIndex)}
            />
          ))}
        </div>
      )}
    </section>
  )
}
