// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pack } from '../../extend/packs/client'
import { chooseShapeGrouping } from '../../store/shapeGrouping'
import { useUI } from '../../store/uiStore'
import { keepLaidPacks } from '../myShapes/packsLaid'
import { packToShow, packWasShown } from '../myShapes/shownPack'
import { libraryOpensAt, setLibraryOpen } from '../rail/libraryOpen'
import { showPack, showPackSays } from './show'

const pack = (over: Partial<Pack> = {}): Pack => ({ id: 'hello', name: 'Hello pack', byHand: true, icons: ['a.svg'], shapes: ['router'], mark: 'm1', left: [], faults: [], ...over })
const IN_LIBRARY = 'Show in the Library'

/** Where the press went: the folder that the Library opens on, the dialog that stands, and the folder that it shows. */
function pressed(folder: string, said: string): [library: string | null, dialog: string | null, shown: string | null] {
  showPack(folder, said)
  vi.runAllTimers()
  return [libraryOpensAt(), useUI.getState().dialog, packToShow()]
}

beforeEach(() => {
  vi.useFakeTimers()
  chooseShapeGrouping('pack')
  useUI.setState({ dialog: null, showUI: true, presenting: false })
  keepLaidPacks([{ folder: 'hello', name: 'Hello pack', shapes: [{ id: 'x-hello.router', name: 'Router · Hello pack', group: 'Tools', kind: 'box', label: 'Router', hint: '' }] }])
})

afterEach(() => {
  keepLaidPacks([])
  setLibraryOpen(false)
  packWasShown()
  chooseShapeGrouping('pack')
  useUI.setState({ dialog: null, showUI: true, presenting: false })
  vi.useRealTimers()
})

describe('where a pack of the workspace is shown', () => {
  it('is the Library for a pack whose shapes are laid, while the Library stands and groups shapes by pack: the press says so and opens the Library at that pack', () => {
    expect(showPackSays(pack())).toBe(IN_LIBRARY)
    expect(pressed('hello', IN_LIBRARY)).toEqual(['hello', null, null])
  })

  it('is “My shapes…”, in the words that it had, for a pack that laid no shape', () => {
    expect([showPackSays(pack({ id: 'icons', shapes: [] })), showPackSays(pack({ id: 'unread', icons: [] }))]).toEqual(['Show in My shapes', 'Show the pack'])
    expect(pressed('icons', 'Show in My shapes')).toEqual([null, 'myShapes', 'icons'])
  })

  it('is “My shapes…” while this browser groups shapes by category, while something is presented and while the interface is hidden', () => {
    const away: Array<() => void> = [() => chooseShapeGrouping('category'), () => useUI.setState({ presenting: true }), () => useUI.setState({ showUI: false })]
    for (const goes of away) {
      goes()
      expect(showPackSays(pack())).toBe('Show in My shapes')
      chooseShapeGrouping('pack')
      useUI.setState({ showUI: true, presenting: false })
    }
  })

  it('opens “My shapes…” where the card said the Library and the Library no longer shows the pack at the press', () => {
    chooseShapeGrouping('category')
    expect(pressed('hello', IN_LIBRARY)).toEqual([null, 'myShapes', 'hello'])
    useUI.setState({ dialog: null })
    chooseShapeGrouping('pack')
    keepLaidPacks([])
    expect(pressed('hello', IN_LIBRARY)).toEqual([null, 'myShapes', 'hello'])
  })

  it('does what the card said: a card that said “My shapes” opens “My shapes…” though the Library shows the pack by now', () => {
    expect(pressed('hello', 'Show in My shapes')).toEqual([null, 'myShapes', 'hello'])
  })

  it('writes nothing that the browser keeps', () => {
    localStorage.clear()
    showPackSays(pack())
    pressed('hello', IN_LIBRARY)
    expect(localStorage.length).toBe(0)
  })
})
