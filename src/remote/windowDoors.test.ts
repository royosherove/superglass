// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, HELD_PRESENTING, refusedBecause, SETTINGS_PLACES, WINDOW_WORDS } from '../api/view'
import type { UiWindow } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { FACTORY_ONLY } from '../commands/interface'
import { getCommand } from '../commands/registry'
import { createDocument, createNode } from '../model/defaults'
import { PNG } from '../model/testing/pictures'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { DialogId } from '../store/uiStore'
import { listedDoors } from '../tutorials/doors'
import { running } from '../tutorials/running'
import { NO_PICTURE_IN_HAND } from '../ui/explain/words'
import { closeLarge, useShownLarge } from '../ui/explain/shownLarge'
import { NO_PHASES_SAID } from '../ui/roadmap/words'
import { askedPart, askedTab, forgetAskedPart } from '../ui/settings/openAt'
import { SETTINGS_TABS, tabOf } from '../ui/settings/tabs'
import { listAskedAt, takeListAt } from '../ui/tutorials/commands'
import { FREE_HAND } from './hand'
import { markedByServer } from './testkit'
import { applyAndTell } from './uiActions'
import { SETTINGS_AT, WHILE_TYPING_SAID, WINDOW_DOORS, WINDOW_REFUSED, WINDOW_STANDS_SAID, windowOpened, windowTitle } from './windowDoors'

/*
 * A page obeys the action that names a window of the app by the door of the person's own command, over the real
 * registry: the window stands, nothing else changes, nothing is closed and nothing is started. Where the
 * command is greyed the page says the reason of the command.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const told = async (action: object): Promise<{ understood: boolean; did: string }> => (await applyAndTell([{ type: 'open', ...action }], FREE_HAND))[0]
const dialog = (): DialogId | null => useUI.getState().dialog
const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

/** A drawing of a bakery with two phases and an oven that is explained with a picture; the oven is selected. */
function bakery(): void {
  const doc = createDocument('Bakery orders')
  const oven = createNode({ id: 'oven', label: 'Oven', layerId: doc.layers[0].id })
  useDoc.getState().setDocument({ ...doc, nodes: { oven }, phases: [{ id: 'p_dawn', name: 'Dawn shift' }, { id: 'p_noon', name: 'Noon shift' }] })
  useDoc.getState().explain(['oven'], [], { id: 'x_oven', blocks: [{ block: 'picture', src: PNG, alt: 'The oven door' }] })
  useUI.getState().select({ nodeIds: ['oven'], edgeIds: [] })
}

/** What stands after an action that opened the window `what`: its dialog, or the picture shown large. */
const STANDS: Record<UiWindow, () => boolean> = {
  shortcuts: () => dialog() === 'shortcuts',
  tutorials: () => dialog() === 'tutorials',
  settings: () => dialog() === 'settings',
  roadmap: () => dialog() === 'roadmap',
  factoryFolders: () => dialog() === 'factoryFolders',
  explanationPicture: () => dialog() === null && useShownLarge.getState().shown?.pictures[0].alt === 'The oven door',
}

let unmark: () => void

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  unmark = markedByServer()
  useUI.setState({ appMode: 'factory', presenting: false, dialog: null, toasts: [] })
  bakery()
})
afterEach(() => {
  unmark()
  closeLarge()
  forgetAskedPart()
  takeListAt()
  useUI.setState({ dialog: null, presenting: false })
  vi.useRealTimers()
})

describe('the doors of the windows that a program asks for', () => {
  it.each(WINDOW_WORDS)('"%s" has a door, and the door names a command that the registry holds', (what) => {
    expect(getCommand(WINDOW_DOORS[what].command), WINDOW_DOORS[what].command).toBeDefined()
    expect(windowTitle(what)).not.toBe(what)
  })

  it('has a door for every word of the list and for no other', () => {
    expect(Object.keys(WINDOW_DOORS)).toEqual([...WINDOW_WORDS])
    expect(Object.keys(SETTINGS_AT)).toEqual([...SETTINGS_PLACES])
  })

  it.each(SETTINGS_PLACES)('the place "%s" of Settings names a command of the registry and a tab or a part that Settings has', (place) => {
    const { command, place: inWindow } = SETTINGS_AT[place]
    expect(getCommand(command), command).toBeDefined()
    expect(SETTINGS_TABS.some((tab) => tab.id === inWindow) || tabOf(inWindow) !== undefined, inWindow).toBe(true)
  })

  it('names each window by the title that a person reads on it', () => {
    expect(WINDOW_WORDS.map(windowTitle)).toEqual(['Keyboard shortcuts', 'Tutorials', 'Settings', 'Roadmap', 'Open a factory folder', 'Picture of the explanation'])
  })
})

describe('the action that opens a window of the app, on a page', () => {
  it.each(WINDOW_WORDS)('opens "%s" where its command lives, says so by its title, and leaves the rest of the page as it was', async (what) => {
    const was = { ...useUI.getState(), dialog: undefined, toasts: undefined }
    expect(await told({ what })).toEqual({ understood: true, did: windowOpened(what) })
    expect(windowOpened(what)).toBe(`${DID.done}; the window “${windowTitle(what)}” is open on the page of the person.`)
    expect(STANDS[what]()).toBe(true)
    expect({ ...useUI.getState(), dialog: undefined, toasts: undefined }).toEqual(was)
    expect(toasts()).toEqual([])
    expect(running()).toBe(false)
  })

  it('refuses the roadmap in Basic with the reason of its command', async () => {
    useUI.setState({ appMode: 'basic' })
    expect(await told({ what: 'roadmap' })).toEqual({ understood: true, did: refusedBecause(FACTORY_ONLY) })
    expect(dialog()).toBeNull()
  })

  it('refuses the roadmap of a drawing with no phases in the sentence of its command, and says nothing on the page', async () => {
    useDoc.getState().setDocument(createDocument('Bakery, no phases'))
    expect(await told({ what: 'roadmap' })).toEqual({ understood: true, did: refusedBecause(NO_PHASES_SAID) })
    expect([dialog(), toasts()]).toEqual([null, []])
  })

  it('refuses the picture of an explanation with nothing selected, with the reason of its command', async () => {
    useUI.getState().select({ nodeIds: [], edgeIds: [] })
    expect(await told({ what: 'explanationPicture' })).toEqual({ understood: true, did: refusedBecause(NO_PICTURE_IN_HAND) })
    expect(useShownLarge.getState().shown).toBeNull()
  })

  describe('the keyboard of a window that the action opened', () => {
    /** A dialog as the page draws one, with one control in it. */
    function drawn(): { surface: HTMLElement; control: HTMLElement } {
      document.body.innerHTML = '<div role="dialog" tabindex="-1"><button>Draw this folder</button></div>'
      return { surface: document.querySelector<HTMLElement>('[role="dialog"]')!, control: document.querySelector('button')! }
    }
    afterEach(() => {
      window.dispatchEvent(new PointerEvent('pointerdown'))
      document.body.innerHTML = ''
    })

    it('is laid on the window itself wherever it lands inside it, as the window comes up and later, until the person presses Tab, which goes where it had landed', async () => {
      expect((await told({ what: 'shortcuts' })).did).toBe(windowOpened('shortcuts'))
      const { surface, control } = drawn()
      control.focus()
      expect(document.activeElement).toBe(surface)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
      control.focus()
      expect(document.activeElement).toBe(surface)
      // The first Tab of the person goes where the window had laid the keyboard, and the window is watched no longer.
      const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
      window.dispatchEvent(tab)
      expect([document.activeElement, tab.defaultPrevented]).toEqual([control, true])
      surface.focus()
      control.focus()
      expect(document.activeElement).toBe(control)
    })

    it('is the person\'s own again once they press the pointer, and once the window is gone', async () => {
      await told({ what: 'shortcuts' })
      window.dispatchEvent(new PointerEvent('pointerdown'))
      const first = drawn()
      first.control.focus()
      expect(document.activeElement).toBe(first.control)
      useUI.getState().openDialog(null)
      await told({ what: 'settings' })
      useUI.getState().openDialog(null)
      // The window of the person that follows is not watched.
      useUI.getState().openDialog('shortcuts')
      const second = drawn()
      second.control.focus()
      expect(document.activeElement).toBe(second.control)
    })

    it('is left where the command of the person lays it in a window that the person opened', () => {
      useUI.getState().openDialog('shortcuts')
      const { control } = drawn()
      control.focus()
      expect(document.activeElement).toBe(control)
    })
  })

  it('says that the picture is open only where it stands after its command: one that the page does not show large is refused', async () => {
    for (const src of ['http://127.0.0.1:9/oven.png', `data:image/png;base64,${'A'.repeat(10 * 1024 * 1024)}`]) {
      useDoc.getState().explain(['oven'], [], { id: 'x_oven', blocks: [{ block: 'picture', src, alt: 'The oven door' }] })
      expect(await told({ what: 'explanationPicture' }), src.slice(0, 30)).toEqual({ understood: true, did: refusedBecause(WINDOW_REFUSED.notNow) })
      expect(useShownLarge.getState().shown).toBeNull()
    }
  })

  it('refuses the factory folders in a sentence of its own where no server stands behind the page', async () => {
    unmark()
    expect(await told({ what: 'factoryFolders' })).toEqual({ understood: true, did: refusedBecause(WINDOW_REFUSED.noServer) })
    expect(WINDOW_REFUSED.noServer).toBe('No server of the app stands behind that page, so it has no factory folders to list.')
    expect(dialog()).toBeNull()
  })

  it.each(SETTINGS_PLACES)('opens Settings at "%s": the tab or the part that was asked', async (at) => {
    expect((await told({ what: 'settings', at })).did).toBe(windowOpened('settings'))
    expect(dialog()).toBe('settings')
    const { place } = SETTINGS_AT[at]
    if (SETTINGS_TABS.some((tab) => tab.id === place)) expect([askedTab(), askedPart()]).toEqual([place, null])
    else expect([askedTab(), askedPart()]).toEqual([tabOf(place), place])
  })

  it('opens Settings where it opens for the person when no place is asked', async () => {
    await told({ what: 'settings' })
    expect([dialog(), askedTab(), askedPart()]).toEqual(['settings', undefined, null])
  })

  it('opens the list of tutorials at the row of each tutorial that the list offers, and none runs', async () => {
    const offered = listedDoors().map((door) => door.id)
    expect(offered.length).toBeGreaterThan(0)
    const address = window.location.href
    for (const at of offered) {
      expect((await told({ what: 'tutorials', at })).did, at).toBe(windowOpened('tutorials'))
      expect([dialog(), listAskedAt(), running(), window.location.href], at).toEqual(['tutorials', { id: at }, false, address])
      useUI.setState({ dialog: null })
    }
    expect(offered.filter((at) => listAskedAt()?.id === at)).toHaveLength(1)
  })

  it('refuses the id of no tutorial and names the ones that the list has', async () => {
    const offered = listedDoors().map((door) => door.id)
    expect(await told({ what: 'tutorials', at: 'kneadingDough' })).toEqual({ understood: true, did: refusedBecause(`The list of that page has no tutorial with the id "kneadingDough". Its tutorials: ${offered.join(', ')}.`) })
    expect([dialog(), listAskedAt()]).toEqual([null, null])
  })

  it.each(WINDOW_WORDS)('asked twice for "%s", closes nothing and says that a window stands', async (what) => {
    await told({ what })
    expect((await told({ what })).did).toBe(WINDOW_STANDS_SAID)
    expect(STANDS[what]()).toBe(true)
  })

  it('opens nothing over another dialog: that dialog stays and the action says busy', async () => {
    useUI.setState({ dialog: 'examples' })
    for (const what of WINDOW_WORDS) expect((await told({ what })).did, what).toBe(WINDOW_STANDS_SAID)
    expect([dialog(), useShownLarge.getState().shown]).toEqual(['examples', null])
  })

  it('waits for the hand of a person who is in a dialog, then is dropped whole and says so', async () => {
    vi.useFakeTimers()
    useUI.setState({ dialog: 'examples' })
    const asked = applyAndTell([{ type: 'showAll' }, { type: 'open', what: 'shortcuts' }])
    await vi.advanceTimersByTimeAsync(4000)
    expect((await asked).map((one) => one.did)).toEqual([WINDOW_STANDS_SAID, WINDOW_STANDS_SAID])
    expect(WINDOW_STANDS_SAID).toBe("dropped: the hand was busy. The person's hand was busy (in a dialog): nothing was changed. Try again.")
    expect(dialog()).toBe('examples')
  })

  /** The box of the chat as the page draws it, with the keyboard in it. */
  const chatBox = (letters: string): HTMLTextAreaElement => {
    const box = document.body.appendChild(document.createElement('textarea'))
    box.setAttribute('data-agent-message', '')
    box.value = letters
    box.focus()
    return box
  }

  it.each(WINDOW_WORDS)('opens "%s" from the box of the chat with no letter in it, where the keyboard rests while the agent works', async (what) => {
    const box = chatBox('')
    expect((await told({ what })).did).toBe(windowOpened(what))
    expect(STANDS[what]()).toBe(true)
    box.remove()
  })

  it('is dropped while the person types their next message in the box of the chat, which other actions pass, and in any other text field, empty or not', async () => {
    const box = chatBox('n')
    for (const what of WINDOW_WORDS) expect((await told({ what })).did, what).toBe(WHILE_TYPING_SAID)
    expect(WHILE_TYPING_SAID).toBe("dropped: the hand was busy. The person's hand was busy (typing): nothing was changed. Try again.")
    expect([dialog(), useShownLarge.getState().shown, (await applyAndTell([{ type: 'showAll' }], FREE_HAND))[0].understood, box.value, document.activeElement]).toEqual([null, null, true, 'n', box])
    box.remove()
    const field = document.body.appendChild(document.createElement('input'))
    for (const letters of ['', 'Rye']) {
      field.value = letters
      field.focus()
      for (const what of WINDOW_WORDS) expect((await told({ what })).did, `${what} ${letters}`).toBe(WHILE_TYPING_SAID)
    }
    expect([dialog(), useShownLarge.getState().shown]).toEqual([null, null])
    field.remove()
  })

  it('is held back while the person presents, and the reason of no command is asked', async () => {
    useUI.setState({ presenting: true })
    for (const what of WINDOW_WORDS) expect((await told({ what })).did, what).toBe(HELD_PRESENTING)
    expect([dialog(), useShownLarge.getState().shown]).toEqual([null, null])
  })

  it.each([{ what: 7 }, { what: 'Settings' }, { what: 'file.export' }, { what: 'export' }, { what: 'document' }, { what: 'case' }, { what: '__proto__' }, { what: 'settings', at: 4 }, { what: 'settings', at: 'pointer' }, {}])('does not understand %j, and opens nothing', async (action) => {
    expect((await told(action)).understood).toBe(false)
    expect(dialog()).toBeNull()
  })
})

describe('a page that knows no such action', () => {
  it('answers an action of a type that it does not have as not understood, never as done', async () => {
    const [answer] = await applyAndTell([{ type: 'openTheOvenDoor', what: 'shortcuts' }], FREE_HAND)
    expect(answer).toEqual({ understood: false, did: 'not understood' })
    expect(dialog()).toBeNull()
  })
})
