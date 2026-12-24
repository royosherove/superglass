// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { planSend } from '../../commands/layerSend'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { harbourPiers } from '../../model/testing/harbourPiers'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { holdShapes, resetLayerMotion } from '../layerMotion/motion'
import { plateAndInk } from '../stage/sheets/palette'
import { SHEET_DROP } from '../stage/sheets/solid'
import { useLayerCarry } from './carry'
import { CarryPlate } from './CarryPlate'
import { RELEASE_MS } from './feel'
import { TARGET, TO_BE, WIDTH } from './plates'
import { mountOnStage } from './testing'
import type { TestStage } from './testing'

/**
 * The plate and the words of a carry, drawn by the real component on a stage with no graphics card behind it,
 * from the carry's store alone (no gesture is needed to show them). Three layers 240 apart, bottom to top Base
 * (the ground), Mid and Top; `a` on Mid, `t` on Top.
 */

/** The two keys' labels as the registry gives them: both, or none (single keys switched off). */
const keyboard = vi.hoisted(() => ({ labels: true }))
vi.mock('../../commands/registry', async (original) => ({
  ...(await original<typeof import('../../commands/registry')>()),
  shortcutLabel: (id: string) => (keyboard.labels ? { 'layer.sendUp': 'Shift+]', 'layer.sendDown': 'Shift+[' }[id] : undefined),
}))

/** The pull of the moment, as the carry would say it (./carry.ts keeps it in no store): none unless a test sets one. */
const pulled = vi.hoisted(() => ({ now: null as ReturnType<typeof import('./carry').carryPull> }))
vi.mock('./carry', async (original) => ({ ...(await original<typeof import('./carry')>()), carryPull: () => pulled.now }))

let stage: TestStage

const doc = () => useDoc.getState().doc

function load(): void {
  const fresh: ArchDocument = createDocument('Plate')
  fresh.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  fresh.groundLayerId = 'base'
  fresh.nodes.a = createNode({ id: 'a', layerId: 'mid', x: 40, z: 80 })
  fresh.nodes.t = createNode({ id: 't', layerId: 'top', x: 40, z: 80 })
  useDoc.getState().setDocument(fresh)
}

/** Says, as a carry does, what letting go now would do; `carried`: and which shapes the hand holds. */
function carry(ids: ID[], steps: number, lead: ID, carried?: ID[]): void {
  const plan = planSend(doc(), ids, steps, [lead])
  if (!plan) throw new Error('no shape may move')
  act(() => useLayerCarry.setState({ carry: { nodeId: lead, plan, wordsAt: { x: 40, y: 240 + steps * 240, z: 80 }, carried } }))
  stage.frame()
}

const named = (name: string) => stage.named(name)

/** The plates on the stage: where each stands, how strong its wash is, and whether its frame is of dashes. */
function plates(): Array<{ toBe: boolean; y: number; wash: number; frame: number; dashed: boolean }> {
  return named('carry-plate').map((plate) => {
    const fill = plate.children.find((o) => o.name === 'carry-fill') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
    const frame = plate.children.find((o) => o.name === 'carry-frame') as unknown as { material: { linewidth: number; dashed: boolean } }
    return { toBe: plate.userData.toBe === true, y: plate.position.y, wash: fill.material.opacity, frame: frame.material.linewidth, dashed: frame.material.dashed }
  })
}

/** The plates of that name that are drawn: where each stands and how strong its wash is. */
function washed(name: string): Array<{ y: number; wash: number }> {
  return named(name)
    .filter((plate) => plate.visible)
    .map((plate) => ({ y: plate.position.y, wash: (plate.children.find((o) => o.name === 'carry-fill') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity }))
}
/** The plates that have let go and are still drawn, and the plates of the layer the pull is toward. */
const leaving = () => washed('carry-leaving')
const ahead = () => washed('carry-ahead')

/** The height each carried shape's outline lies at. */
function outlineHeights(): number[] {
  return (named('carry-outline') as unknown as Array<{ geometry: { attributes: { instanceStart: { data: { array: ArrayLike<number> } } } } }>).map((line) => line.geometry.attributes.instanceStart.data.array[1])
}

const words = () => stage.box.querySelector<HTMLElement>('[data-testid="layer-carry-says"]')
const keysLine = () => stage.box.querySelector<HTMLElement>('[data-testid="layer-carry-keys"]')

beforeEach(() => {
  keyboard.labels = true
  pulled.now = null
  load()
  useLayerCarry.setState({ carry: null, toldFromAbove: false })
  stage = mountOnStage(<CarryPlate />)
})

afterEach(() => {
  stage.unmount()
  resetLayerMotion()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The line from the outline of the shape in hand to its foot: whether it is drawn, where it stands and how tall it is. */
function holdingLine(): { drawn: boolean; from: number; tall: number; width: number } | undefined {
  const [line] = named('carry-upright') as unknown as Array<THREE.Object3D & { material: { linewidth: number } }>
  return line && { drawn: line.visible, from: line.position.y, tall: line.scale.y, width: line.material.linewidth }
}

describe('what a carry shows on the stage', () => {
  it('shows nothing at rest', () => {
    expect(named('layer-carry')).toEqual([])
    expect(words()).toBeNull()
  })

  it('lights the layer the shape would land on: a plate at its height, washed twice as strongly as the layer in hand, in a solid frame', () => {
    carry(['a'], 1, 'a')
    expect(plates()).toEqual([{ toBe: false, y: 480 - SHEET_DROP, wash: TARGET.fill.dark, frame: TARGET.frame, dashed: false }])
  })

  it('stands a fainter plate in a frame of dashes where a layer would be made', () => {
    carry(['t'], 1, 't')
    expect(plates()).toEqual([{ toBe: true, y: 720 - SHEET_DROP, wash: TO_BE.fill.dark, frame: TO_BE.frame, dashed: true }])
  })

  it('stands the plate of dashes of an island at the height of its floor, on the box that the island will keep, and lights no layer', () => {
    useDoc.getState().setDocument(harbourPiers())
    carry(['buoy'], 1, 'buoy')
    expect(plates()).toEqual([{ toBe: true, y: 240 - SHEET_DROP, wash: TO_BE.fill.dark, frame: TO_BE.frame, dashed: true }])
    const fill = named('carry-plate')[0].getObjectByName('carry-fill')!
    expect([fill.position.x, fill.position.z, fill.scale.x, fill.scale.y]).toEqual([0, 0, 400, 320])
    expect(named('carry-outline')).toHaveLength(1)
  })

  it('stands the plate of dashes also where it is another carried shape that would land on the new layer', () => {
    carry(['a', 't'], 1, 'a')
    expect(plates().map((p) => [p.toBe, p.y, p.dashed])).toEqual([
      [false, 480 - SHEET_DROP, false],
      [true, 720 - SHEET_DROP, true],
    ])
  })

  // Before, no plate showed where the shape stays: the hint came on only when the first layer let go.
  // The layer that holds the shape is lit in every frame of a carry now, the shape's own too.
  it('lights the shape own layer where the shape stays, with its outline, and no line while the shape stands on its sheet', () => {
    carry(['a'], 0, 'a')
    expect(plates()).toEqual([{ toBe: false, y: 240 - SHEET_DROP, wash: TARGET.fill.dark, frame: TARGET.frame, dashed: false }])
    expect(named('carry-outline')).toHaveLength(1)
    expect(holdingLine()?.drawn).toBe(false)
  })

  // Before, the line ran from the shape's own sheet to the height it would land on, and the shape stood
  // still. The shape comes with the hand now, so the line runs from its outline on the layer that holds it to
  // its foot where the frame draws it: the layer's hold on the shape.
  it('draws the outline of every carried shape, and for the one in hand the line from its outline to its foot as it is drawn', () => {
    carry(['a', 't'], 1, 'a')
    expect(named('carry-outline')).toHaveLength(2)
    expect(named('carry-upright')).toHaveLength(1)
    // No hand holds the shape here: it is drawn on its own sheet, a layer under its outline.
    expect(holdingLine()).toEqual({ drawn: true, from: 240, tall: 240, width: WIDTH.holding })
  })

  // A plan lists only the shapes that go: while their own layers hold them the carry says which shapes are in hand.
  it('draws the outline of every carried shape on its own sheet while none of them goes', () => {
    carry(['a', 't'], 0, 'a', ['a', 't'])
    expect(outlineHeights()).toEqual([240, 480])
    expect(named('carry-upright')).toHaveLength(1)
  })

  it('follows the shape at every frame: shorter as the shape nears the layer that holds it, and gone when it stands on it', () => {
    carry(['a'], 1, 'a')
    holdShapes(new Map([['a', { units: 226, layers: 226 / 240 }]]), 'at once')
    stage.frame()
    expect(holdingLine()).toMatchObject({ drawn: true, from: 466, tall: 14 })
    holdShapes(new Map([['a', { units: 240, layers: 1 }]]), null)
    stage.frame()
    expect(holdingLine()?.drawn).toBe(false)
    // In the jelly of its own layer it runs up from the sheet to the foot.
    carry(['a'], 0, 'a')
    holdShapes(new Map([['a', { units: 70, layers: 70 / 240 }]]), null)
    stage.frame()
    expect(holdingLine()).toMatchObject({ drawn: true, from: 240, tall: 70 })
  })

  it('counts a lifted shape from its foot: the line runs from the sheet to the foot over it', () => {
    act(() => useDoc.getState().updateNode('a', { lift: 60 }))
    carry(['a'], 0, 'a')
    expect(holdingLine()).toMatchObject({ drawn: true, from: 240, tall: 60 })
  })

  // Once the plate changed sheet whole in one frame, the largest jump of the carry.
  it('fades the plate of the layer that lets go as the plate of the layer that takes the shape comes, in the time of the flight', () => {
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const whole = TARGET.fill.dark
    carry(['a'], 0, 'a')
    carry(['a'], 1, 'a')
    // The frame of the change: ONE `carry-plate`, the new layer's, at nothing yet; the layer before still whole.
    expect(plates().map((p) => [p.y, p.wash])).toEqual([[480 - SHEET_DROP, 0]])
    expect(leaving()).toEqual([{ y: 240 - SHEET_DROP, wash: whole }])
    const asked = stage.framesAsked()
    now += RELEASE_MS / 2
    stage.frame()
    expect(plates().map((p) => p.wash)).toEqual([whole / 2])
    expect(leaving()).toEqual([{ y: 240 - SHEET_DROP, wash: whole / 2 }])
    // A plate on its way keeps the frames coming.
    expect(stage.framesAsked()).toBeGreaterThan(asked)
    now += RELEASE_MS / 2
    stage.frame()
    expect(plates().map((p) => [p.y, p.wash])).toEqual([[480 - SHEET_DROP, whole]])
    expect(leaving()).toEqual([])
    // And then the stage rests.
    const atRest = stage.framesAsked()
    stage.frame()
    expect(stage.framesAsked()).toBe(atRest)
  })

  it('warms the layer the pull is toward by the share of the pull, before the layer in hand lets go, and none where nothing is ahead', () => {
    const up = { toward: 1 as const, share: 0.25, pastEnd: false, rung: 2, ahead: planSend(doc(), ['a'], 1, ['a']) }
    pulled.now = up
    carry(['a'], 0, 'a')
    expect(plates().map((p) => [p.y, p.wash])).toEqual([[240 - SHEET_DROP, TARGET.fill.dark]])
    expect(ahead()).toEqual([{ y: 480 - SHEET_DROP, wash: TARGET.fill.dark * 0.25 }])
    pulled.now = { ...up, share: 0.75 }
    stage.frame()
    expect(ahead()).toEqual([{ y: 480 - SHEET_DROP, wash: TARGET.fill.dark * 0.75 }])
    // The hand crosses to the other side of the layer: the layer below warms, the one above no longer.
    pulled.now = { ...up, toward: -1, share: 0.5, ahead: planSend(doc(), ['a'], -1, ['a']) }
    stage.frame()
    stage.frame()
    expect(ahead()).toEqual([{ y: -SHEET_DROP, wash: TARGET.fill.dark * 0.5 }])
    // Past an end of the stack nothing is ahead.
    pulled.now = { ...up, pastEnd: true, ahead: null }
    stage.frame()
    stage.frame()
    expect(ahead()).toEqual([])
    expect(plates()).toHaveLength(1)
  })

  it('at Spread 0, where every sheet stands at one height, the held layer and the layer ahead are still two plates', () => {
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    act(() => useDoc.getState().updateSettings({ layerSpacing: 0 }))
    pulled.now = { toward: 1, share: 0.5, pastEnd: false, rung: 2, ahead: planSend(doc(), ['a'], 1, ['a']) }
    carry(['a'], 0, 'a')
    expect([plates().length, ahead().length]).toEqual([1, 1])
    // React says so where two of its children have one key.
    expect(complaints).not.toHaveBeenCalled()
  })

  it('brings the plate of the layer that takes the shape on from the strength it was warmed to, and keeps the layer left as warm as the pull back to it', () => {
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const whole = TARGET.fill.dark
    pulled.now = { toward: 1, share: 0.9, pastEnd: false, rung: 2, ahead: planSend(doc(), ['a'], 1, ['a']) }
    carry(['a'], 0, 'a')
    // Top takes the shape: the pull is back toward Mid now.
    pulled.now = { toward: -1, share: 0.6, pastEnd: false, rung: 3, ahead: planSend(doc(), ['a'], 0, ['a']) }
    carry(['a'], 1, 'a')
    expect(plates().map((p) => [p.y, p.wash])).toEqual([[480 - SHEET_DROP, whole * 0.9]])
    expect(leaving()).toEqual([{ y: 240 - SHEET_DROP, wash: whole }])
    now += RELEASE_MS
    stage.frame()
    expect(plates().map((p) => [p.y, p.wash])).toEqual([[480 - SHEET_DROP, whole]])
    expect(leaving()).toEqual([])
    expect(ahead()).toEqual([{ y: 240 - SHEET_DROP, wash: whole * 0.6 }])
    // A warmed plate follows the hand's frames: it asks for none of its own.
    const atRest = stage.framesAsked()
    stage.frame()
    expect(stage.framesAsked()).toBe(atRest)
  })

  it('changes the plate at once for whoever asked for less motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    carry(['a'], 0, 'a')
    carry(['a'], 1, 'a')
    expect(plates().map((p) => [p.y, p.wash])).toEqual([[480 - SHEET_DROP, TARGET.fill.dark]])
    expect(named('carry-leaving')).toEqual([])
  })

  it('is no sheet of the stack, and shows with "Show sheets" off', () => {
    act(() => useDoc.getState().updateSettings({ showLayerPlanes: false }))
    carry(['a'], 1, 'a')
    expect(named('layer-sheet')).toEqual([])
    expect(plates()).toHaveLength(1)
  })

  it('lets a ray through: what is behind it takes the pointer', () => {
    carry(['a', 't'], 1, 'a')
    const scene = stage.scene()
    scene.updateMatrixWorld(true)
    const down = new THREE.Raycaster(new THREE.Vector3(40, 5000, 80), new THREE.Vector3(0, -1, 0))
    expect(down.intersectObjects(scene.children, true)).toEqual([])
  })

  it('goes when the carry ends', () => {
    carry(['a'], 1, 'a')
    act(() => useLayerCarry.setState({ carry: null }))
    expect(named('layer-carry')).toEqual([])
    expect(words()).toBeNull()
  })
})

describe('the words beside the carried shape', () => {
  it('say what letting go would do, and under it the keys of the same move', () => {
    carry(['a'], 1, 'a')
    expect(words()?.textContent).toBe('Moves to Top')
    expect(keysLine()?.textContent).toBe('From the keyboard: Shift+] and Shift+[')
  })

  it('write the layer on a plate of its colour, in the ink that reads on it, as the layer sign does', () => {
    carry(['a'], 1, 'a')
    const plate = words()?.querySelector<HTMLElement>('.layer-sign__name')
    const look = plateAndInk(doc().layers[2].color)
    expect(plate?.textContent).toBe('Top')
    expect(plate?.style.getPropertyValue('--layer-sign-plate')).toBe(look.plate)
    expect(plate?.style.getPropertyValue('--layer-sign-ink')).toBe(look.ink)
  })

  it('say that a layer will be created, with no plate of a name', () => {
    carry(['t'], 1, 't')
    expect(words()?.textContent).toBe('A new layer will be created here')
    expect(words()?.querySelector('.layer-sign__name')).toBeNull()
  })

  it('write each sentence on a line of its own, so that two sentences stay narrow enough to stand beside the shape', () => {
    carry(['a', 't'], 1, 'a')
    expect(words()?.textContent).toBe('Moves 2 shapes one layer up. A new layer will be created for 1 of them.')
    expect([...(words()?.children ?? [])].map((line) => line.textContent)).toEqual(['Moves 2 shapes one layer up.', 'A new layer will be created for 1 of them.'])
  })

  it('stand in sizes that grow with the interface: tokens, the first line the larger', () => {
    carry(['a'], 1, 'a')
    expect(words()?.style.fontSize).toBe('var(--text-xl)')
    expect(keysLine()?.style.fontSize).toBe('var(--text-md)')
  })

  it('leave the keys out where a key has no label', () => {
    keyboard.labels = false
    carry(['a'], 1, 'a')
    expect(words()?.textContent).toBe('Moves to Top')
    expect(keysLine()).toBeNull()
  })

  it('ask the stage for a frame when their box has another size: they are written after the frame that places them', () => {
    const resized: Array<() => void> = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(onResize: () => void) {
          resized.push(onResize)
        }
        observe(): void {}
        disconnect(): void {}
      },
    )
    carry(['a'], 1, 'a')
    expect(resized).toHaveLength(1)
    const asked = stage.framesAsked()
    resized[0]()
    expect(stage.framesAsked()).toBe(asked + 1)
  })

  it('are not on the stage before their box has a size', () => {
    carry(['a'], 1, 'a')
    // No layout here: the box has no size, in any frame.
    expect(words()?.parentElement?.parentElement?.style.transform).toContain('-10000px')
  })

  it('name another layer as soon as the carry says so, with no frame between: they read the carry themselves', () => {
    carry(['a'], 1, 'a')
    const plan = planSend(doc(), ['t'], 1, ['t'])
    act(() => useLayerCarry.setState({ carry: plan && { nodeId: 't', plan, wordsAt: { x: 40, y: 480, z: 80 } } }))
    expect(words()?.textContent).toBe('A new layer will be created here')
  })

  it('take no pointer', () => {
    carry(['a'], 1, 'a')
    expect(words()?.parentElement?.style.pointerEvents).toBe('none')
  })
})
