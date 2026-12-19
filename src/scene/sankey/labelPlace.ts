import { sankeyLaid } from '../../geometry/sankeyLaid'
import { boxAround, nodeTopY } from '../../model/geometry'
import type { Box3 } from '../../model/geometry'
import { amountSaid, sankeysOf } from '../../model/sankey'
import { SANKEY_PICTURE, sankeyStyleOf } from '../../model/sankeyStyle'
import type { ArchDocument, ID } from '../../model/types'
import { lineWidth } from '../names/nameRules'
import { displayText } from '../nodes/labelText'

/**
 * Where the words beside the bars of a Sankey lie: for each bar its name over its amount, or both in one line
 * where the bar is too short for two.
 *
 * THE SIDE IS THE COLUMN'S: left of a bar of the first column, right of every other bar. In a column between
 * the first and the last the bands run under the words, so there they lie on a pale plate.
 *
 * IN A STYLE THAT SAYS SO THE WORDS LIE JUST PAST AN OPEN END: left of a bar that no band comes to, in whatever
 * column it stands, and right of every other. They lie on a plate only where bands of their own bar run under
 * them: right of a bar from which bands go on.
 *
 * THE ROOM OF A CROWDED COLUMN GOES TO THE LARGEST AMOUNTS FIRST, two of one amount in the order made: words
 * that would lie over words that stand do not fit, and are drawn only while their bar is pointed at or picked.
 *
 * A BAR THAT STANDS BY HAND TAKES NO ROOM FROM A BAR THAT IS LAID: the words of the bars as they are laid are
 * given their room first, and stay where they stood whatever a hand moved. The words of a bar by hand keep the
 * side of its column and go with the bar; they fit where they lie over no words that stand, of any column,
 * and over no other bar of the Sankey.
 *
 * The words lie level at the height of the top of their bar, in the same place in the flat and in the tilted
 * view: so no bar stands between them and whoever looks from above. A bar on a layer that is not shown has none.
 */

const { size: SIZE, line: LINE, twoLinesFrom: TWO_LINES_FROM, cutAt: CUT_AT } = SANKEY_PICTURE.words

/** What ends a name that is cut. */
const CUT = String.fromCodePoint(0x2026)

/** One line of words as it lies. */
export interface WordsLine {
  text: string
  /** The name of a bar over its amount is bold. */
  bold: boolean
  /** Its edge toward the west, and its middle across the flow. */
  x: number
  z: number
  width: number
}

/** The words beside one bar. */
export interface BarWords {
  /** The bar. */
  id: ID
  side: 'left' | 'right'
  lines: readonly WordsLine[]
  /** What the words take on the stage: level, at the height at which they lie. */
  box: Box3
  /** Whether they lie on a pale plate. */
  plate: boolean
  /** Whether they have room among the words of their column. */
  fits: boolean
}

const widthOf = (text: string, bold: boolean): number => lineWidth(text, SIZE, bold ? 'bold' : 'regular')

/** A name as it is said beside a bar: the first line of the label, cut where it is longer than the picture allows. */
function nameSaid(label: string): string {
  const [name] = displayText(label).split('\n')
  const whole = name.trim()
  if (widthOf(whole, true) <= CUT_AT) return whole
  const room = CUT_AT - widthOf(CUT, true)
  let kept = ''
  let width = 0
  for (const letter of whole) {
    width += widthOf(letter, true)
    if (width > room) break
    kept += letter
  }
  return `${kept.trimEnd()}${CUT}`
}

/** The lines of the words of a bar: the name over the amount where the bar is long enough, else both in one line; the amount alone for a bar with no name. */
function linesSaid(name: string, amount: string, length: number): { text: string; bold: boolean }[] {
  if (name === '') return [{ text: amount, bold: false }]
  if (length < TWO_LINES_FROM * SIZE) return [{ text: `${name} ${amount}`, bold: false }]
  return [
    { text: name, bold: true },
    { text: amount, bold: false },
  ]
}

/** Whether two boxes share room, across the flow and along it. */
const meet = (one: Box3, other: Box3): boolean => one.min.z < other.max.z && other.min.z < one.max.z && one.min.x < other.max.x && other.min.x < one.max.x

/** The words beside the bars of a Sankey of a drawing, in the order of its bars; none where the drawing has no such Sankey. */
export function barWords(doc: ArchDocument, id: ID): readonly BarWords[] {
  const laid = sankeyLaid(doc, id)
  if (!laid) return []
  const { sankey, layout, thickness, hand } = laid
  const shown = new Set(doc.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  const last = Math.max(0, ...[...layout.bars.values()].map((place) => place.column))
  const reach = thickness / 2 + SANKEY_PICTURE.wordsAway
  const pastOpenEnd = sankeyStyleOf(sankey.style).wordsAt === 'openEnd'

  const placed = laid.bars.flatMap((bar) => {
    const place = layout.bars.get(bar.id)
    if (!place || !shown.has(bar.layerId)) return []
    const amount = Math.max(place.in, place.out)
    const said = linesSaid(nameSaid(bar.label), amountSaid(amount, sankey.unit), place.length).map((one) => ({ ...one, width: widthOf(one.text, one.bold) }))
    const width = Math.max(...said.map((one) => one.width))
    const left = pastOpenEnd ? place.in === 0 : place.column === 0
    const middle = { x: sankey.at.x + place.x, z: sankey.at.z + place.z }
    const west = left ? middle.x - reach - width : middle.x + reach
    const y = nodeTopY(doc, bar)
    const half = (said.length * SIZE * LINE) / 2
    const words: BarWords = {
      id: bar.id,
      side: left ? 'left' : 'right',
      lines: said.map((one, nth) => ({ ...one, x: left ? west + width - one.width : west, z: middle.z - half + (nth + 0.5) * SIZE * LINE })),
      box: { min: { x: west, y, z: middle.z - half }, max: { x: west + width, y, z: middle.z + half } },
      plate: pastOpenEnd ? !left && place.out > 0 : place.column > 0 && place.column < last,
      fits: true,
    }
    /** What the bar itself takes, seen from above. */
    const bar3: Box3 = { min: { x: middle.x - thickness / 2, y, z: middle.z - place.length / 2 }, max: { x: middle.x + thickness / 2, y, z: middle.z + place.length / 2 } }
    return [{ words, column: place.column, amount, byHand: hand.get(bar.id)?.followed === true, bar: bar3 }]
  })

  const largestFirst = placed.toSorted((a, b) => b.amount - a.amount)
  const standing = new Map<number, Box3[]>()
  for (const { words, column } of largestFirst.filter((one) => !one.byHand)) {
    const others = standing.get(column) ?? []
    words.fits = !others.some((other) => meet(words.box, other))
    if (words.fits) standing.set(column, [...others, words.box])
  }
  const taken = [...standing.values()].flat()
  for (const { words, bar } of largestFirst.filter((one) => one.byHand)) {
    words.fits = !taken.some((other) => meet(words.box, other)) && !placed.some((other) => other.bar !== bar && meet(words.box, other.bar))
    if (words.fits) taken.push(words.box)
  }
  return placed.map(({ words }) => words)
}

/** What the words that stand beside the bars of every Sankey of a drawing take on the stage; null where there are none. */
export function wordsBox(doc: ArchDocument): Box3 | null {
  const boxes = sankeysOf(doc)
    .flatMap((sankey) => barWords(doc, sankey.id))
    .filter((words) => words.fits)
    .map((words) => words.box)
  return boxes.length > 0 ? boxAround(boxes) : null
}
