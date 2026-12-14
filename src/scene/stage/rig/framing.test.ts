import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import { layerHeights } from '../../../model/layerRoom'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { presenceTargets } from '../../layerDive'
import { captionBlock, CAPTION_GAP } from '../../nodes/labelLayout'
import * as THREE from 'three'
import { boxCorners, fitBox } from '../bounds'
import { stackSheet } from '../sheets/sheetBox'
import { BAR_CORNER, BAR_ROOM, FIT_PADDING, FULL_TAN, ISO_AZIMUTH, ISO_POLAR, MAX_FIT_SCALE } from '../constants'
import { distanceForScale, frameCorners, viewProjector } from '../math'
import { keepLayerNames } from '../sheets/nameTabs'
import { arrivedNodes, frameContent, framingFollows, shapesOnStage, sizeOnWholeStage, stackChanged, viewHoldsNodes } from './framing'
import { closestByItself } from './hand'
import { scaleOnGround } from './keep'

// The layers' heights as they are, counted: how often one question of the framing asks them.
vi.mock('../../../model/layerRoom', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../model/layerRoom')>()
  return { ...real, layerHeights: vi.fn(real.layerHeights) }
})

const VIEWPORT = { width: 1250, height: 930 }
const flat = { spatial: false, lens: false }
const lens = { spatial: true, lens: true }

/** A long, narrow diagram on three layers 300 apart, like the first-run one: 2600 wide, 600 deep. */
function stack(): ArchDocument {
  const doc = createDocument('test')
  doc.settings.layerSpacing = 300
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Middle', 1, 'middle'), createLayer('Top', 2, 'top'))
  let n = 0
  for (const layerId of ['base', 'middle', 'top']) {
    for (const [x, z] of [[-1300, -300], [1300, 300]]) {
      const node = createNode({ id: `n${n++}`, layerId, x, z })
      doc.nodes[node.id] = node
    }
  }
  return doc
}

function frame(what: Parameters<typeof frameContent>[0], opts: Parameters<typeof frameContent>[4], azimuth = 0, polar = 0) {
  const framing = frameContent(what, azimuth, polar, VIEWPORT, opts)
  if (!framing) throw new Error('the stage has a size')
  return framing
}

beforeEach(() => {
  useDoc.getState().setDocument(stack())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, showUI: true, exporting: false, dive: true, shownNodeIds: null })
})

afterEach(() => keepLayerNames(true))

describe('how tightly things are framed', () => {
  it('2D: the shapes themselves, with a sliver of padding', () => {
    // shapes span 2760 × 680; the width decides
    expect(frame('all', flat).scale).toBeCloseTo(1250 / (2760 * (1 + 2 * FIT_PADDING.content)))
  })

  it('a selection gets room for its handles; an empty selection means everything', () => {
    useUI.setState({ selection: { nodeIds: ['n0', 'n1'], edgeIds: [] } })
    expect(frame('selection', flat).scale).toBeCloseTo(1250 / (2760 * (1 + 2 * FIT_PADDING.selection)))
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    expect(frame('selection', flat).scale).toBeCloseTo(frame('all', flat).scale)
  })

  it('everything and the selection stop at a comfortable zoom; a shape that is named is framed as asked', () => {
    useUI.setState({ selection: { nodeIds: ['n0'], edgeIds: [] } })
    expect(frame('selection', flat).scale).toBe(MAX_FIT_SCALE)
    // the same shape, named: 160 wide, with the room a selection gets
    expect(frame(['n0'], flat).scale).toBeCloseTo(1250 / (160 * (1 + 2 * FIT_PADDING.selection)))
    // and with 35 % around it: the way a shape is closed in on before it explodes into its diagram
    expect(frame(['n0'], { ...flat, padding: 0.35 }).scale).toBeCloseTo(1250 / (160 * 1.7))
    // names that match nothing fall back to everything
    expect(frame(['gone'], flat).scale).toBeCloseTo(frame('all', flat).scale)
  })

  it('keeps clear of the floating bars only while they are there', () => {
    // stand the diagram on end, so that its height decides: 160 wide, 1680 deep
    useDoc.getState().updateNodes(['n1', 'n3', 'n5'], { position: { x: -1300, z: 1300 } })
    const withBars = frame('all', flat).scale
    expect(withBars).toBeCloseTo((930 - 2 * BAR_ROOM) / 1680)
    useUI.setState({ showUI: false })
    expect(frame('all', flat).scale).toBeCloseTo(930 / (1680 * (1 + 2 * FIT_PADDING.content)))
    useUI.setState({ showUI: true, exporting: true })
    expect(frame('all', flat).scale).toBeGreaterThan(withBars)
  })
})

describe('3D: no layer name is left under the view bars', () => {
  // The stage of a 1440 by 900 window. In the 3D view the Camera bar stands above the strip kept for the bars,
  // over the right-hand end of it.
  const STAGE = { width: 1092, height: 830 }
  const DEG = Math.PI / 180

  /** A stack about as deep as it is wide, four layers 300 apart, like the factory example. */
  const square = () => {
    const doc = stack()
    doc.layers.push(createLayer('People and channels', 3, 'people'))
    for (const node of Object.values(doc.nodes)) {
      node.position.x = Math.sign(node.position.x) * 1100
      node.position.z = Math.sign(node.position.z) * 950
    }
    doc.nodes.p = createNode({ id: 'p', layerId: 'people', x: 0, z: 0 })
    useDoc.getState().setDocument(doc)
    // nothing fades in these views, so that only the bars decide how far a view backs off
    useUI.setState({ dive: false })
  }

  /** The view as it was framed before: the strip along the bottom kept free, and no more. */
  const plain = (azimuth: number) => {
    const doc = useDoc.getState().doc
    const corners = boxCorners(fitBox(doc, undefined, true, null, Math.cos(azimuth) < 0))
    return frameCorners(corners, azimuth, ISO_POLAR, STAGE, FIT_PADDING.sheets, FULL_TAN, BAR_ROOM)
  }
  const fitted = (azimuth: number) => {
    const framing = frameContent('all', azimuth, ISO_POLAR, STAGE, lens)
    if (!framing) throw new Error('the stage has a size')
    return framing
  }
  /**
   * Whether the corner of the lowest sheet, where its name tab hangs, is drawn in the corner the bars take: the
   * south-west corner, or the north-east one once the tabs have gone round (`north`).
   */
  const cornerUnderBars = (framing: { target: THREE.Vector3; scale: number }, azimuth: number, north = Math.cos(azimuth) < 0, stage = STAGE) => {
    const rect = stackSheet(useDoc.getState().doc)
    const corner = new THREE.Vector3(north ? rect.maxX : rect.minX, 0, north ? rect.minZ : rect.maxZ)
    const at = viewProjector({ ...framing, azimuth, polar: ISO_POLAR }, stage, FULL_TAN)(corner)
    return at !== null && at.x > stage.width - BAR_CORNER.width && at.y > stage.height - BAR_CORNER.height
  }

  it('seen from the west or the east, where the lowest tab would land under the Camera bar, the view backs off', () => {
    square()
    let cases = 0
    for (const degrees of [-76, -72, -68, -64, 100, 104, 107, 110]) {
      const azimuth = degrees * DEG
      const before = plain(azimuth)
      if (!cornerUnderBars(before, azimuth)) continue
      cases++
      const after = fitted(azimuth)
      expect(cornerUnderBars(after, azimuth)).toBe(false)
      expect(after.scale).toBeLessThan(before.scale)
      // no further than it takes, and the picture stays where it was framed
      expect(after.scale).toBeGreaterThan(before.scale * 0.75)
      expect(after.target.distanceTo(before.target)).toBeLessThan(1e-6)
    }
    expect(cases).toBeGreaterThanOrEqual(2)
  })

  it('near side-on the tabs may hang at either end (they turn late, and turn back late): neither is left under the bars', () => {
    square()
    // the stage of a 1280 by 720 window, where the corner the bars take is a larger part of it
    const small = { width: 932, height: 650 }
    let cases = 0
    for (const stage of [STAGE, small]) {
      for (const degrees of [-98, -95, -92, -89, -86, -83, 83, 86, 89, 92, 95, 98]) {
        const azimuth = degrees * DEG
        const corners = boxCorners(fitBox(useDoc.getState().doc, undefined, true, null, Math.cos(azimuth) < 0))
        const before = frameCorners(corners, azimuth, ISO_POLAR, stage, FIT_PADDING.sheets, FULL_TAN, BAR_ROOM)
        const after = frameContent('all', azimuth, ISO_POLAR, stage, lens)
        if (!after) throw new Error('the stage has a size')
        for (const north of [false, true]) {
          // the end the tabs would not be at, had the camera come the short way round
          if (north === Math.cos(azimuth) < 0 || !cornerUnderBars(before, azimuth, north, stage)) continue
          cases++
          expect(cornerUnderBars(after, azimuth, north, stage)).toBe(false)
        }
      }
    }
    expect(cases).toBeGreaterThanOrEqual(1)
  })

  it('the views a diagram opens in are framed as they were: no tab is near that corner', () => {
    square()
    for (const degrees of [35, 0, -35, 180, -156]) {
      const azimuth = degrees * DEG
      expect(fitted(azimuth).scale).toBeCloseTo(plain(azimuth).scale, 10)
    }
    useDoc.getState().setDocument(stack())
    useUI.setState({ dive: false })
    expect(fitted(ISO_AZIMUTH).scale).toBeCloseTo(plain(ISO_AZIMUTH).scale, 10)
  })

  it('only while the bars are there, and only when the sheets and their tabs are drawn', () => {
    square()
    const azimuth = -68 * DEG
    const backedOff = fitted(azimuth).scale
    expect(backedOff).toBeLessThan(plain(azimuth).scale)
    // the sheets are hidden and the names stay: the tabs are drawn, and the view backs off as with the sheets
    useDoc.getState().updateSettings({ showLayerPlanes: false })
    expect(fitted(azimuth).scale).toBe(backedOff)
    // no sheets, no tabs: the shapes are framed with the strip kept free, as before
    keepLayerNames(false)
    const doc = useDoc.getState().doc
    const shapes = frameCorners(boxCorners(fitBox(doc, undefined, true)), azimuth, ISO_POLAR, STAGE, FIT_PADDING.content, FULL_TAN, BAR_ROOM)
    expect(fitted(azimuth).scale).toBeCloseTo(shapes.scale, 10)
    useDoc.getState().updateSettings({ showLayerPlanes: true })
    // a picture has no bars over it
    useUI.setState({ exporting: true })
    const corners = boxCorners(fitBox(useDoc.getState().doc, undefined, true))
    expect(fitted(azimuth).scale).toBeCloseTo(frameCorners(corners, azimuth, ISO_POLAR, STAGE, FIT_PADDING.sheets, FULL_TAN, 0).scale, 10)
  })
})

describe('a view of everything shows every layer', () => {
  /** The weakest presence any layer would have with the camera where this framing puts it. */
  const weakest = (azimuth: number, polar: number) => {
    const { target, scale } = frame('all', lens, azimuth, polar)
    const y = target.y + distanceForScale(scale, VIEWPORT.height, FULL_TAN) * Math.cos(polar)
    const aspect = VIEWPORT.width / VIEWPORT.height
    const targets = presenceTargets(useDoc.getState().doc, { y, forwardY: -Math.cos(polar), tanHalfFov: FULL_TAN, aspect })
    return Math.min(...targets.values())
  }

  it('from any direction no layer has begun to fade', () => {
    for (const azimuth of [0, ISO_AZIMUTH, Math.PI / 2, 2.2]) {
      for (const polar of [0, 0.4, ISO_POLAR, 1.3]) expect(weakest(azimuth, polar)).toBe(1)
    }
  })

  it('which means backing off when the stack is seen along its long side', () => {
    const along = frame('all', lens, Math.PI / 2, ISO_POLAR).scale
    useUI.setState({ dive: false })
    // with diving off nothing fades, and the same view may come closer
    expect(frame('all', lens, Math.PI / 2, ISO_POLAR).scale).toBeGreaterThan(along * 1.05)
  })

  it('does not hold back a view that fits anyway, nor one of a selection', () => {
    // straight down, the top sheet fills the padded frame and no more
    const plan = frame('all', lens, 0, 0).scale
    useUI.setState({ dive: false })
    expect(frame('all', lens, 0, 0).scale).toBeCloseTo(plan)
    useUI.setState({ dive: true })
    // closing in on shapes of the lowest layer takes the camera through the layers above: that is the point
    expect(frame(['n0', 'n1'], lens, Math.PI / 2, ISO_POLAR).scale).toBeGreaterThan(frame('all', lens, Math.PI / 2, ISO_POLAR).scale)
  })
})

describe('show only (§4.17)', () => {
  it('"everything" is what is on the stage: shapes that are out of sight do not count', () => {
    const all = frame('all', lens, ISO_AZIMUTH, ISO_POLAR)
    useUI.setState({ shownNodeIds: ['n0'] })
    const shown = frame('all', lens, ISO_AZIMUTH, ISO_POLAR)
    expect(shown.scale).toBeGreaterThan(all.scale * 2)
    expect(shown.scale).toBeLessThanOrEqual(MAX_FIT_SCALE)
    // it looks at that shape (n0 is at -1300, -300 on the lowest layer), not at the middle of the diagram
    expect(Math.abs(shown.target.x + 1300)).toBeLessThan(40)
    expect(Math.abs(shown.target.z + 300)).toBeLessThan(40)
    // a selection is framed as before
    useUI.setState({ selection: { nodeIds: ['n5'], edgeIds: [] } })
    const selection = frame('selection', lens, ISO_AZIMUTH, ISO_POLAR)
    expect(Math.abs(selection.target.x - 1300)).toBeLessThan(40)
  })
})

describe('what the automatic framing follows (§4.15)', () => {
  const edit = (recipe: (doc: ArchDocument) => void): [ArchDocument, ArchDocument] => {
    const prev = useDoc.getState().doc
    useDoc.getState().apply(recipe)
    return [useDoc.getState().doc, prev]
  }

  it('shapes that arrive, layers that are added, removed or reordered, and a change of spread', () => {
    expect(
      framingFollows(
        ...edit((doc) => {
          const node = createNode({ id: 'new', layerId: 'top', x: 5000, z: 0 })
          doc.nodes[node.id] = node
        }),
      ),
    ).toBe(true)
    expect(framingFollows(...edit((doc) => void doc.layers.push(createLayer('Above', 3, 'above'))))).toBe(true)
    expect(framingFollows(...edit((doc) => void doc.layers.reverse()))).toBe(true)
    expect(framingFollows(...edit((doc) => void doc.layers.pop()))).toBe(true)
    expect(framingFollows(...edit((doc) => void (doc.settings.layerSpacing = 500)))).toBe(true)
  })

  it('not shapes that move or go, nor a layer that is renamed or hidden: a drag is not fought', () => {
    expect(framingFollows(...edit((doc) => void (doc.nodes.n0.position.x = -9000)))).toBe(false)
    expect(framingFollows(...edit((doc) => void delete doc.nodes.n1))).toBe(false)
    expect(framingFollows(...edit((doc) => void (doc.layers[1].name = 'Renamed')))).toBe(false)
    expect(framingFollows(...edit((doc) => void (doc.layers[2].visible = false)))).toBe(false)
    const doc = useDoc.getState().doc
    expect(framingFollows(doc, doc)).toBe(false)
  })

  it('tells a change of the stack (framed afresh) from shapes that arrive (followed when they land out of frame)', () => {
    const arrival = edit((doc) => {
      for (const id of ['new-a', 'new-b']) doc.nodes[id] = createNode({ id, layerId: 'top', x: 5000, z: 0 })
    })
    expect(stackChanged(...arrival)).toBe(false)
    expect(arrivedNodes(...arrival).sort()).toEqual(['new-a', 'new-b'])
    const layer = edit((doc) => void doc.layers.push(createLayer('Above', 3, 'above')))
    expect(stackChanged(...layer)).toBe(true)
    expect(arrivedNodes(...layer)).toEqual([])
    expect(stackChanged(...edit((doc) => void (doc.settings.layerSpacing = 500)))).toBe(true)
    expect(stackChanged(...edit((doc) => void (doc.settings.showLayerPlanes = !doc.settings.showLayerPlanes)))).toBe(true)
    expect(arrivedNodes(...edit((doc) => void (doc.nodes.n0.position.x = -9000)))).toEqual([])
  })
})

describe('a shape that arrives inside the frame is in frame already (§4.15)', () => {
  const add = (id: string, x: number, z: number, layerId = 'base') =>
    useDoc.getState().apply((doc) => void (doc.nodes[id] = createNode({ id, layerId, x, z })))

  it('2D: dropped beside the diagram but inside the stage, the view has it; dropped past an edge, it has not', () => {
    // the fitted 2D view: 2760 units across 1250 px with 6 % around, so about 165 units are free on either side
    const fitted = { ...frame('all', flat), azimuth: 0, polar: 0 }
    // above the diagram, well inside the stage: the content box grows, the view need not move
    add('inside', 0, -700)
    expect(viewHoldsNodes(['inside'], fitted, VIEWPORT, false)).toBe(true)
    // and the fit itself would have moved: that is what used to slide the shape out from under the pointer
    expect(frame('all', flat).target.z).toBeLessThan(fitted.target.z - 100)
    // half out of the stage on the right
    add('outside', 1560, 0)
    expect(viewHoldsNodes(['outside'], fitted, VIEWPORT, false)).toBe(false)
    expect(viewHoldsNodes(['inside', 'outside'], fitted, VIEWPORT, false)).toBe(false)
  })

  it('asks the layers’ heights once for all the shapes it is asked of, and not once a shape', () => {
    const fitted = { ...frame('all', flat), azimuth: 0, polar: 0 }
    const all = Object.keys(useDoc.getState().doc.nodes)
    const asked = vi.mocked(layerHeights)
    asked.mockClear()
    expect([all.length > 1, viewHoldsNodes(all, fitted, VIEWPORT, false)]).toEqual([true, true])
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('keeps clear of the floating bars at the bottom while they are there', () => {
    const fitted = { ...frame('all', flat), azimuth: 0, polar: 0 }
    // the stage shows about 1027 units above and below its middle; the bars take the lowest 56 px (124 units)
    const z = 930 / 2 / fitted.scale - 100
    add('low', 0, z)
    expect(viewHoldsNodes(['low'], fitted, VIEWPORT, false)).toBe(false)
    useUI.setState({ showUI: false })
    expect(viewHoldsNodes(['low'], fitted, VIEWPORT, false)).toBe(true)
  })

  it('the shape itself decides, not the name under it: a picture dropped low stays under the pointer', () => {
    const fitted = { ...frame('all', flat), azimuth: 0, polar: 0 }
    const addPerson = (id: string, z: number) =>
      useDoc.getState().apply((doc) => void (doc.nodes[id] = createNode({ id, layerId: 'base', kind: 'person', label: 'On call person', x: 0, z })))
    // the lowest row the frame holds clear of the bars: a box (80 deep) whose south edge is 10 units above them
    const room = (930 / 2 - BAR_ROOM) / fitted.scale
    const z = fitted.target.z + room - 10 - 36
    add('box', 400, fitted.target.z + room - 10 - 40)
    expect(viewHoldsNodes(['box'], fitted, VIEWPORT, false)).toBe(true)
    // a person (72 deep) with the same south edge: its name hangs into the strip the bars take, its footprint does not
    addPerson('named', z)
    const block = captionBlock(useDoc.getState().doc.nodes.named)
    expect(block).not.toBeNull()
    expect(CAPTION_GAP + (block?.depth ?? 0)).toBeGreaterThan(10)
    expect(viewHoldsNodes(['named'], fitted, VIEWPORT, false)).toBe(true)
    // one whose footprint itself reaches into the strip is followed, as a box there is
    addPerson('lower', z + 20)
    expect(viewHoldsNodes(['lower'], fitted, VIEWPORT, false)).toBe(false)
    // "fit" still counts the name: asked to frame that first person, it leaves room for the name under it
    const framed = frame(['named'], flat)
    expect(framed.target.z).toBeGreaterThan(z)
  })

  it('2D: everything is framed with the names of the lowest row clear of the bars', () => {
    // a diagram whose height decides the fit: the long row pulled in to 200 wide, and a person far to the south
    useDoc.getState().apply((doc) => {
      for (const node of Object.values(doc.nodes)) node.position.x /= 13
      doc.nodes.low = createNode({ id: 'low', layerId: 'base', kind: 'person', label: 'On call person', x: 0, z: 900 })
    })
    const framing = frame('all', flat)
    const block = captionBlock(useDoc.getState().doc.nodes.low)
    expect(block).not.toBeNull()
    // where things are drawn, in pixels from the top of the stage (north is up in the 2D view)
    const drawnAt = (z: number) => 930 / 2 + (z - framing.target.z) * framing.scale
    const nameBottom = 936 + CAPTION_GAP + (block?.depth ?? 0)
    expect(drawnAt(nameBottom)).toBeCloseTo(930 - BAR_ROOM)
    // and the footprint ends above it by the gap and the name's own lines
    expect(drawnAt(936)).toBeLessThan(930 - BAR_ROOM - 13 * framing.scale)
    expect(viewHoldsNodes(['low'], { ...framing, azimuth: 0, polar: 0 }, VIEWPORT, false)).toBe(true)
  })

  it('3D: each shape by its own box, on its own layer', () => {
    const fitted = { ...frame('all', lens, ISO_AZIMUTH, ISO_POLAR), azimuth: ISO_AZIMUTH, polar: ISO_POLAR }
    add('mid', 0, 0, 'middle')
    expect(viewHoldsNodes(['mid'], fitted, VIEWPORT, true)).toBe(true)
    add('far', 9000, 0, 'top')
    expect(viewHoldsNodes(['far'], fitted, VIEWPORT, true)).toBe(false)
    // two shapes in opposite corners of the frame are both in it, though the box around the two is not
    expect(viewHoldsNodes(['n0', 'n5'], fitted, VIEWPORT, true)).toBe(true)
  })

  it('what is not on the stage does not count: a hidden layer, or a shape "show only" leaves out', () => {
    const fitted = { ...frame('all', flat), azimuth: 0, polar: 0 }
    add('far', 9000, 0, 'top')
    expect(viewHoldsNodes(['far'], fitted, VIEWPORT, false)).toBe(false)
    useUI.setState({ shownNodeIds: ['n0'] })
    expect(viewHoldsNodes(['far'], fitted, VIEWPORT, false)).toBe(true)
    useUI.setState({ shownNodeIds: null })
    useDoc.getState().updateLayer('top', { visible: false })
    expect(viewHoldsNodes(['far'], fitted, VIEWPORT, false)).toBe(true)
    expect(viewHoldsNodes(['gone'], fitted, VIEWPORT, false)).toBe(true)
  })
})

describe('a fit keeps clear of what floats over the stage (the free part)', () => {
  // The stage of a 1280 by 720 window in the AI factory interface, with Simulate's 340 px card at its left.
  const STAGE = { width: 932, height: 614 }
  const CARD = { x: 12, y: 12, width: 340, height: 357 }
  const FREE = { x: 352, y: 0, width: 580, height: 564 }

  /** Where a framing draws each shape of the document: its box in pixels of the stage (y down). */
  const drawn = (framing: { target: THREE.Vector3; scale: number }, azimuth: number, polar: number, tanHalf: number | null, ids?: string[]) => {
    const doc = useDoc.getState().doc
    const project = viewProjector({ ...framing, azimuth, polar }, STAGE, tanHalf)
    return (ids ?? Object.keys(doc.nodes)).map((id) => {
      const at = boxCorners(fitBox(doc, [id], tanHalf !== null)).map((corner) => project(corner))
      const xs = at.map((p) => p?.x ?? Number.NaN)
      const ys = at.map((p) => p?.y ?? Number.NaN)
      return { id, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
    })
  }
  const underCard = (box: { left: number; right: number; top: number; bottom: number }) =>
    box.left < CARD.x + CARD.width && box.right > CARD.x && box.top < CARD.y + CARD.height && box.bottom > CARD.y
  const on = (what: Parameters<typeof frameContent>[0], opts: Parameters<typeof frameContent>[4], azimuth = 0, polar = 0) => {
    const framing = frameContent(what, azimuth, polar, STAGE, opts)
    if (!framing) throw new Error('the stage has a size')
    return framing
  }

  it('flat: as it was, shapes lie under the card; framed into the free part, none does', () => {
    const was = on('all', flat)
    expect(drawn(was, 0, 0, null).some(underCard)).toBe(true)
    const now = on('all', { ...flat, free: FREE })
    const boxes = drawn(now, 0, 0, null)
    expect(boxes.some(underCard)).toBe(false)
    expect(Math.min(...boxes.map((box) => box.left))).toBeGreaterThan(352 + 20)
    expect(Math.max(...boxes.map((box) => box.right))).toBeLessThan(932 - 20)
    // 2,760 wide in 580 px with 6% on either side, and its middle in the middle of the free part
    expect(now.scale).toBeCloseTo(580 / (2760 * (1 + 2 * FIT_PADDING.content)))
    expect((Math.min(...boxes.map((box) => box.left)) + Math.max(...boxes.map((box) => box.right))) / 2).toBeCloseTo(352 + 290, 4)
  })

  it('in 3D, through the lens and without, from the angles a diagram opens at: no shape under the card', () => {
    for (const opts of [lens, { spatial: true, lens: false }]) {
      const tanHalf = opts.lens ? FULL_TAN : null
      for (const azimuth of [ISO_AZIMUTH, -ISO_AZIMUTH, 0, Math.PI]) {
        const boxes = drawn(on('all', { ...opts, free: FREE }, azimuth, ISO_POLAR), azimuth, ISO_POLAR, tanHalf)
        expect(boxes.some(underCard)).toBe(false)
        for (const box of boxes) {
          expect(box.left).toBeGreaterThan(352)
          expect(box.right).toBeLessThan(932)
          expect(box.top).toBeGreaterThan(0)
          expect(box.bottom).toBeLessThan(614 - BAR_ROOM + 1)
        }
      }
    }
  })

  it('a selection, and shapes that are named, go into the free part too', () => {
    useUI.setState({ selection: { nodeIds: ['n0', 'n1'], edgeIds: [] } })
    expect(drawn(on('selection', { ...flat, free: FREE }), 0, 0, null, ['n0', 'n1']).some(underCard)).toBe(false)
    const named = on(['n0'], { ...flat, free: FREE, padding: 0.35 })
    const [box] = drawn(named, 0, 0, null, ['n0'])
    // closed in on as before a shape explodes: 160 wide with 35% around it fills the free part's width
    expect(named.scale).toBeCloseTo(580 / (160 * 1.7))
    expect((box.left + box.right) / 2).toBeCloseTo(352 + 290, 4)
  })

  it('a few shapes stop at a comfortable zoom, and stand in the middle of the free part at that zoom', () => {
    useDoc.getState().apply((doc) => {
      for (const id of Object.keys(doc.nodes)) if (id !== 'n0') delete doc.nodes[id]
    })
    // nothing fades and no sheet or name of a layer is drawn, so that only the zoom "fit" stops at decides
    useUI.setState({ dive: false })
    keepLayerNames(false)
    for (const opts of [flat, lens]) {
      const [azimuth, polar] = opts.spatial ? [ISO_AZIMUTH, ISO_POLAR] : [0, 0]
      useDoc.getState().updateSettings({ showLayerPlanes: false })
      const framing = on('all', { ...opts, free: FREE }, azimuth, polar)
      expect(framing.scale).toBe(MAX_FIT_SCALE)
      const [box] = drawn(framing, azimuth, polar, opts.lens ? FULL_TAN : null, ['n0'])
      expect(Math.abs((box.left + box.right) / 2 - (352 + 290))).toBeLessThan(opts.lens ? 12 : 1e-6)
      expect(box.left).toBeGreaterThan(352)
    }
  })

  it('3D: backing off for the layers that would fade, no layer fades and the stack stays in the free part', () => {
    // a stage and a narrow card, where the fade and not the room decides how near the camera may come
    const wide = VIEWPORT
    const free = { x: 120, y: 0, width: 1130, height: 880 }
    const frame = () => {
      const framing = frameContent('all', Math.PI / 2, ISO_POLAR, wide, { ...lens, free })
      if (!framing) throw new Error('the stage has a size')
      return framing
    }
    const along = frame()
    const y = along.target.y + distanceForScale(along.scale, wide.height, FULL_TAN) * Math.cos(ISO_POLAR)
    const targets = presenceTargets(useDoc.getState().doc, { y, forwardY: -Math.cos(ISO_POLAR), tanHalfFov: FULL_TAN, aspect: wide.width / wide.height })
    expect(Math.min(...targets.values())).toBe(1)
    useUI.setState({ dive: false })
    expect(frame().scale).toBeGreaterThan(along.scale * 1.05)
    // backed off, the picture is still about the middle of the free part
    const project = viewProjector({ ...along, azimuth: Math.PI / 2, polar: ISO_POLAR }, wide, FULL_TAN)
    const xs = boxCorners(fitBox(useDoc.getState().doc, undefined, true)).map((corner) => project(corner)?.x ?? Number.NaN)
    expect(Math.min(...xs)).toBeGreaterThan(120)
    expect(Math.max(...xs)).toBeLessThan(1250)
    expect(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - (120 + 565))).toBeLessThan(40)
  })

  it('only while the interface is there: hidden, or in a picture, the whole stage is framed as ever', () => {
    useUI.setState({ showUI: false })
    expect(on('all', { ...flat, free: FREE })).toEqual(on('all', flat))
    useUI.setState({ showUI: true, exporting: true })
    expect(on('all', { ...lens, free: FREE }, ISO_AZIMUTH, ISO_POLAR)).toEqual(on('all', lens, ISO_AZIMUTH, ISO_POLAR))
  })

  it('a part that is named counts in a picture too, and comes before the free part: a slide framed clear of its band of words', () => {
    // The upper 73% of the picture: a story's slide carries its caption on a band along the bottom.
    const into = { x: 0, y: 0, width: 932, height: 448 }
    useUI.setState({ showUI: true, exporting: true })
    const whole = drawn(on('all', flat), 0, 0, null)
    expect((Math.min(...whole.map((box) => box.top)) + Math.max(...whole.map((box) => box.bottom))) / 2).toBeCloseTo(307, 4)
    const framing = on('all', { ...flat, into })
    const boxes = drawn(framing, 0, 0, null)
    expect(Math.min(...boxes.map((box) => box.top))).toBeGreaterThan(0)
    expect(Math.max(...boxes.map((box) => box.bottom))).toBeLessThan(448)
    expect((Math.min(...boxes.map((box) => box.top)) + Math.max(...boxes.map((box) => box.bottom))) / 2).toBeCloseTo(224, 4)
    expect((Math.min(...boxes.map((box) => box.left)) + Math.max(...boxes.map((box) => box.right))) / 2).toBeCloseTo(466, 4)
    // the card's free part gives way to it, in a picture and on the stage
    expect(on('all', { ...flat, free: FREE, into })).toEqual(framing)
    useUI.setState({ exporting: false })
    expect(on('all', { ...flat, free: FREE, into })).toEqual(on('all', { ...flat, into }))
    expect(on('all', { ...flat, free: FREE, into })).not.toEqual(on('all', { ...flat, free: FREE }))
  })

  it('a part that is named is centred in on the stage as in a picture: no room is kept in it for the bars', () => {
    // The upper 60% of the stage, with the interface shown: the bars along the foot are outside the part.
    const into = { x: 0, y: 0, width: 932, height: 368 }
    useUI.setState({ showUI: true, exporting: false })
    const boxes = drawn(on('all', { ...flat, into }), 0, 0, null)
    const top = Math.min(...boxes.map((box) => box.top))
    const bottom = Math.max(...boxes.map((box) => box.bottom))
    expect(top).toBeGreaterThan(0)
    expect(bottom).toBeLessThan(368)
    // as much room above the drawing as below it (with the 56 px kept at the top it stood 28 px low)
    expect((top + bottom) / 2).toBeCloseTo(184, 4)
    expect((Math.min(...boxes.map((box) => box.left)) + Math.max(...boxes.map((box) => box.right))) / 2).toBeCloseTo(466, 4)
    // and it is the framing a picture gets, to the number
    const shown = on('all', { ...lens, into }, ISO_AZIMUTH, ISO_POLAR)
    useUI.setState({ exporting: true })
    expect(on('all', { ...flat, into })).toEqual(on('all', { ...flat, into, free: FREE }))
    const pictured = on('all', { ...lens, into }, ISO_AZIMUTH, ISO_POLAR)
    expect(pictured.scale).toBe(shown.scale)
    expect(pictured.target.toArray()).toEqual(shown.target.toArray())
  })

  it('framed as the stage shows it, in a picture too: a capture of the automatic framing is the stage with no card on it', () => {
    // A stage so low that the 56 px kept for the bars decide the scale: 932 x 300.
    const low = { width: 932, height: 300 }
    const at = (opts: Parameters<typeof frameContent>[4], azimuth = 0, polar = 0) => {
      const framing = frameContent('all', azimuth, polar, low, opts)
      if (!framing) throw new Error('the stage has a size')
      return framing
    }
    for (const opts of [flat, lens, { spatial: true, lens: false }]) {
      for (const [azimuth, polar] of opts.spatial ? [[ISO_AZIMUTH, ISO_POLAR], [-1.2, 0.9]] : [[0, 0]]) {
        useUI.setState({ showUI: true, exporting: false })
        const onStage = at(opts, azimuth, polar)
        const besideCard = at({ ...opts, free: { x: 352, y: 0, width: 580, height: 250 } }, azimuth, polar)
        useUI.setState({ exporting: true })
        const pictured = at({ ...opts, asShown: true }, azimuth, polar)
        // the whole stage, with the room for its bars, to the number: the picture Build's stage shows
        expect(pictured.scale).toBe(onStage.scale)
        expect(pictured.target.toArray()).toEqual(onStage.target.toArray())
        // not beside the card, which is not in the picture
        expect(pictured.target.toArray()).not.toEqual(besideCard.target.toArray())
      }
    }
    // without it a picture keeps no room for bars: flat, the drawing is larger on this stage
    expect(at(flat).scale).toBeGreaterThan(at({ ...flat, asShown: true }).scale * 1.05)
    // with the interface hidden the stage keeps none either, and neither does its picture
    useUI.setState({ showUI: false })
    expect(at({ ...flat, asShown: true })).toEqual(at(flat))
  })

  it('with no free part, or one that is the stage less its usual bars, the framing is what it was to the number', () => {
    const usual = { x: 0, y: 0, width: 932, height: 564 }
    const whole = { x: 0, y: 0, width: 932, height: 614 }
    for (const opts of [flat, lens, { spatial: true, lens: false }]) {
      for (const [azimuth, polar] of [[0, 0], [ISO_AZIMUTH, ISO_POLAR], [-1.2, 0.9]]) {
        const was = on('all', opts, azimuth, polar)
        for (const free of [null, undefined, whole, usual]) {
          const now = on('all', { ...opts, free }, azimuth, polar)
          expect(now.scale).toBe(was.scale)
          expect(now.target.toArray()).toEqual(was.target.toArray())
        }
      }
    }
  })

  it('a shape that arrives under the card is not in the picture, though it is on the stage', () => {
    const fitted = { ...on('all', flat), azimuth: 0, polar: 0 }
    // the fitted view of the whole stage: its left third is under the card
    expect(viewHoldsNodes(['n0'], fitted, STAGE, false)).toBe(true)
    expect(viewHoldsNodes(['n0'], fitted, STAGE, false, FREE)).toBe(false)
    expect(viewHoldsNodes(['n1'], fitted, STAGE, false, FREE)).toBe(true)
    // the interface hidden, nothing floats there
    useUI.setState({ showUI: false })
    expect(viewHoldsNodes(['n0'], fitted, STAGE, false, FREE)).toBe(true)
  })
})

describe('a framing that is told how close it may come (the rig’s own, in the AI factory interface)', () => {
  const groundAt = (framing: { target: THREE.Vector3; scale: number }) => scaleOnGround({ ...framing, azimuth: ISO_AZIMUTH, polar: ISO_POLAR }, VIEWPORT.height, FULL_TAN, 0)
  const onGround = (most: number) => ({ onGround: most, scale: Infinity })

  it('without a lens comes as close as it is allowed and no closer', () => {
    useUI.setState({ selection: { nodeIds: ['n0'], edgeIds: [] } })
    expect(frame('selection', flat).scale).toBe(MAX_FIT_SCALE)
    expect(frame('selection', { ...flat, closest: onGround(1) }).scale).toBe(1)
  })

  it('is what it was, to the number, where the fit is further off than that', () => {
    for (const [opts, azimuth, polar] of [[flat, 0, 0], [lens, ISO_AZIMUTH, ISO_POLAR]] as const) {
      const was = frame('all', opts, azimuth, polar)
      const now = frame('all', { ...opts, closest: onGround(5) }, azimuth, polar)
      expect(now.scale).toBe(was.scale)
      expect(now.target.toArray()).toEqual(was.target.toArray())
    }
  })

  it('through a lens draws the ground no larger than allowed where the camera looks, and no smaller than it must', () => {
    const fitted = frame('all', lens, ISO_AZIMUTH, ISO_POLAR)
    const most = groundAt(fitted) / 2
    const held = frame('all', { ...lens, closest: onGround(most) }, ISO_AZIMUTH, ISO_POLAR)
    expect(held.scale).toBeLessThan(fitted.scale)
    expect(groundAt(held)).toBeLessThanOrEqual(most)
    expect(groundAt(held)).toBeCloseTo(most, 4)
  })

  it('draws the point looked at no larger than it is told either, and a framing into a part of the stage keeps its middle', () => {
    const part = { x: 352, y: 0, width: 580, height: 564 }
    const fitted = frame('all', { ...flat, free: part })
    const held = frame('all', { ...flat, free: part, closest: { onGround: Infinity, scale: fitted.scale / 2 } })
    expect(held.scale).toBe(fitted.scale / 2)
    // The point of the drawing under the middle of the part, across the stage, is the same one at both scales.
    const under = (framing: { target: THREE.Vector3; scale: number }) => framing.target.x + (part.x + part.width / 2 - VIEWPORT.width / 2) / framing.scale
    expect(under(held)).toBeCloseTo(under(fitted), 6)
  })
})

describe('the size a fit of everything gives the drawing on the whole stage (what the rig comes back to by itself)', () => {
  // What Simulate's 340 px card at the left of the stage leaves free.
  const BESIDE_CARD = { x: 352, y: 0, width: VIEWPORT.width - 352, height: VIEWPORT.height - 50 }

  // A small drawing, two shapes 800 apart on one layer: the whole stage shows it above 100 per cent, the part beside the card under it.
  beforeEach(() => {
    const doc = createDocument('test')
    for (const [id, x] of [['a', -400], ['b', 400]] as const) doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x, z: 0 })
    useDoc.getState().setDocument(doc)
  })

  it('is the scale of the fit into the whole stage in the flat view, larger than a fit beside a card draws it', () => {
    const size = sizeOnWholeStage(0, 0, VIEWPORT, flat)
    expect(size).toBe(frame('all', flat).scale)
    expect(size).toBeGreaterThan(1)
    expect(frame('all', { ...flat, free: BESIDE_CARD }).scale).toBeLessThan(1)
  })

  it('gives the drawing Build’s framing back, to the number, when the card goes that the fit was asked for beside: key 1 in Simulate, then Shift+1', () => {
    for (const [opts, azimuth, polar] of [[flat, 0, 0], [lens, ISO_AZIMUTH, ISO_POLAR]] as const) {
      const build = frame('all', opts, azimuth, polar)
      const beside = frame('all', { ...opts, free: BESIDE_CARD }, azimuth, polar)
      expect(beside.scale).toBeLessThan(build.scale)
      // The rig's own framing for the card that went: no closer than the camera stands beside the card, 100 per cent, or the size asked for.
      const stands = scaleOnGround({ ...beside, azimuth, polar }, VIEWPORT.height, opts.lens ? FULL_TAN : null, 0)
      const closest = closestByItself({ stands, scale: beside.scale, asked: sizeOnWholeStage(azimuth, polar, VIEWPORT, opts), building: false })
      const back = frame('all', { ...opts, closest }, azimuth, polar)
      expect(back.scale).toBe(build.scale)
      expect(back.target.toArray()).toEqual(build.target.toArray())
    }
  })

  it('is 0 while the stage has no size: nothing was asked of it', () => {
    expect(sizeOnWholeStage(0, 0, { width: 0, height: 0 }, flat)).toBe(0)
  })
})

describe('a line begun on an empty stage is given back where the hand left the camera', () => {
  /** How large the ground was drawn where the line was begun: the rig’s framing of its own comes no closer. */
  const BEGUN = 0.6
  const closest = { onGround: BEGUN, scale: Infinity }
  /** Where the hand left the camera: the line stands off the middle of the stage, as the camera followed it. */
  const builtFlat = { target: new THREE.Vector3(420, 0, -60), azimuth: 0, polar: 0, scale: BEGUN }
  const builtLens = { target: new THREE.Vector3(330, 0, 150), azimuth: ISO_AZIMUTH, polar: ISO_POLAR, scale: BEGUN }
  /** What a card at the left of the stage leaves free: it stands on the first shapes of the line where the hand left the camera. */
  const BESIDE_CARD = { x: 560, y: 0, width: VIEWPORT.width - 560, height: VIEWPORT.height - 50 }

  // Five shapes in a row on one layer, 260 apart: a line built by keys.
  beforeEach(() => {
    const doc = createDocument('test')
    for (let i = 0; i < 5; i++) doc.nodes[`s${i}`] = createNode({ id: `s${i}`, layerId: doc.layers[0].id, x: i * 260, z: 0 })
    useDoc.getState().setDocument(doc)
  })

  it('through the lens: the camera looks where it looked, as far and as high, where a fit looks at the middle of the sheet', () => {
    expect(viewHoldsNodes(shapesOnStage(useDoc.getState().doc), builtLens, VIEWPORT, true)).toBe(true)
    const fitted = frame('all', { ...lens, closest }, ISO_AZIMUTH, ISO_POLAR)
    expect(fitted.target.distanceTo(builtLens.target)).toBeGreaterThan(100)
    const back = frame('all', { ...lens, closest, back: builtLens }, ISO_AZIMUTH, ISO_POLAR)
    expect(back.target.toArray()).toEqual(builtLens.target.toArray())
    expect(back.scale).toBe(builtLens.scale)
  })

  it('in the flat view: the line stands where it stood, not in the middle of the stage', () => {
    const fitted = frame('all', { ...flat, closest })
    expect(fitted.target.x).toBeCloseTo(520, 6)
    const back = frame('all', { ...flat, closest, back: builtFlat })
    expect(back.target.toArray()).toEqual(builtFlat.target.toArray())
    expect(back.scale).toBe(builtFlat.scale)
  })

  it('not while a card stands on a shape of the line: everything is fitted beside the card, no closer than the line was begun at; and again when the card has gone', () => {
    for (const [opts, built, azimuth, polar] of [[flat, builtFlat, 0, 0], [lens, builtLens, ISO_AZIMUTH, ISO_POLAR]] as const) {
      expect(viewHoldsNodes(shapesOnStage(useDoc.getState().doc), built, VIEWPORT, opts.lens, BESIDE_CARD)).toBe(false)
      const beside = frame('all', { ...opts, free: BESIDE_CARD, closest, back: built }, azimuth, polar)
      expect(beside).toEqual(frame('all', { ...opts, free: BESIDE_CARD, closest }, azimuth, polar))
      expect(scaleOnGround({ ...beside, azimuth, polar }, VIEWPORT.height, opts.lens ? FULL_TAN : null, 0)).toBeLessThanOrEqual(BEGUN + 1e-9)
      expect(frame('all', { ...opts, closest, back: built }, azimuth, polar).target.toArray()).toEqual(built.target.toArray())
    }
  })

  it('the view that is given back is a copy: whoever moves the camera from there moves nothing of what the rig keeps', () => {
    const back = frame('all', { ...flat, closest, back: builtFlat })
    back.target.x += 100
    expect(builtFlat.target.x).toBe(420)
  })
})

describe('the shapes a framing is about', () => {
  it('on the stage: the ones on a layer that is shown, less what "show only" leaves out', () => {
    const doc = useDoc.getState().doc
    expect(shapesOnStage(doc)).toEqual(['n0', 'n1', 'n2', 'n3', 'n4', 'n5'])
    useUI.setState({ shownNodeIds: ['n1', 'n4'] })
    expect(shapesOnStage(doc)).toEqual(['n1', 'n4'])
    useUI.setState({ shownNodeIds: null })
    useDoc.getState().apply((draft) => {
      draft.layers[1].visible = false
    })
    expect(shapesOnStage(useDoc.getState().doc)).toEqual(['n0', 'n1', 'n4', 'n5'])
  })
})
