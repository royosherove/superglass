// @vitest-environment jsdom
import { produce } from 'immer'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts } from '../../commands/defs/testkit'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { getCommand, runCommand, shortcutLabel } from '../../commands/registry'
import { conceptById } from '../../model/defaults'
import { FIXTURE_PHASES, phasesFixture, phasesFixtureTurned } from '../../model/phasesFixture'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { forgetRecentConcepts } from '../rail/recent'
import { TURN_INTO } from './commands'
import { TurnIntoDialog } from './TurnIntoDialog'
import { changedToast } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * "Change shape…" and "Change shape to" while a phase is shown: they read the shape as the stage draws it. The
 * drawing: "Today", "Pilot" and "Scale" in the classic shape theme; "Review" is a reviewer in the file and a
 * database, drawn as a cylinder, from "Pilot" on.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = 'n_review'
const [REVIEWER, DATABASE, QUEUE] = ['reviewer', 'database', 'queue'].map((id) => conceptById(id)!.name)
/** The key of Undo as the page prints it, read once the commands are there. */
const undo = () => shortcutLabel('edit.undo')

let host: HTMLDivElement
let root: Root

beforeAll(() => {
  Element.prototype.scrollIntoView = () => undefined
  Element.prototype.hasPointerCapture = () => false
  registerAllCommands()
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  forgetRecentConcepts()
  resetApp(phasesFixtureTurned())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<TurnIntoDialog />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
  pressPhase(null)
})

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)
const now = () => $('[data-turn-into-now]')?.textContent
const litName = () => $('[data-turn-into] [role="option"][aria-selected="true"]')?.querySelector('.pick__name')?.textContent
const steps = () => useDoc.getState().past.length

/** Selects "Review", runs the command and lets the dialog's body arrive. */
async function open(): Promise<void> {
  select([REVIEW])
  await act(async () => {
    runCommand(TURN_INTO)
    await import('./TurnIntoBody')
    await new Promise((done) => setTimeout(done, 0))
  })
}

/** Types into the search of the list and takes the row it then stands on. */
function pick(name: string): void {
  const search = $('[data-wrap-search]') as HTMLInputElement
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(search, name)
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(litName()).toBe(name)
  act(() => void search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
}

describe('the list of "Change shape…" while a phase is shown', () => {
  it.each([
    ['"Pilot"', PILOT, DATABASE],
    ['"Scale"', SCALE, DATABASE],
    ['"Today"', TODAY, REVIEWER],
    ['no phase', null, REVIEWER],
  ])('opens under %s on the shape that is drawn: the line "Now:" and the lit row', async (_name, phase, drawn) => {
    pressPhase(phase)
    await open()
    expect(now()).toBe(`Now: ${drawn}`)
    expect(litName()).toBe(drawn)
  })

  it('says, whole, that a pick counts from the phase shown on, and then that the old shape picked again made the shape the same in every phase', async () => {
    resetApp(phasesFixture())
    pressPhase(PILOT)
    await open()
    pick(DATABASE)
    expect(toasts()).toEqual([`Review changed to ${DATABASE} from “Pilot” on. Earlier phases keep it as it was. ${undo()} turns it back.`])
    await open()
    pick(REVIEWER)
    expect(toasts().at(-1)).toBe(`Review is the same in every phase again. ${undo()} turns it back.`)
  })

  it('says the sentence it always said for a shape that came in with the phase shown, and with no phase shown one sentence more where a later phase still draws another shape', async () => {
    pressPhase(PILOT)
    select(['n_reviewer_agent'])
    await act(async () => {
      runCommand(TURN_INTO)
      await new Promise((done) => setTimeout(done, 0))
    })
    pick(DATABASE)
    expect(toasts()).toEqual([changedToast(['Reviewer agent'], DATABASE, undo())])
    pressPhase(null)
    await open()
    pick(QUEUE)
    expect(toasts().at(-1)).toBe(`Review changed to ${QUEUE}. From “Pilot” on it is still ${DATABASE}. ${undo()} turns it back.`)
  })

  it('changes nothing for a pick of what the phase shown draws: no step and no message', async () => {
    pressPhase(PILOT)
    const before = doc()
    await open()
    pick(DATABASE)
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
    expect(toasts()).toEqual([])
  })

  it('takes the change away for a pick of the old shape: the file is the text it was before the shape was changed', async () => {
    pressPhase(PILOT)
    const unchanged = produce(doc(), (draft) => {
      delete draft.nodes[REVIEW].later
    })
    await open()
    pick(REVIEWER)
    expect(serializeDocument(doc())).toBe(serializeDocument(unchanged))
    expect(steps()).toBe(1)
  })
})

describe('the commands "Change shape to" while a phase is shown', () => {
  const marked = (kind: string) => getCommand(`style.shape.${kind}`)!.checked?.()

  it('have their mark on the outline that is drawn', () => {
    select([REVIEW])
    const inFile = doc().nodes[REVIEW].kind
    expect(inFile).not.toBe('cylinder')
    for (const [phase, drawn] of [[null, inFile], [TODAY, inFile], [PILOT, 'cylinder'], [SCALE, 'cylinder']] as const) {
      pressPhase(phase)
      expect([marked('cylinder'), marked(inFile)], String(phase)).toEqual([drawn === 'cylinder', drawn === inFile])
    }
  })

  it('say that the change counts from the phase shown on, and nothing where it is of every phase', () => {
    resetApp(phasesFixture())
    select([REVIEW])
    runCommand('style.shape.cylinder')
    expect(toasts()).toEqual([])
    useDoc.getState().undo()
    pressPhase(PILOT)
    runCommand('style.shape.cylinder')
    expect(toasts()).toEqual([`Review changed to Cylinder from “Pilot” on. Earlier phases keep it as it was. ${undo()} turns it back.`])
  })

  it('change nothing for the outline that the phase shown draws already, and take the change away for the outline of the file', () => {
    const drawing = phasesFixture()
    const inFile = drawing.nodes[REVIEW].kind
    drawing.nodes[REVIEW].concept = undefined
    const plain = serializeDocument(drawing)
    drawing.nodes[REVIEW].later = [{ from: PILOT, kind: 'cylinder' }]
    resetApp(drawing)
    pressPhase(PILOT)
    select([REVIEW])
    const before = doc()
    runCommand('style.shape.cylinder')
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
    runCommand(`style.shape.${inFile}`)
    expect(serializeDocument(doc())).toBe(plain)
    expect(steps()).toBe(1)
  })
})
