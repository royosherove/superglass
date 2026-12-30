/** The words of "Add a legend of the lines" and of "Add a legend of the colours…" (./legendOfLines.ts): each stands here once, where a browser case reads it too. */

export const LEGEND_COMMAND = 'insert.legend'
export const LEGEND_TITLE = 'Add a legend of the lines'

/** The second line of the row: what a press does where no legend stands, and where one does. */
export const LEGEND_HINT = {
  first: 'A zone with a sample and a few words for each kind of line',
  again: 'Makes the legend anew in its place, from the lines as they are now',
}

export const COLOURS_COMMAND = 'insert.legendOfColours'
export const COLOURS_TITLE = 'Add a legend of the colours…'

/** The second line of the row of the colours, where no legend stands and where one does. */
export const COLOURS_HINT = {
  first: 'You say what each colour means',
  again: 'Change what the legend says of each colour',
}

/** Why the row of the colours is greyed. */
export const NO_FILL_TO_LIST = 'The diagram has no shapes yet'

/** Why the row is greyed: the open diagram has no connector, or none but the bands of a Sankey. */
export const NO_LINE_TO_LIST = {
  none: 'The diagram has no connectors yet',
  bands: 'The bands of a Sankey are not listed: draw a connector first',
}

const counted = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`

/** A legend as it was laid: its colours, where it says any, its rows of lines, and the kinds of line that it has no row for. */
export interface LegendCounts {
  colours?: number
  rows: number
  unlisted: number
}

/** What went and what stayed as a legend was made anew: the shapes of the old one that a person had changed, and what ended at a shape that went. */
export interface LegendLeft {
  stay: number
  connectorsGone: number
  loopsGone: number
}

const linesSaid = ({ rows, unlisted }: LegendCounts, one: string): string => `${counted(rows, one)}${unlisted > 0 ? `, ${counted(unlisted, 'kind')} not listed` : ''}`
const rowsSaid = (laid: LegendCounts): string => {
  if (!laid.colours) return linesSaid(laid, 'row')
  return `${counted(laid.colours, 'colour')}${laid.rows > 0 ? `, ${linesSaid(laid, 'line style')}` : ''}`
}

/** What is said once a first legend stands. */
export const legendAdded = (laid: LegendCounts): string => `Legend added: ${rowsSaid(laid)}. Run the command again after you ${laid.colours ? 'change colours' : 'restyle lines'}.`

/** What is said once the legend that stood was made anew. */
export function legendMadeAnew(laid: LegendCounts, left: LegendLeft): string {
  const stay = left.stay > 0 ? ` ${left.stay} changed ${left.stay === 1 ? 'shape stays' : 'shapes stay'}.` : ''
  const gone = [left.connectorsGone > 0 ? counted(left.connectorsGone, 'connector') : '', left.loopsGone > 0 ? counted(left.loopsGone, 'loop') : ''].filter(Boolean)
  // Beside colours the sentence has no room for both what is not listed and what went.
  const unlisted = laid.colours && (stay || gone.length > 0) ? 0 : laid.unlisted
  return `Legend made anew: ${rowsSaid({ ...laid, unlisted })}.${stay}${gone.length > 0 ? ` ${gone.join(', ')} went with it.` : ''}`
}

/** Why no legend was laid where the row was not greyed. */
export const LEGEND_REFUSED = {
  full: 'The drawing holds as many shapes as it may. Remove some shapes, then add the legend.',
  edge: 'The legend would reach past the edge of the canvas. Move what stands there up and to the left first.',
  other: 'The legend could not be added. Nothing was changed.',
}
