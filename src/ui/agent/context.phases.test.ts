import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REDO_DELAY, useRun } from '../../factory/runStore'
import { hold, LATER, NEXT, TODAY, twoPhases } from '../../factory/runStore.phasesTestkit'
import { verdict } from '../../factory/simulate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { CLOSES, OPENS } from '../../testing/namesSaid'
import { inHandSentence } from './context'

vi.mock('../../factory/simulate', async (original) => {
  const real = await original<typeof import('../../factory/simulate')>()
  return { ...real, verdict: vi.fn(real.verdict) }
})

beforeEach(() => {
  vi.useFakeTimers()
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  useDoc.getState().setDocument(twoPhases())
})

afterEach(() => {
  hold(null)
  vi.useRealTimers()
})

describe('what the chat has in hand of the run in Simulate where a phase holds the stage', () => {
  it('is the verdict of the run read on the graph of that phase: no shape and no connector that comes in later', () => {
    hold(TODAY)
    useRun.getState().play()
    expect(inHandSentence(null)).not.toBeNull()
    const graph = vi.mocked(verdict).mock.calls.at(-1)![1]
    expect([...graph.stations.keys(), ...graph.links.keys()].filter((id) => LATER.includes(id))).toEqual([])
  })
})

describe('the sentence in hand where a phase holds the stage', () => {
  const FINDING = 'Mid: nothing leaves it.'
  const clauseOf = (name: string): string => `, as of ${OPENS}${name}${CLOSES}`
  const ELLIPSIS = String.fromCharCode(0x2026)
  const moment = (): void => {
    vi.advanceTimersByTime(REDO_DELAY)
  }
  const rename = (phase: string, name: string): void =>
    useDoc.getState().apply((doc) => {
      doc.phases!.find((one) => one.id === phase)!.name = name
    })

  it('in Simulate with all phases at once is the verdict to the letter, and with a phase it ends with the clause that names the phase, its full stop last', () => {
    useRun.getState().play()
    const all = inHandSentence(null)!
    expect(all).not.toContain('as of')
    hold(TODAY)
    moment()
    const said = inHandSentence(null)!
    expect(said.endsWith(`${clauseOf('Today')}.`)).toBe(true)
    expect(said).not.toContain(`.${clauseOf('Today')}`)
  })

  it.each(['build', 'observe'] as const)('in the view %s what is picked ends with the clause, and with all phases at once it is said to the letter', (view) => {
    useUI.setState({ factoryView: view })
    useRun.getState().play()
    expect(inHandSentence(FINDING)).toBe(FINDING)
    hold(NEXT)
    moment()
    expect(inHandSentence(FINDING)).toBe(`Mid: nothing leaves it${clauseOf('Next')}.`)
    expect(inHandSentence('Lap 2')).toBe(`Lap 2${clauseOf('Next')}`)
    expect(inHandSentence(null)).toBeNull()
  })

  it('in Story the step in hand ends with the clause', () => {
    useUI.setState({ factoryView: 'story' })
    useRun.getState().play()
    useRun.setState({ caption: { title: 'Arrives', text: 'A ticket arrives.' } })
    const all = inHandSentence(null)!
    expect(all.endsWith('Arrives: A ticket arrives.')).toBe(true)
    hold(TODAY)
    moment()
    useRun.setState({ caption: { title: 'Arrives', text: 'A ticket arrives.' } })
    expect(inHandSentence(null)!.endsWith(`Arrives: A ticket arrives${clauseOf('Today')}.`)).toBe(true)
  })

  it('names no phase in the moment after a press on another phase', () => {
    useUI.setState({ factoryView: 'build' })
    hold(TODAY)
    useRun.getState().play()
    hold(NEXT)
    expect(inHandSentence(FINDING)).toBe(FINDING)
    moment()
    expect(inHandSentence(FINDING)).toBe(`Mid: nothing leaves it${clauseOf('Next')}.`)
  })

  it('at the 400 letters of a sentence in hand, the sentence is cut and the clause stands whole', () => {
    const name = 'P'.repeat(40)
    rename(TODAY, name)
    useUI.setState({ factoryView: 'build' })
    hold(TODAY)
    useRun.getState().play()
    const said = inHandSentence('word '.repeat(120))!
    expect(said).toHaveLength(400)
    expect(said.endsWith(`${ELLIPSIS}${clauseOf(name)}`)).toBe(true)
    expect(said.split(ELLIPSIS)).toHaveLength(2)
  })

  it('has no clause where the name would leave the sentence less than half of those letters', () => {
    rename(TODAY, String.fromCodePoint(0x202e).repeat(48))
    useUI.setState({ factoryView: 'build' })
    hold(TODAY)
    useRun.getState().play()
    expect(inHandSentence(FINDING)).toBe(FINDING)
  })
})
