// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { takenBackHearers, toast } from '../../../commands/context'
import { registerAllCommands } from '../../../commands/defs'
import { doc, position, resetApp, select, toasts, ui } from '../../../commands/defs/testkit'
import { runCommand } from '../../../commands/registry'
import { useDoc } from '../../../store/docStore'
import { bicycleShop } from './bicycleShopTestkit'
import { fixLinesAndLayers } from './pictureCheck'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
/** No canvas is mounted here: there is no stage to look at. */
vi.mock('../../../scene/layerMotion/seen', () => ({ stageSeen: () => null }))

const TIDY = 'arrange.tidyConnectors'
const ARRANGE = 'arrange.shapes.right'
const { undo, redo, apply } = useDoc.getState()

/** A bend point by hand on the connector from b to c: a tidy and an arrangement give it up and say so. */
function bend(): void {
  apply((draft) => {
    draft.edges.bc.waypoints = [{ x: 360, z: -120 }]
  })
}
/** The shape c far from its line: an arrangement moves it. */
function moveAside(): void {
  apply((draft) => {
    draft.nodes.c.position = { x: 40, z: 380 }
  })
}

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
  ui().showOnly(null)
})

describe('what a step said, once Undo takes the step back', () => {
  it('goes for a tidy, and Redo does not say it again', () => {
    bend()
    runCommand(TIDY)
    expect(toasts()[0]).toMatch(/^Tidied /)
    undo()
    expect(toasts()).toEqual([])
    redo()
    expect(toasts()).toEqual([])
  })

  it.each([ARRANGE, 'arrange.layer.right'])('goes for %s, the count of what is so afterwards too', (command) => {
    bend()
    moveAside()
    select([])
    runCommand(command)
    expect(toasts()).toHaveLength(2)
    expect(toasts()[1]).toContain('went with the old arrangement.')
    undo()
    expect(toasts()).toEqual([])
    redo()
    expect(toasts()).toEqual([])
  })

  it('goes for the lines and layers that were fixed', () => {
    resetApp(bicycleShop())
    fixLinesAndLayers()
    expect(toasts()).toHaveLength(2)
    undo()
    expect(toasts()).toEqual([])
  })

  it('leaves a message that came after it', () => {
    bend()
    runCommand(TIDY)
    toast('The bakery was saved.')
    undo()
    expect(toasts()).toEqual(['The bakery was saved.'])
  })

  it('stays while a later step is undone, and goes with its own', () => {
    bend()
    runCommand(TIDY)
    const said = toasts()
    moveAside()
    undo()
    expect(toasts()).toEqual(said)
    undo()
    expect(toasts()).toEqual([])
  })

  it('goes by each step alone where a tidy follows an arrangement', () => {
    moveAside()
    runCommand(ARRANGE)
    const arranged = toasts()
    bend()
    runCommand(TIDY)
    expect(toasts().length).toBeGreaterThan(arranged.length)
    undo()
    expect(toasts()).toEqual(arranged)
    undo()
    undo()
    expect(toasts()).toEqual([])
    expect(position('c')).toEqual({ x: 40, z: 380 })
  })

  it('is asked back of the page where the store has let go of it already', () => {
    const asked: string[] = []
    const hear = (words: string): void => void asked.push(words)
    takenBackHearers.add(hear)
    bend()
    moveAside()
    runCommand(ARRANGE)
    const said = toasts()
    for (const { id } of [...ui().toasts]) ui().dismissToast(id)
    undo()
    expect(asked).toEqual(said)
    takenBackHearers.delete(hear)
  })

  it('is forgotten with the history of the drawing: another drawing is asked nothing', () => {
    bend()
    runCommand(TIDY)
    const said = toasts()
    useDoc.getState().setDocument(doc())
    bend()
    undo()
    expect(toasts()).toEqual(said)
  })
})

afterEach(() => useDoc.getState().newDocument('Empty'))
