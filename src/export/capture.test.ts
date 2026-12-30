import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { drawingOf } from '../geometry/testing/homeLoops'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { contentBounds, nodeStandingHeight, sheetRect } from '../model/geometry'
import { layerElevation } from '../model/layers'
import { nameAsDrawn } from '../model/linkedDiagram'
import type { ArchDocument } from '../model/types'
import { sameContent } from '../persistence/wholeDocument'
import { loadSample, SAMPLES } from '../samples'
import { useDiagramTransition } from '../scene/diagramTransition'
import { CAPTION_GAP, captionBlock, nameOnStage } from '../scene/nodes/labelLayout'
import { wordsComingMark } from '../scene/nodes/wordsComing'
import { boxCorners, loopsBox } from '../scene/stage/bounds'
import { FOV_DEG, FULL_TAN, ISO_AZIMUTH, ISO_POLAR } from '../scene/stage/constants'
import { distanceForScale, orbitOffset } from '../scene/stage/math'
import { frameContent } from '../scene/stage/rig/framing'
import { nameColumns, namePlate, NAMES_BACK_OFF, plateCorners } from '../scene/stage/sheets/namePlate'
import { keepLayerNames } from '../scene/stage/sheets/nameTabs'
import { layerSheet } from '../scene/stage/sheets/sheetBox'
import { roughTabWidth, TAB, tabLabel } from '../scene/stage/sheets/tabSlide'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useWorkspaceNames } from '../ui/linkedDiagram/workspaceNames'
import {
  borrowDocument,
  clampCaptureSize,
  containScale,
  FIT_MARGIN,
  fitFrame,
  framedPoints,
  FRAMINGS,
  framingAsked,
  hideCutNames,
  frameTurn,
  inkBackground,
  leavesCanvasPictureOut,
  MAX_CAPTURE_PIXELS,
  MAX_CAPTURE_SIDE,
  stagePoints,
  stillFit,
  textBeingLaidOut,
  TURN_MARGIN,
  withNothingTakenOut,
  whenDiagramIsSteady,
  withCaptureLock,
  captionBand,
} from './capture'
import { resolveImageSize } from './image'

describe('clampCaptureSize', () => {
  it('rounds to whole pixels and leaves a reasonable size alone', () => {
    expect(clampCaptureSize(1920, 1080)).toEqual({ width: 1920, height: 1080 })
    expect(clampCaptureSize(1919.6, 1080.4)).toEqual({ width: 1920, height: 1080 })
  })

  it('never returns less than one pixel, whatever it is given', () => {
    expect(clampCaptureSize(0, -5)).toEqual({ width: 1, height: 1 })
    expect(clampCaptureSize(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ width: 1, height: 1 })
  })

  it('shrinks to the graphics card limit and keeps the shape', () => {
    const size = clampCaptureSize(8000, 4000, 4096)
    expect(size).toEqual({ width: 4096, height: 2048 })
  })

  it('does not trust a card that claims more than the exporter allows', () => {
    const size = clampCaptureSize(20000, 100, 16384)
    expect(size.width).toBe(MAX_CAPTURE_SIDE)
    expect(size.height).toBe(Math.floor((100 * MAX_CAPTURE_SIDE) / 20000))
  })

  it('stays inside the pixel budget', () => {
    const size = clampCaptureSize(8192, 8192, 16384)
    expect(size.width * size.height).toBeLessThanOrEqual(MAX_CAPTURE_PIXELS)
    expect(size.width).toBe(size.height)
    expect(size.width).toBe(5760)
  })

  it('offers nothing a browser would hand back smaller: the budget is the largest canvas it gives, 7680 × 4320', () => {
    expect(MAX_CAPTURE_PIXELS).toBe(7680 * 4320)
    expect(clampCaptureSize(7680, 4320, 16384)).toEqual({ width: 7680, height: 4320 })
    // Four times a 2212 × 1370 stage: the size that used to be announced and then refused.
    const large = clampCaptureSize(2212 * 4, 1370 * 4, 16384)
    expect(large.width * large.height).toBeLessThanOrEqual(7680 * 4320)
    expect(large.width / large.height).toBeCloseTo(2212 / 1370, 2)
  })
})

describe('inkBackground', () => {
  it('leaves the ink alone on the diagram’s own background', () => {
    expect(inkBackground(undefined, '#0f2440')).toBeNull()
    expect(inkBackground('document', '#0f2440')).toBeNull()
    expect(inkBackground('#0f2440', '#0f2440')).toBeNull()
    expect(inkBackground(' #0F2440 ', '#0f2440')).toBeNull()
    expect(inkBackground('#fff', '#ffffff')).toBeNull()
  })

  it('works the ink out for the colour the picture will stand on', () => {
    expect(inkBackground('#ffffff', '#0f2440')).toBe('#ffffff')
    expect(inkBackground('#FFF', '#0f2440')).toBe('#ffffff')
    expect(inkBackground('#101820', '#f4f5f7')).toBe('#101820')
  })

  it('takes a see-through picture of a dark diagram to be going on a light page, and leaves a light diagram as it is', () => {
    expect(inkBackground('transparent', '#0f2440')).toBe('#ffffff')
    expect(inkBackground('transparent', '#f4f5f7')).toBeNull()
    expect(inkBackground('transparent', '#ffffff')).toBeNull()
  })

  it('does not take anything else for a colour', () => {
    expect(inkBackground('white', '#0f2440')).toBeNull()
    expect(inkBackground('#12', '#0f2440')).toBeNull()
  })
})

describe('leavesCanvasPictureOut', () => {
  it('keeps the canvas picture on the own background of the drawing, and leaves it out over a see-through one and over a colour that was asked', () => {
    expect(leavesCanvasPictureOut('document')).toBe(false)
    expect(leavesCanvasPictureOut('transparent')).toBe(true)
    expect(leavesCanvasPictureOut('#0f2440')).toBe(true)
  })
})

describe('frameTurn', () => {
  const SAME = { x: 1, y: 1 }
  /** A camera as the rig places it: at `position`, looking at `target`, the right way up. */
  const cameraAt = (position: [number, number, number], target: [number, number, number], aspect = 16 / 9) => {
    const camera = new THREE.PerspectiveCamera(35, aspect, 1, 100000)
    camera.position.set(...position)
    camera.lookAt(...target)
    camera.updateMatrixWorld(true)
    return camera
  }
  /** The corners of a sheet `width` by `depth` on the ground, centred on (cx, cz). */
  const sheet = (width: number, depth: number, cx = 0, cz = 0) =>
    [-1, 1].flatMap((sx) => [-1, 1].map((sz) => new THREE.Vector3(cx + (sx * width) / 2, 0, cz + (sz * depth) / 2)))
  const headings = Array.from({ length: 73 }, (_, i) => i * 5)
  /** How far towards the edge the points reach when the camera has gone `degrees` round `pivot`. */
  const reachAt = (points: THREE.Vector3[], position: [number, number, number], target: [number, number, number], pivot: { x: number; z: number }, degrees: number) => {
    const angle = THREE.MathUtils.degToRad(degrees)
    const about = (p: [number, number, number]): [number, number, number] => {
      const dx = p[0] - pivot.x
      const dz = p[2] - pivot.z
      return [pivot.x + dx * Math.cos(angle) - dz * Math.sin(angle), p[1], pivot.z + dx * Math.sin(angle) + dz * Math.cos(angle)]
    }
    const camera = cameraAt(about(position), about(target))
    return Math.max(...points.map((point) => {
      const at = point.clone().project(camera)
      return Math.max(Math.abs(at.x), Math.abs(at.y))
    }))
  }

  it('turns about the middle of what is in the picture, wherever the camera happens to look', () => {
    const points = sheet(2000, 600, 300, -100)
    // Looking at a point well off the middle of the sheet, as the rig's focus is after a pan.
    const camera = cameraAt([300, 2600, 3200], [700, 0, 250])
    expect(frameTurn(points, camera, SAME, [0]).pivot).toEqual({ x: 300, z: -100 })
  })

  it('leaves a round diagram at the size the stage shows it', () => {
    const points = sheet(900, 900)
    const camera = cameraAt([0, 2200, 3000], [0, 0, 0])
    expect(frameTurn(points, camera, SAME, headings).zoom).toBe(1)
  })

  it('zooms a long diagram out just far enough to stay in the frame all the way round', () => {
    const points = sheet(3000, 700)
    const position: [number, number, number] = [0, 2400, 3300]
    const target: [number, number, number] = [0, 0, 0]
    const camera = cameraAt(position, target)
    const pivot = { x: 0, z: 0 }
    const worst = Math.max(...headings.map((degrees) => reachAt(points, position, target, pivot, degrees)))
    // Without help it leaves the frame: end-on, the near end of a long sheet comes closer and lower.
    expect(worst).toBeGreaterThan(1)
    const { zoom } = frameTurn(points, camera, SAME, headings)
    expect(zoom).toBeLessThan(1)
    expect(worst * zoom).toBeCloseTo(1 - TURN_MARGIN, 6)
  })

  it('tries each heading as the camera would see it after going that far round', () => {
    // One heading, checked against a camera that was really moved there.
    const points = sheet(3000, 700)
    const position: [number, number, number] = [0, 2400, 3300]
    const target: [number, number, number] = [0, 0, 0]
    for (const degrees of [90, -90, 35]) {
      const seen = reachAt(points, position, target, { x: 0, z: 0 }, degrees)
      const { zoom } = frameTurn(points, cameraAt(position, target), SAME, [degrees])
      expect(zoom).toBeCloseTo(Math.min(1, (1 - TURN_MARGIN) / seen), 6)
    }
  })

  it('keeps a first frame that is nearer the edge than the margin as near, and no nearer', () => {
    const points = sheet(900, 900)
    const reachFrom = (distance: number) => reachAt(points, [0, distance, distance], [0, 0, 0], { x: 0, z: 0 }, 0)
    // Close enough that the sheet all but touches the edge of the frame: nearer than the margin a turn keeps.
    let distance = 4000
    while (reachFrom(distance) < 0.97) distance *= 0.99
    const position: [number, number, number] = [0, distance, distance]
    const first = reachFrom(distance)
    expect(first).toBeGreaterThan(1 - TURN_MARGIN)
    expect(first).toBeLessThan(1)
    const worst = Math.max(...headings.map((degrees) => reachAt(points, position, [0, 0, 0], { x: 0, z: 0 }, degrees)))
    // Seen corner-on the sheet reaches further than seen square-on.
    expect(worst).toBeGreaterThan(first)
    const { zoom } = frameTurn(points, cameraAt(position, [0, 0, 0]), SAME, headings)
    expect(worst * zoom).toBeCloseTo(first, 6)
  })

  it('counts only what is in the picture: zoomed in on a part, the turn is about that part and is not zoomed out', () => {
    const far = sheet(200, 200, 5000, 0)
    const near = sheet(200, 200, 0, 0)
    const camera = cameraAt([0, 700, 900], [0, 0, 0])
    const framing = frameTurn([...near, ...far], camera, SAME, headings)
    expect(framing.pivot).toEqual({ x: 0, z: 0 })
    expect(framing.zoom).toBe(1)
  })

  it('accounts for a frame of another shape than the stage', () => {
    const points = sheet(1600, 1600)
    const camera = cameraAt([0, 3000, 3600], [0, 0, 0])
    const wide = frameTurn(points, camera, SAME, headings).zoom
    // A vertical frame shows the same picture squeezed to its width: there is less room at the sides.
    const tall = frameTurn(points, camera, containScale(16 / 9, 9 / 16), headings).zoom
    expect(wide).toBe(1)
    expect(tall).toBe(1)
    const long = sheet(3000, 700)
    expect(frameTurn(long, camera, containScale(16 / 9, 9 / 16), headings).zoom).toBeLessThanOrEqual(frameTurn(long, camera, SAME, headings).zoom)
  })

  it('has nothing to say when nothing is in the picture', () => {
    const camera = cameraAt([0, 700, 900], [0, 0, 0])
    expect(frameTurn([], camera, SAME, headings)).toEqual({ pivot: null, zoom: 1 })
    expect(frameTurn(sheet(100, 100, 0, 5000), camera, SAME, headings)).toEqual({ pivot: null, zoom: 1 })
  })
})

describe('containScale', () => {
  it('does nothing when the frame has the stage’s shape', () => {
    expect(containScale(1.5, 1.5)).toEqual({ x: 1, y: 1 })
  })

  it('squeezes sideways for a wider frame, so the frame shows more at the sides', () => {
    const fit = containScale(4 / 3, 16 / 9)
    expect(fit.y).toBe(1)
    expect(fit.x).toBeCloseTo(0.75, 10)
  })

  it('squeezes vertically for a narrower frame, so nothing at the sides is cropped', () => {
    const fit = containScale(16 / 9, 1)
    expect(fit.x).toBe(1)
    expect(fit.y).toBeCloseTo(9 / 16, 10)
  })

  it('never enlarges: what the stage shows always fits', () => {
    for (const [stage, frame] of [
      [0.5, 2],
      [2, 0.5],
      [1.78, 1.33],
      [1, 3],
    ]) {
      const fit = containScale(stage, frame)
      expect(fit.x).toBeLessThanOrEqual(1)
      expect(fit.y).toBeLessThanOrEqual(1)
    }
  })

  it('ignores an aspect ratio that makes no sense', () => {
    expect(containScale(0, 1)).toEqual({ x: 1, y: 1 })
    expect(containScale(1, Number.NaN)).toEqual({ x: 1, y: 1 })
  })
})

describe('fitFrame', () => {
  const room = 2 * (1 - FIT_MARGIN)

  it('fits a box above a band that is kept clear at the bottom, for the caption of a run', () => {
    const box = { minX: -0.3, maxX: 0.3, minY: -0.8, maxY: 0.8 }
    const fit = fitFrame(box, FIT_MARGIN, 0.2)
    if (!fit) throw new Error('expected a fit')
    const bottom = fit.zoom * box.minY + fit.y
    const top = fit.zoom * box.maxY + fit.y
    // What is left above the band runs from −0.6 to 1: the box is centred there, as tall as the margin allows.
    expect((bottom + top) / 2).toBeCloseTo(0.2, 10)
    expect(top - bottom).toBeCloseTo(room * 0.8, 10)
    expect(bottom).toBeGreaterThan(-1 + 2 * 0.2)
    expect(top).toBeLessThan(1)
    // A wide box is still held by the frame's sides, and only moved up.
    const wide = fitFrame({ minX: -0.9, maxX: 0.9, minY: -0.1, maxY: 0.1 }, FIT_MARGIN, 0.2)
    expect(wide?.zoom).toBeCloseTo(room / 1.8, 10)
    expect(wide?.y).toBeCloseTo(0.2, 10)
    // No band, or one that is not a number, is the whole frame; and never more than half of it.
    expect(fitFrame(box, FIT_MARGIN, 0)).toEqual(fitFrame(box))
    expect(fitFrame(box, FIT_MARGIN, Number.NaN)).toEqual(fitFrame(box))
    expect(fitFrame(box, FIT_MARGIN, 3)).toEqual(fitFrame(box, FIT_MARGIN, 0.5))
  })

  it('keeps as much of the frame clear as the caption of a run needs there, and none without one', () => {
    const stage = { width: 1400, height: 900 }
    expect(captionBand(null, stage, stage)).toBe(0)
    expect(captionBand({ text: '   ' }, stage, stage)).toBe(0)
    // 160 pixels of the stage, at the frame's scale: the same share of the frame at any size of the same shape.
    expect(captionBand({ text: 'CI goes red.' }, stage, stage)).toBeCloseTo(160 / 900, 10)
    expect(captionBand({ text: 'CI goes red.' }, stage, { width: 2800, height: 1800 })).toBeCloseTo(160 / 900, 10)
    expect(captionBand({ text: 'CI goes red.', size: 'large' }, stage, stage)).toBeCloseTo(224 / 900, 10)
    // A frame of another shape shows the stage smaller, and the caption with it.
    expect(captionBand({ text: 'CI goes red.' }, stage, { width: 700, height: 900 })).toBeCloseTo(80 / 900, 10)
    expect(captionBand({ text: 'CI goes red.' }, { width: 0, height: 0 }, stage)).toBe(0)
  })

  it('enlarges a small box until its longer side fills the frame, less the margin', () => {
    const fit = fitFrame({ minX: -0.5, maxX: 0.5, minY: -0.2, maxY: 0.2 })
    expect(fit?.zoom).toBeCloseTo(room, 10)
    expect(fit?.x).toBeCloseTo(0, 10)
    expect(fit?.y).toBeCloseTo(0, 10)
  })

  it('centres a box that sits off to one side', () => {
    const box = { minX: 0.2, maxX: 0.6, minY: -0.9, maxY: -0.5 }
    const fit = fitFrame(box)
    if (!fit) throw new Error('expected a fit')
    // After the zoom and the shift the box is centred and exactly as large as the margin allows.
    const left = fit.zoom * box.minX + fit.x
    const right = fit.zoom * box.maxX + fit.x
    const bottom = fit.zoom * box.minY + fit.y
    const top = fit.zoom * box.maxY + fit.y
    expect(left + right).toBeCloseTo(0, 10)
    expect(bottom + top).toBeCloseTo(0, 10)
    expect(right - left).toBeCloseTo(room, 10)
    expect(top - bottom).toBeCloseTo(room, 10)
  })

  it('zooms out for a diagram that runs past the frame', () => {
    const fit = fitFrame({ minX: -3, maxX: 3, minY: -1, maxY: 1 })
    expect(fit?.zoom).toBeCloseTo(room / 6, 10)
    expect(fit?.zoom).toBeLessThan(1)
  })

  it('has no answer for a box without a size', () => {
    expect(fitFrame({ minX: 0.3, maxX: 0.3, minY: 0, maxY: 1 })).toBeNull()
    expect(fitFrame({ minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity })).toBeNull()
    expect(fitFrame({ minX: Number.NaN, maxX: 1, minY: 0, maxY: 1 })).toBeNull()
  })
})

describe('framedPoints', () => {
  function twoLayers() {
    const doc = createDocument('Frames')
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    const a = createNode({ id: 'n_a', layerId: doc.layers[0].id, x: -200, z: 0 })
    const b = createNode({ id: 'n_b', layerId: upper.id, x: 300, z: 100, size: { height: 60 } })
    doc.nodes[a.id] = a
    doc.nodes[b.id] = b
    const edge = createEdge({ id: 'e_ab', source: 'n_a', target: 'n_b' })
    doc.edges[edge.id] = edge
    return doc
  }

  const extent = (points: Array<{ x: number; y: number; z: number }>) => ({
    minX: Math.min(...points.map((p) => p.x)),
    maxX: Math.max(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxY: Math.max(...points.map((p) => p.y)),
  })

  it('covers every visible shape, from the ground to the top of the highest one', () => {
    const box = extent(framedPoints(twoLayers(), false))
    expect(box.minX).toBe(-280)
    expect(box.maxX).toBe(380)
    expect(box.minY).toBe(0)
    expect(box.maxY).toBe(240 + 60)
  })

  it('counts every shape by its own corners: over a shape on the ground no point stands as high as a shape on the layer above', () => {
    const { edges: _lines, ...rest } = twoLayers()
    const doc = { ...rest, edges: {} }
    const overTheLow = framedPoints(doc, false).filter((point) => point.x < 0)
    expect(Math.max(...overTheLow.map((point) => point.y))).toBe(nodeStandingHeight(doc.nodes.n_a))
  })

  it('takes in the sheets when they are drawn, which reach well past the shapes', () => {
    const without = extent(framedPoints(twoLayers(), false))
    const withSheets = extent(framedPoints(twoLayers(), true))
    expect(withSheets.minX).toBeLessThan(without.minX)
    expect(withSheets.maxX).toBeGreaterThan(without.maxX)
  })

  it('leaves hidden layers out', () => {
    const doc = twoLayers()
    doc.layers[1].visible = false
    const box = extent(framedPoints(doc, false))
    expect(box.maxX).toBe(-120)
    expect(box.maxY).toBe(28)
  })

  it('still has something to frame in an empty diagram', () => {
    expect(framedPoints(createDocument('Empty'), false).length).toBeGreaterThanOrEqual(8)
  })

  it('leaves out layers the stage has not revealed yet, with their sheets and the connectors that reach them', () => {
    const doc = twoLayers()
    // Looking down from far above with "reveal" on, only the upper layer is in the picture.
    const absent = new Set([doc.layers[0].id])
    const box = extent(framedPoints(doc, false, absent))
    expect(box.minX).toBe(220)
    expect(box.maxX).toBe(380)
    expect(box.minY).toBe(240)
    expect(box.maxY).toBe(240 + 60)
    const sheets = framedPoints(doc, true, absent)
    expect(Math.min(...sheets.map((p) => p.y))).toBe(240)
    // The document itself is not touched, and a set that names every layer is not believed.
    expect(doc.layers[0].visible).toBe(true)
    const all = new Set(doc.layers.map((layer) => layer.id))
    expect(extent(framedPoints(doc, false, all))).toEqual(extent(framedPoints(doc, false)))
  })

  it('makes room for the relief of a shape made of artwork, which stands taller than its base', () => {
    const doc = createDocument('Token')
    const artSvg =
      '<svg viewBox="0 0 80 80" data-height="20"><rect width="80" height="80" fill="#336699" data-role="body"/>' +
      '<circle cx="40" cy="40" r="20" fill="#ffffff"/><circle cx="40" cy="40" r="8" fill="#ff0000"/></svg>'
    const node = createNode({ id: 'n_art', layerId: doc.layers[0].id, artSvg, x: 0, z: 0 })
    doc.nodes[node.id] = node
    expect(node.size.height).toBe(20)
    const box = extent(framedPoints(doc, false))
    expect(box.maxY).toBeGreaterThan(24)
    expect(box.maxY).toBeLessThanOrEqual(20 * 1.9)
    // Exactly as tall as the model says the shape stands: the stage frames and picks by the same number.
    expect(box.maxY).toBe(nodeStandingHeight(node))
    expect(box.minX).toBe(-40)
    expect(box.maxX).toBe(40)
  })

  describe('with names that lie under their shapes', () => {
    const artSvg = '<svg viewBox="0 0 80 80" data-height="20"><rect width="80" height="80" fill="#336699" data-role="body"/></svg>'
    const depths = (points: Array<{ z: number }>) => ({
      minZ: Math.min(...points.map((p) => p.z)),
      maxZ: Math.max(...points.map((p) => p.z)),
    })
    function named(label: string, rotation = 0) {
      const doc = createDocument('Names')
      const node = createNode({ id: 'n_pic', layerId: doc.layers[0].id, artSvg, x: 100, z: 50, label })
      node.rotation = rotation
      doc.nodes[node.id] = node
      const caption = captionBlock(node)
      if (!caption) throw new Error('the name of this shape is expected to lie under it')
      return { doc, node, caption }
    }

    it('reaches to the bottom of the name, and as wide as its widest line', () => {
      const { doc, node, caption } = named('Production issue tracker')
      // The name is wider than the picture it is under, and lies outside its footprint.
      expect(caption.width).toBeGreaterThan(node.size.width)
      const points = framedPoints(doc, false)
      const box = extent(points)
      expect(box.minX).toBeCloseTo(100 - caption.width / 2)
      expect(box.maxX).toBeCloseTo(100 + caption.width / 2)
      const { minZ, maxZ } = depths(points)
      expect(minZ).toBe(50 - node.size.depth / 2)
      expect(maxZ).toBeCloseTo(50 + node.size.depth / 2 + CAPTION_GAP + caption.depth)
      // It lies on the sheet: nothing is added above or below the shape.
      expect(box.minY).toBe(0)
      expect(box.maxY).toBe(nodeStandingHeight(node))
    })

    it('reaches to the ends of the line under a shape that links to a diagram, by the name that the stage draws there', () => {
      const { doc, node, caption } = named('Plan')
      Object.assign(node, { concept: 'linked-diagram', linkedDiagram: './the-long-plan-of-the-harbour-and-its-warehouses.superglass.json' })
      const known = (names: Map<string, string> | null): number => {
        useWorkspaceNames.setState({ names })
        const { minX, maxX } = extent(framedPoints(doc, false))
        expect(maxX - 100).toBeCloseTo(100 - minX)
        return maxX - minX
      }
      const file = known(null)
      const line = captionBlock({ ...node, label: nameAsDrawn(node, null) })!
      expect(line.width).toBeGreaterThan(caption.width)
      expect(file).toBeCloseTo(line.width)
      expect(depths(framedPoints(doc, false)).maxZ).toBeCloseTo(50 + node.size.depth / 2 + CAPTION_GAP + line.depth)
      // With the workspace at hand the line is the linked diagram's own name.
      expect(known(new Map([['the-long-plan-of-the-harbour-and-its-warehouses', 'Harbour']]))).toBeLessThan(file)
      useWorkspaceNames.setState({ names: undefined })
    })

    it('takes a longer name, on more lines, further down', () => {
      const short = named('Queue')
      const long = named('Production issue tracker for the whole on-call rotation')
      expect(long.caption.depth).toBeGreaterThan(short.caption.depth)
      expect(depths(framedPoints(long.doc, false)).maxZ).toBeGreaterThan(depths(framedPoints(short.doc, false)).maxZ)
    })

    it('follows a shape that is turned: its name stays level under the shape as it stands', () => {
      const { doc, node } = named('Production issue tracker', 90)
      const points = framedPoints(doc, false)
      const name = nameOnStage(node)!
      // A quarter turn leaves the name under the south of the stage, centred under the shape.
      expect(depths(points).maxZ).toBeCloseTo(50 + name.bottom)
      expect(depths(points).minZ).toBeCloseTo(50 - node.size.width / 2)
      expect(extent(points).minX).toBeCloseTo(100 - Math.max(node.size.depth / 2, name.halfWidth))
    })

    it('adds nothing for a shape without a name, or with its name on its face', () => {
      const { doc, node } = named('Queue')
      node.label = ''
      const box = createNode({ id: 'n_box', layerId: doc.layers[0].id, x: 100, z: 50, label: 'A name on the face of a box' })
      doc.nodes[box.id] = box
      const points = framedPoints(doc, false)
      expect(depths(points).maxZ).toBe(50 + Math.max(node.size.depth, box.size.depth) / 2)
      expect(extent(points).maxX).toBe(100 + Math.max(node.size.width, box.size.width) / 2)
    })

    it('counts the names of the shapes "show only" has left, and of no others', () => {
      const { doc, node, caption } = named('Production issue tracker')
      const far = createNode({ id: 'n_far', layerId: doc.layers[0].id, artSvg, x: 900, z: 400, label: 'A shape that is not shown' })
      doc.nodes[far.id] = far
      const points = framedPoints(doc, false, new Set(), new Set(['n_pic']))
      expect(extent(points).maxX).toBeCloseTo(100 + caption.width / 2)
      expect(depths(points).maxZ).toBeCloseTo(50 + node.size.depth / 2 + CAPTION_GAP + caption.depth)
    })

    it('leaves out the names on a layer the stage has not revealed', () => {
      const { doc, caption } = named('Production issue tracker')
      const upper = createLayer('Upper', 1, 'l_upper')
      doc.layers.push(upper)
      const top = createNode({ id: 'n_top', layerId: upper.id, x: 0, z: 0 })
      doc.nodes[top.id] = top
      const points = framedPoints(doc, false, new Set([doc.layers[0].id]))
      expect(depths(points).maxZ).toBe(top.size.depth / 2)
      expect(extent(points).maxX).toBeLessThan(100 + caption.width / 2)
    })
  })

  it('frames only what "show only" has left on the stage, with the connectors between those shapes', () => {
    const doc = twoLayers()
    const c = createNode({ id: 'n_c', layerId: doc.layers[0].id, x: 900, z: 0 })
    doc.nodes[c.id] = c
    const everything = extent(framedPoints(doc, false))
    expect(everything.maxX).toBe(980)
    // Only the upper shape is shown: the frame is that shape, and the connector that leads off to a hidden one is not in it.
    const one = extent(framedPoints(doc, false, new Set(), new Set(['n_b'])))
    expect(one).toEqual({ minX: 220, maxX: 380, minY: 240, maxY: 300 })
    // Both ends shown: the connector between them counts again, and the frame runs from one shape to the other.
    const two = extent(framedPoints(doc, false, new Set(), new Set(['n_a', 'n_b'])))
    expect(two.minX).toBe(-280)
    expect(two.maxX).toBe(380)
    expect(two.minY).toBe(0)
    // A set that names nothing on a visible layer is not believed.
    expect(extent(framedPoints(doc, false, new Set(), new Set(['gone'])))).toEqual(everything)
  })

  describe('with loops that reach past their shapes', () => {
    /** A home with a loop to a shape 600 to its east and one to a shape on the layer above, 600 to its south. */
    const twoLoops = () =>
      drawingOf(
        [
          { id: 'a', x: 0, z: 0 },
          { id: 'b', x: 600, z: 0 },
          { id: 'c', x: 0, z: 600, layer: 'upper' },
        ],
        [
          ['a', 'b'],
          ['a', 'c'],
        ],
      )
    const south = (points: Array<{ z: number }>) => Math.max(...points.map((point) => point.z))
    const north = (points: Array<{ z: number }>) => Math.min(...points.map((point) => point.z))

    it('the corners of the box of the drawn loops are among the points: the frame reaches as far as the loops do', () => {
      const doc = twoLoops()
      const loops = loopsBox(doc)
      expect(loops).not.toBeNull()
      const points = framedPoints(doc, false)
      for (const corner of boxCorners(loops!)) expect(points.some((point) => point.equals(corner))).toBe(true)
      // the ring to the east is wider than its two shapes of 80: it swings north of them
      expect(north(points)).toBeLessThan(-90)
      expect(north(points)).toBe(loops!.min.z)
    })

    it('a loop to a layer that the picture does not show yet is not in it, and neither is one to a shape that "show only" took off', () => {
      const doc = twoLoops()
      const without = framedPoints(doc, false, new Set(['upper']))
      expect(south(without)).toBeLessThan(300)
      expect(north(without)).toBeLessThan(-90)
      const pair = framedPoints(doc, false, new Set(), new Set(['a', 'b']))
      expect(south(pair)).toBeLessThan(300)
      expect(north(pair)).toBeLessThan(-90)
      // the home alone: no loop has both its shapes in the picture
      expect(extent(framedPoints(doc, false, new Set(), new Set(['a'])))).toEqual({ minX: -60, maxX: 60, minY: 0, maxY: doc.nodes.a.size.height })
      expect(north(framedPoints(doc, false, new Set(), new Set(['a'])))).toBe(-40)
    })

    it('a drawing with no loop has the points it had, and a loop that lies inside the box of its shapes moves no side of the frame', () => {
      const within = () => [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 500, z: 300 },
      ]
      const bare = framedPoints(drawingOf(within(), []), true)
      // The eight corners of each of the two shapes and the four of the sheet.
      expect(bare).toHaveLength(2 * 8 + 4)
      const looped = framedPoints(drawingOf(within(), [['a', 'b']]), true)
      expect(extent(looped)).toEqual(extent(bare))
      expect([north(looped), south(looped)]).toEqual([north(bare), south(bare)])
    })
  })
})

describe('framingAsked', () => {
  it('knows the view, the fit and the frame of the whole diagram, and reads every other word as the view', () => {
    expect(FRAMINGS).toEqual(['view', 'fit', 'whole'])
    for (const frame of FRAMINGS) expect(framingAsked(frame)).toBe(frame)
    for (const other of [undefined, null, '', 'Whole', 'only', 3, {}]) expect(framingAsked(other)).toBe('view')
  })
})

describe('withNothingTakenOut', () => {
  afterEach(() => useUI.setState({ shownNodeIds: null }))

  it('for the frame of the whole diagram the step finds nothing taken out, and the set lies as it was afterwards, also where the step ends in a failure', () => {
    const taken = ['n_b']
    useUI.setState({ shownNodeIds: taken })
    const found: unknown[] = []
    withNothingTakenOut(true, () => void found.push(useUI.getState().shownNodeIds))
    expect(found).toEqual([null])
    expect(useUI.getState().shownNodeIds).toBe(taken)
    expect(() =>
      withNothingTakenOut(true, () => {
        throw new Error('no fit')
      }),
    ).toThrow('no fit')
    expect(useUI.getState().shownNodeIds).toBe(taken)
  })

  it('for another frame the step finds the set as it is', () => {
    const taken = ['n_b']
    useUI.setState({ shownNodeIds: taken })
    const found: unknown[] = []
    withNothingTakenOut(false, () => void found.push(useUI.getState().shownNodeIds))
    expect(found).toEqual([taken])
    expect(useUI.getState().shownNodeIds).toBe(taken)
  })
})

describe('stagePoints', () => {
  afterEach(() => {
    keepLayerNames(true)
    useDoc.getState().setDocument(createDocument())
    useUI.setState({ shownNodeIds: null })
  })

  /** Two layers with a shape on each, on the stage in the 3D view. */
  function onStage() {
    const doc = createDocument('Stack')
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    const a = createNode({ id: 'n_a', layerId: doc.layers[0].id, x: -200, z: 0 })
    const b = createNode({ id: 'n_b', layerId: upper.id, x: 300, z: 100 })
    doc.nodes[a.id] = a
    doc.nodes[b.id] = b
    useDoc.getState().setDocument(doc)
    useUI.setState({ viewMode: '3d' })
    return sheetRect(useDoc.getState().doc)
  }

  /** The stage's camera, looking at a point of the upper layer from so far back. */
  function cameraAt(distance: number, lookAt: [number, number, number] = [0, 120, 0]) {
    const camera = new THREE.PerspectiveCamera(35, 16 / 9, 1, 100000)
    camera.position.set(lookAt[0], lookAt[1] + distance * 0.5, lookAt[2] + distance)
    camera.lookAt(...lookAt)
    camera.updateMatrixWorld()
    return camera
  }

  const stage = { width: 1600, height: 900 }
  const whole = { x: 1, y: 1 }
  const widest = (points: THREE.Vector3[]) => Math.max(...points.map((p) => p.x))

  it('counts the sheets, which reach well past the shapes, when everything is shown', () => {
    const rect = onStage()
    expect(widest(stagePoints())).toBe(rect.maxX)
    expect(rect.maxX).toBeGreaterThan(380)
  })

  it('counts the stack with the sheets hidden too while the names of the layers stay, and the shapes alone once a person switched the names off', () => {
    const rect = onStage()
    useDoc.getState().updateSettings({ showLayerPlanes: false })
    expect(widest(stagePoints())).toBe(rect.maxX)
    keepLayerNames(false)
    expect(widest(stagePoints())).toBe(380)
  })

  it('counts the sheets and no name with the sheets shown once the names are switched off', () => {
    const rect = onStage()
    const seenBy = { camera: cameraAt(5000), stage }
    const named = stagePoints(seenBy).length
    keepLayerNames(false)
    expect(stagePoints(seenBy)).toEqual(stagePoints())
    expect([widest(stagePoints()), named > stagePoints().length]).toEqual([rect.maxX, true])
  })

  it('frames only the shapes that "show only" has left, for a still and for a camera that stands still', () => {
    onStage()
    useUI.setState({ shownNodeIds: ['n_b'] })
    expect(widest(stagePoints())).toBe(380)
    expect(widest(stagePoints({ camera: cameraAt(5000), stage }))).toBe(380)
  })

  it('for the frame of the whole diagram it counts what it counts with nothing taken out, point for point, while "show only" is on', () => {
    onStage()
    const everything = stagePoints()
    useUI.setState({ shownNodeIds: ['n_b'] })
    expect(stagePoints()).not.toEqual(everything)
    expect(stagePoints(undefined, true)).toEqual(everything)
  })

  it('counts the sheets for a camera that goes round with "show only" on, when the whole stack is in its first frame', () => {
    const rect = onStage()
    useUI.setState({ shownNodeIds: ['n_b'] })
    // The sheets are still drawn, so a turn about the one shape that is shown would swing them out of the frame:
    // they are counted, and over them the names that stand on their rims as the camera goes round.
    const points = stagePoints({ camera: cameraAt(5000), stage, turning: whole })
    expect(widest(points)).toBeGreaterThanOrEqual(rect.maxX)
    expect(widest(points)).toBeLessThanOrEqual(rect.maxX + TAB.height * TAB.maxGrowth)
    expect(Math.max(...points.map((point) => point.y))).toBeGreaterThan(layerElevation(useDoc.getState().doc, 'l_upper') + TAB.height - 1e-6)
  })

  it('leaves the sheets out of a turn that begins zoomed in on the shapes that are shown: the frame cuts them already', () => {
    onStage()
    useUI.setState({ shownNodeIds: ['n_b'] })
    expect(widest(stagePoints({ camera: cameraAt(400, [300, 240, 100]), stage, turning: whole }))).toBe(380)
  })

  it('goes by the frame of the clip, which shows more at the sides than a narrower stage does', () => {
    const rect = onStage()
    useUI.setState({ shownNodeIds: ['n_b'] })
    // A tall, narrow stage cuts the stack at the sides; the 16:9 clip made from it does not.
    const narrow = { width: 270, height: 900 }
    const camera = cameraAt(3000)
    camera.aspect = narrow.width / narrow.height
    camera.updateProjectionMatrix()
    expect(widest(stagePoints({ camera, stage: narrow, turning: whole }))).toBe(380)
    const wider = containScale(narrow.width / narrow.height, 16 / 9)
    const east = widest(stagePoints({ camera, stage: narrow, turning: wider }))
    expect(east).toBeGreaterThanOrEqual(rect.maxX)
    expect(east).toBeLessThanOrEqual(rect.maxX + TAB.height * TAB.maxGrowth)
  })

  /** The stage's camera `side` degrees round from the south, looking at the stack from so far, down on it by so many degrees (up from under it when negative). */
  function cameraFrom(side: number, down: number, distance = 5000) {
    const camera = new THREE.PerspectiveCamera(35, 16 / 9, 1, 100000)
    const turn = THREE.MathUtils.degToRad(side)
    const tilt = THREE.MathUtils.degToRad(down)
    camera.position.set(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt)).multiplyScalar(distance).add(new THREE.Vector3(0, 120, 0))
    camera.lookAt(0, 120, 0)
    camera.updateMatrixWorld()
    return camera
  }

  /** A point on the stage in pixels from its middle, as the camera sees it. */
  const seen = (point: THREE.Vector3, camera: THREE.Camera) => {
    const at = point.clone().project(camera)
    return { x: (at.x * stage.width) / 2, y: (at.y * stage.height) / 2 }
  }

  /** The corner of a sheet at which the foot of its name stands for a camera so many quarter turns round from the south. */
  const footCorner = (rect: { minX: number; maxX: number; minZ: number; maxZ: number }, quarter: number): [number, number] =>
    [
      [rect.minX, rect.maxZ],
      [rect.maxX, rect.maxZ],
      [rect.maxX, rect.minZ],
      [rect.minX, rect.minZ],
    ][quarter] as [number, number]

  it.each(
    [
      ['at the height a drawing opens at', 35],
      ['level with the stack', 10],
      ['from under the stack', -20],
    ].flatMap(([height, down]) => (['south', 'east', 'north', 'west'] as const).map((from, quarter) => [`${height}, from the ${from}`, quarter, down] as [string, number, number])).concat([['straight down', 0, 90]]),
  )('keeps the names of the lowest and the top layer whole inside the frame of a camera that looks %s', (_, quarter, down) => {
    onStage()
    const doc = useDoc.getState().doc
    const camera = cameraFrom(quarter * 90, down)
    const framed = stagePoints({ camera, stage }).map((point) => seen(point, camera))
    const frame = { left: Math.min(...framed.map((p) => p.x)), right: Math.max(...framed.map((p) => p.x)), bottom: Math.min(...framed.map((p) => p.y)), top: Math.max(...framed.map((p) => p.y)) }
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    for (const layer of [doc.layers[0], doc.layers.at(-1)!]) {
      // The name hangs from the rim of its own sheet at the corner to the reader's left, its head along the edge, and faces the camera, grown until it can be read.
      const [x, z] = footCorner(layerSheet(doc, layer.id), quarter)
      const foot = new THREE.Vector3(x, layerElevation(doc, layer.id), z)
      const depth = foot.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()))
      const pixels = stage.height / (2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
      const growth = THREE.MathUtils.clamp(TAB.minTextPixels / (TAB.fontSize * pixels), 1, TAB.maxGrowth)
      const wide = roughTabWidth(tabLabel(layer.name)) * growth
      for (const [along, across] of [
        [0, 0],
        [wide, 0],
        [0, -TAB.height * growth],
        [wide, -TAB.height * growth],
      ]) {
        const at = seen(foot.clone().addScaledVector(right, along).addScaledVector(up, across), camera)
        expect(at.x, `${layer.name}: a corner of its name`).toBeLessThanOrEqual(frame.right + 1e-6)
        expect(at.x, `${layer.name}: a corner of its name`).toBeGreaterThanOrEqual(frame.left - 1e-6)
        expect(at.y, `${layer.name}: a corner of its name`).toBeLessThanOrEqual(frame.top + 1e-6)
        expect(at.y, `${layer.name}: a corner of its name`).toBeGreaterThanOrEqual(frame.bottom - 1e-6)
      }
    }
  })

  it('reckons a name where the camera it is handed sees it: outside the edge nearest that camera and under the plane of its layer', () => {
    const rect = onStage()
    const ground = layerElevation(useDoc.getState().doc, useDoc.getState().doc.layers[0].id)
    const reach = (side: number) => {
      const points = stagePoints({ camera: cameraFrom(side, 35), stage })
      const of = (pick: (point: THREE.Vector3) => number) => points.map(pick)
      return { west: Math.min(...of((p) => p.x)), east: Math.max(...of((p) => p.x)), north: Math.min(...of((p) => p.z)), south: Math.max(...of((p) => p.z)), lowest: Math.min(...of((p) => p.y)) }
    }
    // Looked down on by 35 degrees a plate hangs out from its edge by the sine of that and down by the cosine.
    const out = TAB.height * Math.sin(THREE.MathUtils.degToRad(35)) - 1e-6
    const south = reach(0)
    expect(south.south).toBeGreaterThan(rect.maxZ + out)
    expect([south.west, south.east, south.north]).toEqual([rect.minX, rect.maxX, rect.minZ])
    expect(south.lowest).toBeLessThan(ground - TAB.height * Math.cos(THREE.MathUtils.degToRad(35)) + 1e-6)
    expect(reach(90).east).toBeGreaterThan(rect.maxX + out)
    expect(reach(180).north).toBeLessThan(rect.minZ - out)
    expect(reach(270).west).toBeLessThan(rect.minX - out)
  })

  it('reckons a name at every stand of the turn for a camera that goes round: at each corner of its sheet in its turn', () => {
    onStage()
    const doc = useDoc.getState().doc
    const top = layerElevation(doc, 'l_upper')
    const rect = layerSheet(doc, 'l_upper')
    const points = stagePoints({ camera: cameraFrom(0, 35), stage, turning: whole })
    for (const quarter of [0, 1, 2, 3]) {
      const [x, z] = footCorner(rect, quarter)
      const feet = points.filter((point) => Math.abs(point.x - x) < 1e-6 && Math.abs(point.z - z) < 1e-6 && Math.abs(point.y - top) < 1e-6)
      expect(feet.length, `a foot at corner ${quarter} of the top sheet`).toBeGreaterThan(0)
    }
    // A camera that stands still sees it at one place alone.
    const still = stagePoints({ camera: cameraFrom(0, 35), stage })
    expect(points.length).toBeGreaterThan(still.length * 10)
  })
})

describe('stillFit', () => {
  afterEach(() => {
    keepLayerNames(true)
    useDoc.getState().setDocument(createDocument())
    useUI.setState({ shownNodeIds: null })
  })

  const stage = { width: 1600, height: 900 }

  /** Two layers with long names and a shape on each, on the stage in the 3D view. */
  function onStage() {
    const doc = createDocument('Stack')
    doc.layers[0].name = 'What the agent uses'
    const upper = createLayer('People and conversation', 1, 'l_upper')
    doc.layers.push(upper)
    const a = createNode({ id: 'n_a', layerId: doc.layers[0].id, x: -200, z: 0 })
    const b = createNode({ id: 'n_b', layerId: upper.id, x: 300, z: 100 })
    doc.nodes[a.id] = a
    doc.nodes[b.id] = b
    useDoc.getState().setDocument(doc)
    useUI.setState({ viewMode: '3d' })
    return useDoc.getState().doc
  }

  /** The stage's camera `side` degrees round from the south, looking down on the stack by so many degrees (up from under it when negative). */
  function cameraFrom(side: number, down: number, distance = 5000, of = stage) {
    const camera = new THREE.PerspectiveCamera(35, of.width / of.height, 1, 100000)
    const turn = THREE.MathUtils.degToRad(side)
    const tilt = THREE.MathUtils.degToRad(down)
    camera.position.set(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt)).multiplyScalar(distance).add(new THREE.Vector3(0, 120, 0))
    camera.lookAt(0, 120, 0)
    camera.updateMatrixWorld()
    return camera
  }

  it('for the frame of the whole diagram a still is fitted as with nothing taken out while "show only" is on: the names of the layers are counted', () => {
    onStage()
    const camera = cameraFrom(30, 35)
    const everything = stillFit(camera, stage)
    expect(everything).not.toBeNull()
    useUI.setState({ shownNodeIds: ['n_b'] })
    expect(stillFit(camera, stage)).not.toEqual(everything)
    expect(stillFit(camera, stage, 0, stagePoints(undefined, true), true)).toEqual(everything)
  })

  /** How far past the margin of a fitted frame the name that reaches furthest lands, as a part of half the frame: nought or less when every name is whole inside the margin. */
  function pastTheMargin(doc: ArchDocument, camera: THREE.PerspectiveCamera, fit: { zoom: number; x: number; y: number }, of = stage): number {
    const axes = { right: new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up: new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion) }
    const ahead = camera.getWorldDirection(new THREE.Vector3())
    let past = -Infinity
    for (const layer of doc.layers) {
      const y = layerElevation(doc, layer.id)
      const width = roughTabWidth(tabLabel(layer.name))
      const plate = namePlate(axes, layerSheet(doc, layer.id), width, ({ head }) => {
        const depth = new THREE.Vector3(head.x, y, head.z).sub(camera.position).dot(ahead)
        return of.height / (2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
      })
      for (const corner of plateCorners(plate, y, width)) {
        const at = new THREE.Vector3(corner.x, corner.y, corner.z).project(camera)
        past = Math.max(past, Math.abs(at.x * fit.zoom + fit.x) - (1 - FIT_MARGIN), Math.abs(at.y * fit.zoom + fit.y) - (1 - FIT_MARGIN))
      }
    }
    return past
  }

  /** The fit of a still to its drawing alone, with no name counted: what the stage showed, for a camera that sees no stack. */
  function fitOfDrawing(camera: THREE.PerspectiveCamera, shown: THREE.Vector3[], of = stage) {
    useUI.setState({ viewMode: '2d' })
    try {
      return stillFit(camera, of, 0, shown)!
    } finally {
      useUI.setState({ viewMode: '3d' })
    }
  }

  /** How far past the margin of a fitted frame the point of the drawing that reaches furthest lands, as a part of half the frame. */
  function drawingPastTheMargin(camera: THREE.PerspectiveCamera, shown: THREE.Vector3[], fit: { zoom: number; x: number; y: number }): number {
    return Math.max(
      ...shown.map((point) => {
        const at = point.clone().project(camera)
        return Math.max(Math.abs(at.x * fit.zoom + fit.x), Math.abs(at.y * fit.zoom + fit.y)) - (1 - FIT_MARGIN)
      }),
    )
  }

  it.each([
    ['a picture 480 wide', { width: 480, height: 900 }],
    ['a picture 760 wide', { width: 760, height: 900 }],
  ])('fits a still as far under nine tenths of the size its drawing alone is fitted at as its names need, with every name and the drawing whole inside the margin: %s of a stack with long names', (_, narrow) => {
    const doc = onStage()
    const camera = cameraFrom(35, 35, 5000, narrow)
    const shown = stagePoints()
    const fit = stillFit(camera, narrow, 0, shown)!
    const alone = fitOfDrawing(camera, shown, narrow)
    // The tenth that the fit of the stage gives its names is not enough here: a still gives more.
    expect(pastTheMargin(doc, camera, { ...alone, zoom: alone.zoom * NAMES_BACK_OFF }, narrow)).toBeGreaterThan(0)
    expect(fit.zoom).toBeLessThan(alone.zoom * NAMES_BACK_OFF)
    expect(pastTheMargin(doc, camera, fit, narrow)).toBeLessThanOrEqual(1e-6)
    expect(drawingPastTheMargin(camera, shown, fit)).toBeLessThanOrEqual(1e-9)
  })

  /** The stage of a window of 1280 by 720. */
  const inWindow = { width: 932, height: 584 }

  /** The camera of a stage as the drawing on it opens, with its picture squeezed for a still of another shape, as a capture squeezes it. */
  function openingCamera(of: { width: number; height: number }, picture: { width: number; height: number }) {
    const framing = frameContent('all', ISO_AZIMUTH, ISO_POLAR, of, { spatial: true, lens: true })
    if (!framing) throw new Error('the stage has a size')
    const camera = new THREE.PerspectiveCamera(FOV_DEG, of.width / of.height, 1, 1000000)
    camera.position.copy(orbitOffset(ISO_AZIMUTH, ISO_POLAR).multiplyScalar(distanceForScale(framing.scale, of.height, FULL_TAN)).add(framing.target))
    camera.lookAt(framing.target)
    camera.updateMatrixWorld()
    const squeeze = containScale(of.width / of.height, picture.width / picture.height)
    const e = camera.projectionMatrix.elements
    for (let column = 0; column < 4; column++) {
      e[column * 4] *= squeeze.x
      e[column * 4 + 1] *= squeeze.y
    }
    return camera
  }

  /**
   * The plate of every layer's name in a fitted still, in pixels of that still from its upper left corner: each
   * where the stage hangs it for the camera, in its column where its plane has one, as large as the stage draws it.
   */
  function platesInStill(doc: ArchDocument, camera: THREE.PerspectiveCamera, fit: { zoom: number; x: number; y: number }, of: { width: number; height: number }, picture: { width: number; height: number }) {
    const axes = { right: new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up: new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion) }
    const ahead = camera.getWorldDirection(new THREE.Vector3())
    const named = doc.layers.filter((layer) => layer.visible).map((layer) => ({ name: layer.name, rect: layerSheet(doc, layer.id), y: layerElevation(doc, layer.id), width: roughTabWidth(tabLabel(layer.name)) }))
    return nameColumns(named).map((column, index) => {
      const { name, y, width } = named[index]
      const plate = namePlate(axes, column.rect, width, ({ head }) => of.height / (2 * new THREE.Vector3(head.x, y, head.z).sub(camera.position).dot(ahead) * FULL_TAN), column.widest)
      const corners = plateCorners(plate, y, width, column.down).map((corner) => {
        const at = new THREE.Vector3(corner.x, corner.y, corner.z).project(camera)
        return { x: ((at.x * fit.zoom + fit.x + 1) / 2) * picture.width, y: ((1 - (at.y * fit.zoom + fit.y)) / 2) * picture.height }
      })
      const across = corners.map((corner) => corner.x)
      const down = corners.map((corner) => corner.y)
      return { name, left: Math.min(...across), right: Math.max(...across), top: Math.min(...down), bottom: Math.max(...down) }
    })
  }

  it.each([
    ['480 by 480', { width: 480, height: 480 }],
    ['760 by 540', { width: 760, height: 540 }],
  ])('fits a still of %s of the example ticket-to-pull-request, as it opens in a window of 1280 by 720, with the plate of every layer name whole inside the frame', (_, picture) => {
    useDoc.getState().setDocument(loadSample('ticket-to-pull-request')!)
    useUI.setState({ viewMode: '3d' })
    const doc = useDoc.getState().doc
    const camera = openingCamera(inWindow, picture)
    const fit = stillFit(camera, inWindow, 0, stagePoints())!
    const plates = platesInStill(doc, camera, fit, inWindow, picture)
    expect(plates.map((plate) => plate.name)).toEqual(['What the agent uses', 'The line', 'People and conversation'])
    for (const plate of plates) {
      expect(plate.left, `${plate.name} at its left`).toBeGreaterThanOrEqual(0)
      expect(plate.top, `${plate.name} at its top`).toBeGreaterThanOrEqual(0)
      expect(plate.right, `${plate.name} at its right`).toBeLessThanOrEqual(picture.width)
      expect(plate.bottom, `${plate.name} at its foot`).toBeLessThanOrEqual(picture.height)
    }
  })

  it.each([
    ['1600 by 900', { width: 1600, height: 900 }],
    ['480 by 480', { width: 480, height: 480 }],
  ])('fits a still of %s of the example agent-platform-2027 with no space between its layers with its eight names whole inside the frame, as one column: each under the one before from the top layer down, all ending at one line', (_, picture) => {
    const sample = loadSample('agent-platform-2027')!
    sample.settings.layerSpacing = 0
    useDoc.getState().setDocument(sample)
    useUI.setState({ viewMode: '3d' })
    const doc = useDoc.getState().doc
    const camera = openingCamera(inWindow, picture)
    const fit = stillFit(camera, inWindow, 0, stagePoints())!
    const plates = platesInStill(doc, camera, fit, inWindow, picture)
    expect(plates).toHaveLength(8)
    for (const plate of plates) {
      expect(plate.left, `${plate.name} at its left`).toBeGreaterThanOrEqual(0)
      expect(plate.top, `${plate.name} at its top`).toBeGreaterThanOrEqual(0)
      expect(plate.right, `${plate.name} at its right`).toBeLessThanOrEqual(picture.width)
      expect(plate.bottom, `${plate.name} at its foot`).toBeLessThanOrEqual(picture.height)
    }
    // The top layer is the last of the document: its name is the first of the column.
    const column = [...plates].reverse()
    column.slice(1).forEach((plate, index) => {
      const above = column[index]
      expect(plate.top, `${plate.name} under ${above.name}`).toBeGreaterThanOrEqual(above.bottom)
      expect(plate.right, `${plate.name} ends where ${above.name} ends`).toBeCloseTo(above.right, 6)
    })
  })

  it.each([
    ['as a drawing opens', 35, 35],
    ['from the east', 90, 35],
    ['from the north-east', 135, 35],
    ['from the north-west', 225, 35],
    ['from the south-west', 315, 35],
    ['from the east, level with the stack', 90, 5],
    ['from under the stack', 35, -20],
    ['straight down', 0, 89],
  ])('fits a still around the name of every layer where the camera of that still sees it: %s no name is cut by the frame or lies in its margin', (_, side, down) => {
    const doc = onStage()
    const camera = cameraFrom(side, down)
    const fit = stillFit(camera, stage)
    if (!fit) throw new Error('the stack is in front of the camera')
    expect(pastTheMargin(doc, camera, fit)).toBeLessThanOrEqual(1e-6)
  })

  it('fits a still above the band that the caption of a run takes, and has no answer for a camera that stands inside the drawing', () => {
    const doc = onStage()
    const camera = cameraFrom(35, 35)
    const plain = stillFit(camera, stage)!
    const banded = stillFit(camera, stage, 0.2)!
    expect(banded.zoom).toBeLessThanOrEqual(plain.zoom)
    expect(banded.y).toBeGreaterThan(plain.y)
    expect(pastTheMargin(doc, camera, plain)).toBeLessThanOrEqual(1e-6)
    expect(stillFit(cameraFrom(35, 35, 10), stage)).toBeNull()
  })

  it('with the names of the layers switched off, fits a still to the shapes alone: closer than with the names', () => {
    onStage()
    const camera = cameraFrom(35, 35)
    const named = stillFit(camera, stage)!
    useDoc.getState().updateSettings({ showLayerPlanes: false })
    keepLayerNames(false)
    expect(stillFit(camera, stage)!.zoom).toBeGreaterThan(named.zoom)
  })

  describe('of a drawing whose shapes stand apart on two layers, with no line and no name under a shape', () => {
    /** Three shapes: one on the ground to the south-west, two on the layer above to the north-east. Their own corners are all that is drawn. */
    function apart(sheets: boolean): ArchDocument {
      const doc = createDocument('Apart')
      const upper = createLayer('Upper', 1, 'l_upper')
      doc.layers.push(upper)
      doc.settings.showLayerPlanes = sheets
      const shapes = [createNode({ id: 'n_low', layerId: doc.layers[0].id, x: -300, z: 200 }), createNode({ id: 'n_high', layerId: upper.id, x: 300, z: -200 }), createNode({ id: 'n_far', layerId: upper.id, x: 700, z: 300 })]
      for (const shape of shapes) doc.nodes[shape.id] = shape
      useDoc.getState().setDocument(doc)
      useUI.setState({ viewMode: '3d' })
      return useDoc.getState().doc
    }

    /** The same look at the stack with no perspective. */
    function parallelFrom(side: number, down: number) {
      const from = cameraFrom(side, down)
      const camera = new THREE.OrthographicCamera(-1600, 1600, 900, -900, 1, 100000)
      camera.position.copy(from.position)
      camera.quaternion.copy(from.quaternion)
      camera.updateMatrixWorld()
      return camera
    }

    /** Straight down on the stack, north at the top. */
    function fromTheTop() {
      const camera = new THREE.OrthographicCamera(-1600, 1600, 900, -900, 1, 100000)
      camera.position.set(0, 5000, 0)
      camera.up.set(0, 0, -1)
      camera.lookAt(0, 0, 0)
      camera.updateMatrixWorld()
      return camera
    }

    /** The box of points as a camera sees them, the frame running from −1 to 1 both ways. */
    function seen(points: Array<{ x: number; y: number; z: number }>, camera: THREE.Camera) {
      const at = points.map((point) => new THREE.Vector3(point.x, point.y, point.z).project(camera))
      return { minX: Math.min(...at.map((p) => p.x)), maxX: Math.max(...at.map((p) => p.x)), minY: Math.min(...at.map((p) => p.y)), maxY: Math.max(...at.map((p) => p.y)) }
    }

    const cornersOf = (doc: ArchDocument, ids: readonly string[]) => ids.flatMap((id) => boxCorners(contentBounds(doc, [id])))
    const oneBoxOf = (doc: ArchDocument, ids: readonly string[]) => boxCorners(contentBounds(doc, ids))

    /** Where a fit lays the middle of a box, across and down: nought and nought is the middle of the frame. */
    function middle(box: { minX: number; maxX: number; minY: number; maxY: number }, fit: { zoom: number; x: number; y: number }) {
      return { x: (fit.zoom * (box.minX + box.maxX)) / 2 + fit.x, y: (fit.zoom * (box.minY + box.maxY)) / 2 + fit.y }
    }

    const cameras = { 'with perspective': () => cameraFrom(35, 30), 'without perspective': () => parallelFrom(35, 30) }

    it.each(Object.entries(cameras))('with the layer sheets hidden and the layer names off the shapes stand in the middle of the frame, %s', (_, camera) => {
      const doc = apart(false)
      keepLayerNames(false)
      const fit = stillFit(camera(), stage)!
      const at = middle(seen(cornersOf(doc, ['n_low', 'n_high', 'n_far']), camera()), fit)
      expect(at.x).toBeCloseTo(0, 9)
      expect(at.y).toBeCloseTo(0, 9)
    })

    it.each(Object.entries(cameras))('with "show only" on two of the three shapes those two stand in the middle of the frame, %s', (_, camera) => {
      const doc = apart(true)
      useUI.setState({ shownNodeIds: ['n_low', 'n_high'] })
      const fit = stillFit(camera(), stage)!
      const at = middle(seen(cornersOf(doc, ['n_low', 'n_high']), camera()), fit)
      expect(at.x).toBeCloseTo(0, 9)
      expect(at.y).toBeCloseTo(0, 9)
    })

    it.each(Object.entries(cameras))('the shapes are never smaller in the frame than one box around them all would leave them, %s', (_, camera) => {
      const doc = apart(false)
      keepLayerNames(false)
      const around = fitFrame(seen(oneBoxOf(doc, ['n_low', 'n_high', 'n_far']), camera()))!
      expect(stillFit(camera(), stage)!.zoom).toBeGreaterThanOrEqual(around.zoom)
    })

    it('seen straight down, the frame is the frame of one box around them all: a picture from the top stays as it is', () => {
      const doc = apart(false)
      keepLayerNames(false)
      const around = fitFrame(seen(oneBoxOf(doc, ['n_low', 'n_high', 'n_far']), fromTheTop()))!
      const fit = stillFit(fromTheTop(), stage)!
      expect(fit.zoom).toBeCloseTo(around.zoom, 9)
      expect(fit.x).toBeCloseTo(around.x, 9)
      expect(fit.y).toBeCloseTo(around.y, 9)
    })

    it('a clip whose camera goes round the drawing turns about the middle of its ground plan', () => {
      const doc = apart(false)
      keepLayerNames(false)
      const camera = cameraFrom(35, 30)
      const turning = containScale(stage.width / stage.height, 16 / 9)
      const { pivot } = frameTurn(stagePoints({ camera, stage, turning }), camera, turning, [0, 90, 180, 270])
      const { min, max } = contentBounds(doc)
      expect(pivot).toEqual({ x: (min.x + max.x) / 2, z: (min.z + max.z) / 2 })
    })
  })
})

describe('hideCutNames', () => {
  afterEach(() => {
    useDoc.getState().setDocument(createDocument())
    useUI.setState({ shownNodeIds: null })
  })

  const stage = { width: 1600, height: 900 }

  /** The name of a layer as the stage draws it: a group that says how wide and how high its plate is, its lower left corner at `x`, `y`. */
  function nameAt(x: number, y: number, width: number, grown = 1): THREE.Group {
    const name = new THREE.Group()
    name.name = 'sheet-tab'
    name.userData = { width, height: TAB.height }
    name.position.set(x, y, 0)
    name.scale.setScalar(grown)
    return name
  }

  /** A camera with no perspective that looks at the plane of the names: its frame is 200 wide and 200 high about the origin. */
  function square() {
    const camera = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 1000)
    camera.position.set(0, 0, 500)
    camera.updateMatrixWorld()
    return camera
  }

  it('takes out a name that lies across an edge of the frame or outside it, and leaves a name that is whole inside', () => {
    const scene = new THREE.Scene()
    const whole = nameAt(-20, -10, 40)
    const across = nameAt(80, 0, 40)
    const outside = nameAt(300, 0, 40)
    const grownAcross = nameAt(40, 40, 40, 2)
    const atTheEdge = nameAt(60, -80, 40)
    scene.add(whole, across, outside, grownAcross, atTheEdge)
    scene.updateMatrixWorld(true)
    expect(hideCutNames(scene, square())).toEqual([across, outside, grownAcross])
    expect([whole, across, outside, grownAcross, atTheEdge].map((name) => name.visible)).toEqual([true, false, false, false, true])
  })

  it('leaves alone a name that the drawing does not draw, and whatever is not the name of a layer', () => {
    const scene = new THREE.Scene()
    const notDrawn = new THREE.Group()
    notDrawn.visible = false
    const hiddenAcross = nameAt(80, 0, 40)
    notDrawn.add(hiddenAcross)
    const shape = new THREE.Group()
    shape.position.set(90, 0, 0)
    scene.add(notDrawn, shape)
    scene.updateMatrixWorld(true)
    expect(hideCutNames(scene, square())).toEqual([])
    expect(hiddenAcross.visible).toBe(true)
  })

  it('takes out a name that lies level with the camera or behind it', () => {
    const scene = new THREE.Scene()
    const behind = nameAt(0, 0, 40)
    scene.add(behind)
    const camera = new THREE.PerspectiveCamera(35, 1, 1, 1000)
    camera.position.set(0, 0, -200)
    camera.lookAt(0, 0, -400)
    camera.updateMatrixWorld()
    scene.updateMatrixWorld(true)
    expect(hideCutNames(scene, camera)).toEqual([behind])
  })

  /** The camera `side` degrees round from the south, looking down by so many degrees at `at` from `distance`, as the stage's lens has it. */
  function cameraFrom(side: number, down: number, at: THREE.Vector3, distance: number) {
    const camera = new THREE.PerspectiveCamera(35, stage.width / stage.height, 1, 1e6)
    const turn = THREE.MathUtils.degToRad(side)
    const tilt = THREE.MathUtils.degToRad(down)
    camera.position.set(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt)).multiplyScalar(distance).add(at)
    camera.lookAt(at)
    camera.updateMatrixWorld()
    return camera
  }

  /** The drawing on the stage as a still draws its layers' names for a camera: every name where its plate hangs, as large as it has grown. */
  function namesDrawn(doc: ArchDocument, camera: THREE.PerspectiveCamera): THREE.Scene {
    const scene = new THREE.Scene()
    const axes = { right: new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up: new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion) }
    const ahead = camera.getWorldDirection(new THREE.Vector3())
    const named = doc.layers.filter((layer) => layer.visible).map((layer) => ({ rect: layerSheet(doc, layer.id), y: layerElevation(doc, layer.id), width: roughTabWidth(tabLabel(layer.name)) }))
    nameColumns(named).forEach(({ rect, widest, down }, index) => {
      const { y, width } = named[index]
      const pixels = ({ head }: { head: { x: number; z: number } }) => stage.height / (2 * new THREE.Vector3(head.x, y, head.z).sub(camera.position).dot(ahead) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
      const [from, to, above] = plateCorners(namePlate(axes, rect, width, pixels, widest), y, width, down).map((corner) => new THREE.Vector3(corner.x, corner.y, corner.z))
      const name = new THREE.Group()
      name.name = 'sheet-tab'
      name.userData = { width, height: TAB.height }
      const along = to.clone().sub(from).divideScalar(width)
      const up = above.clone().sub(from).divideScalar(TAB.height)
      name.matrixAutoUpdate = false
      name.matrix.makeBasis(along, up, along.clone().cross(up)).setPosition(from)
      scene.add(name)
    })
    scene.updateMatrixWorld(true)
    return scene
  }

  /** The camera as a fitted picture draws with it: its picture zoomed and shifted as the fit says. */
  function fittedBy(camera: THREE.PerspectiveCamera, fit: { zoom: number; x: number; y: number }): THREE.PerspectiveCamera {
    camera.projectionMatrix.premultiply(new THREE.Matrix4().makeScale(fit.zoom, fit.zoom, 1)).premultiply(new THREE.Matrix4().makeTranslation(fit.x, fit.y, 0))
    return camera
  }

  /** How far outside the frame of a camera the corner of a name that reaches furthest lies: nought or less for a name that is whole inside. */
  function outsideTheFrame(name: THREE.Object3D, camera: THREE.Camera): number {
    const { width, height } = name.userData as { width: number; height: number }
    const corners = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(width, 0, 0), new THREE.Vector3(width, height, 0), new THREE.Vector3(0, height, 0)]
    return Math.max(...corners.map((corner) => corner.applyMatrix4(name.matrixWorld).project(camera)).map((at) => Math.max(Math.abs(at.x), Math.abs(at.y)) - 1))
  }

  it.each([
    ['from the south-east', 35, 35],
    ['from the north-west', 215, 25],
  ])('with "show only" on a fitted still stays the picture of the shapes that are shown, and no name of a layer is drawn cut by its frame: %s each is whole inside or taken out', (_, side, down) => {
    const doc = createDocument('Stack')
    doc.layers[0].name = 'What the agent uses'
    const upper = createLayer('People and conversation', 1, 'l_upper')
    doc.layers.push(upper)
    for (const shape of [createNode({ id: 'n_a', layerId: doc.layers[0].id, x: -200, z: 0 }), createNode({ id: 'n_b', layerId: upper.id, x: 300, z: 100 })]) doc.nodes[shape.id] = shape
    useDoc.getState().setDocument(doc)
    useUI.setState({ viewMode: '3d', shownNodeIds: ['n_b'] })
    const camera = cameraFrom(side, down, new THREE.Vector3(0, 120, 0), 5000)
    const fit = stillFit(camera, stage)!
    // The fit of the shown shape alone, to the number: no name of a layer moves it.
    const { min, max } = contentBounds(useDoc.getState().doc, ['n_b'])
    const corners = boxCorners({ min, max }).map((corner) => new THREE.Vector3(corner.x, corner.y, corner.z).project(camera))
    const alone = fitFrame({ minX: Math.min(...corners.map((at) => at.x)), maxX: Math.max(...corners.map((at) => at.x)), minY: Math.min(...corners.map((at) => at.y)), maxY: Math.max(...corners.map((at) => at.y)) })!
    expect(fit.zoom).toBeCloseTo(alone.zoom, 9)
    expect(fit.x).toBeCloseTo(alone.x, 9)
    expect(fit.y).toBeCloseTo(alone.y, 9)

    const scene = namesDrawn(useDoc.getState().doc, camera)
    const picture = fittedBy(camera, fit)
    const names = [...scene.children]
    const takenOut = hideCutNames(scene, picture)
    // So close on one shape, the frame cuts a name of this stack or leaves it outside.
    expect(takenOut.length).toBeGreaterThan(0)
    for (const name of names) expect(name.visible ? outsideTheFrame(name, picture) : -1).toBeLessThanOrEqual(1e-9)
  })

  it('as a drawing opens a fitted still takes out no name of a layer: over every example each name is whole inside the frame', () => {
    const kept: string[] = []
    for (const { id } of SAMPLES) {
      useDoc.getState().setDocument(loadSample(id)!)
      useUI.setState({ viewMode: '3d', shownNodeIds: null })
      const doc = useDoc.getState().doc
      const { min, max } = contentBounds(doc)
      const camera = cameraFrom(35, 35, new THREE.Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2), 4 * Math.max(max.x - min.x, max.z - min.z, 400))
      const fit = stillFit(camera, stage)!
      const scene = namesDrawn(doc, camera)
      if (hideCutNames(scene, fittedBy(camera, fit)).length === 0) kept.push(id)
    }
    expect(kept).toEqual(SAMPLES.map(({ id }) => id))
  })
})

describe('borrowDocument', () => {
  afterEach(() => {
    if (useDoc.getState().inGesture()) useDoc.getState().cancel()
    useDoc.getState().setDocument(createDocument())
  })

  const white = (draft: ArchDocument) => {
    draft.settings.background = '#ffffff'
  }

  /** Puts a diagram on the stage and listens for what the title bar and persistence would make of each change. */
  function watched() {
    const doc = createDocument('On loan')
    const node = createNode({ id: 'n_a', layerId: doc.layers[0].id })
    doc.nodes[node.id] = node
    useDoc.getState().setDocument(doc)
    const misread: string[] = []
    const stop = useDoc.subscribe((state, previous) => {
      // ui/chrome/useKeeping.ts: the mark went and the document stayed, so it was saved to a file.
      if (previous.dirty && !state.dirty && state.doc === previous.doc) misread.push('saved to a file')
      // persistence/replace.ts: other content, no unsaved changes and no history, so another diagram was opened.
      const loaded = !state.dirty && state.past.length === 0 && state.future.length === 0
      if (state.doc !== previous.doc && loaded && !sameContent(state.doc, previous.doc)) misread.push('another diagram')
    })
    const own = useDoc.getState().doc.settings.background
    const putBack = (draft: ArchDocument) => {
      draft.settings.background = own
    }
    return { found: useDoc.getState().doc, own, putBack, misread, stop }
  }

  it('hands back the very document it found: no unsaved changes, no undo step, no gesture left open', () => {
    const { found, putBack, misread, stop } = watched()
    const loan = borrowDocument(putBack)
    loan.change(white)
    expect(useDoc.getState().doc.settings.background).toBe('#ffffff')
    expect(useDoc.getState().inGesture()).toBe(true)
    // Not the person's change: the mark is not set while the capture lasts either.
    expect(useDoc.getState().dirty).toBe(false)
    loan.giveBack()
    stop()
    const after = useDoc.getState()
    expect(after.doc).toBe(found)
    expect(after.dirty).toBe(false)
    expect(after.inGesture()).toBe(false)
    expect(after.past).toHaveLength(0)
    expect(after.future).toHaveLength(0)
    // The title bar does not hear of a save, and persistence does not hear of another diagram.
    expect(misread).toEqual([])
  })

  it('goes unnoticed through every frame of a clip that changes the document again and again', () => {
    const { found, misread, stop } = watched()
    const spacing = found.settings.layerSpacing
    const loan = borrowDocument((draft) => {
      draft.settings.layerSpacing = spacing
    })
    for (const value of [0, 40, 120, spacing]) {
      loan.change((draft) => {
        draft.settings.layerSpacing = value
      })
      expect(useDoc.getState().doc.settings.layerSpacing).toBe(value)
      expect(useDoc.getState().dirty).toBe(false)
    }
    loan.giveBack()
    loan.giveBack()
    stop()
    expect(useDoc.getState().doc).toBe(found)
    expect(useDoc.getState().dirty).toBe(false)
    expect(misread).toEqual([])
  })

  it('leaves a diagram that had unsaved changes with them, and with the undo steps it had', () => {
    const { putBack, misread, stop } = watched()
    useDoc.getState().renameDocument('Changed by hand')
    const found = useDoc.getState().doc
    const loan = borrowDocument(putBack)
    loan.change(white)
    loan.giveBack()
    stop()
    expect(useDoc.getState().doc).toBe(found)
    expect(useDoc.getState().dirty).toBe(true)
    expect(useDoc.getState().past).toHaveLength(1)
    expect(misread).toEqual([])
  })

  it('is shared by the parts of one capture, and the document goes back when the last of them is done', () => {
    const { found, putBack, misread, stop } = watched()
    const spacing = found.settings.layerSpacing
    const ink = borrowDocument(putBack)
    ink.change(white)
    const unfold = borrowDocument((draft) => {
      draft.settings.layerSpacing = spacing
    })
    unfold.change((draft) => {
      draft.settings.layerSpacing = 0
    })
    // A clip that was cancelled half unfolded: the spacing goes back, the picture's background stays for now.
    unfold.giveBack()
    expect(useDoc.getState().doc.settings.layerSpacing).toBe(spacing)
    expect(useDoc.getState().doc.settings.background).toBe('#ffffff')
    expect(useDoc.getState().inGesture()).toBe(true)
    ink.giveBack()
    stop()
    expect(useDoc.getState().doc).toBe(found)
    expect(useDoc.getState().dirty).toBe(false)
    expect(useDoc.getState().inGesture()).toBe(false)
    expect(misread).toEqual([])
  })

  it('puts its changes back by value inside a gesture that is somebody else’s, and leaves that gesture open', () => {
    const { own, putBack, stop } = watched()
    useDoc.getState().begin()
    const loan = borrowDocument(putBack)
    loan.change(white)
    loan.giveBack()
    stop()
    expect(useDoc.getState().doc.settings.background).toBe(own)
    expect(useDoc.getState().inGesture()).toBe(true)
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('takes back what somebody else changed in the meantime too, as a cancelled gesture always has', () => {
    const { found, putBack, stop } = watched()
    const loan = borrowDocument(putBack)
    loan.change(white)
    useDoc.getState().renameDocument('Renamed by an agent during the recording')
    loan.change((draft) => {
      draft.settings.background = '#fafafa'
    })
    loan.giveBack()
    stop()
    expect(useDoc.getState().doc).toBe(found)
    expect(useDoc.getState().dirty).toBe(false)
    expect(useDoc.getState().inGesture()).toBe(false)
  })

  it('puts nothing of its own on another diagram that came onto the stage meanwhile', () => {
    const { putBack, stop } = watched()
    const loan = borrowDocument(putBack)
    loan.change(white)
    const other = createDocument('Another diagram')
    other.settings.background = '#123456'
    useDoc.getState().setDocument(other)
    loan.giveBack()
    stop()
    expect(useDoc.getState().doc.settings.background).toBe('#123456')
    expect(useDoc.getState().dirty).toBe(false)
    // A change asked for after the loan has ended has nowhere to go back from, and is not made.
    loan.change(white)
    expect(useDoc.getState().doc.settings.background).toBe('#123456')
  })
})

describe('textBeingLaidOut', () => {
  /** A text as the scene's text renderer keeps it: flags that say whether its layout is still on its way. */
  function text(state: { _needsSync?: boolean; _isSyncing?: boolean }) {
    return Object.assign(new THREE.Mesh(), state)
  }
  function sceneWith(...objects: THREE.Object3D[]) {
    const scene = new THREE.Scene()
    const shape = new THREE.Group()
    scene.add(new THREE.Mesh(), shape)
    shape.add(...objects)
    return scene
  }

  it('is false for a stage whose text has all been laid out, or that has no text', () => {
    expect(textBeingLaidOut(new THREE.Scene())).toBe(false)
    expect(textBeingLaidOut(sceneWith(text({ _needsSync: false, _isSyncing: false }), new THREE.Mesh()))).toBe(false)
  })

  it('is true while a text has been sent off to be laid out, or is about to be', () => {
    expect(textBeingLaidOut(sceneWith(text({ _needsSync: false, _isSyncing: true })))).toBe(true)
    expect(textBeingLaidOut(sceneWith(text({ _needsSync: true, _isSyncing: false })))).toBe(true)
    expect(textBeingLaidOut(sceneWith(text({ _needsSync: false, _isSyncing: false }), text({ _isSyncing: true })))).toBe(true)
  })

  it('is true while words wait for their font: they are not in the scene yet, and an object marks their place', () => {
    const place = new THREE.Object3D()
    place.userData = wordsComingMark(performance.now())
    expect(textBeingLaidOut(sceneWith(place))).toBe(true)
    place.visible = false
    expect(textBeingLaidOut(sceneWith(place))).toBe(false)
  })

  it('no longer waits for words whose font has not come in the time a capture is patient with text: a file that never comes costs that once', () => {
    const place = new THREE.Object3D()
    place.userData = wordsComingMark(performance.now() - 60_000)
    expect(textBeingLaidOut(sceneWith(place))).toBe(false)
  })

  it('does not wait for text that is not drawn', () => {
    const hidden = text({ _isSyncing: true })
    hidden.visible = false
    expect(textBeingLaidOut(sceneWith(hidden))).toBe(false)
    // Nor for text inside something that is hidden as a whole (a layer that is switched off).
    const scene = sceneWith(text({ _needsSync: true }))
    scene.children[1].visible = false
    expect(textBeingLaidOut(scene)).toBe(false)
  })
})

describe('resolveImageSize', () => {
  const stage = { width: 1000, height: 800 }

  it('defaults to twice the stage', () => {
    expect(resolveImageSize({}, stage)).toEqual({ width: 2000, height: 1600 })
  })

  it('uses the scale when no size is given', () => {
    expect(resolveImageSize({ scale: 3 }, stage)).toEqual({ width: 3000, height: 2400 })
    expect(resolveImageSize({ scale: 0.5 }, stage)).toEqual({ width: 500, height: 400 })
  })

  it('uses an explicit size as given, ignoring the scale', () => {
    expect(resolveImageSize({ width: 1920, height: 1080, scale: 4 }, stage)).toEqual({ width: 1920, height: 1080 })
  })

  it('derives the missing side from the stage’s shape', () => {
    expect(resolveImageSize({ width: 500 }, stage)).toEqual({ width: 500, height: 400 })
    expect(resolveImageSize({ height: 400 }, stage)).toEqual({ width: 500, height: 400 })
  })

  it('falls back to the default for values that are not sizes', () => {
    expect(resolveImageSize({ width: -4, height: Number.NaN, scale: 0 }, stage)).toEqual({ width: 2000, height: 1600 })
  })

  it('respects the graphics card limit', () => {
    expect(resolveImageSize({ scale: 8 }, stage, 4096)).toEqual({ width: 4096, height: 3276 })
  })
})

describe('withCaptureLock', () => {
  it('runs jobs one at a time, in the order they were asked for', async () => {
    const log: string[] = []
    const job = (name: string, ms: number) => () =>
      new Promise<string>((resolve) => {
        log.push(`start ${name}`)
        setTimeout(() => {
          log.push(`end ${name}`)
          resolve(name)
        }, ms)
      })
    const results = await Promise.all([withCaptureLock(job('a', 20)), withCaptureLock(job('b', 1)), withCaptureLock(job('c', 5))])
    expect(results).toEqual(['a', 'b', 'c'])
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c'])
  })

  it('carries on after a job fails, and hands the failure to whoever asked', async () => {
    const failed = withCaptureLock(() => Promise.reject(new Error('boom')))
    const next = withCaptureLock(() => Promise.resolve('fine'))
    await expect(failed).rejects.toThrow('boom')
    await expect(next).resolves.toBe('fine')
  })
})

describe('whenDiagramIsSteady', () => {
  afterEach(() => {
    useUI.getState().setDiagramTransition(null)
    useDiagramTransition.setState({ steady: true })
  })

  it('also waits through the moment after the veil has lifted, while the new diagram is still settling', async () => {
    // The veil is gone (keys reach the new diagram), but it is still growing to its size.
    useDiagramTransition.setState({ steady: false })
    let started = false
    const waiting = whenDiagramIsSteady().then(() => {
      started = true
    })
    await new Promise((resolve) => setTimeout(resolve, 15))
    expect(started).toBe(false)
    useDiagramTransition.setState({ steady: true })
    await waiting
    expect(started).toBe(true)
  })

  it('waits for both: the veil lifting is not the end while the stage is still moving', async () => {
    useUI.getState().setDiagramTransition('entering')
    useDiagramTransition.setState({ steady: false })
    let started = false
    const waiting = whenDiagramIsSteady().then(() => {
      started = true
    })
    useUI.getState().setDiagramTransition(null)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(started).toBe(false)
    useDiagramTransition.setState({ steady: true })
    await waiting
    expect(started).toBe(true)
  })

  it('gives up, and says so, on a stage that never settles after the veil has lifted', async () => {
    useDiagramTransition.setState({ steady: false })
    await expect(whenDiagramIsSteady(undefined, 20)).rejects.toThrow(/still opening or closing/)
  })

  it('lets a capture start at once when no diagram is opening or closing', async () => {
    let started = false
    const waiting = whenDiagramIsSteady().then(() => {
      started = true
    })
    await Promise.resolve()
    expect(started).toBe(true)
    await waiting
  })

  it('holds a capture back until the diagram has finished opening', async () => {
    useUI.getState().setDiagramTransition('entering')
    let started = false
    const waiting = whenDiagramIsSteady().then(() => {
      started = true
    })
    await new Promise((resolve) => setTimeout(resolve, 15))
    expect(started).toBe(false)
    // Something else in the interface changing is not the end of the animation.
    useUI.getState().setZoomPercent(55)
    await Promise.resolve()
    expect(started).toBe(false)
    useUI.getState().setDiagramTransition(null)
    await waiting
    expect(started).toBe(true)
  })

  it('waits for a diagram that is collapsing as well, and through one that opens straight after', async () => {
    useUI.getState().setDiagramTransition('leaving')
    const waiting = whenDiagramIsSteady()
    useUI.getState().setDiagramTransition('entering')
    let done = false
    void waiting.then(() => {
      done = true
    })
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(done).toBe(false)
    useUI.getState().setDiagramTransition(null)
    await expect(waiting).resolves.toBeUndefined()
  })

  it('stops waiting when the export is cancelled', async () => {
    useUI.getState().setDiagramTransition('entering')
    const controller = new AbortController()
    const waiting = whenDiagramIsSteady(controller.signal)
    controller.abort()
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' })
    const already = whenDiagramIsSteady(controller.signal)
    await expect(already).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('gives up with something a person can act on when the stage never settles', async () => {
    useUI.getState().setDiagramTransition('leaving')
    await expect(whenDiagramIsSteady(undefined, 10)).rejects.toThrow(/still opening or closing/)
  })
})
