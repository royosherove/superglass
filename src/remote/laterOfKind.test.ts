import { describe, expect, it } from 'vitest'
import { isRecord } from '../api/fields'
import { DID, UI_ACTION_TYPES } from '../api/view'
import { isThere, read } from '../testing/pages'
import { LATER_OF_KIND_SAID, laterOfKind } from './laterOfKind'
import type { StageSet } from './laterOfKind'

/*
 * The table of kinds and the rule of the last of a kind, on lists alone: the page is a made reading that the
 * row hands in, and how often it is read is counted.
 */

const WHAT_IFS = [
  { id: 'w_night', name: 'A night shift' },
  { id: 'w_pair', name: 'Two reviewers' },
]
const speed = (step: unknown): object => ({ type: 'playback', do: 'speed', speed: step })
const whatIf = (named: unknown): object => ({ type: 'factory', whatIf: named })
const toast = { type: 'toast', message: 'Here' }

/** The page as a row lays it, and how often the rule read it. */
function page(set: Partial<StageSet> = {}): { stage: () => StageSet; reads: () => number } {
  let reads = 0
  const now: StageSet = { whatIf: null, whatIfs: WHAT_IFS, compares: false, ...set }
  return { stage: () => (reads++, now), reads: () => reads }
}

/** Which actions of a list are not carried out, on a page that stays as the row lays it. */
const behind = (actions: readonly unknown[], set: Partial<StageSet> = {}): boolean[] => {
  const later = laterOfKind(actions, page(set).stage)
  return actions.map((_, at) => later(at))
}

describe('the sentence of an earlier action of a kind', () => {
  it('is fixed words in plain letters that begin as an action with nothing to do begins', () => {
    expect(LATER_OF_KIND_SAID).toBe('nothing to do; a later action of this list decides the same thing, and this one was not carried out.')
    expect(LATER_OF_KIND_SAID.startsWith(DID.nothing)).toBe(true)
    expect(LATER_OF_KIND_SAID.length).toBeLessThanOrEqual(200)
    expect([...LATER_OF_KIND_SAID].every((letter) => letter >= ' ' && letter <= '~')).toBe(true)
  })
})

describe('the speed by a number', () => {
  it('is carried out once for a stretch, the last, and the page is not read for it', () => {
    const made = page()
    const later = laterOfKind([speed(2), speed(4), speed(2), speed(8)], made.stage)
    expect([0, 1, 2, 3].map(later)).toEqual([true, true, true, false])
    expect(made.reads()).toBe(0)
  })

  it('is no kind as a step up or down, as a number that is no step, as a text and with a field more', () => {
    for (const other of [speed('faster'), speed('slower'), speed(3), speed('2'), speed(-0), { ...speed(2), beat: 1 }, { ...speed(2), evenPresenting: true }, { type: 'playback', do: 'speed' }]) {
      expect(behind([speed(2), other, speed(4)]), JSON.stringify(other)).toEqual([false, false, false])
      expect(behind([speed(2), other]), JSON.stringify(other)).toEqual([false, false])
    }
  })

  it('is one for 10,000 in one list', () => {
    const list = Array.from({ length: 10_000 }, (_, at) => speed(at % 2 === 0 ? 2 : 4))
    expect(behind(list).filter((one) => !one)).toHaveLength(1)
  })
})

describe('a what-if alone', () => {
  it('is carried out once for a stretch where the last one changes what the stage holds', () => {
    expect(behind([whatIf('w_night'), whatIf(null), whatIf('w_pair')])).toEqual([true, true, false])
    expect(behind([whatIf('w_night'), whatIf('w_pair'), whatIf(null)], { whatIf: 'w_pair' })).toEqual([true, true, false])
  })

  it('is found by its id, by its name and by a name written otherwise', () => {
    expect(behind([whatIf('w_night'), whatIf('  two REVIEWERS ')])).toEqual([true, false])
  })

  it('hides nothing as a later one that names what the scenario in hand does not have', () => {
    expect(behind([whatIf('w_night'), whatIf('w_gone')])).toEqual([false, false])
    expect(behind([whatIf('w_night'), whatIf('w_gone'), whatIf('w_pair')])).toEqual([true, true, false])
    expect(behind([whatIf('w_night'), whatIf('w_pair'), whatIf('w_gone')])).toEqual([true, false, false])
  })

  it('is carried out as before where the last one would find the stage as it stands and this one changes it', () => {
    expect(behind([whatIf('w_night'), whatIf(null)])).toEqual([false, false])
    expect(behind([whatIf('w_pair'), whatIf('w_night')], { whatIf: 'w_night' })).toEqual([false, false])
  })

  it('is not carried out where it names what the stage holds already and a later one decides', () => {
    expect(behind([whatIf(null), whatIf(null), whatIf(null)])).toEqual([true, true, false])
    expect(behind([whatIf('w_night'), whatIf('A night shift')], { whatIf: 'w_night' })).toEqual([true, false])
  })

  it('is carried out, every one, while the run is compared with another', () => {
    expect(behind([whatIf('w_night'), whatIf(null), whatIf('w_pair')], { compares: true })).toEqual([false, false, false])
  })

  it('is no kind with a field more, as a number and as a list', () => {
    for (const other of [{ ...whatIf('w_pair'), scenario: 's_day' }, { ...whatIf(null), evenPresenting: true }, whatIf(7), whatIf(['w_pair']), whatIf(undefined), { type: 'factory' }]) {
      expect(behind([whatIf('w_night'), other, whatIf('w_pair')]), JSON.stringify(other)).toEqual([false, false, false])
    }
  })

  it('is looked for once a stretch: 10,000 that name nothing read the page a few times each and no more', () => {
    const made = page()
    const list = Array.from({ length: 10_000 }, () => whatIf('w_gone'))
    const later = laterOfKind(list, made.stage)
    expect(list.filter((_, at) => !later(at))).toHaveLength(10_000)
    expect(made.reads()).toBeLessThanOrEqual(10_000)
  })
})

describe('a stretch of settings', () => {
  it('holds both kinds by turns: the last of each is carried out', () => {
    const list = Array.from({ length: 50 }, (_, at) => (at % 2 === 0 ? speed(at % 4 === 0 ? 2 : 4) : whatIf(at % 4 === 1 ? 'w_night' : 'w_pair')))
    expect(behind(list).map((one, at) => (one ? null : at)).filter((at) => at !== null)).toEqual([48, 49])
  })

  it('is ended by an action that has no kind: the one before it is carried out', () => {
    for (const between of [toast, { type: 'playback', do: 'luck', luck: 'worst' }, { type: 'playback', do: 'step' }, { type: 'view', fit: true }, { type: 'select', shapes: [] }, null, 7, 'speed', [speed(2)]]) {
      expect(behind([speed(2), between, speed(4)]), JSON.stringify(between)).toEqual([false, false, false])
      expect(behind([whatIf('w_night'), between, whatIf('w_pair')]), JSON.stringify(between)).toEqual([false, false, false])
    }
  })

  it('asks the page as an action comes to its turn, not as the list begins', () => {
    const now: StageSet = { whatIf: null, whatIfs: [], compares: false }
    const list = [{ type: 'factory', scenario: 's_other' }, whatIf('w_night'), whatIf('w_pair')]
    const later = laterOfKind(list, () => now)
    expect(later(0)).toBe(false)
    now.whatIfs = WHAT_IFS
    expect([later(1), later(2)]).toEqual([true, false])
  })

  it('is empty for an empty list and judges a list of one as before', () => {
    expect(behind([])).toEqual([])
    expect(behind([speed(2)])).toEqual([false])
  })
})

/** Every list of view actions that a page writes out as JSON. */
function listsWritten(page: string): unknown[][] {
  const found: unknown[][] = []
  for (let from = page.indexOf('['); from >= 0; from = page.indexOf('[', from + 1)) {
    let depth = 0
    let to = from
    for (; to < page.length && to - from < 20_000; to++) {
      if (page[to] === '[') depth++
      else if (page[to] === ']' && --depth === 0) break
    }
    let list: unknown = null
    try {
      list = JSON.parse(page.slice(from, to + 1))
    } catch {
      continue
    }
    if (Array.isArray(list) && list.length > 0 && list.every((one) => isRecord(one) && UI_ACTION_TYPES.some((type) => type === one.type))) found.push(list)
  }
  return found
}

/** True for a list of which no page takes an action out, whatever stands on it: no stretch of it holds two of a kind. */
function setsNothingTwice(list: readonly unknown[]): boolean {
  const named = list.filter(isRecord).map((one) => one.whatIf).filter((one) => typeof one === 'string')
  const later = laterOfKind(list, () => ({ whatIf: 'w_on_no_list', whatIfs: named.map((id) => ({ id, name: id })), compares: false }))
  return list.every((_, at) => !later(at))
}

/** The list that the command line and the tools make of everything that one command can ask at once, with a piece of work to follow or to let go. */
const everyFlag = (letsGo: boolean): object[] => [
  { type: 'factory', mode: 'factory', view: 'simulate', scenario: 's_watch', part: 'load', whatIf: 'w_pair', lens: 'cost', present: false, slide: 1 },
  { type: 'playback', do: 'play', beat: 2, ...(letsGo ? {} : { follow: 'lead' }), pick: 'reviewer' },
  speed(2),
  ...(letsGo ? [{ type: 'playback', do: 'allWork' }] : []),
  { type: 'playback', do: 'sendOne' },
  { type: 'playback', do: 'route' },
  { type: 'playback', do: 'luck', luck: 'worst' },
  { type: 'breakpoint', do: 'set', at: 'reviewer' },
]

describe('a list that sets nothing twice', () => {
  const PAGES = ['docs/api.md', 'docs/mcp.md', 'docs/cli.md', 'skills/superglass/SKILL.md', 'skills/superglass/show-the-view.md', 'skills/superglass/export-options.md', 'skills/superglass/mcp-tools.md', 'skills/superglass/run-and-commands.md']

  it('is every list of view actions that the pages write out', () => {
    expect(PAGES.filter(isThere)).toEqual(PAGES)
    const written = PAGES.flatMap((page) => listsWritten(read(page)))
    expect(written.length).toBe(22)
    expect(written.filter((list) => !setsNothingTwice(list))).toEqual([])
  })

  it('is what one command makes of all its flags at once, and a list of one', () => {
    expect([everyFlag(true), everyFlag(false), [speed(2)], [whatIf(null)]].every(setsNothingTwice)).toBe(true)
    expect(setsNothingTwice([speed(2), speed(4)])).toBe(false)
    expect(setsNothingTwice([whatIf('w_pair'), whatIf('w_slow')])).toBe(false)
  })
})
