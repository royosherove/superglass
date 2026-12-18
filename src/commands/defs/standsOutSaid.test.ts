// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { takenBackHearers, toast } from '../context'
import { runCommand, shortcutLabel } from '../registry'
import { registerAllCommands } from './index'
import { endsBy, sayWhileItStandsOut } from './standsOutSaid'
import { resetApp, select, toasts, ui } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/** A view that makes one shape of the test drawing stand out and says a sentence of it: the whole that is said. */
function viewOf(said: string): string {
  ui().setStandOut({ nodeIds: ['a'], edgeIds: [] })
  sayWhileItStandsOut(said)
  return said + endsBy()
}

describe('what a view says while some shapes stand out', () => {
  beforeAll(() => registerAllCommands())

  const takenBack: string[] = []
  const hear = (words: string): void => void takenBack.push(words)
  afterEach(() => {
    // A view that a row leaves on ends here, before the next row listens.
    ui().setStandOut(null)
    vi.useRealTimers()
    takenBackHearers.delete(hear)
    takenBack.length = 0
  })

  it('is its sentence and, after it, the key that ends the view, as the registry has it', () => {
    resetApp()
    expect(endsBy()).toBe(` ${shortcutLabel('tool.cancel')} shows everything again.`)
    expect(viewOf('Two shapes stand out.')).toBe(`Two shapes stand out. ${shortcutLabel('tool.cancel')} shows everything again.`)
    expect(toasts()).toEqual([`Two shapes stand out. ${shortcutLabel('tool.cancel')} shows everything again.`])
  })

  it('stays for as long as the view is on, however long that is, while a message said beside it leaves at its own time', () => {
    vi.useFakeTimers()
    resetApp()
    const whole = viewOf('Two shapes stand out.')
    toast('Saved.')
    expect(toasts()).toEqual([whole, 'Saved.'])
    vi.advanceTimersByTime(600_000)
    expect(ui().standOut).not.toBeNull()
    expect(toasts()).toEqual([whole])
    runCommand('tool.cancel')
    expect(toasts()).toEqual([])
  })

  it('can be closed by a person: the view stays, and Escape still ends it', () => {
    resetApp()
    viewOf('Two shapes stand out.')
    ui().dismissToast(ui().toasts[0].id)
    expect(toasts()).toEqual([])
    expect(ui().standOut).not.toBeNull()
    runCommand('tool.cancel')
    expect(ui().standOut).toBeNull()
  })

  it('goes with the set when another drawing takes its place', () => {
    resetApp()
    viewOf('Two shapes stand out.')
    useUI.setState({ standOut: null })
    expect(toasts()).toEqual([])
  })

  it('is not taken back by what leaves the set as it is: a selection, another message', () => {
    resetApp()
    takenBackHearers.add(hear)
    const whole = viewOf('Two shapes stand out.')
    select(['b'])
    toast('Saved.')
    ui().clearSelection()
    expect(toasts()).toEqual([whole, 'Saved.'])
    expect(takenBack).toEqual([])
  })

  it('is taken back, with its key, when Escape ends the view, and whoever shows it is told', () => {
    resetApp()
    takenBackHearers.add(hear)
    const whole = viewOf('Two shapes stand out.')
    runCommand('tool.cancel')
    expect(ui().standOut).toBeNull()
    expect(toasts()).toEqual([])
    expect(takenBack).toEqual([whole])
  })

  it('is taken back when another set stands out, and the sentence of that set stands alone', () => {
    resetApp()
    viewOf('Two shapes stand out.')
    ui().setStandOut({ nodeIds: ['a', 'b'], edgeIds: [] })
    sayWhileItStandsOut('Another set.')
    expect(toasts()).toEqual([`Another set.${endsBy()}`])
  })

  it('is taken back once: the same words said after the view is over are another’s to keep', () => {
    resetApp()
    takenBackHearers.add(hear)
    const whole = viewOf('Two shapes stand out.')
    runCommand('tool.cancel')
    toast(whole)
    ui().setStandOut({ nodeIds: ['b'], edgeIds: [] })
    ui().setStandOut(null)
    expect(toasts()).toEqual([whole])
    expect(takenBack).toEqual([whole])
  })
})
