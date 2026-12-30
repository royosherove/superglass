// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { TECH } from '../../name.mjs'
import { applyOps } from '../../api/ops'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { runCommand } from '../../commands/registry'
import type { ArchDocument, ID } from '../../model/types'
import { clientId } from '../../remote/sync'
import { useRemote } from '../../remote/status'
import { click, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { bakery, noServer, serveWorkspace, town, until } from './insideCopyTestkit'
import type { Workspace } from './insideCopyTestkit'
import { UPDATE_COPY } from './insideCopyWords'
import { UpdateCopyDialog } from './UpdateCopyDialog'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** What the page sent to the operations of the workspace, and who it said it is. */
let sent: Array<{ path: string; ops: unknown; client: string }>
let held: Workspace
/** Whether the copies of this workspace go round to the drawing itself, and what its check notes. */
let ring: string[] | undefined
let notes: unknown[]
let refuses: boolean

const originals = () => ({ itself: 'town', read: new Map([['bakery', { doc: held.bakery! }]]), there: [], ring: () => ring })
const copyId = (): ID => doc().nodes.bread.explodesTo as ID

/** The page on a town whose Bread holds a copy of the bakery, with these operations done to the drawing after that. */
function openTown(...ops: Array<Record<string, unknown>>): void {
  const opened: ArchDocument = applyOps(town(), [{ op: 'insertDiagram', from: 'bakery', shape: 'bread' }], { originals: originals() }).doc
  const diagram = opened.nodes.bread.explodesTo
  resetApp(ops.length === 0 ? opened : applyOps(opened, ops.map((op) => ({ ...op, diagram })), { originals: originals() }).doc)
}

beforeAll(() => {
  prepare()
  registerAllCommands()
})

beforeEach(() => {
  sent = []
  ring = undefined
  notes = []
  refuses = false
  held = { town: town(), bakery: bakery() }
  useWorkspaceNames.setState({ names: undefined })
  serveWorkspace(held)
  useRemote.setState({ state: 'saved' })
  const others = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    if (path.endsWith('/check')) return new Response(JSON.stringify({ notes }))
    if (!path.endsWith('/ops')) return others(input, init)
    const { ops } = JSON.parse(String(init?.body)) as { ops: unknown[] }
    sent.push({ path, ops, client: (init?.headers as Record<string, string>)[`${TECH.header.read[0]}client`] })
    if (refuses) return new Response(JSON.stringify({ error: 'No.' }), { status: 409 })
    return new Response(JSON.stringify({ results: applyOps(doc(), ops, { originals: originals() }).results }))
  })
  openTown()
})

afterEach(() => {
  unmountAll()
  noServer()
  useRemote.setState({ state: 'idle' })
})

const panel = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!
const button = (words: string): HTMLButtonElement | undefined => [...panel().querySelectorAll('button')].find((one) => one.textContent === words)
const tick = (): HTMLInputElement | null => panel().querySelector<HTMLInputElement>('input[type="checkbox"]')
const said = (): string => panel().textContent ?? ''

async function look(): Promise<void> {
  select(['bread'])
  mount(<UpdateCopyDialog />)
  act(() => void runCommand(UPDATE_COPY))
  await until(() => panel() && !said().includes('Reading the original…'))
}

describe('the tick that has a copy follow its original', () => {
  it('is off, and nothing is sent or changed by it before the button is pressed', async () => {
    await look()
    expect([tick()?.checked, tick()?.closest('label')?.textContent]).toEqual([false, 'Keep it up to date by itself from now on'])
    expect(button('Follow the original')).toBeUndefined()
    const before = doc()
    click(tick()!)
    expect(button('Follow the original')).toBeDefined()
    click(tick()!)
    expect(button('Follow the original')).toBeUndefined()
    click(tick()!)
    click(button('Cancel')!)
    expect([ui().dialog, sent, doc() === before]).toEqual([null, [], true])
  })

  it('sends one operation to the workspace, under a name of this tab, and says that the copy follows', async () => {
    await look()
    click(tick()!)
    click(button('Follow the original')!)
    await until(() => ui().dialog === null)
    expect(sent).toEqual([{ path: '/api/diagrams/town/ops', client: `${clientId}.copy`, ops: [{ op: 'updateFromOriginal', diagram: copyId(), live: true }] }])
    expect(toasts().at(-1)).toBe('The copy follows “Bakery” from now on.')
    // The tab takes the change by its stream, and writes nothing of its own.
    expect(undoSteps()).toBe(0)
  })

  it('brings what is new with the same press, and takes the original where that was chosen', async () => {
    openTown({ op: 'updateShape', shape: 'oven', label: 'Old oven' })
    held.bakery = bakery([{ op: 'updateShape', shape: 'oven', label: 'Stone oven' }])
    await look()
    const take = [...panel().querySelectorAll('button, [role="radio"]')].find((one) => one.textContent === 'Take the original')
    click(tick()!)
    expect(said()).toContain('While it has changes made here, it is left alone and does not follow.')
    click(take as HTMLElement)
    expect(said()).not.toContain('While it has changes made here')
    click(button('Bring up to date')!)
    await until(() => ui().dialog === null)
    expect(sent[0].ops).toEqual([{ op: 'updateFromOriginal', diagram: copyId(), live: true, overwrite: true }])
    expect(toasts().at(-1)).toMatch(/^Brought the copy of “Bakery” up to date: 1 shape changed\. .+ The copy follows “Bakery” from now on\.$/)
  })

  it('turned off, ends the following and brings nothing', async () => {
    openTown({ op: 'updateFromOriginal', live: true })
    held.bakery = bakery([{ op: 'updateShape', shape: 'oven', label: 'Stone oven' }])
    await look()
    expect(tick()?.checked).toBe(true)
    click(tick()!)
    expect(said()).toContain('It no longer follows then, and stays as it is.')
    expect(said()).not.toContain('Stone oven')
    click(button('Stop following')!)
    await until(() => ui().dialog === null)
    expect(sent[0].ops).toEqual([{ op: 'updateFromOriginal', diagram: copyId(), live: false }])
    expect(toasts().at(-1)).toBe('The copy no longer follows “Bakery”.')
  })

  it('is off for a copy that the drawing alone says to follow, and can be ticked there', async () => {
    openTown({ op: 'updateFromOriginal', live: true })
    notes = [{ kind: 'copy-not-following', diagram: copyId() }]
    await look()
    await until(() => tick()?.checked === false)
    click(tick()!)
    expect(button('Follow the original')).toBeDefined()
  })

  it('can be turned off where the original is gone', async () => {
    openTown({ op: 'updateFromOriginal', live: true })
    delete held.bakery
    await look()
    expect(said()).toContain('has no diagram “bakery” any more')
    click(tick()!)
    expect(button('Stop following')).toBeDefined()
  })

  it('is not there where the original is gone and the copy does not follow', async () => {
    delete held.bakery
    await look()
    expect(tick()).toBeNull()
  })

  it('is not there in a drawing that is in no workspace', async () => {
    useRemote.setState({ documentId: null })
    await look()
    expect(tick()).toBeNull()
  })
})

describe('what the workspace answers', () => {
  it('says that a copy cannot follow where the diagrams copy each other in a circle', async () => {
    ring = ['bakery', 'town']
    await look()
    click(tick()!)
    click(button('Follow the original')!)
    await until(() => ui().dialog === null)
    expect(toasts().at(-1)).toBe('The copy cannot follow “Bakery”: the diagrams would copy each other in a circle.')
  })

  it('keeps the window and says so where it did not take it', async () => {
    refuses = true
    await look()
    click(tick()!)
    click(button('Follow the original')!)
    await until(() => said().includes('The workspace did not take it. Nothing was changed.'))
    expect([tick(), ui().dialog]).toEqual([null, 'updateCopy'])
  })
})
