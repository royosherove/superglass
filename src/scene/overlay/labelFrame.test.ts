import { describe, expect, it } from 'vitest'
import { artworkFor, buildRelief } from '../../art'
import { MONO_ADVANCE } from '../../look/mono'
import { createDocument, createNode } from '../../model/defaults'
import { nodeStandingHeight } from '../../model/geometry'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument, NodeItem, ShapeKind } from '../../model/types'
import { EDGE_LABEL } from '../edges/look'
import { artFaceSpot, CAPTION_GAP, CORNER_INSET, faceLabelBox, FLOAT_GAP, LABEL_LIFT, nameTop } from '../nodes/labelLayout'
import { edgeLabelFrame, labelOnArtFace, nodeLabelFrame } from './labelFrame'

function docWith(kind: ShapeKind, patch: Partial<NodeItem> = {}): { doc: ArchDocument; node: NodeItem } {
  const doc = createDocument()
  const node = { ...createNode({ kind, layerId: doc.layers[0].id, x: 100, z: 40 }), ...patch }
  doc.nodes[node.id] = node
  return { doc, node }
}

describe('label frame of a shape', () => {
  it('puts a face label on the middle of the top face, nearly as wide as the footprint', () => {
    const { doc, node } = docWith('roundedBox')
    const frame = nodeLabelFrame(doc, node)
    expect(frame.anchor).toEqual({ x: 100, y: node.size.height + LABEL_LIFT, z: 40 })
    const outer = frame.wrapWidth! + frame.padX * 2
    expect(outer).toBeLessThan(node.size.width)
    expect(outer).toBeGreaterThan(node.size.width * 0.9)
    expect([frame.alignX, frame.alignY, frame.textAlign, frame.hug, frame.backed]).toEqual([0.5, 0.5, 'center', false, false])
    expect(frame.fontSize).toBe(node.style.fontSize)
  })

  it('wraps where the drawn label wraps, for every kind of face', () => {
    for (const kind of ['box', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'pipe', 'note'] as const) {
      const { doc, node } = docWith(kind)
      const frame = nodeLabelFrame(doc, node)
      expect(frame.wrapWidth, kind).toBe(faceLabelBox(kind, node.size, node.style.fontSize).maxWidth)
      // The editor frames that room and never sticks out of the footprint.
      expect(frame.wrapWidth! + frame.padX * 2, kind).toBeLessThanOrEqual(node.size.width)
    }
  })

  it('shrinks the text like the drawn label does when it would not fit, and follows what is typed', () => {
    const { doc, node } = docWith('roundedBox', { label: 'Short' })
    expect(nodeLabelFrame(doc, node).fontSize).toBe(node.style.fontSize)
    const long = 'A very long label that needs many more lines than a box this size can hold on its face'
    const typed = nodeLabelFrame(doc, node, { text: long })
    expect(typed.fontSize).toBeLessThan(node.style.fontSize)
    expect(typed.fontSize).toBeGreaterThanOrEqual(node.style.fontSize * 0.6 - 1e-9)
    // The stored label, not the typed text, when nothing is being typed.
    node.label = long
    expect(nodeLabelFrame(doc, node).fontSize).toBe(typed.fontSize)
  })

  it('leaves words in the monospace font at full size where they fit by that font\'s advance, as the drawn label does', () => {
    const { doc, node } = docWith('roundedBox')
    const { fontSize } = node.style
    // A line of box characters that just fits the face in the monospace font; the usual font allows each a whole em.
    const room = faceLabelBox(node.kind, node.size, fontSize).maxWidth
    node.label = '─'.repeat(Math.floor(room / (MONO_ADVANCE * fontSize)))
    expect(nodeLabelFrame(doc, node).fontSize).toBeLessThan(fontSize)
    node.style.font = 'mono'
    expect(nodeLabelFrame(doc, node).fontSize).toBe(fontSize)
  })

  it('never shrinks free text, and lays it on the sheet', () => {
    const { doc, node } = docWith('text', { label: 'word '.repeat(60) })
    const frame = nodeLabelFrame(doc, node)
    expect(frame.fontSize).toBe(node.style.fontSize)
    expect(frame.anchor.y).toBe(LABEL_LIFT)
    expect([frame.alignX, frame.alignY]).toEqual([0.5, 0.5])
  })

  it('hangs a caption below the south edge, on the sheet, for "below" kinds', () => {
    for (const kind of ['person', 'actor', 'image'] as const) {
      const { doc, node } = docWith(kind)
      const frame = nodeLabelFrame(doc, node)
      expect(frame.anchor, kind).toEqual({ x: 100, y: LABEL_LIFT, z: 40 + node.size.depth / 2 + CAPTION_GAP })
      expect([frame.alignX, frame.alignY, frame.textAlign], kind).toEqual([0.5, 0, 'center'])
      expect(frame.wrapWidth, kind).toBeGreaterThanOrEqual(node.size.width)
      // Only as wide as the caption itself, so the frame does not dwarf a short one.
      expect(frame.hug, kind).toBe(true)
    }
  })

  it('starts a zone title in the north-west corner, left-aligned', () => {
    const { doc, node } = docWith('zone')
    const frame = nodeLabelFrame(doc, node)
    expect(frame.anchor.x).toBe(100 - node.size.width / 2 + CORNER_INSET)
    expect(frame.anchor.z).toBe(40 - node.size.depth / 2 + CORNER_INSET)
    expect(frame.anchor.y).toBe(node.size.height + LABEL_LIFT)
    expect([frame.alignX, frame.alignY, frame.textAlign, frame.hug]).toEqual([0, 0, 'left', true])
  })

  it('starts the title of a zone with round corners past the arc of its corner, where the title is drawn', () => {
    const plain = docWith('zone')
    const round = docWith('zone', { size: { width: 600, depth: 400, height: plain.node.size.height }, style: { ...plain.node.style, radius: 60 } })
    const frame = nodeLabelFrame(round.doc, round.node)
    expect(frame.anchor.x).toBeCloseTo(100 - 300 + CORNER_INSET + 24, 9)
    expect(frame.anchor.z).toBe(40 - 200 + CORNER_INSET)
    expect(frame.wrapWidth).toBeCloseTo(600 - 2 * (CORNER_INSET + 24), 9)
  })

  it('stays level under a rotated shape: under the south of the stage, as the shape stands', () => {
    const { doc, node } = docWith('person', { rotation: 90 })
    const frame = nodeLabelFrame(doc, node)
    expect(frame.anchor.x).toBeCloseTo(100)
    expect(frame.anchor.z).toBeCloseTo(40 + nameTop(node))
    expect(frame.right).toEqual({ x: 1, y: 0, z: 0 })
    expect(frame.down).toEqual({ x: 0, y: 0, z: 1 })
    // Rotated a quarter, the shape stands as deep as it was wide: the name begins the gap under that.
    expect(nameTop(node)).toBeGreaterThanOrEqual(CAPTION_GAP)
    const upright = docWith('person')
    expect(nodeLabelFrame(upright.doc, upright.node).anchor.z).toBe(40 + upright.node.size.depth / 2 + CAPTION_GAP)
  })

  it('follows the layer elevation and the lift', () => {
    const { doc, node } = docWith('box', { lift: 30 })
    doc.layers.push({ ...doc.layers[0], id: 'upper' })
    node.layerId = 'upper'
    expect(nodeLabelFrame(doc, node).anchor.y).toBe(doc.settings.layerSpacing + 30 + node.size.height + LABEL_LIFT)
  })

  describe('with floating labels turned on', () => {
    it('floats face labels above the shape on a tag, facing the camera, in the 3D view', () => {
      const { doc, node } = docWith('box')
      doc.settings.labelMode = 'billboard'
      const frame = nodeLabelFrame(doc, node, { in3d: true })
      expect(frame.right).toBeNull()
      expect(frame.down).toBeNull()
      expect(frame.anchor).toEqual({ x: 100, y: node.size.height + FLOAT_GAP, z: 40 })
      // The bottom of the text sits on the anchor, and the tag hugs the text.
      expect([frame.alignX, frame.alignY, frame.hug, frame.backed]).toEqual([0.5, 1, true, true])
    })

    it('still lays them flat in the 2D view', () => {
      const { doc, node } = docWith('box')
      doc.settings.labelMode = 'billboard'
      expect(nodeLabelFrame(doc, node).right).not.toBeNull()
      expect(nodeLabelFrame(doc, node, { in3d: false }).backed).toBe(false)
    })

    it('leaves a caption under its shape: floating over it, it would cover the picture it names', () => {
      const { doc, node } = docWith('person')
      doc.settings.labelMode = 'billboard'
      const frame = nodeLabelFrame(doc, node, { in3d: true })
      expect(frame.right).not.toBeNull()
      expect(frame.backed).toBe(false)
    })

    it('stands a zone title and free text up on their own spot, with no tag: they have no body to float above', () => {
      const zone = docWith('zone')
      zone.doc.settings.labelMode = 'billboard'
      const title = nodeLabelFrame(zone.doc, zone.node, { in3d: true })
      expect([title.right, title.down]).toEqual([null, null])
      // Its foot at the corner it lies in, its left edge where the title starts.
      expect(title.anchor).toEqual({
        x: 100 - zone.node.size.width / 2 + CORNER_INSET,
        y: zone.node.size.height + LABEL_LIFT,
        z: 40 - zone.node.size.depth / 2 + CORNER_INSET,
      })
      expect([title.alignX, title.alignY, title.textAlign, title.hug, title.backed]).toEqual([0, 1, 'left', true, false])
      expect(title.wrapWidth).toBe(nodeLabelFrame(zone.doc, zone.node).wrapWidth)

      const text = docWith('text', { label: 'Remember this' })
      text.doc.settings.labelMode = 'billboard'
      const free = nodeLabelFrame(text.doc, text.node, { in3d: true })
      expect([free.right, free.down]).toEqual([null, null])
      expect(free.anchor).toEqual({ x: 100, y: LABEL_LIFT, z: 40 })
      expect([free.alignX, free.alignY, free.textAlign, free.backed]).toEqual([0.5, 1, 'center', false])
      expect(free.fontSize).toBe(text.node.style.fontSize)
      // The flat view is exactly what is drawn: nothing stands up there.
      expect(nodeLabelFrame(text.doc, text.node).right).not.toBeNull()
      expect(nodeLabelFrame(zone.doc, zone.node, { in3d: false }).right).not.toBeNull()
    })
  })

  describe('seen from near level, where nothing flat can be read', () => {
    it('floats a name on a face above its shape on a tag, whatever the labels setting', () => {
      const { doc, node } = docWith('box')
      expect(doc.settings.labelMode).not.toBe('billboard')
      const frame = nodeLabelFrame(doc, node, { in3d: true, low: true })
      expect([frame.right, frame.down]).toEqual([null, null])
      expect(frame.anchor).toEqual({ x: 100, y: node.size.height + FLOAT_GAP, z: 40 })
      expect([frame.alignX, frame.alignY, frame.hug, frame.backed]).toEqual([0.5, 1, true, true])
    })

    it('floats a caption above its shape as well, as wide as it wraps lying down', () => {
      const { doc, node } = docWith('person', { lift: 30 })
      const lying = nodeLabelFrame(doc, node, { in3d: true })
      const frame = nodeLabelFrame(doc, node, { in3d: true, low: true })
      expect([frame.right, frame.down]).toEqual([null, null])
      expect(frame.anchor).toEqual({ x: 100, y: 30 + node.size.height + FLOAT_GAP, z: 40 })
      expect([frame.alignX, frame.alignY, frame.hug, frame.backed]).toEqual([0.5, 1, true, true])
      expect(frame.wrapWidth).toBe(lying.wrapWidth)
    })

    it('stands a zone title and free text up on their own spot', () => {
      for (const kind of ['zone', 'text'] as const) {
        const { doc, node } = docWith(kind)
        const frame = nodeLabelFrame(doc, node, { in3d: true, low: true })
        expect(frame.right, kind).toBeNull()
        expect([frame.alignY, frame.backed], kind).toEqual([1, false])
      }
    })

    it('changes nothing in the 2D view, which is never seen from the side', () => {
      for (const kind of ['box', 'person', 'zone', 'text'] as const) {
        const { doc, node } = docWith(kind)
        expect(nodeLabelFrame(doc, node, { low: true }), kind).toEqual(nodeLabelFrame(doc, node))
      }
    })
  })
})

describe('label frame of a shape made of artwork', () => {
  const picture = (root: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 90" data-height="26"${root}>` +
    '<rect x="2" y="2" width="136" height="86" rx="14" fill="#3d6dff" data-role="body"/>' +
    '<circle cx="110" cy="45" r="20" fill="#ffd23f"/></svg>'

  function artwork(root: string, patch: Partial<NodeItem> = {}): { doc: ArchDocument; node: NodeItem } {
    const doc = createDocument()
    const node = { ...createNode({ artSvg: picture(root), layerId: doc.layers[0].id, x: 100, z: 40, label: 'Billing' }), ...patch }
    doc.nodes[node.id] = node
    return { doc, node }
  }

  it('hangs the name under the shape as a caption, unless the artwork says otherwise', () => {
    const { doc, node } = artwork('')
    expect(node.kind).toBe('art')
    expect(labelOnArtFace(node)).toBe(false)
    const frame = nodeLabelFrame(doc, node)
    expect(frame.anchor).toEqual({ x: 100, y: LABEL_LIFT, z: 40 + node.size.depth / 2 + CAPTION_GAP })
    expect([frame.alignX, frame.alignY, frame.textAlign, frame.hug]).toEqual([0.5, 0, 'center', true])
    // Captions stay captions when labels float…
    doc.settings.labelMode = 'billboard'
    // …unless the shape says it of its own name: that one floats over the picture, in any size.
    for (const fontSize of [15, 18, 22]) {
      const own = { ...node, style: { ...node.style, fontSize, labelMode: 'billboard' as const } }
      const floating = nodeLabelFrame(doc, own, { in3d: true })
      expect([floating.right, floating.backed]).toEqual([null, true])
      expect(floating.anchor.y).toBeGreaterThan(node.size.height)
      expect(nodeLabelFrame(doc, own).right).not.toBeNull()
    }
    expect(nodeLabelFrame(doc, node, { in3d: true }).right).not.toBeNull()
    // …until the view is so low that they could not be read: then the name floats above the whole picture,
    // which stands taller than its base.
    const floating = nodeLabelFrame(doc, node, { in3d: true, low: true })
    expect(floating.right).toBeNull()
    expect(floating.anchor).toEqual({ x: 100, y: nodeStandingHeight(node) + FLOAT_GAP, z: 40 })
    expect(nodeStandingHeight(node)).toBeGreaterThan(node.size.height)
    expect([floating.alignY, floating.backed]).toEqual([1, true])
  })

  it('lays the name on the face where the scene draws it: on the body, on top of what stands there', () => {
    const { doc, node } = artwork(' data-label="face"')
    expect(labelOnArtFace(node)).toBe(true)
    const art = artworkFor(node)
    if (!art) throw new Error('the artwork did not parse')
    const spot = artFaceSpot(buildRelief(art, node.size), node.size, node.style.fontSize)
    const frame = nodeLabelFrame(doc, node)
    expect(frame.anchor).toEqual({ x: 100 + spot.x, y: spot.y + LABEL_LIFT, z: 40 + spot.z })
    // The yellow disc stands a step taller than the body, under the right-hand end of the name: the name clears it.
    expect(spot.y).toBeGreaterThan(node.size.height)
    expect(frame.wrapWidth).toBe(spot.maxWidth)
    expect([frame.alignX, frame.alignY, frame.textAlign, frame.hug, frame.backed]).toEqual([0.5, 0.5, 'center', false, false])
  })

  it('lifts with the shape, and stays level on a rotated one', () => {
    const { doc, node } = artwork(' data-label="face"', { rotation: 90, lift: 30, position: { x: 0, z: 0 } })
    const upright = artwork(' data-label="face"', { position: { x: 0, z: 0 } })
    const frame = nodeLabelFrame(doc, node)
    const plain = nodeLabelFrame(upright.doc, upright.node)
    expect(frame.anchor.y).toBeCloseTo(plain.anchor.y + 30, 9)
    // A quarter turn of the shape leaves the text's baseline running east.
    expect(frame.right).toEqual({ x: 1, y: 0, z: 0 })
  })

  it('floats the name above the tallest part of the relief when labels face the camera', () => {
    const { doc, node } = artwork(' data-label="face"')
    doc.settings.labelMode = 'billboard'
    const art = artworkFor(node)
    if (!art) throw new Error('the artwork did not parse')
    const spot = artFaceSpot(buildRelief(art, node.size), node.size, node.style.fontSize)
    const frame = nodeLabelFrame(doc, node, { in3d: true })
    expect(frame.right).toBeNull()
    expect(frame.anchor).toEqual({ x: 100 + spot.x, y: spot.top + FLOAT_GAP, z: 40 + spot.z })
    expect([frame.alignY, frame.backed]).toEqual([1, true])
  })

  it('follows the shape when it is resized', () => {
    const { doc, node } = artwork(' data-label="face"')
    const before = nodeLabelFrame(doc, node)
    // Twice the size, in proportion: a picture is fitted into its shape, never stretched.
    const bigger = { ...node, size: { ...node.size, width: node.size.width * 2, depth: node.size.depth * 2 } }
    const after = nodeLabelFrame(doc, bigger)
    expect(after.wrapWidth).toBeGreaterThan((before.wrapWidth ?? 0) * 1.8)
  })
})

/** The size of the text on a connector while neither it nor its drawing says one. */
const USUAL = connectorTextSize(undefined, {})

describe('label frame of a connector', () => {
  it('is a camera-facing field centred on the route’s label spot, as wide as its text', () => {
    const labelAt = { x: 10, y: 12, z: -30 }
    const frame = edgeLabelFrame({ labelAt } as Parameters<typeof edgeLabelFrame>[0], USUAL)
    expect(frame.anchor).toBe(labelAt)
    expect([frame.right, frame.down, frame.wrapWidth]).toEqual([null, null, null])
    expect([frame.alignX, frame.alignY, frame.hug, frame.backed]).toEqual([0.5, 0.5, true, true])
  })

  it('is the size of the plate the connector label is drawn on, with text of the size it is handed', () => {
    for (const size of [USUAL, USUAL * 2]) {
      const frame = edgeLabelFrame({ labelAt: { x: 0, y: 0, z: 0 } } as Parameters<typeof edgeLabelFrame>[0], size)
      expect([frame.fontSize, frame.padX, frame.padY, frame.radius]).toEqual([size, EDGE_LABEL.padX, EDGE_LABEL.padY, EDGE_LABEL.cornerRadius])
    }
  })
})

describe('label frame of a shape whose style says how its own name is shown', () => {
  /** A shape that says this of its own name, in a drawing whose names are shown the other way. */
  function against(kind: ShapeKind, own: 'flat' | 'billboard', patch: Partial<NodeItem> = {}): { doc: ArchDocument; node: NodeItem } {
    const made = docWith(kind, patch)
    made.doc.settings.labelMode = own === 'flat' ? 'billboard' : 'flat'
    made.node.style = { ...made.node.style, labelMode: own }
    return made
  }

  it('lies on its shape where it says flat, in a drawing whose names float: no tag in the field', () => {
    const { doc, node } = against('box', 'flat')
    const frame = nodeLabelFrame(doc, node, { in3d: true })
    expect(frame.right).not.toBeNull()
    expect(frame.down).not.toBeNull()
    expect(frame.backed).toBe(false)
  })

  it('floats on a tag where it says billboard, in a drawing whose names lie', () => {
    const { doc, node } = against('box', 'billboard')
    const frame = nodeLabelFrame(doc, node, { in3d: true })
    expect([frame.right, frame.down]).toEqual([null, null])
    expect(frame.anchor).toEqual({ x: 100, y: node.size.height + FLOAT_GAP, z: 40 })
    expect([frame.hug, frame.backed]).toEqual([true, true])
  })

  it('still lies in the 2D view, whatever it says', () => {
    const { doc, node } = against('box', 'billboard')
    expect(nodeLabelFrame(doc, node).right).not.toBeNull()
    expect(nodeLabelFrame(doc, node, { in3d: false }).backed).toBe(false)
  })

  it('stands up from near level all the same where it says flat: nothing flat can be read there', () => {
    const { doc, node } = against('box', 'flat')
    const frame = nodeLabelFrame(doc, node, { in3d: true, low: true })
    expect([frame.right, frame.down]).toEqual([null, null])
    expect(frame.backed).toBe(true)
  })

  it.each(['zone', 'text'] as const)('stands the words of a %s up by its own word, and lays them by its own word', (kind) => {
    const up = against(kind, 'billboard', { label: 'Night shift' })
    expect(nodeLabelFrame(up.doc, up.node, { in3d: true }).right).toBeNull()
    const down = against(kind, 'flat', { label: 'Night shift' })
    expect(nodeLabelFrame(down.doc, down.node, { in3d: true }).right).not.toBeNull()
  })
})
