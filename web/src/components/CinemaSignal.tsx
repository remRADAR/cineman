import { useEffect, useState } from 'react'

const LOGO = '/branding/ipman-logo-clean.svg'

export function CinemaSignalMark({ className = '' }: { className?: string }) {
  return (
    <span className={`cinema-signal-mark ${className}`} aria-label="iPMAN TV">
      <span className="cinema-signal-mark__halo" aria-hidden="true" />
      <img
        src={LOGO}
        alt=""
        aria-hidden="true"
        width={1500}
        height={512}
        className="cinema-signal-mark__image"
      />
      <span className="cinema-signal-mark__scan" aria-hidden="true" />
    </span>
  )
}

export function CinemaSignalPreloader() {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    let hideTimer: number | undefined
    const hide = () => {
      window.clearTimeout(hideTimer)
      hideTimer = window.setTimeout(() => setVisible(false), 420)
    }
    const safetyTimer = window.setTimeout(hide, 1800)
    if (document.readyState === 'complete') {
      hide()
    } else {
      window.addEventListener('load', hide, { once: true })
    }
    return () => {
      window.clearTimeout(safetyTimer)
      window.clearTimeout(hideTimer)
      window.removeEventListener('load', hide)
    }
  }, [])

  if (!visible) return null
  return (
    <div className="cinema-preloader" role="status" aria-label="Loading iPMAN TV">
      <div className="cinema-preloader__stage">
        <CinemaSignalMark className="cinema-preloader__logo" />
        <span className="cinema-preloader__caption">TUNING THE SIGNAL</span>
        <span className="cinema-preloader__track" aria-hidden="true"><span /></span>
      </div>
    </div>
  )
}
