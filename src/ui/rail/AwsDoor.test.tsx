// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FIND_A_COMMAND, helpCommands } from '../../commands/defs/help'
import { splitDefs } from '../../commands/meta'
import { getCommand, registerCommands } from '../../commands/registry'
import { AWS_TODAY } from '../../model/aws'
import { CFN_TYPES_GROUP } from '../../model/cfnFind'
import { AWS_CONCEPTS, CONCEPTS, createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { chooseShapeGrouping } from '../../store/shapeGrouping'
import { useUI } from '../../store/uiStore'
import { PACKS_OFF_THE_BAR } from '../../testing/makerPacks'
import { ToolRail } from '../ToolRail'
import { AWS_SECTION, awsIndex, awsSearched, searchAws, TYPES_DRAWN } from './aws'
import { setAwsDoorOpen } from './awsDoorOpen'
import { forgetLastUsed, lastUsed, rememberUse } from './lastUsed'
import { forgetRecentConcepts, recentConcepts } from './recent'

/** How many shapes the AWS set holds: AWS's own concepts and the three of the catalogue that are AWS's too. */
const AWS_SET = AWS_CONCEPTS.length + AWS_TODAY.length

/** How often the looks of AWS's concepts were asked for: by the Library's search, and by the door. */
const asked = vi.hoisted(() => ({ forLibrary: 0, forDoor: 0 }))

vi.mock('./aws', async (importOriginal) => {
  const real = await importOriginal<typeof import('./aws')>()
  return {
    ...real,
    awsForLibrary: (themeId?: string) => {
      asked.forLibrary++
      return real.awsForLibrary(themeId)
    },
    awsEntries: (themeId?: string) => {
      asked.forDoor++
      return real.awsEntries(themeId)
    },
  }
})

/**
 * The door "AWS" as it stands in the rail: what it shows when it opens, what the keys do in it, which button of
 * the rail an armed concept lights, and the Library's last index row that opens it.
 */

let host: HTMLDivElement
let root: Root

beforeAll(() => {
  // No layout here: a row that is "kept in view" has nowhere to scroll, and a frame is the next task.
  Element.prototype.scrollIntoView = () => {}
  // Nor does a press capture the pointer here: a tile that asks is told so.
  Element.prototype.hasPointerCapture = () => false
  window.requestAnimationFrame = ((run: FrameRequestCallback) => window.setTimeout(() => run(0), 0)) as typeof window.requestAnimationFrame
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  forgetLastUsed()
  forgetRecentConcepts()
  // The Library beside the door is held as it lists by category.
  chooseShapeGrouping('category')
  asked.forLibrary = 0
  asked.forDoor = 0
  const doc = createDocument('The door')
  doc.settings.shapeTheme = 'tiles'
  useDoc.getState().setDocument(doc)
  useUI.getState().setTool('select')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ToolRail />))
})

afterEach(() => {
  act(() => setAwsDoorOpen(false))
  act(() => root.unmount())
  host.remove()
  useUI.getState().setTool('select')
  forgetLastUsed()
  forgetRecentConcepts()
})

const railButton = (name: string) => document.querySelector<HTMLButtonElement>(`[data-rail="${name}"]`)!
const lit = (name: string) => railButton(name).getAttribute('aria-pressed') === 'true'
const door = () => document.querySelector<HTMLElement>('.rail-library--aws')
const tiles = () => [...(door()?.querySelectorAll<HTMLElement>('[data-pick]') ?? [])]
const ids = () => tiles().map((tile) => tile.getAttribute('data-pick'))
const active = () => door()?.querySelector('[data-pick][data-active]')?.getAttribute('data-pick') ?? null
const field = () => document.querySelector<HTMLInputElement>('input[aria-label="Search AWS services"]')!
const index = () =>
  [...(door()?.querySelectorAll<HTMLButtonElement>('[data-section-jump]') ?? [])].map((row) => ({
    name: row.getAttribute('data-section-jump'),
    count: Number(row.querySelector('.rail-library__count')?.textContent ?? 0),
    current: row.getAttribute('aria-current') === 'true',
  }))
const headings = () => [...(door()?.querySelectorAll('[data-section]') ?? [])].map((section) => section.getAttribute('data-section'))
const armed = () => useUI.getState().placing?.concept ?? null
/** What a tile shows under its picture. (Its tooltip, the whole name and the hint, is in the page beside it.) */
const shown = (id: string) => door()?.querySelector(`[data-pick="${id}"] .pick__name`)?.textContent ?? null

function click(element: Element | null | undefined): void {
  if (!element) throw new Error('nothing to click')
  act(() => (element as HTMLElement).click())
}

function openDoor(): void {
  click(railButton('aws'))
  if (!door()) throw new Error('the door did not open')
}

/** Presses a key in the search field and hands the event back: a key that the door takes is prevented. */
function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
  act(() => void field().dispatchEvent(event))
  return event
}

/** How far a page key goes: rows of tiles, lines of a list. */
const PAGE_OF_TILES = 3
const PAGE_OF_LINES = 8

/** The place in the list of the tile or line that is lit, -1 where none is. */
const litPlace = () => tiles().findIndex((tile) => tile.hasAttribute('data-active'))

/** The places of the tiles row by row, as the page lays them: every section a grid of its own, as wide as the list says. */
function rowsOnPage(): number[][] {
  const list = door()?.querySelector<HTMLElement>('.picks')
  const width = Number(list?.style.getPropertyValue('--picks-columns'))
  if (!list || !(width > 0)) throw new Error('the list says no count of columns')
  const rows: number[][] = []
  let place = 0
  for (const section of list.querySelectorAll('[data-section]')) {
    const count = section.querySelectorAll('[data-pick]').length
    for (let start = 0; start < count; start += width) rows.push(Array.from({ length: Math.min(width, count - start) }, (_, at) => place + start + at))
    place += count
  }
  return rows
}

/** The tile of a row in a column, or the last tile of a row too short to have that column. */
const inColumn = (rows: number[][], row: number, column: number) => rows[row][Math.min(column, rows[row].length - 1)]

function type(text: string): void {
  const input = field()
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('the door “AWS” in the rail', () => {
  it('stands after the Library, as letters, and is not lit until it is open or a service of AWS is armed', () => {
    const foot = [...document.querySelectorAll('[data-rail]')].map((button) => button.getAttribute('data-rail'))
    expect(foot.slice(foot.indexOf('basic'))).toEqual(['basic', 'library', 'aws', 'palette', 'shortcuts'])
    expect(railButton('aws').textContent).toBe('AWS')
    expect(railButton('aws').querySelector('svg, img')).toBeNull()
    expect(lit('aws')).toBe(false)
    expect(door()).toBeNull()
    // Nothing of AWS's is made for a rail that nobody opened.
    expect(asked).toEqual({ forLibrary: 0, forDoor: 0 })
  })

  it('opens at Artificial Intelligence: one category under its headings, the short word on each tile', () => {
    openDoor()
    expect(lit('aws')).toBe(true)
    expect(door()?.getAttribute('data-aws-category')).toBe('Artificial Intelligence')
    expect(tiles()).toHaveLength(79)
    expect(headings()).toEqual(['AWS Bedrock', 'Models in AWS Bedrock', 'AWS Bedrock AgentCore', 'AWS Nova', 'AWS Q', 'AWS SageMaker AI', 'More AI services'])
    expect(ids().slice(0, 3)).toEqual(['bedrock', 'aws-bedrock-agents', 'aws-bedrock-knowledge-bases'])
    expect(shown('bedrock')).toBe('Bedrock')
    expect(shown('aws-bedrock-agentcore-runtime')).toBe('AgentCore Runtime')
    expect(shown('aws-bedrock-anthropic-claude')).toBe('Claude')
    // The whole name and what it is for are there to be read: the tile's tooltip.
    expect(door()?.querySelector('[data-pick="aws-bedrock-agentcore-runtime"]')?.textContent).toContain('AWS Bedrock AgentCore Runtime. Where an agent runs')
    const rows = index()
    expect(rows).toHaveLength(24)
    expect(rows[0]).toEqual({ name: 'Artificial Intelligence', count: 79, current: true })
    expect(rows.reduce((sum, row) => sum + row.count, 0)).toBe(AWS_SET)
    expect(rows.filter((row) => row.current)).toHaveLength(1)
    // The search field is the one the flyout hands the keyboard to, and the first tile is the one Enter would pick.
    expect(field().hasAttribute('data-autofocus')).toBe(true)
    expect(field().getAttribute('aria-activedescendant')).toBe(tiles()[0].id)
    expect(active()).toBe('bedrock')
    // What a tile is for is said under the list while the keyboard drives it: the whole name and the hint.
    expect(door()?.querySelector('[data-library-detail]')?.textContent).toContain('AWS Bedrock')
  })

  it('moves over the tiles with the arrow keys, and Enter arms the one that is highlighted', () => {
    openDoor()
    key('ArrowRight')
    expect(active()).toBe('aws-bedrock-agents')
    key('ArrowDown')
    // A row is four tiles: down is the tile under it, in the same column.
    expect(active()).toBe(ids()[5])
    key('ArrowUp')
    expect(active()).toBe('aws-bedrock-agents')
    key('ArrowLeft')
    expect(active()).toBe('bedrock')
    key('ArrowRight')
    key('ArrowRight')
    expect(active()).toBe('aws-bedrock-knowledge-bases')
    expect(door()?.querySelector('[data-library-detail]')?.textContent).toContain('AWS Bedrock Knowledge Bases')
    key('Enter')
    expect(armed()).toBe('aws-bedrock-knowledge-bases')
    expect(useUI.getState().tool).toBe('place')
    // Picked: the door closes, stays lit for what is armed, and remembers it under its own slot alone.
    expect(door()).toBeNull()
    expect(lit('aws')).toBe(true)
    expect(lit('library')).toBe(false)
    expect(lastUsed()).toEqual({ [AWS_SECTION]: 'aws-bedrock-knowledge-bases' })
    expect(recentConcepts()).toEqual([])
  })

  it('shows one category at a time: the one whose row of the index was pressed', () => {
    openDoor()
    click(door()?.querySelector('[data-section-jump="Storage"]'))
    expect(door()?.getAttribute('data-aws-category')).toBe('Storage')
    expect(tiles()).toHaveLength(16)
    expect(ids()[0]).toBe('aws-simple-storage-service')
    expect(shown('aws-simple-storage-service')).toBe('S3')
    expect(headings()).toEqual(['Storage'])
    expect(index().find((row) => row.current)?.name).toBe('Storage')
    expect(active()).toBe('aws-simple-storage-service')
    // Among tiles, right is the next tile.
    key('ArrowRight')
    expect(door()?.getAttribute('data-aws-category')).toBe('Storage')
    expect(active()).toBe(ids()[1])
  })

  it('is a list in Classic, one concept to a line, where left and right step from category to category', () => {
    act(() => useDoc.getState().setShapeTheme('classic'))
    openDoor()
    expect(door()?.classList.contains('rail-library--grid')).toBe(false)
    expect(tiles()).toHaveLength(79)
    expect(shown('aws-bedrock-agents')).toBe('Bedrock Agents')
    // No line under the list in a list: each line says what it is for itself.
    expect(door()?.querySelector('[data-library-detail]')).toBeNull()
    key('ArrowDown')
    expect(active()).toBe('aws-bedrock-agents')
    key('ArrowRight')
    expect(door()?.getAttribute('data-aws-category')).toBe('Analytics')
    expect(active()).toBe(ids()[0])
    key('ArrowLeft')
    key('ArrowLeft')
    // Before the first category comes the last.
    expect(door()?.getAttribute('data-aws-category')).toBe('General Icons')
    expect(ids()).toEqual(['aws-marketplace'])
    key('Enter')
    expect(armed()).toBe('aws-marketplace')
  })

  it('goes a page of tiles further with Page Down and back with Page Up, in the same column, and stops at the first and at the last row where an arrow down goes round', () => {
    openDoor()
    const rows = rowsOnPage()
    const last = rows.length - 1
    expect(last).toBeGreaterThan(2 * PAGE_OF_TILES)
    const column = rows[0].length - 1
    for (let step = 0; step < column; step++) key('ArrowRight')
    expect(litPlace()).toBe(rows[0][column])
    expect(key('PageDown').defaultPrevented).toBe(true)
    expect(litPlace()).toBe(inColumn(rows, PAGE_OF_TILES, column))
    expect(key('PageUp').defaultPrevented).toBe(true)
    expect(litPlace()).toBe(rows[0][column])
    key('PageDown')
    key('PageDown')
    expect(litPlace()).toBe(inColumn(rows, 2 * PAGE_OF_TILES, column))
    for (let page = 0; page < rows.length; page++) key('PageUp')
    expect(litPlace()).toBe(rows[0][column])
    for (let page = 0; page < rows.length; page++) key('PageDown')
    expect(litPlace()).toBe(inColumn(rows, last, column))
    key('PageDown')
    expect(litPlace()).toBe(inColumn(rows, last, column))
    key('ArrowDown')
    expect(litPlace()).toBe(rows[0][column])
  })

  it('goes eight lines further with Page Down in Classic and back with Page Up, and stops at the last and at the first line', () => {
    act(() => useDoc.getState().setShapeTheme('classic'))
    openDoor()
    const lines = tiles().length
    expect(lines).toBeGreaterThan(2 * PAGE_OF_LINES)
    expect(litPlace()).toBe(0)
    expect(key('PageDown').defaultPrevented).toBe(true)
    expect(litPlace()).toBe(PAGE_OF_LINES)
    for (let page = 0; page < lines; page += PAGE_OF_LINES) key('PageDown')
    expect(litPlace()).toBe(lines - 1)
    key('PageDown')
    expect(litPlace()).toBe(lines - 1)
    expect(key('PageUp').defaultPrevented).toBe(true)
    expect(litPlace()).toBe(lines - 1 - PAGE_OF_LINES)
    for (let page = 0; page < lines; page += PAGE_OF_LINES) key('PageUp')
    expect(litPlace()).toBe(0)
    key('PageUp')
    expect(litPlace()).toBe(0)
  })

  it('takes no page key where a search finds no service', () => {
    openDoor()
    type('zzzz')
    expect(tiles()).toHaveLength(0)
    expect(key('PageDown').defaultPrevented).toBe(false)
    expect(key('PageUp').defaultPrevented).toBe(false)
  })

  it('searches every category, picks what was typed with Enter, and clears the field at the first Esc', () => {
    openDoor()
    type('lambda')
    expect(active()).toBe('aws-lambda')
    expect(door()?.hasAttribute('data-aws-category')).toBe(false)
    expect(index().find((row) => row.name === 'Compute')?.count).toBeGreaterThan(0)
    expect(index().find((row) => row.name === 'Satellite')?.count).toBe(0)
    key('Escape')
    expect(field().value).toBe('')
    expect(door()?.getAttribute('data-aws-category')).toBe('Artificial Intelligence')
    type('zzzz')
    expect(tiles()).toHaveLength(0)
    expect(document.querySelector('.rail-flyout__none')?.textContent).toContain('No AWS service matches “zzzz”')
    type('s3')
    expect(active()).toBe('aws-simple-storage-service')
    key('Enter', { shiftKey: true })
    expect(armed()).toBe('aws-simple-storage-service')
    expect(lastUsed()[AWS_SECTION]).toBe('aws-simple-storage-service')
  })

  it('goes on showing its category while only “Amazon” or “AWS” is typed, and finds a name with one of them in it', () => {
    openDoor()
    const before = ids()
    for (const vendor of ['amazon', 'AWS ', 'amazon aws']) {
      type(vendor)
      expect(door()?.getAttribute('data-aws-category'), vendor).toBe('Artificial Intelligence')
      expect(ids(), vendor).toEqual(before)
      expect(active(), vendor).toBe('bedrock')
      expect(document.querySelector('.rail-flyout__none'), vendor).toBeNull()
    }
    // The first Esc still clears what was typed.
    key('Escape')
    expect(field().value).toBe('')
    expect(door()).not.toBeNull()
    // More typed, the search begins: the word is passed over at the head, in the middle and at the end.
    type('amazon q')
    expect(door()?.hasAttribute('data-aws-category')).toBe(false)
    expect(active()).toBe('aws-q')
    type('PyTorch on AWS')
    expect(ids()).toEqual(['aws-pytorch-on-aws'])
    type('Anthropic Claude in Amazon Bedrock')
    expect(ids()).toEqual(['aws-bedrock-anthropic-claude'])
    expect(active()).toBe('aws-bedrock-anthropic-claude')
    key('Enter')
    expect(armed()).toBe('aws-bedrock-anthropic-claude')
  })

  it('opens at the category of the AWS concept used last, with that concept highlighted', () => {
    act(() => rememberUse(AWS_SECTION, 'aws-ec2'))
    openDoor()
    expect(door()?.getAttribute('data-aws-category')).toBe('Compute')
    expect(active()).toBe('aws-ec2')
    expect(ids().slice(0, 2)).toEqual(['aws-lambda', 'aws-ec2'])
  })

  it('keeps what was picked in it out of the Library’s “Recently used”, also AWS Bedrock, which the catalogue has too', () => {
    const library = () => document.querySelector<HTMLElement>('.rail-library:not(.rail-library--aws)')
    const libraryHeads = () => [...(library()?.querySelectorAll('[data-section]') ?? [])].map((section) => section.getAttribute('data-section'))
    openDoor()
    // The first tile of the door is AWS Bedrock, one of the three concepts the catalogue has itself.
    expect(active()).toBe('bedrock')
    key('Enter')
    expect(armed()).toBe('bedrock')
    expect(recentConcepts()).toEqual([])
    // Its family remembers it as before, and the door as well.
    expect(lastUsed()).toEqual({ Models: 'bedrock', [AWS_SECTION]: 'bedrock' })
    // A press on a tile (the start of a drag) is a pick in the door as well.
    openDoor()
    const tile = door()?.querySelector<HTMLElement>('[data-pick="sagemaker-endpoint"]')
    expect(tile).not.toBeNull()
    act(() => void tile?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, buttons: 1 })))
    expect(armed()).toBe('sagemaker-endpoint')
    expect(recentConcepts()).toEqual([])
    click(tile)
    expect(armed()).toBe('sagemaker-endpoint')
    expect(recentConcepts()).toEqual([])
    expect(lastUsed()).toEqual({ Models: 'sagemaker-endpoint', [AWS_SECTION]: 'sagemaker-endpoint' })
    act(() => useUI.getState().setTool('select'))
    act(() => setAwsDoorOpen(false))
    // The Library opens with no “Recently used”: nothing was picked from its own list.
    click(railButton('library'))
    expect(libraryHeads()).toHaveLength(19 + PACKS_OFF_THE_BAR.length)
    expect(library()?.querySelectorAll('[data-pick]')).toHaveLength(CONCEPTS.length)
    // Picked there, the same concept is one of the recent ones, as before.
    click(library()?.querySelector('[data-pick="bedrock"]'))
    expect(armed()).toBe('bedrock')
    expect(recentConcepts()).toEqual(['bedrock'])
    act(() => useUI.getState().setTool('select'))
    click(railButton('library'))
    expect(libraryHeads()).toHaveLength(20 + PACKS_OFF_THE_BAR.length)
    expect(library()?.querySelectorAll('[data-pick]')).toHaveLength(CONCEPTS.length + 1)
  })

  it('is lit by an armed service of AWS; one of the catalogue’s lights its family, any other the Library', () => {
    const family = (group: string) => document.querySelector(`[data-rail="family"][data-family="${group}"]`)?.getAttribute('aria-pressed') === 'true'
    act(() => useUI.getState().startPlacing({ concept: 'aws-lambda' }))
    expect([lit('aws'), lit('library')]).toEqual([true, false])
    // AWS Bedrock is the catalogue's own: its family answers, and the Models button shows it.
    act(() => useUI.getState().startPlacing({ concept: 'bedrock' }))
    expect([lit('aws'), lit('library'), family('Models')]).toEqual([false, false, true])
    expect(document.querySelector('[data-rail="family"][data-family="Models"]')?.getAttribute('data-shows')).toBe('bedrock')
    // A service of AWS never becomes what a family's button shows.
    act(() => useUI.getState().startPlacing({ concept: 'aws-nova-pro' }))
    expect(document.querySelector('[data-rail="family"][data-family="Models"]')?.getAttribute('data-shows')).toBe('bedrock')
    expect([lit('aws'), family('Models')]).toEqual([true, false])
    // A concept with no family and no place at AWS is the Library's.
    act(() => useUI.getState().startPlacing({ concept: 'database' }))
    expect([lit('aws'), lit('library')]).toEqual([false, true])
    act(() => useUI.getState().setTool('select'))
    expect([lit('aws'), lit('library')]).toEqual([false, false])
  })
})

describe('the Library beside the door', () => {
  const library = () => document.querySelector<HTMLElement>('.rail-library:not(.rail-library--aws)')
  const rows = () => [...(library()?.querySelectorAll<HTMLButtonElement>('[data-section-jump]') ?? [])]

  it('is what it was when it opens, with an index row “AWS” that opens the door, before the names of the cloud makers’ packs', () => {
    click(railButton('library'))
    expect(library()).not.toBeNull()
    expect(library()?.querySelectorAll('[data-pick]')).toHaveLength(CONCEPTS.length)
    expect(library()?.querySelectorAll('[data-section]')).toHaveLength(19 + PACKS_OFF_THE_BAR.length)
    expect([...(library()?.querySelectorAll('[data-pick]') ?? [])].filter((tile) => /^aws-(?!context$)/.test(tile.getAttribute('data-pick') ?? ''))).toHaveLength(0)
    const aws = rows()[rows().length - 1 - PACKS_OFF_THE_BAR.length]
    expect(aws.getAttribute('data-section-jump')).toBe(AWS_SECTION)
    expect(aws.textContent).toBe(`AWS${AWS_SET}`)
    expect(rows().slice(-PACKS_OFF_THE_BAR.length).map((row) => row.getAttribute('data-section-jump'))).toEqual(PACKS_OFF_THE_BAR.map((pack) => pack.name))
    expect(rows()).toHaveLength(20 + PACKS_OFF_THE_BAR.length)
    // The Library made its own looks and not one of AWS's.
    expect(asked).toEqual({ forLibrary: 0, forDoor: 0 })
    click(aws)
    // The door opens a moment later, once the Library is out of the way.
    return new Promise<void>((done) => {
      setTimeout(() => {
        act(() => undefined)
        expect(door()).not.toBeNull()
        expect(door()?.getAttribute('data-aws-category')).toBe('Artificial Intelligence')
        expect(asked.forLibrary).toBe(0)
        expect(asked.forDoor).toBeGreaterThan(0)
        done()
      }, 20)
    })
  })

  it('finds a service of AWS in its search, in one last section “AWS”, and Enter there lights the door', () => {
    click(railButton('library'))
    expect(asked.forLibrary).toBe(0)
    const input = document.querySelector<HTMLInputElement>('.k-popover input[role="combobox"]')!
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    act(() => {
      set?.call(input, 'lambda')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    // A search is what asks for AWS's looks; the door's own list is still not made.
    expect(asked.forLibrary).toBeGreaterThan(0)
    expect(asked.forDoor).toBe(0)
    const sections = [...(library()?.querySelectorAll('[data-section]') ?? [])].map((section) => section.getAttribute('data-section'))
    expect(sections[sections.length - 1]).toBe(AWS_SECTION)
    expect(library()?.querySelector('[data-pick][data-active]')?.getAttribute('data-pick')).toBe('aws-lambda')
    expect(library()?.querySelector('[data-pick="function"]')).not.toBeNull()
    act(() => void input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    expect(armed()).toBe('aws-lambda')
    expect([lit('aws'), lit('library')]).toEqual([true, false])
    expect(recentConcepts()).toEqual([])
  })
})

describe('the resource types of AWS CloudFormation behind the door “AWS”', () => {
  const more = () => door()?.querySelector('.picks__more')?.textContent ?? null

  it('lists a type that a typing finds in one last section, in no category, and Enter arms it', () => {
    openDoor()
    type('glue crawler')
    expect(ids()).toEqual(['AWS::Glue::Crawler'])
    expect(headings()).toEqual([CFN_TYPES_GROUP])
    expect(shown('AWS::Glue::Crawler')).toBe('Glue Crawler')
    expect(index().every((row) => row.count === 0)).toBe(true)
    expect(more()).toBeNull()
    key('Enter')
    expect(armed()).toBe('AWS::Glue::Crawler')
    expect([lit('aws'), lit('library')]).toEqual([true, false])
  })

  it('lists the types after the services, whose lead and counts stand: sixty at the most, with one line for the rest', () => {
    openDoor()
    type('ec2')
    const services = searchAws(awsSearched('tiles'), 'ec2')
    expect(services.entries.length).toBeGreaterThan(0)
    expect(ids().slice(0, services.entries.length)).toEqual(services.entries.map((entry) => entry.id))
    expect(active()).toBe(services.entries[services.best].id)
    expect(index().map(({ name, count }) => ({ group: name, count }))).toEqual(awsIndex(services.entries))
    expect(ids().length - services.entries.length).toBe(TYPES_DRAWN)
    expect(headings()[headings().length - 1]).toBe(CFN_TYPES_GROUP)
    expect(more()).toMatch(/^\d+ more resource types match\. Type more to narrow them\.$/)
  })

  it('lists no type for one letter, nor while nothing is typed', () => {
    openDoor()
    const opened = ids()
    expect(opened.some((id) => id?.includes('::'))).toBe(false)
    type('e')
    expect(ids().length).toBeGreaterThan(0)
    expect(ids().some((id) => id?.includes('::'))).toBe(false)
    expect(more()).toBeNull()
    type('')
    expect(ids()).toEqual(opened)
  })
})

describe('the resource types of AWS CloudFormation in the Library’s search', () => {
  const library = () => document.querySelector<HTMLElement>('.rail-library:not(.rail-library--aws)')
  const inAws = () => [...(library()?.querySelectorAll(`[data-section="${AWS_SECTION}"] [data-pick]`) ?? [])].map((tile) => tile.getAttribute('data-pick') ?? '')
  const isType = (id: string) => id.includes('::')

  function typeInLibrary(text: string): void {
    const input = document.querySelector<HTMLInputElement>('.k-popover input[role="combobox"]')!
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    act(() => {
      set?.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  it('stands in the last section “AWS”, after the services and their parts, and a click on its tile arms it', () => {
    click(railButton('library'))
    typeInLibrary('s3 bucket')
    const first = inAws().findIndex(isType)
    expect(first).toBeGreaterThan(0)
    expect(inAws().slice(first).every(isType)).toBe(true)
    expect(inAws()).toContain('AWS::S3::Bucket')
    expect(library()?.querySelector('[data-pick="AWS::S3::Bucket"] .pick__name')?.textContent).toBe('S3 Bucket')
    // What led before the types came leads still.
    expect(isType(library()?.querySelector('[data-pick][data-active]')?.getAttribute('data-pick') ?? '')).toBe(false)
    click(library()?.querySelector('[data-pick="AWS::S3::Bucket"]'))
    expect(armed()).toBe('AWS::S3::Bucket')
    expect([lit('aws'), lit('library')]).toEqual([true, false])
  })

  it('draws sixty at the most, with one line that says how many more, and none for one letter', () => {
    click(railButton('library'))
    typeInLibrary('ec2')
    expect(inAws().filter(isType)).toHaveLength(TYPES_DRAWN)
    expect(library()?.querySelector('.picks__more')?.textContent).toMatch(/^\d+ more resource types match\. Type more to narrow them\.$/)
    typeInLibrary('e')
    expect(inAws().some(isType)).toBe(false)
    expect(library()?.querySelector('.picks__more')).toBeNull()
  })
})

describe('what the door “AWS” finds that is no service', () => {
  beforeAll(() => registerCommands(splitDefs(helpCommands())))

  it('sends a person to the list of commands for what it does not hold: a part of a service that is no resource type', () => {
    openDoor()
    type('bucket with objects')
    expect(tiles()).toHaveLength(0)
    const says = document.querySelector('.rail-flyout__none')?.textContent
    expect(says).toContain('No AWS service matches “bucket with objects”')
    expect(says).toContain(`A part of a service, like an S3 bucket, is found in “${getCommand(FIND_A_COMMAND)!.title}”`)
  })

  it('finds the catalogue’s “AWS context” by its name, under its family and in no category of AWS, and Enter arms it', () => {
    openDoor()
    for (const typed of ['aws context', 'context', 'AWS Context']) {
      type(typed)
      expect(active(), typed).toBe('aws-context')
    }
    expect(shown('aws-context')).toBe('AWS context')
    // It stands after AWS's services; only the resource types that the word finds come after it.
    expect(headings().filter((heading) => heading !== CFN_TYPES_GROUP).pop()).toBe('Context')
    // No category counts it, nor a resource type: the counts are of the services found beside it.
    const types = ids().filter((id) => id?.includes('::')).length
    expect(index().reduce((sum, row) => sum + row.count, 0)).toBe(tiles().length - 1 - types)
    key('Enter')
    expect(armed()).toBe('aws-context')
    // It is the catalogue's own: its family's button is lit, not the door.
    expect(lit('aws')).toBe(false)
  })

  it('shows it in no category while nothing is typed', () => {
    openDoor()
    expect(ids()).not.toContain('aws-context')
    type('aws')
    expect(ids()).not.toContain('aws-context')
  })
})

