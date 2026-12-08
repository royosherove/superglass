import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { CAPTION_GAP, captionBlock, footprintSouth, nameRoom } from './labelLayout'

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
