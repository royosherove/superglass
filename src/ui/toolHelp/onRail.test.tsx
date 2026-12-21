// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../../art'
import { BasicShapesButton } from '../rail/BasicShapesButton'
import { basicTooltip, factoryFamilies, familyTooltip } from '../rail/families'
import type { Family } from '../rail/families'
import { FamilyButton } from '../rail/FamilyButton'
import { barPacks } from '../rail/packGroups'

/**
 * The card on the real buttons of the rail: a group's button and "Basic shapes", each with its fly-out. What a
 * real pointer and real keys get, and where the card stands, is held in the browser (e2e/tool-help.spec.ts).
 */

let host: HTMLDivElement
let root: Root

beforeAll(() => {
  // No layout here: a tile that is "kept in view" has nowhere to scroll, and a press captures no pointer.
  Element.prototype.scrollIntoView = () => {}
  Element.prototype.hasPointerCapture = () => false
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

const FAMILIES = factoryFamilies()
const familyOf = (group: string): Family => FAMILIES.find((family) => family.group === group)!
const AGENTS = familyOf('Agents')
/** The five groups that hold shapes which something is offered beside. */
const WITH_GROUPS = ['Agents', 'Workflows', 'Harnesses', 'Models', 'Extensions', 'Channels', 'Triggers', 'Decisions']

const render = (node: ReactNode) => act(() => root.render(node))
/** A group's button as the rail mounts it in a diagram that shows pictures. */
const group = (family: Family, lastUsedId?: string) => (
  <FamilyButton key={family.group} family={family} themeId="tiles" layout="grid" lastUsedId={lastUsedId} armedId={null} />
)
const basic = <BasicShapesButton armedKind={null} placingImage={false} />

const buttonOf = (name: string) => host.querySelector<HTMLButtonElement>(`[data-rail="${name}"]`)!
const cards = () => [...document.querySelectorAll('[role="tooltip"]')]
const lineOf = (name: string) => document.querySelector(`[role="tooltip"] [data-tool-help] [data-help-line="${name}"]`)?.textContent
const order = () => [...document.querySelectorAll<HTMLElement>('[role="tooltip"] [data-tool-help] [data-help-line]')].map((line) => line.dataset.helpLine)

function pointer(type: string, el: Element, init: MouseEventInit = {}): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init })
  Object.defineProperty(event, 'pointerType', { value: 'mouse' })
  act(() => void el.dispatchEvent(event))
}

/** Rests a mouse on a control for longer than the kit's pause. */
function rest(el: Element): void {
  pointer('pointerover', el)
  act(() => void vi.advanceTimersByTime(500))
}

/** Opens a button's fly-out the way a right-click does: the press first, then the request for a menu. */
function rightClick(el: Element): void {
  pointer('pointerdown', el, { button: 2 })
  pointer('contextmenu', el, { button: 2 })
}

/**
 * What a screen reader says as the button's description: the words of the element `aria-describedby` names,
 * less what is kept from it, a space between the lines.
 */
function described(button: Element): string {
  const said = document.getElementById(button.getAttribute('aria-describedby') ?? '')
  if (!said) return ''
  const lines = [...said.querySelectorAll('[data-help-line]')].filter((line) => line.closest('[aria-hidden="true"]') === null)
  return lines.length > 0 ? lines.map((line) => line.textContent).join(' ') : (said.textContent ?? '')
}

const AGENT_ABOUT = 'Spins up for one task, then goes away. Usually goes with: Memory, Sandbox, Trigger, Model, Tools.'

describe('the card on a group\'s button', () => {
  it('leaves the button\'s name as it was, to the letter', () => {
    render([group(AGENTS), basic])

    expect(buttonOf('family').getAttribute('aria-label')).toBe(familyTooltip(AGENTS, AGENTS.concepts[0]))
    expect(buttonOf('family').getAttribute('aria-label')).toBe('Agents. Click to add Ephemeral agent. Hold, right-click or press Right for all 20')
    expect(buttonOf('basic').getAttribute('aria-label')).toBe(basicTooltip('roundedBox'))
  })

  it('says, after the rest, what the shape is, what it goes with, how it is added and its group: one card', () => {
    render(group(AGENTS))
    rest(buttonOf('family'))

    expect(cards()).toHaveLength(1)
    expect(order()).toEqual(['name', 'is', 'with', 'add', 'more', 'keys'])
    expect(lineOf('name')).toBe('Ephemeral agent')
    expect(lineOf('is')).toBe('Spins up for one task, then goes away.')
    expect(lineOf('with')).toBe('Usually goes with: Memory, Sandbox, Trigger, Model, Tools.')
    expect(lineOf('more')).toBe('One of 20 in Agents. Hold or right-click for all.')
    expect(cards()[0].textContent).not.toContain('Click to add')
  })

  it('is about the shape last used from the group, and says nothing of what goes with a zone', () => {
    render(group(AGENTS, 'agent-runtime'))
    rest(buttonOf('family'))

    expect(lineOf('name')).toBe('Agent runtime')
    expect(order()).toEqual(['name', 'is', 'add', 'more', 'keys'])
  })

  it('stands for "Basic shapes" too, with the group\'s count from its table', () => {
    render(basic)
    rest(buttonOf('basic'))

    expect(cards()).toHaveLength(1)
    expect(lineOf('name')).toBe('Rounded box')
    expect(lineOf('is')).toBe('A step, service or any generic thing.')
    expect(lineOf('more')).toBe('One of 15 in Basic shapes. Hold or right-click for all.')
    expect(order()).not.toContain('with')
  })

  it('goes at a press and does not come while the button\'s fly-out is open', () => {
    render(group(AGENTS))
    const button = buttonOf('family')
    rest(button)
    expect(cards()).toHaveLength(1)

    rightClick(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(cards()).toEqual([])

    rest(button)
    expect(cards()).toEqual([])
  })

  it('is marked as come by keys on the button the keyboard is on, and not for a pointer at rest on another button', () => {
    render([group(AGENTS), group(familyOf('People'))])
    const [agents, people] = [...host.querySelectorAll<HTMLButtonElement>('[data-rail="family"]')]
    const byKeys = () => [...document.querySelectorAll('[role="tooltip"] [data-tool-help]')].map((card) => card.hasAttribute('data-by-keys'))

    // The keyboard arrives on "Agents": its focus shows a ring, and the card stands at once.
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })))
    act(() => agents.focus())
    act(() => void vi.advanceTimersByTime(0))
    expect(agents.matches(':focus-visible')).toBe(true)
    expect(byKeys()).toEqual([true])

    // The keyboard stays there; a pointer rests on "People": that card is the pointer's.
    rest(people)
    expect(lineOf('name')).toBeDefined()
    expect(byKeys().at(-1)).toBe(false)
  })

  it('is never doubled by a browser\'s own tooltip: nothing of the buttons or of an open fly-out has a title', () => {
    render([group(AGENTS), basic])
    rightClick(buttonOf('family'))

    expect(document.querySelector('.rail-flyout')).not.toBeNull()
    expect([...document.querySelectorAll('[title]')]).toEqual([])
  })
})

describe('what a screen reader hears of a group\'s button', () => {
  it('is the sentence and what the shape goes with, with the card up and with it away', () => {
    render(group(AGENTS))
    const button = buttonOf('family')
    expect(described(button)).toBe(AGENT_ABOUT)

    rest(button)
    expect(button.getAttribute('aria-describedby')).toBe(cards()[0].id)
    expect(described(button)).toBe(AGENT_ABOUT)

    pointer('pointerout', button)
    expect(cards()).toEqual([])
    expect(described(button)).toBe(AGENT_ABOUT)
  })

  it('keeps the words of the description out of the list of buttons: two groups in one parent are two buttons and nothing else', () => {
    render([group(AGENTS), group(familyOf('People'))])

    expect([...host.children].map((child) => child.tagName)).toEqual(['BUTTON', 'BUTTON'])
    expect(described(host.children[1])).toBe('Someone who writes and reviews code.')
  })
})

describe('the line under the tiles of an open group', () => {
  const foot = () => document.querySelector('.rail-flyout [data-flyout-detail]')!
  const withLine = () => foot().querySelector('[data-help-line="with"]')
  const tile = (id: string) => document.querySelector(`.rail-flyout [data-pick="${id}"]`)!
  const field = () => document.querySelector<HTMLInputElement>('.rail-flyout input')!
  const key = (name: string) => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))

  function type(text: string): void {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    act(() => {
      set?.call(field(), text)
      field().dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  function open(node: ReactNode, name: string): void {
    render(node)
    rightClick(buttonOf(name))
  }

  it('says what goes with the tile under the pointer, under main\'s name and sentence', () => {
    open(group(AGENTS), 'family')
    pointer('pointermove', tile('orchestrator'))

    expect(foot().querySelector('.rail-about')?.textContent).toContain('Orchestrator')
    expect(foot().lastElementChild).toBe(withLine())
    expect(withLine()?.textContent).toBe('Usually goes with: Memory, Sandbox, Trigger, Model, Tools.')
    expect(foot().getAttribute('aria-hidden')).toBe('true')
  })

  it('follows the arrows as it follows the pointer', () => {
    open(group(AGENTS), 'family')
    expect(withLine()?.textContent).toBe('Usually goes with: Memory, Sandbox, Trigger, Model, Tools.')

    for (let step = 0; step < 4; step++) key('ArrowRight')
    expect(foot().querySelector('.rail-flyout__foot-name')?.textContent).toBe('Agent runtime')
    expect(withLine()?.textContent).toBe('')
  })

  it('keeps its room on a zone, which has no such line, and while a search leaves no row that has one', () => {
    open(group(AGENTS), 'family')
    pointer('pointermove', tile('agent-runtime'))
    expect(withLine()?.textContent).toBe('')
    expect(foot().hasAttribute('data-with')).toBe(true)

    type('runtime')
    expect([...document.querySelectorAll('.rail-flyout [data-pick]')].map((one) => one.getAttribute('data-pick'))).toEqual(['agent-runtime'])
    expect(foot().hasAttribute('data-with')).toBe(true)
    expect(withLine()).not.toBeNull()
  })

  it.each(FAMILIES)('has the room in $group only where a shape of the group goes with something', (family) => {
    open(group(family), 'family')

    expect(foot().hasAttribute('data-with')).toBe(WITH_GROUPS.includes(family.group))
    expect(withLine() !== null).toBe(WITH_GROUPS.includes(family.group))
  })

  it('leaves the foot of "Basic shapes", which hands in no such line, as it was', () => {
    open(basic, 'basic')
    pointer('pointermove', tile('diamond'))

    expect(foot().hasAttribute('data-with')).toBe(false)
    expect([...foot().children].map((child) => child.className)).toEqual(['rail-about'])
  })
})

describe('the button of a pack', () => {
  /** Three packs of the bar: one that is no category, one of a product, one named as a category. */
  const SAID = barPacks().filter((pack) => ['C4 model', 'Kiro', 'Agents'].includes(pack.group))
  const title = () => document.querySelector('.rail-flyout .picks__title')!
  /** The words of the title: what a pointer rests on. */
  const titleWords = () => title().querySelector('span')!

  it.each(SAID)('says the sentence of $group on its card, last but for the way by keys, and a screen reader hears it after the rest', (pack) => {
    render(group(pack))
    const button = buttonOf('family')
    rest(button)

    expect(order().slice(-3)).toEqual(['more', 'pack', 'keys'])
    expect(lineOf('more')).toBe(`One of ${pack.concepts.length} in ${pack.group}. Hold or right-click for all.`)
    expect(lineOf('pack')).toBe(pack.about)
    expect(described(button).endsWith(` ${pack.about}`)).toBe(true)

    pointer('pointerout', button)
    expect(described(button).endsWith(` ${pack.about}`)).toBe(true)
  })

  it.each(SAID)('says the sentence of $group and its count to a pointer at rest on the title of its open shapes', (pack) => {
    render(group(pack))
    rightClick(buttonOf('family'))
    rest(titleWords())

    expect(titleWords().textContent).toBe(pack.group)
    expect(cards().map((card) => card.textContent)).toEqual([`${pack.about} ${pack.concepts.length} shapes.`])
    expect([...document.querySelectorAll('[title]')]).toEqual([])
  })

  it('carries the mark of its pack where the icon set shows a bare shape, and none in a set of plain outlines', () => {
    const c4 = SAID.find((pack) => pack.group === 'C4 model')!
    const marks = () => host.querySelectorAll('[data-rail="family"] [data-family-mark]')

    render(group(c4))
    expect([buttonOf('family').getAttribute('data-shows'), marks().length]).toEqual(['c4-person', 1])

    render(<FamilyButton key="plain" family={c4} themeId={CLASSIC_THEME} layout="list" armedId={null} />)
    expect([buttonOf('family').getAttribute('data-shows'), marks().length]).toEqual(['c4-person', 0])
  })

  it('says nothing on the title of the open shapes of a category', () => {
    render(group(AGENTS))
    rightClick(buttonOf('family'))
    rest(title())

    expect(title().innerHTML).toBe('Agents')
    expect(cards()).toEqual([])
  })
})
