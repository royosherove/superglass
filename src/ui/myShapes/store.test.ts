// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { customCommands } from '../../commands/defs/custom'
import { useDoc } from '../../store/docStore'
import { blocked } from '../../store/doorTestkit'
import { useUI } from '../../store/uiStore'
import type { OwnShape } from './bodies'
import { modelsHere } from '../../scene/nodes/stageModels'
import { modelOf } from './bodies'
import { KEPT_LIMITS, writeKept } from './kept'
import { BRACKET, BRACKET_FORM, bracketHere, canvasThatDraws, SMALL_PNG } from './keptModelTestkit'
import { placeOwnShape } from './place'
import { keepShape, removeKept, useKept } from './store'

/* The browser's side of "Kept" of My shapes (store.ts): what it says where the list cannot be written. */

const said = vi.hoisted(() => ({ toast: vi.fn() }))
vi.mock('../../commands/context', async (original) => ({ ...(await original<typeof import('../../commands/context')>()), toast: said.toast }))

const NO_ROOM = 'This browser has no room left to keep my shapes: they are kept until this page is closed.'

/** Writes the list anew: taking a shape out does, whether or not the list held it. */
const writeTheList = (): void => void removeKept({ name: 'A shape of mine' } as OwnShape)

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  said.toast.mockClear()
})

describe('my shapes, where the browser cannot write the list', () => {
  it('says that there is no room where a write is refused', () => {
    const full = (): never => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    }
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: full, removeItem: () => undefined })
    writeTheList()
    expect(said.toast.mock.calls).toEqual([[NO_ROOM, 'error']])
  })

  it('says nothing where the browser keeps nothing for the page', () => {
    blocked('localStorage')
    writeTheList()
    expect(said.toast).not.toHaveBeenCalled()
  })
})

describe('the commands of my shapes, with one 3D model selected', () => {
  const command = (id: string) => customCommands().find((one) => one.id === id)!

  it('Keep in my shapes is not greyed and keeps the model; Take out of my shapes takes it out again', () => {
    useKept.setState({ kept: [] })
    useDoc.getState().newDocument('Shop')
    useUI.setState({ activeLayerId: useDoc.getState().doc.layers[0].id, tool: 'select', placing: null })
    expect(placeOwnShape(BRACKET)).not.toBeNull()
    expect([command('insert.keepShape').enabled?.(), command('insert.unkeepShape').enabled?.()]).toEqual([true, false])
    void command('insert.keepShape').run()
    expect(useKept.getState().kept.map(({ name, body, size, fill }) => ({ name, body, size, fill }))).toEqual([BRACKET])
    expect([command('insert.keepShape').enabled?.(), command('insert.unkeepShape').enabled?.()]).toEqual([false, true])
    void command('insert.unkeepShape').run()
    expect(useKept.getState().kept).toEqual([])
  })
})

describe('a 3D model that the stage has a picture of, kept', () => {
  const picture = { width: 1, height: 1, rgba: new Uint8ClampedArray([255, 255, 255, 255]), seen: 'front' } as const
  const keptCards = () => useKept.getState().kept.map((one) => modelOf(one.body))

  it('is kept with the small picture of its front on its card', () => {
    useKept.setState({ kept: [] })
    canvasThatDraws()
    vi.spyOn(modelsHere, 'by').mockReturnValue(bracketHere(picture))
    expect(keepShape(BRACKET).tone).toBe('success')
    expect(keptCards()).toEqual([{ ...BRACKET_FORM, preview: SMALL_PNG }])
  })

  it('is kept without the picture where the list has room for the model and none for its picture too', () => {
    useKept.setState({ kept: [] })
    canvasThatDraws()
    vi.spyOn(modelsHere, 'by').mockReturnValue(bracketHere(picture))
    const inside = (letters: number) => ({ ...BRACKET, body: { file: { ...BRACKET_FORM, data: `data:application/octet-stream;base64,${'A'.repeat(letters)}` } } })
    // As long as the list may be with an id of 40 letters: an id is shorter by fewer letters than the picture adds.
    const room = KEPT_LIMITS.characters - writeKept([{ ...inside(0), id: 'k'.repeat(40) }]).length
    expect(keepShape(inside(room)).tone).toBe('success')
    expect(keptCards().map((card) => card?.preview)).toEqual([undefined])
  })
})
