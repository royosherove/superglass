// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryGraph, REDO_DELAY, useRun } from '../../../factory'
import { lineWithReviewer } from '../../../factory/engine/testcases'
import { factoryDoc, HOUR } from '../../../factory/engine/testkit'
import { bestOf, lucksText, namerOf, pairOf, sayFilling, sayLucks, sayOrder, sayPair, saySample, saySpread, sayStanding, tallyOf, typicalOf, worstOf } from '../../../factory/lucks'
import { luckChoices } from '../../../factory/lucks/choose'
import { countHere, counts, resetLucks, useLucks } from '../../../factory/lucks/live'
import { lucks } from '../../../factory/lucks/testkit'
import type { ArchDocument, Scenario } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { Card } from '../simulate/card/Card'
import { FEW_NOTE } from '../simulate/model/verdict'
import { initialSimulate, useSimulate } from '../simulate/store'
import { registerFactoryView } from '../slots'
import { LuckChooser } from './LuckChooser'
import { LuckStanding } from './LuckStanding'
import { LucksLine } from './LucksLine'
import { LucksMet } from './LucksMet'
import { LucksSpread } from './LucksSpread'
import { luckUnavailable, NO_TALLY, NOT_IN_SIGHT } from './commands'
import { lucksBlock, showLuck, tallyToChoose } from './show'

/**
 * Which luck is on the stage: the trigger at the end of the count's sentence, the
 * chooser, the standing, the what-if beside "No what-if", the spread of a row and the note that gives way, in
 * a DOM without layout, on the real runtime and the real engine with the page's own thread turned on, as the
 * count's own tests mount it (`Lucks.test.tsx`).
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Element.prototype.scrollIntoView ??= () => {}

/** A line with a reviewer and a working day of it, with one expectation and one what-if. */
function line(): ArchDocument {
  const spec = lineWithReviewer()
  const doc = factoryDoc(spec.shapes, spec.connectors)
  const day: Scenario = {
    id: 's_day',
    name: 'A working day',
    about: '',
    load: 'stream',
    starts: [],
    steps: [],
    changes: [],
    expects: [{ measure: 'done', is: 'over', value: 15 }],
    clock: { day: 0, hour: 9, lasts: 8 * HOUR, seed: 1 },
    whatIfs: [{ id: 'w_two', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }],
  }
  doc.factory = { scenarios: [day], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const q = (selector: string) => host.querySelector<HTMLElement>(selector)
const words = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const show = (node: ReactNode): void => act(() => root.render(node))
const name = () => namerOf(factoryGraph())
const settle = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
/** The kit's menu, where it is drawn (a layer of the page), row by row. */
const menuRows = (): string[] => [...document.querySelectorAll('.k-menu .k-menu__item')].map((el) => `${el.getAttribute('aria-checked') === 'true' ? '[x] ' : ''}${words(el.querySelector('.k-menu__label'))}${el.querySelector('.k-menu__note') ? `, ${words(el.querySelector('.k-menu__note'))}` : ''}`)
const menuHeads = (): string[] => [...document.querySelectorAll('.k-menu .k-menu__heading')].map(words)
/** A press by keyboard: the kit tells it from a pointer by a click with no detail. */
const press = (el: Element | null): void => act(() => (el as HTMLElement).click())
const pressRow = async (text: string): Promise<void> => {
  const row = [...document.querySelectorAll<HTMLElement>('.k-menu .k-menu__item')].find((el) => words(el).startsWith(text))
  if (!row) throw new Error(`no row "${text}": ${menuRows().join(' | ')}`)
  act(() => row.click())
  await settle(REDO_DELAY + 200)
}

beforeAll(() => {
  stopSync = startStoreSync()
})

afterAll(() => {
  stopSync()
})

beforeEach(() => {
  vi.useFakeTimers()
  resetLucks()
  Object.assign(counts, { asks: 0, runs: 0, dropped: 0, workers: 0 })
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] } })
  useDoc.getState().setDocument(line())
  localStorage.removeItem('superglass.simulate')
  useSimulate.setState(initialSimulate())
  act(() => {
    useUI.getState().setFactoryView('simulate')
    useRun.getState().wantPart('load')
    useRun.getState().ensure()
    vi.advanceTimersByTime(REDO_DELAY + 50)
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const menu of document.querySelectorAll('.k-menu')) menu.remove()
  resetLucks()
  countHere(false)
  vi.useRealTimers()
})

describe('the luck on the stage, at the end of the count\'s sentence', () => {
  it('draws nothing of this seat while no count is in: the block is as it was', async () => {
    show(
      <>
        <LucksLine short />
        <LuckStanding />
        <LuckStanding where="tab" />
        <LuckChooser label="Choose a run" look="button" />
        <dl>
          <div>
            <LucksSpread id="done" short={false} />
          </div>
        </dl>
      </>,
    )
    await settle(3000)
    expect(host.innerHTML).toBe('<dl><div></div></dl>')
    expect(tallyToChoose()).toBeNull()
    expect(showLuck('worst')).toBe(false)
    expect(lucksBlock()).toEqual({})
    expect(useRun.getState().run?.seed).toBe(1)
  })

  it('the trigger "Run 1 of 40" stands after the sentence, outside the status a screen reader hears, in both forms', async () => {
    countHere(true)
    show(<LucksLine short />)
    const block = q('[data-part="lucks"]')!
    // While the forty fill there is no trigger.
    expect(block.querySelector('.lucks-choose')).toBeNull()
    await settle(20_000)
    const tally = useLucks.getState().tally!
    const status = block.querySelector('[role="status"]')!
    expect(words(status)).toBe(sayLucks(tally, name(), 1))
    expect(block.querySelectorAll('[role="status"]')).toHaveLength(1)
    const trigger = block.querySelector<HTMLButtonElement>('button.lucks-choose')!
    expect(words(trigger)).toBe('Run 1 of 40')
    expect(status.contains(trigger)).toBe(false)
    // Directly after the sentence: the two are one run of text.
    expect(status.nextElementSibling).toBe(trigger.closest('[data-part="lucks-chooser"]'))
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    show(<LucksLine short={false} />)
    expect(words(q('[data-part="lucks"] button.lucks-choose'))).toBe('Run 1 of 40')
  })

  it('opens the chooser: the standing at its head, what each luck came to, the one on the stage ticked, the order and the sample at its foot', async () => {
    countHere(true)
    show(<LucksLine short />)
    await settle(20_000)
    const tally = useLucks.getState().tally!
    press(q('button.lucks-choose'))
    expect(q('button.lucks-choose')?.getAttribute('aria-expanded')).toBe('true')
    const rows = luckChoices(tally, 1, 1, name())
    expect(menuRows()).toEqual(rows.map((row) => `${row.onStage ? '[x] ' : ''}${row.say}`))
    expect(rows.slice(0, 3).map((row) => row.id)).toEqual(['worst', 'typical', 'best'])
    expect(rows.at(-2)?.say).toBe('The next: run 2')
    expect(rows.at(-1)?.say).toBe("The scenario's own: run 1")
    expect(menuRows().at(-1)).toBe("[x] The scenario's own: run 1")
    expect(menuHeads()).toEqual([sayStanding(tally, 1), sayOrder(), saySample()])
    // Esc closes it and changes nothing.
    const runs = counts.runs
    act(() => void document.querySelector('.k-menu')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(document.querySelector('.k-menu')).toBeNull()
    expect(useRun.getState().run?.seed).toBe(1)
    expect(counts.runs).toBe(runs)
  })

  it('the trigger\'s tooltip is the standing, and stays away while its menu is open', async () => {
    countHere(true)
    show(<LucksLine short />)
    await settle(20_000)
    const tally = useLucks.getState().tally!
    const tip = (): string[] => [...document.querySelectorAll('[role="tooltip"]')].map(words)
    /** The pointer comes to rest on an element: React hears a pointer entering as `pointerover`. */
    const hover = (el: Element | null): void => act(() => void el?.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    const leave = (el: Element | null): void => act(() => void el?.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body })))
    hover(q('button.lucks-choose'))
    await settle(1000)
    expect(tip()).toEqual([sayStanding(tally, 1)])
    leave(q('button.lucks-choose'))
    await settle(100)
    expect(tip()).toEqual([])
    // The menu open: the pointer comes into it (the menu is the trigger's child to React) and rests there.
    press(q('button.lucks-choose'))
    await settle(50)
    expect(document.querySelector('.k-menu')).not.toBeNull()
    hover(document.querySelector('.k-menu .k-menu__item'))
    hover(q('[data-part="lucks-chooser"]'))
    await settle(1500)
    expect(tip()).toEqual([])
    act(() => void document.querySelector('.k-menu')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await settle(100)
    expect(document.querySelector('.k-menu')).toBeNull()
    // Closed again, the trigger says its standing as before.
    leave(q('button.lucks-choose'))
    hover(q('button.lucks-choose'))
    await settle(1000)
    expect(tip()).toEqual([sayStanding(tally, 1)])
  })

  it('"Choose a run" has no tooltip: the standing stands in words directly above it', async () => {
    countHere(true)
    show(
      <>
        <LucksLine short />
        <LuckStanding where="tab" />
      </>,
    )
    await settle(20_000)
    expect(words(q('[data-where="tab"] .lucks-standing-say'))).toBe(sayStanding(useLucks.getState().tally!, 1))
    act(() => void q('[data-where="tab"] button.lucks-choose-button')?.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    await settle(1500)
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
  })

  it('a row puts its luck on the stage and no count is made again; "The next" is the luck after it; the scenario\'s own brings it back', async () => {
    countHere(true)
    show(
      <>
        <LucksLine short />
        <LuckStanding where="tab" />
      </>,
    )
    await settle(20_000)
    const tally = useLucks.getState().tally!
    const first = useRun.getState().run!
    const { asks, runs } = counts
    const worst = worstOf(tally)!
    press(q('[data-part="lucks"] button.lucks-choose'))
    await pressRow('The worst')
    expect(useRun.getState().run?.seed).toBe(worst)
    expect(useLucks.getState().tally).toBe(tally)
    expect([counts.asks, counts.runs]).toEqual([asks, runs])
    expect(words(q('[data-part="lucks"] button.lucks-choose'))).toBe(`Run ${worst} of 40`)
    // The standing in the tab's foot follows, with "Choose a run" and the sample.
    expect(words(q('[data-where="tab"] .lucks-standing-say'))).toBe(sayStanding(tally, worst))
    expect(words(q('[data-where="tab"] .lucks-standing-say'))).toMatch(new RegExp(`^Run ${worst}: the worst of the 40 runs, by `))
    expect(words(q('[data-where="tab"] button.lucks-choose-button'))).toBe('Choose a run')
    expect(words(q('[data-where="tab"] .lucks-sample'))).toBe(saySample())
    // The same chooser from the tab's button: the typical one, then the best.
    press(q('[data-where="tab"] button.lucks-choose-button'))
    expect(menuRows()[0]).toMatch(/^\[x\] The worst: run /)
    await pressRow('The typical one')
    expect(useRun.getState().run?.seed).toBe(typicalOf(tally))
    press(q('[data-part="lucks"] button.lucks-choose'))
    await pressRow('The best')
    expect(useRun.getState().run?.seed).toBe(bestOf(tally))
    // "The next" is what "Other luck" is: the luck on the stage plus one.
    const best = bestOf(tally)!
    press(q('[data-part="lucks"] button.lucks-choose'))
    await pressRow('The next')
    expect(useRun.getState().run?.seed).toBe(best + 1)
    press(q('[data-part="lucks"] button.lucks-choose'))
    await pressRow("The scenario's own")
    const back = useRun.getState().run!
    expect(back.seed).toBe(1)
    expect(back.id).toBe(first.id)
    expect(back.totals).toEqual(first.totals)
    expect(useLucks.getState().tally).toBe(tally)
  })

  it('a luck that is not one of the forty says so, and the chooser still leads back', async () => {
    countHere(true)
    show(
      <>
        <LucksLine short={false} />
        <LuckStanding />
      </>,
    )
    await settle(20_000)
    act(() => useRun.getState().rerun({ seed: 41 }))
    await settle(REDO_DELAY + 20_000)
    const tally = useLucks.getState().tally!
    expect(useRun.getState().run?.seed).toBe(41)
    expect(words(q('.lucks-say'))).toMatch(/; run 41 is not one of them\.$/)
    expect(words(q('[data-part="lucks-standing"] .lucks-standing-say'))).toBe('Run 41: not one of the 40 runs counted (1 to 40).')
    expect(q('[data-part="lucks-standing"]')?.getAttribute('data-where')).toBe('card')
    // On the card the standing has no line about the sample: the tab says it.
    expect(q('[data-part="lucks-standing"] .lucks-sample')).toBeNull()
    press(q('[data-part="lucks"] button.lucks-choose'))
    expect(menuHeads()[0]).toBe('Run 41: not one of the 40 runs counted (1 to 40).')
    expect(menuRows().filter((row) => row.startsWith('[x]'))).toEqual([])
    expect(menuRows().at(-2)).toBe('The next: run 42')
    await pressRow("The scenario's own")
    expect(useRun.getState().run?.seed).toBe(1)
    expect(useLucks.getState().tally?.summaries.map((one) => one.seed)).toEqual(tally.summaries.map((one) => one.seed))
  })

  it('where every luck gives the same run there is no trigger, no standing and no chooser', async () => {
    show(
      <>
        <LucksLine short={false} />
        <LuckStanding where="tab" />
        <LuckChooser label="Choose a run" look="button" />
      </>,
    )
    const same = tallyOf(lucks(1, 40, () => ({ kind: 'keepsUp', totals: { cost: 10 } })), { expects: [] })
    act(() => useLucks.setState({ state: 'in', tally: same, done: 40, of: 40, stage: 1 }))
    expect(same.same).toBe(true)
    expect(host.querySelector('.lucks-choose, .lucks-choose-button, [data-part="lucks-standing"], [data-part="lucks-chooser"]')).toBeNull()
    expect(showLuck('best')).toBe(false)
  })
})

describe('a what-if beside "No what-if", the spread of a row, the count under a finding, the note that gives way', () => {
  it('the pair stands after the count\'s sentence in the unfolded form, says how far the other forty are meanwhile, and is not on the short card', async () => {
    countHere(true)
    show(<LucksLine short={false} />)
    await settle(20_000)
    expect(q('[data-part="lucks-pair"]')).toBeNull()
    act(() => useRun.getState().setWhatIf('w_two'))
    await settle(REDO_DELAY + 40_000)
    const { tally, without } = useLucks.getState()
    expect(useLucks.getState().state).toBe('in')
    // The store as it stands while the forty with no what-if still fill: the place says how far they are.
    act(() => useLucks.setState({ without: null, withoutDone: 12 }))
    expect(words(q('[data-part="lucks-pair"]'))).toBe('With no what-if: 12 of 40 runs worked out')
    expect(q('[data-part="lucks-pair"]')?.getAttribute('data-lucks')).toBe('filling')
    // A text copied at this moment carries no block: it is whole, with the pair's line, or it is not there.
    expect(lucksBlock()).toEqual({})
    act(() => useLucks.setState({ without, withoutDone: 40 }))
    expect(useRun.getState().run?.whatIf?.id).toBe('w_two')
    expect(tally).not.toBeNull()
    expect(without).not.toBeNull()
    const pair = pairOf(tally!, without!)!
    const said = sayPair(pair, without!, name())
    expect(said).not.toBeNull()
    expect(words(q('[data-part="lucks-pair"]'))).toBe(said)
    expect(q('[data-part="lucks-pair"]')?.getAttribute('data-row')).toBe(pair.row)
    expect(said).not.toMatch(/better|worse|%/)
    // After the sentence and its trigger, before the small line.
    const block = q('[data-part="lucks"]')!
    expect([...block.children].map((el) => el.className.split(' ')[0])).toEqual(expect.arrayContaining(['lucks-say', 'lucks-chooser', 'lucks-pair']))
    expect([...block.children].findIndex((el) => el.classList.contains('lucks-pair'))).toBeGreaterThan([...block.children].findIndex((el) => el.classList.contains('lucks-chooser')))
    // The copied text carries the block, with the pair as its second line.
    const text = lucksBlock().lucks!.split('\n')
    expect(text[0]).toBe('Over 40 runs (1 to 40):')
    expect(text[2]).toBe(`- ${said}`)
    expect(text.filter((_, index) => index !== 2).join('\n')).toBe(lucksText({ tally: tally!, scenario: useRun.getState().run!.scenario, graph: factoryGraph(), stage: 1 }))
    // The short form with a what-if on the stage: no block at all, so no pair and no trigger.
    show(<LucksLine short />)
    await settle(100)
    expect(q('[data-part="lucks"]')).toBeNull()
    expect(q('[data-part="lucks-pair"], .lucks-choose')).toBeNull()
  })

  it('a row says its spread where it matters, in the unfolded card only, and never for People or Escaped', async () => {
    countHere(true)
    show(
      <>
        <LucksLine short={false} />
        <dl>
          {(['done', 'leadTime', 'cost', 'waitsMost', 'people', 'escaped'] as const).map((id) => (
            <div key={id} data-row={id}>
              <LucksSpread id={id} short={false} />
            </div>
          ))}
          <div data-row="short">
            <LucksSpread id="done" short />
          </div>
        </dl>
      </>,
    )
    await settle(20_000)
    const tally = useLucks.getState().tally!
    for (const row of ['done', 'leadTime', 'cost', 'waitsMost'] as const) {
      const said = saySpread(tally, row, name())
      const drawn = q(`[data-row="${row}"] [data-part="lucks-spread"]`)
      expect(drawn === null ? null : words(drawn), row).toBe(said)
      if (drawn) expect(drawn.tagName, row).toBe('DD')
    }
    // This load's Done differs between lucks: its spread is said, with its middle.
    expect(words(q('[data-row="done"] [data-part="lucks-spread"]'))).toMatch(/^\d+ to \d+ done across 40 runs; \d+ in the middle$/)
    expect(q('[data-row="people"] [data-part="lucks-spread"]')).toBeNull()
    expect(q('[data-row="escaped"] [data-part="lucks-spread"]')).toBeNull()
    expect(q('[data-row="short"] [data-part="lucks-spread"]')).toBeNull()
  })

  it('the line under an expectation says where it stands', async () => {
    countHere(true)
    show(
      <>
        <LucksMet index={0} />
        <p>
          <LucksMet index={0} where="card" />
        </p>
      </>,
    )
    await settle(20_000)
    const lines = [...host.querySelectorAll('[data-part="lucks-met"]')]
    expect(lines.map((el) => el.getAttribute('data-where'))).toEqual(['tab', 'card'])
    expect(words(lines[1])).toBe(words(lines[0]))
    expect(words(lines[1])).toMatch(/^Met on /)
  })

  it('the card\'s note about few pieces of work gives way once the count is in, and stands with none', async () => {
    act(() => useSimulate.getState().foldCard(false))
    show(<Card />)
    await settle(3000)
    const notes = (): string[] => [...host.querySelectorAll('[data-part="note"]')].map(words)
    // With no count (nothing can be worked out beside the stage here) the card is to the letter what it was.
    expect(useLucks.getState().state).toBe('none')
    expect(notes()).toContain(FEW_NOTE)
    expect(FEW_NOTE).toBe('Few pieces of work: different chances change this a good deal.')
    expect(host.querySelector('[data-part^="lucks"], .lucks-choose')).toBeNull()
    act(() => root.unmount())
    root = createRoot(host)
    countHere(true)
    show(<Card />)
    await settle(20_000)
    expect(useLucks.getState().state).toBe('in')
    expect(notes()).not.toContain(FEW_NOTE)
    // While the next count is worked out the last one stands, and the note does not come back for that moment.
    const counted = useLucks.getState().tally
    act(() => useLucks.setState({ state: 'filling', tally: null, last: counted }))
    expect(notes()).not.toContain(FEW_NOTE)
    act(() => useLucks.setState({ state: 'in', tally: counted, last: null }))
    // Unfolded, the standing stands under the model line, and the verdict's block holds nothing of this feature.
    expect(words(q('[data-part="lucks-standing"] .lucks-standing-say'))).toBe(sayStanding(useLucks.getState().tally!, 1))
    expect(q('[data-part="model"]')?.nextElementSibling).toBe(q('[data-part="lucks-standing"]'))
    expect(q('[data-part="verdict"]')?.querySelector('[data-part^="lucks"], .lucks-choose, .lucks-chooser')).toBeNull()
    expect(q('[data-part="verdict"]')?.nextElementSibling).toBe(q('[data-part="lucks"]'))
  })
})

describe('what stands in the Simulate tab asks for a count only while the tab is in sight', () => {
  /** The side panel has the open view's own tab: the view has put a panel there, as Simulate does. */
  let unregister: () => void = () => {}

  beforeEach(() => {
    unregister = registerFactoryView('simulate', { Panel: () => null })
    act(() => useUI.setState({ sidePanel: 'view', showUI: true }))
  })

  afterEach(() => {
    unregister()
    act(() => useUI.setState({ sidePanel: 'design', showUI: true }))
  })

  const tab = (
    <>
      <LuckStanding where="tab" />
      <LucksMet index={0} />
    </>
  )

  it('under another tab of the side panel the standing and the line under an expectation ask for none, also when a what-if comes onto the stage; in sight they ask and say it', async () => {
    countHere(true)
    act(() => useUI.getState().setSidePanel('design'))
    show(tab)
    await settle(20_000)
    expect(counts.asks).toBe(0)
    expect(useLucks.getState().state).toBe('none')
    expect(host.innerHTML).toBe('')
    act(() => useRun.getState().setWhatIf('w_two'))
    await settle(REDO_DELAY + 20_000)
    expect(useRun.getState().run?.whatIf?.id).toBe('w_two')
    expect(counts).toEqual({ asks: 0, runs: 0, dropped: 0, workers: 0 })
    // The tab comes into sight: the count of the run on the stage is asked, and both say it.
    act(() => useUI.getState().setSidePanel('view'))
    await settle(40_000)
    expect(useLucks.getState().state).toBe('in')
    expect(counts.asks).toBe(1)
    expect(words(q('[data-part="lucks-standing"] .lucks-standing-say'))).toBe(sayStanding(useLucks.getState().tally!, 1))
    expect(words(q('[data-part="lucks-met"]'))).toMatch(/^Met on /)
  })

  it('out of sight again the count goes from the store, so that no command reads it where nothing shows it; back in sight it is there with no run', async () => {
    countHere(true)
    show(tab)
    await settle(20_000)
    const tally = useLucks.getState().tally
    expect(useLucks.getState().state).toBe('in')
    expect(tallyToChoose()).toBe(tally)
    for (const hide of [() => useUI.getState().setSidePanel('agent'), () => useUI.setState({ showUI: false })]) {
      act(hide)
      await settle(300)
      expect(useLucks.getState().state).toBe('none')
      expect(tallyToChoose()).toBeNull()
      expect(showLuck('worst')).toBe(false)
      expect(host.innerHTML).toBe('')
      act(() => useUI.setState({ sidePanel: 'view', showUI: true }))
      await settle(300)
      expect(useLucks.getState().state).toBe('in')
      expect(useLucks.getState().tally).toBe(tally)
      expect(q('[data-part="lucks-standing"]')).not.toBeNull()
    }
    expect(counts.runs).toBe(40)
  })

  it('on the card the line under a finding asks whatever the side panel shows, and so does the count\'s own block', async () => {
    countHere(true)
    act(() => useUI.getState().setSidePanel('design'))
    show(
      <p>
        <LucksMet index={0} where="card" />
      </p>,
    )
    await settle(20_000)
    expect(useLucks.getState().state).toBe('in')
    expect(words(q('[data-part="lucks-met"]'))).toMatch(/^Met on /)
    show(<LucksLine short />)
    await settle(1000)
    expect(useLucks.getState().state).toBe('in')
    expect(q('[data-part="lucks"] .lucks-choose')).not.toBeNull()
  })

  it('in Simulate, where nothing on the screen shows a count, a luck command says what shows one, and while a count is on its way how far it is', async () => {
    countHere(true)
    act(() => useUI.getState().setSidePanel('design'))
    /** The card's count in its short or its whole form, and what stands in the Simulate tab. */
    const screen = (short: boolean): ReactNode => (
      <>
        <LucksLine short={short} />
        {tab}
      </>
    )
    // The short card with no what-if shows the count: the command runs.
    show(screen(true))
    await settle(20_000)
    expect(useLucks.getState().state).toBe('in')
    expect(luckUnavailable('worst')).toBeUndefined()
    // A what-if comes onto the stage: the short card shows no count, and the tab is under "Design".
    act(() => useRun.getState().setWhatIf('w_two'))
    await settle(REDO_DELAY + 20_000)
    expect(useRun.getState().run?.whatIf?.id).toBe('w_two')
    expect(useLucks.getState()).toMatchObject({ state: 'none', why: null })
    expect(luckUnavailable('worst')).toBe(NOT_IN_SIGHT)
    expect(showLuck('worst')).toBe(false)
    // The Simulate tab is opened: while its count is on its way the sentence says how far it is.
    act(() => useUI.getState().setSidePanel('view'))
    const { state, done, of } = useLucks.getState()
    expect(state).toBe('filling')
    expect(luckUnavailable('worst')).toBe(sayFilling(done, of))
    await settle(40_000)
    expect(useLucks.getState().state).toBe('in')
    expect(luckUnavailable('worst')).toBeUndefined()
    // Under "Agent"; then "More" on the card, and "Less".
    act(() => useUI.getState().setSidePanel('agent'))
    await settle(300)
    expect(luckUnavailable('worst')).toBe(NOT_IN_SIGHT)
    show(screen(false))
    await settle(20_000)
    expect(useLucks.getState().state).toBe('in')
    expect(luckUnavailable('worst')).toBeUndefined()
    show(screen(true))
    await settle(300)
    expect(useLucks.getState()).toMatchObject({ state: 'none', why: null })
    expect(luckUnavailable('worst')).toBe(NOT_IN_SIGHT)
    // The interface hidden: nothing shows a count either, and the command cannot run. What it says there is
    // Simulate's own sentence, read from the registry, which this file does not make (`commands.test.ts`).
    act(() => useUI.setState({ sidePanel: 'view' }))
    await settle(20_000)
    expect(luckUnavailable('worst')).toBeUndefined()
    act(() => useUI.setState({ showUI: false }))
    await settle(300)
    expect(luckUnavailable('worst')).toBeDefined()
    // In another view (nothing of Simulate is on the screen there) the brief's sentence stays.
    show(null)
    await settle(300)
    act(() => useUI.getState().setFactoryView('bottleneck'))
    expect(luckUnavailable('worst')).toBe(NO_TALLY)
  })
})
