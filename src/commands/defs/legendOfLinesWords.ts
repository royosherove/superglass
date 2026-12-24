/** The words of "Add a legend of the lines" (./legendOfLines.ts): each stands here once, where a browser case reads it too. */

export const LEGEND_COMMAND = 'insert.legend'
export const LEGEND_TITLE = 'Add a legend of the lines'

/** The second line of the row: what a press does where no legend stands, and where one does. */
export const LEGEND_HINT = {
  first: 'A zone with a sample and a few words for each kind of line',
  again: 'Makes the legend anew in its place, from the lines as they are now',
}

/** Why the row is greyed: the open diagram has no connector, or none but the bands of a Sankey. */
export const NO_LINE_TO_LIST = {
  none: 'The diagram has no connectors yet',
  bands: 'The bands of a Sankey are not listed: draw a connector first',
}

const counted = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`

/** A legend as it was laid: its rows, and the kinds of line that it has no row for. */
export interface LegendCounts {
  rows: number
  unlisted: number
}

/** What went and what stayed as a legend was made anew: the shapes of the old one that a person had changed, and what ended at a shape that went. */
export interface LegendLeft {
  stay: number
  connectorsGone: number
  loopsGone: number
}

const rowsSaid = ({ rows, unlisted }: LegendCounts): string => `${counted(rows, 'row')}${unlisted > 0 ? `, ${counted(unlisted, 'kind')} not listed` : ''}`

/** What is said once a first legend stands. */
export const legendAdded = (laid: LegendCounts): string => `Legend added: ${rowsSaid(laid)}. Run the command again after you restyle lines.`

/** What is said once the legend that stood was made anew. */
export function legendMadeAnew(laid: LegendCounts, left: LegendLeft): string {
  const stay = left.stay > 0 ? ` ${left.stay} changed ${left.stay === 1 ? 'shape stays' : 'shapes stay'}.` : ''
  const gone = [left.connectorsGone > 0 ? counted(left.connectorsGone, 'connector') : '', left.loopsGone > 0 ? counted(left.loopsGone, 'loop') : ''].filter(Boolean)
  return `Legend made anew: ${rowsSaid(laid)}.${stay}${gone.length > 0 ? ` ${gone.join(', ')} went with it.` : ''}`
}

/** Why no legend was laid where the row was not greyed. */
export const LEGEND_REFUSED = {
  full: 'The drawing holds as many shapes as it may. Remove some shapes, then add the legend.',
  edge: 'The legend would reach past the edge of the canvas. Move what stands there up and to the left first.',
  other: 'The legend could not be added. Nothing was changed.',
}
