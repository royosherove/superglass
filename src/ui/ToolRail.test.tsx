// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { shapeThemes } from '../art'
import { FIND_A_COMMAND, helpCommands } from '../commands/defs/help'
import { splitDefs } from '../commands/meta'
import { getCommand, registerCommands } from '../commands/registry'
import { useKeeping } from '../persistence/status'
import { useDoc } from '../store/docStore'
import { chooseShapeGrouping } from '../store/shapeGrouping'
import { useUI } from '../store/uiStore'
import { setOnBar } from './rail/barChoice'
import { factoryFamilies } from './rail/families'
import { forgetLastUsed, rememberUse } from './rail/lastUsed'
import { barPacks, packGroups } from './rail/packGroups'
import { ToolRail } from './ToolRail'

/**
 * The rail's own buttons as a person and a screen reader meet them, and the shapes it leads with by the Library's
 * two words; its families and doors have tests of their own in ./rail.
 */

let host: HTMLDivElement
let root: Root

beforeAll(() => registerCommands(splitDefs(helpCommands())))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ToolRail />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the tool rail', () => {
  it('names the button that opens the list of commands by its command’s title', () => {
    // A lesson rings this button and calls it by that title (src/tutorials/lessons/drawing.ts).
    expect(host.querySelector('[data-rail="palette"]')?.getAttribute('aria-label')).toBe(getCommand(FIND_A_COMMAND)!.title)
  })
})

describe('the shapes of the rail by pack and by category', () => {
  const icons = () => [...host.querySelectorAll<HTMLButtonElement>('[data-rail="family"]')]
  const names = () => icons().map((icon) => icon.dataset.family)
  const shows = (name: string) => icons().find((icon) => icon.dataset.family === name)?.dataset.shows
  /** The buttons that are lit for the shape in hand: a pack's or a family's by its name, or the Library's. */
  const lit = () =>
    [...host.querySelectorAll('[data-rail="family"][aria-pressed="true"], [data-rail="library"][aria-pressed="true"]')].map(
      (button) => button.getAttribute('data-family') ?? 'Library',
    )
  const group = (by: 'pack' | 'category') => act(() => chooseShapeGrouping(by))
  const inHand = (concept: string) => act(() => useUI.getState().startPlacing({ concept }))

  beforeEach(() => {
    act(() => {
      // A browser that never chose and never used a shape, on a diagram in Icon tiles.
      chooseShapeGrouping('pack')
      forgetLastUsed()
      localStorage.clear()
      useUI.getState().setTool('select')
      useDoc.getState().setShapeTheme('tiles')
    })
  })

  afterEach(() => act(() => useKeeping.setState({ browserCopy: 'kept' })))

  it('shows one icon a pack by pack: 22, Agents first, Kiro and Strands after Harnesses, C4 model, Open Factory Spec and Abstract bindings last; by category the 17 families; the choice of the Library’s two words changes it at once', () => {
    expect(names()).toEqual(barPacks().map((pack) => pack.group))
    expect(names()).toHaveLength(22)
    expect([names()[0], names().slice(6, 9), names().slice(-3)]).toEqual(['Agents', ['Harnesses', 'Kiro', 'Strands'], ['C4 model', 'Open Factory Spec', 'Abstract bindings']])
    group('category')
    expect(names()).toEqual(factoryFamilies().map((family) => family.group))
    expect(names()).toHaveLength(17)
    group('pack')
    expect(names()).toHaveLength(22)
  })

  it('draws no two icons alike before any use, in any icon set', () => {
    for (const theme of shapeThemes()) {
      act(() => useDoc.getState().setShapeTheme(theme.id))
      const drawn = icons().map((icon) => icon.querySelector('.art-icon, .shape-icon')?.outerHTML)
      expect(drawn.every((picture) => picture !== undefined), theme.id).toBe(true)
      expect(new Set(drawn).size, theme.id).toBe(22)
    }
  })

  it('shows the shape last used from a pack, kept under a key of its own; until one is used, what the family of its name remembers', () => {
    // A rail in use by family, on its first day by pack.
    act(() => {
      rememberUse('Agents', 'orchestrator')
      rememberUse('Harnesses', 'kiro-cli')
    })
    expect([shows('Agents'), shows('Harnesses'), shows('Kiro')]).toEqual(['orchestrator', 'claude-code', 'kiro-ide'])
    inHand('kiro-cli')
    expect([shows('Harnesses'), shows('Kiro')]).toEqual(['claude-code', 'kiro-cli'])
    expect(localStorage.getItem('superglass.railLastUsedByPack')).toBe('{"Kiro":"kiro-cli"}')
    group('category')
    expect(shows('Harnesses')).toBe('kiro-cli')
  })

  it('lights the icon of the pack of the shape in hand; a shape of Flow or Architecture, which have no icon, lights the Library’s', () => {
    inHand('c4-person')
    expect(lit()).toEqual(['C4 model'])
    inHand('database')
    expect(lit()).toEqual(['Library'])
    group('category')
    inHand('c4-person')
    expect(lit()).toEqual(['Library'])
  })

  it('reads the memory by pack anew as a practice session begins', () => {
    inHand('kiro-cli')
    localStorage.setItem('superglass.railLastUsedByPack', '{"Kiro":"kiro-web"}')
    act(() => useKeeping.setState({ browserCopy: 'practice' }))
    expect(shows('Kiro')).toBe('kiro-web')
  })

  describe('with the packs that a person ticked for the bar', () => {
    const FOLDERS = packGroups().map((pack) => pack.pack)
    /** The frame that follows: an icon that a tick brought is rolled into sight in it. */
    const nextFrame = () => act(() => void vi.advanceTimersToNextFrame())
    const tick = (folders: readonly string[], on: boolean) => {
      act(() => setOnBar(folders, on))
      nextFrame()
    }
    /** What asked to be brought into sight, in the order it asked. */
    const broughtIntoSight: Element[] = []

    beforeAll(() => {
      // No layout here: an icon that is "rolled into sight" only asks for it.
      Element.prototype.scrollIntoView = function (this: Element) {
        broughtIntoSight.push(this)
      }
    })

    beforeEach(() => {
      broughtIntoSight.length = 0
      // No frame comes by itself here: each comes when its case asks for it.
      vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] })
    })

    // The ticks stay in use until they are read anew over a browser that keeps none, as a practice session reads them.
    afterEach(() => {
      vi.useRealTimers()
      localStorage.clear()
      act(() => useKeeping.setState({ browserCopy: 'practice' }))
    })

    it('takes the icon of an unticked pack off the bar and no other, and a shape of that pack in hand lights the Library’s', () => {
      tick(['agents'], false)
      expect(names()).toEqual(barPacks().map((pack) => pack.group).filter((name) => name !== 'Agents'))
      inHand('orchestrator')
      expect(lit()).toEqual(['Library'])
      tick(['agents'], true)
      expect(lit()).toEqual(['Agents'])
    })

    it('puts the icon of a ticked pack in its place and rolls it into sight: Flow and Architecture after Access and safety, before C4 model', () => {
      tick(['architecture'], true)
      expect(names().slice(-5)).toEqual(['Access and safety', 'Architecture', 'C4 model', 'Open Factory Spec', 'Abstract bindings'])
      expect(broughtIntoSight).toEqual([icons().find((icon) => icon.dataset.family === 'Architecture')])
      tick(['flow'], true)
      expect(names().slice(-6)).toEqual(['Access and safety', 'Flow', 'Architecture', 'C4 model', 'Open Factory Spec', 'Abstract bindings'])
      expect(broughtIntoSight.map((icon) => icon.getAttribute('data-family'))).toEqual(['Architecture', 'Flow'])
      // Taking a tick off rolls nothing, and neither does a change of the Library's two words.
      tick(['kiro'], false)
      group('category')
      group('pack')
      expect(broughtIntoSight).toHaveLength(2)
      inHand('database')
      expect(lit()).toEqual(['Architecture'])
    })

    it('puts the icon of Cloud, the pack that holds only zones, after Open Factory Spec once it is ticked, under the picture of Cloud account, and rolls it into sight; without its tick the icon is gone and a zone of the pack in hand lights the Library’s', () => {
      expect(names()).not.toContain('Cloud')
      tick(['cloud'], true)
      expect(names().slice(-3)).toEqual(['Open Factory Spec', 'Cloud', 'Abstract bindings'])
      expect(shows('Cloud')).toBe('cloud-account')
      expect(broughtIntoSight.map((icon) => icon.getAttribute('data-family'))).toEqual(['Cloud'])
      inHand('cloud-region')
      expect(lit()).toEqual(['Cloud'])
      tick(['cloud'], false)
      expect(names()).not.toContain('Cloud')
      expect(lit()).toEqual(['Library'])
    })

    it('rolls the icon of a ticked pack into sight when the next frame comes and not before, when the strip has made room for its arrows; a pack that leaves the bar before the frame is not rolled to', () => {
      act(() => setOnBar(['architecture'], true))
      expect(broughtIntoSight).toEqual([])
      nextFrame()
      expect(broughtIntoSight).toEqual([icons().find((icon) => icon.dataset.family === 'Architecture')])
      act(() => setOnBar(['flow'], true))
      act(() => setOnBar(['flow'], false))
      nextFrame()
      expect(broughtIntoSight).toHaveLength(1)
    })

    it('shows no icon of a pack, no strip, no arrows and no empty group where every tick is off: the tools, then Basic shapes, the Library and AWS', () => {
      tick(FOLDERS, false)
      expect(names()).toEqual([])
      expect(host.querySelectorAll('.rail__families, .rail__pager, [data-rail="more-above"], [data-rail="more-below"]')).toHaveLength(0)
      expect([...host.querySelectorAll('.rail > [role="group"]')].map((part) => part.getAttribute('aria-label'))).toEqual(['Tools', 'Basic shapes and the library', 'Help'])
      expect([...host.querySelectorAll('.rail__shapes > [data-rail]')].map((door) => door.getAttribute('data-rail'))).toEqual(['basic', 'library', 'aws'])
      inHand('orchestrator')
      expect(lit()).toEqual(['Library'])
      // One tick, and the strip is back with that pack alone.
      tick(['c4'], true)
      expect(names()).toEqual(['C4 model'])
    })

    it('names the strip “Packs of shapes” for a screen reader by pack and “Factory shapes” by category, where every family stands whatever was ticked', () => {
      const strip = () => host.querySelector('.rail__families')?.getAttribute('aria-label')
      expect(strip()).toBe('Packs of shapes')
      tick(['agents', 'kiro'], false)
      group('category')
      expect(strip()).toBe('Factory shapes')
      expect(names()).toEqual(factoryFamilies().map((family) => family.group))
      tick(FOLDERS, false)
      expect(names()).toEqual(factoryFamilies().map((family) => family.group))
      group('pack')
      expect(names()).toEqual([])
    })

    it('reads the ticks anew as a practice session begins: a tutorial starts with the bar of before a choice', () => {
      tick(['agents', 'kiro', 'c4'], false)
      expect(names()).toEqual(barPacks().map((pack) => pack.group).filter((name) => !['Agents', 'Kiro', 'C4 model'].includes(name)))
      localStorage.removeItem('superglass.railPacks')
      act(() => useKeeping.setState({ browserCopy: 'practice' }))
      expect(names()).toEqual(barPacks().map((pack) => pack.group))
    })
  })
})
