// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Place } from '../../tutorials/types'
import { MenuBar, MenuButton } from '../kit'
import type { MenuItem } from '../kit'
import { boxOf, designPartOf, elementOf, sideTabOf } from './places'

/*
 * Where a task that names a menu points, found on a page that holds the kit's own menu bar: the menu's button
 * while the menu is closed, the row that runs the command once it shows, the row of a submenu until that opens,
 * and the one button the bar folds into in a narrow window. jsdom lays nothing out, so every element has a box
 * here unless the test says it is gone; where a ring stands on the screen is measured in the running app.
 */

const UNDO: Place = { menu: 'edit', row: 'edit.undo' }
const CONNECTORS: Place = { menu: 'edit', row: 'select.connectors' }

const EDIT: MenuItem[] = [
  { id: 'edit/0', label: 'Undo', command: 'edit.undo' },
  { id: 'edit/1', label: 'Redo', command: 'edit.redo' },
  {
    id: 'edit/2',
    label: 'Select',
    submenu: [
      { id: 'edit/2/0', label: 'Everything on this layer', command: 'select.layer' },
      { id: 'edit/2/1', label: 'The connectors of the selected shapes', command: 'select.connectors' },
    ],
  },
]
const FILE: MenuItem[] = [{ id: 'file/0', label: 'New', command: 'file.new' }]
/** The one menu the bar folds into: each menu of the bar is a row that opens a submenu. */
const FOLDED: MenuItem[] = [
  { id: 'file', label: 'File', submenu: FILE },
  { id: 'edit', label: 'Edit', submenu: EDIT },
]

let host: HTMLDivElement
let root: Root

const words = (el: Element | null): string | null => el?.querySelector('.k-menu__label')?.textContent ?? el?.getAttribute('aria-label') ?? el?.textContent ?? null
const button = (name: string): HTMLElement => {
  const found = host.querySelector<HTMLElement>(`[data-menu~="${name}"]:not([data-gone] *)`)
  if (!found) throw new Error(`The page has no button of the menu ${name}`)
  return found
}
/** A press of the keyboard on a button: the kit opens its menu, as it does at Enter. */
const press = (el: HTMLElement): void => act(() => el.click())
const key = (name: string): void => act(() => void document.querySelector('[role="menu"]:last-of-type')?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))
const row = (label: string): HTMLElement => {
  const found = [...document.querySelectorAll<HTMLElement>('[role="menu"] .k-menu__item')].find((one) => words(one) === label)
  if (!found) throw new Error(`No open menu has a row ${label}`)
  return found
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView = () => {}
  // A box for everything that is not marked as gone: what CSS hides in the app has no box there.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const size = this.closest('[data-gone]') === null ? 20 : 0
    return { left: 0, top: 0, right: size, bottom: size, width: size, height: size, x: 0, y: 0, toJSON: () => ({}) }
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

/** The menu bar as the app lays it: a button a menu, and the one button the bar folds into; `folded` says which of the two the window shows. */
function bar(folded = false): void {
  act(() =>
    root.render(
      <>
        <span data-gone={folded ? '' : undefined}>
          <MenuBar aria-label="Main menu">
            <MenuButton name="file" label="File" items={FILE} />
            <MenuButton name="edit" label="Edit" items={EDIT} />
          </MenuBar>
        </span>
        <span data-gone={folded ? undefined : ''}>
          <MenuButton name="file edit" label="Menu" icon={<i />} items={FOLDED} />
        </span>
      </>,
    ),
  )
}

describe('where a task that names a menu points', () => {
  it('at the menu’s own button on the menu bar while the menu is closed, found by its name and not by its words', () => {
    bar()

    expect(words(elementOf(UNDO))).toBe('Edit')
    expect(boxOf(UNDO)?.inMenu).toBeUndefined()
  })

  it('at the row that runs the command once the menu is open: the ring is then told to stand over the menu', () => {
    bar()
    press(button('edit'))

    expect(words(elementOf(UNDO))).toBe('Undo')
    expect(boxOf(UNDO)?.inMenu).toBe(true)
  })

  it('at the menu’s button again when the menu is closed without it', () => {
    bar()
    press(button('edit'))
    key('Escape')

    expect(words(elementOf(UNDO))).toBe('Edit')
  })

  it('at the menu’s button while another menu is open: that one has no row for the command', () => {
    bar()
    press(button('file'))

    expect(words(elementOf(UNDO))).toBe('Edit')
  })

  it('at the row of the submenu that holds the command until that opens, then at the row itself', () => {
    bar()
    press(button('edit'))
    expect(words(elementOf(CONNECTORS))).toBe('Select')

    act(() => row('Select').click())
    expect(words(elementOf(CONNECTORS))).toBe('The connectors of the selected shapes')
  })

  it('in a narrow window at the one button the bar folds into, then down its rows: the menu, the command', () => {
    bar(true)
    expect(words(elementOf(UNDO))).toBe('Menu')

    press(button('edit'))
    expect(words(elementOf(UNDO))).toBe('Edit')

    act(() => row('Edit').click())
    expect(words(elementOf(UNDO))).toBe('Undo')
  })

  it('nowhere while neither the menu’s button nor a row for the command is on the page', () => {
    expect(elementOf(UNDO)).toBeNull()
  })
})

describe('the row of the layer under the one in hand, in the list of layers', () => {
  /** The list as the Design tab draws it in 3D: the slider of the layer in hand stands between its row and the row under it. */
  const list = (inHand: string): void => {
    host.innerHTML = `<div class="layers__list">${['Layer 3', 'Layer 2', 'Layer 1']
      .map((name) => `<div role="row" data-layer-row="${name}" aria-label="${name}"${name === inHand ? ' aria-current="true"' : ''}></div>${name === inHand ? '<div role="slider" aria-label="How solid"></div>' : ''}`)
      .join('')}</div>`
  }

  it('is that row, not the list and not the slider that stands between the two', () => {
    list('Layer 2')
    expect(words(elementOf({ place: 'side.layerBelow' }))).toBe('Layer 1')

    list('Layer 3')
    expect(words(elementOf({ place: 'side.layerBelow' }))).toBe('Layer 2')
  })

  it('is nowhere once the lowest layer is in hand: nothing is ringed that a press would not go down by', () => {
    list('Layer 1')
    expect(elementOf({ place: 'side.layerBelow' })).toBeNull()
  })

  it('is in the Design tab of the side panel, which comes forward for it', () => {
    expect(sideTabOf({ place: 'side.layerBelow' })).toBe('design')
  })
})

describe('where a story is built, in the view’s own tab of the side panel', () => {
  it('is the button that adds a step and the box for a caption, each found by the mark the tab writes on it', () => {
    host.innerHTML = '<button data-command="story.addStep">On the stage card</button><button data-command="story.addStep" data-story-place="add">Add a step</button><textarea data-story-place="caption">Caption</textarea>'
    expect(words(elementOf({ place: 'story.add' }))).toBe('Add a step')
    expect(elementOf({ place: 'story.caption' })?.tagName).toBe('TEXTAREA')
  })

  it('is the stage card’s button of the same command while the tab’s is not on the page: the chat is in front, or the panel is put away', () => {
    host.innerHTML = '<div data-testid="work-card"><button data-command="story.addStep">On the stage card</button></div><button data-command="story.addStep">In the storyboard</button>'
    expect(words(elementOf({ place: 'story.add' }))).toBe('On the stage card')
    // The box for a caption has no second place: nothing is ringed for it then.
    expect(elementOf({ place: 'story.caption' })).toBeNull()
  })
})

describe('the tab of the side panel a place is in', () => {
  it('is the view’s own tab for the switch “One piece of work | All the work”, and none for a place outside the side panel', () => {
    expect([sideTabOf({ place: 'side.reading' }), sideTabOf({ place: 'legend' }), sideTabOf({ region: 'side' })]).toEqual(['view', null, null])
    // Where a step is added and where its caption is written are in Story's own tab.
    expect([sideTabOf({ place: 'story.add' }), sideTabOf({ place: 'story.caption' })]).toEqual(['view', 'view'])
    // The two places among the layers are on the page only while the Design tab shows its list of layers.
    expect([designPartOf({ place: 'side.addLayer' }), designPartOf({ place: 'side.layerBelow' }), designPartOf({ place: 'side.reading' }), designPartOf({ region: 'side' })]).toEqual(['layers', 'layers', null, null])
  })
})
