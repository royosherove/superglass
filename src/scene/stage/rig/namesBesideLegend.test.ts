import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../../model/defaults'
import { shapeBoxes } from '../../../model/geometry'
import { layerElevation } from '../../../model/layers'
import { storeyPlaces } from '../../../model/storey'
import type { ArchDocument } from '../../../model/types'
import { loadSample, SAMPLES } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import * as THREE from 'three'
import { boxCorners } from '../bounds'
import { FULL_TAN, ISO_AZIMUTH, ISO_POLAR } from '../constants'
import { MOST_GIVEN } from '../freePart'
import { viewBasis, viewProjector } from '../math'
import type { Framing, StagePart } from '../math'
import { nameColumns, namePlate, plateCorners, platesOf } from '../sheets/namePlate'
import { keepLayerNames } from '../sheets/nameTabs'
import { layerSheet, nameRim } from '../sheets/sheetBox'
import { roughTabWidth, tabLabel } from '../sheets/tabSlide'
import { frameContent } from './framing'
import type { FramingOptions } from './framing'
import { framesForCapture } from './hand'

// The columns of names and their plates as they are, counted: how often one fit finds the columns and lays a plate.
vi.mock('../sheets/namePlate', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sheets/namePlate')>()
  return { ...real, nameColumns: vi.fn(real.nameColumns), namePlate: vi.fn(real.namePlate) }
})

/**
 * A fit of the whole stack in the 3D view keeps the names of the layers clear of the legend at the foot of the
 * stage, on its left. The stage is the one of a window of 1280 x 720 in the classic interface, with the free
 * part and the legend with its air as the page gives them there; the legend's corner runs on to the foot.
 */
const STAGE = { width: 932, height: 584 }
const FREE = { x: 0, y: 0, width: 932, height: 534 }
const LEGEND = { x: 0, y: 480, width: 178, height: 58 }
const CORNER = { ...LEGEND, height: STAGE.height - LEGEND.y }
/** The same window in the simple interface, with a choice of what the shapes show: a wider stage, nothing along its edges. */
const SIMPLE = { stage: { width: 1280, height: 544 }, legend: { x: 0, y: 440, width: 184, height: 58 } }
const DEG = Math.PI / 180

/** "Layered system" with every layer on one storey and more layers on it, each named by a word and its number: one column of names at the corner nearest the reader. */
function column(layers: number, word = 'Bay'): ArchDocument {
  const doc = structuredClone(loadSample('layered-system')!)
  for (let at = doc.layers.length; at < layers; at++) doc.layers.push({ ...doc.layers[0], id: `shelf${at}` })
  doc.layers.forEach((layer, at) => {
    layer.name = `${word} ${at + 1}`
    if (at > 0) layer.beside = true
  })
  return doc
}

function show(doc: ArchDocument): ArchDocument {
  useDoc.getState().setDocument(doc)
  return useDoc.getState().doc
}

const opening: FramingOptions = { spatial: true, lens: true, free: FREE }

function fit(opts: Partial<FramingOptions> = {}, azimuth = ISO_AZIMUTH, stage = STAGE) {
  const framing = frameContent('all', azimuth, ISO_POLAR, stage, { ...opening, ...opts })
  if (!framing) throw new Error('the stage has a size')
  return framing
}

/** The box on the stage of every name plate that a view of the drawing lays, the plate that counts among them. */
function plates(doc: ArchDocument, framing: Framing, azimuth = ISO_AZIMUTH, stage = STAGE): StagePart[] {
  const view = { target: framing.target, azimuth, polar: ISO_POLAR, scale: framing.scale }
  const project = viewProjector(view, stage, FULL_TAN)
  const axes = viewBasis(azimuth, ISO_POLAR)
  const point = new THREE.Vector3()
  const storeys = storeyPlaces(doc.layers)
  const shown = doc.layers.flatMap((layer, at) => (layer.visible ? [{ rect: layerSheet(doc, layer.id), y: layerElevation(doc, layer.id), width: roughTabWidth(tabLabel(layer.name)), rim: nameRim(doc, layer.id), floor: storeys[at].storey }] : []))
  const boxes: StagePart[] = []
  nameColumns(shown).forEach((names, index) => {
    if (names.leftOut) return
    const { y } = shown[index]
    for (const { width, down } of platesOf(names, shown[index].width)) {
      const plate = namePlate(axes, names.rect, width, ({ head }) => project(point.set(head.x, y, head.z))?.pixels ?? 1, names.widest, names.rim)
      const at = plateCorners(plate, y, width, down).flatMap((corner) => project(point.set(corner.x, corner.y, corner.z)) ?? [])
      const across = at.map((corner) => corner.x)
      const downward = at.map((corner) => corner.y)
      boxes.push({ x: Math.min(...across), y: Math.min(...downward), width: Math.max(...across) - Math.min(...across), height: Math.max(...downward) - Math.min(...downward) })
    }
  })
  return boxes
}

/** How many name plates of a framing lie on a part of the stage: on the legend with its air, unless another is named. */
function inCorner(doc: ArchDocument, framing: Framing, corner: StagePart = LEGEND, azimuth = ISO_AZIMUTH, stage = STAGE): number {
  return plates(doc, framing, azimuth, stage).filter((box) => box.x < corner.x + corner.width && box.x + box.width > corner.x && box.y < corner.y + corner.height && box.y + box.height > corner.y).length
}

beforeEach(() => {
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, showUI: true, exporting: false, presenting: false, dive: true, shownNodeIds: null })
})

afterEach(() => {
  keepLayerNames(true)
  useDoc.getState().setDocument(createDocument())
})

describe('a column of twelve short names that hangs down onto the legend', () => {
  it('is framed beside the legend: no name lies on it, the drawing stands further right and smaller', () => {
    const doc = show(column(12))
    const today = fit()
    expect(inCorner(doc, today)).toBe(2)
    expect(today.strip).toBeUndefined()
    const beside = fit({ legend: LEGEND })
    expect(inCorner(doc, beside)).toBe(0)
    // 445 of the 512 steps of the strip to the legend's far side, 155 px: the drawing at 79 per cent of its size of today
    expect(beside.strip).toBe((LEGEND.width * 445) / 512)
    expect(beside.scale).toBeCloseTo(0.35360575, 8)
    expect(beside.scale / today.scale).toBeCloseTo(0.7885, 3)
    expect(beside.target.toArray().map((at) => Math.round(at * 100) / 100)).toEqual([-136.4, -111.07, 214.55])
    // it is the framing into the free part less that strip, and nothing else
    const { strip, ...framing } = beside
    expect(fit({ free: { ...FREE, x: strip!, width: FREE.width - strip! } })).toEqual(framing)
  })

  it('by the least strip: with one pixel less a name lies on the legend', () => {
    const doc = show(column(12))
    const { strip } = fit({ legend: LEGEND })
    const less = strip! - 1
    expect(inCorner(doc, fit({ free: { ...FREE, x: less, width: FREE.width - less } }))).toBeGreaterThan(0)
    expect(strip!).toBeLessThanOrEqual(LEGEND.width)
  })

  it('is framed as ever where no legend stands: none handed in, the interface hidden, before a room, in a picture, the names off', () => {
    show(column(12))
    const asEver = (state: Partial<ReturnType<typeof useUI.getState>>, opts: Partial<FramingOptions> = {}) => {
      useUI.setState(state)
      expect(fit({ legend: LEGEND, ...opts }), JSON.stringify(state)).toEqual(fit(opts))
    }
    expect(fit({ legend: null })).toEqual(fit())
    asEver({ showUI: false })
    asEver({ showUI: true, presenting: true })
    asEver({ presenting: false, exporting: true })
    asEver({ exporting: true }, { asShown: true })
    asEver({ exporting: false }, { into: { x: 100, y: 60, width: 700, height: 400 } })
    keepLayerNames(false)
    useDoc.getState().updateSettings({ showLayerPlanes: false })
    asEver({})
  })

  it('takes no step while the column keeps its corner of the stack: one degree on, the fitted scale differs by under one and a half per cent', () => {
    const doc = show(column(12))
    // seen from the south, between the two turns at which the column glides to the next corner
    for (let degrees = -27; degrees < 38; degrees++) {
      const [here, next] = [degrees, degrees + 1].map((at) => fit({ legend: LEGEND }, at * DEG))
      expect(here.strip, `${degrees} degrees round`).toBeDefined()
      expect(inCorner(doc, here, LEGEND, degrees * DEG), `${degrees} degrees round`).toBe(0)
      expect(Math.abs(next.scale / here.scale - 1), `${degrees} degrees round`).toBeLessThan(0.015)
    }
  })

  it.each([
    { layers: 12, word: 'Storehouse', strip: 201.6, size: 0.803 },
    { layers: 13, word: 'Bay', strip: 154.7, size: 0.876 },
    { layers: 30, word: 'Bay', strip: 161.3, size: 0.869 },
    { layers: 200, word: 'Bay', strip: 168.3, size: 0.861 },
    { layers: 30, word: 'Storehouse', strip: 208.6, size: 0.816 },
    { layers: 200, word: 'Storehouse', strip: 215.2, size: 0.809 },
  ])('so is a column of $layers layers named $word and a number: the strip $strip px, the drawing at $size of its size of today', ({ layers, word, strip, size }) => {
    const doc = show(column(layers, word))
    const today = fit()
    expect(inCorner(doc, today)).toBeGreaterThan(0)
    const beside = fit({ legend: LEGEND })
    expect(inCorner(doc, beside)).toBe(0)
    expect(beside.strip).toBeCloseTo(strip, 1)
    expect(beside.strip!).toBeLessThanOrEqual(FREE.width * MOST_GIVEN)
    expect(beside.scale / today.scale).toBeCloseTo(size, 3)
    // a column that leaves names out says how many on a plate under its lowest name: below the legend, in the row of the bars, it reads and is left
    expect(inCorner(doc, beside, CORNER)).toBe(layers > 12 ? 1 : 0)
  })

  it('half way round the drawing no name lies on the legend, and the fit steps by no more than it steps today', () => {
    const doc = show(column(12))
    const most = { today: 0, beside: 0 }
    for (let degrees = -60; degrees < 120; degrees++) {
      const [here, next] = [degrees, degrees + 1].map((at) => ({ today: fit({}, at * DEG), beside: fit({ legend: LEGEND }, at * DEG) }))
      expect(inCorner(doc, here.beside, LEGEND, degrees * DEG), `${degrees} degrees round`).toBe(0)
      most.today = Math.max(most.today, Math.abs(next.today.scale / here.today.scale - 1))
      most.beside = Math.max(most.beside, Math.abs(next.beside.scale / here.beside.scale - 1))
    }
    // where the column glides to the next corner of the stack: today by a tenth, beside the legend by less
    expect(most.today).toBeGreaterThan(0.1)
    expect(most.beside).toBeLessThan(0.085)
  })
})

describe('the framing of today stands, to the last digit', () => {
  it('where the names stand clear: a stack of short names as it opens, and from the other side', () => {
    const doc = show(loadSample('layered-system')!)
    for (const azimuth of [ISO_AZIMUTH, Math.PI + ISO_AZIMUTH]) {
      const today = fit({}, azimuth)
      expect(inCorner(doc, today, LEGEND, azimuth)).toBe(0)
      expect(fit({ legend: LEGEND }, azimuth)).toEqual(today)
    }
  })

  it('in each view a drawing opens in, unless a name lay on the legend: then none does', () => {
    const doc = show(loadSample('layered-system')!)
    const stood = { clear: 0, broughtClear: 0 }
    for (const degrees of [35, 0, -35, 180, -156]) {
      const today = fit({}, degrees * DEG)
      const beside = fit({ legend: LEGEND }, degrees * DEG)
      if (inCorner(doc, today, LEGEND, degrees * DEG) === 0) {
        expect(beside, `${degrees} degrees round`).toEqual(today)
        stood.clear++
      } else {
        expect(inCorner(doc, beside, LEGEND, degrees * DEG), `${degrees} degrees round`).toBe(0)
        stood.broughtClear++
      }
    }
    // square to the south the lowest name hangs down onto the legend
    expect(stood).toEqual({ clear: 4, broughtClear: 1 })
  })

  it('for every example of the list: none of them has a name on the legend, and none moves', () => {
    const walked = { clear: 0, broughtClear: 0, left: 0 }
    for (const { id } of SAMPLES) {
      const doc = show(loadSample(id)!)
      const today = fit()
      const beside = fit({ legend: LEGEND })
      if (inCorner(doc, today) === 0) {
        expect(beside, id).toEqual(today)
        walked.clear++
      } else if (beside.strip !== undefined) {
        expect(inCorner(doc, beside), id).toBe(0)
        walked.broughtClear++
      } else {
        expect(beside, id).toEqual(today)
        walked.left++
      }
    }
    expect(SAMPLES.length).toBeGreaterThan(0)
    expect(walked).toEqual({ clear: SAMPLES.length, broughtClear: 0, left: 0 })
  })

  it('where the widest strip that a side of the stage gives up still leaves a name on the legend', () => {
    const doc = show(column(12))
    const wide = { x: 0, y: 100, width: 700, height: 440 }
    const today = fit()
    expect(inCorner(doc, today, wide)).toBeGreaterThan(0)
    expect(fit({ legend: wide })).toEqual(today)
  })

  it('in the simple interface, where the column hangs beside the legend: twelve, thirty and two hundred layers', () => {
    const lean = (opts: Partial<FramingOptions> = {}) => fit({ free: null, ...opts }, ISO_AZIMUTH, SIMPLE.stage)
    for (const layers of [12, 30, 200]) {
      const doc = show(column(layers))
      const today = lean()
      expect(inCorner(doc, today, SIMPLE.legend, ISO_AZIMUTH, SIMPLE.stage), `${layers} layers`).toBe(0)
      expect(lean({ legend: SIMPLE.legend }), `${layers} layers`).toEqual(today)
      // and with nothing shown by the shapes, where no legend stands
      expect(lean({ legend: null }), `${layers} layers`).toEqual(today)
    }
  })
})

describe('what a fit costs', () => {
  /** How often one fit finds the columns of names, and how many plates it lays. */
  const work = (opts: Partial<FramingOptions> = {}) => {
    const [found, laid] = [vi.mocked(nameColumns), vi.mocked(namePlate)]
    found.mockClear()
    laid.mockClear()
    fit(opts)
    return { found: found.mock.calls.length, laid: laid.mock.calls.length }
  }

  it('finds the columns of names once and lays the plates once more than today where the names stand clear', () => {
    show(loadSample('layered-system')!)
    const today = work()
    expect(today).toEqual({ found: 1, laid: 2 * 3 })
    expect(work({ legend: LEGEND })).toEqual({ found: 1, laid: today.laid + 3 })
  })

  it('lays a bounded number of plates for the strip, and as many for two thousand layers on one storey as for two hundred', () => {
    show(column(12))
    const strip = work({ legend: LEGEND })
    show(column(200))
    const twoHundred = work({ legend: LEGEND })
    show(column(2_000))
    const twoThousand = work({ legend: LEGEND })
    // twelve names in 43 views: today's, the strip to the legend's far side and nine halvings, each with the view that is asked of the legend
    expect(strip).toEqual({ found: 1, laid: 12 * 43 })
    // twelve names and the plate that counts in 44 views
    expect(twoHundred).toEqual({ found: 1, laid: 13 * 44 })
    expect(twoThousand).toEqual(twoHundred)
  })

  it('leaves two hundred layers on one storey their size: the shapes take at least a seventh of the height of the stage', () => {
    const doc = show(column(200))
    const { scale } = fit({ legend: LEGEND })
    const { up } = viewBasis(ISO_AZIMUTH, ISO_POLAR)
    const heights = shapeBoxes(doc, Object.values(doc.nodes)).flatMap((box) => boxCorners(box).map((corner) => corner.dot(up)))
    expect(((Math.max(...heights) - Math.min(...heights)) * scale) / STAGE.height).toBeGreaterThanOrEqual(1 / 7)
  })
})

describe('a picture of a drawing that is framed beside the legend', () => {
  const stage = { width: 932, height: 584 }
  const ask = (over: Partial<Parameters<typeof framesForCapture>[0]>) => framesForCapture({ factory: true, autoFit: true, owed: false, framedInto: null, stage, reserve: 56, ...over })

  it('is framed into the whole stage although the framing was made for the whole stage: the legend is not in the picture', () => {
    expect(ask({ besideLegend: true })).toBe(true)
    expect(ask({ besideLegend: true, framedInto: { x: 0, y: 0, width: 932, height: 534 } })).toBe(true)
  })

  it('is the stage’s own where no strip was taken, or the person placed the camera', () => {
    expect(ask({ besideLegend: false })).toBe(false)
    expect(ask({ besideLegend: false, framedInto: { x: 0, y: 0, width: 932, height: 534 } })).toBe(false)
    expect(ask({ besideLegend: true, autoFit: false })).toBe(false)
    expect(ask({ besideLegend: true, owed: true })).toBe(false)
  })
})
