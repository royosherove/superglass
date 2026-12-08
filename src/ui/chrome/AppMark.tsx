import { NAME } from '../../name.mjs'

/**
 * The Superglass mark: a stack of sheets seen at an angle, the top one lit (the same glyph as public/favicon.svg).
 * Drawn with theme tokens instead of the favicon's fixed colours so it sits right on both themes.
 */
export function AppMark() {
  return (
    <span className="chrome-mark" role="img" aria-label={NAME.display}>
      <svg viewBox="6 8 52 52" width="22" height="22" fill="none" strokeLinejoin="round" strokeWidth="3" aria-hidden="true">
        <path className="chrome-mark__sheet" d="M32 40 10 30l22-10 22 10z" />
        <path className="chrome-mark__top" d="M32 32 10 22l22-10 22 10z" />
        <path className="chrome-mark__edge" d="M10 38l22 10 22-10" strokeLinecap="round" />
        <path className="chrome-mark__edge chrome-mark__edge--far" d="M10 46l22 10 22-10" strokeLinecap="round" />
      </svg>
    </span>
  )
}
