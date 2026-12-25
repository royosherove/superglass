import { Box3 } from 'three'
import type { BufferAttribute } from 'three'
import { describe, expect, it } from 'vitest'
import { shapeThemes } from '../../art/registry'
import { artworkGeometry, nodeGeometry } from '../../geometry/shapes3d'
import { CONCEPTS, createDocument, createNode } from '../../model/defaults'
import { nodeBaseY, nodeStandingTopY } from '../../model/geometry'
import type { ArchDocument, NodeItem } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { drawnBounds } from '../factory/waitRules'
import { HOLD_MS, MARK_RISE, MARK_SIZE, markBox, markCorners, markFoot, markRoom, markSize, markStands, sameView, STOP_BEAT_MS, STOP_BEATS, stopBeat, STOPPED_SIZE } from './breakRules'
import type { MarkSeat } from './breakRules'

/** Where a breakpoint's sign stands and how large it is, with no scene. */

function box(rotation = 0): NodeItem {
  const node = createNode({ id: 'n', kind: 'box', layerId: 'l', x: 100, z: 50 })
  node.size.width = 160
  node.size.depth = 80
  node.rotation = rotation
  return node
}

/** A drawing that holds one shape. */
function drawingOf(node: NodeItem): ArchDocument {
  const doc = createDocument('one')
  node.layerId = doc.layers[0].id
  doc.nodes[node.id] = node
  return doc
}

const rounded = ({ x, z }: { x: number; z: number }) => ({ x: Math.round(x), z: Math.round(z) })
const area = (a: Box, b: Box): number => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

describe('the corners a mark can hover over', () => {
  it('begin with the shape’s north-west one: to its west and to its north, from its middle; then south-west, north-east, south-east', () => {
    expect(markCorners(box()).map(rounded)).toEqual([
      { x: -80, z: -40 },
      { x: -80, z: 40 },
      { x: 80, z: -40 },
      { x: 80, z: 40 },
    ])
  })

  it('turn with the shape: they are the shape’s own corners, not the page’s', () => {
    // A quarter turn clockwise brings the shape's north-west corner to the page's north-east.
    expect(rounded(markCorners(box(90))[0])).toEqual({ x: 40, z: -80 })
    // Upside down it is at the page's south-east.
    expect(rounded(markCorners(box(180))[0])).toEqual({ x: 80, z: 40 })
  })
})

describe('the one point a breakpoint’s sign stands over, so that it does not move as a person moves the map', () => {
  it('is the north-west corner of a plain shape, at the height of its top', () => {
    const node = box()
    const doc = drawingOf(node)
    expect(markFoot(doc, node).toArray()).toEqual([20, nodeStandingTopY(doc, node), 10])
  })

  it('is the north-west corner of what a picture draws, not of its box', () => {
    // The picture spans x 10..90 and y 20..100 of 100 x 100: it begins 10 in from the west edge and 20 from the north.
    const node = createNode({ id: 'p', layerId: 'l', x: 0, z: 0, artSvg: '<svg viewBox="0 0 100 100" data-height="20"><rect x="10" y="20" width="80" height="80" fill="#3d6dff" data-role="body"/></svg>' })
    const doc = drawingOf(node)
    const unit = node.size.width / 100
    const foot = markFoot(doc, node)
    expect(foot.x).toBeCloseTo(-40 * unit, 0)
    expect(foot.z).toBeCloseTo(-30 * unit, 0)
    expect([foot.x, foot.z]).toEqual([drawnBounds(node).west, drawnBounds(node).north])
  })

  it('rises with a tall shape: the sign stands over the top a person sees', () => {
    const low = box()
    const tall = box()
    tall.size.height = low.size.height + 150
    expect(markFoot(drawingOf(tall), tall).y - markFoot(drawingOf(low), low).y).toBe(150)
  })

  it('stands at the top of a picture whose parts rise out of its tile: higher than the height its size names', () => {
    // A square with one filled part on it: the part is drawn a step above the square's face.
    const node = createNode({ id: 'p', layerId: 'l', x: 0, z: 0, artSvg: '<svg viewBox="0 0 100 100" data-height="20"><rect x="0" y="0" width="100" height="100" fill="#825cf6" data-role="body"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/></svg>' })
    const doc = drawingOf(node)
    const foot = markFoot(doc, node)
    expect(foot.y).toBe(nodeStandingTopY(doc, node))
    expect(foot.y - nodeBaseY(doc, node)).toBeGreaterThan(node.size.height)
  })

  it('stands on the north-west corner of what the scene builds for the shape, at its top: every shape of the catalogue, as each icon set draws it', () => {
    // So near, in the drawing's units, and no further: a picture that is drawn again somewhere else in its box
    // takes its sign with it. Paint on a slab stands a hair over the slab. The sets named here have a foot that
    // stands further off across the ground, each so far at the most: a picture's outline is reckoned by rays from
    // its middle and cuts a thin part of theirs short, and Classic draws a cloud and a person inside their boxes.
    // A picture by hand wobbles a little past the outline that it draws again.
    // A shape that stays plain is drawn as Classic draws it in every set.
    const near = { across: 0.5, up: 1.5 }
    const further: Record<string, number> = { pictograms: 0.6, 'factory-floor': 0.9, classic: 1.4, 'hand-drawn': 2.3, silhouettes: 2.8 }
    const off: string[] = []
    for (const theme of shapeThemes()) {
      for (const concept of CONCEPTS) {
        const node = createNode({ id: 'n', layerId: 'l', concept: concept.id, theme: theme.id })
        const doc = drawingOf(node)
        // A text shape builds no body: the scene draws its words alone, and there is no corner to hold its sign against.
        const body = (artworkGeometry(node) ?? nodeGeometry(node.kind, node.size)).getAttribute('position') as BufferAttribute | undefined
        if (body === undefined) continue
        const built = new Box3().setFromBufferAttribute(body)
        const foot = markFoot(doc, node)
        const across = Math.hypot(foot.x - node.position.x - built.min.x, foot.z - node.position.z - built.min.z)
        const up = Math.abs(foot.y - nodeBaseY(doc, node) - built.max.y)
        if (!(across <= (further[concept.plain ? 'classic' : theme.id] ?? near.across) && up <= near.up)) off.push(`${concept.id} in ${theme.id}: ${across.toFixed(1)} across, ${up.toFixed(1)} up`)
      }
    }
    expect(off).toEqual([])
  })

  it('is a point of its own each call: a caller may change the one it was given', () => {
    const node = box()
    const doc = drawingOf(node)
    const first = markFoot(doc, node)
    first.set(1, 2, 3)
    expect(markFoot(doc, node).toArray()).toEqual([20, nodeStandingTopY(doc, node), 10])
  })

  /** The flat view at its own size: a point of the diagram is seen at its x and its z. */
  const onPage = (node: NodeItem): { x: number; y: number } => {
    const foot = markFoot(drawingOf(node), node)
    return { x: foot.x, y: foot.z }
  }
  /** The picture of a shape turned by quarters, on that page. */
  const picture = (node: NodeItem): Box => {
    const lying = node.rotation % 180 === 0
    const width = lying ? node.size.width : node.size.depth
    const height = lying ? node.size.depth : node.size.width
    return { x: node.position.x - width / 2, y: node.position.z - height / 2, width, height }
  }

  it('over a shape nobody turned the sign lies wholly north of the picture and covers nothing of it', () => {
    const node = box()
    expect(onPage(node)).toEqual({ x: 20, y: 10 })
    expect(area(markBox(onPage(node), false), picture(node))).toBe(0)
  })

  it('goes with the corner of a shape a person turned: a quarter turn clockwise, the page’s upper right, still north of the picture', () => {
    const node = box(90)
    expect(rounded({ x: onPage(node).x, z: onPage(node).y })).toEqual({ x: 140, z: -30 })
    expect(area(markBox(onPage(node), false), picture(node))).toBeCloseTo(0)
  })

  it('where the turn makes it a lower corner on the page (a quarter turn the other way, a half turn) the sign, which rises upward on the page, lies with its inner half on the picture: 11 by 27 px', () => {
    for (const [rotation, corner] of [
      [270, { x: 60, z: 130 }],
      [180, { x: 180, z: 90 }],
    ] as const) {
      const node = box(rotation)
      expect(rounded({ x: onPage(node).x, z: onPage(node).y }), `turned ${rotation}`).toEqual(corner)
      expect(area(markBox(onPage(node), false), picture(node)), `turned ${rotation}`).toBeCloseTo(11 * 27)
      expect(area(markBox(onPage(node), true), picture(node)), `the stop’s, turned ${rotation}`).toBeCloseTo(17 * 33)
    }
  })
})

describe('the room a mark takes on the page', () => {
  it('is 20 px across with a hairline round it, its middle 16 px above the corner, and reaches down to the corner with its stem', () => {
    expect(MARK_SIZE).toBe(20)
    expect(MARK_RISE).toBe(16)
    expect(markBox({ x: 300, y: 200 }, false)).toEqual({ x: 289, y: 173, width: 22, height: 27 })
  })

  it('is 26 px across at the breakpoint a run stands at, and its rim is of its room', () => {
    expect(STOPPED_SIZE).toBe(26)
    expect(markBox({ x: 300, y: 200 }, true)).toEqual({ x: 283, y: 167, width: 34, height: 33 })
  })

  it('is the room of what is drawn, in the one form a sign has: over a corner, on its stem', () => {
    for (const stopped of [false, true]) {
      const { width, height, across, margin } = markSize(stopped)
      expect(width).toBe(stopped ? STOPPED_SIZE + 8 : MARK_SIZE + 2)
      expect(height - margin - across / 2).toBe(MARK_RISE)
      expect(markBox({ x: 0, y: 0 }, stopped)).toEqual({ x: -width / 2, y: -height, width, height })
    }
  })

  it('the stop’s box contains the plain sign’s on one foot: a pointer that rests on a breakpoint when the run arrives is still on the sign', () => {
    const foot = { x: 300.4, y: 200.6 }
    const plain = markBox(foot, false)
    const stop = markBox(foot, true)
    expect(stop.x).toBeLessThanOrEqual(plain.x)
    expect(stop.y).toBeLessThanOrEqual(plain.y)
    expect(stop.x + stop.width).toBeGreaterThanOrEqual(plain.x + plain.width)
    expect(stop.y + stop.height).toBe(plain.y + plain.height)
  })

  it('the room the names keep off IS the plain sign’s box, whatever the sign’s state: nothing in it knows of a stop', () => {
    const foot = { x: 300, y: 200 }
    expect(markRoom(foot)).toEqual(markBox(foot, false))
    expect(markRoom(foot)).toEqual({ x: 289, y: 173, width: 22, height: 27 })
  })
})

describe('the beat of the mark of a stop', () => {
  it('rises and falls three times by the wall clock, then is over', () => {
    expect(STOP_BEATS).toBe(3)
    expect(stopBeat(0, false)).toBe(0)
    expect(stopBeat(STOP_BEAT_MS / 2, false)).toBeCloseTo(1)
    expect(stopBeat(STOP_BEAT_MS * 2.5, false)).toBeCloseTo(1)
    expect(stopBeat(STOP_BEAT_MS * 3, false)).toBeNull()
    expect(stopBeat(60_000, false)).toBeNull()
  })

  it('never begins where less motion is asked', () => {
    expect(stopBeat(STOP_BEAT_MS / 2, true)).toBeNull()
  })
})

describe('which corner a flag or a tag stands over (`markStands`: the rule of the marks that look for a free seat; a breakpoint’s sign asks it nothing)', () => {
  const frame = { width: 932, height: 614 }
  /** A shape 60 by 40 on the page: north-west, south-west, north-east, south-east. */
  const corners = [
    { x: 400, y: 300 },
    { x: 400, y: 340 },
    { x: 460, y: 300 },
    { x: 460, y: 340 },
  ]
  /** A seat over each corner, as large as a breakpoint’s sign: null for a corner behind the camera. */
  const seats = (over: ReadonlyArray<{ x: number; y: number } | null>, stopped = false): Array<MarkSeat | null> => over.map((foot) => (foot ? { form: 'corner', foot, box: markBox(foot, stopped) } : null))
  const meets = (a: Box, b: Box): boolean => area(a, b) > 0
  const name: Box = { x: 380, y: 270, width: 48, height: 24 }

  it('is the north-west one on a stage with nothing there', () => {
    expect(markStands(seats(corners), [], frame, 0)).toBe(0)
  })

  it('is the next corner that is free where a name stands at the north-west one: the name stays, the mark steps aside', () => {
    expect(meets(markBox(corners[0], false), name)).toBe(true)
    const over = markStands(seats(corners), [name], frame, 0)
    expect(over).toBe(1)
    expect(meets(markBox(corners[over], false), name)).toBe(false)
  })

  it('stays where it stood while that corner is free, though the north-west one is free again: a mark does not hop', () => {
    expect(markStands(seats(corners), [], frame, 2)).toBe(2)
  })

  it('a larger mark keeps off a wait’s sign and a count’s plate by the same rule', () => {
    const sign: Box = { x: 384, y: 324, width: 32, height: 32 }
    const count: Box = { x: 392, y: 268, width: 30, height: 18 }
    const over = markStands(seats(corners, true), [sign, count], frame, 0)
    for (const other of [sign, count]) expect(meets(markBox(corners[over], true), other)).toBe(false)
  })

  it('is whole on the stage: not at a corner where the stage’s top would cut it', () => {
    const top = corners.map(({ x, y }) => ({ x, y: y - 280 }))
    expect(markBox(top[0], false).y).toBeLessThan(0)
    const over = markStands(seats(top), [], frame, 0)
    expect(markBox(top[over], false).y).toBeGreaterThanOrEqual(0)
    // And a corner that is whole is better than one that is cut, though something stands at every whole one.
    const taken: Box[] = [
      { x: 380, y: 30, width: 48, height: 30 },
      { x: 440, y: 30, width: 48, height: 30 },
    ]
    expect(markBox(top[markStands(seats(top), taken, frame, 0)], false).y).toBeGreaterThanOrEqual(0)
  })

  it('where no corner is free a mark that has no place yet stands where it covers least, over what is there: the mark is never left out', () => {
    const everywhere: Box[] = [
      { x: 380, y: 270, width: 48, height: 30 },
      { x: 380, y: 310, width: 48, height: 30 },
      { x: 440, y: 270, width: 48, height: 30 },
      { x: 468, y: 320, width: 48, height: 20 },
    ]
    expect(markStands(seats(corners), everywhere, frame, null)).toBe(3)
  })

  it('passes over a corner that is behind the camera', () => {
    expect(markStands(seats([null, corners[1]]), [], frame, 0)).toBe(1)
  })
})

describe('the view of two drawings, for whoever asks whether it moved', () => {
  it('is the same where every number of it is, and another where one differs or one is missing', () => {
    expect(sameView({ view: [1, 2, 3] }, { view: [1, 2, 3] })).toBe(true)
    expect(sameView({ view: [1, 2, 3] }, { view: [1, 2, 3.5] })).toBe(false)
    expect(sameView({ view: [1, 2, 3] }, { view: [1, 2] })).toBe(false)
  })

  it('counts as moving for a third of a second after its last move, for a flag that keeps its seat meanwhile', () => {
    expect(HOLD_MS).toBe(320)
  })
})
