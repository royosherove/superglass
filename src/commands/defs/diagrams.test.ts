// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { WHY_NO_PLACE } from '../../docTabs/words'
import { createNode } from '../../model/defaults'
import { subDiagramsOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { closeDiagram } from '../../scene/diagramTransition'
import { cancelActiveGesture } from '../../scene/interaction'
import { cutNow, pinCut } from '../../scene/stage/sheets/layerCut'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { freshTabs, useDocTabs } from '../../ui/docTabs/store'
import { fillTheStrip } from '../../ui/docTabs/testkit'
import { layEscDoor } from '../../ui/chrome/leanPlace'
import type { LetGo } from '../../ui/chrome/leanPlace'
import { asWhereNoFolderCame, folderHasCome } from '../../ui/chrome/leanStands'
import { leanGivesDocksBack, leanTakesDocks } from '../../ui/factory/leanDocks'
import { registerFactoryView } from '../../ui/factory/slots'
import { startLetsGo } from '../../ui/lean/letsGo'
import { leanGivesSidePanelBack, leanStartsSidePanel, sheetPage } from '../../ui/sidePanel/away'
import { holdSelection } from '../hold'
import { commandUnavailable } from '../meta'
import { getCommand, installHotkeys, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, node, press, resetApp, sampleDocument, select, toasts, ui } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
// The real way out of a diagram, behind a spy: one case has it answer that the diagram was not left, and has it fail.
vi.mock('../../scene/diagramTransition', async (original) => {
  const real = await original<typeof import('../../scene/diagramTransition')>()
  return { ...real, closeDiagram: vi.fn(real.closeDiagram) }
})

let uninstall = () => {}

beforeAll(() => {
  // The real transition runs here. Asking for reduced motion makes it swap diagrams without the animation.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  vi.mocked(cancelActiveGesture).mockReset().mockReturnValue(false)
  resetApp()
})

const enabled = (id: string) => isEnabled(getCommand(id)!)
const steps = () => useDoc.getState().past.length
const undo = () => useDoc.getState().undo()
const diagrams = () => subDiagramsOf(doc())
const depth = () => doc().trail?.length ?? 0

/** Waits for the explode / collapse in progress to finish. */
async function settled(): Promise<void> {
  await vi.waitFor(() => expect(ui().diagramTransition).toBeNull())
}

/** Explodes a shape of the open diagram from the keyboard and waits until the stage shows its diagram. */
async function explode(id: string): Promise<void> {
  select([id])
  press('Mod+Enter')
  await settled()
}

/** Adds a shape to the diagram that is open and returns its id. */
function addShape(id: string, label = 'Part'): string {
  return useDoc.getState().addNode({ id, layerId: doc().layers[0].id, x: 0, z: 0, label })
}

describe('exploding a shape', () => {
  it('needs exactly one shape to be selected', () => {
    expect(enabled('diagram.open')).toBe(false)
    select(['a', 'b'])
    expect(enabled('diagram.open')).toBe(false)
    select([], ['ab'])
    expect(enabled('diagram.open')).toBe(false)
    select(['a'], ['ab'])
    expect(enabled('diagram.open')).toBe(false)
    select(['a'])
    expect(enabled('diagram.open')).toBe(true)
  })

  it('Mod+Enter gives the shape an empty diagram the first time, as one undo step, and goes inside', async () => {
    const before = steps()
    await explode('a')
    const id = doc().openDiagramId
    expect(id).toBeTruthy()
    expect(depth()).toBe(1)
    expect(doc().trail?.[0].viaNodeId).toBe('a')
    expect(diagrams()[id!].name).toBe('Inside Client')
    // The stage now shows the new diagram: one empty layer, and nothing of the diagram outside.
    expect(doc().layers).toHaveLength(1)
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(steps()).toBe(before + 1)
  })

  it('Shift+Mod+Enter collapses the diagram back into the shape, which is selected again', async () => {
    await explode('a')
    addShape('inner')
    expect(enabled('diagram.close')).toBe(true)
    press('Shift+Mod+Enter')
    await settled()
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(depth()).toBe(0)
    expect(ui().selection).toEqual({ nodeIds: ['a'], edgeIds: [] })
    // What was drawn inside is kept in the shape's diagram.
    expect(Object.keys(diagrams()[node('a').explodesTo!].nodes)).toEqual(['inner'])
  })

  it('opens the same diagram the next time, without another undo step', async () => {
    await explode('a')
    const id = doc().openDiagramId
    addShape('inner')
    press('Shift+Mod+Enter')
    await settled()
    const before = steps()
    await explode('a')
    expect(doc().openDiagramId).toBe(id)
    expect(Object.keys(doc().nodes)).toEqual(['inner'])
    expect(steps()).toBe(before)
  })

  it('goes several levels deep, and back to the main diagram in one go', async () => {
    await explode('a')
    addShape('inner')
    await explode('inner')
    expect(depth()).toBe(2)
    expect(enabled('diagram.root')).toBe(true)
    runCommand('diagram.root')
    await vi.waitFor(() => expect(depth()).toBe(0))
    await settled()
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(Object.keys(doc().nodes).sort()).toEqual(['a', 'b', 'c', 'm'])
  })

  it('has nothing to collapse in the main diagram', () => {
    expect(enabled('diagram.close')).toBe(false)
    expect(enabled('diagram.root')).toBe(false)
    expect(runCommand('diagram.close')).toBe(false)
  })

  it('starts renaming the open diagram where its name is shown, and only inside one (exploding-9)', async () => {
    expect(getCommand('diagram.rename')).toMatchObject({ title: 'Rename this diagram', group: 'View' })
    expect(enabled('diagram.rename')).toBe(false)
    expect(commandUnavailable('diagram.rename')).toBe('No diagram inside a shape is open')
    await explode('a')
    expect(enabled('diagram.rename')).toBe(true)
    // The name is edited in the breadcrumb of the top bar: it is brought back when the interface is hidden.
    ui().setShowUI(false)
    expect(runCommand('diagram.rename')).toBe(true)
    expect(ui().renamingDiagram).toBe(true)
    expect(ui().showUI).toBe(true)
    // It is this diagram's name, not the document's.
    expect(ui().renamingDocument).toBe(false)
    ui().setRenamingDiagram(false)
  })

  it('waits for the transition in progress', () => {
    select(['a'])
    ui().setDiagramTransition('entering')
    expect(enabled('diagram.open')).toBe(false)
    ui().setDiagramTransition(null)
    expect(enabled('diagram.open')).toBe(true)
  })
})

describe('Escape', () => {
  it('cancels the gesture, then the armed tool, then the selection, and only then collapses the open diagram', async () => {
    await explode('a')
    addShape('inner')
    select(['inner'])
    ui().setTool('connect')
    vi.mocked(cancelActiveGesture).mockReturnValueOnce(true)
    const inside = doc().openDiagramId

    press('Escape')
    expect(cancelActiveGesture).toHaveBeenCalledTimes(1)
    expect(ui().tool).toBe('connect')
    expect(ui().selection.nodeIds).toEqual(['inner'])
    expect(doc().openDiagramId).toBe(inside)

    press('Escape')
    expect(ui().tool).toBe('select')
    expect(ui().selection.nodeIds).toEqual(['inner'])
    expect(doc().openDiagramId).toBe(inside)

    press('Escape')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(doc().openDiagramId).toBe(inside)

    press('Escape')
    await settled()
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('puts down an armed shape before anything else', async () => {
    await explode('a')
    ui().startPlacing({ kind: 'diamond' })
    press('Escape')
    expect(ui().tool).toBe('select')
    expect(ui().placing).toBeNull()
    expect(depth()).toBe(1)
  })

  it('climbs out one level per press', async () => {
    await explode('a')
    addShape('inner')
    await explode('inner')
    press('Escape')
    await settled()
    expect(depth()).toBe(1)
    // Back out of the inner diagram, its shape is selected. The collapse did that, not the person, so the next
    // press does not stop to clear it: it climbs again.
    expect(ui().selection.nodeIds).toEqual(['inner'])
    press('Escape')
    await settled()
    expect(depth()).toBe(0)
    expect(ui().selection.nodeIds).toEqual(['a'])
    // At the top there is nowhere left to climb to: now Esc lets go of the shape.
    press('Escape')
    expect(ui().selection.nodeIds).toEqual([])
  })

  it('stops to clear a selection the person made after a collapse', async () => {
    await explode('a')
    addShape('inner')
    addShape('other')
    await explode('inner')
    press('Escape')
    await settled()
    expect(ui().selection.nodeIds).toEqual(['inner'])
    // Selecting again, even the same shape, makes the selection the person's own.
    select(['inner'])
    press('Escape')
    await settled()
    expect(depth()).toBe(1)
    expect(ui().selection.nodeIds).toEqual([])
    press('Escape')
    await settled()
    expect(depth()).toBe(0)
  })

  it('climbs on after Collapse run by its own keys too', async () => {
    await explode('a')
    addShape('inner')
    await explode('inner')
    press('Shift+Mod+Enter')
    await settled()
    expect(depth()).toBe(1)
    press('Escape')
    await settled()
    expect(depth()).toBe(0)
  })

  it('gets out of “show only” while the set is the person’s, and leaves a set a story holds alone (the specification’s 6.2 and 6.6)', () => {
    // The person's own: Esc shows everything again, and says so.
    ui().showOnly(['a', 'b'])
    expect(ui().shownBy).toBe('person')
    press('Escape')
    expect(ui()).toMatchObject({ shownNodeIds: null, shownBy: null })
    expect(toasts().at(-1)).toMatch(/^Showing everything again: all 4 shapes\.$/)
    // A story's: the story brings the factory onto the stage part by part, and Esc does not give its set up.
    const said = toasts().length
    ui().showOnly(['a', 'b'], 'story')
    press('Escape')
    expect(ui()).toMatchObject({ shownNodeIds: ['a', 'b'], shownBy: 'story' })
    expect(toasts()).toHaveLength(said)
    // What comes before "show only" in Esc's order is still Esc's: the selection is cleared, the set stays.
    select(['a'])
    press('Escape')
    expect(ui().selection.nodeIds).toEqual([])
    expect(ui()).toMatchObject({ shownNodeIds: ['a', 'b'], shownBy: 'story' })
    // "Show everything" still shows everything, until the story's next step puts its set back.
    expect(enabled('view.showAll')).toBe(true)
    expect(runCommand('view.showAll')).toBe(true)
    expect(ui()).toMatchObject({ shownNodeIds: null, shownBy: null })
  })

  it('passes a story’s set over and goes on to the next thing: out of the open diagram, in one press', async () => {
    // The person's own set, inside a shape's diagram: the press is spent on showing everything.
    await explode('a')
    const inner = addShape('inner')
    ui().showOnly([inner])
    press('Escape')
    await settled()
    expect(depth()).toBe(1)
    expect(ui().shownNodeIds).toBeNull()
    // A story's set in the same place: the same press leaves the diagram, and the set was not given up by Esc.
    ui().showOnly([inner], 'story')
    const said = toasts().length
    press('Escape')
    await settled()
    expect(depth()).toBe(0)
    expect(toasts().slice(said).filter((message) => message.startsWith('Showing everything'))).toEqual([])
  })

  it('only clears the selection in the main diagram', () => {
    select(['a'])
    press('Escape')
    expect(ui().selection.nodeIds).toEqual([])
    press('Escape')
    expect(depth()).toBe(0)
    expect(ui().diagramTransition).toBeNull()
  })
})

describe('Escape in the simple UI (UI-v2): it says what it let go, and where the drawing has nothing left to let go it closes the panel under the drawing, then the page at the right', () => {
  beforeEach(() => {
    localStorage.clear()
    // A diagram opens and closes without its animation, and the window is not a narrow one.
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion'), media: query }))
    const takeBack = registerFactoryView('observe', { Panel: () => null, Dock: () => null })
    // After each case, also a red one: the classic UI in use, no folder come, no door laid, nothing held.
    return () => {
      layEscDoor(null)
      takeBack()
      vi.unstubAllGlobals()
      startShell(null)
      asWhereNoFolderCame()
      leanGivesSidePanelBack()
      leanGivesDocksBack()
      localStorage.clear()
    }
  })

  /** The simple UI in use with its folder come, as that folder's file starts its half of Escape. */
  function inTheSimpleUi(): void {
    startShell('lean')
    leanStartsSidePanel()
    leanTakesDocks()
    folderHasCome()
    startLetsGo()
  }

  /** Observe with its panel under the drawing open and Properties at the right, and what of the two stands. */
  function withPanelAndPage(): void {
    useUI.setState({ factoryView: 'observe', panels: { layers: false, inspector: true }, sidePanel: 'design' })
    ui().setDock({ open: true })
  }
  const standing = () => [ui().dock.observe.open, sheetPage(ui())]
  /** What was said since the last reading. Each message is let go as it is read, as the page lets it go: one that still stands is not said again. */
  function said(): string[] {
    const messages = toasts()
    for (const toast of ui().toasts) ui().dismissToast(toast.id)
    return messages
  }

  it('lets go of one thing a press, the drawing’s own in the classic order and only then the panel and the page, and says each rung that has a sentence: a drag, the tool, adding to the selection, the selection, “show only”, the layers set aside, the way out, the panel, the page', async () => {
    inTheSimpleUi()
    await explode('a')
    addShape('inner')
    withPanelAndPage()
    select(['inner'])
    ui().setTool('connect')
    vi.mocked(cancelActiveGesture).mockReturnValueOnce(true)
    said()

    // A drag: nothing is said.
    press('Escape')
    expect([ui().tool, said()]).toEqual(['connect', []])
    press('Escape')
    expect([ui().tool, said()]).toEqual(['select', [`Back to the ${getCommand('tool.select')!.title}.`]])
    holdSelection()
    press('Escape')
    expect([ui().selection.nodeIds, said()]).toEqual([['inner'], ['Stopped adding to the selection.']])
    // A pressed shape is let go by one press, whatever stands at the right or under the drawing; nothing is said.
    press('Escape')
    expect([ui().selection.nodeIds, said(), standing()]).toEqual([[], [], [true, 'properties']])
    ui().showOnly(['inner'])
    press('Escape')
    expect([ui().shownNodeIds, said()]).toEqual([null, [expect.stringMatching(/^Showing everything again: /)]])
    ui().setLayersAside([doc().layers[0].id])
    press('Escape')
    expect([ui().asideLayerIds, said()]).toEqual([[], ['Showing every layer again.']])
    // The way out, by the name of the shape whose diagram was open; the panel and the page still stand.
    press('Escape')
    await settled()
    expect([depth(), said(), standing()]).toEqual([0, ['Out of Client.'], [true, 'properties']])
    // The way out left its shape selected: on the whole drawing a press lets go of it.
    press('Escape')
    expect([ui().selection.nodeIds, said(), standing()]).toEqual([[], [], [true, 'properties']])
    // Only now the panel under the drawing, then the page at the right; and then nothing is left.
    press('Escape')
    expect([said(), standing()]).toEqual([['Closed the record.'], [false, 'properties']])
    press('Escape')
    expect([said(), standing()]).toEqual([['Closed Properties. Alt+C opens it again.'], [false, null]])
    press('Escape')
    expect(said()).toEqual([])
  })

  it('answers each rung by its word and hands the document as it stood before the press; the way out only where the diagram was left; nothing where nothing is left; and a way out that fails is the registry’s to say, as it was', async () => {
    const told: LetGo[] = []
    let before = doc()
    let stoodBefore = true
    layEscDoor({ closeNext: () => null, letGo: (what, was) => void (told.push(what), (stoodBefore &&= was === before)) })
    const esc = (): void => {
      before = doc()
      press('Escape')
    }
    // The shape in hand that the armed one would have joined, then the armed shape, which is a tool.
    select(['c'])
    ui().startPlacing({ concept: 'queue' })
    esc()
    esc()
    vi.mocked(cancelActiveGesture).mockReturnValueOnce(true)
    esc()
    ui().setTool('hand')
    esc()
    select(['a'])
    holdSelection()
    esc()
    esc()
    ui().showOnly(['a', 'b'])
    esc()
    ui().setLayersAside(['mid'])
    esc()
    // A story's set with a layer set aside: the press gave both up, and the classic sentence said so.
    ui().showOnly(['a'], 'story')
    ui().setLayersAside(['mid'])
    esc()
    pinCut('base')
    esc()
    expect([told, cutNow()]).toEqual([['held', 'tool', 'gesture', 'tool', 'adding', 'selection', 'shown', 'aside', 'shown', 'cut'], null])
    // Nothing is left to let go: nobody is told.
    esc()
    expect(told).toHaveLength(10)

    await explode('a')
    // The way out answers that the diagram was not left: nothing was let go.
    vi.mocked(closeDiagram).mockResolvedValueOnce(false)
    esc()
    await settled()
    expect([told.length, depth()]).toEqual([10, 1])
    // It fails: the registry is handed the failure and says it, as it did.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(closeDiagram).mockRejectedValueOnce(new Error('no way out'))
    esc()
    await vi.waitFor(() => expect(said()).toEqual([`${getCommand('tool.cancel')!.title} failed: no way out`]))
    logged.mockRestore()
    expect(told).toHaveLength(10)
    esc()
    await settled()
    expect([told.at(-1), depth(), stoodBefore]).toEqual(['out', 0, true])
  })

  it('a tool that the stage itself puts down at the command’s asking is answered as the tool, not as a drag: by the command’s own road too the Connector tool and an armed shape say “Back to the Select tool.”', () => {
    inTheSimpleUi()
    // The stage as it is for these two: with no drag under way it puts the tool down and answers that it let something go.
    const stagePutsTheToolDown = (): boolean => (ui().setTool('select'), true)
    for (const arm of [() => ui().setTool('connect'), () => ui().startPlacing({ kind: 'box' })]) {
      arm()
      said()
      vi.mocked(cancelActiveGesture).mockImplementationOnce(stagePutsTheToolDown)
      press('Escape')
      expect([ui().tool, said()]).toEqual(['select', [`Back to the ${getCommand('tool.select')!.title}.`]])
    }
  })

  it('closes no panel and no page and says nothing new in the classic UI, nor in the simple UI before its folder has come (a guard)', () => {
    for (const shell of [null, 'lean'] as const) {
      startShell(shell)
      withPanelAndPage()
      select(['a'])
      ui().setTool('connect')
      said()
      for (let presses = 0; presses < 4; presses++) press('Escape')
      expect([shell, ui().tool, ui().selection.nodeIds, standing(), said()]).toEqual([shell, 'select', [], [true, 'properties'], []])
    }
  })
})

describe('a tab for the diagram inside a shape', () => {
  const IN_TAB = 'diagram.openInTab'
  const placeTabs = () => useDocTabs.getState().places.map((place) => ({ diagram: place.diagram, way: place.way }))
  const whyNot = () => (enabled(IN_TAB) ? undefined : commandUnavailable(IN_TAB))

  beforeEach(() => useDocTabs.setState(freshTabs()))

  it('gives the diagram inside the one selected shape a tab and goes inside as a press does, with no step of Undo and no key of its own', async () => {
    await explode('a')
    // A diagram with a shape in it: one that this visit made and left empty would be taken back on the way out.
    addShape('within')
    press('Shift+Mod+Enter')
    await settled()
    const inside = doc().nodes.a.explodesTo
    const before = steps()
    select(['a'])
    expect(whyNot()).toBeUndefined()
    expect(runCommand(IN_TAB)).toBe(true)
    await settled()
    expect(doc().openDiagramId).toBe(inside)
    expect(placeTabs()).toEqual([{ diagram: inside, way: ['a'] }])
    expect(steps()).toBe(before)
    expect(getCommand(IN_TAB)?.keys ?? []).toEqual([])
  })

  it('gives the open diagram its tab where no one shape is selected, and the stage stays', async () => {
    await explode('a')
    const inside = doc().openDiagramId
    expect(runCommand(IN_TAB)).toBe(true)
    expect(placeTabs()).toEqual([{ diagram: inside, way: ['a'] }])
    expect(doc().openDiagramId).toBe(inside)
  })

  it('is greyed and says why at the top with no shape selected, and on a shape with no diagram inside: no diagram is made', () => {
    expect(whyNot()).toBe(WHY_NO_PLACE.atTop)
    select(['a'])
    expect(whyNot()).toBe(WHY_NO_PLACE.noDiagram)
    expect(runCommand(IN_TAB)).toBe(false)
    expect([placeTabs(), Object.keys(diagrams())]).toEqual([[], []])
  })

  it('is greyed where every tab is taken, and says to close one first', async () => {
    const shapes = ['p1', 'p2', 'p3'].map((id) => addShape(id))
    for (const id of shapes) useDoc.getState().createSubDiagram(id)
    fillTheStrip(2)
    for (const id of shapes.slice(0, 2)) {
      select([id])
      runCommand(IN_TAB)
      await settled()
      press('Shift+Mod+Enter')
      await settled()
    }
    expect(placeTabs()).toHaveLength(2)
    select(['p3'])
    expect(whyNot()).toBe(WHY_NO_PLACE.full)
  })
})

describe('giving a shape a diagram, and taking it away', () => {
  it('adds an empty diagram without opening it', () => {
    select(['a'])
    const before = steps()
    runCommand('diagram.create')
    const id = node('a').explodesTo
    expect(id).toBeTruthy()
    expect(diagrams()[id!]).toMatchObject({ name: 'Inside Client', nodes: {} })
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(steps()).toBe(before + 1)
    expect(toasts()[0]).toMatch(/^Added an empty diagram, “Inside Client”\. Open it \(.+\) to draw in it\.$/)
    // One diagram per shape: there is nothing to add a second time.
    expect(enabled('diagram.create')).toBe(false)
    undo()
    expect(node('a').explodesTo).toBeUndefined()
    expect(diagrams()).toEqual({})
  })

  it('needs one shape that has no diagram yet', () => {
    expect(enabled('diagram.create')).toBe(false)
    select(['a', 'b'])
    expect(enabled('diagram.create')).toBe(false)
    select(['b'])
    expect(enabled('diagram.create')).toBe(true)
  })

  it('removes the diagram of the selected shape, and says how to get it back', () => {
    select(['a'])
    expect(enabled('diagram.remove')).toBe(false)
    runCommand('diagram.create')
    expect(enabled('diagram.remove')).toBe(true)
    const before = steps()
    runCommand('diagram.remove')
    expect(node('a').explodesTo).toBeUndefined()
    expect(diagrams()).toEqual({})
    expect(steps()).toBe(before + 1)
    expect(toasts().at(-1)).toMatch(/^Removed the diagram “Inside Client” from the shape\. Press .+ to undo\.$/)
    undo()
    expect(diagrams()[node('a').explodesTo!]).toBeDefined()
  })

  it('keeps a diagram that another shape still opens', () => {
    select(['a'])
    runCommand('diagram.create')
    const id = node('a').explodesTo!
    useDoc.getState().linkSubDiagram(['m'], id)
    runCommand('diagram.remove')
    expect(node('a').explodesTo).toBeUndefined()
    expect(node('m').explodesTo).toBe(id)
    expect(diagrams()[id]).toBeDefined()
    expect(toasts().at(-1)).toBe('Took the diagram out of the shape. Other shapes still open it.')
  })

  it('takes the diagrams out of every selected shape at once', () => {
    select(['a'])
    runCommand('diagram.create')
    select(['b'])
    runCommand('diagram.create')
    select(['a', 'b', 'c'])
    const before = steps()
    runCommand('diagram.remove')
    expect([node('a').explodesTo, node('b').explodesTo]).toEqual([undefined, undefined])
    expect(diagrams()).toEqual({})
    expect(steps()).toBe(before + 1)
    expect(toasts().at(-1)).toMatch(/^Removed 2 diagrams from 2 shapes\./)
  })
})

/**
 * A diagram to try "the same" on, on the three layers of the sample:
 *
 *   base  svc1 svc2  (concept service)   box1 box2 (plain rounded boxes, white)   dia (diamond, white)
 *   mid   svc3       (concept service, on another layer)
 *   top   odd        (rounded box made from the client concept, sky blue like nothing else)
 *
 * `svc2` is labelled " orders   API " and `box2` "Orders api": the same words as `svc1`'s "Orders API".
 */
function similarDocument(): ArchDocument {
  const d = sampleDocument()
  d.nodes = {}
  d.edges = {}
  const add = (input: Parameters<typeof createNode>[0]) => {
    // The basic shapes of the concepts, as the document's classic theme draws them.
    const n = createNode({ theme: 'classic', ...input })
    d.nodes[n.id] = n
  }
  add({ id: 'svc1', layerId: 'base', concept: 'service', label: 'Orders API', x: 0, z: 0 })
  add({ id: 'svc2', layerId: 'base', concept: 'service', label: ' orders   API ', x: 200, z: 0 })
  add({ id: 'svc3', layerId: 'mid', concept: 'service', label: 'Billing', x: 0, z: 0 })
  add({ id: 'box1', layerId: 'base', label: 'Notes', x: 400, z: 0 })
  add({ id: 'box2', layerId: 'base', label: 'Orders api', x: 600, z: 0, style: { fill: '#FFFFFF' } })
  add({ id: 'dia', layerId: 'base', kind: 'diamond', label: '', x: 800, z: 0, style: { fill: '#ffffff' } })
  add({ id: 'odd', layerId: 'top', concept: 'client', label: 'Web app', x: 0, z: 0 })
  return d
}

describe('applying a diagram to similar shapes', () => {
  const linked = (diagramId: string) =>
    Object.values(doc().nodes)
      .filter((n) => n.explodesTo === diagramId)
      .map((n) => n.id)
      .sort()

  /** Gives `id` a diagram, leaves it selected, and returns the diagram's id. */
  function withDiagram(id: string): string {
    select([id])
    runCommand('diagram.create')
    return node(id).explodesTo!
  }

  beforeEach(() => {
    resetApp(similarDocument())
  })

  it('by type: every shape made from the same concept, on any layer', () => {
    const id = withDiagram('svc1')
    const before = steps()
    expect(enabled('diagram.applySimilar.type')).toBe(true)
    runCommand('diagram.applySimilar.type')
    expect(linked(id)).toEqual(['svc1', 'svc2', 'svc3'])
    // One undo step for all of them.
    expect(steps()).toBe(before + 1)
    expect(toasts().at(-1)).toBe('Linked 2 shapes of the same type to “Inside Orders API”.')
    undo()
    expect(linked(id)).toEqual(['svc1'])
  })

  it('by type, for a shape that was not made from a concept: plain shapes of the same kind', () => {
    const id = withDiagram('box1')
    runCommand('diagram.applySimilar.type')
    expect(linked(id)).toEqual(['box1', 'box2'])
    expect(toasts().at(-1)).toBe('Linked 1 shape of the same type to “Inside Notes”.')
  })

  it('by shape: every shape of the same kind, whatever it was made from', () => {
    const id = withDiagram('box1')
    runCommand('diagram.applySimilar.shape')
    expect(linked(id)).toEqual(['box1', 'box2', 'odd', 'svc1', 'svc2', 'svc3'])
    expect(toasts().at(-1)).toBe('Linked 5 shapes of the same kind to “Inside Notes”.')
  })

  it('by text: the same words, however they are spaced or capitalised', () => {
    const id = withDiagram('svc1')
    runCommand('diagram.applySimilar.text')
    expect(linked(id)).toEqual(['box2', 'svc1', 'svc2'])
    expect(toasts().at(-1)).toBe('Linked 2 shapes with the same text to “Inside Orders API”.')
  })

  it('by colour: the same fill, however the colour is written', () => {
    const id = withDiagram('box1')
    runCommand('diagram.applySimilar.colour')
    expect(linked(id)).toEqual(['box1', 'box2', 'dia'])
    expect(toasts().at(-1)).toBe('Linked 2 shapes with the same colour to “Inside Notes”.')
  })

  it('is not there for a shape that has no diagram', () => {
    select(['svc1'])
    for (const by of ['type', 'shape', 'text', 'colour']) {
      expect(enabled(`diagram.applySimilar.${by}`), by).toBe(false)
      expect(runCommand(`diagram.applySimilar.${by}`), by).toBe(false)
    }
    expect(Object.values(doc().nodes).some((n) => n.explodesTo)).toBe(false)
  })

  it('is not there when nothing matches', () => {
    withDiagram('odd')
    // Nothing else was made from that concept, says the same, or has that colour…
    expect(enabled('diagram.applySimilar.type')).toBe(false)
    expect(enabled('diagram.applySimilar.text')).toBe(false)
    expect(enabled('diagram.applySimilar.colour')).toBe(false)
    // …but there are other rounded boxes.
    expect(enabled('diagram.applySimilar.shape')).toBe(true)
    // A shape without text is never "the same text" as another.
    withDiagram('dia')
    expect(enabled('diagram.applySimilar.text')).toBe(false)
  })

  it('is not there once every similar shape opens the diagram already', () => {
    withDiagram('svc1')
    runCommand('diagram.applySimilar.type')
    expect(enabled('diagram.applySimilar.type')).toBe(false)
    const before = steps()
    expect(runCommand('diagram.applySimilar.type')).toBe(false)
    expect(steps()).toBe(before)
  })

  it('needs one shape to take the diagram from', () => {
    withDiagram('svc1')
    select(['svc1', 'svc2'])
    expect(enabled('diagram.applySimilar.type')).toBe(false)
    select([])
    expect(enabled('diagram.applySimilar.type')).toBe(false)
  })

  it('replaces the diagram a similar shape had, says so, and one undo brings it back', () => {
    const other = withDiagram('svc2')
    const id = withDiagram('svc1')
    runCommand('diagram.applySimilar.type')
    expect(linked(id)).toEqual(['svc1', 'svc2', 'svc3'])
    // Nothing opens the other diagram any more, so it is gone.
    expect(diagrams()[other]).toBeUndefined()
    // It is deleted by name: "replaced" did not say that a diagram with everything in it was going.
    expect(toasts().at(-1)).toMatch(
      /^Linked 2 shapes of the same type to “Inside Orders API”\. This deleted the diagram “Inside .+”, which nothing else opens\. Press .+ to undo\.$/,
    )
    undo()
    expect(node('svc2').explodesTo).toBe(other)
    expect(diagrams()[other]).toBeDefined()
  })

  it('works on the diagram that is open, not on the one outside it', async () => {
    const outer = withDiagram('svc1')
    press('Mod+Enter')
    await settled()
    useDoc.getState().addNode({ id: 'in1', layerId: doc().layers[0].id, concept: 'service', label: 'One', x: 0, z: 0 })
    useDoc.getState().addNode({ id: 'in2', layerId: doc().layers[0].id, concept: 'service', label: 'Two', x: 200, z: 0 })
    const inner = withDiagram('in1')
    runCommand('diagram.applySimilar.type')
    expect(linked(inner)).toEqual(['in1', 'in2'])
    press('Escape')
    press('Escape')
    await settled()
    // The services of the outer diagram were not touched.
    expect(linked(outer)).toEqual(['svc1'])
    expect(linked(inner)).toEqual([])
  })
})
