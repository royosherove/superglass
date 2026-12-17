import type { Drawn, End } from '../laid'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Refused } from '../result'
import type { ShapeKind } from '../../model/types'
import { KIND_OF, PICTURE, SEQUENCES, WITH_ROWS } from './reserved'
import type { Line, Thing, Walk } from './walk'

/** What a D2 text draws, with no places yet: the drawing, its counts and what it leaves out; or why it is not opened. */
export type Walked = { drawn: Drawn; counts: { parts: number; shapes: number; connectors: number }; leftOut: Tally } | { refused: Refused }

const GONE = -1

/** A table, a class and a picture hold no shapes: a key inside one stands for the shape around it. */
const holdsNoShape = (thing: Thing | undefined): boolean => WITH_ROWS.has(thing?.shape ?? '') || thing?.shape === PICTURE

/**
 * What each key stands for once the whole file is read: itself, the table, class or picture that it stands in, or nothing
 * (the file took it, or what it stands in, away). A key is always named after the key that it stands in.
 */
function standing(things: readonly Thing[], leftOut: Tally): number[] {
  const stands = [0]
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
      if (things[holder]?.shape === PICTURE) inPictures++
      else rows++
    }
  }
  leaveOut(leftOut, 'rows', rows)
  leaveOut(leftOut, 'notRead', inPictures)
  return stands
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
  const stands = standing(things, leftOut)
  const kids = things.map(() => 0)
  for (let id = 1; id < things.length; id++) {
    const parent = things[id]?.parent ?? 0
    if (stands[id] === id && parent !== 0) kids[parent] = (kids[parent] ?? 0) + 1
  }

  let room: number = IMPORT_LIMITS.labelCharactersInAll
  /** A label as long as a diagram keeps, and as all labels of one file together may still be: never cut through one sign. */
  const kept = (label: string): string => {
    const most = Math.min(IMPORT_LIMITS.labelCharacters, room)
    const half = label.length > most && most > 0 && (label.charCodeAt(most - 1) & 0xfc00) === 0xd800
    const cut = label.slice(0, half ? most - 1 : most)
    room -= cut.length
    return cut
  }
  const shapes: Array<Drawn['shapes'][number]> = []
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
    const label = kept(thing.label ?? thing.words ?? thing.written)
    if (!kids[id]) {
      endOf.set(id, { shape: shapes.push({ kind: kindOf(thing, leftOut), label, ...within }) - 1 })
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
      const label = line.label ? { label: kept(line.label) } : {}
      connectors.push({ ...connectorOf(line, source, target), ...label })
      if (line.styled) leaveOut(leftOut, 'styles')
    }
  }

  const direction = walk.direction === 'right' || walk.direction === 'left' ? 'right' : 'down'
  if (walk.direction === 'up' || walk.direction === 'left') leaveOut(leftOut, 'styles')
  const count = shapes.length + zones.length
  const most = IMPORT_LIMITS.laidOfEach
  if (count > most || connectors.length > most) return { refused: { kind: 'tooMany', shapes: count, connectors: connectors.length, most } }
  if (count === 0) return { refused: { kind: 'nothingDrawn' } }
  return { drawn: { shapes, zones, connectors, direction }, counts: { parts: 1 + walk.boards, shapes: count, connectors: connectors.length }, leftOut }
}
