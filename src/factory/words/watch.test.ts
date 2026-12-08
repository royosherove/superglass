import { describe, expect, it } from 'vitest'
import { factory } from '../engine/testkit'
import { setupLine } from './setup'
import { AT_THIS_STOP, endsAs, insideWords, MOVE_WATCH, nextHere, NO_TIME_HERE, visitHere, WATCH_FOLD, WATCH_GROUPS, WATCH_KEYS, WATCH_KEYS_HERE, WATCH_SAYS, WATCH_WINDOW, watchTitle } from './watch'

const name = (id: string): string => id.toUpperCase()

describe('the sentences of the watch', () => {
  it('says which visit of a piece of work this is', () => {
    expect(visitHere(1)).toBe('First visit here.')
    expect(visitHere(2)).toBe('Visit 2 here: rework.')
    expect(visitHere(12)).toBe('Visit 12 here: rework.')
  })

  it('takes the last sentence off Build’s sentence of a diagram inside, also where the diagram’s name holds a full stop', () => {
    expect(insideWords("Work goes inside: 'Inside an agent' runs in its place. Its own time, outcomes and cost are not used.")).toBe("Work goes inside: 'Inside an agent' runs in its place.")
    expect(insideWords("Work goes inside: 'v1. Final. Really' runs in its place. Its own time, outcomes and cost are not used.")).toBe("Work goes inside: 'v1. Final. Really' runs in its place.")
    expect(insideWords('One sentence.')).toBe('One sentence.')
  })

  it('says who works on what arrives and for how long, "about" only where the time varies', () => {
    expect(nextHere({ by: 'agent', takes: 600, varies: 0.6 })).toBe('An agent works on it, about 10 min.')
    expect(nextHere({ by: 'code', takes: 6, varies: 0 })).toBe('Code works on it, 6 s.')
    expect(nextHere({ by: 'person', takes: 1200, varies: 0 })).toBe('A person works on it, 20 min.')
    expect(NO_TIME_HERE).toBe('Takes no time here.')
    expect(AT_THIS_STOP).toBe('At this stop')
  })
})

describe('how a visit can end and where the work goes then', () => {
  const graph = factory(
    [
      { id: 'test', by: 'code', takes: 600, outcomes: { failed: 0.2, passed: 0.8 } },
      { id: 'plain', by: 'code', takes: 5 },
      { id: 'fan', by: 'code', takes: 5, sends: 'all' },
      { id: 'either', by: 'code', takes: 5 },
      { id: 'last', by: 'code', takes: 5 },
      { id: 'a', by: 'system' },
      { id: 'b', by: 'system' },
    ],
    [
      { id: 't1', from: 'test', to: 'a', on: 'passed' },
      { id: 'p1', from: 'plain', to: 'a' },
      { id: 'f1', from: 'fan', to: 'a' },
      { id: 'f2', from: 'fan', to: 'b' },
      { id: 'e1', from: 'either', to: 'a' },
      { id: 'e2', from: 'either', to: 'b' },
    ],
  )
  const of = (id: string): string[] => endsAs(graph.stations.get(id)!, graph, name)

  it('several outcomes: one row each, the likeliest first; an outcome no way on takes ends here', () => {
    expect(of('test')).toEqual(['passed 80%: on to A.', 'failed 20%: ends here.'])
  })

  it('its first "{outcome} {share}" is the line under the shape’s, where that line says the likeliest', () => {
    const likeliestFirst = factory(
      [
        { id: 'src', role: 'source', by: 'system', every: 600 },
        { id: 'test', by: 'code', takes: 600, outcomes: { passed: 0.8, failed: 0.2 } },
      ],
      [{ id: 's1', from: 'src', to: 'test' }],
    )
    const station = likeliestFirst.stations.get('test')!
    expect(setupLine(station, likeliestFirst)!.text).toBe('10 min, passed 80%')
    expect(endsAs(station, likeliestFirst, name)[0]).toBe('passed 80%: ends here.')
  })

  it('no outcomes named: always done, then the ways on that ask for no outcome', () => {
    expect(of('plain')).toEqual(['Always ends as done, then on to A.'])
    expect(of('either')).toEqual(['Always ends as done, then on to A or B.'])
    expect(of('fan')).toEqual(['Always ends as done, then to A and B.'])
  })

  it('no row where the work goes nowhere from here', () => {
    expect(of('last')).toEqual([])
  })

  it('a bad outcome takes no way on that asks for none, as the engine reads it', () => {
    const mixed = factory(
      [
        { id: 'check', by: 'code', takes: 5, outcomes: { passed: 0.5, failed: 0.3, skipped: 0.2 } },
        { id: 'a', by: 'system' },
      ],
      [{ id: 'c1', from: 'check', to: 'a' }],
    )
    expect(endsAs(mixed.stations.get('check')!, mixed, name)).toEqual(['passed 50%: on to A.', 'failed 30%: ends here.', 'skipped 20%: on to A.'])
  })
})

describe('the words of the watch window', () => {
  it('names its four groups, the shape first and the run last', () => {
    expect(Object.values(WATCH_GROUPS)).toEqual(['The shape now', 'The piece of work that stopped here', 'What happens next here', 'The run so far'])
  })

  it('is named for the shape the run stands at, and its grip for what a pull at its head does', () => {
    expect(watchTitle('Review agent')).toBe('Watch: Review agent')
    expect(MOVE_WATCH).toBe('Move the watch window')
  })

  it('names the control that folds it by what a press will do, with the app’s own verbs for a fold', () => {
    expect(WATCH_FOLD).toEqual({ fold: 'Fold the watch window', unfold: 'Unfold the watch window' })
  })

  it('names what its rows say for a screen reader, and says the keys of its rows for the status bar: no function key and no Page key among them', () => {
    expect(WATCH_SAYS).toBe('What the watch window says')
    expect(WATCH_KEYS).toBe('Arrow keys stay in the watch window and move no shape. Esc when done.')
    expect(WATCH_KEYS).not.toMatch(/\bF\d|\bFn\b|Page/)
    // True where every row is in sight and no key scrolls anything: the sentence does not say "scroll".
    expect(WATCH_KEYS).not.toMatch(/scroll/i)
  })

  it('says on the window’s own first line whose the arrow keys are and how they are given back: no function key, no Page key and no "scroll" among its words', () => {
    expect(WATCH_KEYS_HERE).toBe('Arrow keys stay here. Esc when done.')
    expect(WATCH_KEYS_HERE).not.toMatch(/\bF\d|\bFn\b|Page|scroll/i)
  })

  it('says its two commands by what each will do, and why each cannot run', () => {
    expect(WATCH_WINDOW.show.title).toBe('Watch this stop')
    expect(WATCH_WINDOW.away.title).toBe('Put the watch window away')
    expect(WATCH_WINDOW.show.cannot).toEqual({ noStop: 'Pause a run at a breakpoint first', inSight: 'The watch window is in sight already', presenting: 'The watch window is not shown while presenting' })
    expect(WATCH_WINDOW.away.cannot).toBe('The watch window is not in sight')
  })

  it('finds both by the everyday words ("a debug window"), each by verbs of its own and neither by the other’s', () => {
    const words = (keywords: string): string[] => keywords.split(' ')
    for (const noun of ['watch', 'window', 'values', 'debug']) {
      expect(words(WATCH_WINDOW.show.keywords)).toContain(noun)
      expect(words(WATCH_WINDOW.away.keywords)).toContain(noun)
    }
    for (const verb of ['inspect', 'show', 'open']) expect(words(WATCH_WINDOW.away.keywords)).not.toContain(verb)
    for (const verb of ['hide', 'close', 'put', 'away']) expect(words(WATCH_WINDOW.show.keywords)).not.toContain(verb)
  })
})
