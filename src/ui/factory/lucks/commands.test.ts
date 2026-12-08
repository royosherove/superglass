// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { shortcutSections } from '../../../commands/cheatsheet/model'
import { registerViewCommands } from '../../../commands/defs/factory'
import { registerAllCommands } from '../../../commands/defs/index'
import { resetApp, ui } from '../../../commands/defs/testkit'
import { FACTORY_ONLY } from '../../../commands/interface'
import { commandMeta, commandUnavailable } from '../../../commands/meta'
import { paletteRows } from '../../../commands/palette/model'
import { allCommands, chordConflicts, getCommand, isEnabled, runCommand } from '../../../commands/registry'
import { openScenario, REDO_DELAY, useRun } from '../../../factory'
import { lineWithReviewer } from '../../../factory/engine/testcases'
import { factoryDoc, HOUR } from '../../../factory/engine/testkit'
import { bestOf, sayFilling, sayWhyNot, tallyOf, typicalOf, worstOf } from '../../../factory/lucks'
import type { LuckTally } from '../../../factory/lucks'
import { countHere, counts, resetLucks, useLucks, wantLucks } from '../../../factory/lucks/live'
import { lucks } from '../../../factory/lucks/testkit'
import { createDocument } from '../../../model/defaults'
import type { ArchDocument, Scenario } from '../../../model/types'
import { simulateCommands } from '../simulate/commands'
import { LUCK_COMMANDS, luckUnavailable, NO_TALLY, NOT_IN_SIGHT, OWN_IS_SHOWN, SAME_RUN } from './commands'
import { lucksBlock, showLuck } from './show'

/**
 * The four commands of "which luck is on the stage", in the registry as the app
 * makes it in Simulate (the shared commands and that view's own), on the real runtime and the real engine: their
 * titles, that each puts its luck on the stage, every reason a greyed one gives, and in Basic the other
 * interface's reason and no row in the cheat sheet. The count is laid into the store by hand: how a count is
 * made has tests of its own.
 */

vi.mock('../../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../../persistence', () => ({
  startNewDocument: vi.fn(),
  openFromFile: vi.fn(async () => {}),
  saveToFile: vi.fn(),
  saveRunToFile: vi.fn(async () => true),
}))
vi.mock('../../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false), onStageClick: vi.fn(() => () => {}) }))

const IDS = ['run.luck.worst', 'run.luck.typical', 'run.luck.best', 'run.luck.own'] as const

/** A line with a reviewer and a working day of it: a load, so luck plays a part. */
function line(): ArchDocument {
  const spec = lineWithReviewer()
  const doc = factoryDoc(spec.shapes, spec.connectors)
  const day: Scenario = { id: 's_day', name: 'A working day', about: '', load: 'stream', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 8 * HOUR, seed: 1 }, whatIfs: [] }
  doc.factory = { scenarios: [day], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

/** Forty runs written by hand: all keep up, and the slow lead time says which is the worst (run 7), the best (run 30). */
function tally(): LuckTally {
  return tallyOf(
    lucks(1, 40, (seed) => ({ kind: 'keepsUp', totals: { leadTime: { typical: 600, slow: seed === 7 ? 9000 : seed === 30 ? 700 : 1200 + seed } } })),
    { expects: [] },
  )
}

const countIn = (count: LuckTally = tally()): void => useLucks.setState({ state: 'in', tally: count, done: count.of, of: 40, stage: useRun.getState().run?.seed ?? null })
const enabled = (id: string): boolean => isEnabled(getCommand(id)!)
const seed = (): number | undefined => useRun.getState().run?.seed

/** A drawing in Simulate, with the run of its load on the stage. */
function simulate(doc: ArchDocument): void {
  resetApp(doc)
  ui().setAppMode('factory')
  ui().setFactoryView('simulate')
  useRun.getState().wantPart('load')
  useRun.getState().ensure()
  vi.advanceTimersByTime(REDO_DELAY + 50)
}

/** All four are greyed, say this sentence and do nothing. */
function allSay(sentence: string): void {
  for (const id of IDS) {
    expect(enabled(id), id).toBe(false)
    expect(commandUnavailable(id), id).toBe(sentence)
    expect(runCommand(id), id).toBe(false)
  }
}

/** What Simulate's own "What if…" says where it cannot run. */
function whatIfSays(): string {
  expect(enabled('simulate.whatIf.new')).toBe(false)
  return commandUnavailable('simulate.whatIf.new')!
}

beforeAll(() => {
  registerAllCommands()
  registerViewCommands('simulate', simulateCommands())
})

beforeEach(() => {
  vi.useFakeTimers()
  resetLucks()
  simulate(line())
})

afterEach(() => {
  resetLucks()
  countHere(false)
  vi.useRealTimers()
})

describe('the four commands of a luck on the stage', () => {
  it('are in the registry by their titles, in the group Factory, of the AI factory interface, with no chord', () => {
    expect(IDS.map((id) => getCommand(id)?.title)).toEqual(['Show the worst of the 40 runs', 'Show the typical one of the 40 runs', 'Show the best of the 40 runs', "Go back to the scenario’s own run"])
    expect(Object.values(LUCK_COMMANDS)).toEqual([...IDS])
    for (const id of IDS) {
      const command = getCommand(id)!
      expect(command.group, id).toBe('Factory')
      expect(command.keys ?? [], id).toEqual([])
      expect(command.keywords, id).toBe('luck seed chance worst best typical median')
      expect(command.hidden, id).not.toBe(true)
      expect(commandMeta(id), id).toMatchObject({ only: 'factory' })
    }
    // They stand together, directly after the shared commands of the factory: after "Run it again", before "Open a recorded run".
    const ids = allCommands().map((command) => command.id)
    expect(ids.slice(ids.indexOf('run.luck.worst'), ids.indexOf('run.luck.worst') + 5)).toEqual([...IDS, 'run.open'])
    expect(ids.indexOf('run.again')).toBeLessThan(ids.indexOf('run.luck.worst'))
    // No chord has two commands because of them.
    expect(chordConflicts().filter((conflict) => conflict.ids.some((id) => id.startsWith('run.luck.')))).toEqual([])
  })

  it('each puts its luck on the stage, by the tally\'s own order, and makes no count', () => {
    expect(useRun.getState().status).toBe('ready')
    expect(seed()).toBe(1)
    const count = tally()
    countIn(count)
    expect([worstOf(count), typicalOf(count), bestOf(count)]).toEqual([7, typicalOf(count), 30])
    for (const id of ['run.luck.worst', 'run.luck.typical', 'run.luck.best'] as const) expect(enabled(id), id).toBe(true)
    expect(runCommand('run.luck.worst')).toBe(true)
    expect(seed()).toBe(7)
    expect(runCommand('run.luck.typical')).toBe(true)
    expect(seed()).toBe(typicalOf(count))
    expect(runCommand('run.luck.best')).toBe(true)
    expect(seed()).toBe(30)
    expect(runCommand('run.luck.own')).toBe(true)
    expect(seed()).toBe(openScenario().clock.seed)
    // The count in the store is the one that was laid there: nothing asked for another.
    expect(useLucks.getState().tally).toBe(count)
  })

  it('the scenario\'s own luck is greyed while it is on the stage, and says so', () => {
    countIn()
    expect(enabled('run.luck.own')).toBe(false)
    expect(commandUnavailable('run.luck.own')).toBe(OWN_IS_SHOWN)
    expect(OWN_IS_SHOWN).toBe("The scenario’s own run is shown")
    expect(runCommand('run.luck.own')).toBe(false)
    runCommand('run.luck.worst')
    expect(enabled('run.luck.own')).toBe(true)
    expect(commandUnavailable('run.luck.own')).toBeUndefined()
  })

  it('with no count in, all four are greyed: in another view they say where the forty are worked out, in Simulate itself what shows the count', () => {
    expect(useLucks.getState()).toMatchObject({ state: 'none', why: null })
    // In another view (what work waits for, after Simulate): the brief's sentence.
    ui().setFactoryView('bottleneck')
    allSay(NO_TALLY)
    expect(NO_TALLY).toBe('The 40 runs are worked out in Simulate: open it first')
    // In Simulate itself nothing on the screen shows a count here (no component is mounted): "open it first"
    // would not be true of a view that is open, and the sentence names what shows the count.
    ui().setFactoryView('simulate')
    allSay(NOT_IN_SIGHT)
    expect(NOT_IN_SIGHT).toBe('Press More on the card or open the Simulate tab first')
    expect(seed()).toBe(1)
    // And in every other view the brief's sentence.
    for (const view of ['build', 'story', 'observe', 'bottleneck'] as const) {
      ui().setFactoryView(view)
      allSay(NO_TALLY)
    }
  })

  it('in Simulate, while a count is on its way, all four say how far it is, as the card says it', () => {
    // The last count stands on the card meanwhile: it is no count of the run on the stage.
    useLucks.setState({ state: 'filling', tally: null, last: tally(), done: 12, of: 40 })
    allSay(sayFilling(12, 40))
  })

  it.each(['alone', 'fault', 'unproven'] as const)('in Simulate, where a count is refused (%s), all four say the card\'s line for it, without its full stop', (why) => {
    useLucks.setState({ state: 'none', tally: null, last: null, why })
    allSay(sayWhyNot(why).slice(0, -1))
  })

  it.each([
    ['no shape at all', () => createDocument('Empty')],
    ['shapes, none of which takes part in a run', () => factoryDoc([{ id: 'note', label: 'A note', role: 'none' }], [])],
  ])('in Simulate, on a drawing with %s, all four say what Simulate\'s own "What if…" says there', (_drawing, drawing) => {
    simulate(drawing())
    allSay(whatIfSays())
  })

  it('in Simulate, with the interface hidden, all four say what Simulate\'s own "What if…" says there', () => {
    ui().setShowUI(false)
    allSay(whatIfSays())
  })

  it('in another view all four say where the forty are worked out, whatever stops a count in Simulate', () => {
    const stops: Array<() => void> = [
      () => useLucks.setState({ state: 'filling', tally: null, last: tally() }),
      () => useLucks.setState({ state: 'none', tally: null, last: null, why: 'fault' }),
      () => ui().setShowUI(false),
    ]
    for (const stop of stops) {
      stop()
      ui().setFactoryView('bottleneck')
      allSay(NO_TALLY)
      ui().setFactoryView('simulate')
    }
  })

  it('where every luck gives the same run, all four are greyed and say that nothing is left to chance', () => {
    const same = tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp', totals: { cost: 10 } })), { expects: [] })
    expect(same.same).toBe(true)
    countIn(same)
    for (const id of IDS) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(SAME_RUN)
    }
    expect(SAME_RUN).toBe('Every run comes out the same: nothing is left to chance')
  })

  it('where `run.again` is greyed, all four are greyed with that command\'s own reason, count or no count', () => {
    countIn()
    useRun.getState().setPart('lead')
    vi.advanceTimersByTime(REDO_DELAY + 50)
    expect(enabled('run.again')).toBe(false)
    const reason = commandUnavailable('run.again')
    expect(reason).toBe('One piece of work goes the main way: chance plays no part')
    for (const id of IDS) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(reason)
      expect(runCommand(id), id).toBe(false)
    }
  })

  it('in Basic each is the other interface\'s: greyed with that reason in the palette, and in no row of the cheat sheet', () => {
    countIn()
    ui().setAppMode('basic')
    for (const id of IDS) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(FACTORY_ONLY)
      expect(runCommand(id), id).toBe(false)
      const row = paletteRows(allCommands(), getCommand(id)!.title).find((one) => one.type === 'command' && one.command.id === id)
      expect(row, id).toMatchObject({ enabled: false, blocked: true, hint: FACTORY_ONLY })
    }
    // The word "luck" finds them there, each the other interface's.
    const found = paletteRows(allCommands(), 'luck').flatMap((row) => (row.type === 'command' && row.command.id.startsWith('run.luck.') ? [`${row.command.id}: ${row.enabled ? 'enabled' : row.hint}`] : []))
    expect(found.sort()).toEqual(IDS.map((id) => `${id}: ${FACTORY_ONLY}`).sort())
    for (const singleKeys of [true, false]) {
      for (const appMode of ['basic', 'factory'] as const) {
        const rows = shortcutSections(allCommands(), singleKeys, { appMode, factoryView: 'simulate' }).flatMap((section) => section.rows)
        // No chord, so no row: the cheat sheet lists what has a key.
        expect(rows.filter((row) => row.key.startsWith('run.luck.')), appMode).toEqual([])
      }
    }
    expect(seed()).toBe(1)
  })

  it('the palette finds them by "worst", "typical" and "best"', () => {
    countIn()
    for (const [word, id] of [['worst', 'run.luck.worst'], ['typical', 'run.luck.typical'], ['best', 'run.luck.best'], ['median', 'run.luck.typical']] as const) {
      const rows = paletteRows(allCommands(), word).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
      expect(rows, word).toContain(id)
    }
  })
})

describe('the count the four commands read is the count of the run on the stage', () => {
  /** The same line with a what-if, and a second scenario with a load of its own. */
  function two(): ArchDocument {
    const doc = line()
    const day = doc.factory!.scenarios[0]
    day.whatIfs = [{ id: 'w_two', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }]
    doc.factory!.scenarios.push({ ...day, id: 's_long', name: 'A long day', clock: { ...day.clock, lasts: 12 * HOUR }, whatIfs: [] })
    return doc
  }

  /** A count made by the page's half itself, as a component that shows one asks for it (the page's own thread: Node has no worker). */
  async function shown(): Promise<() => void> {
    countHere(true)
    const stop = wantLucks()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(useLucks.getState().state).toBe('in')
    return stop
  }

  /** No count is in: all four are greyed with the sentence of the view that is open (in Simulate itself, its own). */
  const allSayNoTally = (sentence: string = NO_TALLY): void => {
    allSay(sentence)
    expect(luckUnavailable('worst')).toBe(sentence)
    expect(showLuck('worst')).toBe(false)
    // And no block of another run's count in a copied text.
    expect(lucksBlock()).toEqual({})
  }

  beforeEach(() => {
    simulate(two())
    Object.assign(counts, { asks: 0, runs: 0, dropped: 0, workers: 0 })
  })

  it('while a component shows the count, each command reads it; once the last one has gone, another scenario gets no luck of the old forty', async () => {
    const stop = await shown()
    expect(luckUnavailable('worst')).toBeUndefined()
    expect(lucksBlock().lucks).toMatch(/^Over 40 runs \(1 to 40\):/)
    // The view Bottleneck after Simulate: nothing shows a count any more, and the load stays on the stage.
    stop()
    ui().setFactoryView('bottleneck')
    await vi.advanceTimersByTimeAsync(300)
    expect(useLucks.getState().state).toBe('none')
    allSayNoTally()
    // Another scenario there, by the store its picker writes to.
    ui().setScenario('s_long')
    await vi.advanceTimersByTimeAsync(REDO_DELAY + 50)
    expect(useRun.getState().run?.scenario.id).toBe('s_long')
    expect(useRun.getState().status).toBe('ready')
    allSayNoTally()
    expect(seed()).toBe(1)
    expect(counts.asks).toBe(1)
  })

  it('a what-if put on the stage where nothing shows a count gets no luck of the forty with none, at once and when its run is ready; in Simulate the four say where a count is shown', async () => {
    const stop = await shown()
    stop()
    // In the moment after the last component went: the count goes with the change, not a moment later. The view
    // is Simulate (the short card with a what-if, the side panel on another tab): the sentence of Simulate's own.
    useRun.getState().setWhatIf('w_two')
    expect(ui().factoryView).toBe('simulate')
    allSayNoTally(NOT_IN_SIGHT)
    await vi.advanceTimersByTimeAsync(REDO_DELAY + 50)
    expect(useRun.getState().run?.whatIf?.id).toBe('w_two')
    allSayNoTally(NOT_IN_SIGHT)
    expect(seed()).toBe(1)
    expect(counts.asks).toBe(1)
    // Something shows a count again (the whole card, the tab): while it is on its way the four say how far
    // it is, and once it is in they run.
    const again = wantLucks()
    const { state, done, of } = useLucks.getState()
    expect(state).toBe('filling')
    expect(luckUnavailable('worst')).toBe(sayFilling(done, of))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(useLucks.getState().state).toBe('in')
    expect(luckUnavailable('worst')).toBeUndefined()
    again()
  })

  it('back where a component shows the count of the run on the stage, the commands read that count', async () => {
    const stop = await shown()
    const first = useLucks.getState().tally!
    stop()
    await vi.advanceTimersByTimeAsync(300)
    ui().setScenario('s_long')
    await vi.advanceTimersByTimeAsync(REDO_DELAY + 50)
    const again = wantLucks()
    await vi.advanceTimersByTimeAsync(20_000)
    const long = useLucks.getState().tally!
    expect(useLucks.getState().state).toBe('in')
    expect(long).not.toBe(first)
    expect(luckUnavailable('worst')).toBeUndefined()
    expect(showLuck('worst')).toBe(true)
    await vi.advanceTimersByTimeAsync(REDO_DELAY + 50)
    expect(seed()).toBe(worstOf(long))
    again()
  })
})
