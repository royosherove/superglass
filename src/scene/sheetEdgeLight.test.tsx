// @vitest-environment jsdom
import { act } from 'react'
import { Color as ThreeColor, MaxEquation } from 'three'
import type { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONNECTOR_HALO, haloBandWidth } from '../look/glow'
import { mix, parseHex } from '../model/colors'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ID, Layer } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { mountOnStage } from './layerCarry/testing'
import type { TestStage } from './layerCarry/testing'
import { resetDive } from './layerDive'
import { LayerSheets } from './LayerSheets'
import { ARRIVE_MS } from './liveChanges'
import { ACTIVE, EDGE_LIGHT, OUTLINE, sheetColors } from './stage/sheets/palette'
import { actIsOver, goTo } from './stage/sheets/pulseTesting'
import { stageView } from './stage/viewState'

/**
 * The glowing edge of a sheet on the stage (`Layer.sheetGlow`): the real sheets' component on a stage with no
 * graphics card behind it, in the 3D view. Four layers, bottom to top: Pier says nothing and is the layer in
 * hand, Shed says 1, Crane says 0.5 and is outline only, Mast says 0.8 and is hidden. The parts of a sheet are
 * read by their names: `sheet-halo` is a band of the falloff, `sheet-core` the core on the border, `sheet-glow`
 * the line of light of the layer in hand. A name tab has no part here: its text and its font are not this test's.
 */

vi.mock('./stage/sheets/NameTab', () => ({ NameTab: () => null }))

const GROUND = '#0f2440'
const LAYERS: readonly Layer[] = [
  createLayer('Pier', 0, 'pier'),
  { ...createLayer('Shed', 1, 'shed'), sheetGlow: 1 },
  { ...createLayer('Crane', 2, 'crane'), outlineOnly: true, sheetGlow: 0.5 },
  { ...createLayer('Mast', 3, 'mast'), visible: false, sheetGlow: 0.8 },
]

let stage: TestStage
let clock: number

/** A line of a sheet as its part says it. */
interface LinePart {
  visible: boolean
  material: { linewidth: number; opacity: number; color: ThreeColor; dashed: boolean; dashSize: number; gapSize: number; blendEquation: number }
}

/** The parts of that name of a layer's sheet, in the order in which they are drawn; none where the sheet has none. */
function partsOf(layerId: ID, name: string): LinePart[] {
  const sheet = stage.named('layer-sheet').find((group) => group.userData.layerId === layerId)
  return (sheet?.children.filter((child: Object3D) => child.name === name) ?? []) as unknown as LinePart[]
}

const hex = (part: LinePart): string => `#${part.material.color.getHexString()}`

/** The bands of the falloff of a layer's sheet, the widest first. */
const bandsOf = (layerId: ID): LinePart[] => partsOf(layerId, 'sheet-halo')
const coreOf = (layerId: ID): LinePart | undefined => partsOf(layerId, 'sheet-core')[0]

/** The layers whose sheet has a part of that name, in the order of the stack. */
const wearing = (name: string): ID[] => LAYERS.map((layer) => layer.id).filter((id) => partsOf(id, name).length > 0)

/** The widths of the bands in screen pixels, the widest first, and the share of the strength that each shows. */
const BANDS = CONNECTOR_HALO.bands.toSorted((a, b) => b.widths - a.widths)
const WIDTHS = BANDS.map((band) => haloBandWidth(EDGE_LIGHT.line, band))

/** What a layer's sheet is asked to look like while another layer is in hand. */
const edge = (layer: Layer) => sheetColors(GROUND, layer.color, false, false, 0, layer.outlineOnly === true, layer.sheetGlow)

/** How far a colour stands from the ground, in steps of a colour of eight bits. */
function far(colour: string): number {
  const [ground, at] = [GROUND, colour].map(parseHex)
  return Math.hypot(at.r - ground.r, at.g - ground.g, at.b - ground.b)
}

/** True where two colours are one to the step of a colour of eight bits. */
function same(one: string, other: string): boolean {
  const [a, b] = [one, other].map(parseHex)
  return Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) <= 1
}

/** Every part of that name on the stage, whichever group holds it. */
function parts(name: string): number {
  let count = 0
  stage.scene().traverse((part: Object3D) => void (part.name === name && count++))
  return count
}

function frameAt(now: number): void {
  clock = now
  stage.frame()
}

beforeEach(() => {
  clock = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  const doc = createDocument('Harbour')
  doc.layers = structuredClone(LAYERS) as Layer[]
  doc.groundLayerId = 'pier'
  doc.settings = { ...doc.settings, background: GROUND, showLayerPlanes: true }
  for (const layer of doc.layers) doc.nodes[`on-${layer.id}`] = createNode({ id: `on-${layer.id}`, layerId: layer.id, label: '', x: 0, z: 0 })
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'factory', viewMode: '3d', exporting: false, presenting: false, diagramTransition: null, focusLayerIds: [], selection: { nodeIds: [], edgeIds: [] } })
  useUI.getState().setActiveLayer('pier')
  resetDive()
  stageView.flat = 0
  stage = mountOnStage(<LayerSheets />)
  // A light is laid against the ground behind the scene, as the app's stage has it.
  stage.scene().background = new ThreeColor(GROUND)
  // The first frames of a stage settle what was just mounted.
  for (let i = 0; i < 3; i++) stage.frame()
})

afterEach(() => {
  stage.unmount()
  stageView.flat = 1
  vi.restoreAllMocks()
  useUI.setState({ exporting: false, presenting: false, viewMode: '2d' })
})

describe('the glowing edge of a sheet, on the stage', () => {
  it('while the drawing is edited: a core and its falloff on each sheet that says one and shows, and the wide line of light on the layer in hand alone', async () => {
    expect(wearing('sheet-halo')).toEqual(['shed', 'crane'])
    expect(wearing('sheet-core')).toEqual(['shed', 'crane'])
    expect(wearing('sheet-glow')).toEqual(['pier'])
    expect([parts('sheet-halo'), parts('sheet-core')]).toEqual([2 * BANDS.length, 2])
    // The layer in hand says a glowing edge itself: its own line of light, and no second light.
    await goTo('shed')
    stage.frame()
    expect([wearing('sheet-halo'), wearing('sheet-glow')]).toEqual([['crane'], ['shed']])
    // The layer in hand is outline only: it has its glowing edge and no line of light of a layer in hand.
    await goTo('crane')
    stage.frame()
    expect([wearing('sheet-halo'), wearing('sheet-glow')]).toEqual([['shed', 'crane'], []])
  })

  it('in a picture: the light on each sheet that says one and shows, and on no other', () => {
    act(() => useUI.setState({ exporting: true }))
    stage.frame()
    expect([wearing('sheet-halo'), wearing('sheet-core'), wearing('sheet-glow')]).toEqual([['shed', 'crane'], ['shed', 'crane'], []])
  })

  it('a hidden layer that says one has none, and with the sheets switched off no sheet has one', () => {
    expect([bandsOf('mast'), coreOf('mast')]).toEqual([[], undefined])
    act(() => useDoc.getState().apply((doc) => void (doc.settings.showLayerPlanes = false)))
    stage.frame()
    expect([parts('sheet-halo'), parts('sheet-core'), parts('sheet-glow')]).toEqual([0, 0, 0])
  })

  it('is striped as the border is on a sheet that is outline only, core and falloff, and full lines on a sheet with a surface', () => {
    for (const part of [...bandsOf('crane'), coreOf('crane')!]) expect(part.material).toMatchObject({ dashed: true, dashSize: OUTLINE.dash, gapSize: OUTLINE.gap })
    for (const part of [...bandsOf('shed'), coreOf('shed')!]) expect(part.material).toMatchObject({ dashed: false })
  })

  it('at rest is a thin core in its own colour over bands that are wider and weaker the further they reach', () => {
    for (const layer of [LAYERS[1], LAYERS[2]]) {
      const light = edge(layer).edgeLight!
      expect(coreOf(layer.id)).toMatchObject({ material: { linewidth: EDGE_LIGHT.coreWidth, opacity: 1 } })
      expect(hex(coreOf(layer.id)!)).toBe(light.core)
      const bands = bandsOf(layer.id)
      expect(bands.map((band) => band.material.linewidth)).toEqual(WIDTHS)
      expect(bands.map((band) => band.visible)).toEqual(BANDS.map(() => true))
      // Laid as the lighter of the band and what is under it, in the colour that the halo of a connector comes to.
      bands.forEach((band, at) => {
        expect(band.material.blendEquation).toBe(MaxEquation)
        expect(same(hex(band), mix(GROUND, light.ink, light.glow * CONNECTOR_HALO.strength * BANDS[at].share)), `${layer.name}, band ${at}: ${hex(band)}`).toBe(true)
      })
      expect(far(hex(bands[0]))).toBeLessThan(far(hex(bands[bands.length - 1])))
      expect(far(hex(bands[bands.length - 1]))).toBeLessThan(far(light.core))
    }
  })

  it('is as strong as the layer says: the falloff of a sheet at 1 stands further from the ground than that of a sheet at 0.5', () => {
    const [shed, crane] = [bandsOf('shed'), bandsOf('crane')]
    shed.forEach((band, at) => expect(far(hex(band)) / far(hex(crane[at]))).toBeCloseTo(2, 0))
  })

  it('the layer in hand keeps the wider line of light, and an outline-only sheet in hand a light that does not swell with the pulse of its border', async () => {
    expect(partsOf('pier', 'sheet-glow')[0]).toMatchObject({ material: { linewidth: ACTIVE.glowWidth, opacity: 1 } })
    expect(ACTIVE.glowWidth).toBeGreaterThan(Math.max(...WIDTHS))
    await goTo('crane')
    frameAt(1010)
    frameAt(1100)
    expect(bandsOf('crane').map((band) => band.material.linewidth)).toEqual(WIDTHS)
    expect(coreOf('crane')).toMatchObject({ material: { linewidth: EDGE_LIGHT.coreWidth, opacity: 1 } })
  })

  it('with no ground behind the scene there is nothing to glow against: the core alone', () => {
    stage.scene().background = null
    stage.frame()
    expect(bandsOf('shed').map((band) => band.visible)).toEqual(BANDS.map(() => false))
    expect(coreOf('shed')).toMatchObject({ material: { opacity: 1 } })
  })

  it('a sheet that says one wears the light of its field while it forms and stands at rest in its own light, not in none', async () => {
    await act(async () => {
      useDoc.getState().apply((doc) => void doc.layers.push({ ...createLayer('Beacon', 4, 'beacon'), sheetGlow: 0.5 }))
      await actIsOver()
    })
    const sheet = () => stage.named('layer-sheet').find((group) => group.userData.layerId === 'beacon')
    const part = (name: string) => (sheet()?.children.filter((child: Object3D) => child.name === name) ?? []) as unknown as LinePart[]
    const own = sheetColors(GROUND, createLayer('Beacon', 4, 'beacon').color, false, false, 0, false, 0.5).edgeLight!
    frameAt(1000)
    frameAt(1100)
    // While it forms it wears the line of light of its field, and its own light has not come yet.
    expect(part('sheet-glow')[0].material.linewidth).toBeGreaterThan(ACTIVE.glowWidth)
    expect(part('sheet-core')[0].material.opacity).toBeLessThan(0.5)
    // The last frame of a film of sixty a second: its own light is nearly whole.
    frameAt(1000 + ARRIVE_MS - 16)
    expect(part('sheet-core')[0].material.opacity).toBeGreaterThan(0.9)
    frameAt(1000 + ARRIVE_MS)
    frameAt(1001 + ARRIVE_MS)
    expect(part('sheet-core')[0]).toMatchObject({ material: { linewidth: EDGE_LIGHT.coreWidth, opacity: 1 } })
    expect(hex(part('sheet-core')[0])).toBe(own.core)
    const bands = part('sheet-halo')
    expect(bands.map((band) => [band.visible, band.material.linewidth])).toEqual(WIDTHS.map((width) => [true, width]))
    expect(same(hex(bands[bands.length - 1]), mix(GROUND, own.ink, own.glow * CONNECTOR_HALO.strength))).toBe(true)
  })
})
