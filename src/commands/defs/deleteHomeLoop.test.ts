// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { loopDeletedSays } from '../../factory/words/deleted'
import { homeLoopsOf } from '../../model/homeLoop'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome } from '../../ui/chrome/leanStands'
import { deleteLayerByKey, layerTheKeyTakes, letLayerGo, takeLayerInHand } from '../../ui/layers/keyTakes'
import { FROM_EVERY_PHASE } from '../../ui/phases/words'
import { getCommand, installHotkeys, runCommand, shortcutLabel } from '../registry'
import { registerAllCommands } from './index'
import { doc, press, resetApp, select, toasts, ui } from './testkit'

/** Delete, Backspace and Escape while a loop is picked (./edit.ts, ./tools.ts): the key is the loop's and no other thing's. */

let uninstall = (): void => {}
beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

const loops = () => homeLoopsOf(doc()).map((loop) => loop.id)
const shapes = () => Object.keys(doc().nodes)
const steps = () => useDoc.getState().past.length
const picked = () => ui().pickedHomeLoopId
const undoKey = () => shortcutLabel('edit.undo')

/** The testing drawing with a loop from its first shape to its second, picked. */
function withPickedLoop(): string {
  const id = useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })!
  ui().pickHomeLoop(id)
  return id
}

describe('a picked loop and the keys', () => {
  beforeEach(() => {
    resetApp()
  })

  it('in the 3D view Delete removes the picked loop in one step of Undo and keeps both its shapes', () => {
    ui().setViewMode('3d')
    const id = withPickedLoop()
    const before = { shapes: shapes(), steps: steps() }
    expect(picked()).toBe(id)
    runCommand('edit.delete')
    expect(loops()).toEqual([])
    expect(shapes()).toEqual(before.shapes)
    expect(steps()).toBe(before.steps + 1)
    useDoc.getState().undo()
    expect(loops()).toEqual([id])
    expect(steps()).toBe(before.steps)
  })

  it('Delete removes the picked loop and keeps both shapes; one Undo brings it back, not picked', () => {
    for (const key of ['Backspace', 'Delete']) {
      resetApp()
      const id = withPickedLoop()
      const before = { shapes: shapes(), steps: steps() }
      expect(getCommand('edit.delete')?.enabled?.()).toBe(true)
      press(key)
      expect(loops()).toEqual([])
      expect(shapes()).toEqual(before.shapes)
      expect(steps()).toBe(before.steps + 1)
      expect(picked()).toBeNull()
      // The classic interface says nothing of it.
      expect(toasts()).toEqual([])
      useDoc.getState().undo()
      expect(loops()).toEqual([id])
      expect(picked()).toBeNull()
      // With nothing picked and nothing selected the key has nothing to remove.
      expect(getCommand('edit.delete')?.enabled?.()).toBe(false)
    }
  })

  it('Escape lets a picked loop go and nothing else', () => {
    const id = withPickedLoop()
    const before = steps()
    press('Escape')
    expect(picked()).toBeNull()
    expect(loops()).toEqual([id])
    expect(steps()).toBe(before)
    expect(ui().tool).toBe('select')
  })

  it('with a loop picked, Delete in the list of layers removes the loop and leaves the layer', () => {
    const layers = doc().layers.map((layer) => layer.id)
    takeLayerInHand(layers[0])
    try {
      expect(layerTheKeyTakes()).toBe(layers[0])
      withPickedLoop()
      // The key is the loop's while one is picked, from the stage and from the list.
      expect(layerTheKeyTakes()).toBeNull()
      deleteLayerByKey(layers[0])
      expect(loops()).toEqual([])
      expect(doc().layers.map((layer) => layer.id)).toEqual(layers)
      withPickedLoop()
      press('Backspace')
      expect(loops()).toEqual([])
      expect(doc().layers.map((layer) => layer.id)).toEqual(layers)
    } finally {
      letLayerGo()
    }
  })

  it('a selection made after the pick is what Delete removes: the loop stays', () => {
    const id = withPickedLoop()
    select(['c'])
    press('Delete')
    expect(loops()).toEqual([id])
    expect(shapes()).not.toContain('c')
  })
})

describe('what Delete says of a picked loop', () => {
  afterEach(() => {
    useUI.getState().showPhase(null)
    startShell(null)
    asWhereNoFolderCame()
  })

  it('Delete says from every phase while a later phase is in hand', () => {
    resetApp(phasesFixture())
    useUI.setState({ factoryView: 'phases' })
    useUI.getState().showPhase(FIXTURE_PHASES.scale)
    const [home, end] = shapes()
    ui().pickHomeLoop(useDoc.getState().addHomeLoop({ home, end })!)
    runCommand('edit.delete')
    expect(loops()).toEqual([])
    expect(toasts()).toEqual([`Deleted the loop from every phase. ${undoKey()} brings it back.`])
    expect(toasts()).toEqual([loopDeletedSays(undoKey(), FROM_EVERY_PHASE)])
  })

  it('in the simple interface, where its line speaks, Delete says that the loop went and how it comes back', () => {
    resetApp()
    startShell('lean')
    folderHasCome()
    withPickedLoop()
    press('Backspace')
    expect(toasts()).toEqual([`Deleted the loop. ${undoKey()} brings it back.`])
    expect(ui().toasts.at(-1)?.tone).toBe('success')
  })
})
