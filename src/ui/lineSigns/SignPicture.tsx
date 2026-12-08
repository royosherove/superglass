import { createElement } from 'react'
import type { CSSProperties } from 'react'
import { outcomeSign } from '../../factory/words/lineSigns'
import type { OutcomeSign } from '../../factory/words/lineSigns'
import { GLYPH_GRID } from '../../glyphs'
import { TONE_COLORS } from '../../model/factory'
import type { Color } from '../../model/types'
import { tintOn } from '../../scene/edges/tint'
import { drawnMark } from '../../scene/factory/marks'
import { DRAWING_SHARE, DRAWING_STROKE, RING_LINE } from '../../scene/factory/signRules'
import './lineSigns.css'

/** Beside the words of a row (a list, a button) an icon is this many pixels across: the place an icon has there. */
const BESIDE_WORDS = 16

/**
 * A page of the dark theme and one of the light theme, as the one rule of a tone's colour (`tintOn`) asks of the
 * ground it is drawn on: only whether it is dark. The themes' own surfaces are the sheet's (tokens.css).
 */
const DARK_PAGE: Color = '#000000'
const LIGHT_PAGE: Color = '#ffffff'

/**
 * The icon a connector wears on the stage for the outcome it is taken for ("When: it ends as failed": a cross in
 * a ring), drawn on a page: in the list of "When" and on the bar's button, so that choosing a way shows the icon
 * its line will wear. Which drawing an outcome has is asked of the one table (`outcomeSign`).
 */
export function SignPicture({ outcome, size }: { outcome: string; size?: number }) {
  return <RingPicture {...outcomeSign(outcome)} size={size} />
}

/**
 * A ring of the stage with its drawing inside, drawn on a page: an outcome's (`SignPicture`), and the kind of
 * logic a loop says, in the list that offers it. THE ONE drawing of such a ring on a page.
 *
 * It is the stage's ring by its numbers and by its drawing: the ring's line, the share of the ring the drawing
 * takes and the drawing's stroke are the stage's own (signRules.ts); a drawing nobody has is the plain dot, as on
 * the stage. Its colour is the tone's, deepened on a light page as on a light canvas; a plain one is in the
 * page's ink (lineSigns.css picks by the theme). The words beside it say what it means, so it is hidden from a
 * screen reader.
 */
export function RingPicture({ glyph, tone, size = BESIDE_WORDS }: OutcomeSign & { size?: number }) {
  const drawing = size * DRAWING_SHARE
  const inks = tone === 'plain' ? undefined : ({ '--line-sign-on-dark': tintOn(TONE_COLORS[tone], DARK_PAGE), '--line-sign-on-light': tintOn(TONE_COLORS[tone], LIGHT_PAGE) } as CSSProperties)
  return (
    <svg className="line-sign" data-drawing={glyph} width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" style={inks} aria-hidden="true">
      {/* Each part says its own stroke: a slot of the kit sets one on the picture it holds. */}
      <circle cx={size / 2} cy={size / 2} r={(size - RING_LINE) / 2} strokeWidth={RING_LINE} />
      <svg x={(size - drawing) / 2} y={(size - drawing) / 2} width={drawing} height={drawing} viewBox={`0 0 ${GLYPH_GRID} ${GLYPH_GRID}`} strokeWidth={DRAWING_STROKE}>
        {drawnMark(glyph).map(([tag, attrs], index) => createElement(tag, { ...attrs, key: index }))}
      </svg>
    </svg>
  )
}
