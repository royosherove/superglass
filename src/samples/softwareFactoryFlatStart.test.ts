import { describe, expect, it } from 'vitest'
import { footprintBounds } from '../model/geometry'
import type { ArchDocument, NodeItem } from '../model/types'
import { lineWidth, NAME_AIR, NAME_CLEAR, NAME_FLOOR, nameBlock } from '../scene/names/nameRules'
import { fitBox } from '../scene/stage/bounds'
import { BAR_ROOM } from '../scene/stage/constants'
import { flatStartPart, zoomBetweenStrips } from './browser/flatStartPart'
import type { StagePart } from './browser/flatStartPart'
import { stageOf } from './factory/stageTestkit'
import type { Stage } from './factory/stageTestkit'
import { loadSample, SAMPLES } from './index'

/**
 * AI software factory as its card opens it in the flat view, in the two windows a person may well have: whether
 * the room between its rows holds the names at the least size of read words, with the room that the entry keeps
 * at the top of the stage and with the strip that the fit of the stage keeps there. All of it is arithmetic on
 * the places of the drawing and on the box that the stage frames: no scene and no page.
 */
const ID = 'ai-software-factory'

/** The windows, by their height: both are 1280 px across. */
const HEIGHTS = [720, 800] as const
/** The bars above and below the stage take 30 px more than `stageOf` says, as measured in the app at both sizes. */
const stageIn = (height: number): Stage => {
  const stage = stageOf(1280, height)
  return { width: stage.width, height: stage.height - 30 }
}

/**
 * Where the message that names the opened example and the key of the 3D view stands for a few seconds, as
 * measured in the app at both sizes: its foot 102 px above the foot of the stage (it is 389 px across, in the
 * middle).
 */
const OPENING_MESSAGE = { foot: 102 } as const

/** What the page shows, by the height of the window: the zoom, and the head of the highest shape and the foot of the lowest in px down the stage. */
interface Page {
  zoom: number
  head: number
  foot: number
}
/** As the stage fits the drawing by itself, measured in the app. */
const FIT_OF_THE_STAGE: Record<number, Page> = { 720: { zoom: 0.2471, head: 69.3, foot: 521 }, 800: { zoom: 0.2889, head: 71.6, foot: 599.8 } }
/** As the card opens it, measured in the app. */
const START: Record<number, Page> = { 720: { zoom: 0.2701, head: 26.6, foot: 520.3 }, 800: { zoom: 0.312, head: 28.8, foot: 599.1 } }

/** The least room in px between a shape and the edge of the stage or the strip of the bars. */
const ROOM = 5

function drawing(): ArchDocument {
  const doc = loadSample(ID)
  if (!doc) throw new Error(`The example "${ID}" did not load`)
  return doc
}

const shapesOf = (doc: ArchDocument): NodeItem[] => Object.values(doc.nodes)
function shape(doc: ArchDocument, label: string): NodeItem {
  const found = shapesOf(doc).find((node) => node.label === label)
  if (!found) throw new Error(`The example has no shape "${label}"`)
  return found
}
/** The name of a shape at the least size of read words, in px. */
const nameOf = (node: NodeItem) => nameBlock([lineWidth(node.label, NAME_FLOOR, 'bold')], NAME_FLOOR)

/** The flat view with what the stage frames fitted into a part of the stage, no padding: the zoom, and where a place of the drawing is seen. */
function fittedInto(part: StagePart, doc: ArchDocument) {
  const { min, max } = fitBox(doc, undefined, false)
  const zoom = part.height / (max.z - min.z)
  return {
    zoom,
    across: (x: number) => part.x + part.width / 2 + (x - (min.x + max.x) / 2) * zoom,
    down: (z: number) => part.y + (z - min.z) * zoom,
  }
}

/** The part of the fit of the stage: between the strip of the bars at the top and the one at the foot. */
const betweenStrips = (stage: Stage): StagePart => ({ x: 0, y: BAR_ROOM, width: stage.width, height: stage.height - 2 * BAR_ROOM })

/** The part of the start: what the rule answers for the word of the entry, on a stage at rest on its own fit. */
function startPart(stage: Stage, doc: ArchDocument): StagePart {
  const top = SAMPLES.find((sample) => sample.id === ID)?.opens?.flatTopRoom
  const { min, max } = fitBox(doc, undefined, false)
  const rests = { mode: '2d' as const, stage, zoom: zoomBetweenStrips(stage.height, max.z - min.z), middle: { x: (min.x + max.x) / 2, z: (min.z + max.z) / 2 }, framed: { minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z } }
  const part = top === undefined ? null : flatStartPart(top, rests)
  if (!part) throw new Error('The example has no flat start on this stage')
  return part
}

/** The head of the highest shape and the foot of the lowest, in px down the stage. */
function headAndFoot(doc: ArchDocument, seen: { down: (z: number) => number }): { head: number; foot: number } {
  const boxes = shapesOf(doc).map(footprintBounds)
  return { head: seen.down(Math.min(...boxes.map((box) => box.minZ))), foot: seen.down(Math.max(...boxes.map((box) => box.maxZ))) }
}

/** The px between the foot of OpenRouter and the head of the Deploy pipeline, and what a name under the one and a name over the other ask with their clear and their air. */
function betweenTheTwo(doc: ArchDocument, seen: { down: (z: number) => number }): { shown: number; asked: number } {
  const [upper, lower] = [shape(doc, 'OpenRouter'), shape(doc, 'Deploy pipeline')]
  return {
    shown: seen.down(footprintBounds(lower).minZ) - seen.down(footprintBounds(upper).maxZ),
    asked: NAME_CLEAR + nameOf(upper).height + NAME_AIR + nameOf(lower).height + NAME_CLEAR,
  }
}

describe.each(HEIGHTS)('AI software factory as its card opens it flat in a window of 1280 by %i', (height) => {
  const stage = stageIn(height)
  const doc = drawing()
  const today = fittedInto(betweenStrips(stage), doc)

  it('is summed as the page shows the fit of the stage: the zoom to four places, the highest and the lowest shape to a px', () => {
    const page = FIT_OF_THE_STAGE[height]
    expect(today.zoom).toBeCloseTo(page.zoom, 4)
    const { head, foot } = headAndFoot(doc, today)
    expect(Math.abs(head - page.head)).toBeLessThan(1)
    expect(Math.abs(foot - page.foot)).toBeLessThan(1)
  })

  it('is summed as the page shows the start: the zoom to four places, the highest and the lowest shape to a px', () => {
    const page = START[height]
    const start = fittedInto(startPart(stage, doc), doc)
    expect(start.zoom).toBeCloseTo(page.zoom, 4)
    const { head, foot } = headAndFoot(doc, start)
    expect(Math.abs(head - page.head)).toBeLessThan(1)
    expect(Math.abs(foot - page.foot)).toBeLessThan(1)
  })

  it('shows every shape whole on the stage with room, over the strip of the bars', () => {
    const start = fittedInto(startPart(stage, doc), doc)
    const cut = shapesOf(doc).filter((node) => {
      const box = footprintBounds(node)
      return start.across(box.minX) < ROOM || start.across(box.maxX) > stage.width - ROOM || start.down(box.minZ) < ROOM || start.down(box.maxZ) > stage.height - BAR_ROOM - ROOM
    })
    expect(cut.map((node) => node.label)).toEqual([])
  })

  it('shows between the foot of OpenRouter and the head of the Deploy pipeline the px that a name under the one and a name over the other ask', () => {
    const { shown, asked } = betweenTheTwo(doc, fittedInto(startPart(stage, doc), doc))
    expect(shown).toBeGreaterThanOrEqual(asked)
  })

  it('has room for the names of AWS Bedrock and OpenRouter side by side under their shapes, the air of a name between them', () => {
    const start = fittedInto(startPart(stage, doc), doc)
    const [left, right] = [shape(doc, 'AWS Bedrock'), shape(doc, 'OpenRouter')]
    const middle = (node: NodeItem) => start.across((footprintBounds(node).minX + footprintBounds(node).maxX) / 2)
    expect(footprintBounds(left).maxZ).toBe(footprintBounds(right).maxZ)
    expect(middle(right) - nameOf(right).width / 2 - (middle(left) + nameOf(left).width / 2)).toBeGreaterThanOrEqual(NAME_AIR)
  })

  it('begins its lowest row under the foot of the message of the opening, as the fit of the stage does', () => {
    const lowest = Math.max(...shapesOf(doc).map((node) => footprintBounds(node).maxZ))
    const row = shapesOf(doc).filter((node) => footprintBounds(node).maxZ === lowest)
    expect(row.map((node) => node.label).sort()).toEqual(['Production', 'Staging'])
    const footOfMessage = stage.height - OPENING_MESSAGE.foot
    for (const seen of [today, fittedInto(startPart(stage, doc), doc)]) for (const node of row) expect(seen.down(footprintBounds(node).minZ), node.label).toBeGreaterThan(footOfMessage)
  })

  it('leaves the foot of the lowest shape within a px of where the fit of the stage puts it, and opens no smaller', () => {
    const start = fittedInto(startPart(stage, doc), doc)
    expect(Math.abs(headAndFoot(doc, start).foot - headAndFoot(doc, today).foot)).toBeLessThan(1)
    expect(start.zoom).toBeGreaterThan(today.zoom)
  })
})

describe('AI software factory on the fit of the stage in a window of 1280 by 720', () => {
  it('shows between the foot of OpenRouter and the head of the Deploy pipeline fewer px than the two names ask: why the entry says the room at the top', () => {
    const doc = drawing()
    const { shown, asked } = betweenTheTwo(doc, fittedInto(betweenStrips(stageIn(720)), doc))
    expect(asked).toBe(40)
    expect(shown).toBeLessThan(asked)
    expect(shown).toBeGreaterThan(asked - 3)
  })
})
