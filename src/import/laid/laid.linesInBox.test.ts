import { describe, expect, it } from 'vitest'
import type { ArchDocument, NodeItem } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { faceLabelBox } from '../../scene/nodes/labelLayout'
import { displayText } from '../../scene/nodes/labelText'
import { fitScale, fontVariant, layoutText } from '../../scene/nodes/textFit'
import { IMPORT_LIMITS } from '../limits'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import { chanceOf } from '../testing/honestWords'
import { laidOut } from './index'
import type { Drawn } from './index'
import { LAID_SIZES, laidSize, LETTERS_ACROSS } from './sizes'
import { box, chain, tower } from './testing/drawn'

type Chance = () => number

/** How the stage draws the words of a shape on its face, by its own reckoning: the room of the face, the wrap and the fit. */
function drawnOnFace(node: NodeItem): { scale: number; wideWords: number; deeperThanRoom: boolean } {
  const { fontSize, bold, italic, font } = node.style
  const variant = fontVariant(bold, italic)
  const room = faceLabelBox(node.kind, node.size, fontSize)
  const words = displayText(node.label, font)
  const block = layoutText(words, fontSize, room.maxWidth, variant, font)
  return { scale: fitScale(words, fontSize, room.maxWidth, room.maxHeight, variant, font), wideWords: block.wideWords, deeperThanRoom: block.height > room.maxHeight }
}
const AT_FULL_SIZE_INSIDE = { scale: 1, wideWords: 0, deeperThanRoom: false }

const alone = (label: string): Drawn => ({ shapes: [box(label)], zones: [], connectors: [], direction: 'right' })

/** How many repairs reading the file of a document again makes. */
const repairsOf = (doc: ArchDocument): number => parseDocument(JSON.parse(JSON.stringify(doc))).repairs

/** The one box of a drawing of one box, as laying it out makes it: a drawing that its file gives back unrepaired. */
function boxOf(label: string): NodeItem {
  const laid = laidOut('moorings.d2', alone(label))
  if ('refused' in laid) throw new Error(`refused as ${laid.refused.kind}`)
  expect(repairsOf(laid.doc)).toBe(0)
  return laid.doc.nodes.n1
}

const word = (letters: number, chance: Chance): string => Array.from({ length: letters }, () => String.fromCharCode(97 + Math.floor(chance() * 26))).join('')

/** A line of so many signs: words of `least` to `most` letters with one blank between; the last word is the rest. */
function lineOf(signs: number, least: number, most: number, chance: Chance): string {
  let line = ''
  while (line.length < signs) {
    const room = signs - line.length - (line === '' ? 0 : 1)
    let take = Math.min(room, least + Math.floor(chance() * (most - least + 1)))
    // One sign of room would be a blank with no word after it.
    if (room - take === 1) take += take < most ? 1 : -1
    line += `${line === '' ? '' : ' '}${word(take, chance)}`
  }
  return line
}

/** A name over so many rows, each made by `row`. */
const table = (rows: number, row: () => string): string => ['moorings', ...Array.from({ length: rows }, row)].join('\n')

/** So many labels of 1 to 21 lines of 1 to 200 signs in words of 1 to 48 letters: what a reader of boxes may keep, and less. */
function labelsByChance(count: number, seed: number): string[] {
  const chance = chanceOf(seed)
  const upTo = (most: number): number => 1 + Math.floor(chance() * most)
  return Array.from({ length: count }, () => Array.from({ length: upTo(1 + PLANTUML_LIMITS.memberLines) }, () => lineOf(upTo(PLANTUML_LIMITS.memberCharacters), 1, LETTERS_ACROSS, chance)).join('\n'))
}
const LABELS = labelsByChance(500, 20261221)

describe('the words of a box of an opened file, as the stage draws them', () => {
  const ROWS = PLANTUML_LIMITS.memberLines

  it.each([60, 100, 156, 198, 200])('stand at full size inside the box under a name and twenty rows of %i signs in words of 3 to 12 letters', (signs) => {
    const chance = chanceOf(signs)
    expect(drawnOnFace(boxOf(table(ROWS, () => lineOf(signs, 3, 12, chance))))).toEqual(AT_FULL_SIZE_INSIDE)
  })

  it('stand at full size inside the box where every one of twenty rows of 198 signs begins with a word of 48 letters', () => {
    const chance = chanceOf(48)
    expect(drawnOnFace(boxOf(table(ROWS, () => `${word(LETTERS_ACROSS, chance)} ${lineOf(198 - LETTERS_ACROSS - 1, 3, 12, chance)}`)))).toEqual(AT_FULL_SIZE_INSIDE)
  })

  it('stand at full size inside the box for each of 500 labels of up to 21 lines of up to 200 signs', () => {
    const drawn = LABELS.map((label) => drawnOnFace(boxOf(label)))
    expect(drawn.filter(({ scale, wideWords, deeperThanRoom }) => scale < 1 || wideWords > 0 || deeperThanRoom).length).toBe(0)
  })
})

describe('the size of a box for its lines', () => {
  // The reckoning of a side, typed a second time here so that a figure of it that moves turns this row.
  const inSteps = (value: number): number => Math.ceil(value / 40) * 40
  const widthFor = (label: string): number => Math.max(160, Math.min(480, inSteps(Math.max(...label.split('\n').map((line) => Math.min(line.length, 48))) * 9 + 40)))
  const depthFor = (label: string): number => Math.max(80, inSteps(label.split('\n').reduce((lines, line) => lines + Math.max(1, Math.ceil(line.length / 48)), 0) * 18 + 32))

  it('is as wide as the longest line asks and as deep as the lines ask, in whole steps, for each of 500 labels', () => {
    for (const label of LABELS) expect(laidSize('box', label)).toEqual({ width: widthFor(label), depth: Math.min(LAID_SIZES.mostDepth, depthFor(label)) })
  })

  it('is at its deepest for the largest label that a reader of boxes keeps: a name and 20 lines of 200 signs', () => {
    const largest = ['n', ...Array.from({ length: PLANTUML_LIMITS.memberLines }, () => 'x'.repeat(PLANTUML_LIMITS.memberCharacters))].join('\n')
    expect(depthFor(largest)).toBe(LAID_SIZES.mostDepth)
    expect(LAID_SIZES.mostDepth).toBe(1_880)
    expect(LABELS.every((label) => depthFor(label) <= LAID_SIZES.mostDepth)).toBe(true)
  })
})

describe('a drawing of as many of the deepest boxes as are laid out', () => {
  const MOST = IMPORT_LIMITS.laidOfEach
  const chance = chanceOf(101)
  const DEEPEST = Array.from({ length: 101 }, () => word(1, chance)).join('\n')
  const deepest = (drawn: Drawn, zone?: number): Drawn => ({ ...drawn, shapes: drawn.shapes.map(() => box(DEEPEST, zone)) })
  const inZones = (deep: number): Drawn => ({ ...deepest({ ...chain(MOST - deep), connectors: [] }, deep - 1), zones: tower(deep).zones })

  /** What laying a drawing out answers, in words: why it is refused, or that it opened with the repairs that reading its file again makes. */
  function answerOf(drawn: Drawn): string {
    const laid = laidOut('yard.d2', drawn)
    if ('refused' in laid) return `refused as ${laid.refused.kind}`
    const boxes = Object.values(laid.doc.nodes).filter(({ kind }) => kind === 'box')
    const deep = boxes.filter(({ size }) => size.depth === LAID_SIZES.mostDepth).length
    return `opened ${deep} of the deepest with ${repairsOf(laid.doc)} repairs`
  }

  it.each<[string, Drawn, string]>([
    ['1,000 loose', deepest({ ...chain(MOST), connectors: [] }), 'opened 1000 of the deepest with 0 repairs'],
    ['1,000 in one chain to the right', deepest(chain(MOST)), 'opened 1000 of the deepest with 0 repairs'],
    ['1,000 in one chain down', { ...deepest(chain(MOST)), direction: 'down' }, 'opened 1000 of the deepest with 0 repairs'],
    ['999 in one zone', inZones(1), 'opened 999 of the deepest with 0 repairs'],
    ['968 in the innermost of 32 zones in one another', inZones(IMPORT_LIMITS.zonesDeep), 'opened 968 of the deepest with 0 repairs'],
  ])('opens and fits a file: %s', (_what, drawn, answer) => {
    expect(answerOf(drawn)).toBe(answer)
  })
})
