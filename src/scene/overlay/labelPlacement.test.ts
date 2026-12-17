import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { NodeItem, ShapeKind, Vec3 } from '../../model/types'
import { nodeLabelFrame } from './labelFrame'
import type { LabelFrame } from './labelFrame'
import { editorMetrics, MIN_FONT_PX, placeLabel } from './labelPlacement'
import type { EditorBox, Projector } from './labelPlacement'

const BOX: EditorBox = { width: 200, height: 40, padX: 0, padY: 0 }

/** Orthographic camera looking straight down: the 2D view. World x → screen x, world z → screen y. */
function topDown(zoom: number, origin = { x: 500, y: 300 }): Projector {
  return (p) => ({ x: origin.x + p.x * zoom, y: origin.y + p.z * zoom, behind: false })
}

/** Orthographic camera raised `elevationDeg` above the horizon and turned `azimuthDeg` about the vertical. */
function orbit(zoom: number, elevationDeg: number, azimuthDeg = 0): Projector {
  const el = (elevationDeg * Math.PI) / 180
  const az = (azimuthDeg * Math.PI) / 180
  return (p) => {
    const x = p.x * Math.cos(az) + p.z * Math.sin(az)
    const z = -p.x * Math.sin(az) + p.z * Math.cos(az)
    return { x: 500 + x * zoom, y: 300 + (z * Math.sin(el) - p.y * Math.cos(el)) * zoom, behind: false }
  }
}

/** Pinhole camera at height `h` looking straight down, focal length `f` in pixels. */
function pinholeDown(h: number, f: number): Projector {
  return (p) => {
    const depth = h - p.y
    return { x: 500 + (p.x * f) / depth, y: 300 + (p.z * f) / depth, behind: depth <= 0 }
  }
}

function frameOf(kind: ShapeKind, patch: Partial<NodeItem> = {}, floating = false): LabelFrame {
  const doc = createDocument()
  if (floating) doc.settings.labelMode = 'billboard'
  const node = { ...createNode({ kind, layerId: doc.layers[0].id, x: 100, z: 40 }), ...patch }
  doc.nodes[node.id] = node
  return nodeLabelFrame(doc, node, { in3d: floating })
}

describe('label placement', () => {
  const face = (rotation = 0) => frameOf('roundedBox', { rotation })

  it('in the 2D view sits exactly on the label at the view zoom', () => {
    const p = placeLabel(face(), topDown(2), BOX)!
    expect(p.x).toBeCloseTo(500 + 100 * 2)
    expect(p.y).toBeCloseTo(300 + 40 * 2)
    expect(p.scale).toBeCloseTo(2)
    expect(p.angle).toBeCloseTo(0)
    expect(p.inView).toBe(true)
  })

  it('in the 2D view stays level on a rotated shape', () => {
    for (const rotation of [30, -90, 150, 180]) expect(Math.abs(placeLabel(face(rotation), topDown(1), BOX)!.angle)).toBeCloseTo(0)
  })

  it('stays upright and at full scale when the label is seen at a slant', () => {
    const p = placeLabel(face(30), orbit(1.5, 35, 45), BOX)!
    expect(p.angle).toBeCloseTo(0)
    expect(p.scale).toBeCloseTo(1.5)
  })

  it('keeps its scale when the camera looks along the label (side view)', () => {
    // Elevation 0 looking along world Z: the label's own depth axis projects to nothing.
    const p = placeLabel(face(), orbit(2, 0, 0), BOX)!
    expect(p.scale).toBeCloseTo(2)
    expect(p.angle).toBeCloseTo(0)
  })

  it('measures the true scale off-centre under a perspective camera', () => {
    const frame = frameOf('roundedBox', { position: { x: 600, z: 350 } })
    const p = placeLabel(frame, pinholeDown(1000, 800), BOX)!
    // Focal length over depth: unaffected by how far from the middle of the view the label is.
    expect(p.scale).toBeCloseTo(800 / (1000 - frame.anchor.y), 3)
    expect(p.angle).toBeCloseTo(0)
  })

  it('centres on the text block, not on the anchor, for corner and caption labels', () => {
    const frame = frameOf('zone')
    const anchor = topDown(2)(frame.anchor)!
    const p = placeLabel(frame, topDown(2), { width: 300, height: 50, padX: 10, padY: 5 })!
    // Top-left of the text on the anchor: the box centre is half the text block further right and down.
    expect(p.x).toBeCloseTo(anchor.x + (300 - 20) / 2)
    expect(p.y).toBeCloseTo(anchor.y + (50 - 10) / 2)
  })

  it('keeps a caption under its shape as the shape turns: level, and growing down the screen', () => {
    const frame = frameOf('person', { rotation: 90 })
    const anchor = topDown(1)(frame.anchor)!
    const p = placeLabel(frame, topDown(1), { width: 140, height: 20, padX: 0, padY: 0 })!
    expect(p.x).toBeCloseTo(anchor.x)
    expect(p.y).toBeCloseTo(anchor.y + 10)
    expect(Math.abs(p.angle)).toBeCloseTo(0)
  })

  it('places a floating label by pixels from its anchor, bottom edge of the text on it', () => {
    const frame = frameOf('box', {}, true)
    const project = orbit(1, 30, 20)
    const anchor = project(frame.anchor)!
    const p = placeLabel(frame, project, { width: 120, height: 30, padX: 8, padY: 3 })!
    expect(p.x).toBeCloseTo(anchor.x)
    // The text block is 24 tall and ends on the anchor: the centre is half of that above it.
    expect(p.y).toBeCloseTo(anchor.y - 12)
    expect(p.angle).toBe(0)
  })

  it('reports labels behind the camera and survives a missing scene', () => {
    const behind: Projector = (p: Vec3) => ({ x: p.x, y: p.z, behind: true })
    expect(placeLabel(face(), behind, BOX)!.inView).toBe(false)
    expect(placeLabel(face(), () => null, BOX)).toBeNull()
  })
})

describe('editor size', () => {
  it('scales with the view: as wide as the label’s room appears on screen, text at the same scale', () => {
    for (const kind of ['roundedBox', 'diamond', 'cloud'] as const) {
      const frame = frameOf(kind)
      const node = createNode({ kind, layerId: 'l' })
      const m = editorMetrics(frame, 1.5)
      expect(m.width, kind).toBeCloseTo((frame.wrapWidth! + frame.padX * 2) * 1.5)
      expect(m.width, kind).toBeLessThanOrEqual(node.size.width * 1.5)
      expect(m.maxWidth, kind).toBeNull()
      expect(m.fontSize, kind).toBeCloseTo(node.style.fontSize * 1.5)
      expect(m.cramped, kind).toBe(false)
    }
  })

  it('wraps where the label wraps: text width and font scale together', () => {
    const frame = frameOf('roundedBox')
    for (const scale of [0.8, 1, 2.5]) {
      const m = editorMetrics(frame, scale)
      expect((m.width! - m.padX * 2) / m.fontSize).toBeCloseTo(frame.wrapWidth! / frame.fontSize)
    }
  })

  it('hugs the text of a floating label, up to where it wraps', () => {
    const frame = frameOf('box', {}, true)
    const m = editorMetrics(frame, 2)
    expect(m.width).toBeNull()
    expect(m.maxWidth).toBeCloseTo(frame.wrapWidth! * 2 + m.padX * 2)
  })

  it('says the width at which the lines of a text set from the left break, the title of a zone and a monospace name, apart from the width of the box; a centred name and a text of one line have none', () => {
    const title = editorMetrics(frameOf('zone'), 2)
    expect(title.lineRoom).toBeGreaterThan(0)
    expect(title.lineRoom).toBe(title.maxWidth)
    const mono = editorMetrics(frameOf('person', { style: { ...createNode({ kind: 'person', layerId: 'one' }).style, font: 'mono' } }), 2)
    expect(mono.lineRoom).toBeGreaterThan(0)
    expect(mono.lineRoom).toBe(mono.maxWidth)
    expect(editorMetrics(frameOf('person'), 2).lineRoom).toBeNull()
    expect(editorMetrics({ ...frameOf('zone'), wrapWidth: null }, 2).lineRoom).toBeNull()
  })

  it('lets a connector label be as wide as its text', () => {
    const m = editorMetrics({ ...frameOf('roundedBox'), wrapWidth: null, hug: true }, 1)
    expect([m.width, m.maxWidth]).toEqual([null, null])
  })

  it('scales its padding and corners with the view', () => {
    const frame = frameOf('roundedBox')
    const m = editorMetrics(frame, 2)
    expect([m.padX, m.padY, m.radius]).toEqual([frame.padX * 2, frame.padY * 2, frame.radius * 2])
  })

  it('stops shrinking once the label is too small to type into', () => {
    const frame = frameOf('roundedBox')
    const m = editorMetrics(frame, 0.2)
    expect(m.cramped).toBe(true)
    expect(m.fontSize).toBe(MIN_FONT_PX)
    // A small field of its own: as wide as its text, with more room to wrap in than the tiny label has.
    expect(m.width).toBeNull()
    expect(m.maxWidth).toBeGreaterThan(frame.wrapWidth! * 0.2 + frame.padX * 0.4)
    // Just big enough is not cramped.
    expect(editorMetrics(frame, MIN_FONT_PX / frame.fontSize).cramped).toBe(false)
  })
})
