// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../factory'
import { readFactory, simulate } from '../../factory/engine'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import type { StageMark } from '../../scene/factory/stageMarks'
import { useUI } from '../../store/uiStore'
import { Legend } from '../factory/Legend'
import type { StageWaits } from '../factory/legendContent'
import { MARK_ROW_HEIGHT } from './marksRoom'

/**
 * The legend's marks where a view's card leaves the legend little room: no mark's
 * line is cut or hidden unsaid. The card is the real one; what the stage says of its signs and which marks
 * work of the run carries are handed in by the test, and so is every size (jsdom lays nothing out).
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const NOTHING: StageWaits = { any: false, causes: [], shown: null, says: null, seen: ['waits', 'holds', 'tie', 'work'] }
const SENTENCE = 'Reviewers sets the pace: 403 wait, closed until Mon 09:00.'
const given = vi.hoisted(() => ({ waits: { any: false, causes: [], shown: null, says: null, seen: [] } as unknown, marks: [] as unknown[], reading: null as unknown }))

vi.mock('../../factory', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  lensReading: () => given.reading,
  stageWaits: () => given.waits,
}))
vi.mock('../../scene/factory/stageMarks', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  stageMarks: () => given.marks,
}))

const RUN = simulate(
  readFactory(
    factoryDoc(
      [
        { id: 'in', role: 'source', by: 'system', makes: 'request' },
        { id: 'agent', by: 'agent', takes: 60 },
      ],
      [{ id: 'a', from: 'in', to: 'agent' }],
    ),
  ),
  scenario(),
  { part: 'lead' },
)

const NAMES = ['New ticket', 'Coding agents', 'Pull request', 'CI pipeline', 'Risk router', 'Reviewers', 'Merge queue', 'Deploy']
const marks = (count: number): StageMark[] => NAMES.slice(0, count).map((name, at) => ({ id: `s${at}`, name, color: '#cc79a7', ...(at === 0 ? { form: 'diamond' as const } : {}) }))

let host: HTMLDivElement
let root: Root
const uiBefore = useUI.getState()

const STAGE = { width: 932, height: 454 }
const rect = (left: number, top: number, right: number, bottom: number): DOMRect => ({ left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top, toJSON: () => ({}) })

/**
 * The legend under a view's card that leaves it `room` px, with a list under the lens that holds 35 px and is
 * given 18 where `cut` (Simulate in a window of 1280 by 720): the card then holds more than its room.
 */
function showIn(room: number, cut: boolean, waits: StageWaits = NOTHING): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this === host) return rect(0, 0, STAGE.width, STAGE.height)
    return (this as HTMLElement).dataset?.testid === 'stage-card' ? rect(12, 12, 352, STAGE.height - room - 8) : rect(0, 0, 0, 0)
  })
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
    // The whole block as it may come to be, laid out unseen: more than any room here holds, so the block is in its short form.
    if (this.matches('[data-unseen].factory-legend__waits-whole')) return 141
    return this.classList.contains('factory-legend__body') ? 35 : 0
  })
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('factory-legend__body') ? (cut ? 18 : 35) : 0
  })
  given.waits = waits
  act(() => {
    useUI.setState({ appMode: 'factory', factoryView: 'build', lens: { ...useUI.getState().lens, build: 'waiting' }, waits: true })
    useRun.setState({ run: RUN, status: 'ready', advice: [], lensGroups: null })
  })
  act(() =>
    root.render(
      <>
        <div data-stage-bar="" data-testid="stage-card" />
        <Legend />
      </>,
    ),
  )
}

/** Where the marks' lines stand in their rows: two on a row of 220 px, each 100 px wide, and the count 60 px. */
function layOutTwoARow(): void {
  const place = (el: HTMLElement): number => [...(el.parentElement?.querySelectorAll('[data-mark]') ?? [])].indexOf(el)
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-mark') ? Math.floor(place(this) / 2) * MARK_ROW_HEIGHT : 0
  })
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-mark') ? (place(this) % 2) * 108 : 0
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-mark') ? 100 : this.classList.contains('legend-marks__rest') ? 60 : 0
  })
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('legend-marks--close') ? 220 : 0
  })
}

const card = () => host.querySelector<HTMLElement>('[data-testid="legend"]')!
const list = () => host.querySelector<HTMLElement>('[data-testid="legend-marks"]')
const lines = () => [...(list()?.querySelectorAll<HTMLElement>('[data-mark]') ?? [])]
const drawn = () => lines().filter((line) => !line.hasAttribute('data-unseen'))
const count = () => host.querySelector<HTMLElement>('[data-testid="legend-marks-count"]')

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  act(() => {
    useUI.setState({ appMode: uiBefore.appMode, factoryView: uiBefore.factoryView, lens: uiBefore.lens, waits: true })
    useRun.setState({ run: null, status: 'none', advice: [], lensGroups: null })
  })
  given.waits = NOTHING
  given.marks = []
  given.reading = null
  vi.restoreAllMocks()
})

describe('the legend’s marks while the card has its room', () => {
  it('stand in what the lens lists, under a rule, each with "from" and its shape, as they always did', () => {
    given.marks = marks(2)
    showIn(452, false)
    expect(list()?.closest('.factory-legend__body')).not.toBeNull()
    expect(list()?.hasAttribute('data-rows')).toBe(false)
    expect(lines().map((line) => line.textContent)).toEqual(['from New ticket', 'from Coding agents'])
    expect(count()).toBeNull()
    expect(host.querySelector('[data-testid="legend-marks-top"]')).toBeNull()
    expect(card().hasAttribute('data-snug')).toBe(false)
  })
})

describe('the legend’s marks where the card holds more than its room', () => {
  it('leave what scrolls and stand whole in two rows of their own under Simulate’s card at 1280 by 720, "from" said once', () => {
    given.marks = marks(3)
    showIn(92, true)
    expect(card().style.getPropertyValue('--legend-room')).toBe('92px')
    expect(list()?.getAttribute('data-rows')).toBe('2')
    expect(list()?.style.maxHeight).toBe(`${2 * MARK_ROW_HEIGHT}px`)
    // A child of the card itself, before the block of what work waits for: outside the list that scrolls.
    expect(list()?.parentElement).toBe(card())
    expect(list()?.nextElementSibling?.getAttribute('data-testid')).toBe('legend-waits')
    // The one word, with the space that parts it from the first name for whoever reads the list as text.
    expect(list()?.firstElementChild?.textContent).toBe('from ')
    expect(list()?.textContent).toBe('from New ticketCoding agentsPull request')
    expect(drawn().map((line) => line.textContent)).toEqual(['New ticket', 'Coding agents', 'Pull request'])
    expect(drawn().map((line) => line.getAttribute('aria-label'))).toEqual(['from New ticket', 'from Coding agents', 'from Pull request'])
    expect(count()).toBeNull()
  })

  it('make the block of what work waits for one row, and the card close: the three signs by their names where it has no sentence', () => {
    given.marks = marks(3)
    showIn(92, true)
    expect(card().hasAttribute('data-snug')).toBe(true)
    const line = host.querySelector<HTMLElement>('.factory-legend__waits-line:not([data-unseen])')!
    expect(line.querySelector('.factory-legend__signs-words')?.textContent).toBe('waits · holds work up · waits for')
    expect(line.querySelector('[data-sign]')).toBeNull()
  })

  it('leave that block its own line where no mark is on the stage', () => {
    showIn(92, true)
    expect(list()).toBeNull()
    expect(card().hasAttribute('data-snug')).toBe(false)
    expect(host.querySelectorAll('.factory-legend__waits-line:not([data-unseen]) [data-sign]')).toHaveLength(3)
  })

  it('count the marks the rows have no room for at the end of the last row, and say the whole list there', () => {
    given.marks = marks(8)
    layOutTwoARow()
    showIn(92, true, { ...NOTHING, any: true, says: SENTENCE })
    // The fourth would lie under the count: three are drawn, and none of the rest is seen or read out twice.
    expect(drawn().map((line) => line.textContent)).toEqual(['New ticket', 'Coding agents', 'Pull request'])
    expect(lines().slice(3).every((line) => line.getAttribute('aria-hidden') === 'true')).toBe(true)
    expect(count()?.textContent).toBe('and 5 more')
    // It names the five it stands for; its tooltip lists all eight (the kit draws that outside the card).
    expect(count()?.getAttribute('aria-label')).toBe(`and 5 more: ${NAMES.slice(3).map((name) => `from ${name}`).join(', ')}`)
    expect(count()?.tabIndex).toBe(0)
    expect(count()?.closest('[data-unseen]')).toBeNull()
  })

  it('are counted on the title’s line where the room has no row for one, with the whole list in the count', () => {
    given.marks = marks(2)
    // 67 px: the title's line, the block as one row and 8 px: Bottleneck's card with its dock open.
    showIn(67, true)
    expect(list()).toBeNull()
    const top = host.querySelector<HTMLElement>('[data-testid="legend-marks-top"]')!
    expect(top.parentElement?.classList.contains('factory-legend__top')).toBe(true)
    expect(top.textContent).toBe('2 marks')
    expect(count()?.getAttribute('aria-label')).toBe('2 marks: from New ticket, from Coding agents')
  })

  it('are counted there too where the card keeps its title’s line alone', () => {
    given.marks = marks(3)
    showIn(42, false)
    expect(card().hasAttribute('data-tight')).toBe(true)
    expect(host.querySelector('[data-testid="legend-marks-top"]')?.textContent).toBe('3 marks')
    expect(list()).toBeNull()
  })
})

describe('what the legend folds for the marks is said', () => {
  /** A lens that lists two groups: one whose line has a count, one whose name says how many. */
  const READING = {
    lens: 'waiting',
    groups: [
      { id: 'agents', name: 'Coding agents', color: '#2684ff', count: 12 },
      { id: 'read', name: 'Read by 6 shapes', color: null, count: 6 },
    ],
    says: [],
    found: [],
  }
  const groupsCount = () => host.querySelector<HTMLElement>('[data-testid="legend-groups-count"]')
  const groupsList = () => host.querySelector('.factory-legend__groups')

  it('the title’s line says how many groups the lens lists where the marks’ rows leave that list no line, and the count names them', () => {
    given.marks = marks(3)
    given.reading = READING
    showIn(92, true)
    expect(list()?.getAttribute('data-rows')).toBe('2')
    expect(groupsList()).toBeNull()
    expect(groupsCount()?.closest('.factory-legend__top')).not.toBeNull()
    expect(groupsCount()?.textContent).toBe('2 groups')
    // Each group as its line would say it; the count's tooltip lists them (the kit draws that outside the card).
    expect(groupsCount()?.getAttribute('aria-label')).toBe('2 groups: Coding agents, 12; Read by 6 shapes')
    expect(groupsCount()?.tabIndex).toBe(0)
  })

  it('nothing is counted where the list is drawn', () => {
    given.marks = marks(2)
    given.reading = READING
    showIn(452, false)
    expect(groupsList()?.querySelectorAll('[data-group]')).toHaveLength(2)
    expect(groupsCount()).toBeNull()
  })

  it('nothing is counted where no mark is on the stage: the card is what it was', () => {
    given.reading = READING
    showIn(92, true)
    expect(groupsCount()).toBeNull()
  })
})
