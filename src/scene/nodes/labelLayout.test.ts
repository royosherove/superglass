import { describe, expect, it } from 'vitest'
import { buildRelief, parseArtwork } from '../../art'
import { nodeFootprint } from '../../geometry/outline'
import { zoneTab } from '../../geometry/zoneTab'
import { MONO_ADVANCE } from '../../look/mono'
import { createNode } from '../../model/defaults'
import { artFaceSpot, CAPTION_GAP, CAPTION_MIN_WIDTH, captionBlock, cornerTitle, FACE_INSET, footprintSouth, tagBlock, titleTab } from './labelLayout'
import { fontVariant, layoutText, LINE_HEIGHT } from './textFit'

function relief(svg: string, size: { width: number; depth: number; height: number }) {
  const { artwork } = parseArtwork(svg)
  if (!artwork) throw new Error('not artwork')
  return buildRelief(artwork, size)
}

describe('a name printed on artwork', () => {
  const size = { width: 150, depth: 90, height: 18 }
  const tile =
    '<svg viewBox="0 0 150 90" data-label="face"><circle cx="20" cy="20" r="14" fill="#ffd23f"/>' +
    '<rect x="30" y="10" width="110" height="70" fill="#3d6dff" data-role="body"/></svg>'

  it('is centred on the body, with the room of the body, on the body’s top', () => {
    const r = relief(tile, size)
    const spot = artFaceSpot(r, size, 13)
    // The body spans x 30..140 and y 10..80 of a 150 × 90 picture.
    expect(spot.x).toBeCloseTo(85 - 75, 6)
    expect(spot.z).toBeCloseTo(45 - 45, 6)
    expect(spot.maxWidth).toBeCloseTo(110 - FACE_INSET * 2, 6)
    expect(spot.maxHeight).toBeCloseTo(70 - 12, 6)
    const body = r.layers.find((layer) => layer.role === 'body')!
    expect(spot.y).toBeCloseTo(body.top, 6)
    expect(spot.top).toBeCloseTo(r.height, 6)
  })

  it('lies on whatever stands in the middle of the body, so it is never buried', () => {
    const raised = tile.replace('</svg>', '<rect x="60" y="30" width="50" height="30" fill="#ffffff"/></svg>')
    const r = relief(raised, size)
    const spot = artFaceSpot(r, size, 13)
    expect(spot.y).toBeCloseTo(r.height, 6)
    expect(spot.y).toBeGreaterThan(r.layers.find((layer) => layer.role === 'body')!.top)
  })

  it('takes the whole footprint when it cannot tell where the body is', () => {
    const spot = artFaceSpot({ layers: [], height: 18 }, size, 13)
    expect(spot.x).toBe(0)
    expect(spot.z).toBe(0)
    expect(spot.maxWidth).toBeCloseTo(150 - FACE_INSET * 2, 6)
    expect(spot.y).toBe(18)
  })
})

describe('the block a name takes under its shape', () => {
  const picture = (inner: string, attrs = '') => `<svg viewBox="0 0 100 100" data-height="20"${attrs}>${inner}</svg>`
  const filled = picture('<rect x="0" y="0" width="100" height="100" fill="#3d6dff" data-role="body"/>')

  it('is one line under a person, at the caption gap, as wide as its text', () => {
    const node = createNode({ layerId: 'l', kind: 'person', label: 'Customer' })
    const block = captionBlock(node)!
    const { fontSize, bold, italic } = node.style
    expect(block.gap).toBe(CAPTION_GAP)
    expect(block.depth).toBeCloseTo(LINE_HEIGHT * fontSize, 6)
    expect(block.width).toBeCloseTo(layoutText('Customer', fontSize, CAPTION_MIN_WIDTH, fontVariant(bold, italic)).width, 6)
    expect(block.width).toBeGreaterThan(0)
    expect(block.width).toBeLessThanOrEqual(CAPTION_MIN_WIDTH)
  })

  it('wraps where the scene wraps: at the width of the shape, or 140 for a narrow one', () => {
    const name = 'Order confirmation service for returning customers'
    const narrow = createNode({ layerId: 'l', kind: 'actor', label: name })
    const wide = createNode({ layerId: 'l', kind: 'image', label: name, size: { width: 400, depth: 150, height: 6 } })
    const a = captionBlock(narrow)!
    const b = captionBlock(wide)!
    expect(a.depth).toBeGreaterThan(LINE_HEIGHT * narrow.style.fontSize * 1.5)
    expect(a.width).toBeLessThanOrEqual(CAPTION_MIN_WIDTH)
    expect(b.depth).toBeCloseTo(LINE_HEIGHT * wide.style.fontSize, 6)
    expect(b.width).toBeGreaterThan(CAPTION_MIN_WIDTH)
  })

  it('follows the font: larger and bold text takes more room', () => {
    const plain = createNode({ layerId: 'l', kind: 'person', label: 'Reviewer' })
    const bold = { ...plain, style: { ...plain.style, bold: true } }
    const large = { ...plain, style: { ...plain.style, fontSize: plain.style.fontSize * 2 } }
    expect(captionBlock(bold)!.width).toBeGreaterThan(captionBlock(plain)!.width)
    expect(captionBlock(large)!.width).toBeCloseTo(captionBlock(plain)!.width * 2, 6)
    expect(captionBlock(large)!.depth).toBeCloseTo(captionBlock(plain)!.depth * 2, 6)
  })

  it('is one line for a name with accents that is drawn on one line', () => {
    // In the app this caption is one line, 135.4 wide (the widest ink of the laid-out text).
    const node = createNode({ layerId: 'l', kind: 'person', label: 'Señor Ångström café naïve' })
    expect(node.style.fontSize).toBe(13)
    const block = captionBlock(node)!
    expect(block.depth).toBeCloseTo(LINE_HEIGHT * 13, 6)
    expect(block.width).toBeGreaterThan(135)
    expect(block.width).toBeLessThan(CAPTION_MIN_WIDTH)
    // bold, the same name does not fit the line and is drawn on two
    expect(captionBlock({ ...node, style: { ...node.style, bold: true } })!.depth).toBeCloseTo(LINE_HEIGHT * 13 * 2, 6)
  })

  it('is what the scene draws: white space around the name does not count, an empty name has no block', () => {
    const node = createNode({ layerId: 'l', kind: 'person', label: '  Customer \n' })
    expect(captionBlock(node)).toEqual(captionBlock({ ...node, label: 'Customer' }))
    expect(captionBlock({ ...node, label: '   ' })).toBeNull()
    expect(captionBlock({ ...node, label: '' })).toBeNull()
  })

  it('is null for a name that is not under its shape', () => {
    for (const kind of ['roundedBox', 'cylinder', 'zone', 'text', 'note'] as const) {
      expect(captionBlock(createNode({ layerId: 'l', kind, label: 'Name' }))).toBeNull()
    }
    const onFace = createNode({ layerId: 'l', artSvg: picture('<rect x="0" y="0" width="100" height="100" fill="#3d6dff" data-role="body"/>', ' data-label="face"'), label: 'Name' })
    expect(onFace.kind).toBe('art')
    expect(captionBlock(onFace)).toBeNull()
  })

  it('names a picture at the size its kind sets, under the picture', () => {
    const node = createNode({ layerId: 'l', artSvg: filled, label: 'Planner' })
    const block = captionBlock(node)!
    expect(node.style.fontSize).toBe(17)
    expect(block.gap).toBeCloseTo(CAPTION_GAP, 6)
    expect(block.depth).toBeCloseTo(LINE_HEIGHT * 17, 6)
  })

  it('measures the gap from where the picture ends, not from the box it is fitted into', () => {
    // The picture stops 20 short of the south edge of its 100 x 100 box.
    const short = createNode({ layerId: 'l', artSvg: picture('<rect x="10" y="0" width="80" height="80" fill="#3d6dff" data-role="body"/>'), label: 'Planner' })
    const south = Math.max(...nodeFootprint(short).map((p) => p.z))
    expect(south).toBeCloseTo(30, 1)
    const block = captionBlock(short)!
    // The caption is drawn 8 below the box, so its top is footprint south + gap = half the depth + 8.
    expect(south + block.gap).toBeCloseTo(short.size.depth / 2 + CAPTION_GAP, 6)
    expect(block.gap).toBeCloseTo(CAPTION_GAP + 20, 1)
    // Stretching the box does not stretch the picture: the room to spare is part of the gap.
    const tall = { ...short, size: { ...short.size, depth: 200 } }
    const tallSouth = Math.max(...nodeFootprint(tall).map((p) => p.z))
    expect(tallSouth + captionBlock(tall)!.gap).toBeCloseTo(100 + CAPTION_GAP, 6)
  })

  it('says where the footprint ends, which is what the gap is measured from', () => {
    const person = createNode({ layerId: 'l', kind: 'person', label: 'Customer' })
    expect(footprintSouth(person)).toBe(person.size.depth / 2)
    const short = createNode({ layerId: 'l', artSvg: picture('<rect x="10" y="0" width="80" height="80" fill="#3d6dff" data-role="body"/>'), label: 'Planner' })
    expect(footprintSouth(short)).toBeCloseTo(Math.max(...nodeFootprint(short).map((p) => p.z)), 6)
    expect(footprintSouth(short)).toBeLessThan(short.size.depth / 2)
    // the top of the caption, for anyone placing something under a shape
    expect(footprintSouth(short) + captionBlock(short)!.gap).toBeCloseTo(short.size.depth / 2 + CAPTION_GAP, 6)
    expect(footprintSouth(person) + captionBlock(person)!.gap).toBeCloseTo(person.size.depth / 2 + CAPTION_GAP, 6)
  })
})

describe('the block a standing tag is cut to', () => {
  it('is the predicted block, as wide as its longest word, while the text has not said otherwise', () => {
    expect(tagBlock({ width: 72, height: 18 }, null)).toEqual({ width: 72, height: 18 })
    // "Compliance" at 36 on the tag of a box 100 wide: one line, wider than the 84 that the other lines wrap at.
    const estimate = layoutText('Compliance', 36, 84, 'bold')
    expect(estimate.lines).toBe(1)
    expect(estimate.width).toBeGreaterThan(84)
    expect(tagBlock(estimate, null)).toEqual({ width: estimate.width, height: estimate.height })
  })

  it('is the block the text was really drawn in once it has said so, wider or narrower than predicted', () => {
    // eight arrows at size 15: predicted 72 wide, painted 113.7 wide by the system's font
    expect(tagBlock({ width: 72, height: 18 }, { width: 113.7, height: 18 })).toEqual({ width: 113.7, height: 18 })
    expect(tagBlock({ width: 120, height: 18 }, { width: 70, height: 36 })).toEqual({ width: 70, height: 36 })
  })

  it('keeps the prediction when the text reports an empty block', () => {
    expect(tagBlock({ width: 72, height: 18 }, { width: 0, height: 0 })).toEqual({ width: 72, height: 18 })
  })
})

describe('the name under a shape that is one long word', () => {
  it('takes one line as wide as the word, wider than the room that a name wraps at', () => {
    const node = createNode({ layerId: 'l', kind: 'person', label: 'Compliance', style: { fontSize: 36 } })
    const { bold, italic } = node.style
    const block = captionBlock(node)!
    expect(block.depth).toBeCloseTo(LINE_HEIGHT * 36, 6)
    expect(block.width).toBeCloseTo(layoutText('Compliance', 36, Infinity, fontVariant(bold, italic)).width, 6)
    expect(block.width).toBeGreaterThan(CAPTION_MIN_WIDTH)
  })

  it('leaves a name of several short words as it was: three lines, none wider than the room', () => {
    const node = createNode({ layerId: 'l', kind: 'person', label: 'Head of the team for pages', style: { fontSize: 36 } })
    const block = captionBlock(node)!
    expect(block.depth).toBeCloseTo(3 * LINE_HEIGHT * 36, 6)
    expect(block.width).toBeLessThanOrEqual(CAPTION_MIN_WIDTH)
  })
})

describe('the name under a shape, in the monospace font', () => {
  it('keeps the spaces before its words and is as many of the font\'s advances wide as its line has characters', () => {
    const node = createNode({ layerId: 'l', kind: 'person', label: '  ┌──┐' })
    const { fontSize } = node.style
    // In the usual font the spaces go, and a box character is allowed a whole em.
    expect(captionBlock(node)!.width).toBeCloseTo(4 * fontSize, 6)
    node.style.font = 'mono'
    expect(captionBlock(node)!.width).toBeCloseTo(6 * MONO_ADVANCE * fontSize, 6)
  })
})

describe('the tab under the title of a zone, on the stage', () => {
  const zone = { size: { width: 440, depth: 300, height: 4 }, rotation: 0, fontSize: 15, signWidth: 0, radius: undefined, cut: false, lineWidth: 2, walls: 1, frame: 'brackets' as const }
  const block = { width: 118, height: 18 }

  it('is the plate of the one rule, its sides read from the middle of the zone as the title is', () => {
    const tab = titleTab(zone, block)!
    const title = cornerTitle(zone.size, zone.fontSize)
    expect(tab).toEqual({ west: -220 + 6, north: -150 + 6, east: title.x + 118 + 12, south: title.z + 18 + 6, corners: zoneTab(zone, block)!.corners })
  })

  it('is nothing where the rule answers none', () => {
    expect(titleTab({ ...zone, rotation: 30 }, block)).toBeNull()
  })

  it('reads the outline of a plate that is cut to a round floor from the middle of the zone too', () => {
    const pill = { ...zone, radius: 150 }
    const ruled = zoneTab(pill, block)!
    const tab = titleTab(pill, block)!
    expect(ruled.cut!.length).toBeGreaterThan(3)
    expect(tab.cut).toEqual(ruled.cut!.map(({ x, z }) => ({ x: x - 220, z: z - 150 })))
    expect([tab.west, tab.north]).toEqual([ruled.west - 220, ruled.north - 150])
  })
})
