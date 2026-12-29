import React from 'react'

// one consistent line-icon set (24px grid, 2px stroke)
const I = ({ d, size = 22, fill = 'none', sw = 2, children, ...rest }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill={fill} stroke="currentColor" strokeWidth={sw}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>{d ? <path d={d} /> : children}</svg>
)
export const IconSearch = (p) => <I {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></I>
export const IconSliders = (p) => <I {...p}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></I>
export const IconPin = (p) => <I {...p}><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></I>
export const IconHeart = ({ on, ...p }) => <I fill={on ? 'currentColor' : 'none'} {...p} d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.8 4.5 7 4.5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.2 0 5.4 3.1 4.2 6.6-1.7 4.8-9.2 9.4-9.2 9.4Z" />
export const IconStar = (p) => <I fill="currentColor" sw={0} {...p} d="m12 2.8 2.8 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.1l-5.7 3 1.2-6.3L2.9 9.4l6.3-.8L12 2.8Z" />
export const IconBack = (p) => <I {...p} d="M15 5 8 12l7 7" />
export const IconShare = (p) => <I {...p}><path d="M12 3v12M7 8l5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></I>
export const IconMap = (p) => <I {...p}><path d="M9 4 3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5L9 4Z" /><path d="M9 4v13.5M15 6.5V20" /></I>
export const IconList = (p) => <I {...p} d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
export const IconCompass = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" /></I>
export const IconPen = (p) => <I {...p} d="M4 20h4L19 9l-4-4L4 16v4ZM14 6l4 4" />
export const IconUser = (p) => <I {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></I>
export const IconShield = (p) => <I {...p}><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6L12 3Z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></I>
export const IconChevron = (p) => <I {...p} d="m9 5 7 7-7 7" />
export const IconX = (p) => <I {...p} d="M6 6l12 12M18 6 6 18" />
export const IconCheck = (p) => <I {...p} d="m5 12.5 4.5 4.5L19 7" />
export const IconBed = (p) => <I {...p}><path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5" /><circle cx="7" cy="11" r="1.6" /></I>
export const IconRupee = (p) => <I {...p} d="M7 5h10M7 9h10M10 5c3 0 5 1.6 5 4s-2 4-5 4H8l7 7" />
export const IconPlate = (p) => <I {...p}><circle cx="12" cy="12" r="6" /><path d="M3 4v6a2 2 0 0 0 2 2V20M21 4c-1.5 0-2.5 2-2.5 5s1 3 2.5 3v8" /></I>
export const IconPeople = (p) => <I {...p}><circle cx="9" cy="8" r="3.2" /><path d="M3 20c.8-3.4 3.2-5.2 6-5.2s5.2 1.8 6 5.2" /><path d="M16 4.8a3.2 3.2 0 0 1 0 6.4M17.5 14.9c1.8.5 3 2 3.5 4.1" /></I>
export const IconBuilding = (p) => <I {...p}><path d="M4 21V5l8-2v18M12 8l8 2v11M3 21h18M7.5 8h1M7.5 12h1M7.5 16h1M15.5 13h1M15.5 17h1" /></I>
export const IconPlus = (p) => <I {...p} d="M12 5v14M5 12h14" />
export const IconDirections = (p) => <I {...p}><path d="M12 2.5 21.5 12 12 21.5 2.5 12 12 2.5Z" /><path d="M9.5 14v-2.5a1 1 0 0 1 1-1H15M13 8.5l2 2-2 2" /></I>
export const IconLogout = (p) => <I {...p} d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" />
export const IconDownload = (p) => <I {...p} d="M12 4v11M7 10l5 5 5-5M5 20h14" />
export const IconInfo = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5h.01" /></I>
