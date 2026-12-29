// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { REDO_DELAY, useRun } from '../../../factory'
import { lineWithReviewer } from '../../../factory/engine/testcases'
import { factoryDoc, HOUR } from '../../../factory/engine/testkit'
import { luckOf, sayLucks, sayLucksTip, sayMet, sayMixed, tallyDigest } from '../../../factory/lucks'
import { countHere, counts, resetLucks, useLucks } from '../../../factory/lucks/live'
import type { ArchDocument, Scenario } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { Card } from '../simulate/card/Card'
import { initialSimulate, useSimulate } from '../simulate/store'
import { LEGEND_GAP, legendHasRoom } from '../legendContent'
import { LucksLine } from './LucksLine'
import { LucksMet } from './LucksMet'
import { lucksBlock } from './show'

/**
 * The two components that show a count of forty runs, in a DOM without layout, on the real runtime and the
 * real engine, with the page's own thread turned on (jsdom has no `Worker`; with the thread off, which is how
 * every other test mounts them, they draw nothing and ask nothing). And the walk's rule held in a unit test:
 * beside the real card of Simulate the count fills and lands, and the words of the verdict's block and of the
 * model line are what they were.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Element.prototype.scrollIntoView ??= () => {}

/**
 * A line with a reviewer, a working day of it with one expectation. Over its forty runs the expectation is met
 * on some and not on all, and the verdict is of two sentences on its own luck, run 1 ("Keeps up, with little
 * to spare" and how busy Reviewer is), and of one on run 6 ("Keeps up"): the tests of the small line hold both.
 */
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
/** The pointer comes to rest on an element: React hears a pointer entering as `pointerover`. */
const hover = (el: Element): void => act(() => void el.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
/** Lets the page's own thread work: it gives way on timers. */
const settle = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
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
  resetLucks()
  countHere(false)
  vi.useRealTimers()
})

describe('the count after the verdict (LucksLine)', () => {
  it('draws no element and asks nothing where nothing can be worked out: every other test mounts it so', async () => {
    show(<LucksLine short />)
    await settle(5000)
    expect(q('[data-part="lucks"]')).toBeNull()
    expect(host.innerHTML).toBe('')
    expect(counts.asks).toBe(0)
    expect(useLucks.getState().state).toBe('none')
  })

  it('names the shape that the work falls behind at as the stage draws it, in the sentence and in the list of runs; the copied text has the name of the file', async () => {
    countHere(true)
    const slow = line()
    slow.nodes.reviewer.factory = { ...slow.nodes.reviewer.factory, takes: 4 * HOUR }
    slow.phases = [{ id: 'p_first', name: 'First' }, { id: 'p_later', name: 'Later' }]
    slow.nodes.reviewer.later = [{ from: 'p_later', label: 'Second look' }]
    const phase = (id: string | null) => act(() => useUI.getState().holdPhase(id === null ? null : { phase: id, shapes: Object.keys(slow.nodes), gone: [] }))
    onTestFinished(() => phase(null))
    act(() => useDoc.getState().setDocument(slow))
    await settle(REDO_DELAY + 50)
    show(<Card />)
    await settle(20_000)
    const said = () => words(q('[data-part="lucks"]'))
    expect(said()).toContain('falls behind at Reviewer')
    const file = said()
    phase('p_later')
    await settle(20_000)
    expect(said()).toBe(file.replaceAll('Reviewer', 'Second look'))
    act(() => q('[data-part="lucks"] .lucks-chooser button')!.click())
    const listed = document.querySelector('[role="menu"]')?.textContent ?? ''
    expect(listed).toContain('falls behind at Second look')
    expect(listed).not.toContain('Reviewer')
    expect(lucksBlock().lucks).toContain('Falls behind at Reviewer')
  })

  it('is one block from the moment a count is asked: empty at first, then the sentence, once', async () => {
    countHere(true)
    expect(useRun.getState().status).toBe('ready')
    show(<LucksLine short />)
    const block = q('[data-part="lucks"]')!
    expect(block).not.toBeNull()
    expect(block.getAttribute('data-lucks')).toBe('filling')
    expect(block.getAttribute('data-form')).toBe('short')
    expect(words(block)).toBe('')
    // The status a screen reader listens to stands there, empty, before the sentence.
    const status = block.querySelector('[role="status"]')!
    expect(status).not.toBeNull()
    expect(status.className).toBe('lucks-say')
    await settle(20_000)
    const tally = useLucks.getState().tally!
    expect(q('[data-part="lucks"]')).toBe(block)
    // The sentence lands IN that element: a status put into the page together with its words is not a change of
    // one that was there, and is not reliably said.
    expect(block.querySelector('.lucks-say')).toBe(status)
    expect(status.isConnected).toBe(true)
    expect(block.querySelectorAll('[role="status"]')).toHaveLength(1)
    expect(block.getAttribute('data-lucks')).toBe('in')
    expect(block.getAttribute('data-lucks-done')).toBe('40')
    expect(block.getAttribute('data-lucks-digest')).toBe(tallyDigest(tally))
    expect(block.getAttribute('data-lucks-ms')).not.toBeNull()
    expect(words(block.querySelector('.lucks-say'))).toBe(sayLucks(tally, (id) => (id === 'reviewer' ? 'Reviewer' : id), 1))
    expect(words(block.querySelector('.lucks-say'))).toMatch(/^Over 40 runs: /)
    // A screen reader hears the sentence when it lands; the fill line is never read out.
    expect(block.querySelector('.lucks-say')?.getAttribute('role')).toBe('status')
    expect(block.querySelector('.lucks-fill')).toBeNull()
    // Neither sets aria-busy.
    expect(host.querySelector('[aria-busy]')).toBeNull()
  })

  it('says how far the forty are from 300 ms after the ask, where nothing was said before, and no count of anything', async () => {
    show(<LucksLine short />)
    // The store as it stands while a count of a heavy load fills (nothing is worked out in this test).
    act(() => useLucks.setState({ state: 'filling', done: 12, of: 40, tally: null, last: null, askedAt: performance.now() }))
    const block = q('[data-part="lucks"]')!
    expect(block.getAttribute('data-lucks')).toBe('filling')
    expect(block.getAttribute('data-lucks-done')).toBe('12')
    await settle(290)
    expect(words(block)).toBe('')
    await settle(20)
    expect(words(block.querySelector('.lucks-fill'))).toBe('12 of 40 runs worked out')
    expect(block.querySelector('.lucks-fill')?.getAttribute('aria-hidden')).toBe('true')
    expect(words(block.querySelector('.lucks-say'))).toBe('')
    act(() => useLucks.setState({ done: 31 }))
    expect(words(block.querySelector('.lucks-fill'))).toBe('31 of 40 runs worked out')
    // Nothing is said yet, so the place of the sentence has no tooltip either.
    hover(block.querySelector('.lucks-say')!)
    await settle(1000)
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
  })

  it('keeps the last sentence standing, muted, from a change until the new one lands in its place', async () => {
    countHere(true)
    show(<LucksLine short={false} />)
    await settle(20_000)
    const block = q('[data-part="lucks"]')!
    const status = block.querySelector('.lucks-say')
    const first = words(status)
    act(() => useDoc.getState().updateNode('reviewer', { factory: { takes: 300 } }))
    await settle(0)
    expect(q('[data-part="lucks"]')).toBe(block)
    expect(block.getAttribute('data-lucks')).toBe('filling')
    expect(words(block.querySelector('.lucks-say'))).toBe(first)
    expect(block.querySelector('.lucks-fill')).toBeNull()
    await settle(REDO_DELAY + 20_000)
    expect(block.getAttribute('data-lucks')).toBe('in')
    // The new sentence lands in the status the last one stood in.
    expect(block.querySelector('.lucks-say')).toBe(status)
    expect(words(block.querySelector('.lucks-say'))).not.toBe(first)
    expect(words(block.querySelector('.lucks-say'))).toMatch(/^Over 40 runs: /)
  })

  it('the tooltip of the sentence says what the count is, then the lucks of every group but the first, each a line of its own', async () => {
    countHere(true)
    show(<LucksLine short />)
    await settle(20_000)
    const tally = useLucks.getState().tally!
    const lines = sayLucksTip(tally, (id) => (id === 'reviewer' ? 'Reviewer' : id))
    // Two groups here: the line of what the count is, and the lucks of the group that is not the first.
    expect(lines).toHaveLength(2)
    expect(lines[1]).toMatch(/^Falls behind at Reviewer: runs 2, 10, /)
    const say = q('[data-part="lucks"] .lucks-say')!
    hover(say)
    await settle(1000)
    const tip = document.querySelector('[role="tooltip"]')!
    expect(tip).not.toBeNull()
    // Each line is an element of its own, which the folder's CSS makes a block: the kit's tooltip is one
    // paragraph, and a line break in a string ran the groups' lucks together in it.
    expect([...tip.querySelectorAll('.lucks-tip-line')].map((one) => one.textContent)).toEqual(lines)
    expect(tip.textContent).not.toContain('\n')
    expect(say.getAttribute('aria-describedby')).toBe(tip.id)
    // The element the tooltip stands on is the status itself: no element was put around it.
    expect(say.parentElement).toBe(q('[data-part="lucks"]'))
  })

  it('in the short form the small line about the expectations gives way where the verdict above has a second sentence, and the count stays', async () => {
    countHere(true)
    show(<LucksLine short />)
    await settle(20_000)
    const tally = useLucks.getState().tally!
    const mixed = sayMixed(tally)
    expect(mixed).toBe('One expectation is met on 35 of 40 runs.')
    // Run 1, the scenario's own: its verdict has a second sentence, so the short form says the count and no small line.
    expect(useRun.getState().run?.seed).toBe(1)
    expect(luckOf(tally, 1)?.verdict).toMatchObject({ kind: 'littleToSpare', more: true })
    const block = q('[data-part="lucks"]')!
    expect(words(block.querySelector('.lucks-say'))).toMatch(/^Over 40 runs: /)
    expect(block.querySelector('.lucks-mixed')).toBeNull()
    // Unfolded, the small line stands whatever the verdict.
    show(<LucksLine short={false} />)
    expect(q('[data-part="lucks"]')).toBe(block)
    expect(words(block.querySelector('.lucks-mixed'))).toBe(mixed)
    show(<LucksLine short />)
    expect(block.querySelector('.lucks-mixed')).toBeNull()
    // "Other luck" five times: run 6, whose verdict is one sentence. The small line stands in the short form too.
    const asked = { ...counts }
    for (let luck = 2; luck <= 6; luck++) {
      act(() => useRun.getState().rerun({ reseed: true }))
      // While the next run is worked out the card that stands is the one before: the line is as it was.
      const before = block.querySelector('.lucks-mixed') !== null
      await settle(0)
      if (useRun.getState().status !== 'ready') expect(block.querySelector('.lucks-mixed') !== null).toBe(before)
      await settle(REDO_DELAY + 5000)
      expect(useRun.getState().status).toBe('ready')
      expect(useRun.getState().run?.seed).toBe(luck)
      // The small line follows the verdict of the luck on the card, in both directions.
      expect(block.querySelector('.lucks-mixed') === null).toBe(luckOf(tally, luck)?.verdict.more === true)
    }
    expect(luckOf(tally, 6)?.verdict).toEqual({ kind: 'keepsUp', tone: 'good', at: null })
    expect(words(block.querySelector('.lucks-mixed'))).toBe(mixed)
    expect(words(block.querySelector('.lucks-say'))).toMatch(/^Over 40 runs: /)
    // Other luck asks nothing: the forty stand.
    expect(counts).toEqual(asked)
    expect(q('[data-part="lucks"]')).toBe(block)
  })

  it('in the short form stands only while no what-if is on the stage; with one it stands in the unfolded form, and the short form asks for nothing', async () => {
    countHere(true)
    show(<LucksLine short />)
    await settle(20_000)
    const block = q('[data-part="lucks"]')!
    expect(block.getAttribute('data-lucks')).toBe('in')
    const first = words(block.querySelector('.lucks-say'))
    // The what-if is put on: while its run is worked out the card that stands is the one before, and so is the line, muted.
    act(() => useRun.getState().setWhatIf('w_two'))
    await settle(0)
    expect(q('[data-part="lucks"]')).toBe(block)
    expect(block.getAttribute('data-lucks')).toBe('filling')
    expect(words(block.querySelector('.lucks-say'))).toBe(first)
    // Its run is on the stage: the short form has no block, and nothing more is worked out for it.
    await settle(REDO_DELAY + 20_000)
    expect(useRun.getState().run?.whatIf?.id).toBe('w_two')
    expect(useRun.getState().status).toBe('ready')
    expect(q('[data-part="lucks"]')).toBeNull()
    expect(host.innerHTML).toBe('')
    // Not one run of the what-if was asked, and nothing was dropped: the forty with no what-if are all there is.
    expect(counts).toEqual({ asks: 1, runs: 40, dropped: 0, workers: 0 })
    const runs = counts.runs
    await settle(60_000)
    expect(counts.runs).toBe(runs)
    // The what-if taken off: the first sentence is back with its run, and costs no run (it was kept by its key).
    act(() => useRun.getState().setWhatIf(null))
    await settle(0)
    expect(q('[data-part="lucks"]')).toBeNull()
    await settle(REDO_DELAY + 20_000)
    expect(useRun.getState().run?.whatIf).toBeUndefined()
    expect(q('[data-part="lucks"]')?.getAttribute('data-lucks')).toBe('in')
    expect(words(q('[data-part="lucks"] .lucks-say'))).toBe(first)
    expect(counts.runs).toBe(runs)
  })

  it('mounted in the short form while a what-if is on the stage it asks for nothing; unfolded it asks, and the forty with the what-if land', async () => {
    countHere(true)
    act(() => useRun.getState().setWhatIf('w_two'))
    await settle(REDO_DELAY + 5000)
    expect(useRun.getState().run?.whatIf?.id).toBe('w_two')
    show(<LucksLine short />)
    await settle(20_000)
    expect(host.innerHTML).toBe('')
    expect(useLucks.getState().state).toBe('none')
    expect(counts).toEqual({ asks: 0, runs: 0, dropped: 0, workers: 0 })
    // Unfolded: the count of the forty with the what-if, then the forty with none beside it.
    show(<LucksLine short={false} />)
    expect(q('[data-part="lucks"]')?.getAttribute('data-lucks')).toBe('filling')
    await settle(20_000)
    expect(q('[data-part="lucks"]')?.getAttribute('data-lucks')).toBe('in')
    expect(q('[data-part="lucks"]')?.getAttribute('data-form')).toBe('whole')
    expect(words(q('[data-part="lucks"] .lucks-say'))).toMatch(/^Over 40 runs: /)
    expect(counts.runs).toBe(80)
    expect(useLucks.getState().without).not.toBeNull()
    // Folded again: gone at once, and the count stays in the store for whoever shows it next.
    show(<LucksLine short />)
    expect(q('[data-part="lucks"]')).toBeNull()
    await settle(60_000)
    expect(counts.runs).toBe(80)
  })

  it('says in one muted line why no count is made where a fault was dropped in by hand', async () => {
    countHere(true)
    show(<LucksLine short />)
    await settle(20_000)
    act(() => useRun.getState().changeNow({ target: { node: 'reviewer' }, set: { workers: 0 } }))
    await settle(REDO_DELAY + 5000)
    const block = q('[data-part="lucks"]')!
    expect(words(block)).toBe('Not counted over 40 runs: a fault was dropped in by hand.')
    expect(block.getAttribute('data-lucks')).toBeNull()
  })
})

describe('under an expectation (LucksMet)', () => {
  it('is nothing until a tally is in, then one small line in a span', async () => {
    countHere(true)
    show(
      <span className="row">
        Done over 15: <LucksMet index={0} />
      </span>,
    )
    expect(q('.lucks-met')).toBeNull()
    await settle(20_000)
    const met = q('.lucks-met')!
    expect(met.tagName).toBe('SPAN')
    expect(words(met)).toBe(sayMet(useLucks.getState().tally!, 0))
    expect(words(met)).toMatch(/^Met on (all 40|none of 40|\d+ of 40) runs/)
    expect(counts.asks).toBe(1)
  })

  it('draws nothing where nothing can be worked out', async () => {
    show(<LucksMet index={0} />)
    await settle(5000)
    expect(host.innerHTML).toBe('')
  })
})

describe('on the real card of Simulate', () => {
  it('the count fills and lands after the verdict\'s block, and the words of that block and of the model line are what they were', async () => {
    countHere(true)
    // Unfolded, so that the line that says it is a model is on the card.
    act(() => useSimulate.getState().foldCard(false))
    show(<Card />)
    const card = (): HTMLElement | null => q('[data-testid="simulate-card"]')
    const before = { verdict: words(q('[data-part="verdict"]')), lines: q('[data-part="verdict"]')?.children.length, model: words(q('[data-part="model"]')), busy: card()?.getAttribute('aria-busy') ?? null }
    expect(before.verdict).not.toBe('')
    expect(before.model).not.toBe('')
    // The card mounts the count itself: one block, the next sibling after the verdict's block, never inside it.
    expect(host.querySelectorAll('[data-part="lucks"]')).toHaveLength(1)
    expect(q('[data-part="lucks"]')?.previousElementSibling).toBe(q('[data-part="verdict"]'))
    expect(q('[data-part="lucks"]')?.getAttribute('data-form')).toBe('whole')
    for (const ms of [50, 250, 1000, 5000, 20_000]) {
      await settle(ms)
      expect(words(q('[data-part="verdict"]'))).toBe(before.verdict)
      expect(q('[data-part="verdict"]')?.children.length).toBe(before.lines)
      expect(words(q('[data-part="model"]'))).toBe(before.model)
      expect(card()?.getAttribute('aria-busy') ?? null).toBe(before.busy)
      expect(card()?.className).not.toContain('sim-card--working')
      expect(q('[data-part="verdict"] [data-part="lucks"]')).toBeNull()
    }
    expect(useLucks.getState().state).toBe('in')
    expect(q('[data-part="lucks"]')?.getAttribute('data-lucks')).toBe('in')
    expect(words(q('[data-part="lucks"] .lucks-say'))).toMatch(/^Over 40 runs: /)
    expect(q('[data-part="lucks"]')?.previousElementSibling).toBe(q('[data-part="verdict"]'))
    expect(useRun.getState().status).toBe('ready')
    // Folding the card and unfolding it again ask nothing: the count stands in both forms while no what-if is on the stage.
    const asked = { ...counts }
    act(() => useSimulate.getState().foldCard(true))
    expect(q('[data-part="lucks"]')?.getAttribute('data-form')).toBe('short')
    expect(q('[data-part="lucks"]')?.getAttribute('data-lucks')).toBe('in')
    act(() => useSimulate.getState().foldCard(false))
    await settle(2000)
    expect(q('[data-part="lucks"]')?.getAttribute('data-lucks')).toBe('in')
    expect(counts).toEqual(asked)
  })

  it('with a what-if on the stage the short card has no count after its verdict, and the unfolded card has it', async () => {
    countHere(true)
    show(<Card />)
    await settle(20_000)
    expect(q('[data-testid="simulate-card"]')?.getAttribute('data-form')).toBe('short')
    expect(q('[data-part="lucks"]')?.getAttribute('data-lucks')).toBe('in')
    expect(q('[data-part="lucks"]')?.getAttribute('data-form')).toBe('short')
    act(() => useRun.getState().setWhatIf('w_two'))
    await settle(REDO_DELAY + 30_000)
    expect(useRun.getState().run?.whatIf?.id).toBe('w_two')
    expect(q('[data-testid="simulate-card"]')?.className).not.toContain('sim-card--working')
    expect(q('[data-part="lucks"]')).toBeNull()
    // The verdict's block holds the verdict and what the what-if changed, and nothing of the count.
    expect(q('[data-part="verdict"] .sim-card-changed')).not.toBeNull()
    act(() => useSimulate.getState().foldCard(false))
    expect(q('[data-part="lucks"]')?.previousElementSibling).toBe(q('[data-part="verdict"]'))
    await settle(20_000)
    expect(q('[data-part="lucks"]')?.getAttribute('data-lucks')).toBe('in')
    expect(q('[data-part="lucks"]')?.getAttribute('data-form')).toBe('whole')
    expect(words(q('[data-part="lucks"] .lucks-say'))).toMatch(/^Over 40 runs: /)
    act(() => useSimulate.getState().foldCard(true))
    expect(q('[data-part="lucks"]')).toBeNull()
  })

  it('draws nothing on the card and asks nothing where nothing can be worked out: as every test of Simulate mounts it', async () => {
    show(<Card />)
    await settle(5000)
    expect(q('[data-testid="simulate-card"]')).not.toBeNull()
    expect(q('[data-part="lucks"]')).toBeNull()
    expect(counts.asks).toBe(0)
  })
})

/**
 * jsdom lays nothing out, so the page's measures are given here as the app's own at 1280 x 720: the count's
 * sentence on its two lines is 36.4 px, the small line about the expectations 15.4, the card keeps 4 px between
 * two of its parts, and the surface's lower edge moves with what the block is drawn with.
 */
const SAY = 36.4
const SMALL = 15.4
const GAP = 4
/** The legend's lower edge on the stage: it stands where it stands, whatever the legend shows. */
const LEGEND_BOTTOM = 600

describe('beside the legend on the short card, by measure', () => {
  /** The legend's room with no block in the card, as a test sets it. */
  let bare = 400
  /** Whoever watches an element's size, and what they watch. */
  let observers: Array<{ tell: () => void; watched: Element[] }> = []

  /** The card's surface with the verdict's block and the count after it, and the legend under it on the same stage. */
  function Stand({ short = true, more = false }: { short?: boolean; more?: boolean }) {
    return (
      <>
        <div className="factory-card">
          <div className="body" style={{ rowGap: GAP }}>
            <div data-part="verdict">
              <p className="sim-card-say">Keeps up</p>
              {more && <p className="sim-card-more">Reviewer is busy 100% of the time.</p>}
            </div>
            <LucksLine short={short} />
          </div>
        </div>
        <div data-testid="legend" />
      </>
    )
  }

  /** The legend's room as the legend reads it off the page now. */
  const room = (): number => Math.floor(LEGEND_BOTTOM - q('.factory-card')!.getBoundingClientRect().bottom - LEGEND_GAP + 0.01)
  /** The stage is another size: whoever watches it is told. */
  const resize = (): void => act(() => observers.filter((one) => one.watched.includes(host)).forEach((one) => one.tell()))
  /** The count in, then "Other luck" up to run 6, whose verdict is one sentence: the small line is the count's to say in the short form. */
  const luckSix = async (): Promise<void> => {
    await settle(20_000)
    for (let luck = 2; luck <= 6; luck++) {
      act(() => useRun.getState().rerun({ reseed: true }))
      await settle(REDO_DELAY + 5000)
    }
    expect(useRun.getState().run?.seed).toBe(6)
    expect(useLucks.getState().state).toBe('in')
  }

  beforeEach(() => {
    bare = 400
    observers = []
    const rect = (bottom: number, height: number, width: number): DOMRect => ({ x: 0, y: bottom - height, left: 0, top: bottom - height, right: width, bottom, width, height, toJSON: () => ({}) })
    /** How tall the count's block is in a card: the sentence, and the small line where it is drawn. */
    const blockIn = (card: Element): number => {
      const block = card.querySelector('[data-part="lucks"]')
      return block ? SAY + (block.querySelector('.lucks-mixed') ? SMALL : 0) : 0
    }
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('[data-part="lucks"]')) return rect(0, blockIn(this.parentElement ?? this), 303)
      if (this.matches('[data-testid="legend"]')) return rect(LEGEND_BOTTOM, 34, 160)
      if (this.matches('.factory-card')) {
        const block = blockIn(this)
        return rect(LEGEND_BOTTOM - LEGEND_GAP - bare + (block > 0 ? block + GAP : 0), 300, 340)
      }
      return rect(0, 0, 0)
    })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        watched: Element[] = []
        tell: () => void
        constructor(tell: () => void) {
          this.tell = tell
          observers.push(this)
        }
        observe(el: Element): void {
          this.watched.push(el)
        }
        unobserve(): void {}
        disconnect(): void {
          this.watched = []
        }
      },
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('everything stands where the card with all of it leaves the legend its 64 px; a pixel less and the small line gives way; then the block, and the count stands in the unfolded card', async () => {
    countHere(true)
    bare = 64 + SAY + SMALL + GAP
    show(<Stand />)
    await luckSix()
    const mixed = sayMixed(useLucks.getState().tally!)
    const block = q('[data-part="lucks"]')!
    const sentence = words(block.querySelector('.lucks-say'))
    expect(sentence).toMatch(/^Over 40 runs: /)
    expect(words(block.querySelector('.lucks-mixed'))).toBe(mixed)
    // What the card keeps between two of its parts is read off the page, as the block's height is.
    expect(getComputedStyle(q('.factory-card > .body')!).rowGap).toBe(`${GAP}px`)
    expect(room()).toBe(64)
    const asked = { ...counts }

    // A pixel less: the legend would be its title alone. The small line gives way, the sentence stays where it stood.
    bare -= 1
    show(<Stand />)
    expect(q('[data-part="lucks"]')).toBe(block)
    expect(block.querySelector('.lucks-mixed')).toBeNull()
    expect(words(block.querySelector('.lucks-say'))).toBe(sentence)
    expect(block.getAttribute('data-lucks')).toBe('in')
    expect(legendHasRoom(room())).toBe(true)
    // Drawn again as it is, it stays as it is: the small line does not come and go by turns.
    show(<Stand />)
    expect(q('[data-part="lucks"]')).toBe(block)
    expect(block.querySelector('.lucks-mixed')).toBeNull()

    // To the pixel again without the small line; then a pixel less, and the block gives way too.
    bare = 64 + SAY + GAP
    show(<Stand />)
    expect(q('[data-part="lucks"]')).toBe(block)
    expect(room()).toBe(64)
    bare -= 1
    show(<Stand />)
    expect(q('[data-part="lucks"]')).toBeNull()
    // The legend then has the room the block took as well (it reads whole pixels).
    expect(room()).toBe(Math.floor(63 + SAY + GAP))
    show(<Stand />)
    expect(q('[data-part="lucks"]')).toBeNull()
    // The count is in, as it was: it stands in the unfolded card, with its small line, whatever the room.
    expect(useLucks.getState().state).toBe('in')
    show(<Stand short={false} />)
    expect(q('[data-part="lucks"]')?.getAttribute('data-form')).toBe('whole')
    expect(words(q('[data-part="lucks"] .lucks-say'))).toBe(sentence)
    expect(words(q('[data-part="lucks"] .lucks-mixed'))).toBe(mixed)
    show(<Stand />)
    expect(q('[data-part="lucks"]')).toBeNull()
    // None of it asked for a run or dropped one.
    expect(counts).toEqual(asked)
  })

  it('looks again when the stage is another size: what gave way is back where there is room, and goes where there is none', async () => {
    countHere(true)
    show(<Stand />)
    await luckSix()
    const mixed = sayMixed(useLucks.getState().tally!)
    expect(words(q('[data-part="lucks"] .lucks-mixed'))).toBe(mixed)
    // The stage the card and the legend stand on is what is watched.
    expect(observers.some((one) => one.watched.includes(host))).toBe(true)
    const asked = { ...counts }
    bare = 20
    resize()
    expect(q('[data-part="lucks"]')).toBeNull()
    bare = 64 + SAY + GAP + 5
    resize()
    expect(words(q('[data-part="lucks"] .lucks-say'))).toMatch(/^Over 40 runs: /)
    expect(q('[data-part="lucks"] .lucks-mixed')).toBeNull()
    expect(legendHasRoom(room())).toBe(true)
    bare = 400
    resize()
    expect(words(q('[data-part="lucks"] .lucks-mixed'))).toBe(mixed)
    expect(counts).toEqual(asked)
  })

  it('the small line of a last count goes in the step in which the verdict above it turns to two sentences, not a count later', async () => {
    countHere(true)
    show(<Stand />)
    await luckSix()
    const block = q('[data-part="lucks"]')!
    const sentence = words(block.querySelector('.lucks-say'))
    expect(block.querySelector('.lucks-mixed')).not.toBeNull()
    // An edit: the last count stands, muted, with its small line, under the verdict of one sentence that still stands.
    act(() => useDoc.getState().updateNode('reviewer', { factory: { takes: 300 } }))
    await settle(0)
    expect(block.getAttribute('data-lucks')).toBe('filling')
    expect(block.querySelector('.lucks-mixed')).not.toBeNull()
    // The next run's verdict is on the card, with a second sentence; its forty are not in. The small line is gone
    // with that drawing of the card, and the last sentence stands.
    show(<Stand more />)
    expect(q('[data-part="lucks"]')).toBe(block)
    expect(block.getAttribute('data-lucks')).toBe('filling')
    expect(block.querySelector('.lucks-mixed')).toBeNull()
    expect(words(block.querySelector('.lucks-say'))).toBe(sentence)
    // And a verdict of one sentence again has it back.
    show(<Stand />)
    expect(block.querySelector('.lucks-mixed')).not.toBeNull()
  })

  it('under a verdict of two sentences the count stands with no small line, to the pixel, and gives way as one', async () => {
    countHere(true)
    bare = 64 + SAY + GAP
    show(<Stand more />)
    await settle(20_000)
    // Run 1, whose verdict has a second sentence: there is no small line to give way first.
    expect(luckOf(useLucks.getState().tally!, 1)?.verdict.more).toBe(true)
    const block = q('[data-part="lucks"]')!
    expect(words(block.querySelector('.lucks-say'))).toMatch(/^Over 40 runs: /)
    expect(block.querySelector('.lucks-mixed')).toBeNull()
    expect(room()).toBe(64)
    bare -= 1
    show(<Stand more />)
    expect(q('[data-part="lucks"]')).toBeNull()
    bare += 1
    show(<Stand more />)
    expect(words(q('[data-part="lucks"] .lucks-say'))).toMatch(/^Over 40 runs: /)
  })

  it('a count that lands on a card with no room for it is never left standing: nothing of it is on the short card, and all of it on the unfolded one', async () => {
    countHere(true)
    bare = 70
    show(<Stand />)
    // While the forty fill, the block's two lines have no room either.
    expect(q('[data-part="lucks"]')).toBeNull()
    await settle(20_000)
    expect(useLucks.getState().state).toBe('in')
    expect(q('[data-part="lucks"]')).toBeNull()
    expect(room()).toBe(70)
    show(<Stand short={false} />)
    expect(q('[data-part="lucks"]')?.getAttribute('data-lucks')).toBe('in')
    expect(words(q('[data-part="lucks"] .lucks-say'))).toMatch(/^Over 40 runs: /)
  })
})
