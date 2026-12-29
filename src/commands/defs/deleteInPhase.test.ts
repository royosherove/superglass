// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { deletedSays } from '../../factory/words/deleted'
import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { useDoc } from '../../store/docStore'
import { drawnAsFile, pressPhase, wearNames } from '../phaseShownTestkit'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome } from '../../ui/chrome/leanStands'
import { quick } from '../../ui/inspector/quickActions'
import type { MenuItem } from '../../ui/kit'
import { deleteLayerByKey } from '../../ui/layers/keyTakes'
import { installHotkeys, runCommand, shortcutLabel } from '../registry'
import { registerAllCommands } from './index'
import { doc, edge, node, press, resetApp, select, toasts, ui } from './testkit'

/**
 * Delete while a later phase is in hand (./edit.ts): each phase is the whole drawing at its time, so a thing that
 * was there in a phase before stays there, gone from the phase in hand on, and only what came in with that phase
 * is deleted. On the drawing in three phases: "Ticket" is there from the first, "Deploy pipeline" comes in with
 * Scale.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
/** The view Phases with a phase in hand (null: all phases at once): the stage is held to it, as a person has it. */
function takeInHand(phase: string | null): void {
  useUI.setState({ factoryView: 'phases' })
  useUI.getState().showPhase(phase)
}
const steps = () => useDoc.getState().past.length
/** Whether a shape of the main diagram is there as of Today, Pilot and Scale. */
const thereAsOf = (id: string) => [TODAY, PILOT, SCALE].map((phase) => thereIn(doc(), phase, null).shapes.includes(id))
const undoKey = () => shortcutLabel('edit.undo')

/** Presses a row of a right click's menu by its name. */
function pressRow(items: MenuItem[], label: string): void {
  const row = items.find((item) => 'label' in item && item.label === label)
  if (!row || !('onSelect' in row) || !row.onSelect) throw new Error(`No row “${label}”`)
  row.onSelect()
}

let uninstall = (): void => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())
afterEach(drawnAsFile)
beforeEach(() => {
  resetApp(phasesFixture())
})
// The phase in hand is the tab's and not the drawing's: the same drawing opened again does not put it down.
afterEach(() => useUI.getState().showPhase(null))

describe('Delete while a later phase is in hand', () => {
  it('leaves a shape that was there before in the phases before, gone from the phase in hand, says so, and one undo puts it back', () => {
    takeInHand(SCALE)
    select(['n_ticket'])
    const before = steps()
    runCommand('edit.delete')
    expect(node('n_ticket').until).toBe(SCALE)
    expect(thereAsOf('n_ticket')).toEqual([true, true, false])
    expect(toasts()).toEqual([`“Ticket” is gone from “Scale”. It stays in earlier phases. ${undoKey()} puts it back.`])
    expect(steps()).toBe(before + 1)
    expect(ui().selection.nodeIds).toEqual([])
    useDoc.getState().undo()
    expect(node('n_ticket')).not.toHaveProperty('until')
  })

  it('leaves the connectors of such a shape as they are: a connector with an end that is not there is not there', () => {
    takeInHand(SCALE)
    select(['n_ticket'])
    const was = edge('e_ticket_build')
    runCommand('edit.delete')
    expect(edge('e_ticket_build')).toBe(was)
    expect([TODAY, SCALE].map((phase) => thereIn(doc(), phase, null).connectors.includes('e_ticket_build'))).toEqual([true, false])
  })

  it('deletes a shape that came in with the phase in hand, with its connectors, and says nothing in the classic UI', () => {
    takeInHand(SCALE)
    select(['n_deploy_pipeline'])
    runCommand('edit.delete')
    expect([node('n_deploy_pipeline'), edge('e_review_deploy_pipeline'), edge('e_deploy_pipeline_production')]).toEqual([undefined, undefined, undefined])
    expect(toasts()).toEqual([])
  })

  it('names what went and what stays before as the stage draws it', () => {
    const named = (): void => useDoc.getState().apply((draft) => void (draft.nodes.n_ticket.later = [{ from: SCALE, label: 'Order' }]))
    named()
    pressPhase(SCALE)
    select(['n_ticket'])
    runCommand('edit.delete')
    expect(toasts().at(-1)).toBe(`“Order” is gone from “Scale”. It stays in earlier phases. ${undoKey()} puts it back.`)
    resetApp(phasesFixture())
    drawnAsFile()
    wearNames({ n_ticket: 'Order at noon' })
    select(['n_ticket'])
    runCommand('edit.delete')
    expect(toasts().at(-1)).toBe(`Deleted Order at noon and 1 connector from every phase. ${undoKey()} brings them back.`)
  })

  it('with no phase in hand, and with the first, takes the shape out of every phase, and says so with the way back', () => {
    for (const inHand of [null, TODAY]) {
      resetApp(phasesFixture())
      takeInHand(inHand)
      select(['n_ticket'])
      runCommand('edit.delete')
      expect(node('n_ticket')).toBeUndefined()
      expect(toasts()).toEqual([`Deleted Ticket and 1 connector from every phase. ${undoKey()} brings them back.`])
    }
  })

  it('in Bottleneck, where every phase is drawn, takes the shape out of every phase whatever phase is in hand, and says so', () => {
    useUI.setState({ factoryView: 'bottleneck' })
    useUI.getState().showPhase(SCALE)
    select(['n_ticket'])
    runCommand('edit.delete')
    expect(node('n_ticket')).toBeUndefined()
    expect(toasts()).toEqual([`Deleted Ticket and 1 connector from every phase. ${undoKey()} brings them back.`])
  })

  it('in Build with a later phase in hand leaves the shape in the phases before, with the message of the view Phases', () => {
    useUI.setState({ factoryView: 'build' })
    useUI.getState().showPhase(SCALE)
    select(['n_ticket'])
    runCommand('edit.delete')
    expect(thereAsOf('n_ticket')).toEqual([true, true, false])
    expect(toasts()).toEqual([`“Ticket” is gone from “Scale”. It stays in earlier phases. ${undoKey()} puts it back.`])
  })

  it('says nothing of every phase where what is deleted was in one phase alone, or the drawing has no phases', () => {
    takeInHand(null)
    select(['n_deploy_pipeline'], ['e_build_review'])
    runCommand('edit.delete')
    expect(node('n_deploy_pipeline')).toBeUndefined()
    expect(toasts()).toEqual([])
    const plain = phasesFixture()
    delete plain.phases
    resetApp(plain)
    select(['n_ticket'])
    runCommand('edit.delete')
    expect(node('n_ticket')).toBeUndefined()
    expect(toasts()).toEqual([])
  })

  it('takes a selection of both in one undo step: what was there before stays, what came in with the phase goes, and the sentence says both', () => {
    takeInHand(SCALE)
    select(['n_ticket', 'n_deploy_pipeline'])
    const [before, was] = [doc(), steps()]
    runCommand('edit.delete')
    expect(node('n_ticket').until).toBe(SCALE)
    expect(node('n_deploy_pipeline')).toBeUndefined()
    expect(toasts()).toEqual([`“Ticket” is gone from “Scale”. It stays in earlier phases. Deleted Deploy pipeline and 2 connectors. ${undoKey()} brings them back.`])
    expect(steps()).toBe(was + 1)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('a connector deleted by itself takes the same rule', () => {
    takeInHand(SCALE)
    select([], ['e_ticket_build'])
    runCommand('edit.delete')
    expect(edge('e_ticket_build').until).toBe(SCALE)
    expect(toasts()).toEqual([`1 connector is gone from “Scale”. It stays in earlier phases. ${undoKey()} puts it back.`])
    select([], ['e_review_deploy_pipeline'])
    runCommand('edit.delete')
    expect(edge('e_review_deploy_pipeline')).toBeUndefined()
  })

  it('inside a shape, a thing stays only where its diagram was there before', () => {
    // The reviewer agent comes in with Pilot: what is inside it was in no phase before Pilot, and in Pilot before Scale.
    useDoc.getState().enterDiagram('n_reviewer_agent')
    takeInHand(SCALE)
    select(['n_reviewer_agent_read'])
    runCommand('edit.delete')
    expect(node('n_reviewer_agent_read').until).toBe(SCALE)
    useDoc.getState().undo()
    takeInHand(PILOT)
    select(['n_reviewer_agent_read'])
    runCommand('edit.delete')
    expect(node('n_reviewer_agent_read')).toBeUndefined()
  })

  it.each<[door: string, pressed: () => void]>([
    ['the key Delete', () => void press('Delete')],
    ['the key Backspace', () => void press('Backspace')],
    ['the command, as the menu Edit and the list of commands run it', () => void runCommand('edit.delete')],
    ['“Delete” of a right click on the shape', () => pressRow(buildContextMenu({ type: 'node', id: 'n_ticket' }, { x: 0, y: 0 }), 'Delete')],
    ['the bin of the bar over a selection', () => quick.remove()],
    ['Delete with the keyboard in the list of layers', () => deleteLayerByKey('l_line')],
  ])('%s is a door of the one deletion', (_door, pressed) => {
    takeInHand(SCALE)
    select(['n_ticket'])
    pressed()
    expect(node('n_ticket')?.until).toBe(SCALE)
  })

  it('“Delete” of a right click on a connector is a door of it too', () => {
    takeInHand(SCALE)
    select([], ['e_ticket_build'])
    pressRow(buildContextMenu({ type: 'edge', id: 'e_ticket_build' }, { x: 0, y: 0 }), 'Delete')
    expect(edge('e_ticket_build')?.until).toBe(SCALE)
  })
})

describe('Delete while a later phase is in hand, in the simple UI', () => {
  beforeEach(() => {
    startShell('lean')
    folderHasCome()
  })
  afterEach(() => {
    startShell(null)
    asWhereNoFolderCame()
  })

  it('says what stays in the phases before, and after it what was deleted', () => {
    takeInHand(SCALE)
    select(['n_ticket'])
    runCommand('edit.delete')
    expect(toasts()).toEqual([`“Ticket” is gone from “Scale”. It stays in earlier phases. ${undoKey()} puts it back.`])
    useDoc.getState().undo()
    select(['n_ticket', 'n_deploy_pipeline'])
    runCommand('edit.delete')
    expect(toasts().at(-1)).toBe(`“Ticket” is gone from “Scale”. It stays in earlier phases. ${deletedSays({ name: 'Deploy pipeline', shapes: 1, connectors: 2 }, undoKey())}`)
  })

  it('says with all phases at once that the shape went from every phase', () => {
    takeInHand(null)
    select(['n_ticket'])
    runCommand('edit.delete')
    expect(toasts().at(-1)).toBe(`Deleted Ticket and 1 connector from every phase. ${undoKey()} brings them back.`)
  })
})
