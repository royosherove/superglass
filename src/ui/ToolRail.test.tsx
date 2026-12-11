// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { shapeThemes } from '../art'
import { FIND_A_COMMAND, helpCommands } from '../commands/defs/help'
import { splitDefs } from '../commands/meta'
import { getCommand, registerCommands } from '../commands/registry'
import { useKeeping } from '../persistence/status'
import { useDoc } from '../store/docStore'
import { chooseShapeGrouping } from '../store/shapeGrouping'
import { useUI } from '../store/uiStore'
import { factoryFamilies } from './rail/families'
import { forgetLastUsed, rememberUse } from './rail/lastUsed'
import { barPacks } from './rail/packGroups'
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

  it('shows one icon a pack by pack: 21, Agents first, Kiro and Strands after Harnesses, C4 model and Abstract bindings last; by category the 17 families; the choice of the Library’s two words changes it at once', () => {
    expect(names()).toEqual(barPacks().map((pack) => pack.group))
    expect(names()).toHaveLength(21)
    expect([names()[0], names().slice(6, 9), names().slice(-2)]).toEqual(['Agents', ['Harnesses', 'Kiro', 'Strands'], ['C4 model', 'Abstract bindings']])
    group('category')
    expect(names()).toEqual(factoryFamilies().map((family) => family.group))
    expect(names()).toHaveLength(17)
    group('pack')
    expect(names()).toHaveLength(21)
  })

  it('draws no two icons alike before any use, in any icon set', () => {
    for (const theme of shapeThemes()) {
      act(() => useDoc.getState().setShapeTheme(theme.id))
      const drawn = icons().map((icon) => icon.querySelector('.art-icon, .shape-icon')?.outerHTML)
      expect(drawn.every((picture) => picture !== undefined), theme.id).toBe(true)
      expect(new Set(drawn).size, theme.id).toBe(21)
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
})
