import { describe, expect, it } from 'vitest'
import { footprintBounds } from '../../model/geometry'
import type { ArchDocument, NodeItem } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { lineWidth, NAME_AIR, NAME_CLEAR, NAME_FLOOR, nameBlock } from '../../scene/names/nameRules'
import { BAR_ROOM, FIT_PADDING } from '../../scene/stage/constants'
import { stageOf } from '../factory/stageTestkit'
import type { Stage } from '../factory/stageTestkit'
import { dataFlows } from './dataFlows'

/**
 * The data flow diagram as it opens flat in the two windows a person may well have: whether every mark and every
 * chip of a legend has room beside it for its id at the least size of read words, whether the legends stand clear
 * of what floats over the foot of the stage, and whether a copy that was saved with earlier places still opens.
 * All of it is arithmetic on the places of the drawing: no scene and no page.
 */

/** A box on the stage, in px from its top left corner. */
interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** The windows, by their height: both are 1280 px across. */
const HEIGHTS = [720, 800] as const
/** The bars above and below the stage take 30 px more than `stageOf` says, as measured in the app at both sizes. */
const stageIn = (height: number): Stage => {
  const stage = stageOf(1280, height)
  return { width: stage.width, height: stage.height - 30 }
}

/**
 * What the control of the lower left corner takes of the stage, in px from that corner: the button "Shapes show"
 * with its frame reaches 167 px from the west edge and 92 px over the foot of the stage, as measured in the app
 * at both sizes; with a little air.
 */
const LOWER_LEFT = { width: 180, height: 100 } as const

/** The per cent that the drawing opened at before its legends moved, by the height of the window: it opens no smaller. */
const OPENED_AT: Record<number, number> = { 720: 0.3146, 800: 0.368 }

const MARKS = ['threat-asset', 'threat-control', 'threat-actor']
const isMark = (node: NodeItem): boolean => MARKS.includes(node.concept ?? '')
const isLegend = (node: NodeItem): boolean => node.concept === 'threat-legend'
const shapesOf = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes)

/** The fit of the flat view (`frameCorners` of scene/stage/math.ts): the scale, and where a box of the plan is seen. */
function opening(drawing: ArchDocument, stage: Stage): { scale: number; seen: (node: NodeItem) => Box } {
  const all = shapesOf(drawing).map(footprintBounds)
  const [west, east] = [Math.min(...all.map((box) => box.minX)), Math.max(...all.map((box) => box.maxX))]
  const [north, south] = [Math.min(...all.map((box) => box.minZ)), Math.max(...all.map((box) => box.maxZ))]
  const across = 1 + 2 * FIT_PADDING.content
  const down = Math.max(across, stage.height / (stage.height - 2 * BAR_ROOM))
  const scale = Math.min(stage.width / ((east - west) * across), stage.height / ((south - north) * down))
  const seen = (node: NodeItem): Box => {
    const box = footprintBounds(node)
    return {
      x: stage.width / 2 + (box.minX - (west + east) / 2) * scale,
      y: stage.height / 2 + (box.minZ - (north + south) / 2) * scale,
      width: (box.maxX - box.minX) * scale,
      height: (box.maxZ - box.minZ) * scale,
    }
  }
  return { scale, seen }
}

const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const grown = (box: Box, by: number): Box => ({ x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by })

/** The four places of a readable name round its shape, each `NAME_CLEAR` px clear of it (`namePlaces` of the rule of the names). */
function placesRound(shape: Box, name: { width: number; height: number }): Box[] {
  const [middleX, middleY] = [shape.x + shape.width / 2, shape.y + shape.height / 2]
  return [
    { x: middleX - name.width / 2, y: shape.y + shape.height + NAME_CLEAR, ...name },
    { x: middleX - name.width / 2, y: shape.y - NAME_CLEAR - name.height, ...name },
    { x: shape.x + shape.width + NAME_CLEAR, y: middleY - name.height / 2, ...name },
    { x: shape.x - NAME_CLEAR - name.width, y: middleY - name.height / 2, ...name },
  ]
}

/** One place for each of the rooms, no two of them nearer than the air of a name: the first that is found, or null. */
function placedApart(rooms: readonly Box[][], taken: readonly Box[] = []): Box[] | null {
  if (rooms.length === taken.length) return [...taken]
  for (const room of rooms[taken.length]) {
    if (taken.some((other) => meet(grown(room, NAME_AIR), other))) continue
    const rest = placedApart(rooms, [...taken, room])
    if (rest) return rest
  }
  return null
}

/**
 * The marks and the chips of the legends that find no room for their ids on the stage of a window: a room is a
 * place of the name at the least size of read words that lies on no shape but the frames (a boundary, a legend),
 * stands on the stage over the strip of the bars and out of the lower left corner, and keeps the air of a name
 * from the room of every other id.
 */
function withoutRoom(drawing: ArchDocument, stage: Stage): string[] {
  const { seen } = opening(drawing, stage)
  const solid = shapesOf(drawing).filter((node) => node.kind !== 'zone')
  const inSight = (box: Box): boolean => box.x >= 0 && box.x + box.width <= stage.width && box.y >= 0 && box.y + box.height <= stage.height - BAR_ROOM && !(box.x < LOWER_LEFT.width && box.y + box.height > stage.height - LOWER_LEFT.height)
  const ids = shapesOf(drawing).filter(isMark)
  const rooms = ids.map((mark) => {
    const name = nameBlock([lineWidth(mark.label, NAME_FLOOR, 'bold')], NAME_FLOOR)
    return placesRound(seen(mark), name).filter((place) => inSight(place) && !solid.some((other) => other !== mark && meet(place, seen(other))))
  })
  const none = ids.filter((_, at) => rooms[at].length === 0).map((mark) => `${mark.label} (${mark.id})`)
  if (none.length > 0) return none
  return placedApart(rooms) ? [] : ['no two ids apart: the rooms that stand free are needed twice']
}

describe.each(HEIGHTS)("a bike share's data flows as they open flat in a window of 1280 by %i", (height) => {
  const stage = stageIn(height)

  it('gives every mark and every chip of a legend room beside it for its id at the least size of read words', () => {
    expect(withoutRoom(dataFlows(), stage)).toEqual([])
  })

  it('stands its legends over the strip of the bars at the foot of the stage and out of its lower left corner', () => {
    const drawing = dataFlows()
    const { seen } = opening(drawing, stage)
    const covered = shapesOf(drawing)
      .filter(isLegend)
      .filter((legend) => {
        const box = seen(legend)
        const foot = box.y + box.height
        return foot > stage.height - BAR_ROOM + 0.5 || (box.x < LOWER_LEFT.width && foot > stage.height - LOWER_LEFT.height)
      })
    expect(covered.map((legend) => legend.label)).toEqual([])
  })

  it('opens no smaller than it did before its legends moved', () => {
    expect(opening(dataFlows(), stage).scale).toBeGreaterThanOrEqual(OPENED_AT[height])
  })
})

/** Where a shape stood and how large it was, on the plan. */
type Place = readonly [x: number, z: number, width: number, depth: number]

/** The places of an earlier copy of the example, by the id of the shape: the legends side by side from the west edge of the plan, each 440 wide. */
const EARLIER: Record<string, Place> = {
  n_legend_1: [-780, 600, 440, 320],
  n_legend_2: [-320, 600, 440, 320],
  n_legend_3: [140, 600, 440, 320],
  n_a01_legend: [-940, 520, 80, 40],
  n_a02_legend: [-940, 580, 80, 40],
  n_a03_legend: [-940, 640, 80, 40],
  n_c01_legend: [-480, 520, 80, 40],
  n_c02_legend: [-480, 580, 80, 40],
  n_c03_legend: [-480, 640, 80, 40],
  n_c04_legend: [-480, 700, 80, 40],
  n_ta01_legend: [-20, 520, 80, 40],
  n_ta02_legend: [-20, 580, 80, 40],
  n_ta03_legend: [-20, 640, 80, 40],
  n_ta04_legend: [-20, 700, 80, 40],
  n_a01_words: [-740, 520, 280, 40],
  n_a02_words: [-740, 580, 280, 40],
  n_a03_words: [-740, 640, 280, 40],
  n_c01_words: [-280, 520, 280, 40],
  n_c02_words: [-280, 580, 280, 40],
  n_c03_words: [-280, 640, 280, 40],
  n_c04_words: [-280, 700, 280, 40],
  n_ta01_words: [180, 520, 280, 40],
  n_ta02_words: [180, 580, 280, 40],
  n_ta03_words: [180, 640, 280, 40],
  n_ta04_words: [180, 700, 280, 40],
}

/** The example with the shapes of the table where the table says. */
function asSavedEarlier(): ArchDocument {
  const drawing = dataFlows()
  const nodes = Object.fromEntries(
    Object.entries(drawing.nodes).map(([id, node]) => {
      const earlier = EARLIER[id]
      if (!earlier) return [id, node]
      const [x, z, width, depth] = earlier
      return [id, { ...node, position: { ...node.position, x, z }, size: { ...node.size, width, depth } }]
    }),
  )
  return { ...drawing, nodes }
}

describe("a copy of a bike share's data flows that was saved with the earlier places of its legends", () => {
  it('names shapes of the example alone, and each stood elsewhere than it stands now', () => {
    const drawing = dataFlows()
    for (const [id, [x, z]] of Object.entries(EARLIER)) {
      const now = drawing.nodes[id]
      expect(now, id).toBeDefined()
      expect([now.position.x, now.position.z], id).not.toEqual([x, z])
    }
  })

  it('opens as it was saved: no warning, no repair, and every place to the number', () => {
    const saved = asSavedEarlier()
    const parsed = parseDocument(serializeDocument(saved))
    expect(parsed.warnings).toEqual([])
    expect(parsed.repairs).toBe(0)
    for (const [id, [x, z, width, depth]] of Object.entries(EARLIER)) {
      const { position, size } = parsed.doc.nodes[id]
      expect([position.x, position.z, size.width, size.depth], id).toEqual([x, z, width, depth])
    }
    expect(parsed.doc).toEqual(saved)
  })

  it('stood a legend in the lower left corner of the stage, and left ids without room, in both windows', () => {
    for (const height of HEIGHTS) expect(withoutRoom(asSavedEarlier(), stageIn(height)), `${height}`).not.toEqual([])
  })
})
