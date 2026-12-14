import { describe, expect, it } from 'vitest'
import { standingOutline } from '../../geometry/outline'
import { createNode } from '../../model/defaults'
import { fileOf, importsOf, sourcesOf } from '../../testing/imports'
import { CAPTION_GAP, captionBlock, footprintSouth, intoName, nameBox, nameOnStage, nameRoom, nameTop, outOfName, standingFaceSpot, standingSize } from './labelLayout'

describe('the room of the name under a shape', () => {
  const person = createNode({ layerId: 'l', kind: 'person', label: 'Customer' })

  it('is the caption block: half its width either side of the middle, from its top to its end', () => {
    const block = captionBlock(person)!
    const top = footprintSouth(person) + block.gap
    expect(nameRoom(person)).toEqual({ halfWidth: block.width / 2, top, bottom: top + block.depth })
  })

  it('begins the caption gap below the box of a picture that stops short of it, where the name is drawn', () => {
    // The picture stops 20 short of the south edge of its 100 x 100 box.
    const drawing = '<svg viewBox="0 0 100 100" data-height="20"><rect x="10" y="0" width="80" height="80" fill="#3d6dff" data-role="body"/></svg>'
    const short = createNode({ layerId: 'l', artSvg: drawing, label: 'Planner' })
    expect(footprintSouth(short)).toBeLessThan(short.size.depth / 2)
    expect(nameRoom(short)!.top).toBeCloseTo(short.size.depth / 2 + CAPTION_GAP, 6)
  })

  it('keeps the air it is asked for free west, east and south of the name, and none above it', () => {
    const bare = nameRoom(person)!
    expect(nameRoom(person, 4)).toEqual({ halfWidth: bare.halfWidth + 4, top: bare.top, bottom: bare.bottom + 4 })
  })

  it('is null for a name that is not under its shape', () => {
    expect(nameRoom(createNode({ layerId: 'l', kind: 'box', label: 'Service' }))).toBeNull()
  })

  it('is null for an empty name', () => {
    expect(nameRoom({ ...person, label: '   ' })).toBeNull()
  })

  it('is null for a name the text layout cannot measure', () => {
    const unmeasured = { ...person, label: null as unknown as string }
    expect(() => captionBlock(unmeasured)).toThrow()
    expect(nameRoom(unmeasured)).toBeNull()
  })

  it('is null for a block with a depth and no width', () => {
    // An accent with no letter under it: a line as tall as any other, and nothing wide.
    const accent = { ...person, label: '\u0301' }
    const block = captionBlock(accent)!
    expect(block.width).toBe(0)
    expect(block.depth).toBeGreaterThan(0)
    expect(nameRoom(accent)).toBeNull()
  })

  it('is null for a font size that is no size', () => {
    for (const fontSize of [0, -13, NaN]) expect(nameRoom({ ...person, style: { ...person.style, fontSize } })).toBeNull()
  })

  it('is null for a block wider than a number can say, though it ends at one', () => {
    const wide = { ...person, label: 'W'.repeat(400), size: { ...person.size, width: Infinity }, style: { ...person.style, fontSize: 1e307 } }
    const block = captionBlock(wide)!
    expect(block.width).toBe(Infinity)
    expect(Number.isFinite(footprintSouth(wide) + block.gap + block.depth)).toBe(true)
    expect(nameRoom(wide)).toBeNull()
  })

  it('is null for a block that ends past what a number can say, though its width is one', () => {
    const deep = { ...person, label: 'N', size: { ...person.size, depth: 1.7e308 }, style: { ...person.style, fontSize: 8e307 } }
    const block = captionBlock(deep)!
    expect(Number.isFinite(block.width) && Number.isFinite(block.depth) && Number.isFinite(block.gap)).toBe(true)
    expect(nameRoom(deep)).toBeNull()
  })

  it('is null for a shape whose depth is no number', () => {
    for (const depth of [NaN, Infinity]) expect(nameRoom({ ...person, size: { ...person.size, depth } })).toBeNull()
  })
})

describe('the name under a shape as it lies on the stage', () => {
  const person = createNode({ layerId: 'l', kind: 'person', label: 'Customer', x: 100, z: 40 })
  const turned = (rotation: number) => ({ ...person, rotation })

  it('is the room of the name, with the side of the stage it lies under and its four corners there', () => {
    const room = nameRoom(person)!
    expect(nameOnStage(person)).toEqual({
      ...room,
      side: 's',
      middle: { x: 100, z: 40 },
      corners: [
        { x: 100 - room.halfWidth, z: 40 + room.top },
        { x: 100 + room.halfWidth, z: 40 + room.top },
        { x: 100 + room.halfWidth, z: 40 + room.bottom },
        { x: 100 - room.halfWidth, z: 40 + room.bottom },
      ],
    })
  })

  it('stays level under a rotated shape: under the south of the stage, centred under the middle of the shape', () => {
    for (const rotation of [-1, 30, 45, 90, 200]) {
      const name = nameOnStage(turned(rotation))!
      expect(name.side).toBe('s')
      const box = nameBox(name)
      // Level: its corners are the corners of its box, and its middle is under the middle of the shape.
      expect(name.corners).toEqual([
        { x: box.minX, z: box.minZ },
        { x: box.maxX, z: box.minZ },
        { x: box.maxX, z: box.maxZ },
        { x: box.minX, z: box.maxZ },
      ])
      expect((box.minX + box.maxX) / 2).toBeCloseTo(100, 6)
      // Its top is the gap of a name under the lowest point of the shape as it stands.
      const lowest = Math.max(...standingOutline(turned(rotation)).map((p) => p.z))
      expect(box.minZ - 40).toBeCloseTo(lowest + CAPTION_GAP, 6)
      expect(name.top).toBe(nameTop(turned(rotation)))
    }
  })

  it('is wrapped by the room of the shape as it stands: a quarter turn changes its width and its depth', () => {
    const wide = createNode({ layerId: 'l', kind: 'person', label: 'Customer of the weekly release train', size: { width: 260, depth: 60, height: 20 } })
    const lying = nameOnStage(wide)!
    const upright = nameOnStage({ ...wide, rotation: 90 })!
    expect(standingSize({ ...wide, rotation: 90 })).toEqual({ width: 60, depth: 260, height: 20 })
    expect(upright.halfWidth).toBeLessThan(lying.halfWidth)
    expect(upright.bottom - upright.top).toBeGreaterThan(lying.bottom - lying.top)
    // Half round the room is the same, and the name lies as under the shape that is not rotated.
    const round = nameOnStage({ ...wide, rotation: 180 })!
    expect(round.halfWidth).toBe(lying.halfWidth)
    expect(round.bottom - round.top).toBeCloseTo(lying.bottom - lying.top, 6)
  })

  it('takes the room of the nearer quarter at any other turn, and at exactly 45 degrees the room before the turn', () => {
    const wide = createNode({ layerId: 'l', kind: 'box', label: 'Service', size: { width: 160, depth: 80, height: 20 } })
    const at = (rotation: number) => standingSize({ ...wide, rotation })
    expect(at(0)).toBe(wide.size)
    expect([at(30), at(45), at(200), at(-44)].map((size) => size.width)).toEqual([160, 160, 160, 160])
    expect([at(46), at(90), at(134), at(270), at(-46)].map((size) => size.width)).toEqual([80, 80, 80, 80, 80])
  })

  it('lays a name on the face of a picture where the picture stands: its middle goes round, its room changes at a quarter', () => {
    const spot = { x: 10, z: -20, y: 6, maxWidth: 70, maxHeight: 30, top: 12 }
    expect(standingFaceSpot(person, spot)).toBe(spot)
    const quarter = standingFaceSpot(turned(90), spot)
    expect([quarter.x, quarter.z].map((n) => Math.round(n * 1e6) / 1e6)).toEqual([20, 10])
    expect([quarter.maxWidth, quarter.maxHeight, quarter.y, quarter.top]).toEqual([30, 70, 6, 12])
  })

  it('carries a place between the stage and the frame of the name, at any turn', () => {
    for (const rotation of [0, 30, 45, 90, 200, -1]) {
      const name = nameOnStage(turned(rotation))!
      const inside = intoName(name, { x: 173, z: -62 })
      expect(inside).toEqual({ x: 73, z: -102 })
      expect(outOfName(name, inside.x, inside.z)).toEqual({ x: 173, z: -62 })
      // A corner is where the numbers of the room say: the east end of its bottom.
      const corner = intoName(name, name.corners[2])
      expect(corner.x).toBeCloseTo(name.halfWidth, 6)
      expect(corner.z).toBeCloseTo(name.bottom, 6)
    }
  })

  it('keeps the air it is asked for free west, east and south of the name', () => {
    const bare = nameOnStage(person)!
    const aired = nameOnStage(person, 4)!
    expect(nameBox(aired)).toEqual({ minX: nameBox(bare).minX - 4, maxX: nameBox(bare).maxX + 4, minZ: nameBox(bare).minZ, maxZ: nameBox(bare).maxZ + 4 })
  })

  it('is null where the name has no room under its shape: a name on the face, an empty name', () => {
    expect(nameOnStage(createNode({ layerId: 'l', kind: 'box', label: 'Service' }))).toBeNull()
    expect(nameOnStage({ ...person, label: '   ' })).toBeNull()
  })

  it('answers numbers a reader can use, or nothing: a rotation that is no number, a huge one, a shape of no size', () => {
    for (const node of [turned(NaN), turned(Infinity), turned(1e308), { ...person, size: { width: 0, depth: 0, height: 0 } }, { ...turned(30), size: { width: 0, depth: 0, height: 0 } }]) {
      const name = nameOnStage(node)
      expect(name === null || name.corners.every((corner) => Number.isFinite(corner.x) && Number.isFinite(corner.z))).toBe(true)
      expect(Number.isFinite(nameTop(node))).toBe(true)
    }
  })
})

describe('one answer for where a name lies, held by the sources', () => {
  const LAYOUT = 'src/scene/nodes/labelLayout.ts'

  it('only two files that count the gap of a name from the box of its shape still ask for the room or the block by themselves', () => {
    const asking = sourcesOf('src').filter((file) =>
      importsOf(file).some((line) => fileOf(line.from, file) === LAYOUT && /\b(?:nameRoom|captionBlock)\b/.test(line.takes)),
    )
    expect(asking).toEqual(['src/commands/connectedShape.ts', 'src/scene/overlay/freeSpot.ts'])
  })
})
