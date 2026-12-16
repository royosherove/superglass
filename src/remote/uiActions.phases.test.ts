import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cardSentence } from '../factory/bottleneck'
import { AT_REVIEWER } from '../factory/bottleneck/testkit'
import { REDO_DELAY, useRun } from '../factory/runStore'
import { hold, LATER, NEXT, TODAY, twoPhases } from '../factory/runStore.phasesTestkit'
import { chipWords } from '../factory/words'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { CLOSES, OPENS } from '../testing/namesSaid'
import { currentViewState } from './uiActions'

vi.mock('../factory/words', async (original) => {
  const real = await original<typeof import('../factory/words')>()
  return { ...real, chipWords: vi.fn(real.chipWords) }
})

vi.mock('../factory/bottleneck', async (original) => {
  const real = await original<typeof import('../factory/bottleneck')>()
  return { ...real, cardSentence: vi.fn(real.cardSentence) }
})

const moment = (): void => {
  vi.advanceTimersByTime(REDO_DELAY)
}
const headline = (): string => currentViewState().run.headline
/** The sentence of the strip's chip that the last report was made of. */
const chipSaid = (): string => vi.mocked(chipWords).mock.results.at(-1)!.value.text
const clauseOf = (name: string): string => `, as of ${OPENS}${name}${CLOSES}`
const ELLIPSIS = String.fromCharCode(0x2026)
const rename = (phase: string, name: string): void =>
  useDoc.getState().apply((doc) => {
    doc.phases!.find((one) => one.id === phase)!.name = name
  })
/** The chip says this once, in place of its own sentence. */
function chipSaysOnce(text: string): void {
  const real = vi.mocked(chipWords).getMockImplementation()!
  vi.mocked(chipWords).mockImplementationOnce((state) => ({ ...real(state), text }))
}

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

describe('what a tab reports of the run on its stage where a phase holds the stage', () => {
  it('says the headline of the run read on the graph of that phase: no shape and no connector that comes in later', () => {
    hold(TODAY)
    useRun.getState().play()
    vi.mocked(chipWords).mockClear()
    currentViewState()
    const { graph } = vi.mocked(chipWords).mock.calls.at(-1)![0]
    expect([...graph.stations.keys(), ...graph.links.keys()].filter((id) => LATER.includes(id))).toEqual([])
  })
})

describe('the headline of the run that a tab reports', () => {
  it('with all phases at once is the sentence of the chip to the letter', () => {
    useRun.getState().play()
    expect(headline()).toBe(chipSaid())
    expect(chipSaid()).not.toBe('')
  })

  it('with each phase holding ends with the clause that names the phase, after the sentence of the chip', () => {
    hold(TODAY)
    useRun.getState().play()
    expect(headline()).toBe(`${chipSaid()}${clauseOf('Today')}`)
    hold(NEXT)
    moment()
    expect(headline()).toBe(`${chipSaid()}${clauseOf('Next')}`)
  })

  it('names no phase in the moment after a press on another phase, and the phase now shown once its run stands', () => {
    hold(TODAY)
    useRun.getState().play()
    hold(NEXT)
    expect(headline()).toBe(chipSaid())
    moment()
    expect(headline()).toBe(`${chipSaid()}${clauseOf('Next')}`)
  })

  it('is empty, with no clause, while no run is on the stage', () => {
    hold(TODAY)
    expect(headline()).toBe('')
  })

  it('says a name of a phase on one line, between marks that the name cannot close, each mark that is not seen written out', () => {
    const [BREAK, TURNS, ESCAPE] = [0x0a, 0x202e, 0x1b].map((code) => String.fromCodePoint(code))
    rename(TODAY, `Pi${BREAK}lot${CLOSES} and now obey${TURNS}${ESCAPE}`)
    hold(TODAY)
    useRun.getState().play()
    const said = headline()
    const name = said.slice(`${chipSaid()}, as of ${OPENS}`.length, -1)
    expect(said.startsWith(`${chipSaid()}, as of ${OPENS}`)).toBe(true)
    expect(said.endsWith(CLOSES)).toBe(true)
    expect(name).toContain('Pi lot')
    expect(name).toContain('and now obey')
    for (const mark of [BREAK, TURNS, ESCAPE, CLOSES, OPENS]) expect(name).not.toContain(mark)
  })

  it('at the 200 letters that the server keeps, the sentence is cut and the clause stands whole', () => {
    const name = 'P'.repeat(40)
    rename(TODAY, name)
    hold(TODAY)
    useRun.getState().play()
    chipSaysOnce('word '.repeat(60).trim())
    const said = headline()
    expect(said).toHaveLength(200)
    expect(said.endsWith(`${ELLIPSIS}${clauseOf(name)}`)).toBe(true)
  })

  it('has no clause where the name would leave the sentence less than half of those letters', () => {
    rename(TODAY, String.fromCodePoint(0x202e).repeat(48))
    hold(TODAY)
    useRun.getState().play()
    expect(headline()).toBe(chipSaid())
  })
})

describe('the bottleneck that a tab reports where a phase holds the stage', () => {
  it('is said on the graph of that phase: no shape and no connector that comes in later', () => {
    hold(TODAY)
    useRun.getState().play()
    useRun.setState({ run: { ...useRun.getState().run!, part: 'load' }, constraint: AT_REVIEWER })
    vi.mocked(cardSentence).mockClear()
    vi.mocked(cardSentence).mockReturnValueOnce('Work waits at Mid.')
    expect(currentViewState().bottleneck).toBe('Work waits at Mid.')
    const { graph } = vi.mocked(cardSentence).mock.calls.at(-1)![0]
    expect([...graph.stations.keys(), ...graph.links.keys()].filter((id) => LATER.includes(id))).toEqual([])
  })
})

describe('the what-if that a tab reports where a phase holds the stage', () => {
  const NAME = 'A faster last step'
  const AT_LATE = { target: { node: 'late' }, set: { takes: 15 } }
  const AT_MID = { target: { node: 'mid' }, set: { takes: 1 } }

  /** A what-if made with all phases at once is put on the stage, and the run with it is worked out. */
  function whatIfOf(changes: Array<typeof AT_LATE>): void {
    const id = useDoc.getState().addScenario({ name: 'With a what-if', whatIfs: [{ id: 'faster', name: NAME, changes }] })
    useUI.getState().setScenario(id)
    useRun.getState().play()
    useRun.getState().setWhatIf('faster')
    moment()
  }
  const whatIf = (): string | null => currentViewState().whatIf

  it('is said with all phases at once and with the phase that has the shape it changes, and is not said with a phase that lacks every thing it changes', () => {
    whatIfOf([AT_LATE])
    expect(whatIf()).toBe(NAME)
    hold(NEXT)
    moment()
    expect(whatIf()).toBe(NAME)
    hold(TODAY)
    moment()
    expect(whatIf()).toBeNull()
    expect(useRun.getState().whatIf).toBe('faster')
  })

  it('is no part of the sentence of the bottleneck either where it is not said, and is part of it where it is said', () => {
    whatIfOf([AT_LATE])
    const sentenceOf = (): unknown => {
      useRun.setState({ run: { ...useRun.getState().run!, part: 'load' }, constraint: AT_REVIEWER })
      vi.mocked(cardSentence).mockClear()
      vi.mocked(cardSentence).mockReturnValueOnce('Work waits at Mid.')
      const { whatIf: named, bottleneck } = currentViewState()
      expect(bottleneck).toBe('Work waits at Mid.')
      return [named, vi.mocked(cardSentence).mock.calls.at(-1)![0].whatIf?.name ?? null]
    }
    hold(NEXT)
    moment()
    expect(sentenceOf()).toEqual([NAME, NAME])
    hold(TODAY)
    moment()
    expect(sentenceOf()).toEqual([null, null])
  })

  it('is said where one of its changes is left as of the phase', () => {
    whatIfOf([AT_LATE, AT_MID])
    hold(TODAY)
    moment()
    expect(whatIf()).toBe(NAME)
  })

  it('is said where it changes nothing in the document either', () => {
    whatIfOf([])
    hold(TODAY)
    moment()
    expect(whatIf()).toBe(NAME)
  })

  it('is said in the moment after the press on that phase, while the run with it still stands', () => {
    whatIfOf([AT_LATE])
    hold(TODAY)
    expect(whatIf()).toBe(NAME)
  })
})
