import { describe, expect, it } from 'vitest'
import { canAskForARun, listBegins, MOST_RUNS_OF_A_LIST, RUN_NOT_BEGUN_SAID, runRefused, runsTriedInAll, runTried } from './begunByAList'

/** One run asked at the door: true where it was let in and tried. */
function asked(): boolean {
  if (runRefused()) return false
  runTried()
  return true
}

describe('the count of the runs that one list begins', () => {
  it('keeps one total of every try that only grows: a try in a turn, a try outside one and a try behind a refusal each add one, and a refusal adds none', () => {
    const list = listBegins()
    const before = runsTriedInAll()
    runTried()
    list.ownTurn(runTried)
    expect(runsTriedInAll() - before).toBe(2)
    for (let at = 0; at < MOST_RUNS_OF_A_LIST + 4; at++) list.ownTurn(asked)
    expect([runsTriedInAll() - before, list.refusedSinceAsked()]).toEqual([MOST_RUNS_OF_A_LIST + 1, true])
    asked()
    expect(runsTriedInAll() - before).toBe(MOST_RUNS_OF_A_LIST + 2)
  })

  it('lets every run in where no list is in turn', () => {
    const list = listBegins()
    expect(Array.from({ length: 1_000 }, asked).every(Boolean)).toBe(true)
    expect(list.refusedSinceAsked()).toBe(false)
  })

  it('lets the most runs of a list in during its turns and refuses the next, which it notes until it is asked', () => {
    const list = listBegins()
    const let_in = Array.from({ length: MOST_RUNS_OF_A_LIST + 3 }, () => list.ownTurn(asked))
    expect(let_in.filter(Boolean)).toHaveLength(MOST_RUNS_OF_A_LIST)
    expect(let_in.slice(MOST_RUNS_OF_A_LIST)).toEqual([false, false, false])
    expect([list.refusedSinceAsked(), list.refusedSinceAsked()]).toEqual([true, false])
    expect(asked()).toBe(true)
  })

  it('counts a try that follows a try of the same beginning: the last run let in may be tried twice', () => {
    const list = listBegins()
    for (let at = 0; at < MOST_RUNS_OF_A_LIST - 1; at++) list.ownTurn(asked)
    const tries = list.ownTurn(() => {
      if (runRefused()) return 0
      runTried()
      runTried()
      return 2
    })
    expect([tries, list.ownTurn(asked), list.refusedSinceAsked()]).toEqual([2, false, true])
  })

  it('gives each list a count of its own, also where one turn stands inside another', () => {
    const first = listBegins()
    const second = listBegins()
    for (let at = 0; at < MOST_RUNS_OF_A_LIST; at++) first.ownTurn(asked)
    expect(second.ownTurn(asked)).toBe(true)
    expect(first.ownTurn(() => [second.ownTurn(asked), asked()])).toEqual([true, false])
    expect([first.refusedSinceAsked(), second.refusedSinceAsked()]).toEqual([true, false])
  })

  it('leaves no list in turn behind calls that throw', () => {
    const list = listBegins()
    for (let at = 0; at < MOST_RUNS_OF_A_LIST; at++) list.ownTurn(asked)
    expect(() =>
      list.ownTurn(() => {
        throw new Error('made to throw')
      }),
    ).toThrow('made to throw')
    expect(asked()).toBe(true)
  })

  it('gives back what the calls of a turn gave', () => {
    expect(listBegins().ownTurn(() => 'given')).toBe('given')
  })
})

describe('the sentence of a run that was not begun', () => {
  it('is plain letters with the number of the bound, 240 at the most', () => {
    expect([...RUN_NOT_BEGUN_SAID].every((letter) => letter >= ' ' && letter <= '~')).toBe(true)
    expect(RUN_NOT_BEGUN_SAID).toContain(` ${MOST_RUNS_OF_A_LIST} runs `)
    expect(RUN_NOT_BEGUN_SAID.length).toBeLessThanOrEqual(240)
  })
})

describe('the forms of an action that can ask for a run in their own turn', () => {
  it('are a playback that plays, steps, goes back, sends one piece of work or shows a luck, and one that names a step, a moment or a piece of work', () => {
    const asks = [{ do: 'play' }, { do: 'step' }, { do: 'back' }, { do: 'sendOne' }, { do: 'luck', luck: 'own' }, { do: 'seek', beat: 2 }, { do: 'pause', time: 60 }, { do: 'restart', follow: 'lead' }]
    expect(asks.map((one) => canAskForARun({ type: 'playback', ...one }))).toEqual(asks.map(() => true))
  })

  it('are a factory action that turns a slide to the next, to the one before or to a number, whatever else it sets', () => {
    const asks = [{ slide: 'next' }, { slide: 'back' }, { slide: 3 }, { whatIf: 'w_made', slide: 'next' }, { present: true, slide: 2 }]
    expect(asks.map((one) => canAskForARun({ type: 'factory', ...one }))).toEqual(asks.map(() => true))
  })

  it('are no other playback, no factory action without a slide or with the first slide, and no action of another type, whatever it holds', () => {
    const others = [{ type: 'playback', do: 'pause' }, { type: 'playback', do: 'restart' }, { type: 'playback', do: 'speed', speed: 2 }, { type: 'playback', do: 'route' }, { type: 'playback', do: 'allWork' }, { type: 'factory', whatIf: 'play', beat: 1 }, { type: 'factory', present: true }, { type: 'factory', whatIf: 'w_made', slide: 'first' }, { type: 'view', fit: 'all', slide: 'next' }, { do: 'step' }, null, 7, 'step', [{ type: 'playback', do: 'step' }]]
    expect(others.map(canAskForARun)).toEqual(others.map(() => false))
  })
})
