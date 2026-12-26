import type { ReactNode } from 'react'
import type { ArrowHead, DashStyle, EdgeRouting } from '../../model/types'

/**
 * Small pictures for choices that are easier to see than to read: line styles, connector
 * routings and arrowheads. Drawn on lucide's 24 × 24 grid with the same stroke settings,
 * so they sit next to lucide icons (and inside the kit's icon slot) without looking foreign.
 */

function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

/* ------------------------------------------------------------------- zones */

/**
 * Corner brackets as the frame of a zone: four right angles with the sides open between them, as wide as the
 * lines of the dashes beside it, each arm long enough to read as a corner at the 16 px of a button.
 */
export function BracketsGlyph() {
  return (
    <Glyph>
      <path d="M3 10V5h5" />
      <path d="M16 5h5v5" />
      <path d="M21 14v5h-5" />
      <path d="M8 19H3v-5" />
    </Glyph>
  )
}

/* -------------------------------------------------------------- connectors */

export function DashGlyph({ dash }: { dash: DashStyle }) {
  return (
    <Glyph>
      {dash === 'dotted' ? (
        // Four round dots, each 2 px across at the 16 px a button draws its picture: dots as thin as the line
        // (1.3 px there) are specks beside the dashes, and this is the face of a button and of a picker.
        <path d="M3 12h18.1" strokeWidth="3" strokeDasharray="0.01 6" />
      ) : (
        <path d="M3 12h18" strokeDasharray={dash === 'dashed' ? '4.2 3.7' : undefined} />
      )}
    </Glyph>
  )
}

/** One corner of a shape, round as an arc or cut straight as a chord: wide enough for the two to lie nearly 3 px apart at the 16 px of a button. */
export function CornerGlyph({ cut = false }: { cut?: boolean }) {
  return (
    <Glyph>
      <path d={cut ? 'M3 21v-4L17 3h4' : 'M3 21v-4A14 14 0 0 1 17 3h4'} />
    </Glyph>
  )
}

/** A line of that width, among the widths the bar offers: thin enough and thick enough to be told apart at 16 px. */
export function WidthGlyph({ width }: { width: number }) {
  return (
    <Glyph>
      <path d="M3.5 12h17" strokeWidth={Math.min(9, Math.max(1, width * 1.4 - 0.6))} strokeLinecap="butt" />
    </Glyph>
  )
}

export function RoutingGlyph({ routing }: { routing: EdgeRouting }) {
  return (
    <Glyph>
      {routing === 'straight' && <path d="M4 19 20 5" />}
      {routing === 'orthogonal' && <path d="M4 19h8V5h8" />}
      {routing === 'curved' && <path d="M4 19c9 0 7-14 16-14" />}
    </Glyph>
  )
}

/**
 * A line with one kind of head on it. `at` says which end of the connector the head is for,
 * so the picture points the way the real head will.
 */
export function HeadGlyph({ head, at }: { head: ArrowHead; at: 'start' | 'end' }) {
  const flip = at === 'start' ? 'translate(24 0) scale(-1 1)' : undefined
  return (
    <Glyph>
      <g transform={flip}>
        <path d={head === 'dot' ? 'M3 12h11' : 'M3 12h17'} />
        {head === 'arrow' && <path d="m14 6 6 6-6 6" />}
        {head === 'dot' && <circle cx="17" cy="12" r="3" fill="currentColor" />}
        {head === 'bar' && <path d="M20 6v12" />}
      </g>
    </Glyph>
  )
}

/**
 * One line with an arrowhead at each end. Its heads are a little smaller than the one of `HeadGlyph`, so that at
 * the 16 px of a button the line between them is still a line and the picture is not taken for a diamond.
 */
export function BothEndsGlyph() {
  return (
    <Glyph>
      <path d="M3 12h18" />
      <path d="m16.5 7.5 4.5 4.5-4.5 4.5" />
      <path d="m7.5 7.5-4.5 4.5 4.5 4.5" />
    </Glyph>
  )
}

/* ---------------------------------------------------------- diagram inside */

/**
 * The mark of a diagram inside a shape: two sheets stacked on one another, the upper one whole and the edge of
 * the lower one showing under it. It is the mark on the badge such a shape wears on the stage
 * (scene/nodes/badgeGeometry.ts draws that one as solid pieces), so the buttons about the diagram and the badge
 * read as the same thing. Every button and menu entry about that diagram uses this one picture.
 */
export function DiagramGlyph() {
  return (
    <Glyph>
      <path d="M12 5 3 9.5l9 4.5 9-4.5L12 5Z" />
      <path d="m3 14.5 9 4.5 9-4.5" />
    </Glyph>
  )
}

/* ------------------------------------------------------------------ layers */

/** A layer's colour as a small tile, matching its chip in the layers panel. */
export function LayerGlyph({ color }: { color: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="5" width="14" height="14" rx="3.5" fill={color} stroke="none" />
    </svg>
  )
}
