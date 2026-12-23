// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME, shapeThemes } from '../../art'
import { packPictureId } from '../../art/registry'
import { useKeeping } from '../../persistence/status'
import { PACKS_OFF_THE_BAR } from '../../testing/makerPacks'
import { PACKS_SAID_OFF_THE_BAR } from '../../testing/plainPacks'
import { useDoc } from '../../store/docStore'
import { chooseShapeGrouping } from '../../store/shapeGrouping'
import { useUI } from '../../store/uiStore'
import { ToolRail } from '../ToolRail'
import { BarChooser } from './BarChooser'
import type { BarChooserProps } from './BarChooser'
import { forgetBarChoices, setOnBar } from './barChoice'
import { forgetLastUsed } from './lastUsed'
import { barPacks, packGroups } from './packGroups'

/**
 * "On the left bar": the list that stands in the Library in place of the shapes, a tick for each pack that ships
 * shapes, with the picture of the pack's icon before its name. What a tick does to the bar itself is held where
 * the bar is drawn (src/ui/ToolRail.test.tsx).
 */

const KEY = 'superglass.railPacks'
const PACKS = packGroups()
/** The packs that are ticked before a choice, as the list names them: those that the bar begins with. */
const AS_IT_BEGAN = PACKS.map((pack) => pack.group).filter((name) => barPacks().some((pack) => pack.group === name))
/** The packs that the bar begins without. */
const OFF_AS_IT_BEGAN = PACKS.map((pack) => pack.group).filter((name) => !AS_IT_BEGAN.includes(name))

let host: HTMLDivElement
let root: Root
const onBack = vi.fn()
const onType = vi.fn()

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.clearAllMocks()
  // The ticks are in use until they are read anew over a browser that keeps none, as a practice session reads them.
  localStorage.clear()
  act(() => useKeeping.setState({ browserCopy: 'practice' }))
  act(() => useKeeping.setState({ browserCopy: 'kept' }))
})

function show(props: Partial<BarChooserProps> = {}): void {
  act(() => root.render(<BarChooser takesKeys={false} onBack={onBack} onType={onType} {...props} />))
}

const list = () => host.querySelector<HTMLElement>('[role="group"]')!
const ticks = () => [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
/** Every word of each row. */
const rows = () => ticks().map((tick) => tick.closest('label')?.textContent)
const ticked = () => ticks().flatMap((tick, at) => (tick.checked ? [PACKS[at].group] : []))
const button = (words: string) => [...host.querySelectorAll('button')].find((one) => one.textContent?.startsWith(words))
const click = (element: Element | undefined) => act(() => (element as HTMLElement).click())
const key = (on: Element, name: string) => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))

describe('the list “On the left bar”', () => {
  it('names every pack that ships shapes, from A to Z, under its title, each with a tick and no number, for the eye or for a screen reader; before a choice the ticked packs are those that the bar begins with', () => {
    show()
    expect(list().getAttribute('aria-labelledby')).toBe(host.querySelector('h3')?.id)
    expect(host.querySelector('h3')?.textContent).toBe('On the left bar')
    // A row says the pack's name and nothing else, and a screen reader takes the tick's name from it.
    expect(rows()).toEqual(PACKS.map((pack) => pack.group))
    expect([rows()[0], rows()[3]]).toEqual(['Abstract bindings', 'Agents'])
    expect(ticks().map((tick) => tick.getAttribute('aria-label'))).toEqual(PACKS.map(() => null))
    expect(ticked()).toEqual(AS_IT_BEGAN)
  })

  it('keeps a tick the moment it is taken off or put on, under the pack’s folder', () => {
    show()
    const at = (name: string) => ticks()[PACKS.findIndex((pack) => pack.group === name)]
    click(at('Agents'))
    expect(at('Agents').checked).toBe(false)
    expect(localStorage.getItem(KEY)).toBe('{"agents":false}')
    click(at('C4 model'))
    click(at('Flow'))
    expect([at('C4 model').checked, at('Flow').checked]).toEqual([false, true])
    expect(localStorage.getItem(KEY)).toBe('{"agents":false,"c4":false,"flow":true}')
    click(at('Agents'))
    expect(PACKS.map((pack) => pack.group).filter((name) => !ticked().includes(name))).toEqual(['Architecture', 'C4 model', 'Cloud', ...PACKS_SAID_OFF_THE_BAR.map((pack) => pack.name)].sort())
  })

  it.each(PACKS_OFF_THE_BAR)('has a row for $name, a pack that says it stays off the bar, with no tick in a browser that never chose, under the picture of its first shape; its tick is kept under the pack’s folder, and “Reset” takes it off again', ({ folder, name, first }) => {
    show()
    const row = () => ticks()[PACKS.findIndex((pack) => pack.group === name)]
    expect(row().checked).toBe(false)
    expect(row().closest('label')?.querySelector('[data-shows]')?.getAttribute('data-shows')).toBe(first)
    click(row())
    expect([row().checked, localStorage.getItem(KEY)]).toEqual([true, `{"${folder}":true}`])
    click(button('Reset'))
    expect([row().checked, localStorage.getItem(KEY)]).toEqual([false, null])
  })

  it('has a row for Cloud, the pack that holds only zones, with no tick in a browser that never chose, under the picture of Cloud account; its tick is kept under the pack’s folder, and “Reset” takes it off again', () => {
    show()
    const cloud = () => ticks()[PACKS.findIndex((pack) => pack.group === 'Cloud')]
    expect(cloud().checked).toBe(false)
    expect(cloud().closest('label')?.querySelector('[data-shows]')?.getAttribute('data-shows')).toBe('cloud-account')
    click(cloud())
    expect([cloud().checked, localStorage.getItem(KEY)]).toEqual([true, '{"cloud":true}'])
    click(button('Reset'))
    expect([cloud().checked, localStorage.getItem(KEY)]).toEqual([false, null])
  })

  it('takes every tick off by “Untick all” and puts the bar back as it began by “Reset”, from every state; neither word changes and no “Tick all” stands', () => {
    show()
    const words = () => [...host.querySelectorAll('.rail-bar-packs__head button')].map((word) => word.textContent)
    /** What is ticked and what the browser keeps after a press on one of the two words. */
    const after = (word: string) => {
      click(button(word))
      expect(words(), word).toEqual(['Untick all', 'Reset'])
      return [ticked(), localStorage.getItem(KEY)]
    }
    // As it began: "Reset" changes nothing.
    expect(after('Reset')).toEqual([AS_IT_BEGAN, null])
    // No pack ticked: "Untick all" changes nothing, and "Reset" brings the bar back.
    expect(after('Untick all')[0]).toEqual([])
    expect(after('Untick all')[0]).toEqual([])
    expect(after('Reset')).toEqual([AS_IT_BEGAN, null])
    // Some packs ticked.
    click(button('Untick all'))
    click(ticks()[5])
    expect(ticked()).toEqual([PACKS[5].group])
    expect(after('Reset')).toEqual([AS_IT_BEGAN, null])
    // Every pack ticked: "Reset", then the ticks of the packs that it leaves off.
    for (const name of OFF_AS_IT_BEGAN) click(ticks()[PACKS.findIndex((pack) => pack.group === name)])
    expect(ticked()).toEqual(PACKS.map((pack) => pack.group))
    expect(after('Reset')).toEqual([AS_IT_BEGAN, null])
  })

  it('says under the ticks that AWS, Basic shapes and the Library never leave the bar: one line of at most 70 letters, which a screen reader hears of the list and which stands outside the rows that roll', () => {
    show()
    const line = host.querySelector('.rail-bar-packs__always')
    expect(line?.closest('.rail-bar-packs__rows')).toBeNull()
    expect(line?.textContent).toBe('AWS, Basic shapes and the Library never leave the bar.')
    expect(line?.textContent?.length).toBeLessThanOrEqual(70)
    expect(list().getAttribute('aria-describedby')).toBe(line?.id)
    expect(ticks().every((tick) => line !== null && (tick.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)).toBe(true)
  })

  it('asks for the shapes by “Back to all shapes” and by Esc, which goes no further; shows Esc as that button’s key', () => {
    show()
    const back = button('Back to all shapes')
    expect(back?.querySelector('kbd')?.textContent).toMatch(/^Esc/)
    click(back)
    expect(onBack).toHaveBeenCalledTimes(1)
    // The Library around the list closes on an Esc that reaches it.
    const reached = vi.fn()
    document.body.addEventListener('keydown', reached)
    key(ticks()[2], 'Escape')
    document.body.removeEventListener('keydown', reached)
    expect(onBack).toHaveBeenCalledTimes(2)
    expect(reached).not.toHaveBeenCalled()
    expect(onType).not.toHaveBeenCalled()
  })

  it('hands a typed character on to the search; Space, Tab, an arrow and a letter with Ctrl or Cmd stay with the list', () => {
    show()
    for (const name of [' ', 'Tab', 'ArrowDown', 'Enter']) key(ticks()[0], name)
    act(() => void ticks()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true })))
    act(() => void ticks()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true })))
    expect(onType).not.toHaveBeenCalled()
    key(ticks()[0], 'k')
    key(ticks()[0], '4')
    expect(onType.mock.calls).toEqual([['k'], ['4']])
    expect(onBack).not.toHaveBeenCalled()
  })

  it('takes the keys at its first tick where the keys opened it, and leaves them where they are where a pointer did', () => {
    const elsewhere = document.body.appendChild(document.createElement('input'))
    elsewhere.focus()
    show()
    expect(document.activeElement).toBe(elsewhere)
    act(() => root.unmount())
    root = createRoot(host)
    show({ takesKeys: true })
    expect(document.activeElement).toBe(ticks()[0])
    elsewhere.remove()
  })
})

describe('the picture before each name of the list “On the left bar”', () => {
  let barHost: HTMLDivElement
  let barRoot: Root
  /** The icons of the left bar that is drawn beside the list, by the names of their packs. */
  const icons = () => new Map([...barHost.querySelectorAll<HTMLElement>('[data-rail="family"]')].map((icon) => [icon.dataset.family ?? '', icon]))
  /** The picture of a pack's row. */
  const face = (name: string) => ticks()[PACKS.findIndex((pack) => pack.group === name)].closest('label')?.querySelector<HTMLElement>('[data-shows]')
  /** The shape that a picture shows and what it draws, whatever its size. */
  const shown = (picture: HTMLElement | null | undefined) => [picture?.dataset.shows, picture?.querySelector('.art-icon svg, .shape-icon')?.innerHTML]
  const tick = (name: string, on: boolean) => act(() => setOnBar([PACKS.find((pack) => pack.group === name)!.pack], on))
  const inHand = (concept: string) => act(() => useUI.getState().startPlacing({ concept }))
  const iconSet = (id: string) => act(() => useDoc.getState().setShapeTheme(id))

  beforeAll(() => {
    // No layout here: an icon that a tick brings is rolled into sight on the bar, which asks nothing of the list.
    Element.prototype.scrollIntoView = () => {}
  })

  beforeEach(() => {
    barHost = document.body.appendChild(document.createElement('div'))
    barRoot = createRoot(barHost)
    act(() => {
      // A browser that never chose and never used a shape, on a diagram in Icon tiles.
      chooseShapeGrouping('pack')
      forgetLastUsed()
      useUI.getState().setTool('select')
      useDoc.getState().setShapeTheme('tiles')
      barRoot.render(<ToolRail />)
    })
    show()
  })

  afterEach(() => {
    act(() => barRoot.unmount())
    barHost.remove()
  })

  it('is the picture of the pack’s icon on the left bar, in every icon set: the same shape, drawn the same way, with the pack’s mark where the icon carries it', () => {
    for (const theme of shapeThemes()) {
      iconSet(theme.id)
      expect(icons().size, theme.id).toBe(AS_IT_BEGAN.length)
      for (const [name, icon] of icons()) expect(shown(face(name)), `${theme.id}: ${name}`).toEqual(shown(icon))
    }
    iconSet('tiles')
    expect([face('C4 model')?.querySelector('[data-family-mark]'), icons().get('C4 model')?.querySelector('[data-family-mark]')].map((mark) => mark !== null)).toEqual([true, true])
  })

  it('is, for a pack without a tick, the picture that its tick will bring to the bar, beside the packs that stand there or alone', () => {
    for (const theme of [CLASSIC_THEME, 'tiles']) {
      iconSet(theme)
      for (const others of ['as it began', 'no pack ticked']) {
        if (others === 'no pack ticked') act(() => setOnBar(PACKS.map((pack) => pack.pack), false))
        const off = PACKS.map((pack) => pack.group).filter((name) => !icons().has(name))
        expect(off).toEqual(others === 'no pack ticked' ? PACKS.map((pack) => pack.group) : OFF_AS_IT_BEGAN)
        for (const name of off) {
          const promised = shown(face(name))
          tick(name, true)
          expect(promised, `${theme}, ${others}: ${name}`).toEqual(shown(icons().get(name)))
          tick(name, false)
        }
        act(() => forgetBarChoices())
      }
    }
  })

  it('shows the shape last used from a pack, as the pack’s icon does, with a tick or without', () => {
    act(() => setOnBar([PACKS[0].pack], false))
    for (const pack of [PACKS[0], PACKS[1]]) {
      // The last shape of a pack is not the one that it shows before any use.
      const last = pack.concepts[pack.concepts.length - 1].id
      expect(face(pack.group)?.dataset.shows, pack.group).not.toBe(last)
      inHand(last)
      expect(face(pack.group)?.dataset.shows, pack.group).toBe(last)
      tick(pack.group, true)
      expect(shown(face(pack.group)), pack.group).toEqual(shown(icons().get(pack.group)))
    }
  })

  it('is in Classic shapes the outline of a shape in its colour, with no mark, as on that bar; a shape that wears the picture of its own pack shows that picture there too', () => {
    iconSet(CLASSIC_THEME)
    // A picture of a pack's own stands in every icon set (the Incident of the pack Incident response): the bar shows it in Classic shapes as well.
    const ownPicture = (name: string) => packPictureId(face(name)?.dataset.shows ?? '') !== null
    expect(PACKS.some((pack) => ownPicture(pack.group))).toBe(true)
    expect(PACKS.some((pack) => !ownPicture(pack.group))).toBe(true)
    for (const pack of PACKS) {
      const [drawn, never] = ownPicture(pack.group) ? ['.art-icon', '.shape-icon, [data-family-mark]'] : ['.shape-icon', '.art-icon, [data-family-mark]']
      expect(face(pack.group)?.querySelector(drawn), pack.group).not.toBeNull()
      expect(face(pack.group)?.querySelector(never), pack.group).toBeNull()
    }
  })

  it('is 20 px across and for the eye alone: a screen reader hears the pack’s name once', () => {
    for (const theme of [CLASSIC_THEME, 'tiles']) {
      iconSet(theme)
      for (const pack of PACKS) {
        const picture = face(pack.group)?.querySelector<HTMLElement | SVGElement>('.art-icon, .shape-icon')
        expect([picture?.getAttribute('aria-hidden'), parseFloat(picture?.getAttribute('width') ?? picture?.style.width ?? '')], `${theme}: ${pack.group}`).toEqual(['true', 20])
      }
    }
  })
})
