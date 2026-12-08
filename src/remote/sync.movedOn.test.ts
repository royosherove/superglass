// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serializeDocument } from '../model/validate'
import { initPersistence, openFromText, reopenPrevious, shutdownPersistence, startNewDocument } from '../persistence'
import { noteWorkspaceLeft } from '../persistence/opened'
import { reopenPreviousFromWorkspace } from '../persistence/recentList'
import { autosaved, diagram, edit, labels, openDocument, recordToasts, visit } from '../persistence/testing/app'
import { useDoc } from '../store/docStore'
import { flagsOf, useFlags } from '../store/flags'
import { useUI } from '../store/uiStore'
import { agent } from '../ui/agent/agent'
import { saveToWorkspace } from '../ui/agent/workspace'
import { openDiagramOfWorkspace } from './openDiagram'
import { connectToWorkspace, disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { aMoment, diagramAt, leavesOut, link, listed, THE_SAVE, thingsSettle, workspace } from './testkit'

/**
 * What the answer to an open does where the person went on while the workspace took its time: the real link, the
 * browser's real keeping and the chat's real save, over a workspace of the test's own that answers when the test
 * says so. An answer is given the stage only while its ask stands: no open was asked after it, and the stage
 * still holds the drawing that it was asked on.
 */

vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())

let toasts: ReturnType<typeof recordToasts>
/** The app's chat as it is before anybody has opened it. */
const chatUntouched = agent.store.getState()

/** A tab at the app's own address, on a first visit: the first-run example is on the stage, and the browser keeps it. */
function ownTab(search = ''): void {
  visit(search)
  initPersistence()
  toasts = recordToasts()
}

beforeEach(() => {
  useFlags.setState({ runs: {} })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 10, 24, 12, 0, 0))
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  useUI.setState({ editing: null })
  agent.store.setState(chatUntouched, true)
  disconnectFromWorkspace()
  noteWorkspaceLeft()
  shutdownPersistence()
  toasts.stop()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const doc = (): string | null => new URLSearchParams(window.location.search).get('doc')

const EXAMPLE = 'welcome-example'
const NEW_AND_KEPT = 'Started a new diagram. The previous one is kept: File, Reopen previous.'

/**
 * The new drawing stands with what was drawn into it, the browser keeps it, and the tab is linked to nothing.
 *
 * @param example how the list of recent diagrams says the example that left the stage
 */
async function expectTheNewDrawingStands(server: ReturnType<typeof workspace>, example = 'in this browser'): Promise<void> {
  expect(openDocument().name).toBe('Untitled diagram')
  expect(labels()).toEqual(['Drawn into the new drawing'])
  expect(useDoc.getState().past).toHaveLength(1)
  expect(link()).toBe('null idle')
  expect(doc()).toBeNull()
  await thingsSettle()
  expect(labels(autosaved() ?? undefined)).toEqual(['Drawn into the new drawing'])
  expect(listed()).toEqual(['Untitled diagram / not saved · open now', `Welcome example / ${example} · just now`])
  expect(server.written).toEqual([])
  expect(toasts.messages()).toEqual([NEW_AND_KEPT])
}

describe('the answer to the open that follows the chat’s save of a drawing', () => {
  it('links the tab to the saved drawing where it stands, as before, when the person waited for it', async () => {
    const server = workspace()
    ownTab()
    const onStage = openDocument()
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    expect(link()).toBe(`${EXAMPLE} loading`)
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    expect(openDocument()).toBe(onStage)
    expect(link()).toBe(`${EXAMPLE} saved`)
    expect(doc()).toBe(EXAMPLE)
    await thingsSettle()
    expect(server.written).toEqual([])
    expect(toasts.messages()).toEqual([])
  })

  it('does not take the stage from a new diagram that was started while it was on its way: the new drawing stands whole, the tab is linked to nothing, and nothing of it is sent to the saved diagram’s file', async () => {
    const server = workspace()
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    startNewDocument()
    edit('Drawn into the new drawing')
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    await expectTheNewDrawingStands(server, 'workspace')
  })

  it('is the workspace’s own all the same: "Reopen previous diagram" brings the saved drawing back from the workspace, linked, and it is saved no second time', async () => {
    const server = workspace()
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    startNewDocument()
    await server.answers(diagramAt(EXAMPLE))
    await saved
    expect(reopenPreviousFromWorkspace(openWorkspaceDiagram)).toBe(true)
    await aMoment()
    expect(openDocument().name).toBe('Welcome example')
    expect(link()).toBe(`${EXAMPLE} saved`)
    expect(doc()).toBe(EXAMPLE)
    expect(listed()[0]).toBe('Welcome example / workspace · open now')
    await thingsSettle()
    expect(server.made).toEqual([EXAMPLE])
    expect(server.written).toEqual([])
  })

  it('is listed as the workspace’s own with the work it was saved with: its copy in the browser is no work that was never saved, and is no second row', async () => {
    const server = workspace()
    ownTab()
    edit('Mine before the chat’s key')
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    startNewDocument()
    expect(listed()).toContain('Welcome example / not saved · just now')
    await server.answers(diagramAt(EXAMPLE))
    await saved
    expect(listed().filter((row) => row.startsWith('Welcome example'))).toEqual(['Welcome example / workspace · just now'])
  })

  it('does not take it either from a new diagram that was started while the save itself was on its way, before the open was asked', async () => {
    const server = workspace()
    ownTab()
    server.heldBack(THE_SAVE)
    const saved = saveToWorkspace()
    await aMoment()
    startNewDocument()
    edit('Drawn into the new drawing')
    await server.answers(THE_SAVE)
    expect(await saved).toBe(EXAMPLE)
    // The workspace is not asked for a diagram that the person has left already.
    expect(server.asked).not.toContain(diagramAt(EXAMPLE))
    await expectTheNewDrawingStands(server, 'workspace')
  })

  it('does not link the tab to a copy of the saved drawing that came back by the browser’s own road before the answer: the open was let go as the person went on, and the copy stands as the browser’s own', async () => {
    const server = workspace()
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    startNewDocument()
    reopenPrevious()
    const onStage = openDocument()
    expect(onStage.name).toBe('Welcome example')
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    expect(openDocument()).toBe(onStage)
    expect(link()).toBe('null idle')
    expect(doc()).toBeNull()
    await thingsSettle()
    expect(server.written).toEqual([])
  })

  it('does not take the stage from another drawing that was opened while it was on its way', async () => {
    const server = workspace()
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    openFromText(serializeDocument(diagram('From a file')))
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    expect(openDocument().name).toBe('From a file')
    expect(link()).toBe('null idle')
    expect(doc()).toBeNull()
    await thingsSettle()
    expect(autosaved()?.name).toBe('From a file')
    expect(server.written).toEqual([])
    expect(toasts.messages()).toEqual(['Opened "From a file".'])
  })

  it('does not take it either from a new diagram that was started while the answer waited for the person’s hand: a name was being typed on the stage as the answer came', async () => {
    const server = workspace()
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    useUI.setState({ editing: { type: 'node', id: 'n_api' } })
    await server.answers(diagramAt(EXAMPLE))
    startNewDocument()
    edit('Drawn into the new drawing')
    useUI.setState({ editing: null })
    await vi.advanceTimersByTimeAsync(200)
    expect(await saved).toBe(EXAMPLE)
    await expectTheNewDrawingStands(server, 'workspace')
  })
})

describe('the moment after the person has gone on to a new diagram, with the workspace’s answer still on its way', () => {
  /** The app's own chat saves the drawing on the stage, and a new diagram is started while the answer to the open that follows is held. */
  async function goneOnWhileTheChatSaves(): Promise<ReturnType<typeof workspace>> {
    const server = workspace()
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    void agent.save()
    await aMoment()
    startNewDocument()
    await aMoment()
    return server
  }

  it('finds the tab linked to nothing and the chat with no save on its way: the save has ended, and the app has said where the drawing was saved', async () => {
    await goneOnWhileTheChatSaves()
    expect(link()).toBe('null idle')
    expect(agent.store.getState()).toMatchObject({ saving: false, saveError: null })
    expect(toasts.messages()).toEqual([NEW_AND_KEPT, 'Saved to the workspace as “welcome-example”.'])
  })

  it('sends a message of that moment to no chat of the saved diagram: the drawing on the stage has none, and the server is asked nothing', async () => {
    const server = await goneOnWhileTheChatSaves()
    const before = server.asked.length
    await agent.send('Said in the moment after the new diagram')
    await aMoment()
    expect(agent.store.getState().chats[EXAMPLE]?.turns ?? []).toEqual([])
    expect(server.asked.slice(before)).toEqual([])
  })
})

describe('what the person does to the saved drawing while the workspace has not answered yet', () => {
  const DRAWN = 'Drawn while the answer was on its way'

  it.each([
    ['the save itself', THE_SAVE],
    ['the open that follows the save', diagramAt(EXAMPLE)],
  ])('stays on the stage with its Undo step when the answer to %s comes, and is in the file after the next save: nothing is said', async (_which, request) => {
    const server = workspace()
    ownTab()
    server.heldBack(request)
    const saved = saveToWorkspace()
    await aMoment()
    edit(DRAWN)
    const onStage = openDocument()
    await server.answers(request)
    expect(await saved).toBe(EXAMPLE)
    expect(openDocument()).toBe(onStage)
    expect(useDoc.getState().past).toHaveLength(1)
    expect(link()).toBe(`${EXAMPLE} unsaved`)
    expect(labels(server.holds(EXAMPLE))).not.toContain(DRAWN)
    await thingsSettle()
    expect(labels(server.holds(EXAMPLE))).toContain(DRAWN)
    expect(server.written).toEqual([EXAMPLE])
    expect(link()).toBe(`${EXAMPLE} saved`)
    expect(openDocument()).toBe(onStage)
    expect(toasts.messages()).toEqual([])
  })

  it('goes out the same way where it is a step back: the stage stays as Undo left it, with its Redo step, and the file has that after the next save', async () => {
    const server = workspace()
    ownTab()
    edit('Drawn before the chat’s key')
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    useDoc.getState().undo()
    const onStage = openDocument()
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    expect(openDocument()).toBe(onStage)
    expect(useDoc.getState().future).toHaveLength(1)
    await thingsSettle()
    expect(labels(server.holds(EXAMPLE))).not.toContain('Drawn before the chat’s key')
    expect(openDocument()).toBe(onStage)
    expect(link()).toBe(`${EXAMPLE} saved`)
  })

  it('goes on top of the file’s version where somebody else wrote into the file meanwhile: both are on the stage and in the file after the next save, one Undo takes back the person’s own alone, and the other’s change is among the flags', async () => {
    const server = workspace()
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    edit(DRAWN)
    const sent = server.holds(EXAMPLE)!
    server.change(EXAMPLE, { ...sent, nodes: { ...sent.nodes, n_api: { ...sent.nodes.n_api, label: 'The agent’s work' } } })
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    expect(labels()).toEqual(expect.arrayContaining(['The agent’s work', DRAWN]))
    expect(flagsOf(openDocument().id).map((flag) => `${flag.changed.how} ${flag.changed.name} ${flag.by ?? 'nobody named'}`)).toEqual(['changed The agent’s work nobody named'])
    await thingsSettle()
    expect(labels(server.holds(EXAMPLE))).toEqual(expect.arrayContaining(['The agent’s work', DRAWN]))
    expect(link()).toBe(`${EXAMPLE} saved`)
    useDoc.getState().undo()
    expect(labels()).toContain('The agent’s work')
    expect(labels()).not.toContain(DRAWN)
  })
})

describe('what the person draws in a diagram inside a shape that they went into, or came out of, while the workspace has not answered yet', () => {
  it.each([
    ['went into the diagram inside a shape', true],
    ['came out of the diagram inside a shape', false],
  ])('is carried over onto the file’s version where somebody else wrote into the file meanwhile (the person %s after the chat’s key): both are on the stage, and in the file after the next save', async (_way, enters) => {
    const server = workspace()
    ownTab()
    useDoc.getState().createSubDiagram('n_api')
    if (!enters) expect(useDoc.getState().enterDiagram('n_api')).toBe(true)
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    if (enters) expect(useDoc.getState().enterDiagram('n_api')).toBe(true)
    else useDoc.getState().exitDiagram()
    edit('Drawn after the key')
    const sent = server.holds(EXAMPLE)!
    server.change(EXAMPLE, { ...sent, nodes: { ...sent.nodes, n_db: { ...sent.nodes.n_db, label: 'The agent’s work' } } })
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    expect(labels()).toContain('Drawn after the key')
    expect(link()).toBe(`${EXAMPLE} unsaved`)
    await thingsSettle()
    const file = serializeDocument(server.holds(EXAMPLE)!)
    expect(file).toContain('Drawn after the key')
    expect(file).toContain('The agent’s work')
    expect(link()).toBe(`${EXAMPLE} saved`)
    useDoc.getState().undo()
    expect(labels()).not.toContain('Drawn after the key')
  })
})

describe('the save of a drawing for the chat that the workspace’s reader repaired, where the person waited for the answer', () => {
  it('says the reader’s sentence behind the save’s own word, and no other: a shape that the reader left out is laid among no flags, nobody else is said to have removed it, and one Undo brings it back', async () => {
    const LEFT_OUT = 'Left out by the reader'
    workspace().reader = leavesOut(LEFT_OUT)
    ownTab()
    edit(LEFT_OUT)
    expect(await saveToWorkspace()).toBe(EXAMPLE)
    await thingsSettle()
    expect(labels()).toEqual(['API', 'Orders'])
    expect(link()).toBe(`${EXAMPLE} saved`)
    expect(toasts.messages()).toEqual([`Saved. 1 problem was repaired: shape "${LEFT_OUT}" was removed.`])
    expect(flagsOf(openDocument().id)).toEqual([])
    useDoc.getState().undo()
    expect(labels()).toContain(LEFT_OUT)
  })

  it('says it of a name of more than 10,000 characters, which the server’s own reader shortens, and one Undo brings the whole name back', async () => {
    const LONG = `${'x'.repeat(10_000)} and its end`
    workspace()
    ownTab()
    edit(LONG)
    expect(await saveToWorkspace()).toBe(EXAMPLE)
    await thingsSettle()
    expect(labels()).not.toContain(LONG)
    expect(toasts.messages()).toHaveLength(1)
    expect(toasts.messages()[0]).toMatch(/^Saved\. 1 problem was repaired: Shape "[^"]+": "label" was too long, shortened to 10,000 characters\.$/)
    useDoc.getState().undo()
    expect(labels()).toContain(LONG)
  })
})

describe('a second open that is asked before the first has answered', () => {
  it.each([
    { first: 'alpha', then: 'beta' },
    { first: 'beta', then: 'alpha' },
  ])('gives the stage to the diagram that was asked for last, whichever answers first: here $first, then $then', async ({ first, then }) => {
    const server = workspace({ alpha: diagram('alpha line'), beta: diagram('beta line') })
    ownTab()
    edit('Mine, never saved')
    server.heldBack(diagramAt('alpha'))
    server.heldBack(diagramAt('beta'))
    const alpha = openDiagramOfWorkspace('alpha')
    await aMoment()
    const beta = openDiagramOfWorkspace('beta')
    await aMoment()
    await server.answers(diagramAt(first))
    await server.answers(diagramAt(then))
    expect(await alpha).toBeNull()
    expect(await beta).toBe(true)
    expect(openDocument().name).toBe('beta line')
    expect(link()).toBe('beta saved')
    expect(doc()).toBe('beta')
    await thingsSettle()
    // The drawing that was there is put away once, with its work, which is said once; nothing is said of the diagram that was passed over.
    expect(listed()).toEqual(['beta line / workspace · open now', 'Welcome example / not saved · just now'])
    expect(server.written).toEqual([])
    expect(toasts.messages()).toEqual(['The diagram you were working on is kept: File, Reopen previous.'])
  })

  it('leaves the word of where the tab stands to the open that was asked last: when the first answer comes and is let go, the tab still says that it is opening the second', async () => {
    const server = workspace({ alpha: diagram('alpha line'), beta: diagram('beta line') })
    ownTab()
    server.heldBack(diagramAt('alpha'))
    server.heldBack(diagramAt('beta'))
    const alpha = openWorkspaceDiagram('alpha')
    await aMoment()
    const beta = openWorkspaceDiagram('beta')
    await aMoment()
    await server.answers(diagramAt('alpha'))
    expect(await alpha).toBeNull()
    expect(link()).toBe('beta loading')
    await server.answers(diagramAt('beta'))
    expect(await beta).toBe(true)
  })

  it('leaves it to the later open as well when the first open fails: its failure is said, and the tab still says that it is opening the second', async () => {
    const server = workspace({ beta: diagram('beta line') })
    ownTab()
    server.heldBack(diagramAt('gone'))
    server.heldBack(diagramAt('beta'))
    const gone = openWorkspaceDiagram('gone')
    await aMoment()
    const beta = openWorkspaceDiagram('beta')
    await aMoment()
    await server.answers(diagramAt('gone'))
    expect(await gone).toBe(false)
    expect(link()).toBe('beta loading')
    expect(toasts.messages()).toEqual(['There is no diagram called "gone" in the workspace.'])
    await server.answers(diagramAt('beta'))
    expect(await beta).toBe(true)
  })

  it('lists the drawing that the chat’s key saved as the workspace’s own where its answer came while a later open was on its way and was let go for it', async () => {
    const server = workspace({ alpha: diagram('alpha line') })
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    server.heldBack(diagramAt('alpha'))
    const saved = saveToWorkspace()
    await aMoment()
    const alpha = openWorkspaceDiagram('alpha')
    await aMoment()
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    expect(openDocument().name).toBe('Welcome example')
    expect(listed()).toContain('Welcome example / workspace · just now')
    await server.answers(diagramAt('alpha'))
    expect(await alpha).toBe(true)
  })
})

describe('the watch that an open keeps on the stage while the workspace has not answered', () => {
  /** The chat's key on the example, with the saved drawing's answer held back: every watch of the stage that began meanwhile, each with whether it has ended. */
  async function openWaits(): Promise<{ server: ReturnType<typeof workspace>; watches: Array<{ ended: boolean }>; saved: Promise<string> }> {
    const server = workspace()
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    const watches: Array<{ ended: boolean }> = []
    const subscribe = useDoc.subscribe
    const begun = vi.spyOn(useDoc, 'subscribe').mockImplementation(((listener: Parameters<typeof subscribe>[0]) => {
      const watch = { ended: false }
      watches.push(watch)
      const stop = subscribe(listener)
      return () => {
        watch.ended = true
        stop()
      }
    }) as typeof subscribe)
    const saved = saveToWorkspace()
    await aMoment()
    begun.mockRestore()
    expect(watches).toEqual([{ ended: false }])
    return { server, watches, saved }
  }

  it('ends when the answer comes', async () => {
    const { server, watches, saved } = await openWaits()
    await server.answers(diagramAt(EXAMPLE))
    await saved
    expect(watches).toEqual([{ ended: true }])
  })

  it('ends the moment the person goes on to another drawing, before any answer has come', async () => {
    const { watches } = await openWaits()
    startNewDocument()
    expect(watches).toEqual([{ ended: true }])
  })
})

describe('an open that fails after the answer to the chat’s save was passed over for it', () => {
  const GONE = 'There is no diagram called "gone" in the workspace.'

  /**
   * The chat's key, then a diagram that the workspace no longer has is asked for before the saved drawing is handed
   * out (`meanwhile`: what the person does to the drawing then). The saved drawing's answer comes first and is let
   * go for the later open, which then fails: the person is left on the saved drawing, the tab linked to nothing.
   */
  async function passedOverThenFailed(meanwhile: () => void = () => undefined): Promise<ReturnType<typeof workspace>> {
    const server = workspace()
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    server.heldBack(diagramAt('gone'))
    const saved = saveToWorkspace()
    await aMoment()
    const gone = openWorkspaceDiagram('gone')
    await aMoment()
    meanwhile()
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    await server.answers(diagramAt('gone'))
    expect(await gone).toBe(false)
    expect(openDocument().name).toBe('Welcome example')
    expect(link()).toBe('null idle')
    return server
  }

  it('says behind its failure where the saved drawing is opened from, so that it is not saved a second time: the row’s own opener then links the tab where it stands', async () => {
    const server = await passedOverThenFailed()
    expect(toasts.messages()).toEqual([`${GONE} This drawing is saved in the workspace as “${EXAMPLE}”: its row “workspace” of File, Recent diagrams opens it from there.`])
    expect(await openWorkspaceDiagram(EXAMPLE)).toBe(true)
    expect(link()).toBe(`${EXAMPLE} saved`)
    expect(server.made).toEqual([EXAMPLE])
  })

  it('links the tab to the saved drawing where it stands when the later open failed before the saved drawing was handed out: an open that failed passes nothing over, and the failure alone is said', async () => {
    const server = workspace()
    ownTab()
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    expect(await openWorkspaceDiagram('gone')).toBe(false)
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    expect(link()).toBe(`${EXAMPLE} saved`)
    expect(doc()).toBe(EXAMPLE)
    expect(toasts.messages()).toEqual([GONE])
    expect(server.made).toEqual([EXAMPLE])
  })

  it('still lets go a diagram that was asked for first when the one asked for after it could not be opened: the person was told of the failure, the stage stays theirs, and nothing more is said', async () => {
    const server = workspace({ alpha: diagram('alpha line') })
    ownTab()
    const onStage = openDocument()
    server.heldBack(diagramAt('alpha'))
    const alpha = openWorkspaceDiagram('alpha')
    await aMoment()
    expect(await openWorkspaceDiagram('gone')).toBe(false)
    await server.answers(diagramAt('alpha'))
    expect(await alpha).toBeNull()
    expect(openDocument()).toBe(onStage)
    expect(link()).toBe('null idle')
    expect(toasts.messages()).toEqual([GONE])
  })

  it('says the failure alone where the drawing was changed since it was sent: the workspace does not hold it as it stands', async () => {
    await passedOverThenFailed(() => void edit('Drawn since the chat’s key'))
    expect(toasts.messages()).toEqual([GONE])
  })
})

describe('an open that is passed over by one that never reaches the workspace', () => {
  it('leaves the tab saying where it stands, not that it is opening a diagram: the first answer is let go, and the second open had said nothing', async () => {
    const server = workspace({ alpha: diagram('alpha line'), beta: diagram('beta line') })
    ownTab()
    const onStage = openDocument()
    server.heldBack(diagramAt('alpha'))
    const alpha = openDiagramOfWorkspace('alpha')
    await aMoment()
    server.silent = true
    expect(await openDiagramOfWorkspace('beta')).toBe(false)
    expect(link()).toBe('alpha loading')
    await server.answers(diagramAt('alpha'))
    expect(await alpha).toBeNull()
    expect(openDocument()).toBe(onStage)
    expect(link()).toBe('null idle')
    expect(toasts.messages()).toEqual([])
  })
})

describe('a page that is told to open a workspace diagram by its address', () => {
  it('is linked to that diagram when nobody went on: the ask is made on the drawing that the page’s start laid, and the answer finds it there', async () => {
    const server = workspace({ alpha: diagram('alpha line') })
    ownTab('?doc=alpha')
    server.heldBack(diagramAt('alpha'))
    const connected = connectToWorkspace()
    await aMoment()
    expect(openDocument().name).toBe('Welcome example')
    await server.answers(diagramAt('alpha'))
    await connected
    expect(openDocument().name).toBe('alpha line')
    expect(link()).toBe('alpha saved')
    expect(doc()).toBe('alpha')
    expect(toasts.messages()).toEqual([])
  })

  it('does not take the stage from a new diagram that was started before the workspace answered, and the address names the diagram no more', async () => {
    const server = workspace({ alpha: diagram('alpha line') })
    ownTab('?doc=alpha')
    server.heldBack(diagramAt('alpha'))
    const connected = connectToWorkspace()
    await aMoment()
    startNewDocument()
    edit('Drawn into the new drawing')
    await server.answers(diagramAt('alpha'))
    await connected
    await expectTheNewDrawingStands(server)
  })

  it('does not ask the workspace for that diagram where a new diagram was started while the server was still looked for: the ask was made as the page began, on the drawing that its start laid', async () => {
    const server = workspace({ alpha: diagram('alpha line') })
    ownTab('?doc=alpha')
    server.heldBack('GET /api/health')
    const connected = connectToWorkspace()
    await aMoment()
    startNewDocument()
    edit('Drawn into the new drawing')
    await server.answers('GET /api/health')
    await connected
    expect(server.asked).not.toContain(diagramAt('alpha'))
    await expectTheNewDrawingStands(server)
  })
})
