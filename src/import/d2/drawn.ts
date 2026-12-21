import type { Drawn, End } from '../laid'
import { LETTERS_ACROSS } from '../laid/sizes'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import type { Refused } from '../result'
import { cutTo, oneLine } from '../../model/line'
import type { ShapeKind } from '../../model/types'
import { KIND_OF, PICTURE, SEQUENCES, WITH_ROWS } from './reserved'
import type { Line, Thing, Walk } from './walk'

/** What a D2 text draws, with no places yet: the drawing, its counts and what it leaves out; or why it is not opened. */
export type Walked = { drawn: Drawn; counts: { parts: number; shapes: number; connectors: number }; leftOut: Tally } | { refused: Refused }

const GONE = -1

/** The kind of what is left out of a box that loses signs of a line. */
export const CUT_SHORT = 'boxLines'

/** How many lines a table or a class keeps under its name, and how many signs of one line: the first ones, as a class of a PlantUML file keeps them. */
const MOST = { lines: PLANTUML_LIMITS.memberLines, characters: PLANTUML_LIMITS.memberCharacters } as const

/** What stands for the signs of a word that are cut off. */
const CUT_OFF = '...'

/** What stands between the name of a row and its words. */
const BEFORE_WORDS = ': '

/** A word that one line of the widest box cannot hold: the stage would break it over lines of its own, past the room of the box. */
const LONG_WORD = new RegExp(`[^ ]{${LETTERS_ACROSS + 1},}`, 'g')

/** A table, a class and a picture hold no shapes: a key inside one stands for the shape around it. */
const holdsNoShape = (thing: Thing | undefined): boolean => WITH_ROWS.has(thing?.shape ?? '') || thing?.shape === PICTURE

/**
 * What each key stands for once the whole file is read: itself, the table, class or picture that it stands in, or nothing
 * (the file took it, or what it stands in, away). A key is always named after the key that it stands in.
 *
 * `rows`: the keys that are the lines of a table or a class, in the order of the file. A line is a key that stands
 * directly in the box and holds no keys of its own, and a box keeps its first ones: the others are counted as rows.
 */
function standing(things: readonly Thing[], leftOut: Tally): { stands: number[]; rows: Map<number, number[]> } {
  const holdsKeys = new Set(things.map((thing) => thing?.parent))
  const stands = [0]
  const lines = new Map<number, number[]>()
  let rows = 0
  let inPictures = 0
  for (let id = 1; id < things.length; id++) {
    const thing = things[id]
    const parent = thing?.parent ?? 0
    const above = stands[parent] ?? GONE
    const holder = above !== parent ? above : parent !== 0 && holdsNoShape(things[parent]) ? parent : undefined
    if (!thing || thing.removed || above === GONE) stands.push(GONE)
    else if (holder === undefined) stands.push(id)
    else {
      stands.push(holder)
      const inBox = lines.get(holder) ?? []
      if (things[holder]?.shape === PICTURE) inPictures++
      else if (holder !== parent || holdsKeys.has(id) || inBox.length >= MOST.lines) rows++
      else lines.set(holder, [...inBox, id])
    }
  }
  leaveOut(leftOut, 'rows', rows)
  leaveOut(leftOut, 'notRead', inPictures)
  return { stands, rows: lines }
}

/**
 * The line of a row: its name as first written, then its label or else its words, all on one line. The line
 * keeps its first signs, the name before the words, and a word that is too long for one line of the widest box
 * is cut to that line. `cut` is called where signs are lost. A row of whose name no sign is kept is no line.
 */
function lineOf(row: Thing, cut: () => void): string {
  const kept = (text: string, most: number): string => {
    if (text.length > most) cut()
    return cutTo(text, most).replace(LONG_WORD, (word) => {
      cut()
      return cutTo(word, LETTERS_ACROSS - CUT_OFF.length) + CUT_OFF
    })
  }
  const name = oneLine(row.written)
  if (name === '') return ''
  const words = kept(oneLine(row.label ?? row.words ?? ''), Math.max(0, MOST.characters - name.length - BEFORE_WORDS.length))
  return words === '' ? kept(name, MOST.characters) : `${kept(name, MOST.characters)}${BEFORE_WORDS}${words}`
}

/**
 * The lines of the rows of a box. A box that loses signs of a line is counted once; a row that is no line
 * makes no blank line, and is counted as a row.
 */
function linesOf(rows: readonly Thing[], leftOut: Tally): string[] {
  let short = false
  const lines = rows.map((row) => lineOf(row, () => (short = true))).filter((line) => line !== '')
  if (short) leaveOut(leftOut, CUT_SHORT)
  leaveOut(leftOut, 'rows', rows.length - lines.length)
  return lines
}

/** The room of the labels of one file: one label as long as a diagram keeps, and all of them together as long as it keeps of one file. */
function roomOfLabels(): { kept: (label: string) => string; under: (label: string, lines: readonly string[]) => number } {
  let room: number = IMPORT_LIMITS.labelCharactersInAll
  return {
    /** The first signs of a name, or of the words of a connector, that find room: never cut through one sign. */
    kept(label) {
      const most = Math.min(IMPORT_LIMITS.labelCharacters, room)
      const half = label.length > most && most > 0 && (label.charCodeAt(most - 1) & 0xfc00) === 0xd800
      const cut = label.slice(0, half ? most - 1 : most)
      room -= cut.length
      return cut
    },
    /** How many of the lines find room under a label, each whole and after a line break: the first ones. */
    under(label, lines) {
      const most = Math.min(IMPORT_LIMITS.labelCharacters - label.length, room)
      let taken = 0
      let fit = 0
      for (const line of lines) {
        if (taken + 1 + line.length > most) break
        taken += 1 + line.length
        fit++
      }
      room -= taken
      return fit
    },
  }
}

/** The kind of a shape by its shape word; what the app does not draw is a plain box, and counted. */
function kindOf(thing: Thing, leftOut: Tally): ShapeKind {
  const word = thing.shape
  if (thing.icon) leaveOut(leftOut, 'icons')
  else if (word === undefined || word === 'rectangle') return thing.round ? 'roundedBox' : 'box'
  else if (KIND_OF.has(word)) return KIND_OF.get(word) ?? 'box'
  else if (word === PICTURE) leaveOut(leftOut, 'pictures')
  else if (SEQUENCES.has(word)) leaveOut(leftOut, 'sequences')
  else if (!WITH_ROWS.has(word)) leaveOut(leftOut, 'otherShapes')
  return 'box'
}

/** The two heads of a connector and its dash. A connection with a head at its first key alone is turned, so that the layout follows the arrow. */
function connectorOf(line: Line, source: End, target: End): Drawn['connectors'][number] {
  const first = line.sourceHead ?? (line.fromArrow ? 'arrow' : 'none')
  const second = line.targetHead ?? (line.toArrow ? 'arrow' : 'none')
  const turned = line.fromArrow && !line.toArrow
  const style = { arrowStart: turned ? second : first, arrowEnd: turned ? first : second, ...(line.dashed ? { dash: 'dashed' as const } : {}) }
  return { from: turned ? target : source, to: turned ? source : target, style }
}

/** The drawing of a walk that has ended: shapes, zones in one another and connectors, in the order of the file. */
export function drawnOf(walk: Walk): Walked {
  const { things, lines, leftOut } = walk
  const { stands, rows } = standing(things, leftOut)
  const kids = things.map(() => 0)
  for (let id = 1; id < things.length; id++) {
    const parent = things[id]?.parent ?? 0
    if (stands[id] === id && parent !== 0) kids[parent] = (kids[parent] ?? 0) + 1
  }

  const labels = roomOfLabels()
  const shapes: Array<Drawn['shapes'][number]> = []
  /** The boxes with lines to come: a line is laid once every name and the words of every connector have their room. */
  const boxes: Array<{ box: Drawn['shapes'][number]; lines: string[] }> = []
  const zones: Array<Drawn['zones'][number]> = []
  const deep: number[] = []
  /** The zone that what stands in a key stands in, and the end that a connector to the key has. */
  const zoneIn = new Map<number, number>()
  const endOf = new Map<number, End>()
  for (let id = 1; id < things.length; id++) {
    const thing = things[id]
    if (!thing || stands[id] !== id) continue
    const zone = zoneIn.get(thing.parent)
    const within = zone === undefined ? {} : { zone }
    const label = labels.kept(thing.label ?? thing.words ?? thing.written)
    if (!kids[id]) {
      const lines = linesOf((rows.get(id) ?? []).flatMap((row) => things[row] ?? []), leftOut)
      const box = { kind: kindOf(thing, leftOut), label, ...within }
      endOf.set(id, { shape: shapes.push(box) - 1 })
      if (lines.length > 0) boxes.push({ box, lines })
      if (thing.styled) leaveOut(leftOut, 'styles')
      continue
    }
    const depth = zone === undefined ? 1 : (deep[zone] ?? 0) + 1
    if (zone !== undefined && depth > IMPORT_LIMITS.zonesDeep) {
      leaveOut(leftOut, 'merged')
      zoneIn.set(id, zone)
      endOf.set(id, { zone })
      continue
    }
    const made = zones.push({ label, ...within }) - 1
    deep.push(depth)
    zoneIn.set(id, made)
    endOf.set(id, { zone: made })
    if (thing.styled || thing.icon) leaveOut(leftOut, 'styles')
    if (SEQUENCES.has(thing.shape ?? '')) leaveOut(leftOut, 'sequences')
  }
  if (SEQUENCES.has(things[0]?.shape ?? '')) leaveOut(leftOut, 'sequences')

  const connectors: Array<Drawn['connectors'][number]> = []
  for (const line of lines) {
    if (line.removed) continue
    const source = endOf.get(stands[line.source] ?? GONE)
    const target = endOf.get(stands[line.target] ?? GONE)
    if (!source || !target) leaveOut(leftOut, 'removed')
    else if ('zone' in source && 'zone' in target && source.zone === target.zone) leaveOut(leftOut, 'notRead')
    else {
      const label = line.label ? { label: labels.kept(line.label) } : {}
      connectors.push({ ...connectorOf(line, source, target), ...label })
      if (line.styled) leaveOut(leftOut, 'styles')
    }
  }

  // A box keeps its first whole lines that find room in the order of the file; the others are counted as rows.
  for (const { box, lines } of boxes) {
    const fit = labels.under(box.label, lines)
    leaveOut(leftOut, 'rows', lines.length - fit)
    box.label = [box.label, ...lines.slice(0, fit)].join('\n')
  }

  const direction = walk.direction === 'right' || walk.direction === 'left' ? 'right' : 'down'
  if (walk.direction === 'up' || walk.direction === 'left') leaveOut(leftOut, 'styles')
  const count = shapes.length + zones.length
  const most = IMPORT_LIMITS.laidOfEach
  if (count > most || connectors.length > most) return { refused: { kind: 'tooMany', shapes: count, connectors: connectors.length, most } }
  if (count === 0) return { refused: { kind: 'nothingDrawn' } }
  return { drawn: { shapes, zones, connectors, direction }, counts: { parts: 1 + walk.boards, shapes: count, connectors: connectors.length }, leftOut }
}
