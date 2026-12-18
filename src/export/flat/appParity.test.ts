import { describe, expect, it } from 'vitest'
import { artworkFor, buildRelief } from '../../art'
import { nodeFootprint } from '../../geometry/outline'
import { zoneTitle } from '../../geometry/zoneTitle'
import { BASIC_KINDS, createDocument, createNode, KINDS } from '../../model/defaults'
import type { NodeItem, ShapeKind } from '../../model/types'
import { artFaceSpot, CAPTION_GAP, captionBlock, captionWidth, CORNER_INSET, cornerLabelWidth, FACE_INSET, faceLabelBox } from '../../scene/nodes/labelLayout'
import { fitScale, fontVariant, LINE_HEIGHT as APP_LINE_HEIGHT, MIN_FIT as APP_MIN_FIT } from '../../scene/nodes/textFit'
import { fitText, keepsWordsWhole, LINE_HEIGHT, MIN_FIT } from '../text'
import { buildFlatDiagram } from './build'
import { CAPTION_GAP as FLAT_CAPTION_GAP, LABEL_PAD, labelBox } from './symbols'
import { ROBOT_ART, TILE_ART } from './testDiagrams'

/**
 * The flat exports lay labels out by the same rules as the 3D scene (scene/nodes/labelLayout.ts and
 * textFit.ts), so that an exported label wraps and shrinks the way it does on screen. The rules are written
 * down twice, because the exporters must not depend on scene code; this test is what keeps the two copies
 * equal. When it fails, the scene's rules changed: bring flat/symbols.ts and text.ts back in line.
 */

const KINDS_TO_CHECK = [...BASIC_KINDS, 'image', 'art'] as ShapeKind[]
const SIZES: Array<[number, number]> = [
  [160, 80],
  [120, 120],
  [64, 72],
  [440, 300],
  [20, 14],
  [300, 40],
]

describe('label layout matches the app', () => {
  it('uses the same insets, gaps and line height', () => {
    expect(LABEL_PAD).toBe(FACE_INSET)
    expect(FLAT_CAPTION_GAP).toBe(CAPTION_GAP)
    expect(zoneTitle({ width: 300, fontSize: 15 })).toMatchObject({ west: CORNER_INSET, north: CORNER_INSET, east: CORNER_INSET })
    expect(LINE_HEIGHT).toBe(APP_LINE_HEIGHT)
    expect(MIN_FIT).toBe(APP_MIN_FIT)
  })

  it('gives every kind the same room for its label', () => {
    for (const kind of KINDS_TO_CHECK) {
      for (const [width, depth] of SIZES) {
        for (const fontSize of [13, 15, 20]) {
          const size = { width, depth, height: 28 }
          const box = labelBox(kind, width, depth, fontSize)
          const where = `${kind} ${width}x${depth} @${fontSize}`
          const placement = kind === 'text' ? 'face' : KINDS[kind].labelPlacement
          if (placement === 'below') {
            expect(box.width, where).toBe(captionWidth(size))
            expect(box.y, where).toBe(depth / 2 + CAPTION_GAP)
            expect(box.height, where).toBe(Infinity)
          } else if (placement === 'corner') {
            expect(box.width, where).toBe(cornerLabelWidth(size, fontSize))
            expect([box.x, box.y], where).toEqual([-width / 2 + CORNER_INSET, -depth / 2 + CORNER_INSET])
            expect(box.height, where).toBe(Infinity)
          } else {
            const app = faceLabelBox(kind, size, fontSize)
            expect(box.width, where).toBeCloseTo(app.maxWidth, 9)
            expect(box.height, where).toBe(app.maxHeight)
          }
        }
      }
    }
  })

  it('shrinks labels to the same size', () => {
    const labels = [
      'API gateway',
      'Person writing code for the new pull request',
      'PRODUCTION ISSUE',
      'A much longer label that cannot possibly fit on a box of this size at the usual font size',
      'Supercalifragilisticexpialidocious',
      'front-end rendering service (edge)',
      'Two\nlines',
      'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen',
    ]
    for (const kind of ['roundedBox', 'diamond', 'ellipse', 'cloud', 'hexagon', 'parallelogram', 'cylinder', 'pipe', 'note'] as ShapeKind[]) {
      const { width, depth } = KINDS[kind].size
      for (const label of labels) {
        for (const [bold, italic] of [
          [true, false],
          [false, false],
          [true, true],
        ] as const) {
          const fontSize = 15
          const app = faceLabelBox(kind, { width, depth, height: 28 }, fontSize)
          const expected = fitScale(label, fontSize, app.maxWidth, app.maxHeight, fontVariant(bold, italic))
          const box = labelBox(kind, width, depth, fontSize)
          const fitted = fitText(label, fontSize, box.width, box.height, bold, { italic, wholeWords: keepsWordsWhole('face', label) })
          expect(fitted.fontSize / fontSize, `${kind}: "${label}" ${bold ? 'bold' : 'regular'}${italic ? ' italic' : ''}`).toBeCloseTo(expected, 6)
        }
      }
    }
  })

  /** The flat label of one shape, drawn alone. */
  const flatLabel = (node: NodeItem) => {
    const doc = createDocument('Parity')
    doc.nodes[node.id] = { ...node, layerId: doc.layers[0].id }
    return buildFlatDiagram(doc).layers[0].shapes[0].label!
  }

  it('gives a name under a shape the room the stage gives it (captionBlock)', () => {
    // a picture that stops 20 short of the south edge of its 100 x 100 box
    const short = '<svg viewBox="0 0 100 100" data-height="20"><rect x="10" y="0" width="80" height="80" fill="#3d6dff" data-role="body"/></svg>'
    const nodes = [
      createNode({ id: 'person', layerId: 'x', kind: 'person', label: 'Customer' }),
      createNode({ id: 'actor', layerId: 'x', kind: 'actor', label: 'Order confirmation service for returning customers' }),
      createNode({ id: 'image', layerId: 'x', kind: 'image', label: 'Screenshot of the checkout', size: { width: 400, depth: 150 } }),
      createNode({ id: 'robot', layerId: 'x', artSvg: ROBOT_ART, label: 'Planner' }),
      createNode({ id: 'bold', layerId: 'x', artSvg: ROBOT_ART, label: 'A bold name that goes on for more than one line', style: { bold: true, italic: true, fontSize: 22 } }),
      createNode({ id: 'short', layerId: 'x', artSvg: short, label: 'Stops short', size: { width: 100, depth: 200 } }),
    ]
    for (const node of nodes) {
      const block = captionBlock(node)!
      const label = flatLabel(node)
      const south = node.kind === 'art' ? Math.min(node.size.depth / 2, Math.max(...nodeFootprint(node).map((p) => p.z))) : node.size.depth / 2
      expect(label.valign, node.id).toBe('top')
      // it starts where the stage starts it …
      expect(label.y, node.id).toBeCloseTo(south + block.gap, 6)
      // … wraps to the same number of lines, and is given the same room
      expect(label.lines.length * label.lineHeight, node.id).toBeCloseTo(block.depth, 6)
      expect(label.height, node.id).toBeCloseTo(block.depth, 6)
      expect(label.width / block.width, node.id).toBeCloseTo(1, 2)
      expect(label.fontSize, node.id).toBe(node.style.fontSize)
    }
    // the picture that stops short: its footprint ends above the box, and the caption is where the stage draws it
    expect(Math.max(...nodeFootprint(nodes[5]).map((p) => p.z))).toBeLessThan(100)
    expect(flatLabel(nodes[5]).y).toBeCloseTo(100 + CAPTION_GAP, 6)
  })

  it('puts a name on the face of artwork where the stage puts it (artFaceSpot)', () => {
    // a body that is off to one side of its picture: the name goes on the body, not on the middle of the shape
    const offCentre = '<svg viewBox="0 0 200 100" data-height="16" data-label="face"><rect x="100" y="10" width="96" height="80" fill="#1f3a8a" data-role="body"/><circle cx="40" cy="50" r="30" fill="#ffd23f"/></svg>'
    for (const node of [createNode({ id: 'tile', layerId: 'x', artSvg: TILE_ART, label: 'On the face' }), createNode({ id: 'off', layerId: 'x', artSvg: offCentre, label: 'Name' })]) {
      const art = artworkFor(node)!
      const spot = artFaceSpot(buildRelief(art, node.size, node.style.fill), node.size, node.style.fontSize)
      const label = flatLabel(node)
      expect([label.x, label.y], node.id).toEqual([spot.x, spot.z])
      expect(label.maxWidth, node.id).toBe(spot.maxWidth)
      expect(label.height, node.id).toBeLessThanOrEqual(spot.maxHeight)
      expect(label.valign, node.id).toBe('middle')
    }
    const off = flatLabel(createNode({ id: 'off', layerId: 'x', artSvg: offCentre, label: 'Name' }))
    expect(off.x).toBeGreaterThan(20)
  })
})
