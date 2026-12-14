// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, node, press, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { commandMeta } from '../../commands/meta'
import { getCommand, installHotkeys, isEnabled, runCommand, shortcutLabel } from '../../commands/registry'
import { cancelActiveGesture } from '../../scene/interaction'
import { useDoc } from '../../store/docStore'
import { recentConcepts } from '../rail/recent'
import { forgetWraps, lastWrapKind, wrapShapes } from './commands'
import { headSentence, layersSentence, lockedRefusal, noMatch, wrappedToast } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
  open = shortcutLabel('diagram.open')
  undo = shortcutLabel('edit.undo')
})

afterAll(() => uninstall())

beforeEach(() => {
  vi.mocked(cancelActiveGesture).mockReset().mockReturnValue(false)
  forgetWraps()
  resetApp()
})

const enabled = () => isEnabled(getCommand('diagram.wrap')!)
/** The chords as the registry prints them here, read once the commands are registered. */
let open: string | undefined
let undo: string | undefined

describe('the command "Wrap the selection in a new shape"', () => {
  it('is in View with no key, a hint, and words the owner would look for', () => {
    expect(open).toBeTruthy()
    expect(undo).toBeTruthy()
    const command = getCommand('diagram.wrap')!
    expect(command).toMatchObject({ title: 'Wrap the selection in a new shape', group: 'View' })
    expect(command.keys).toBeUndefined()
    expect(commandMeta('diagram.wrap')?.hint).toBe('It becomes the diagram inside one new shape')
    for (const word of ['nest', 'explode', 'exploding', 'inside', 'internal', 'sub-diagram', 'box']) expect(command.keywords).toContain(word)
    // Grouping is a command of its own (src/ui/groups): the word finds that one.
    expect(command.keywords).not.toContain('group')
  })

  it('is available with two shapes or more selected, and says why when it is not', () => {
    expect(enabled()).toBe(false)
    expect(commandMeta('diagram.wrap')?.unavailable).toBe('Select two shapes or more first')
    select(['a'])
    expect(enabled()).toBe(false)
    // Selected connectors do not count.
    select(['a'], ['ab', 'bc'])
    expect(enabled()).toBe(false)
    select(['a', 'b'])
    expect(enabled()).toBe(true)
    select(['a', 'm'], ['ab'])
    expect(enabled()).toBe(true)
  })

  it('opens the dialog, and nothing with one shape selected', () => {
    select(['a'])
    runCommand('diagram.wrap')
    expect(ui().dialog).toBeNull()
    select(['a', 'b'])
    runCommand('diagram.wrap')
    expect(ui().dialog).toBe('wrap')
    expect(toasts()).toEqual([])
  })

  it('opens no dialog over a locked shape or a locked layer, and says what to unlock', () => {
    useDoc.getState().updateNode('b', { locked: true })
    select(['a', 'b', 'c'])
    runCommand('diagram.wrap')
    expect(ui().dialog).toBeNull()
    expect(toasts()).toEqual(['Route is locked: unlock it to wrap it.'])

    useDoc.getState().updateNode('c', { locked: true })
    runCommand('diagram.wrap')
    expect(ui().dialog).toBeNull()
    expect(toasts()[1]).toBe('2 of these shapes are locked: unlock them to wrap them.')

    resetApp()
    useDoc.getState().updateLayer('mid', { locked: true })
    // The store's pruning lets go of what is on a layer that was just locked: select it again, as a click does.
    select(['a', 'm'])
    runCommand('diagram.wrap')
    expect(ui().dialog).toBeNull()
    expect(toasts()).toEqual(['Mid is locked: unlock it to wrap what is on it.'])
    expect(lockedRefusal(doc(), ['a', 'b'])).toBeNull()
  })
})

describe('wrapping, and what it leaves of the editor', () => {
  it('selects the new shape alone on its layer, does not open it, and says what was done', () => {
    select(['a', 'b'], ['ab'])
    const before = useDoc.getState().past.length
    const id = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
    expect(useDoc.getState().past.length).toBe(before + 1)
    expect(node(id)).toMatchObject({ label: 'Checks', concept: 'step', layerId: 'base' })
    expect(ui().selection).toEqual({ nodeIds: [id], edgeIds: [] })
    expect(ui().activeLayerId).toBe('base')
    expect(doc().openDiagramId ?? null).toBeNull()
    // One connector crossed (Route to Store); the one between the two went inside.
    expect(toasts()).toEqual([`Wrapped 2 shapes in “Checks”. 1 connector now ends at it. ${open} opens it, ${undo} puts everything back.`])
    expect(lastWrapKind()).toEqual({ concept: 'step' })
    expect(recentConcepts()[0]).toBe('step')
  })

  it('says the toast in its three forms', () => {
    const none = wrapShapes(['a', 'b', 'c'], { kind: 'roundedBox', label: 'All three' }) as string
    expect(toasts()[0]).toBe(`Wrapped 3 shapes in “All three”. ${open} opens it, ${undo} puts everything back.`)
    expect(lastWrapKind()).toEqual({ kind: 'roundedBox' })
    expect(node(none).concept).toBeUndefined()
    resetApp()
    wrapShapes(['a', 'c'], { concept: 'ci-pipeline', label: 'CI pipeline' })
    expect(toasts()[0]).toBe(`Wrapped 2 shapes in “CI pipeline”. 2 connectors now end at it. ${open} opens it, ${undo} puts everything back.`)
    expect(wrappedToast(5, 'CI pipeline', 3, 'Ctrl+Enter', 'Ctrl+Z')).toBe('Wrapped 5 shapes in “CI pipeline”. 3 connectors now end at it. Ctrl+Enter opens it, Ctrl+Z puts everything back.')
    expect(wrappedToast(2, 'Step', 1, 'Ctrl+Enter', 'Ctrl+Z')).toBe('Wrapped 2 shapes in “Step”. 1 connector now ends at it. Ctrl+Enter opens it, Ctrl+Z puts everything back.')
    expect(wrappedToast(2, 'Step', 0, 'Ctrl+Enter', 'Ctrl+Z')).toBe('Wrapped 2 shapes in “Step”. Ctrl+Enter opens it, Ctrl+Z puts everything back.')
  })

  it('answers null, says nothing and moves nothing when the store refuses', () => {
    select(['a'])
    expect(wrapShapes(['a'], { concept: 'step', label: 'Step' })).toBeNull()
    expect(wrapShapes(['a', 'm'], { concept: 'step', label: 'Step', layerId: 'top' })).toBeNull()
    expect(toasts()).toEqual([])
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('stands on the layer asked for when the shapes stand on two, and makes it the active one', () => {
    select(['a', 'm'])
    const id = wrapShapes(['a', 'm'], { concept: 'step', label: 'Both', layerId: 'mid' }) as string
    expect(node(id).layerId).toBe('mid')
    expect(ui().activeLayerId).toBe('mid')
    expect(doc().diagrams?.[node(id).explodesTo as string].layers.map((layer) => layer.name)).toEqual(['Base', 'Mid'])
  })

  it('has the selection follow Mod+Z and Shift+Mod+Z: the wrapped shapes again, then the new shape', () => {
    select(['a', 'b'])
    const before = doc()
    const id = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
    const after = doc()
    press('Mod+Z')
    expect(doc()).toEqual(before)
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: [] })
    press('Shift+Mod+Z')
    expect(doc()).toEqual(after)
    expect(ui().selection).toEqual({ nodeIds: [id], edgeIds: [] })
    press('Mod+Z')
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    // Deleting the new shape is no undo of the wrap: nothing is selected for it.
    press('Shift+Mod+Z')
    useDoc.getState().removeItems([id], [])
    expect(ui().selection.nodeIds).toEqual([])
  })

  it('has the selection follow Mod+Z pressed inside the new diagram, as the toast invites: the stage is back above, the wrapped shapes selected', () => {
    select(['a', 'b'])
    const before = doc()
    const id = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
    const inside = node(id).explodesTo
    // Mod+Enter opens the new diagram: nothing of it is selected there.
    expect(useDoc.getState().enterDiagram(id)).toBe(true)
    select([])
    expect(Object.keys(doc().nodes).sort()).toEqual(['a', 'b'])
    press('Mod+Z')
    expect(doc()).toEqual(before)
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: [] })
    // Shift+Mod+Z puts the stage where it was when Mod+Z was pressed, inside the new diagram: the new shape is
    // not there to be selected. Mod+Z once more, and the wrapped shapes are the selection again.
    press('Shift+Mod+Z')
    expect(doc().openDiagramId).toBe(inside)
    expect(ui().selection.nodeIds).not.toContain(id)
    press('Mod+Z')
    expect(doc()).toEqual(before)
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: [] })
  })

  it('has the selection follow Shift+Mod+Z pressed in another diagram: the wrap is back where it was made, the new shape selected', () => {
    const other = wrapShapes(['c', 'm'], { concept: 'step', label: 'Others' }) as string
    select(['a', 'b'])
    const id = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
    press('Mod+Z')
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    // Another shape's diagram is opened (no step of the history), and the wrap is done again from there.
    expect(useDoc.getState().enterDiagram(other)).toBe(true)
    select([])
    press('Shift+Mod+Z')
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(ui().selection).toEqual({ nodeIds: [id], edgeIds: [] })
  })

  it('moves no selection when a diagram is only opened or closed, or when the new shape is deleted and that is undone', () => {
    select(['a', 'b'])
    const id = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
    useDoc.getState().enterDiagram(id)
    select(['a'])
    useDoc.getState().exitDiagram()
    // The store's own pruning empties it (the shape is not in this diagram); the wrap selects nothing for it.
    expect(ui().selection.nodeIds).toEqual([])
    useDoc.getState().removeItems([id], [])
    press('Mod+Z')
    expect(ui().selection.nodeIds).toEqual([])
  })
})

describe('the sentences', () => {
  it('names three shapes and counts the rest, the connectors between them and those that will end at the new shape', () => {
    expect(headSentence(['Lint', 'Unit tests', 'Integration tests', 'Build', 'Deploy'], 4, 3)).toBe(
      'Lint, Unit tests, Integration tests and 2 more become the diagram inside it, with the 4 connectors between them. 3 connectors to other shapes will end at it, and each still leads to the shape it led to.',
    )
    expect(headSentence(['Lint', 'Build'], 0, 0)).toBe('Lint and Build become the diagram inside it.')
    expect(headSentence(['Lint', 'Build', 'Deploy'], 1, 1)).toBe('Lint, Build and Deploy become the diagram inside it, with the connector between them. 1 connector to another shape will end at it, and still leads to the shape it led to.')
    // The reference's three: all ten connectors stay, the two to the cloud computers among them (none becomes one).
    expect(headSentence(['Lead agent', 'Task board', 'Swarm'], 2, 10)).toBe(
      'Lead agent, Task board and Swarm become the diagram inside it, with the 2 connectors between them. 10 connectors to other shapes will end at it, and each still leads to the shape it led to.',
    )
    expect(layersSentence(5, 2)).toBe('All 5 shapes go inside it. Inside they stand on 2 layers of its own, named as these.')
    expect(noMatch(' ci checks ')).toBe('No shape is called “ci checks”.')
  })
})
