// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select } from '../../commands/defs/testkit'
import { commandsForChord, getCommand, runCommand, setSingleKeysEnabled } from '../../commands/registry'
import { hideLayersAsPerson, setLayersAside } from '../../remote/viewReach'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { escCloses, escLetGo, layEscDoor } from '../chrome/leanPlace'
import { asWhereNoFolderCame, folderHasCome, lineStandsAgain, placeLineFailed } from '../chrome/leanStands'
import { leanGivesDocksBack, leanTakesDocks } from '../factory/leanDocks'
import { registerFactoryView } from '../factory/slots'
import { leanGivesSidePanelBack, leanStartsSidePanel, sheetPage } from '../sidePanel/away'
import { startLetsGo } from './letsGo'
import { startPlacesKeep } from './placesKeep'

/*
 * What Escape lets go in the simple UI (UI-v2) after the drawing's own, and what it says: this folder's half of
 * Escape's door, asked as the command asks it (`escCloses`, `escLetGo`), over the app's own stores, with the side
 * panel's keeper and who keeps the places run for real. The command's own order is held where the command is
 * (src/commands/defs/diagrams.test.ts).
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
/** Whether an agent is at work: the chat's store, stood in. No agent is asked anything. */
const agent = vi.hoisted(() => ({ working: false }))
vi.mock('../agent/actions', async (original) => ({ ...(await original<typeof import('../agent/actions')>()), agentIsWorking: () => agent.working }))

const ui = () => useUI.getState()
const page = () => sheetPage(ui())
/** Whether the open view's panel under the drawing is open, as the store holds it. */
const panelOpen = () => ui().dock[ui().factoryView].open
/** The turn's end: who keeps the places has looked. */
const settled = () => new Promise<void>((done) => setTimeout(done, 0))

/** What was said since the last reading. Each message is let go as it is read, as the page lets it go: one that still stands is not said again. */
function said(): string[] {
  const messages = ui().toasts.map((toast) => toast.message)
  for (const toast of ui().toasts) ui().dismissToast(toast.id)
  return messages
}

let stop = () => {}
let takeBack: Array<() => void> = []

/** A view with a panel under the drawing and a page of its own, stood in; it is taken back as the case ends. */
function viewWithPanel(view: AnyView): void {
  takeBack.push(registerFactoryView(view, { Panel: () => null, Dock: () => null }))
}

beforeEach(() => {
  localStorage.clear()
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'observe', showUI: true, buildOnly: false, presenting: false, exporting: false })
  // Reduced motion: a diagram opens and closes without its animation; the window is not a narrow one.
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion'), media: query }))
  viewWithPanel('observe')
  // The simple UI in use as a switch to it leaves the room: nothing at the right, nothing under the drawing.
  startShell('lean')
  leanStartsSidePanel()
  leanTakesDocks()
  folderHasCome()
  startLetsGo()
  stop = startPlacesKeep()
})

afterEach(async () => {
  stop()
  await settled()
  for (const undo of takeBack.splice(0)) undo()
  agent.working = false
  // No later case meets a layer that was hidden in this window.
  ui().setLayersAside([])
  vi.unstubAllGlobals()
  // No later case meets the simple UI: the classic UI in use, no folder come, no door laid, nothing held.
  layEscDoor(null)
  lineStandsAgain('place')
  startShell(null)
  asWhereNoFolderCame()
  leanGivesSidePanelBack()
  leanGivesDocksBack()
  localStorage.clear()
})

describe('what Escape closes in the simple UI once the drawing has nothing left to let go', () => {
  it('closes one thing a press: the panel under the drawing where it is on the screen, then the page at the right, then nothing', async () => {
    ui().setDock({ open: true })
    ui().togglePanel('inspector')
    await settled()
    expect([escCloses(), panelOpen(), page()]).toEqual(['panel', false, 'properties'])
    expect([escCloses(), panelOpen(), page()]).toEqual(['page', false, null])
    expect(escCloses()).toBeNull()
  })

  it('closes nothing that is not on the screen: no view’s panel while Basic is open, and neither the panel nor the page while the interface is hidden', async () => {
    ui().setDock({ open: true })
    ui().togglePanel('layers')
    await settled()
    ui().setShowUI(false)
    expect([escCloses(), panelOpen(), page()]).toEqual([null, true, 'layers'])
    ui().setShowUI(true)
    useUI.setState({ appMode: 'basic' })
    await settled()
    // In Basic the page at the right is what stands; Observe's panel is as it was left, out of sight.
    ui().togglePanel('layers')
    await settled()
    expect([escCloses(), ui().dock.observe.open, page()]).toEqual(['page', true, null])
    expect(escCloses()).toBeNull()
  })

  it('never closes a chat whose agent is at work; the chat over Layers goes and Layers stands again, and the next press closes Layers', async () => {
    ui().togglePanel('layers')
    await settled()
    ui().setSidePanel('agent')
    await settled()
    agent.working = true
    expect([escCloses(), page()]).toEqual([null, 'agent'])
    agent.working = false
    expect(escCloses()).toBe('page')
    await settled()
    expect(page()).toBe('layers')
    expect(escCloses()).toBe('page')
    await settled()
    expect(page()).toBeNull()
  })

  it('closes nothing and says nothing while the classic UI is in use, though the door stays laid (a guard)', async () => {
    ui().setDock({ open: true })
    ui().togglePanel('layers')
    await settled()
    startShell(null)
    said()
    expect([escCloses(), panelOpen(), page()]).toEqual([null, true, 'layers'])
    escLetGo('tool', doc())
    expect(said()).toEqual([])
  })
})

describe('the keys of the two pages at the right in the simple UI', () => {
  const byKey = (chord: string) => runCommand(commandsForChord(chord)[0]?.id ?? '')

  it('brings Layers alone on Alt+X, puts Properties in its place on Alt+C, and closes the page on Alt+C again', async () => {
    const pages: Array<[string, ReturnType<typeof page>]> = [
      ['Alt+X', 'layers'],
      ['Alt+C', 'properties'],
      ['Alt+C', null],
    ]
    for (const [chord, shown] of pages) {
      byKey(chord)
      await settled()
      expect(page(), chord).toBe(shown)
    }
  })
})

describe('what Escape says it let go in the simple UI, where the place line speaks', () => {
  it('says the panel it closed by that panel’s name, and the key that opens it again where the key works, for each of the six views that have one, and by the panel’s own name for a view that was added', () => {
    const closed: Array<[AnyView, string]> = [
      ['observe', 'Closed the record.'],
      ['phases', 'Closed the roadmap.'],
      ['build', 'Closed “To fix”.'],
      ['story', 'Closed the storyboard.'],
      ['simulate', 'Closed the charts and the table.'],
      ['bottleneck', 'Closed “Tried”.'],
      ['x-costs', 'Closed the panel under the drawing.'],
    ]
    takeBack.push(resetTypedLetters)
    // A typed letter starts the name of a shape, so no key opens the panel; with the letters given to the shortcuts Y does.
    for (const [letters, key] of [['shape', ''], ['shortcuts', ' Y opens it again.']] as const) {
      chooseTypedLetters(letters)
      for (const [view, sentence] of closed) {
        if (letters === 'shape' && view !== 'observe') viewWithPanel(view)
        ui().setFactoryView(view)
        ui().setDock({ open: true })
        expect([letters, view, escCloses(), said()]).toEqual([letters, view, 'panel', [`${sentence}${key}`]])
      }
    }
  })

  it('names the key that works now, which is the command’s own: with single-character shortcuts off Y opens nothing, and the sentence says what was closed and no more', () => {
    expect(getCommand('factory.dock')?.keys).toEqual(['Y'])
    setSingleKeysEnabled(false)
    takeBack.push(() => setSingleKeysEnabled(true))
    ui().setDock({ open: true })
    expect([escCloses(), said()]).toEqual(['panel', ['Closed the record.']])
  })

  it('says the page it closed by its name, and for Layers and Properties the key that opens it again; the view’s own panel with the view’s name and the chat have no key to name', async () => {
    const pages: Array<[() => void, string]> = [
      [() => ui().togglePanel('layers'), 'Closed Layers. Alt+X opens it again.'],
      [() => ui().togglePanel('inspector'), 'Closed Properties. Alt+C opens it again.'],
      [() => ui().setSidePanel('view'), 'Closed the Observe view’s panel.'],
      [() => ui().setSidePanel('agent'), 'Closed the chat.'],
    ]
    for (const [ask, sentence] of pages) {
      ask()
      await settled()
      expect([escCloses(), said()]).toEqual(['page', [sentence]])
      await settled()
      expect(page()).toBeNull()
    }
  })

  it('says a tool that was let go by the Select tool’s own title, one sentence for every tool; the way out by the name of the shape whose diagram was open; and the layers that stand again, set aside or cut', async () => {
    const selectTitle = getCommand('tool.select')!.title
    expect(selectTitle).toMatch(/^[A-Z][a-z]+ tool$/)
    escLetGo('tool', doc())
    expect(said()).toEqual([`Back to the ${selectTitle}.`])
    // Inside the diagram of the shape "Client": the document as it stood before the way out names it.
    select(['a'])
    runCommand('diagram.open')
    await vi.waitFor(() => expect(ui().diagramTransition).toBeNull())
    const inside = doc()
    runCommand('diagram.close')
    await vi.waitFor(() => expect(ui().diagramTransition).toBeNull())
    said()
    escLetGo('out', inside)
    expect(said()).toEqual(['Out of Client.'])
    // On the whole drawing there is no way out to name.
    escLetGo('out', doc())
    expect(said()).toEqual([])
    escLetGo('aside', doc())
    expect(said()).toEqual(['Showing every layer again.'])
    escLetGo('cut', doc())
    expect(said()).toEqual(['Showing every layer again.'])
  })

  it('says that every layer shows again only where none that the person hid in this window stays hidden: where one stays it says what came back, which layer stays and the way back', () => {
    const says = (what: 'aside' | 'cut'): string[] => {
      escLetGo(what, doc())
      return said()
    }
    hideLayersAsPerson(['mid'])
    expect(says('aside')).toEqual(['Showing what an agent hid again. The layer Mid, which you hid here, stays hidden: Show everything (Alt+Shift+Q) brings it back.'])
    expect(says('cut')).toEqual(['Showing the layers above again. The layer Mid, which you hid here, stays hidden: Show everything (Alt+Shift+Q) brings it back.'])
    hideLayersAsPerson(['top'])
    expect(says('aside')).toEqual(['Showing what an agent hid again. The layers Mid and Top, which you hid here, stay hidden: Show everything (Alt+Shift+Q) brings them back.'])
    // A layer that an agent hid is not the person's: it is not said to stay.
    ui().setLayersAside(['top'])
    expect(says('cut')).toEqual(['Showing every layer again.'])
    ui().setLayersAside([])
    expect([says('aside'), says('cut')]).toEqual([['Showing every layer again.'], ['Showing every layer again.']])
  })

  it('says it at the press itself: Escape brings back what an agent hid beside a layer that the person hid, and the sentence is of what stands then', () => {
    hideLayersAsPerson(['mid'])
    setLayersAside(['top'])
    said()
    expect(runCommand('tool.cancel')).toBe(true)
    expect(ui().asideLayerIds).toEqual(['mid'])
    expect(said()).toEqual(['Showing what an agent hid again. The layer Mid, which you hid here, stays hidden: Show everything (Alt+Shift+Q) brings it back.'])
    // With no layer of the person's hidden, the same press says that every layer shows again.
    ui().setLayersAside([])
    setLayersAside(['top'])
    said()
    expect(runCommand('tool.cancel')).toBe(true)
    expect([ui().asideLayerIds, said()]).toEqual([[], ['Showing every layer again.']])
  })

  it('says nothing new for the rungs whose sentence is the command’s own or that are silent: the shape in hand, a drag, adding to the selection, the selection and “show only”', () => {
    said()
    for (const what of ['held', 'gesture', 'adding', 'selection', 'shown'] as const) escLetGo(what, doc())
    expect(said()).toEqual([])
  })

  it('closes and says nothing where the place line does not speak: a line that failed, and a dialog that is open', async () => {
    ui().setDock({ open: true })
    ui().togglePanel('layers')
    await settled()
    said()
    placeLineFailed()
    expect([escCloses(), panelOpen()]).toEqual(['panel', false])
    escLetGo('tool', doc())
    lineStandsAgain('place')
    useUI.setState({ dialog: 'shortcuts' })
    expect([escCloses(), page()]).toEqual(['page', null])
    useUI.setState({ dialog: null })
    expect(said()).toEqual([])
  })
})
