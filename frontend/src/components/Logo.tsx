import { useId } from 'react'

/** Brand mark: three rising bars (results) with a graduation cap on the tallest (placed students). */
export function LogoMark({ size = 36 }: { size?: number }) {
  const g = useId()
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f8c94f" />
          <stop offset="1" stopColor="#df970a" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${g})`} />
      <rect className="lm-bar" x="8.5" y="24" width="5.6" height="8.5" rx="1.6" fill="#121212" />
      <rect className="lm-bar" x="17" y="19" width="5.6" height="13.5" rx="1.6" fill="#121212" />
      <rect className="lm-bar" x="25.5" y="14.5" width="5.6" height="18" rx="1.6" fill="#121212" />
      <path d="M21.9 10 L28.3 7 L34.7 10 L28.3 13 Z" fill="#121212" />
      <path d="M33.2 10.8 V14.2" stroke="#121212" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

export function Logo({ size = 36, sub }: { size?: number; sub?: string }) {
  return (
    <span className="logo">
      <LogoMark size={size} />
      <span className="logo-text">
        <b>Placement<span>Analytics</span></b>
        {sub && <small>{sub}</small>}
      </span>
    </span>
  )
}
