// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { PICTURE_TILE } from '../../model/pictureFill'
import { PNG } from '../../model/testing/pictures'
import type { ArchDocument, ID, ShapeKind } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { commandHint, commandUnavailable } from '../meta'
import { getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { FILL_WITH_A_PICTURE, NO_PICTURE_HERE, NO_SHAPE_FOR_A_PICTURE, PICTURE_FILL_COMMAND, PICTURE_FILL_HINT } from './pictureFillWords'
import { resetApp, select } from './testkit'

/** The command that fills the selected shapes with a picture: when it can run, what it says where it cannot, and what a press does. */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
// What the page draws of a chosen picture: jsdom draws none.
vi.mock('../images', async (original) => ({
  ...(await original<typeof import('../images')>()),
  encode: () => Promise.resolve({ dataUrl: PNG, natural: { width: 64, height: 64 } }),
}))

beforeAll(() => {
  registerAllCommands()
})

/** A harbour of one layer: a box and a diamond, which draw a picture on their top, a zone, which draws one on its floor, and a cylinder and an icon shape, which draw none. */
function harbour(): ArchDocument {
  const drawing = createDocument('Harbour')
  const layerId = drawing.layers[0].id
  const shape = (id: ID, kind: ShapeKind, at: number) => createNode({ id, layerId, kind, x: at * 220, z: 0, label: id })
  const shapes = [shape('quay', 'box', 0), shape('buoy', 'diamond', 1), shape('tank', 'cylinder', 2), shape('basin', 'zone', 3), createNode({ id: 'crane', layerId, art: 'tiles/planning', x: 880, z: 0, label: 'crane' })]
  return { ...drawing, nodes: Object.fromEntries(shapes.map((one) => [one.id, one])) }
}

/** The choosers that the page opened, in place of the one of the system. */
function opened(): () => HTMLInputElement[] {
  const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
  return () => click.mock.contexts as HTMLInputElement[]
}

const style = (id: ID) => useDoc.getState().doc.nodes[id].style
const steps = () => useDoc.getState().past.length
const command = () => getCommand(PICTURE_FILL_COMMAND)!

beforeEach(() => resetApp(harbour()))
afterEach(() => vi.restoreAllMocks())

describe('the command "Fill with a picture…"', () => {
  it('is one command of the group Style under that title, with no key, and says on its second line what a press does', () => {
    expect(command()).toMatchObject({ title: FILL_WITH_A_PICTURE, group: 'Style' })
    expect(FILL_WITH_A_PICTURE.endsWith('…')).toBe(true)
    expect(command().keys ?? []).toEqual([])
    select(['quay'])
    expect(commandHint(PICTURE_FILL_COMMAND)).toBe(PICTURE_FILL_HINT)
  })

  it.each([
    ['one plain shape', ['quay']],
    ['two plain shapes', ['quay', 'buoy']],
    ['a plain shape among shapes that draw none', ['tank', 'crane', 'buoy']],
    ['a zone alone', ['basin']],
    ['a zone among shapes that draw none', ['tank', 'basin', 'crane']],
  ])('can run with %s selected', (_, selected) => {
    select(selected)
    expect(isEnabled(command())).toBe(true)
    expect(commandUnavailable(PICTURE_FILL_COMMAND)).toBeUndefined()
  })

  it.each([
    ['nothing', [], NO_SHAPE_FOR_A_PICTURE],
    ['an icon shape', ['crane'], NO_PICTURE_HERE],
    ['a cylinder and an icon shape', ['tank', 'crane'], NO_PICTURE_HERE],
  ])('is greyed with %s selected and says why in one sentence', (_, selected, why) => {
    select(selected)
    expect(isEnabled(command())).toBe(false)
    expect(commandUnavailable(PICTURE_FILL_COMMAND)).toBe(why)
  })

  it('says its second line and its reason within the room of their row: each at most 73 letters beside the title of 20', () => {
    // The reckoning of the rows of the list (./rowsAndPlacing.test.ts): 492 px for a title at 6.1 px a letter and a line at 5.05 px a letter.
    const room = Math.floor((492 - FILL_WITH_A_PICTURE.length * 6.1) / 5.05)
    expect([FILL_WITH_A_PICTURE.length, room]).toEqual([20, 73])
    for (const line of [PICTURE_FILL_HINT, NO_PICTURE_HERE]) expect(line.length, line).toBeLessThanOrEqual(room)
    expect(NO_PICTURE_HERE).toMatch(/\bzone\b/)
    expect(PICTURE_FILL_HINT).toMatch(/\bzone\b/)
  })

  it('greyed, a press opens no chooser and writes nothing', () => {
    select(['tank', 'crane'])
    const choosers = opened()
    const before = useDoc.getState().doc
    runCommand(PICTURE_FILL_COMMAND)
    expect(choosers()).toEqual([])
    expect(useDoc.getState().doc).toBe(before)
  })

  it('a press opens the chooser of the system for ONE picture at once, and the chosen file fills the plain shapes of the selection in 1 step: the others gain no word', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('no server')))
    select(['quay', 'crane', 'buoy', 'tank'])
    const choosers = opened()
    runCommand(PICTURE_FILL_COMMAND)
    expect(choosers()).toHaveLength(1)
    expect(choosers()[0]).toMatchObject({ type: 'file', accept: 'image/*', multiple: false })
    Object.defineProperty(choosers()[0], 'files', { value: [new File(['\x89PNG'], 'rope.png', { type: 'image/png' })] })
    choosers()[0].dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(steps()).toBe(1))
    const [id] = Object.keys(useDoc.getState().doc.files ?? {})
    expect(['quay', 'buoy'].map((shape) => [style(shape).picture, style(shape).pictureTile])).toEqual([[id, PICTURE_TILE.usual], [id, PICTURE_TILE.usual]])
    expect(['crane', 'tank'].some((shape) => 'picture' in style(shape) || 'pictureTile' in style(shape))).toBe(false)
    useUI.getState().toasts.forEach((toast) => expect(toast.message).toBe(''))
    useDoc.getState().undo()
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toEqual([])
    expect('picture' in style('quay')).toBe(false)
    vi.unstubAllGlobals()
  })
})
