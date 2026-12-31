import { nameInMarksWhole } from '../../api/labelSaid'
import { outOfReach } from '../connectTo/outOfReach'
import type { Obstacle } from '../connectTo/words'
import { someNames } from '../wrap/words'
import type { Side } from './map'

/**
 * Every sentence of the small map of a shape's neighbours, each written once: what stands over a side, on a
 * tile, on the tile of a shape outside the open diagram, behind "and 4 more" and in the one line the map folds to. Where a neighbour is that cannot be taken in
 * hand is said in the words of "Select a shape by its name…" (`outOfReach`): one set of words for it.
 */

/** What the map is called for a screen reader. */
export const MAP_LABEL = 'What comes in and what goes out'

const COMES_IN: Record<Side, string> = { in: 'Comes in', out: 'Goes out' }
const NOTHING: Record<Side, string> = { in: 'Nothing comes in', out: 'Nothing goes out' }
const OUTSIDE: Record<Side, string> = { in: 'From outside', out: 'To outside' }

/**
 * What stands over a side: how many neighbours it has ("Comes in · 4"); with none, that there is none, within
 * the open diagram where that is a diagram inside a shape ("Nothing goes out within “Inside CI”").
 */
export function sideHead(side: Side, neighbours: number, within: string | null): string {
  if (neighbours > 0) return `${COMES_IN[side]} · ${neighbours}`
  return within === null ? NOTHING[side] : `${NOTHING[side]} within ${nameInMarksWhole(within)}`
}

/** The shapes outside the open diagram that lead to the shape, or that it leads to, in the one line the map folds to: "From outside: Source control". */
export function outsideWords(side: Side, names: readonly string[]): string {
  return `${OUTSIDE[side]}: ${someNames(names).text}`
}

/** The line over the tiles of the shapes outside the open diagram on a side, with how many those shapes are: "From outside · 1". */
export const outsideHead = (side: Side, shapes: number): string => `${OUTSIDE[side]} · ${shapes}`

/** What that line is called where it is a button, because some of those shapes have no tile: a press lists them all. */
export function outsideAllLabel(side: Side, shapes: number): string {
  return `${side === 'in' ? `${shapes} shapes outside lead here` : `This leads to ${shapes} shapes outside`}. Show them all.`
}

/**
 * The small line of the tile of a shape outside the open diagram. It BEGINS "outside", so that nobody takes the
 * tile for a shape of this diagram: "outside · failed", "outside · 2 connectors", else "outside, in “AI software
 * factory”"; and it ends "· not shown" where the shape's layer is hidden in the diagram above.
 * @param says what its connector says, or how many connectors they are; '' where it says nothing
 * @param above the name of the diagram above
 * @param shown the shape's layer is shown in the diagram above
 */
export function outsideSmall(says: string, above: string, shown: boolean): string {
  const line = says === '' ? `outside, in ${nameInMarksWhole(above)}` : `outside · ${says}`
  return shown ? line : `${line} · not shown`
}

/**
 * What the tile of a shape outside the open diagram is called, and what its tooltip says: "Source control,
 * outside this diagram, in “AI software factory”. Leave and go to it."
 * @param goes a press leaves the diagram for the shape: it promises no going where none does
 */
export function outsideLabel(name: string, above: string, goes: boolean): string {
  const where = `${name}, outside this diagram, in ${nameInMarksWhole(above)}.`
  return goes ? `${where} Leave and go to it.` : where
}

/** "N not shown", for what stands behind a row or the one line; nothing where every one is shown. */
const notShownWords = (notShown: number): string[] => (notShown > 0 ? [`${notShown} not shown`] : [])

/** The row behind which the neighbours stand that have no row of their own: "and 4 more · 3 not shown". */
export function moreWords(more: number, notShown: number): string {
  return [`and ${more} more`, ...notShownWords(notShown)].join(' · ')
}

/** One side in the one line the map folds to: "4 come in", "1 goes out"; with no neighbour, what leads there from outside; else nothing. */
function sideFolded(side: Side, neighbours: number, outside: readonly string[]): string[] {
  if (neighbours > 0) return [side === 'in' ? `${neighbours} ${neighbours === 1 ? 'comes' : 'come'} in` : `${neighbours} ${neighbours === 1 ? 'goes' : 'go'} out`]
  return outside.length > 0 ? [outsideWords(side, outside)] : []
}

/**
 * The one line the map folds to: "4 come in · 7 go out", "1 comes in · 7 go out · 4 not shown".
 * @param neighbours how many neighbours each side has
 * @param outside the names of the shapes outside the open diagram, by side
 * @param notShown how many neighbours are not on the stage
 */
export function foldWords(neighbours: Record<Side, number>, outside: Record<Side, readonly string[]>, notShown: number): string {
  return [...sideFolded('in', neighbours.in, outside.in), ...sideFolded('out', neighbours.out, outside.out), ...notShownWords(notShown)].join(' · ')
}

/**
 * What a tile is called for a screen reader, whole: "Reviewer, gave up, on the layer “People”. Go to it."
 * @param said what its line says, each thing
 * @param layer its layer's name where it stands on another layer than the shape; null on the shape's own
 * @param pressed the tile is a button: a press goes to the neighbour
 */
export function tileLabel(name: string, said: readonly string[], layer: string | null, pressed: boolean): string {
  const all = [name, ...said, ...(layer === null ? [] : [`on the layer ${nameInMarksWhole(layer)}`])].join(', ')
  return pressed ? `${all}. Go to it.` : `${all}.`
}

/** Where a press on the tile of a neighbour that cannot be taken in hand goes to it: one that is not on the stage is shown first, one that cannot be worked on is looked at. */
const BARRED_PRESS: Record<Obstacle, string> = { hidden: 'Show its layer and go to it.', away: 'Show it and go to it.', locked: 'Look at it.', dimmed: 'Look at it.', faded: 'Look at it.' }

/**
 * What the tile of a neighbour that cannot be taken in hand is called: where it is, and what a press does where
 * a press `goes` to it. "Reviewer is on the hidden layer “People”. Show its layer and go to it." It promises no
 * step where the tile is to read, and where no step shows the neighbour (./shows.ts): a press then says why.
 */
export function barredLabel(obstacle: Obstacle, name: string, layer: string, goes: boolean): string {
  const where = `${outOfReach(obstacle, name, layer).why}.`
  return goes ? `${where} ${BARRED_PRESS[obstacle]}` : where
}

/** The map's first row in a card a hop arrived at: the way back to the shape that was left. */
export const backWords = (name: string): string => `Back to ${name}`

/**
 * Where a neighbour is that cannot be taken in hand, for its tile's small line: its layer's name, beside the
 * Layers pane's icon, where that layer is hidden or locked and has a name; else the row of "Select a shape by
 * its name…" ("On a dimmed layer", "Not showing now").
 */
export function whereWords(obstacle: Obstacle, layer: string): { icon: 'hidden' | 'locked' | null; words: string } {
  if ((obstacle === 'hidden' || obstacle === 'locked') && layer !== '') return { icon: obstacle, words: layer }
  return { icon: null, words: outOfReach(obstacle, '', layer).row }
}

/** What the two ends of a connector are called on its card, for a screen reader. */
export const ENDS_LABEL = 'The two shapes it joins'

/** How the keys' card begins the keys' way to a neighbour: the command and the list's key follow it. */
export const KEYS_WAY = 'To go to one'
