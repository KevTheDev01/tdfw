import type { ReactNode } from 'react'

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  )
}

export const Bell = () => (
  <Icon>
    <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" />
    <path d="M10 20a2 2 0 0 0 4 0" />
  </Icon>
)

export const Clock = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Icon>
)

export const Person = () => (
  <Icon>
    <circle cx="12" cy="8" r="3.8" />
    <path d="M4.5 20.5c1.4-3.8 4.2-5.6 7.5-5.6s6.1 1.8 7.5 5.6" />
  </Icon>
)

export const Sliders = () => (
  <Icon>
    <path d="M4 7h8.5M17.5 7H20M4 17h2.5M11.5 17H20" />
    <circle cx="15" cy="7" r="2.3" />
    <circle cx="9" cy="17" r="2.3" />
  </Icon>
)

export const Back = () => (
  <Icon>
    <path d="M14.5 6 8.5 12l6 6" />
  </Icon>
)

export const Forward = () => (
  <Icon>
    <path d="m9.5 6 6 6-6 6" />
  </Icon>
)

export const Reload = () => (
  <Icon>
    <path d="M19 12a7 7 0 1 1-2.05-4.95" />
    <path d="M19 4.5v4h-4" />
  </Icon>
)

export const Home = () => (
  <Icon>
    <path d="M4.5 11 12 4.5l7.5 6.5" />
    <path d="M6.5 9.5V19.5h11V9.5" />
  </Icon>
)

export const External = () => (
  <Icon>
    <path d="M13.5 4.5h6v6M19.5 4.5l-8 8" />
    <path d="M17.5 13.5v6h-13v-13h6" />
  </Icon>
)

export const Star = () => (
  <Icon>
    <path d="m12 4.5 2.3 4.7 5.2.7-3.8 3.6.9 5.1-4.6-2.4-4.6 2.4.9-5.1-3.8-3.6 5.2-.7Z" />
  </Icon>
)

export const Notepad = () => (
  <Icon>
    <path d="M6.5 4.5h11v15h-11Z" />
    <path d="M9.5 9h5M9.5 12h5M9.5 15h3" />
  </Icon>
)

export const Search = () => (
  <Icon>
    <circle cx="11" cy="11" r="6" />
    <path d="m15.5 15.5 4 4" />
  </Icon>
)

export const Crosshair = () => (
  <Icon>
    <circle cx="12" cy="12" r="7.5" />
    <path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5" />
  </Icon>
)

export const Globe = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.3 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.3-3.5-8.5s1.1-6.1 3.5-8.5" />
  </Icon>
)

export const Toolbox = () => (
  <Icon>
    <rect x="3.5" y="8" width="17" height="11.5" />
    <path d="M9 8V5.5h6V8M3.5 13h17M10.5 13v2h3v-2" />
  </Icon>
)

export const Flag = () => (
  <Icon>
    <path d="M5.5 21V4M5.5 4.5h11l-2.2 4 2.2 4h-11" />
  </Icon>
)

export const Building = () => (
  <Icon>
    <path d="M4.5 20.5V5.5l8-2v17M12.5 9.5h7v11M3 20.5h18M7.5 8.5h2M7.5 12h2M7.5 15.5h2M15 13h2M15 16.5h2" />
  </Icon>
)

export const Chat = () => (
  <Icon>
    <path d="M4 5.5h16v10.5H10l-4.5 3.5V16H4z" />
    <path d="M8 9.5h8M8 12.5h5" />
  </Icon>
)

export const Puzzle = () => (
  <Icon>
    <path d="M5 7.5h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4h-4a2 2 0 1 0-4 0H5v-4a2 2 0 1 0 0-4z" />
  </Icon>
)

export const Sun = () => (
  <Icon>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
  </Icon>
)

export const Moon = () => (
  <Icon>
    <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />
  </Icon>
)
