// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs/index'
import { resetApp, ui } from '../../../commands/defs/testkit'
import { keyHint } from '../../../commands/context'
import { getCommand, isEnabled, runCommand } from '../../../commands/registry'
import { canBeMarked } from '../../../factory/advice'
import { MARK_ALL_ID, MARK_ALL_TITLE, markedAllSaid } from '../../../factory/words/allIntended'
import { listedAgain } from '../../../factory/words/runningFindings'
import { createDocument } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { serializeDocument } from '../../../model/validate'
import { openDocumentFromText } from '../../../persistence/documents'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { savedWithOldKey } from '../../../testing/olderFileOfAgents'
import { steppedFindings } from './goTo'
import { findings, useBuild } from './store'
import './index'

/**
 * The message of an opening that counts the findings listed again, in the view as the app has it: the store of
 * files, Build with its commands and its list. The command that the message offers marks every row that the
 * list shows and that can be left as it is, in one step, and only on the drawing that the message was said of.
 * Every drawing here is made up: a canal lock and a quay.
 */

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../../scene/interaction', async () => (await import('../../../commands/defs/standIns')).interactionStandIn())
vi.mock('../../../sim/simStore', () => ({ useSim: { getState: () => ({ playing: false, toggle: vi.fn(), stop: vi.fn(), burst: vi.fn() }) } }))

const store = () => useDoc.getState()

/** Lays a row of shapes into the diagram in front. */
function shapes(row: Array<[id: string, concept: string, label: string]>): void {
  const layerId = store().doc.layers[0].id
  row.forEach(([id, concept, label], at) => store().addNode({ id, concept, label, layerId, x: at * 240, z: 0 }))
}

function line(source: string, target: string, role: 'flow' | 'call'): void {
  store().updateEdge(store().addEdge({ source, target })!, { factory: { role } })
}

/** A blank drawing of that name on the stage, with the part that says how work runs. */
function begin(name: string): void {
  const blank = createDocument(name)
  blank.factory = { scenarios: [], kinds: [], office: { from: 7, to: 15, weekends: false }, kept: [] }
  store().setDocument(blank)
}

/**
 * A canal lock. Barge at the gate hands to Lock keeper, Depth check and Upper basin; Lock keeper calls Spare
 * lantern, which takes no part in a run; Toll ledger stands alone. Inside Lock keeper, Sluice plan hands to
 * Paddle check and nothing leads to Lower pound, which hands to Towpath. Seven findings are about running it:
 * one will not run (the call), three can be left as they are (two checks whose failed work has no way on and,
 * inside, no way in to Lower pound), and three are ideas.
 */
function canalLock(name = 'Canal lock'): ArchDocument {
  begin(name)
  shapes([
    ['barge', 'webhook', 'Barge at the gate'],
    ['keeper', 'ephemeral-agent', 'Lock keeper'],
    ['depth', 'unit-tests', 'Depth check'],
    ['basin', 'production', 'Upper basin'],
    ['lantern', 'monitoring', 'Spare lantern'],
    ['ledger', 'planning', 'Toll ledger'],
  ])
  store().updateNode('lantern', { factory: { role: 'none' } })
  line('barge', 'keeper', 'flow')
  line('keeper', 'depth', 'flow')
  line('depth', 'basin', 'flow')
  line('keeper', 'lantern', 'call')
  store().createSubDiagram('keeper')
  store().enterDiagram('keeper')
  shapes([
    ['sluice', 'planning', 'Sluice plan'],
    ['paddle', 'unit-tests', 'Paddle check'],
    ['pound', 'staging', 'Lower pound'],
    ['towpath', 'production', 'Towpath'],
  ])
  line('sluice', 'paddle', 'flow')
  line('pound', 'towpath', 'flow')
  store().exitDiagram()
  return store().doc
}

/** A quay whose line runs whole, with a list that stands alone: its two findings are both ideas. */
function quay(): ArchDocument {
  begin('Quay')
  shapes([
    ['crane', 'webhook', 'Crane call'],
    ['docker', 'ephemeral-agent', 'Docker'],
    ['shed', 'production', 'Goods shed'],
    ['buoy', 'planning', 'Buoy list'],
  ])
  line('crane', 'docker', 'flow')
  line('docker', 'shed', 'flow')
  return store().doc
}

/** The app as it opens, on a drawing with nothing to save: AI factory in Build, ideas not shown, nothing said. */
function atStart(): void {
  resetApp(createDocument('Before'))
  ui().setAppMode('factory')
  ui().setFactoryView('build')
  useBuild.setState({ showIdeas: false, openFinding: null })
  useUI.setState({ toasts: [] })
}

/** Opens the text as a pasted text is opened, and answers the message of the opening with what it offers. */
function opened(text: string): { message: string; action?: string } {
  openDocumentFromText(text)
  const { message, action } = ui().toasts.at(-1)!
  return { message, action }
}

/** The command of that id is among the commands and can run. */
const canRun = (id: string | undefined): boolean => {
  const command = id === undefined ? undefined : getCommand(id)
  return command !== undefined && isEnabled(command)
}

/** The ids of the rows that the list shows, and of those among them that can be left as they are. */
const shown = (): string[] => steppedFindings().map((row) => row.id)
const canBeLeft = (): string[] => steppedFindings().filter(canBeMarked).map((row) => row.id)
const steps = (): number => store().past.length

/** The texts of the drawings: the lock as an older copy of the app saved it, and as this one does. */
let olderLock: string

beforeAll(() => registerAllCommands())

beforeEach(() => {
  localStorage.clear()
  olderLock = savedWithOldKey(canalLock(), true)
  atStart()
})

describe('the command that the message of an opening offers, in Build', () => {
  it('marks every row that the list shows and that can be left, in one step that one Undo takes back, and then cannot run', () => {
    const { message, action } = opened(olderLock)
    // The message counts every finding about running the drawing, ideas among them; the press marks the rows that the list shows.
    expect(message).toBe(`Opened "Canal lock". ${listedAgain(7)}`)
    expect(getCommand(action!)).toMatchObject({ title: MARK_ALL_TITLE, hidden: true })
    const before = findings().map((row) => row.id)
    expect([shown().length, canBeLeft().length]).toEqual([4, 3])
    expect(canBeLeft().some((id) => id.includes('/'))).toBe(true)
    expect(canRun(action)).toBe(true)

    expect(runCommand(action!)).toBe(true)
    expect([shown().length, canBeLeft().length, steps()]).toEqual([1, 0, 1])
    expect(ui().toasts.at(-1)!.message).toBe(markedAllSaid(3, 1, keyHint('edit.undo')))
    expect(canRun(action)).toBe(false)

    store().undo()
    expect(findings().map((row) => row.id)).toEqual(before)
    expect(canRun(action)).toBe(true)
  })

  it('marks the ideas too while they are shown', () => {
    const { action } = opened(olderLock)
    useBuild.getState().setShowIdeas(true)
    expect(canBeLeft()).toHaveLength(6)
    expect(runCommand(action!)).toBe(true)
    expect([shown().length, steps()]).toEqual([1, 1])
  })

  it('cannot run over a second drawing with findings of its own, which the command of the list still marks, and marks nothing of it', () => {
    const { action } = opened(olderLock)
    expect(canRun(action)).toBe(true)
    const second = serializeDocument(canalLock('Second lock'))
    atStart()
    expect(opened(second)).toEqual({ message: 'Opened "Second lock".' })
    expect(canBeLeft()).toHaveLength(3)
    expect([canRun(action), canRun(MARK_ALL_ID)]).toEqual([false, true])
    expect(runCommand(action!)).toBe(false)
    expect([canBeLeft().length, steps()]).toEqual([3, 0])
  })

  it('says the same words in another view, where its command cannot run until Build is open again', () => {
    ui().setFactoryView('simulate')
    const { message, action } = opened(olderLock)
    expect(message).toBe(`Opened "Canal lock". ${listedAgain(7)}`)
    expect(getCommand(action!)).toBeDefined()
    expect(canRun(action)).toBe(false)
    ui().setFactoryView('build')
    expect(canRun(action)).toBe(true)
  })

  it('cannot run where every listed finding is an idea and ideas are not shown', () => {
    const older = savedWithOldKey(quay(), true)
    atStart()
    const { message, action } = opened(older)
    expect(message).toBe(`Opened "Quay". ${listedAgain(2)}`)
    expect([findings().length, shown().length, canRun(action)]).toEqual([2, 0, false])
    useBuild.getState().setShowIdeas(true)
    expect(canRun(action)).toBe(true)
  })
})
