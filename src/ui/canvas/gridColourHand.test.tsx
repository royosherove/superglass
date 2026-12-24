// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BACKGROUNDS, PALETTE } from '../../model/defaults'
import { gridColourReads } from '../../model/gridLook'
import { bridge } from '../../scene/bridge'
import { mountFakeStage } from '../../scene/overlay/testing/fakeStage'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { closeCanvasColour, closeColourPanels, closeGridColour, moveGridColour, openCanvasColour, openGridColour, useCanvasColour, useGridColour } from './colourPanel'
import { COLOUR_NOT_DRAWN } from './gridStyleSaid'
import { CanvasColourLayer } from './mount'

/**
 * The panel of the grid's colour ("Grid colour…"): where it opens, what it offers and what it writes, in a DOM
 * without layout. Where it stands in the window and how wide it is are seen in the running app.
 */

let root: Root
let host: HTMLDivElement

const BLUEPRINT = BACKGROUNDS[0].color
/** A colour of the palette that reads on the blueprint canvas, one of it that does not, and a colour of a person's own that does not either. */
const BLUE = PALETTE.find((swatch) => swatch.id === 'blue')!
const INK = PALETTE.find((swatch) => swatch.id === 'ink')!
const NEAR_THE_CANVAS = '#15304f'

const at = () => useGridColour.getState().at
const settings = () => useDoc.getState().doc.settings as unknown as Record<string, unknown>
const steps = () => useDoc.getState().past.length
const written = () => JSON.stringify(useDoc.getState().doc)
/** Lays settings as a step of the store does: no reader of a file stands before it. */
const lay = (patch: Record<string, unknown>) => act(() => useDoc.getState().updateSettings(patch as never))
const panel = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="Grid colour"]')
const canvasPanel = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="Canvas colour"]')
const cells = () => [...panel()!.querySelectorAll<HTMLElement>('[role="radio"]')]
const auto = () => cells()[0]
const swatch = (name: string) => panel()!.querySelector<HTMLElement>(`[role="radio"][aria-label="${name}"]`)!
const ticked = () => cells().filter((cell) => cell.getAttribute('aria-checked') === 'true').map((cell) => cell.getAttribute('aria-label') ?? cell.textContent)
const picker = () => panel()!.querySelector<HTMLInputElement>('input[type="color"]')!
const sentence = () => panel()!.querySelector('[role="status"]')?.textContent ?? null

/** A stage of 800 × 600 whose corner is at (100, 50) of the window. */
const mountStage = () => mountFakeStage({ box: { left: 100, top: 50, width: 800, height: 600 } })

/** The panel on the page: opened, and its own chunk loaded and drawn. */
async function opened(): Promise<void> {
  act(() => openGridColour())
  await act(async () => void (await import('./GridColourPanel')))
}

/** What the system's picker sends while a colour is dragged in it (`input`), and when it is let go (`change`). */
function drag(color: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(picker(), color)
    picker().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const letGo = () => act(() => void picker().dispatchEvent(new Event('change', { bubbles: true })))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('Test')
  closeColourPanels()
  mountStage()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<CanvasColourLayer />))
})

afterEach(() => {
  holdReadOnly(false)
  act(() => root.unmount())
  host.remove()
  bridge.store = null
})

describe('where the panel of the grid’s colour opens', () => {
  it('is the middle of the stage when no click says where', () => {
    openGridColour()
    expect(at()).toEqual({ x: 500, y: 350 })
  })

  it('is where the canvas was right-clicked, once it is open', () => {
    openGridColour()
    moveGridColour({ x: 240, y: 130 })
    expect(at()).toEqual({ x: 240, y: 130 })
  })

  it('stays closed when it is only moved, and while there is no stage', () => {
    moveGridColour({ x: 240, y: 130 })
    expect(at()).toBeNull()
    bridge.store = null
    openGridColour()
    expect(at()).toBeNull()
  })
})

describe('the two colour panels of the canvas', () => {
  it('are never open together: the grid’s closes the canvas’s, and the canvas’s closes the grid’s', async () => {
    act(() => openCanvasColour())
    await opened()
    expect([useCanvasColour.getState().at, canvasPanel()]).toEqual([null, null])
    expect(panel()).not.toBeNull()
    act(() => openCanvasColour())
    await act(async () => void (await import('./CanvasColourPanel')))
    expect([at(), panel()]).toEqual([null, null])
    expect(canvasPanel()).not.toBeNull()
  })

  it('close together for what closes every panel of a colour, and one alone leaves the other as it is', () => {
    openGridColour()
    closeCanvasColour()
    expect(at()).not.toBeNull()
    closeColourPanels()
    expect(at()).toBeNull()
    openCanvasColour()
    closeGridColour()
    expect(useCanvasColour.getState().at).not.toBeNull()
    closeColourPanels()
    expect(useCanvasColour.getState().at).toBeNull()
  })
})

describe('the panel of the grid’s colour', () => {
  it('is not on the page until it is asked for', () => {
    expect(panel()).toBeNull()
  })

  it('offers Auto and the thirteen colours of the palette by name, a field for a colour’s code and the system’s picker, under the name Grid colour', async () => {
    await opened()
    expect(auto().textContent).toBe('AAuto')
    expect(cells().slice(1).map((cell) => cell.getAttribute('aria-label'))).toEqual(PALETTE.map((colour) => colour.name))
    expect(cells()).toHaveLength(14)
    expect(panel()!.querySelector('[role="radiogroup"]')!.getAttribute('aria-label')).toBe('Grid colour')
    expect(panel()!.querySelector('input[aria-label="Hex colour"]')).not.toBeNull()
    expect(picker()).not.toBeNull()
  })

  it('ticks Auto on a drawing that says no colour, and Auto there writes nothing', async () => {
    await opened()
    expect(ticked()).toEqual(['AAuto'])
    const before = [steps(), written()]
    act(() => auto().click())
    expect([steps(), written()]).toEqual(before)
  })

  it('writes a colour of the palette in ONE step, stays open, and one Undo brings the drawing back byte for byte', async () => {
    const before = [steps(), written()]
    await opened()
    act(() => swatch(BLUE.name).click())
    expect([settings().gridColor, steps()]).toEqual([BLUE.color, before[0] as number + 1])
    expect(ticked()).toEqual([BLUE.name])
    expect(panel()).not.toBeNull()
    act(() => useDoc.getState().undo())
    expect([steps(), written()]).toEqual(before)
  })

  it('leaves no key in the drawing for Auto', async () => {
    lay({ gridColor: BLUE.color })
    await opened()
    act(() => auto().click())
    expect('gridColor' in settings()).toBe(false)
    expect(ticked()).toEqual(['AAuto'])
  })

  it('shows a hidden grid in the step that writes its first colour, and one Undo hides it again', async () => {
    lay({ showGrid: false })
    const before = [steps(), written()]
    await opened()
    act(() => swatch(BLUE.name).click())
    expect([settings().showGrid, settings().gridColor, steps()]).toEqual([true, BLUE.color, before[0] as number + 1])
    act(() => useDoc.getState().undo())
    expect([steps(), written()]).toEqual(before)
  })

  it('writes nothing for the colour that is in force, so that colour pressed on a hidden grid leaves it hidden', async () => {
    lay({ gridColor: BLUE.color, showGrid: false })
    const before = [steps(), written()]
    await opened()
    act(() => swatch(BLUE.name).click())
    expect([steps(), written()]).toEqual(before)
  })

  it('makes ONE undo step of everything a drag in the system’s picker changes, with a hidden grid shown by it', async () => {
    lay({ showGrid: false })
    const before = [steps(), written()]
    await opened()
    drag('#2a4d3a')
    drag('#2a5d4a')
    drag('#2a6d5a')
    letGo()
    expect([settings().gridColor, settings().showGrid, steps()]).toEqual(['#2a6d5a', true, before[0] as number + 1])
    act(() => useDoc.getState().undo())
    expect([steps(), written()]).toEqual(before)
  })

  it('shows and writes the grid of the diagram on the stage: inside a shape it is the one grid of the drawing', async () => {
    const shape = useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id, x: 0, z: 0, label: 'Sorter' })
    lay({ gridColor: BLUE.color })
    act(() => void useDoc.getState().createSubDiagram(shape))
    act(() => void useDoc.getState().enterDiagram(shape))
    await opened()
    expect(ticked()).toEqual([BLUE.name])
    act(() => swatch('Teal').click())
    const teal = PALETTE.find((colour) => colour.id === 'teal')!.color
    expect(settings().gridColor).toBe(teal)
    act(() => closeGridColour())
    act(() => void useDoc.getState().exitDiagram())
    expect(settings().gridColor).toBe(teal)
  })

  it('closes on Escape and hands the keyboard back to the page', async () => {
    await opened()
    act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect([at(), panel()]).toEqual([null, null])
    expect(document.activeElement).toBe(document.body)
  })
})

describe('the sentence of a colour that the stage does not draw', () => {
  it('stands under the palette for a colour too close to the canvas colour, in the words of the Design tab, and is gone for one that reads and for Auto', async () => {
    expect([gridColourReads(BLUEPRINT, INK.color), gridColourReads(BLUEPRINT, BLUE.color)]).toEqual([false, true])
    await opened()
    expect(sentence()).toBeNull()
    act(() => swatch(INK.name).click())
    expect(sentence()).toBe(COLOUR_NOT_DRAWN)
    act(() => swatch(BLUE.name).click())
    expect(sentence()).toBeNull()
    act(() => swatch(INK.name).click())
    act(() => auto().click())
    expect(sentence()).toBeNull()
  })

  it('goes when the canvas takes a colour that the colour of the grid reads on', async () => {
    lay({ gridColor: INK.color })
    await opened()
    expect(sentence()).toBe(COLOUR_NOT_DRAWN)
    lay({ background: BACKGROUNDS[1].color })
    expect(sentence()).toBeNull()
  })
})

describe('what a drawing may say of the colour of its grid', () => {
  /** Laid by a step of the store, which passes no reader: none is a hex colour. */
  const NOT_A_COLOUR: ReadonlyArray<[said: string, word: unknown]> = [
    ['a plain word', 'teal-ish'],
    ['the name of a prototype', '__proto__'],
    ['81 letters', 'k'.repeat(81)],
    ['a number', 7],
  ]

  it.each(NOT_A_COLOUR)('shows Auto for %s with no sentence, keeps it while Auto is pressed, and a colour takes its place', async (_said, word) => {
    lay({ gridColor: word })
    const before = [steps(), written()]
    await opened()
    expect([ticked(), sentence()]).toEqual([['AAuto'], null])
    act(() => auto().click())
    expect([steps(), written()]).toEqual(before)
    act(() => swatch(BLUE.name).click())
    expect(settings().gridColor).toBe(BLUE.color)
  })

  it('keeps a colour too close to the canvas byte for byte while the panel opens and closes, and says the sentence', async () => {
    lay({ gridColor: NEAR_THE_CANVAS })
    const before = [steps(), written()]
    await opened()
    expect([sentence(), ticked()]).toEqual([COLOUR_NOT_DRAWN, []])
    act(() => closeGridColour())
    expect(panel()).toBeNull()
    expect([steps(), written()]).toEqual(before)
  })

  it('ticks the colour of the palette that a drawing writes in capitals, and that colour writes nothing', async () => {
    lay({ gridColor: BLUE.color.toUpperCase() })
    const before = [steps(), written()]
    await opened()
    expect(ticked()).toEqual([BLUE.name])
    act(() => swatch(BLUE.name).click())
    expect([steps(), written()]).toEqual(before)
  })

  it('keeps a style word that this copy does not know through every choice of a colour', async () => {
    lay({ gridStyle: 'herringbone' })
    await opened()
    act(() => swatch(BLUE.name).click())
    drag('#2a6d5a')
    letGo()
    act(() => auto().click())
    expect(settings().gridStyle).toBe('herringbone')
  })

  it('writes nothing while the drawing is held read only', async () => {
    await opened()
    holdReadOnly(true)
    const before = [steps(), written()]
    act(() => swatch(BLUE.name).click())
    drag('#2a6d5a')
    letGo()
    expect([steps(), written()]).toEqual(before)
  })
})
