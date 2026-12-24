// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { allCommands, getCommand, isEnabled, onCommandsChanged, registerCommands, runCommand, unregisterCommands } from '../commands/registry'
import type { Command } from '../commands/registry'
import { findingsListedAgain } from '../factory/advice'
import { readFactory } from '../factory/engine'
import { MARK_ALL_ID, MARK_ALL_TITLE } from '../factory/words/allIntended'
import { listedAgain } from '../factory/words/runningFindings'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { messageLife, useUI } from '../store/uiStore'
import { savedWithOldKey } from '../testing/olderFileOfAgents'
import { countsListedAgain, openDocumentFromText, showMade } from './documents'
import { initPersistence, openFromFile, PREVIOUS_KEY, reopenPrevious, shutdownPersistence } from './index'
import { repairNote } from './notify'
import { replaceDocument } from './replace'
import { jsonFile, showPage, visit } from './testing/app'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/*
 * The message of an opening that counts the findings listed again offers one command, made for that message: it
 * runs Mark all findings as intended and can run only while the drawing of the message is in front. Every drawing
 * here is made up: a tide station whose gauge feeds an almanac that a printer never gets.
 */

const FILE = 'Tide station.superglass.json'

/** The station: as agents at work, or the same shapes as plain ones in which nothing says how work runs. A new id each time. */
function station(drawn: 'agents' | 'plain' = 'agents'): ArchDocument {
  const doc = createDocument('Tide station')
  doc.factory = { scenarios: [], kinds: [], office: { from: 5, to: 13, weekends: false }, kept: [] }
  const concepts: Record<string, string> = drawn === 'agents' ? { gauge: 'agent', almanac: 'production', printer: 'agent' } : {}
  ;['gauge', 'almanac', 'printer'].forEach((id, place) => {
    doc.nodes[id] = createNode({ id, layerId: doc.groundLayerId, label: id, x: place * 260, ...(id in concepts ? { concept: concepts[id] } : {}) })
  })
  doc.edges.feeds = createEdge({ id: 'feeds', source: 'gauge', target: 'almanac' })
  return doc
}

/** How the part of the window that lists findings counts them. */
const counted = (doc: ArchDocument): number => findingsListedAgain(doc, readFactory(doc))

/** The message that stands last, with the key of what it offers where it bears one. */
const lastSaid = (): { message: string; tone: string; action?: string } => {
  const { id: _id, ...said } = useUI.getState().toasts.at(-1)!
  return said
}

/** The commands that were made for a message. */
const ofMessages = (): Command[] => allCommands().filter((command) => command.hidden === true && command.title === MARK_ALL_TITLE)

/** The command of that id is among the commands and can run. */
const canRun = (id: string | undefined): boolean => {
  const command = id === undefined ? undefined : getCommand(id)
  return command !== undefined && isEnabled(command)
}

/** What stands in for Mark all findings as intended: whether it can run is a switch of the row, and each run is counted. */
let standInCan: boolean
let standInRuns: number
const layStandIn = (): void =>
  registerCommands([{ id: MARK_ALL_ID, title: MARK_ALL_TITLE, group: 'Factory', run: () => void standInRuns++, enabled: () => standInCan }])

/** The three doors of an opening, each given the text of a file; each answers the words that its message begins with. */
const DOORS: Array<[string, (text: string) => Promise<string>]> = [
  ['a picked file', async (text) => (await openFromFile(jsonFile(FILE, text)), `Opened “${FILE}”.`)],
  ['a pasted text', async (text) => (openDocumentFromText(text), 'Opened "Tide station".')],
  [
    'Reopen previous',
    async (text) => {
      localStorage.setItem(PREVIOUS_KEY, text)
      shutdownPersistence()
      initPersistence()
      reopenPrevious()
      return 'Reopened "Tide station".'
    },
  ],
]

/** Opens the drawing as a picked file that an older copy of the app saved, and answers what its message offers. */
async function openOlder(doc: ArchDocument): Promise<string | undefined> {
  await openFromFile(jsonFile(FILE, savedWithOldKey(doc, true)))
  return lastSaid().action
}

const { appMode } = useUI.getState()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  initPersistence()
  useUI.setState({ appMode: 'factory', toasts: [] })
  countsListedAgain(counted)
  standInCan = true
  standInRuns = 0
  layStandIn()
})

afterEach(() => {
  shutdownPersistence()
  unregisterCommands([MARK_ALL_ID])
  useUI.setState({ appMode })
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

describe('the message that counts the findings listed again', () => {
  it.each(DOORS)('of %s offers a hidden command of its own that runs Mark all findings as intended', async (_door, open) => {
    const doc = station()
    const count = counted(doc)
    expect(count).toBeGreaterThanOrEqual(1)
    const begins = await open(savedWithOldKey(doc, true))
    const { message, tone, action } = lastSaid()
    // The words of the message as they were before it offered anything.
    expect(message.replace(/ The (diagram you were working on|one you had open) is kept: File, Reopen previous\.$/, '')).toBe(`${begins} ${listedAgain(count)}`)
    expect(tone).toBe('info')

    const offered = getCommand(action!)!
    expect(offered).toMatchObject({ title: MARK_ALL_TITLE, hidden: true })
    expect([offered.keys, offered.keysElsewhere, offered.keywords]).toEqual([undefined, undefined, undefined])
    expect(action).not.toBe(MARK_ALL_ID)
    expect(action!.startsWith(`${MARK_ALL_ID}.`)).toBe(false)
    expect(action).not.toContain(doc.id)
    expect(ofMessages().map(({ id }) => id)).toEqual([action])

    expect(canRun(action)).toBe(true)
    standInCan = false
    expect(canRun(action)).toBe(false)
    expect(runCommand(action!)).toBe(false)
    standInCan = true
    unregisterCommands([MARK_ALL_ID])
    expect(canRun(action)).toBe(false)
    layStandIn()
    expect(standInRuns).toBe(0)
    expect(runCommand(action!)).toBe(true)
    expect(standInRuns).toBe(1)
  })

  it.each<[string, (doc: ArchDocument) => string, () => void]>([
    ['without the key', (doc) => serializeDocument(doc), () => undefined],
    ['with the key as false', (doc) => savedWithOldKey(doc, false), () => undefined],
    ['with the key as the text true', (doc) => savedWithOldKey(doc, 'true'), () => undefined],
    ['with the key as the number 1', (doc) => savedWithOldKey(doc, 1), () => undefined],
    ['in Basic', (doc) => savedWithOldKey(doc, true), () => useUI.setState({ appMode: 'basic' })],
    ['where the count is nought', (doc) => savedWithOldKey(doc, true), () => countsListedAgain(() => 0)],
    [
      'where the count cannot be made',
      (doc) => savedWithOldKey(doc, true),
      () =>
        countsListedAgain(() => {
          throw new Error('no count')
        }),
    ],
  ])('offers nothing %s: no command is laid and the drawing stands', async (_how, written, arrange) => {
    arrange()
    const before = allCommands().map(({ id }) => id)
    const doc = station()
    await openFromFile(jsonFile(FILE, written(doc)))
    expect(lastSaid()).toEqual({ message: `Opened “${FILE}”.`, tone: 'success' })
    expect(allCommands().map(({ id }) => id)).toEqual(before)
    expect(Object.keys(useDoc.getState().doc.nodes)).toEqual(['gauge', 'almanac', 'printer'])
  })

  it('offers nothing where the same shapes say nothing of how work runs', async () => {
    const before = allCommands().length
    await openFromFile(jsonFile(FILE, savedWithOldKey(station('plain'), true)))
    expect(lastSaid()).toEqual({ message: `Opened “${FILE}”.`, tone: 'success' })
    expect(allCommands()).toHaveLength(before)
  })

  it('says a repair before the count as it did, and offers its command', async () => {
    const doc = station()
    const stored = JSON.parse(savedWithOldKey(doc, true)) as { settings: Record<string, unknown> }
    const text = JSON.stringify({ ...stored, settings: { ...stored.settings, layerSpacing: 99999 } })
    const { repairs, warnings } = parseDocument(text)
    expect(repairs).toBe(1)
    await openFromFile(jsonFile(FILE, text))
    const { message, action } = lastSaid()
    expect(message.startsWith(`Opened “${FILE}”.${repairNote(repairs, warnings)} ${listedAgain(counted(doc))}`)).toBe(true)
    expect(canRun(action)).toBe(true)
  })

  it('leaves the command that a file of another kind offers as it is', () => {
    const before = allCommands().length
    showMade([station()], () => ({ message: 'Made of a chart of the tides.', tone: 'success', action: 'test.otherReading' }))
    expect(lastSaid()).toEqual({ message: 'Made of a chart of the tides.', tone: 'success', action: 'test.otherReading' })
    expect(allCommands()).toHaveLength(before)
  })

  it('stays the twelve seconds of a message that offers, and a message without the count as long as its words ask', async () => {
    await openFromFile(jsonFile(FILE, serializeDocument(station())))
    const plain = lastSaid().message
    vi.advanceTimersByTime(messageLife(plain, 'success') - 1)
    expect(useUI.getState().toasts.map(({ message }) => message)).toEqual([plain])
    vi.advanceTimersByTime(1)
    expect(useUI.getState().toasts).toEqual([])

    await openOlder(station())
    expect(messageLife(lastSaid().message, 'info')).toBeLessThan(12000)
    vi.advanceTimersByTime(11999)
    expect(useUI.getState().toasts).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(useUI.getState().toasts).toEqual([])
  })
})

describe('the command of the message is held to the drawing that the message was said of', () => {
  it('cannot run once a second file with the key is opened, and the commands hold one of a message, not two', async () => {
    const first = await openOlder(station())
    const second = await openOlder(station())
    expect(second).not.toBe(first)
    expect(canRun(first)).toBe(false)
    expect(canRun(second)).toBe(true)
    expect(ofMessages().map(({ id }) => id)).toEqual([second])
  })

  it('holds one command of a message after ten such openings', async () => {
    const offered: Array<string | undefined> = []
    for (let opening = 0; opening < 10; opening++) offered.push(await openOlder(station()))
    expect(new Set(offered).size).toBe(10)
    expect(ofMessages().map(({ id }) => id)).toEqual([offered[9]])
  })

  it('cannot run over a second file without the key, whatever Mark all answers, and can again with its own drawing in front', async () => {
    const doc = station()
    const first = await openOlder(doc)
    await openFromFile(jsonFile('Harbour.superglass.json', serializeDocument(station())))
    expect(lastSaid().action).toBeUndefined()
    expect([standInCan, canRun(MARK_ALL_ID), canRun(first)]).toEqual([true, true, false])
    expect(runCommand(first!)).toBe(false)
    expect(standInRuns).toBe(0)

    replaceDocument(doc)
    expect(canRun(first)).toBe(true)
  })

  it('cannot run while a drawing of another id is laid in front as a tab lays it', async () => {
    const doc = station()
    const first = await openOlder(doc)
    replaceDocument(station())
    expect(canRun(first)).toBe(false)
    replaceDocument(doc)
    expect(canRun(first)).toBe(true)
  })

  it('cannot run after Reopen previous, and can again when its drawing is brought back', async () => {
    const first = await openOlder(station())
    reopenPrevious()
    expect(canRun(first)).toBe(false)
    expect(runCommand(first!)).toBe(false)
    reopenPrevious()
    expect(useDoc.getState().doc.name).toBe('Tide station')
    expect(canRun(first)).toBe(true)
    expect(standInRuns).toBe(0)
  })

  it('stands once with the command that it has where the same file is opened over itself', async () => {
    const text = savedWithOldKey(station(), true)
    await openFromFile(jsonFile(FILE, text))
    const first = lastSaid()
    await openFromFile(jsonFile(FILE, text))
    expect(useUI.getState().toasts.filter(({ message }) => message === first.message)).toHaveLength(1)
    expect(lastSaid()).toEqual(first)
    expect(canRun(first.action)).toBe(true)
    expect(ofMessages()).toHaveLength(1)
  })

  it('offers the command of the second of two files of one name and one count but two ids, and nothing marks the first', async () => {
    const first = await openOlder(station())
    const words = lastSaid().message
    const second = await openOlder(station())
    expect(lastSaid().message).toBe(words)
    expect(useUI.getState().toasts.filter(({ message }) => message === words)).toHaveLength(1)
    expect(second).not.toBe(first)
    expect([canRun(first), canRun(second)]).toEqual([false, true])
  })

  it('can run as before after a change inside the drawing: a shape moved, a diagram inside opened', async () => {
    const first = await openOlder(station())
    const store = useDoc.getState()
    store.updateNode('printer', { position: { x: 900 } })
    expect(store.createSubDiagram('almanac')).not.toBeNull()
    expect(useDoc.getState().enterDiagram('almanac')).toBe(true)
    expect(canRun(first)).toBe(true)
    standInCan = false
    expect(canRun(first)).toBe(false)
  })
})

describe('an opening never fails for the command of its message', () => {
  it('opens with the words alone where the command cannot be laid', async () => {
    const unhear = onCommandsChanged(() => {
      throw new Error('a hearer of the commands fails')
    })
    try {
      const doc = station()
      await expect(openFromFile(jsonFile(FILE, savedWithOldKey(doc, true)))).resolves.not.toThrow()
      expect(lastSaid()).toEqual({ message: `Opened “${FILE}”. ${listedAgain(counted(doc))}`, tone: 'info' })
      expect(Object.keys(useDoc.getState().doc.nodes)).toEqual(['gauge', 'almanac', 'printer'])
    } finally {
      unhear()
    }
  })

  it('opens with a command that cannot run where Mark all findings as intended is not among the commands', async () => {
    unregisterCommands([MARK_ALL_ID])
    const doc = station()
    const offered = await openOlder(doc)
    expect(lastSaid().message).toBe(`Opened “${FILE}”. ${listedAgain(counted(doc))}`)
    expect(getCommand(offered!)).toBeDefined()
    expect(canRun(offered)).toBe(false)
    expect(runCommand(offered!)).toBe(false)
  })
})
