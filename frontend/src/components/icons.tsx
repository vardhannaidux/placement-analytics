// 20px line icons drawn for the sidebar (stroke follows currentColor).
const P: Record<string, string> = {
  briefing: 'M3 3h6v8H3zM11 3h6v5h-6zM11 10h6v7h-6zM3 13h6v4H3z',
  cohorts: 'M4 17V9M8 17V5M12 17v-6M16 17V7M2.5 17.5h15',
  evidence: 'M8.5 14a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM12.5 12.5 17 17',
  outlook: 'M3 14l4.5-4.5 3 3L17 6M12.5 6H17v4.5',
  reports: 'M5 2.5h7l3.5 3.5v11.5H5zM12 2.5V6h3.5M7.5 10h5M7.5 13h5',
  support: 'M7 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 17c0-2.8 2-4.5 4.5-4.5s4.5 1.7 4.5 4.5M13.5 9.5a2.5 2.5 0 1 0 0-5M14.5 12.6c1.9.4 3 1.9 3 4.4',
  students: 'M2.5 4.5h15v11h-15zM7 10a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 7 10zM4.5 13.2c.4-1.3 1.3-2 2.5-2s2.1.7 2.5 2M11.5 8h3.5M11.5 11h3.5',
  intake: 'M10 13V3.5M6 7.5l4-4 4 4M3.5 13v3.5h13V13',
  controls: 'M10 2.5 16 5v4.5c0 4-2.6 6.6-6 8-3.4-1.4-6-4-6-8V5zM7.3 10l2 2 3.6-3.8',
  feedback: 'M3 4h14v9.5H8.5L5 16.5v-3H3z',
  mystatus: 'M10 9.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM3.5 17.5c.6-3.4 3.2-5.3 6.5-5.3s5.9 1.9 6.5 5.3',
  about: 'M10 17.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM10 9v5M10 6.2v.1',
  sun: 'M10 13.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6 16 16M4 16l1.4-1.4M14.6 5.4 16 4',
  moon: 'M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7z',
  monitor: 'M2.5 3.5h15v10h-15zM7 17h6M10 13.5V17',
  search: 'M8.5 14a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM12.5 12.5 17 17',
  logout: 'M8 3.5H3.5v13H8M12.5 6.5 16 10l-3.5 3.5M7.5 10H16',
}
export function Icon({ name, size = 18 }: { name: keyof typeof P | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      <path d={P[name] ?? P.briefing} />
    </svg>
  )
}
