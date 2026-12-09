// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shownAsWorkspaceHas } from '../../docTabs/words'
import { serializeDocument } from '../../model/validate'
import { initPersistence, openFromText, reopenPrevious, shutdownPersistence, startNewDocument } from '../../persistence'
import { noteWorkspaceLeft } from '../../persistence/opened'
import { removeRecent } from '../../persistence/recent'
import { openRecentRow, recentRows, reopenPreviousFromWorkspace } from '../../persistence/recentList'
import { diagram, edit, fillStorage, labels, openDocument, recordToasts, visit } from '../../persistence/testing/app'
import { openDiagramOfWorkspace } from '../../remote/openDiagram'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../../remote/sync'
import { aMoment, diagramAt, leavesOut, link, listed, THE_SAVE, thingsSettle, workspace } from '../../remote/testkit'
import { useDoc } from '../../store/docStore'
import { saveToWorkspace } from '../agent/workspace'
import { inNewTab } from './openTabs'
import { freshTabs, useDocTabs } from './store'
import { bringToFront } from './swap'

/**
 * A drawing that was saved into the workspace and then left for another, with work in its tab that the workspace
 * was never sent, comes back by a door of the workspace (its row of File, Recent diagrams; the diagram by its
 * id): the real tabs, the real link, the browser's real keeping and the chat's real save, over a workspace of the
 * test's own. The tab's version is laid over the file's only where the file holds nothing that the tab does not
 * hold as a step of its own history.
 */

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

type Server = ReturnType<typeof workspace>
let toasts: ReturnType<typeof recordToasts>

const EXAMPLE = 'welcome-example'
const LATER = 'Drawn after the chat’s key'
const OTHER = 'The other hand’s work'
const NOT_SAVED = 'Welcome example / not saved · just now'

/** A tab at the app's own address, on a first visit: the first-run example is on the stage, in the one tab. */
function ownTab(): void {
  visit()
  initPersistence()
  useDocTabs.setState(freshTabs())
  toasts = recordToasts()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 10, 24, 12, 0, 0))
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  disconnectFromWorkspace()
  noteWorkspaceLeft()
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** The tabs as they stand: the one in front by its name and a star, each one behind with what it keeps. */
function tabs(): string[] {
  const { strip, kept } = useDocTabs.getState()
  return strip.tabs.map((tab) => {
    if (tab.key === strip.front) return `${openDocument().name}*`
    const behind = kept[tab.key]
    return `${behind.doc.name} [${labels(behind.doc).join(', ')}] place=${behind.workspace} changes=${behind.dirty}`
  })
}

/** Another hand (an agent, a second window, a program) writes into the file of the workspace. */
function otherHandWrites(server: Server, place = EXAMPLE): void {
  const file = server.holds(place)!
  server.change(place, { ...file, nodes: { ...file.nodes, n_api: { ...file.nodes.n_api, label: OTHER } } })
}

/** The answers of the workspace that a test holds back while the person works on: the save's, or the saved diagram's. */
const HELD = [
  ['the saved diagram', diagramAt(EXAMPLE)],
  ['the save itself', THE_SAVE],
] as const

/** The doors of the workspace that bring the saved drawing back. */
const DOORS: ReadonlyArray<readonly [string, () => Promise<unknown>]> = [
  ['its row “workspace” of File, Recent diagrams', () => inNewTab(() => openRecentRow(recentRows().find((row) => row.opens?.from === 'workspace')!, openWorkspaceDiagram))],
  ['the diagram by its id', () => openDiagramOfWorkspace(EXAMPLE)],
]

/** The row "not saved" of the saved drawing is taken: the person's own version, as this browser keeps it. */
const takeTheRowNotSaved = (): Promise<void> => inNewTab(() => openRecentRow(recentRows().find((row) => row.unsaved === true && row.name === 'Welcome example')!, openWorkspaceDiagram))

/**
 * The chat's key on the first-run example; `work` done while an answer of the workspace is held back; a new
 * diagram before that answer; then the answer. The saved drawing waits in a tab behind with that work, which the
 * workspace was never sent.
 */
async function leftWithLaterWork(held: string = diagramAt(EXAMPLE), work: () => void = () => void edit(LATER)): Promise<Server> {
  const server = workspace()
  ownTab()
  server.heldBack(held)
  const saved = saveToWorkspace()
  await aMoment()
  work()
  startNewDocument()
  await aMoment()
  await server.answers(held)
  expect(await saved).toBe(EXAMPLE)
  await thingsSettle()
  expect(listed().toSorted()).toEqual([NOT_SAVED, 'Welcome example / workspace · just now'])
  toasts.clear()
  return server
}

describe('a saved drawing that was left with work in its tab that was done after the chat’s key', () => {
  it('keeps that tab this browser’s own, with its mark of changes: the workspace holds the drawing as it was sent, not as the tab has it', async () => {
    await leftWithLaterWork()
    expect(tabs()).toEqual([`Welcome example [API, Orders, ${LATER}] place=null changes=true`, 'Untitled diagram*'])
  })
})

describe('a saved drawing that comes back by a door of the workspace, where its tab holds work done after the chat’s key and another hand wrote into its file meanwhile', () => {
  for (const [answer, held] of HELD) {
    it.each(DOORS)(`is shown as the workspace has it: the other hand’s work stays in the file, nothing is written into it, and one sentence says where the person’s own version is (held back: ${answer}; the door: %s)`, async (_door, take) => {
      const server = await leftWithLaterWork(held)
      otherHandWrites(server)
      await take()
      await aMoment()
      expect(labels()).toEqual([OTHER, 'Orders'])
      expect(link()).toBe(`${EXAMPLE} saved`)
      await thingsSettle()
      expect(labels(server.holds(EXAMPLE))).toEqual([OTHER, 'Orders'])
      expect([server.written, server.refused]).toEqual([[], []])
      expect(toasts.messages()).toEqual([shownAsWorkspaceHas('Welcome example')])
      expect(listed()).toContain(NOT_SAVED)
    })
  }

  it('and the row “not saved” that the sentence names brings the person’s own version back as this browser’s: it is written into no file', async () => {
    const server = await leftWithLaterWork()
    otherHandWrites(server)
    await DOORS[0][1]()
    await thingsSettle()
    await takeTheRowNotSaved()
    await thingsSettle()
    expect(labels()).toEqual(['API', 'Orders', LATER])
    expect(link()).toBe('null idle')
    expect(labels(server.holds(EXAMPLE))).toEqual([OTHER, 'Orders'])
    expect(server.written).toEqual([])
  })

  it('puts the tab’s own version on the list of recent diagrams first where this browser kept no copy of it: the row that the sentence names is there, and brings it back', async () => {
    const server = await leftWithLaterWork()
    otherHandWrites(server)
    // The list lost its copy (another browser tab's opening made it make way): the tab's own is the only one.
    removeRecent(useDocTabs.getState().kept[useDocTabs.getState().strip.tabs[0].key].doc.id)
    expect(listed()).not.toContain(NOT_SAVED)
    await DOORS[0][1]()
    await thingsSettle()
    expect(toasts.messages()).toEqual([shownAsWorkspaceHas('Welcome example')])
    expect(listed()).toContain(NOT_SAVED)
    await takeTheRowNotSaved()
    expect(labels()).toEqual(['API', 'Orders', LATER])
  })

  it('and where this browser has no room left for that version, it is on the list for as long as the window is open, which is said as of any drawing that is kept so', async () => {
    const server = await leftWithLaterWork()
    otherHandWrites(server)
    removeRecent(useDocTabs.getState().kept[useDocTabs.getState().strip.tabs[0].key].doc.id)
    fillStorage()
    await DOORS[0][1]()
    await thingsSettle()
    expect(toasts.matching(/no room left to keep "Welcome example" once this window is closed/)).toHaveLength(1)
    expect(toasts.messages()).toContain(shownAsWorkspaceHas('Welcome example'))
    expect(listed()).toContain('Welcome example / not saved, this tab only · just now')
  })
})

describe('a saved drawing that comes back by a door of the workspace, where its tab holds work done after the chat’s key and nobody else wrote into its file', () => {
  it.each(DOORS)('has that work on the stage with its Undo step, and in the file after the next save: nothing is said (the door: %s)', async (_door, take) => {
    const server = await leftWithLaterWork()
    await take()
    await aMoment()
    expect(labels()).toEqual(['API', 'Orders', LATER])
    expect(useDoc.getState().past).toHaveLength(1)
    await thingsSettle()
    expect(labels(server.holds(EXAMPLE))).toEqual(['API', 'Orders', LATER])
    expect([server.written, server.refused]).toEqual([[EXAMPLE], []])
    expect(link()).toBe(`${EXAMPLE} saved`)
    expect(toasts.messages()).toEqual([])
  })

  it('has it likewise where that work was a step back: the stage is as Undo left it, with its Redo step, and the file has that after the next save', async () => {
    const BEFORE = 'Drawn before the chat’s key'
    const server = workspace()
    ownTab()
    edit(BEFORE)
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    useDoc.getState().undo()
    startNewDocument()
    await server.answers(diagramAt(EXAMPLE))
    await saved
    expect(labels(server.holds(EXAMPLE))).toContain(BEFORE)
    toasts.clear()
    await DOORS[0][1]()
    await aMoment()
    expect(labels()).toEqual(['API', 'Orders'])
    expect(useDoc.getState().future).toHaveLength(1)
    await thingsSettle()
    expect(labels(server.holds(EXAMPLE))).toEqual(['API', 'Orders'])
    expect(toasts.messages()).toEqual([])
  })
})

describe('a diagram of the workspace that is opened by its id while a tab behind holds the same document as a drawing of this browser (its file, opened from the disk)', () => {
  /** The workspace's own file of "alpha" is opened from the disk, `changed` or not, and left for a new diagram in a tab beside it; another hand then writes into the workspace's file. */
  async function fileFromTheDiskBehind(changed: boolean): Promise<Server> {
    const server = workspace({ alpha: diagram('alpha line') })
    ownTab()
    await inNewTab(() => openFromText(serializeDocument(server.holds('alpha')!)))
    if (changed) edit(LATER)
    await inNewTab(() => startNewDocument())
    await aMoment()
    otherHandWrites(server, 'alpha')
    toasts.clear()
    return server
  }

  it('is shown as the workspace has it, with the sentence, where the tab held a change: the other hand’s work is not written over', async () => {
    const server = await fileFromTheDiskBehind(true)
    expect(await openDiagramOfWorkspace('alpha')).toBe(true)
    await thingsSettle()
    expect(labels()).toEqual([OTHER, 'Orders'])
    expect(labels(server.holds('alpha'))).toEqual([OTHER, 'Orders'])
    expect(server.written).toEqual([])
    expect(toasts.messages()).toEqual([shownAsWorkspaceHas('alpha line')])
  })

  it('is shown as the workspace has it and nothing is said where the tab held no change: its drawing can be had again from its file', async () => {
    const server = await fileFromTheDiskBehind(false)
    expect(await openDiagramOfWorkspace('alpha')).toBe(true)
    await thingsSettle()
    expect(labels()).toEqual([OTHER, 'Orders'])
    expect(server.written).toEqual([])
    expect(toasts.messages()).toEqual([])
  })
})

describe('a drawing that the chat’s key saved and that was left before the workspace answered, where the workspace’s reader left something out of what it was sent', () => {
  const LEFT_OUT = 'Left out by the reader'
  const TAIL = 'the end of a long name'
  /** What the reader left out, by what the person drew and what tells it: a shape of its own reader's, or the end of a name that the server's own reader shortens. */
  const REPAIRS: ReadonlyArray<readonly [string, { drawn: string; mark: string; reader?: Server['reader'] }]> = [
    ['a shape', { drawn: LEFT_OUT, mark: LEFT_OUT, reader: leavesOut(LEFT_OUT) }],
    ['the end of a name of more than 10,000 characters, by the server’s own reader', { drawn: 'x'.repeat(10_000) + TAIL, mark: TAIL }],
  ]

  /** Whether a shape of the drawing has `mark` in its name: what the reader left out is there. */
  const has = (mark: string, doc = openDocument()): boolean => labels(doc).some((label) => label.includes(mark))

  /** The chat's key on the example with a shape of the person's own, and a new diagram before the workspace hands the saved drawing out. */
  async function savedAndLeft(drawn: string, reader?: Server['reader']): Promise<Server> {
    const server = workspace()
    if (reader) server.reader = reader
    ownTab()
    edit(drawn)
    server.heldBack(diagramAt(EXAMPLE))
    const saved = saveToWorkspace()
    await aMoment()
    startNewDocument()
    await aMoment()
    await server.answers(diagramAt(EXAMPLE))
    expect(await saved).toBe(EXAMPLE)
    await thingsSettle()
    toasts.clear()
    return server
  }

  it.each(REPAIRS)('stays this browser’s own with what the file does not hold: its tab keeps its mark of changes and is told no place, and its row “not saved” stands beside the row “workspace” (left out: %s)', async (_what, { drawn, mark, reader }) => {
    const server = await savedAndLeft(drawn, reader)
    expect(has(mark, server.holds(EXAMPLE))).toBe(false)
    expect(tabs()[0]).toMatch(/ place=null changes=true$/)
    expect(listed().toSorted()).toEqual([NOT_SAVED, 'Welcome example / workspace · just now'])
  })

  it.each(REPAIRS)('comes back whole by its tab, as this browser’s own (left out: %s)', async (_what, { drawn, mark, reader }) => {
    await savedAndLeft(drawn, reader)
    expect(await bringToFront(useDocTabs.getState().strip.tabs[0].key)).toBe(true)
    await thingsSettle()
    expect(has(mark)).toBe(true)
    expect(link()).toBe('null idle')
  })

  it.each(REPAIRS)('comes back whole by “Reopen previous diagram”, as this browser’s own, and that is said (left out: %s)', async (_what, { drawn, mark, reader }) => {
    await savedAndLeft(drawn, reader)
    // As the command does it (src/commands/defs/file.ts).
    void (reopenPreviousFromWorkspace(openWorkspaceDiagram) || reopenPrevious())
    await thingsSettle()
    expect(has(mark)).toBe(true)
    expect(link()).toBe('null idle')
    // One sentence, which says of a name that is too long what this browser's own reader made of the copy it kept.
    expect(toasts.messages()).toHaveLength(1)
    expect(toasts.messages()[0]).toMatch(/^Reopened "Welcome example"\./)
  })

  it('by its row “workspace”, where the file holds the drawing as it was before the shape that the reader left out: the shape goes to the file again, the reader’s sentence is said, and one Undo brings the shape back', async () => {
    await savedAndLeft(LEFT_OUT, leavesOut(LEFT_OUT))
    await DOORS[0][1]()
    await thingsSettle()
    expect(toasts.matching(/1 problem was repaired/)).toHaveLength(1)
    expect(has(LEFT_OUT)).toBe(false)
    useDoc.getState().undo()
    expect(has(LEFT_OUT)).toBe(true)
  })

  it('by its row “workspace”, where the file holds a name that the reader shortened: the drawing is shown as the workspace has it, with the sentence, and the row “not saved” brings the person’s version as this browser’s own reader reads it, which says that the name is too long', async () => {
    await savedAndLeft('x'.repeat(10_000) + TAIL)
    await DOORS[0][1]()
    await thingsSettle()
    expect(toasts.messages()).toEqual([shownAsWorkspaceHas('Welcome example')])
    expect(has(TAIL)).toBe(false)
    await takeTheRowNotSaved()
    expect(link()).toBe('null idle')
    expect(toasts.matching(/"label" was too long, shortened to 10,000 characters/)).toHaveLength(1)
  })

  it('is the workspace’s own as before where the reader left nothing out: its tab is told its place and wears no mark of changes, and its one row says “workspace”', async () => {
    await savedAndLeft('Mine')
    expect(tabs()).toEqual([`Welcome example [API, Orders, Mine] place=${EXAMPLE} changes=false`, 'Untitled diagram*'])
    expect(listed()).toEqual(['Welcome example / workspace · just now'])
  })

  it('and the row of the open tabs that this browser keeps names that place for the tab', async () => {
    await savedAndLeft('Mine')
    const saved = useDocTabs.getState().kept[useDocTabs.getState().strip.tabs[0].key].doc.id
    expect(JSON.parse(localStorage.getItem('superglass.docTabs')!)).toMatchObject({ workspace: { [saved]: EXAMPLE } })
  })
})
