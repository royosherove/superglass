// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { installHotkeys, shortcutLabel } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { subDiagramsOf } from '../../model/diagrams'
import { homeLoopsOf, putHomeLoop } from '../../model/homeLoop'
import type { ArchDocument, HomeLoop, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { forgetWraps, unwrapSelected, wrapShapes } from './commands'
import { unwrappedToast, wrappedToast } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

/** An orchard: four shapes in a row, a loop from Tree to Press that passes Cart, and a loop from Press to Cellar. */
function orchard(): ArchDocument {
  const made = createDocument('Orchard')
  ;['tree', 'cart', 'press', 'cellar'].forEach((id, at) => {
    made.nodes[id] = createNode({ id, concept: 'step', label: id, layerId: made.groundLayerId, x: at * 300, z: 0, theme: 'classic' })
  })
  const loops: HomeLoop[] = [
    { id: 'pick', home: 'tree', end: 'press', color: '#ff8fb1', out: ['cart'], outLabel: 'apples' },
    { id: 'store', home: 'press', end: 'cellar', color: '#8fb4ff' },
  ]
  for (const loop of loops) putHomeLoop(made, loop)
  return made
}

beforeEach(() => {
  forgetWraps()
  resetApp(orchard())
})

const inside = (shape: ID): HomeLoop[] => homeLoopsOf(subDiagramsOf(doc())[doc().nodes[shape].explodesTo as ID])

describe('a wrap and an Unwrap in the app, and the loops of the shapes', () => {
  it('a wrap takes the loop inside with its shapes, and one Undo puts every loop back as it was', () => {
    const before = homeLoopsOf(doc())
    const id = wrapShapes(['tree', 'cart', 'press'], { concept: 'step', label: 'Harvest' }) as ID
    expect(inside(id)).toEqual([before[0]])
    expect(homeLoopsOf(doc())).toEqual([])
    useDoc.getState().undo()
    expect(homeLoopsOf(doc())).toEqual(before)
    expect(doc().diagrams).toBeUndefined()
  })

  it('an Unwrap brings the loop back out, and one Undo of it puts the loop inside again', () => {
    const before = homeLoopsOf(doc())
    const id = wrapShapes(['tree', 'cart', 'press'], { concept: 'step', label: 'Harvest' }) as ID
    select([id])
    unwrapSelected()
    expect(homeLoopsOf(doc())).toEqual([before[0]])
    useDoc.getState().undo()
    expect(homeLoopsOf(doc())).toEqual([])
    expect(inside(id)).toEqual([before[0]])
  })

  it('a picked loop that went inside is picked no more', () => {
    useUI.setState({ pickedHomeLoopId: 'pick' })
    wrapShapes(['tree', 'cart', 'press'], { concept: 'step', label: 'Harvest' })
    expect(ui().pickedHomeLoopId).toBeNull()
  })
})

describe('the toasts of a wrap and of an Unwrap count the loops that were let go', () => {
  const SPLIT_1 = '1 loop was let go: its two shapes are no longer in one diagram.'
  const SPLIT_3 = '3 loops were let go: their two shapes are no longer in one diagram.'
  const did = { shapes: 2, moved: false, arriving: 0, leaving: 0, entry: '', exit: '' }

  it('the words of the wrap with none, with one and with three', () => {
    expect(wrappedToast(2, 'Harvest', 0, 'Enter', 'Mod+Z')).toBe('Wrapped 2 shapes in “Harvest”. Enter opens it, Mod+Z puts everything back.')
    expect(wrappedToast(2, 'Harvest', 0, 'Enter', 'Mod+Z', '')).toBe(wrappedToast(2, 'Harvest', 0, 'Enter', 'Mod+Z'))
    expect(wrappedToast(2, 'Harvest', 1, 'Enter', 'Mod+Z', SPLIT_1)).toBe(`Wrapped 2 shapes in “Harvest”. 1 connector now ends at it. ${SPLIT_1} Enter opens it, Mod+Z puts everything back.`)
    expect(wrappedToast(2, 'Harvest', 0, undefined, undefined, SPLIT_3)).toBe(`Wrapped 2 shapes in “Harvest”. ${SPLIT_3} Undo puts everything back.`)
  })

  it('the words of the Unwrap with none, with one and with three', () => {
    const plain = 'Unwrapped “Harvest”: 2 shapes are back on this diagram. Mod+Z wraps them again.'
    expect(unwrappedToast('Harvest', did, 'Mod+Z')).toBe(plain)
    expect(unwrappedToast('Harvest', { ...did, homeLoops: '' }, 'Mod+Z')).toBe(plain)
    expect(unwrappedToast('Harvest', { ...did, homeLoops: '1 loop of the unwrapped shape went with it.' }, 'Mod+Z')).toBe('Unwrapped “Harvest”: 2 shapes are back on this diagram. 1 loop of the unwrapped shape went with it. Mod+Z wraps them again.')
    expect(unwrappedToast('Harvest', { ...did, homeLoops: '3 loops of the unwrapped shape went with it.', stories: 1 }, 'Mod+Z')).toBe('Unwrapped “Harvest”: 2 shapes are back on this diagram. 3 loops of the unwrapped shape went with it. 1 story has steps that cannot happen now. Mod+Z wraps them again.')
  })

  it('a wrap that takes one of the two shapes of a loop says that the loop was let go; a wrap that splits none says nothing of loops', () => {
    wrapShapes(['press', 'cellar'], { concept: 'step', label: 'Cider' })
    expect(toasts().at(-1)).toBe(`Wrapped 2 shapes in “Cider”. ${SPLIT_1} ${shortcutLabel('diagram.open')} opens it, ${shortcutLabel('edit.undo')} puts everything back.`)
    expect(homeLoopsOf(doc())).toEqual([])
    resetApp(orchard())
    wrapShapes(['tree', 'cart', 'press', 'cellar'], { concept: 'step', label: 'All' })
    expect(toasts().at(-1)).toBe(`Wrapped 4 shapes in “All”. ${shortcutLabel('diagram.open')} opens it, ${shortcutLabel('edit.undo')} puts everything back.`)
  })

  it('an Unwrap of a shape that a loop ends at says that the loop went with it', () => {
    const id = wrapShapes(['tree', 'cart'], { concept: 'step', label: 'Grove' }) as ID
    useDoc.getState().addHomeLoop({ home: 'cellar', end: id })
    select([id])
    unwrapSelected()
    expect(toasts().at(-1)).toBe(`Unwrapped “Grove”: 2 shapes are back on this diagram. 1 loop of the unwrapped shape went with it. ${shortcutLabel('edit.undo')} wraps them again.`)
    expect(homeLoopsOf(doc()).map((loop) => loop.id)).toEqual(['store'])
  })
})
