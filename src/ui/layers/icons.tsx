import type { ReactNode } from 'react'

/**
 * Glyphs lucide does not have: a layer sheet with a plus on the side where the new layer will go.
 * Drawn like lucide's (24px grid, round 2px strokes in the text colour), so the kit sizes them like any icon.
 */
function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

/**
 * The arrow on the mark of a cut edge of the list, pointing to the rows that are out of sight. It is flat and
 * no bigger than its own strokes (14 by 6px), so that it sits wholly on the solid part of the mark, at the
 * edge itself, and never among the letters of a row (layers.css, `.layers__edge`).
 */
export function EdgeArrow({ up = false }: { up?: boolean }) {
  return (
    <svg
      viewBox="0 0 14 6"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={up ? 'M2.5 4.5 7 1.5l4.5 3' : 'M2.5 1.5 7 4.5l4.5-3'} />
    </svg>
  )
}

export function AddLayerAboveIcon() {
  return (
    <Glyph>
      <path d="M3 16.5 12 12l9 4.5-9 4.5z" />
      <path d="M12 3v6" />
      <path d="M9 6h6" />
    </Glyph>
  )
}

export function AddLayerBelowIcon() {
  return (
    <Glyph>
      <path d="M3 7.5 12 3l9 4.5-9 4.5z" />
      <path d="M12 15v6" />
      <path d="M9 18h6" />
    </Glyph>
  )
}
