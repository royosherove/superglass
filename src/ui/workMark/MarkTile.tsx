import { createElement } from 'react'
import { inkFor } from '../../model/colors'
import type { MarkForm, WorkMark } from '../../model/types'
import { markNodes } from '../../scene/factory/marks'
import { DIAMOND_REACH, GLYPH_HALF, TILE_CORNER, TILE_GLYPH_HALF, TRIANGLE_HALF_BASE, TRIANGLE_MIDDLE_DOWN } from '../../workMark/forms'

/** How far the picture reaches from its middle, in half-sizes of a tile: the diamond and the triangle stand past the tile's square. */
const REACH = 1.2
/** How wide and how high the picture is on the page, in px: a tile of about 13 px with the room round it. */
const SIZE = 16
/** A glyph is drawn on a grid of 24, from its middle 12 each way. */
const GLYPH_GRID_HALF = 12

/** The outline of a tile in the form its mark gives it, round the middle of the picture (y downward, as a page has it). */
function Outline({ form }: { form: MarkForm | undefined }) {
  switch (form) {
    case 'dot':
      return <circle r={1} />
    case 'diamond':
      return <polygon points={`0,${-DIAMOND_REACH} ${DIAMOND_REACH},0 0,${DIAMOND_REACH} ${-DIAMOND_REACH},0`} />
    case 'triangle':
      return <polygon points={`0,-1 ${TRIANGLE_HALF_BASE},1 ${-TRIANGLE_HALF_BASE},1`} />
    default:
      return <rect x={-1} y={-1} width={2} height={2} rx={TILE_CORNER} />
  }
}

/** A small ring in the colour of the words beside it, as large as a tile: it stands before a line that has no colour of its own. */
export function RingTile() {
  return (
    <svg width={SIZE} height={SIZE} viewBox={`${-REACH} ${-REACH} ${2 * REACH} ${2 * REACH}`} aria-hidden="true" style={{ flex: 'none' }}>
      <circle r={0.78} fill="none" stroke="currentColor" strokeWidth={0.3} />
    </svg>
  )
}

/**
 * A marked tile as the stage draws it (scene/factory/itemMeshes.ts), small, for the page: the mark's colour in
 * its form, with its glyph where it has one. In the legend it stands before "from" and the shape's name; in the
 * row of the properties it shows what each form is.
 */
export function MarkTile({ mark }: { mark: WorkMark }) {
  const glyph = mark.glyph === undefined ? null : markNodes(mark.glyph)
  const half = mark.form === undefined ? TILE_GLYPH_HALF : GLYPH_HALF[mark.form]
  const down = mark.form === 'triangle' ? TRIANGLE_MIDDLE_DOWN : 0
  return (
    <svg width={SIZE} height={SIZE} viewBox={`${-REACH} ${-REACH} ${2 * REACH} ${2 * REACH}`} aria-hidden="true" style={{ flex: 'none' }}>
      {/* A hairline in the text's colour round the form, as the legend's own tiles have: a style, since an attribute reads no token. */}
      <g fill={mark.color} style={{ stroke: 'color-mix(in srgb, var(--text) 30%, transparent)' }} strokeWidth={0.12}>
        <Outline form={mark.form} />
      </g>
      {glyph && (
        <g
          transform={`translate(0 ${down}) scale(${half / GLYPH_GRID_HALF}) translate(${-GLYPH_GRID_HALF} ${-GLYPH_GRID_HALF})`}
          fill="none"
          stroke={inkFor(mark.color)}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {glyph.map(([tag, attrs], index) => createElement(tag, { ...attrs, key: index }))}
        </g>
      )}
    </svg>
  )
}
