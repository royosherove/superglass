import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { hiddenIn3d } from '../../../api/hiddenIn3d'
import { applyOps } from '../../../api/ops'
import { registerAllCommands } from '../../../commands/defs'
import { runCommand } from '../../../commands/registry'
import { openAlong } from '../../../remote/glide'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { bicycleShop } from './bicycleShopTestkit'
import { CHECK_COMMAND, FIX_COMMAND } from './checkCommands'
import { checkPicture, fixLinesAndLayers, foundNow, goToFound, nextInHand } from './pictureCheck'

vi.mock('../../../api/hiddenIn3d', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../api/hiddenIn3d')>()
  return { ...real, hiddenIn3d: vi.fn(real.hiddenIn3d) }
})
vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())

const lay = (doc: ArchDocument): void => {
  useDoc.getState().setDocument(doc)
  useUI.setState({ toasts: [], dialog: null, shownNodeIds: null, presenting: false })
  useUI.getState().clearSelection()
}
const said = (): string[] => useUI.getState().toasts.map(({ message }) => message)
const doc = (): ArchDocument => useDoc.getState().doc
const steps = (): number => useDoc.getState().past.length
const places = (of: ArchDocument): unknown => Object.values(of.nodes).map(({ id, position, size, label }) => [id, position, size, label])

beforeAll(() => void registerAllCommands())
beforeEach(() => lay(bicycleShop()))
afterEach(() => lay(bicycleShop()))

describe('Check the picture', () => {
  it('opens its window on the six things of the bicycle shop, and writes nothing', () => {
    const before = steps()
    checkPicture()
    expect(useUI.getState().dialog).toBe('checkPicture')
    expect(foundNow().map(({ kind }) => kind).sort()).toEqual(['empty-layer', 'empty-zone', 'label', 'overlap', 'through', 'tight-label'].sort())
    expect(steps()).toBe(before)
  })

  it('asks for the findings alone: what 3D hides is not worked out', () => {
    vi.mocked(hiddenIn3d).mockClear()
    expect(foundNow()).toHaveLength(6)
    expect(hiddenIn3d).not.toHaveBeenCalled()
  })

  it('says in one line that nothing is found, and opens no window', () => {
    lay(applyOps(bicycleShop(), [...['pumps', 'parts', 'yard', 'stand'].map((shape) => ({ op: 'removeShape', shape })), { op: 'fix' }]).doc)
    checkPicture()
    expect([said(), useUI.getState().dialog]).toEqual([['Nothing to fix in this diagram.'], null])
  })

  it('looks at the diagram that is open and at no other', () => {
    const outer = applyOps(bicycleShop(), [{ op: 'createSubDiagram', shape: 'till', name: 'Drawer' }, { op: 'addShape', diagram: 'g1', kind: 'box', id: 'coins', label: 'Coins', position: { x: 0, z: 0 } }]).doc
    lay(openAlong(outer, ['till']))
    checkPicture()
    expect([doc().openDiagramId, said()]).toEqual(['g1', ['Nothing to fix in this diagram.']])
  })

  it('goes to a connector and to shapes: they are selected and the sentence says the place in the list', () => {
    const found = foundNow()
    const through = found.findIndex(({ kind }) => kind === 'through')
    goToFound(found, through)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: ['card'] })
    expect(useUI.getState().toasts.at(-1)).toMatchObject({ message: `${through + 1} of 6: “job card” runs through “Repair stand”.`, action: CHECK_COMMAND })
    const overlap = found.findIndex(({ kind }) => kind === 'overlap')
    goToFound(found, overlap)
    expect(useUI.getState().selection).toEqual({ nodeIds: ['pumps', 'tyres'], edgeIds: [] })
  })

  it('has the next one in hand each time, goes round, and starts anew in another drawing', () => {
    const found = foundNow()
    goToFound(found, 1)
    expect(nextInHand(found)).toBe(2)
    expect(nextInHand(found.filter((_, at) => at !== 1))).toBe(1)
    goToFound(found, found.length - 1)
    expect(nextInHand(found)).toBe(0)
    goToFound(found, 1)
    lay({ ...bicycleShop(), id: 'another' })
    expect(nextInHand(foundNow())).toBe(0)
  })
})

describe('Fix lines and layers', () => {
  it('mends the line, its label and the empty layer in one step of Undo, moves no shape and says what is left', () => {
    const [was, before] = [doc(), steps()]
    fixLinesAndLayers()
    expect(steps()).toBe(before + 1)
    expect(places(doc())).toEqual(places(was))
    expect(foundNow().map(({ kind }) => kind).sort()).toEqual(['empty-zone', 'overlap', 'tight-label'])
    expect(said()).toEqual([expect.stringMatching(/^Fixed 3 things\. No shape moved\. .+ takes it back\.$/), '3 left: “Check the picture” shows them.'])
    useDoc.getState().undo()
    expect(doc().edges).toEqual(was.edges)
    expect(doc().layers).toEqual(was.layers)
  })

  it('takes the sentence of the finding gone to last off the page', () => {
    goToFound(foundNow(), 3)
    fixLinesAndLayers()
    expect(said().filter((message) => message.includes(' of 6: '))).toEqual([])
  })

  it('writes nothing where all that is left needs a person', () => {
    fixLinesAndLayers()
    const before = steps()
    useUI.setState({ toasts: [] })
    fixLinesAndLayers()
    expect([steps(), said()[0]]).toEqual([before, 'None of the 3 things found can be fixed without you: nothing was changed.'])
  })

  it('stays inside a shape that is open', () => {
    const outer = applyOps(bicycleShop(), [
      { op: 'createSubDiagram', shape: 'till', name: 'Drawer' },
      ...(['coins', 'notes', 'slips'] as const).map((id, at) => ({ op: 'addShape' as const, diagram: 'g1', kind: 'box' as const, id, label: id, position: { x: at * 260, z: 0 } })),
      { op: 'connect', diagram: 'g1', id: 'sum', from: 'coins', to: 'slips', label: 'sum', routing: 'straight', fromSide: 'e', toSide: 'w' },
    ]).doc
    lay(openAlong(outer, ['till']))
    fixLinesAndLayers()
    expect([doc().openDiagramId, foundNow()]).toEqual(['g1', []])
  })

  it('turns no connector that is out of reach', () => {
    useUI.getState().showOnly(['desk', 'stand'])
    const { edges } = doc()
    fixLinesAndLayers()
    expect(doc().edges).toEqual(edges)
  })
})

describe('the two rows of the list of commands', () => {
  it('run the check and the fix', async () => {
    await runCommand(CHECK_COMMAND)
    await vi.waitFor(() => expect(useUI.getState().dialog).toBe('checkPicture'))
    useUI.getState().openDialog(null)
    await runCommand(FIX_COMMAND)
    await vi.waitFor(() => expect(said()[0]).toMatch(/^Fixed 3 things/))
  })

  it('are greyed on a drawing with no shapes', () => {
    lay({ ...bicycleShop(), nodes: {}, edges: {} })
    expect([runCommand(CHECK_COMMAND), runCommand(FIX_COMMAND), said()]).toEqual([false, false, []])
  })
})
