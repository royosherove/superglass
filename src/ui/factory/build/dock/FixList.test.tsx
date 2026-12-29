// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { Mock } from 'vitest'
import { registerCommands, unregisterCommands } from '../../../../commands/registry'
import { factoryGraph, useRun } from '../../../../factory'
import { adviseFactory } from '../../../../factory/advice'
import type { Finding, Fix } from '../../../../factory/advice'
import { gapsDoc, lineToFinishDoc } from '../../../../factory/advice/testkit'
import { simulate } from '../../../../factory/engine'
import { createDocument, createNode } from '../../../../model/defaults'
import { newSubDiagram } from '../../../../model/diagrams'
import { BUILT_IN_SCENARIOS } from '../../../../model/factory'
import type { ArchDocument } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { applyFix } from '../actions'
import { goToFinding } from '../goTo'
import * as store from '../store'
import { BuildDock } from './BuildDock'
import { FixList } from './FixList'
import { madeToSayNothing } from '../../../../model/testing/madeToSayNothing'

/**
 * The list "To fix" in a DOM without layout, with the store engineer's three files stood in for: what it
 * shows for a list of findings written by hand, what a press and each key does, and the empty states. How it
 * looks and what fits at which width are checked in the running app; "More" is tried here with widths made up,
 * in a window made 1600 px wide unless a test says otherwise (a row keeps to its first fix in one of 1280 px).
 */

vi.mock('../store', async () => {
  const { create } = await import('zustand')
  const useBuild = create<{ showIdeas: boolean; openFinding: string | null; setShowIdeas: (on: boolean) => void; setOpenFinding: (id: string | null) => void }>()((set) => ({
    showIdeas: false,
    openFinding: null,
    setShowIdeas: (on) => set({ showIdeas: on }),
    setOpenFinding: (id) => set({ openFinding: id }),
  }))
  const useList = create<{ findings: readonly unknown[] }>()(() => ({ findings: [] }))
  return { useBuild, useList, useFindings: () => useList((s) => s.findings) }
})

vi.mock('../goTo', () => ({ goToFinding: vi.fn() }))
vi.mock('../actions', () => ({ applyFix: vi.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// jsdom lays nothing out and so scrolls nothing.
Element.prototype.scrollIntoView ??= () => {}

const { useBuild } = store
const useList = (store as unknown as { useList: { setState: (state: { findings: readonly Finding[] }) => void; getState: () => { findings: readonly Finding[] } } })
  .useList
const goTo = goToFinding as unknown as Mock<(id: string) => Promise<boolean>>
const apply = applyFix as unknown as Mock<(finding: Finding, fix: Fix) => Promise<void>>

/* ---------------------------------------------------------- findings by hand */

function fix(id: string, label: string, choices?: Fix[]): Fix {
  return { id, label, say: `${label}.`, apply: () => ({ nodes: [], edges: [] }), ...(choices ? { choices } : {}) }
}

function finding(id: string, level: Finding['level'], more: Partial<Finding> = {}): Finding {
  return {
    id,
    code: 'badEndsHere',
    level,
    title: 'No way on',
    say: `The sentence of ${id}.`,
    at: { node: id },
    all: [{ node: id }],
    involves: { nodes: [id], edges: [] },
    fixes: [fix('first', `Fix ${id} first`), fix('second', `Fix ${id} second`), fix('intended', 'That is intended')],
    intendedAt: null,
    ...more,
  }
}

const E1 = finding('e1', 'error')
const W1 = finding('w1', 'warning')
const W2 = finding('w2', 'warning', {
  fixes: [
    fix('trigger', 'Add a trigger in front of it', [fix('chat', 'Chat message'), fix('ticket', 'New ticket'), fix('schedule', 'Schedule')]),
    fix('hand', 'Hand work to it from Planning'),
  ],
})
const I1 = finding('i1', 'hint', { all: ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].map((node) => ({ node })), fixes: [fix('out', 'Leave them out of runs')] })
const I2 = finding('i2', 'hint')
const LIST: readonly Finding[] = [E1, W1, W2, I1, I2]

/** A document with the shapes the findings are at, so that it is not an empty diagram. */
function docWithShapes(): ArchDocument {
  const doc = createDocument('Test')
  const layer = doc.layers[0].id
  for (const [index, id] of ['e1', 'w1', 'w2', 'i1', 'i2', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6'].entries()) {
    doc.nodes[id] = createNode({ id, concept: 'ephemeral-agent', layerId: layer, x: index * 240, z: 0, label: `Shape ${id}` })
  }
  return doc
}

/* ------------------------------------------------------------------ the page */

let host: HTMLDivElement
let root: Root
const registered: string[] = []
const initialRun = useRun.getState()

const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const list = () => q('[data-build-fixlist]')!
const groups = () => all('.build-fix__group').map((el) => el.textContent)
const shownFindings = () => all('[data-finding]').map((el) => el.dataset.finding)
const row = (id: string) => q(`[data-finding="${id}"]`)!
const controls = (id: string) => all(`[data-finding="${id}"] .build-fix__cell`).map((el) => el.textContent)
const button = (id: string, label: string) => all(`[data-finding="${id}"] .build-fix__cell button`).find((el) => el.textContent === label)!
const menuItems = () => all('.k-menu__item').map((el) => el.textContent)
/** What the keyboard has in hand: the finding and the words of the control, or the row itself. */
function inHand(): string | null {
  const id = list().getAttribute('aria-activedescendant')
  const el = id ? document.getElementById(id) : null
  if (!el) return null
  const at = el.closest<HTMLElement>('[data-finding]')
  if (at) return el.classList.contains('build-fix__cell') ? `${at.dataset.finding}: ${el.textContent}` : (at.dataset.finding ?? null)
  if (el.closest('.build-fix__group')) return el.textContent
  return el.closest('.build-fix__empty') ? 'empty' : null
}

function render(node: React.ReactNode = <FixList />): void {
  act(() => root.render(node))
}

function setFindings(findings: readonly Finding[]): void {
  act(() => useList.setState({ findings }))
}

function click(el: HTMLElement): void {
  act(() => el.click())
}

function focusList(): void {
  act(() => list().focus())
}

/** A key pressed with the keyboard where it is. Returns the event, to see whether the list took it. */
function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
  act(() => {
    ;(document.activeElement ?? document.body).dispatchEvent(event)
  })
  return event
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

/** The window as wide as that, told as a drag of its edge tells it. */
function windowIs(width: number): void {
  act(() => {
    window.innerWidth = width
    window.dispatchEvent(new Event('resize'))
  })
}

function command(id: string, keys: string[], run: () => void = () => {}): void {
  registerCommands([{ id, title: id, group: 'Factory', keys, run }])
  registered.push(id)
}

beforeEach(() => {
  window.innerWidth = 1600
  useDoc.getState().setDocument(docWithShapes())
  useUI.setState({ appMode: 'factory', factoryView: 'build', dialog: null })
  useRun.setState(initialRun, true)
  useBuild.setState({ showIdeas: false, openFinding: null })
  useList.setState({ findings: LIST })
  goTo.mockReset()
  goTo.mockImplementation(async (id) => {
    useBuild.setState({ openFinding: id })
    return true
  })
  apply.mockReset()
  apply.mockImplementation(async () => {})
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands(registered.splice(0))
  vi.restoreAllMocks()
})

describe('what the list shows', () => {
  it('lists the findings in three groups, each with its count, and the ideas folded', () => {
    render()
    expect(groups()).toEqual(['Will not run 1', 'Worth fixing 2', 'Ideas 2'])
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2'])
    const ideas = q('.build-fix__group[data-group="hint"] button')!
    expect(ideas.getAttribute('aria-expanded')).toBe('false')
    // The other headings are words, not buttons.
    expect(q('.build-fix__group[data-group="warning"] button')).toBeNull()
  })

  it('does not show a group with nothing in it', () => {
    setFindings([W1])
    render()
    expect(groups()).toEqual(['Worth fixing 1'])
  })

  it('unfolds the ideas when their heading is pressed, and folds them again', () => {
    render()
    click(q('.build-fix__group[data-group="hint"] button')!)
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2', 'i1', 'i2'])
    expect(q('.build-fix__group[data-group="hint"] button')!.getAttribute('aria-expanded')).toBe('true')
    click(q('.build-fix__group[data-group="hint"] button')!)
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2'])
  })

  it('lists the ideas while "Show ideas" is on, under a heading that is not a button', () => {
    render()
    act(() => useBuild.setState({ showIdeas: true }))
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2', 'i1', 'i2'])
    expect(q('.build-fix__group[data-group="hint"] button')).toBeNull()
    expect(groups()[2]).toBe('Ideas 2')
  })

  it('draws a row as its mark, its sentence and its fixes, the first in the accent colour', () => {
    render()
    const first = row('w1')
    expect(first.querySelector('.build-fix__mark')!.getAttribute('data-level')).toBe('warning')
    expect(first.querySelector('.build-fix__mark path')).not.toBeNull()
    expect(first.querySelector('.build-fix__say')!.textContent).toBe('The sentence of w1.')
    expect(controls('w1')).toEqual(['Fix w1 first', 'Fix w1 second', 'That is intended'])
    expect(button('w1', 'Fix w1 first').classList.contains('build-fix__btn--lead')).toBe(true)
    expect(button('w1', 'Fix w1 second').classList.contains('build-fix__btn--lead')).toBe(false)
    expect(row('e1').querySelector('.build-fix__mark')!.getAttribute('data-level')).toBe('error')
  })

  it('marks an idea with a ring', () => {
    act(() => useBuild.setState({ showIdeas: true }))
    render()
    expect(row('i2').querySelector('.build-fix__mark')!.getAttribute('data-level')).toBe('hint')
    expect(row('i2').querySelector('.build-fix__mark circle')).not.toBeNull()
  })

  it('has the words of every fix on the page once: what it measures with is not text', () => {
    render()
    expect(row('w1').textContent).toBe('The sentence of w1.Fix w1 firstFix w1 secondThat is intended')
    expect(all('[data-finding="w1"] .build-fix__ruler > span').map((el) => el.dataset.words)).toEqual([
      'Fix w1 first',
      'Fix w1 second',
      'That is intended',
      'More',
    ])
  })

  it('gives the open finding its wash and brings it into view', () => {
    const seen = vi.spyOn(Element.prototype, 'scrollIntoView')
    render()
    expect(q('[data-open]')).toBeNull()
    act(() => useBuild.setState({ openFinding: 'w2' }))
    expect(all('[data-open]').map((el) => el.dataset.finding)).toEqual(['w2'])
    expect(row('w2').getAttribute('aria-current')).toBe('true')
    expect(seen.mock.contexts).toContain(row('w2'))
  })

  it('unfolds the ideas over an idea that is opened from elsewhere', () => {
    render()
    act(() => useBuild.setState({ openFinding: 'i2' }))
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2', 'i1', 'i2'])
    expect(row('i2').hasAttribute('data-open')).toBe(true)
  })

  it('says after the sentence where a finding is: inside a diagram, on a hidden layer', () => {
    const doc = docWithShapes()
    const inside = newSubDiagram('Inside CI', 'g1')
    inside.nodes.lint = createNode({ id: 'lint', concept: 'linter', layerId: inside.layers[0].id, x: 0, z: 0, label: 'Lint' })
    doc.diagrams = { g1: inside }
    doc.nodes.e1.explodesTo = 'g1'
    doc.layers[0].visible = false
    act(() => useDoc.getState().setDocument(doc))
    setFindings([finding('lint', 'warning', { at: { node: 'lint', diagram: 'g1' } }), W1])
    render()
    expect(row('lint').querySelector('.build-fix__where')!.textContent).toBe('in Inside CI')
    expect(row('w1').querySelector('.build-fix__where')!.textContent).toBe('on the hidden layer Layer 1')
    act(() => useDoc.getState().updateLayer(doc.layers[0].id, { visible: true }))
    expect(row('w1').querySelector('.build-fix__where')).toBeNull()
  })

  it('unfolds a finding that stands for more than four things into their names', () => {
    act(() => useBuild.setState({ showIdeas: true }))
    render()
    expect(controls('i1')).toEqual(['Leave them out of runs', 'Show them'])
    expect(controls('i2')).not.toContain('Show them')
    expect(all('.build-fix__name')).toHaveLength(0)
    click(button('i1', 'Show them'))
    expect(all('.build-fix__name').map((el) => el.textContent)).toEqual(['Shape n1', 'Shape n2', 'Shape n3', 'Shape n4', 'Shape n5', 'Shape n6'])
    expect(button('i1', 'Hide them').getAttribute('aria-expanded')).toBe('true')
    // A name follows the drawing.
    act(() => useDoc.getState().updateNode('n2', { label: 'Renamed' }))
    expect(all('.build-fix__name')[1].textContent).toBe('Renamed')
    click(button('i1', 'Hide them'))
    expect(all('.build-fix__name')).toHaveLength(0)
    expect(apply).not.toHaveBeenCalled()
    expect(goTo).not.toHaveBeenCalled()
  })

  it('calls each of those things as the finding does, by the name that it has in the phase in hand', () => {
    act(() => {
      useBuild.setState({ showIdeas: true })
      useUI.setState({ appMode: 'factory' })
      useDoc.getState().apply((doc) => {
        doc.phases = [{ id: 'p1', name: 'First' }, { id: 'p2', name: 'Later' }]
        doc.nodes.n2.later = [{ from: 'p2', label: 'Mail slot' }]
      })
    })
    const hold = (phase: string | null) => act(() => useUI.getState().holdPhase(phase === null ? null : { phase, shapes: Object.keys(useDoc.getState().doc.nodes), gone: [] }))
    onTestFinished(() => hold(null))
    render()
    click(button('i1', 'Show them'))
    const second = () => all('.build-fix__name')[1].textContent
    expect(second()).toBe('Shape n2')
    hold('p2')
    expect(second()).toBe('Mail slot')
    hold(null)
    expect(second()).toBe('Shape n2')
  })

  it('brings what was unfolded into view, under its own row', () => {
    const seen = vi.spyOn(Element.prototype, 'scrollIntoView')
    act(() => useBuild.setState({ showIdeas: true }))
    render()
    click(button('i1', 'Show them'))
    const names = all('.build-fix__name')
    expect(seen.mock.contexts.slice(-2)).toEqual([names[names.length - 1], row('i1')])
    seen.mockClear()
    click(button('i1', 'Hide them'))
    expect(seen).not.toHaveBeenCalled()
  })

  it('is one stop for Tab: the list itself, and none of the buttons in it', () => {
    act(() => useBuild.setState({ showIdeas: true }))
    render()
    expect(list().tabIndex).toBe(0)
    const buttons = all('[data-build-fixlist] button')
    expect(buttons.length).toBeGreaterThan(8)
    expect(buttons.filter((el) => el.tabIndex !== -1)).toEqual([])
  })
})

describe('what a press does', () => {
  it('goes to the finding when its row is pressed', () => {
    render()
    click(row('w1').querySelector<HTMLElement>('.build-fix__say')!)
    expect(goTo).toHaveBeenCalledTimes(1)
    expect(goTo).toHaveBeenCalledWith('w1')
    expect(apply).not.toHaveBeenCalled()
    expect(row('w1').hasAttribute('data-open')).toBe(true)
  })

  it('applies a fix when its button is pressed, and goes nowhere', () => {
    render()
    click(button('w1', 'Fix w1 second'))
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply).toHaveBeenCalledWith(W1, W1.fixes[1])
    expect(goTo).not.toHaveBeenCalled()
  })

  it('goes to the finding when one of its names is pressed', () => {
    act(() => useBuild.setState({ showIdeas: true }))
    render()
    click(button('i1', 'Show them'))
    click(all('.build-fix__name')[2])
    expect(goTo).toHaveBeenCalledWith('i1')
  })

  it('does not take the keyboard from the stage', () => {
    render()
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => {
      row('w1').dispatchEvent(press)
    })
    expect(press.defaultPrevented).toBe(true)
  })
})

describe('a fix with choices', () => {
  it('is a menu of its choices, each a fix of its own', () => {
    render()
    const trigger = button('w2', 'Add a trigger in front of it')
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    expect(trigger.classList.contains('build-fix__btn--lead')).toBe(true)
    expect(menuItems()).toEqual([])
    click(trigger)
    expect(menuItems()).toEqual(['Chat message', 'New ticket', 'Schedule'])
    click(all('.k-menu__item')[1])
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply).toHaveBeenCalledWith(W2, W2.fixes[0].choices![1])
    expect(menuItems()).toEqual([])
    expect(goTo).not.toHaveBeenCalled()
  })

  it('opens from the keyboard with the fix in hand, and gives the keyboard back to the list', async () => {
    render()
    focusList()
    key('ArrowDown')
    key('ArrowDown')
    key('ArrowRight')
    expect(inHand()).toBe('w2: Add a trigger in front of it')
    key('Enter')
    expect(menuItems()).toEqual(['Chat message', 'New ticket', 'Schedule'])
    expect(apply).not.toHaveBeenCalled()
    key('Enter')
    await settle()
    expect(apply).toHaveBeenCalledWith(W2, W2.fixes[0].choices![0])
    expect(document.activeElement).toBe(list())
  })
})

describe('"More"', () => {
  /** Widths made up for a DOM that lays nothing out: every button 100 px, a sentence 300 px, in a row of `room` px. */
  function layOut(room: number): void {
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('build-fix__say') ? 300 : 0
    })
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('build-fix__say') ? Math.min(300, room - 200) : 0
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      // The row, and each button of its ruler (what is measured for a fix); nothing else has a width here.
      const width = this.classList.contains('build-fix__row') ? room : this.parentElement?.classList.contains('build-fix__ruler') ? 100 : 0
      return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: 0, width, height: 0, toJSON: () => ({}) }
    })
  }

  it('shows every fix in a row wide enough', () => {
    layOut(600)
    render()
    expect(controls('w1')).toEqual(['Fix w1 first', 'Fix w1 second', 'That is intended'])
    expect(controls('w2')).toEqual(['Add a trigger in front of it', 'Hand work to it from Planning'])
  })

  it('keeps as many fixes as fit beside the sentence and folds the others into "More"', () => {
    layOut(520)
    render()
    // 300 for the sentence, then 100 each: two and "More" need 600, one and "More" 500.
    expect(controls('w1')).toEqual(['Fix w1 first', 'More'])
    // Two fixes need 500: both fit, and there is nothing for "More" to hold.
    expect(controls('w2')).toEqual(['Add a trigger in front of it', 'Hand work to it from Planning'])
  })

  it('keeps the sentence and the first fix in a row too narrow for both, and the sentence whole in its tooltip', () => {
    layOut(260)
    render()
    expect(controls('w1')).toEqual(['Fix w1 first', 'More'])
    expect(controls('w2')).toEqual(['Add a trigger in front of it', 'More'])
    // The words are all there for the ellipsis to cut; the row knows they are cut, which is when its tooltip has them.
    expect(row('w1').querySelector('.build-fix__say')!.textContent).toBe('The sentence of w1.')
    expect(row('w1').querySelector('.build-fix__say')!.hasAttribute('data-cut')).toBe(true)
  })

  it('knows a sentence that fits is not cut', () => {
    layOut(600)
    render()
    expect(row('w1').querySelector('.build-fix__say')!.hasAttribute('data-cut')).toBe(false)
  })

  it('shows the keyboard the whole of a cut sentence it has in hand, where the pointer has its tooltip', () => {
    const tip = () => q('[data-testid="build-fix-tip"]')
    layOut(260)
    render()
    expect(tip()).toBeNull()
    focusList()
    key('ArrowDown')
    expect(inHand()).toBe('w1')
    expect(tip()!.textContent).toBe('The sentence of w1.')
    expect(tip()!.classList.contains('k-tooltip')).toBe(true)
    key('ArrowDown')
    expect(tip()!.textContent).toBe('The sentence of w2.')
    // On a fix whose words are whole there is nothing to add.
    key('ArrowRight')
    expect(tip()).toBeNull()
    key('ArrowLeft')
    expect(tip()!.textContent).toBe('The sentence of w2.')
    // A press with the mouse is the pointer's turn; the next key brings it back; Esc takes the keyboard and the tooltip away.
    act(() => {
      row('w1').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    })
    expect(tip()).toBeNull()
    key('ArrowUp')
    expect(tip()!.textContent).toBe('The sentence of w1.')
    key('Escape')
    expect(tip()).toBeNull()
  })

  it('shows the keyboard no tooltip over a sentence that is whole', () => {
    layOut(600)
    render()
    focusList()
    key('ArrowDown')
    expect(inHand()).toBe('w1')
    expect(q('[data-testid="build-fix-tip"]')).toBeNull()
  })

  it('says where the finding is in the tooltip of a cut sentence', () => {
    const doc = docWithShapes()
    doc.layers[0].visible = false
    act(() => useDoc.getState().setDocument(doc))
    setFindings([W1])
    layOut(260)
    render()
    focusList()
    key('ArrowDown')
    expect(q('[data-testid="build-fix-tip"]')!.textContent).toBe('The sentence of w1. (on the hidden layer Layer 1)')
  })

  it('keeps a row to its sentence and its first fix in a window of 1280 px, whatever room it has', () => {
    window.innerWidth = 1280
    layOut(2000)
    act(() => useBuild.setState({ showIdeas: true }))
    render()
    expect(controls('e1')).toEqual(['Fix e1 first', 'More'])
    expect(controls('w1')).toEqual(['Fix w1 first', 'More'])
    // A fix with choices leads like any other; the second of two is folded as well.
    expect(controls('w2')).toEqual(['Add a trigger in front of it', 'More'])
    expect(button('w1', 'Fix w1 first').classList.contains('build-fix__btn--lead')).toBe(true)
    // One fix is all there is to show: no "More". The button that unfolds the names is no fix and stays.
    expect(controls('i1')).toEqual(['Leave them out of runs', 'Show them'])
    expect(row('w1').querySelector('.build-fix__say')!.hasAttribute('data-cut')).toBe(false)
    click(button('w1', 'More'))
    expect(menuItems()).toEqual(['Fix w1 second', 'That is intended'])
  })

  it('keeps to the first fix in a narrower window too, and shows what fits in one a px wider', () => {
    window.innerWidth = 900
    layOut(2000)
    render()
    expect(controls('w1')).toEqual(['Fix w1 first', 'More'])
    windowIs(1281)
    expect(controls('w1')).toEqual(['Fix w1 first', 'Fix w1 second', 'That is intended'])
  })

  it('follows the window as it is dragged wider and back', () => {
    window.innerWidth = 1280
    layOut(2000)
    render()
    expect(controls('w1')).toEqual(['Fix w1 first', 'More'])
    windowIs(1600)
    expect(controls('w1')).toEqual(['Fix w1 first', 'Fix w1 second', 'That is intended'])
    expect(controls('w2')).toEqual(['Add a trigger in front of it', 'Hand work to it from Planning'])
    windowIs(1280)
    expect(controls('w1')).toEqual(['Fix w1 first', 'More'])
    expect(controls('w2')).toEqual(['Add a trigger in front of it', 'More'])
  })

  it('reaches "More" with one press of Right from the first fix in a window of 1280 px', async () => {
    window.innerWidth = 1280
    layOut(2000)
    render()
    focusList()
    key('ArrowDown')
    key('ArrowRight')
    expect(inHand()).toBe('w1: Fix w1 first')
    key('ArrowRight')
    expect(inHand()).toBe('w1: More')
    key('Enter')
    expect(menuItems()).toEqual(['Fix w1 second', 'That is intended'])
    key('ArrowDown')
    key('Enter')
    await settle()
    expect(apply).toHaveBeenCalledWith(W1, W1.fixes[2])
  })

  it('holds the other fixes, and applies the one chosen', () => {
    layOut(260)
    render()
    click(button('w1', 'More'))
    expect(menuItems()).toEqual(['Fix w1 second', 'That is intended'])
    click(all('.k-menu__item')[1])
    expect(apply).toHaveBeenCalledWith(W1, W1.fixes[2])
  })

  it('holds a fix with choices as an entry that opens onto them', async () => {
    const folded = finding('f1', 'warning', {
      fixes: [fix('first', 'Fix f1 first'), fix('trigger', 'Add a trigger', [fix('chat', 'Chat message'), fix('ticket', 'New ticket')])],
    })
    layOut(260)
    // One more fix than the row has room for, so that "More" is needed for the two after the first.
    setFindings([{ ...folded, fixes: [...folded.fixes, fix('intended', 'That is intended')] }])
    render()
    const shown = useList.getState().findings[0]
    expect(controls('f1')).toEqual(['Fix f1 first', 'More'])
    click(button('f1', 'More'))
    expect(menuItems()).toEqual(['Add a trigger', 'That is intended'])
    key('ArrowRight')
    expect(menuItems()).toEqual(['Add a trigger', 'That is intended', 'Chat message', 'New ticket'])
    key('ArrowDown')
    key('Enter')
    await settle()
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply).toHaveBeenCalledWith(shown, shown.fixes[1].choices![1])
    expect(menuItems()).toEqual([])
  })

  it('is the last stop of the row for the arrow keys, and opens with Enter', async () => {
    layOut(260)
    render()
    focusList()
    key('ArrowDown')
    expect(inHand()).toBe('w1')
    key('ArrowRight')
    key('ArrowRight')
    expect(inHand()).toBe('w1: More')
    key('ArrowRight')
    expect(inHand()).toBe('w1: More')
    key(' ')
    expect(menuItems()).toEqual(['Fix w1 second', 'That is intended'])
    key('Enter')
    await settle()
    expect(apply).toHaveBeenCalledWith(W1, W1.fixes[1])
  })
})

describe('the keys', () => {
  it('puts the first row in hand when the keyboard arrives, or the open finding', () => {
    render()
    expect(inHand()).toBeNull()
    focusList()
    expect(document.activeElement).toBe(list())
    expect(inHand()).toBe('e1')
    act(() => list().blur())
    act(() => useBuild.setState({ openFinding: 'w2' }))
    focusList()
    expect(inHand()).toBe('w2')
  })

  it('moves between rows with Down and Up, and stays at the ends', () => {
    render()
    focusList()
    expect(key('ArrowDown').defaultPrevented).toBe(true)
    expect(inHand()).toBe('w1')
    key('ArrowDown')
    expect(inHand()).toBe('w2')
    key('ArrowDown')
    expect(inHand()).toBe('Ideas 2')
    key('ArrowDown')
    expect(inHand()).toBe('Ideas 2')
    key('ArrowUp')
    key('ArrowUp')
    key('ArrowUp')
    expect(inHand()).toBe('e1')
    key('ArrowUp')
    expect(inHand()).toBe('e1')
    expect(row('e1').hasAttribute('data-in-hand')).toBe(true)
    expect(all('[data-in-hand]')).toHaveLength(1)
  })

  it('goes to the ends with Home and End', () => {
    render()
    focusList()
    key('End')
    expect(inHand()).toBe('Ideas 2')
    key('Home')
    expect(inHand()).toBe('e1')
  })

  it('goes to the finding with Enter, and the keyboard stays in the list', async () => {
    render()
    focusList()
    key('ArrowDown')
    key('Enter')
    await settle()
    expect(goTo).toHaveBeenCalledTimes(1)
    expect(goTo).toHaveBeenCalledWith('w1')
    expect(apply).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(list())
    expect(inHand()).toBe('w1')
    expect(row('w1').hasAttribute('data-open')).toBe(true)
  })

  it('takes the keyboard back when going to a finding left it nowhere', async () => {
    goTo.mockImplementation(async () => {
      list().blur()
      return true
    })
    render()
    focusList()
    key('Enter')
    await settle()
    expect(document.activeElement).toBe(list())
  })

  it('moves along the fixes of a row with Right and Left', () => {
    render()
    focusList()
    key('ArrowDown')
    key('ArrowRight')
    expect(inHand()).toBe('w1: Fix w1 first')
    expect(all('[data-in-hand]').map((el) => el.textContent)).toEqual(['Fix w1 first'])
    key('ArrowRight')
    expect(inHand()).toBe('w1: Fix w1 second')
    key('ArrowRight')
    key('ArrowRight')
    expect(inHand()).toBe('w1: That is intended')
    key('ArrowLeft')
    key('ArrowLeft')
    expect(inHand()).toBe('w1: Fix w1 first')
    key('ArrowLeft')
    expect(inHand()).toBe('w1')
    key('ArrowLeft')
    expect(inHand()).toBe('w1')
  })

  it('is on the row itself after Down or Up, whatever fix was in hand', () => {
    render()
    focusList()
    key('ArrowRight')
    key('ArrowRight')
    expect(inHand()).toBe('e1: Fix e1 second')
    key('ArrowDown')
    expect(inHand()).toBe('w1')
  })

  it('applies the fix in hand with Enter, and with Space', async () => {
    render()
    focusList()
    key('ArrowDown')
    key('ArrowRight')
    key('Enter')
    await settle()
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply).toHaveBeenLastCalledWith(W1, W1.fixes[0])
    key('ArrowRight')
    key(' ')
    await settle()
    expect(apply).toHaveBeenCalledTimes(2)
    expect(apply).toHaveBeenLastCalledWith(W1, W1.fixes[1])
    expect(goTo).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(list())
  })

  it('gives the keyboard back to the stage with Esc', () => {
    render()
    focusList()
    const escape = key('Escape')
    expect(document.activeElement).toBe(document.body)
    expect(escape.defaultPrevented).toBe(true)
  })

  it('keeps its own keys from the stage, and leaves every other key alone', () => {
    const heard: string[] = []
    const listen = (e: KeyboardEvent) => heard.push(e.key)
    window.addEventListener('keydown', listen)
    try {
      render()
      focusList()
      for (const name of ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter', ' ']) key(name)
      expect(heard).toEqual([])
      // A command's chord and a letter go on to the stage; with Shift an arrow is not the list's either.
      const before = inHand()
      expect(key('Y', { shiftKey: true }).defaultPrevented).toBe(false)
      expect(key('p').defaultPrevented).toBe(false)
      expect(key('ArrowDown', { shiftKey: true }).defaultPrevented).toBe(false)
      expect(key('ArrowDown', { metaKey: true }).defaultPrevented).toBe(false)
      expect(heard).toEqual(['Y', 'p', 'ArrowDown', 'ArrowDown'])
      expect(inHand()).toBe(before)
    } finally {
      window.removeEventListener('keydown', listen)
    }
  })

  it('unfolds and folds the ideas from their heading: Enter, Space, Right and Left', () => {
    render()
    focusList()
    key('End')
    expect(inHand()).toBe('Ideas 2')
    key('Enter')
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2', 'i1', 'i2'])
    expect(inHand()).toBe('Ideas 2')
    key(' ')
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2'])
    key('ArrowLeft')
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2'])
    key('ArrowRight')
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2', 'i1', 'i2'])
    key('ArrowRight')
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2', 'i1', 'i2'])
    key('ArrowDown')
    expect(inHand()).toBe('i1')
    key('ArrowUp')
    key('ArrowLeft')
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2'])
  })

  it('unfolds the names with the button at the end of the row, and passes them by', () => {
    act(() => useBuild.setState({ showIdeas: true }))
    render()
    focusList()
    key('ArrowDown')
    key('ArrowDown')
    key('ArrowDown')
    expect(inHand()).toBe('i1')
    key('ArrowRight')
    key('ArrowRight')
    expect(inHand()).toBe('i1: Show them')
    key('Enter')
    expect(all('.build-fix__name')).toHaveLength(6)
    expect(inHand()).toBe('i1: Hide them')
    key('ArrowDown')
    expect(inHand()).toBe('i2')
    key('ArrowUp')
    expect(inHand()).toBe('i1')
  })

  it('follows the finding that is opened from elsewhere', () => {
    render()
    focusList()
    expect(inHand()).toBe('e1')
    act(() => useBuild.setState({ openFinding: 'w2' }))
    expect(inHand()).toBe('w2')
    key('ArrowUp')
    expect(inHand()).toBe('w1')
  })
})

describe('after a fix is applied', () => {
  /** Applying a fix takes its finding out of the list, as the real one does. */
  function removeOnFix(): void {
    apply.mockImplementation(async (found) => {
      useList.setState({ findings: useList.getState().findings.filter((other) => other !== found) })
    })
  }

  it('has the keyboard on the row that took the place of the one that went', async () => {
    removeOnFix()
    render()
    focusList()
    key('ArrowDown')
    key('ArrowRight')
    expect(inHand()).toBe('w1: Fix w1 first')
    key('Enter')
    await settle()
    expect(shownFindings()).toEqual(['e1', 'w2'])
    expect(inHand()).toBe('w2')
    expect(document.activeElement).toBe(list())
  })

  it('has it on the last row when the one that went was the last', async () => {
    removeOnFix()
    setFindings([E1, W1])
    render()
    focusList()
    key('End')
    key('ArrowRight')
    key('Enter')
    await settle()
    expect(shownFindings()).toEqual(['e1'])
    expect(inHand()).toBe('e1')
  })

  it('has it on the empty state when nothing is left, and Enter there tries the factory', async () => {
    removeOnFix()
    const tried = vi.fn()
    command('run.toggle', ['P'], tried)
    setFindings([W1])
    render()
    focusList()
    key('ArrowRight')
    key('Enter')
    await settle()
    expect(shownFindings()).toEqual([])
    expect(q('.k-empty__title')!.textContent).toBe('Nothing to fix')
    expect(inHand()).toBe('empty')
    expect(document.activeElement).toBe(list())
    key('Enter')
    expect(tried).toHaveBeenCalledTimes(1)
  })

  it('leaves the keyboard with the stage when the fix was pressed with the mouse', async () => {
    removeOnFix()
    render()
    click(button('w1', 'Fix w1 first'))
    await settle()
    expect(shownFindings()).toEqual(['e1', 'w2'])
    expect(document.activeElement).toBe(document.body)
  })
})

describe('the chord that fixes it', () => {
  const cell = (id: string, at: number) => all(`[data-finding="${id}"] .build-fix__cell`)[at]

  /** Rests the pointer on a control until its tooltip would be up, and gives the tooltip, if it has one. */
  function tipOf(el: HTMLElement): HTMLElement | null {
    const over = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(over, 'pointerType', { value: 'mouse' })
    act(() => void el.dispatchEvent(over))
    act(() => void vi.advanceTimersByTime(600))
    const tip = document.getElementById(el.getAttribute('aria-describedby') ?? '')
    const out = new MouseEvent('pointerout', { bubbles: true })
    Object.defineProperty(out, 'pointerType', { value: 'mouse' })
    act(() => void el.dispatchEvent(out))
    return tip
  }

  it('is on the first fix of the open row, as the registry has it for the command, and on no other fix', () => {
    vi.useFakeTimers()
    try {
      // A chord made up for this test: the list spells none itself, it shows the registry's.
      command('build.fix', ['Alt+Shift+K'])
      render()
      act(() => useBuild.setState({ openFinding: 'w1' }))
      const tip = tipOf(cell('w1', 0))
      expect(tip?.getAttribute('role')).toBe('tooltip')
      expect(tip?.querySelector('span')?.textContent).toBe('Fix w1 first')
      expect(tip?.querySelector('.k-kbd')?.textContent).toMatch(/K$/)
      // The other fixes of the open row, and the first fix of a row that is not open: nothing is cut, so no tooltip at all.
      expect(tipOf(cell('w1', 1))).toBeNull()
      expect(tipOf(cell('e1', 0))).toBeNull()
      // Another row is opened: the chord moves with it.
      act(() => useBuild.setState({ openFinding: 'e1' }))
      expect(tipOf(cell('e1', 0))?.querySelector('.k-kbd')).not.toBeNull()
      expect(tipOf(cell('w1', 0))).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('is not shown while the command has no chord, or is not there', () => {
    vi.useFakeTimers()
    try {
      render()
      act(() => useBuild.setState({ openFinding: 'w1' }))
      expect(tipOf(cell('w1', 0))).toBeNull()
      act(() => registerCommands([{ id: 'build.fix', title: 'build.fix', group: 'Factory', run: () => {} }]))
      registered.push('build.fix')
      expect(tipOf(cell('w1', 0))).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the empty states', () => {
  it('says "Nothing to fix" with where work starts and ends, and offers to try it', () => {
    const tried = vi.fn()
    command('run.toggle', ['P'], tried)
    act(() => useDoc.getState().setDocument(gapsDoc()))
    setFindings([])
    render()
    expect(groups()).toEqual([])
    expect(q('.k-empty__title')!.textContent).toBe('Nothing to fix')
    expect(q('.k-empty__hint')!.textContent).toBe('Work starts at Chat message and can reach Production. Press P to try it.')
    const action = q<HTMLButtonElement>('.k-empty__action button')!
    expect(action.querySelector('.k-btn__label')!.textContent).toBe('Try it')
    expect(action.getAttribute('aria-keyshortcuts')).toBe('P')
    click(action)
    expect(tried).toHaveBeenCalledTimes(1)
  })

  it('says where work starts and can get to, and offers to try it with the key of Play', () => {
    command('run.toggle', ['P'])
    const doc = gapsDoc()
    act(() => useDoc.getState().setDocument(doc))
    setFindings([])
    render()
    expect(q('.k-empty__title')!.textContent).toBe('Nothing to fix')
    expect(q('.k-empty__hint')!.textContent).toBe('Work starts at Chat message and can reach Production. Press P to try it.')
    expect(q<HTMLButtonElement>('.k-empty__action button')!.getAttribute('aria-keyshortcuts')).toBe('P')
  })

  it('tries it at Enter on the row', () => {
    const tried = vi.fn()
    command('run.toggle', ['P'], tried)
    const doc = gapsDoc()
    act(() => useDoc.getState().setDocument(doc))
    setFindings([])
    render()
    focusList()
    key('ArrowDown')
    expect(inHand()).toBe('empty')
    key('Enter')
    expect(tried).toHaveBeenCalledTimes(1)
  })

  it('plays the scenario itself where the command is not there, and names no key', () => {
    const toggle = vi.fn()
    act(() => useRun.setState({ toggle }))
    act(() => useDoc.getState().setDocument(gapsDoc()))
    setFindings([])
    render()
    expect(q('.k-empty__hint')!.textContent).toBe('Work starts at Chat message and can reach Production.')
    click(q('.k-empty__action button')!)
    expect(toggle).toHaveBeenCalledTimes(1)
  })

  it('does not invite to press the key where nothing starts work', () => {
    command('run.toggle', ['P'])
    const doc = createDocument('One box')
    doc.nodes.box = createNode({ id: 'box', kind: 'box', layerId: doc.layers[0].id, x: 0, z: 0, label: 'A box' })
    act(() => useDoc.getState().setDocument(doc))
    setFindings([])
    render()
    expect(q('.k-empty__title')!.textContent).toBe('Nothing to fix')
    expect(q('.k-empty__hint')!.textContent).toBe('Nothing starts work yet.')
    expect(q('.k-empty__action button .k-btn__label')!.textContent).toBe('Try it')
  })

  it('says "Nothing to check yet" where no shape takes part in a run: a note and a zone', () => {
    command('run.toggle', ['P'])
    const doc = createDocument('Notes only')
    doc.nodes.note = createNode({ id: 'note', kind: 'note', layerId: doc.layers[0].id, x: 0, z: 0, label: 'A note' })
    doc.nodes.zone = createNode({ id: 'zone', kind: 'zone', layerId: doc.layers[0].id, x: 300, z: 0, label: 'A zone' })
    act(() => useDoc.getState().setDocument(doc))
    setFindings([])
    render()
    expect(q('.k-empty__title')!.textContent).toBe('Nothing to check yet')
    expect(q('.k-empty__hint')!.textContent).toBe('Draw a few parts, or open an example.')
    expect(q('.k-empty__action button .k-btn__label')!.textContent).toBe('Examples')
    expect(q('[data-empty]')!.getAttribute('data-empty')).toBe('examples')
  })

  it('says "Nothing to check yet" on a diagram with no shape, and offers the examples', () => {
    command('file.examples', ['Alt+Mod+O'], () => useUI.getState().openDialog('examples'))
    act(() => useDoc.getState().setDocument(createDocument('Empty')))
    setFindings([])
    render()
    expect(q('.k-empty__title')!.textContent).toBe('Nothing to check yet')
    expect(q('.k-empty__hint')!.textContent).toBe('Draw a few parts, or open an example.')
    const action = q<HTMLButtonElement>('.k-empty__action button')!
    expect(action.querySelector('.k-btn__label')!.textContent).toBe('Examples')
    expect(action.getAttribute('aria-keyshortcuts')).toMatch(/O$/)
    click(action)
    expect(useUI.getState().dialog).toBe('examples')
  })

  it('opens the examples with Enter when the keyboard is on the empty state', () => {
    act(() => useDoc.getState().setDocument(createDocument('Empty')))
    setFindings([])
    render()
    focusList()
    expect(inHand()).toBe('empty')
    key('Enter')
    expect(useUI.getState().dialog).toBe('examples')
  })

  it('says nothing is to fix above ideas that are folded, and gives way to them when they are shown', () => {
    setFindings([I1, I2])
    render()
    expect(q('.k-empty__title')!.textContent).toBe('Nothing to fix')
    expect(groups()).toEqual(['Ideas 2'])
    expect(shownFindings()).toEqual([])
    act(() => useBuild.setState({ showIdeas: true }))
    expect(q('.k-empty__title')).toBeNull()
    expect(shownFindings()).toEqual(['i1', 'i2'])
  })
})

describe('the dock around the list', () => {
  it('heads with how many things are to fix, never the ideas', () => {
    render(<BuildDock />)
    expect(q('.build-dock__title')!.textContent).toBe('To fix 3')
    setFindings([I1, I2])
    expect(q('.build-dock__title')!.textContent).toBe('To fix 0')
  })

  it('turns "Show ideas" on and off', () => {
    render(<BuildDock />)
    const toggle = q<HTMLInputElement>('.build-dock__head input[role="switch"]')!
    expect(toggle.checked).toBe(false)
    expect(toggle.closest('label')!.textContent).toBe('Show ideas')
    click(toggle)
    expect(useBuild.getState().showIdeas).toBe(true)
    expect(shownFindings()).toEqual(['e1', 'w1', 'w2', 'i1', 'i2'])
    click(toggle)
    expect(useBuild.getState().showIdeas).toBe(false)
  })

  it('closes the dock through its command, and shows that command’s chord', () => {
    const ran = vi.fn()
    command('factory.dock', ['Y'], ran)
    render(<BuildDock />)
    const close = q<HTMLButtonElement>('[data-testid="build-dock-close"]')!
    expect(close.getAttribute('aria-label')).toBe('Hide the panel under the drawing')
    expect(close.getAttribute('aria-keyshortcuts')).toBe('Y')
    click(close)
    expect(ran).toHaveBeenCalledTimes(1)
  })

  it('closes the dock itself where the command is not there', () => {
    act(() => useUI.getState().setDock({ open: true }))
    render(<BuildDock />)
    click(q('[data-testid="build-dock-close"]')!)
    expect(useUI.getState().dock.build.open).toBe(false)
  })

  it('reads the drawing in its lines, and follows it', () => {
    act(() => useDoc.getState().setDocument(gapsDoc()))
    render(<BuildDock />)
    expect(all('.build-dock__line').map((el) => el.textContent)).toEqual([
      'This drawing runs as 11 shapes that take part, 6 hand-offs, 1 call and 1 relation.',
      'Work starts at Chat message and ends at Production.',
    ])
    act(() => useDoc.getState().updateNode('prod', { label: 'Live' }))
    expect(all('.build-dock__line')[1].textContent).toBe('Work starts at Chat message and ends at Live.')
  })

  it('adds one line about the run on the stage, in the strip’s own words', () => {
    act(() => useDoc.getState().setDocument(gapsDoc()))
    render(<BuildDock />)
    expect(q('[data-testid="build-dock-run"]')).toBeNull()
    const run = simulate(factoryGraph(), BUILT_IN_SCENARIOS[0])
    act(() => useRun.setState({ run, status: 'working' }))
    expect(q('[data-testid="build-dock-run"]')).toBeNull()
    act(() => useRun.setState({ run, status: 'ready' }))
    const line = q('[data-testid="build-dock-run"]')!.textContent ?? ''
    expect(line).toMatch(/^From this run: .+ Work came to \d+ of 11 shapes\.$/)
    expect(all('.build-dock__line')).toHaveLength(3)
    act(() => useRun.setState({ run, status: 'old' }))
    expect(q('[data-testid="build-dock-run"]')!.textContent).toBe(line)
    act(() => useRun.setState({ run: null, status: 'none' }))
    expect(q('[data-testid="build-dock-run"]')).toBeNull()
  })

  it('says how far work got, once, and no time or cost where nothing in the drawing says how work runs', () => {
    const doc = madeToSayNothing(gapsDoc())
    act(() => useDoc.getState().setDocument(doc))
    render(<BuildDock />)
    const run = simulate(factoryGraph(), BUILT_IN_SCENARIOS[0])
    expect(run.totals.started).toBeGreaterThan(0)
    act(() => useRun.setState({ run, status: 'ready' }))
    expect(q('[data-testid="build-dock-run"]')!.textContent).toMatch(/^From this run: Work came to \d+ of \d+ shapes\.$/)
  })
})

describe('the real list of "A line to finish"', () => {
  it('shows the two lines, "Worth fixing 3" and the three rows of the specification, each led by its first fix', () => {
    const doc = lineToFinishDoc()
    act(() => useDoc.getState().setDocument(doc))
    const findings = adviseFactory(doc, factoryGraph(), BUILT_IN_SCENARIOS[0])
    setFindings(findings)
    render(<BuildDock />)
    expect(q('.build-dock__title')!.textContent).toBe('To fix 3')
    expect(all('.build-dock__line')).toHaveLength(2)
    expect(all('.build-dock__line')[1].textContent).toBe('Work starts at New ticket and ends at Main branch.')
    expect(groups()[0]).toBe('Worth fixing 3')
    const rows = all('[data-finding][data-level="warning"]')
    expect(rows.map((el) => el.querySelector('.build-fix__say')!.textContent)).toEqual([
      'Work can go round Coding agent, Pull request, CI pipeline and Reviewer for ever.',
      'CI pipeline can end as failed, and failed work has no way on: it would end there, failed.',
      'No work can get to Staging and Production.',
    ])
    const first = rows.map((el) => el.querySelector<HTMLElement>('.build-fix__cell button')!)
    expect(first.map((el) => el.textContent)).toEqual([
      'Give up after 3 laps at Coding agent',
      'Send failed work back to Coding agent',
      'Hand work to Staging from Main branch',
    ])
    expect(first.every((el) => el.classList.contains('build-fix__btn--lead'))).toBe(true)
    // Ideas, if the drawing has any, are a folded heading under the three rows: no row of theirs is shown.
    const ideas = findings.filter((f) => f.level === 'hint')
    expect(groups()).toEqual(ideas.length > 0 ? ['Worth fixing 3', `Ideas ${ideas.length}`] : ['Worth fixing 3'])
    expect(all('[data-finding]')).toHaveLength(3)
  })

  it('keeps each of the three rows to its sentence, its first fix and "More" in a window of 1280 px', () => {
    window.innerWidth = 1280
    const doc = lineToFinishDoc()
    act(() => useDoc.getState().setDocument(doc))
    const findings = adviseFactory(doc, factoryGraph(), BUILT_IN_SCENARIOS[0])
    setFindings(findings)
    render(<BuildDock />)
    const worth = findings.filter((f) => f.level === 'warning')
    expect(worth).toHaveLength(3)
    for (const found of worth) {
      // Each has more than one fix: the first is the button, the others are in "More" in their order.
      expect(found.fixes.length).toBeGreaterThan(1)
      expect(controls(found.id)).toEqual([found.fixes[0].label, 'More'])
      click(button(found.id, 'More'))
      expect(menuItems()).toEqual(found.fixes.slice(1).map((other) => other.label))
      key('Escape')
      expect(menuItems()).toEqual([])
    }
  })
})

describe('the ideas of the factory with gaps, through the real advice', () => {
  it('are folded under their heading, and a press on it shows every one', () => {
    const doc = gapsDoc()
    act(() => useDoc.getState().setDocument(doc))
    const findings = adviseFactory(doc, factoryGraph(), BUILT_IN_SCENARIOS[0])
    const ideas = findings.filter((f) => f.level === 'hint')
    expect(ideas.length).toBeGreaterThan(0)
    setFindings(findings)
    render(<BuildDock />)
    expect(groups().at(-1)).toBe(`Ideas ${ideas.length}`)
    expect(all('[data-finding][data-level="hint"]')).toHaveLength(0)
    click(q('.build-fix__group[data-group="hint"] button')!)
    expect(all('[data-finding][data-level="hint"]')).toHaveLength(ideas.length)
    expect(all('[data-finding]')).toHaveLength(findings.length)
  })
})
