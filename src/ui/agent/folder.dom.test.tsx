// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { AgentApiError, agentApi } from '../../remote/agent'
import type { AgentHarness, FolderDialogAnswer } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { goToAgentFolder } from './actions'
import { agent } from './agent'
import { beginTurn, emptyChat, turnRefused } from './chat'
import { AgentHeader } from './AgentHeader'
import type { AgentHeaderProps } from './AgentHeader'
import { FOLDER_KEY } from './folderMemory'
import { recentFolders, rememberFolder } from './recentFolders'
import { Suggestions } from './States'
import { LOW_TAB_UNDER, LOWEST_TAB_UNDER, tabIsLow, tabIsLowest } from './tabLow'
import { CLAUDE_FOLDER_NOTE } from './testing/fakeAgent'
import { countWhatIsInThePageAsOnScreen, nothingOnScreenYet, placeInPage, takeOutOfPage } from './testing/panelDom'
import { ADD_FILES_ROW, folderNoteLine, SET_IT_UP } from './words'

/**
 * The folder the agent works in, in the chat's header (docs/agent.md, "The folder the agent works in"), in a DOM
 * without layout: the row and its words, where it is drawn and where not, the ways to its field, the note that
 * says what leaves the computer, and the empty chat's sentence. How it looks, and a real server, are tried in
 * the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true, version: '2.1.330 (Claude Code)', models: [{ id: 'opus', name: 'Opus' }], folderNote: CLAUDE_FOLDER_NOTE }
const MINE: AgentHarness = { id: 'mine', name: 'My agent', installed: true }
const KIRO: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true, note: 'Not tried with a whole turn yet.' }

const DESCRIPTION =
  'The agent is started in this folder, on the computer that runs Superglass, and may read the files in it. What it reads is sent to its provider. Write the whole path: /Users/you/code/project or ~/code/project. Empty: the agent sees the diagram and no files.'
const NOTE =
  'Your next message asks to start the agent in ~/code/shop, if it is there and may be used. What it reads there is sent to its provider, as your messages are, and may be quoted in its answers, kept with this chat.'

let host: HTMLDivElement
let root: Root

/** The rules of the header's stylesheet, without its comments. */
const settingsCss = () => readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'settings.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
/** What one rule declares, by its whole selector. */
const ruleOf = (css: string, selector: string) => css.split('}').find((block) => block.split('{')[0].trim() === selector)?.split('{')[1] ?? ''

const row = () => host.querySelector<HTMLElement>('[data-agent-setting="folder"]')
const field = () => row()?.querySelector<HTMLInputElement>('input') ?? null
const chooseButton = () => row()?.querySelector<HTMLButtonElement>('[data-agent-choose-folder]') ?? null
const box = () => host.querySelector<HTMLTextAreaElement>('[data-agent-message]')
const hanging = () => [...host.querySelectorAll<HTMLElement>('.agent__head-note')]
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const state = () => agent.store.getState()
const menuRows = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((item) => item.querySelector('.k-menu__label')?.textContent)

function show(props: Partial<AgentHeaderProps> = {}): void {
  act(() =>
    root.render(
      <section data-agent-panel="">
        <AgentHeader diagram="checkout" started={false} {...props} />
        <textarea data-agent-message="" aria-label="Message" />
      </section>,
    ),
  )
}

/** Writes into the field as a person's keys do. */
function type(text: string): void {
  const input = field()
  if (!input) throw new Error('The header has no field for the folder.')
  act(() => {
    input.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function press(key: string): Promise<void> {
  await act(async () => {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

/** The header as text, without the names React gives its elements and without the folder's row. */
function drawn(): string {
  const header = host.querySelector('.agent__head')?.cloneNode(true) as HTMLElement
  header.querySelector('[data-agent-setting="folder"]')?.remove()
  return header.outerHTML.replace(/ (id|aria-describedby|aria-labelledby|aria-controls)="[^"]*"/g, '')
}

beforeEach(() => {
  vi.useFakeTimers()
  countWhatIsInThePageAsOnScreen()
  HTMLElement.prototype.scrollIntoView = () => {}
  window.localStorage?.clear?.()
  useRemote.setState({ documentId: 'checkout' })
  useUI.setState({ sidePanel: 'agent', showUI: true, toasts: [] })
  agent.store.setState({ service: 'ready', harnesses: [CLAUDE, MINE, KIRO], defaultHarness: 'claude', harnessChoice: null, modelChoices: {}, effortChoices: {}, configError: null, chats: {}, drafts: {}, takesFolders: true, folders: {} })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  useRemote.setState({ documentId: null })
  agent.store.setState({ takesFolders: false, folders: {} })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the row of the folder in the chat\'s header', () => {
  it('stands between the three selects and the line of what will answer, with its word, its name, nothing in it while no folder is chosen, and its description', () => {
    show()
    expect([...(host.querySelector('.agent__head')?.children ?? [])].map((child) => child.className)).toEqual(['agent__who-row', 'agent__folder', 'agent__answers', 'agent__diagram'])
    expect(row()?.querySelector('.agent__pick-name')?.textContent).toBe('Folder')
    expect(field()?.getAttribute('aria-label')).toBe('Folder the agent works in')
    expect(field()?.value).toBe('')
    expect(field()?.hasAttribute('placeholder')).toBe(false)
    expect(field()?.getAttribute('spellcheck')).toBe('false')
    expect(field()?.getAttribute('autocomplete')).toBe('off')
    // The description is an element that is not drawn, there the whole time; a resting pointer is told the same.
    const described = document.getElementById(field()?.getAttribute('aria-describedby') ?? '')
    expect(described?.textContent).toBe(DESCRIPTION)
    expect(described?.hidden).toBe(true)
    expect(row()?.getAttribute('title')).toBe(DESCRIPTION)
  })

  it('with a folder set a resting pointer is told the text whole and what the next message does with it', () => {
    const long = `~/code/${'deep/'.repeat(40)}shop`
    agent.store.setState({ folders: { checkout: { folder: long } } })
    show()
    expect(field()?.value).toBe(long)
    expect(row()?.getAttribute('title')).toBe(`${long}. With your next message the agent is started in this folder, if it is there, and may read the files in it. What it reads is sent to its provider.`)
    expect(document.getElementById(field()?.getAttribute('aria-describedby') ?? '')?.textContent).toBe(DESCRIPTION)
  })

  it('is the same element whichever agent is chosen, and whatever it holds', () => {
    show()
    const first = [row(), field()]
    expect(first.every((element) => element !== null)).toBe(true)
    for (const id of ['mine', 'kiro', 'claude']) {
      act(() => agent.store.setState({ harnessChoice: id }))
      expect([row(), field()], id).toEqual(first)
      expect(row(), id).toBe(first[0])
      expect(field(), id).toBe(first[1])
    }
    act(() => agent.chooseFolder('~/code/shop'))
    expect(row()).toBe(first[0])
    expect(field()).toBe(first[1])
    expect(field()?.value).toBe('~/code/shop')
  })

  it('is not drawn where the server takes no folder, nor for a chat about a tutorial: the header is then what it was, element for element', () => {
    show()
    const withRow = drawn()
    act(() => agent.store.setState({ takesFolders: false }))
    expect(row()).toBeNull()
    expect([...(host.querySelector('.agent__head')?.children ?? [])].map((child) => child.className)).toEqual(['agent__who-row', 'agent__answers', 'agent__diagram'])
    // But for the row itself, a header with the row is the header without it.
    expect(drawn()).toBe(withRow)
    // A folder that is remembered changes nothing where the server takes none: no note hangs.
    act(() => agent.store.setState({ folders: { checkout: { folder: '~/code/shop' } } }))
    expect(drawn()).toBe(withRow)
    expect(hanging()).toEqual([])

    act(() => agent.store.setState({ takesFolders: true }))
    show({ diagram: '(tutorial)', tutorial: 'First steps' })
    expect(row()).toBeNull()
    expect(host.querySelector('[data-agent-tutorial]')).not.toBeNull()
  })

  it('Enter hands the text over and the keyboard to the message box; leaving the field hands the text over too', async () => {
    show()
    type('  ~/code/shop ')
    await press('Enter')
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop' } })
    expect(window.localStorage.getItem(FOLDER_KEY)).toBe('{"checkout":{"folder":"~/code/shop"}}')
    expect(field()?.value).toBe('~/code/shop')
    expect(document.activeElement).toBe(box())
    expect(state().announcement.text).toBe('Folder for this diagram: ~/code/shop. It is checked when you send a message.')

    type('~/code/other')
    act(() => field()?.blur())
    expect(state().folders).toEqual({ checkout: { folder: '~/code/other' } })
    // Emptied: no folder, and nothing is remembered.
    type('')
    await press('Enter')
    expect(state().folders).toEqual({})
    expect(window.localStorage.getItem(FOLDER_KEY)).toBeNull()
    expect(state().announcement.text).toBe('No folder for this diagram: the agent sees the diagram and no files.')
  })

  it('Enter in the field is taken whole there: the key goes no further, so that no line break lands in the message box, which has the keyboard by then', () => {
    show()
    type('~/code/shop')
    const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    act(() => void field()?.dispatchEvent(key))
    expect(key.defaultPrevented).toBe(true)
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop' } })
    // A key that an input method is putting a word together with is its own.
    const composing = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true })
    act(() => void field()?.dispatchEvent(composing))
    expect(composing.defaultPrevented).toBe(false)
  })

  it('shows the folder of the diagram the chat is about', () => {
    agent.store.setState({ folders: { checkout: { folder: '~/code/shop' }, flow: { folder: '/Volumes/work/flow' } } })
    show()
    expect(field()?.value).toBe('~/code/shop')
    show({ diagram: 'flow' })
    expect(field()?.value).toBe('/Volumes/work/flow')
    show({ diagram: 'empty' })
    expect(field()?.value).toBe('')
  })
})

describe('the folder button and the computer\'s own folder dialog', () => {
  const NO_DIALOG = "This computer has no folder dialog that Superglass can open. Type or paste the folder's whole path, or take one chosen before."
  const answers = (answer: FolderDialogAnswer) => vi.spyOn(agentApi, 'chooseFolder').mockResolvedValue(answer)

  /** A press on a button of the row, the folder button unless another is named, and what the server answers has come and been taken. */
  async function pressButton(button = chooseButton()): Promise<void> {
    await act(async () => {
      button?.click()
      await vi.advanceTimersByTimeAsync(50)
    })
  }

  it('the folder chosen in the dialog stands in the field as the diagram\'s folder and a recent one, and the keyboard goes to the message box', async () => {
    const asked = answers({ dialog: 'chosen', folder: '/Users/you/code/shop' })
    show()
    await pressButton()
    expect(asked).toHaveBeenCalledTimes(1)
    expect(field()?.value).toBe('/Users/you/code/shop')
    expect(state().folders).toEqual({ checkout: { folder: '/Users/you/code/shop' } })
    expect(recentFolders()).toEqual(['/Users/you/code/shop'])
    expect(document.activeElement).toBe(box())
    expect(toasts()).toEqual([])
  })

  it('a dialog that was closed changes nothing and says nothing', async () => {
    agent.store.setState({ folders: { checkout: { folder: '~/code/shop' } } })
    answers({ dialog: 'closed' })
    show()
    await pressButton()
    expect(field()?.value).toBe('~/code/shop')
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop' } })
    expect(recentFolders()).toEqual([])
    expect(document.activeElement).not.toBe(field())
    expect(toasts()).toEqual([])
  })

  it('on a computer with no folder dialog the app says so, and the keyboard is in the field with the folders chosen before open under it', async () => {
    for (const folder of ['~/code/shop', '/Volumes/work/flow']) rememberFolder(folder)
    answers({ dialog: 'none' })
    show()
    await pressButton()
    expect(toasts()).toEqual([NO_DIALOG])
    expect(document.activeElement).toBe(field())
    expect([...(row()?.querySelectorAll('[role="option"]') ?? [])].map((one) => one.textContent)).toEqual(['/Volumes/work/flow', '~/code/shop'])
  })

  it('where the server refuses, the app says the server\'s sentence and the keyboard is in the field', async () => {
    const open = 'A folder dialog is open on this computer already. Choose a folder there, or close it, then ask again.'
    vi.spyOn(agentApi, 'chooseFolder').mockRejectedValue(new AgentApiError('busy', open, 409))
    show()
    await pressButton()
    expect(toasts()).toEqual([open])
    expect(document.activeElement).toBe(field())
    expect(state().folders).toEqual({})
  })

  it('while the dialog is open the button says that it is busy, and a second press opens no second dialog and says where the first is', async () => {
    let end: (answer: FolderDialogAnswer) => void = () => undefined
    const asked = vi.spyOn(agentApi, 'chooseFolder').mockReturnValue(
      new Promise<FolderDialogAnswer>((resolve) => {
        end = resolve
      }),
    )
    show()
    expect(chooseButton()?.getAttribute('aria-busy')).toBe('false')
    act(() => chooseButton()?.click())
    expect(chooseButton()?.getAttribute('aria-busy')).toBe('true')
    act(() => chooseButton()?.click())
    expect(asked).toHaveBeenCalledTimes(1)
    expect(toasts()).toEqual(['The folder dialog is open on this computer. Look for it among your windows.'])
    await act(async () => {
      end({ dialog: 'closed' })
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(chooseButton()?.getAttribute('aria-busy')).toBe('false')
  })

  describe('the button "Describe repo" at the row\'s right end', () => {
    const REQUEST = 'Create a new diagram that shows the current architecture of the product in this folder.'
    const describeButton = () => row()?.querySelector<HTMLButtonElement>('[data-agent-describe-repo]') ?? null
    /** What the message box holds, and which of its words the chat knows as the app's own. */
    const written = () => ({ box: agent.currentDraft(), theApps: state().suggested.checkout?.standing ?? [] })
    const NOTHING = { box: '', theApps: [] }

    /** What a pointer that rests on a control is told. */
    function told(control: Element | null): string | null {
      const pointer = (type: string): void => {
        const event = new MouseEvent(type, { bubbles: true })
        Object.defineProperty(event, 'pointerType', { value: 'mouse' })
        act(() => void control?.dispatchEvent(event))
      }
      pointer('pointerover')
      act(() => void vi.advanceTimersByTime(600))
      const said = document.querySelector('[role="tooltip"]')?.textContent ?? null
      pointer('pointerout')
      return said
    }

    it('stands after the folder button, a button of the kit with its word and no icon, never greyed; where the row is not drawn there is no button', () => {
      show()
      const button = describeButton()
      expect(button?.textContent).toBe('Describe repo')
      expect(button?.classList.contains('k-btn')).toBe(true)
      expect(button?.querySelector('svg')).toBeNull()
      expect(button?.disabled).toBe(false)
      expect(button?.parentElement).toBe(chooseButton()?.parentElement)
      expect(chooseButton()?.compareDocumentPosition(button as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      // With a folder set it is the same button, as ready as before.
      act(() => agent.chooseFolder('~/code/shop'))
      expect(describeButton()).toBe(button)
      expect(describeButton()?.disabled).toBe(false)

      act(() => agent.store.setState({ takesFolders: false }))
      expect(host.querySelector('[data-agent-describe-repo]')).toBeNull()
      act(() => agent.store.setState({ takesFolders: true }))
      show({ diagram: '(tutorial)', tutorial: 'First steps' })
      expect(host.querySelector('[data-agent-describe-repo]')).toBeNull()
    })

    it('with a folder set a press writes the request into the message box after what was typed there, puts the keyboard in the box and sends nothing', async () => {
      const asked = answers({ dialog: 'chosen', folder: '/Users/you/code/other' })
      const posted = vi.spyOn(agentApi, 'startTurn')
      agent.store.setState({ folders: { checkout: { folder: '~/code/shop' } } })
      show()
      act(() => agent.setDraft('Keep it to two layers.'))
      await pressButton(describeButton())
      expect(written()).toEqual({ box: `Keep it to two layers. ${REQUEST}`, theApps: [REQUEST] })
      expect(document.activeElement).toBe(box())
      // The folder is the one that was set: no dialog was asked for, and no turn went to the server.
      expect(asked).not.toHaveBeenCalled()
      expect(state().folders).toEqual({ checkout: { folder: '~/code/shop' } })
      expect(posted).not.toHaveBeenCalled()
      expect(state().chats).toEqual({})
      // Pressed again, the request is not written a second time.
      await pressButton(describeButton())
      expect(written().box).toBe(`Keep it to two layers. ${REQUEST}`)
    })

    it('a path typed into the field and not handed over yet is the folder at a press', async () => {
      const asked = answers({ dialog: 'chosen', folder: '/Users/you/code/other' })
      show()
      type('~/code/shop')
      expect(state().folders).toEqual({})
      await pressButton(describeButton())
      expect(state().folders).toEqual({ checkout: { folder: '~/code/shop' } })
      expect(asked).not.toHaveBeenCalled()
      expect(written()).toEqual({ box: REQUEST, theApps: [REQUEST] })
      expect(document.activeElement).toBe(box())
    })

    it('with no folder a press opens the computer\'s own folder dialog: the folder chosen there is the diagram\'s folder, and the request is written', async () => {
      const asked = answers({ dialog: 'chosen', folder: '/Users/you/code/shop' })
      show()
      act(() => agent.setDraft('Keep it to two layers.'))
      await pressButton(describeButton())
      expect(asked).toHaveBeenCalledTimes(1)
      expect(field()?.value).toBe('/Users/you/code/shop')
      expect(state().folders).toEqual({ checkout: { folder: '/Users/you/code/shop' } })
      expect(recentFolders()).toEqual(['/Users/you/code/shop'])
      expect(written()).toEqual({ box: `Keep it to two layers. ${REQUEST}`, theApps: [REQUEST] })
      expect(document.activeElement).toBe(box())
      expect(toasts()).toEqual([])
    })

    it('a dialog that was closed at a press changes nothing and writes nothing', async () => {
      const asked = answers({ dialog: 'closed' })
      show()
      act(() => agent.setDraft('Keep it to two layers.'))
      await pressButton(describeButton())
      expect(asked).toHaveBeenCalledTimes(1)
      expect(field()?.value).toBe('')
      expect(state().folders).toEqual({})
      expect(written()).toEqual({ box: 'Keep it to two layers.', theApps: [] })
      expect(toasts()).toEqual([])
    })

    it('on a computer with no folder dialog the app says so, the keyboard is in the field and nothing is written', async () => {
      answers({ dialog: 'none' })
      show()
      await pressButton(describeButton())
      expect(toasts()).toEqual([NO_DIALOG])
      expect(document.activeElement).toBe(field())
      expect(state().folders).toEqual({})
      expect(written()).toEqual(NOTHING)
    })

    it('pressed with no folder while the folder dialog is open, it opens no second one, says where the first is and writes nothing', async () => {
      const asked = vi.spyOn(agentApi, 'chooseFolder').mockReturnValue(new Promise<FolderDialogAnswer>(() => undefined))
      show()
      act(() => chooseButton()?.click())
      await pressButton(describeButton())
      expect(asked).toHaveBeenCalledTimes(1)
      expect(toasts()).toEqual(['The folder dialog is open on this computer. Look for it among your windows.'])
      expect(written()).toEqual(NOTHING)
    })

    it('a resting pointer is told what a press does: one sentence with a folder in the field, another with none', () => {
      show()
      expect(told(describeButton())).toBe("Asks for the repo's folder, then writes the request into the message box.")
      type('~/code/shop')
      expect(told(describeButton())).toBe("Writes the request into the message box: a new diagram of this folder's architecture. Enter sends it.")
      // It is told that alone: what the row tells a resting pointer about the folder is not said on the button too.
      expect(describeButton()?.getAttribute('title')).toBe('')
    })
  })
})

describe('the list of recent folders under the field', () => {
  const list = () => row()?.querySelector<HTMLElement>('[role="listbox"]') ?? null
  const rows = () => [...(list()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
  const paths = () => rows().map((one) => one.textContent)
  const focusField = () => act(() => field()?.focus())

  beforeEach(() => {
    for (const folder of ['~/code/first', '~/code/shop', '/Volumes/work/flow']) rememberFolder(folder)
  })

  it('hangs from the field while it has the keyboard: the folders chosen before, the newest first, without the one that is set', () => {
    agent.store.setState({ folders: { checkout: { folder: '~/code/shop' } } })
    show()
    expect(list()).toBeNull()
    focusField()
    expect(list()?.getAttribute('aria-label')).toBe('Recent folders')
    expect(paths()).toEqual(['/Volumes/work/flow', '~/code/first'])
    expect(field()?.getAttribute('aria-controls')).toBe(list()?.id)
    // The field is a text field as it was, and the list is no line of the header: it hangs inside the field's own row.
    expect(field()?.getAttribute('role')).toBeNull()
    expect(list()?.closest('.agent__head > *')).toBe(row())
    act(() => field()?.blur())
    expect(list()).toBeNull()
  })

  it('Down and Return take a row: it is the diagram\'s folder, the field shows it and the keyboard is in the message box', async () => {
    show()
    focusField()
    expect(rows().map((one) => one.getAttribute('aria-selected'))).toEqual(['false', 'false', 'false'])
    await press('ArrowDown')
    expect(rows().map((one) => one.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false'])
    expect(field()?.getAttribute('aria-activedescendant')).toBe(rows()[0].id)
    // Up from the first row goes round to the last, and Down from there back to the first.
    await press('ArrowUp')
    expect(field()?.getAttribute('aria-activedescendant')).toBe(rows()[2].id)
    await press('ArrowDown')
    await press('ArrowDown')
    await press('Enter')
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop' } })
    expect(field()?.value).toBe('~/code/shop')
    expect(document.activeElement).toBe(box())
    expect(list()).toBeNull()
    expect(recentFolders()).toEqual(['~/code/shop', '/Volumes/work/flow', '~/code/first'])
  })

  it('a press on a row takes it, and leaves the keyboard where it was until the row is taken', () => {
    show()
    focusField()
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => void rows()[2].dispatchEvent(down))
    expect(down.defaultPrevented).toBe(true)
    act(() => rows()[2].click())
    expect(state().folders).toEqual({ checkout: { folder: '~/code/first' } })
    expect(field()?.value).toBe('~/code/first')
    expect(list()).toBeNull()
  })

  it('what is typed narrows the rows, and Return with no row chosen hands the typed text over as it always did', async () => {
    show()
    type('~/CODE/')
    expect(paths()).toEqual(['~/code/shop', '~/code/first'])
    type('~/code/new')
    expect(list()).toBeNull()
    await press('Enter')
    expect(state().folders).toEqual({ checkout: { folder: '~/code/new' } })
    expect(recentFolders()[0]).toBe('~/code/new')
  })

  it('a letter typed after an arrow leaves no row chosen: Return hands the text over, not the row', async () => {
    show()
    focusField()
    await press('ArrowDown')
    type('~/code/')
    expect(field()?.hasAttribute('aria-activedescendant')).toBe(false)
    await press('Enter')
    expect(state().folders).toEqual({ checkout: { folder: '~/code/' } })
  })

  it('Esc puts the list away and leaves the keyboard and the text in the field; Down brings it back', async () => {
    show()
    type('~/code/')
    await press('Escape')
    expect(list()).toBeNull()
    expect(document.activeElement).toBe(field())
    expect(field()?.value).toBe('~/code/')
    await press('ArrowDown')
    expect(paths()).toEqual(['~/code/shop', '~/code/first'])
  })

  it('with no folder chosen before there is no list, and the arrows are the field\'s own keys', () => {
    window.localStorage.clear()
    show()
    focusField()
    expect(list()).toBeNull()
    const key = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    act(() => void field()?.dispatchEvent(key))
    expect(key.defaultPrevented).toBe(false)
  })
})

describe('the ways to the field', () => {
  it('the chat\'s menu has the folder\'s row only with the row, and it puts the keyboard in the field with its text selected', () => {
    agent.store.setState({ folders: { checkout: { folder: '~/code/shop' } } })
    show()
    act(() => host.querySelector<HTMLElement>('[aria-label="Chat menu"]')?.click())
    expect(menuRows()).toEqual(['Copy the conversation', 'New chat', 'Chat history…', 'Agent, model and effort…', 'Folder the agent works in…', 'Style guide…'])
    act(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')][4].click())
    act(() => void vi.advanceTimersByTime(50))
    expect(document.activeElement).toBe(field())
    expect([field()?.selectionStart, field()?.selectionEnd]).toEqual([0, '~/code/shop'.length])
    expect(toasts()).toEqual([])

    act(() => agent.store.setState({ takesFolders: false }))
    act(() => host.querySelector<HTMLElement>('[aria-label="Chat menu"]')?.click())
    expect(menuRows()).toEqual(['Copy the conversation', 'New chat', 'Chat history…', 'Agent, model and effort…', 'Style guide…'])
  })

  it('the chat\'s menu has the row that adds files right after the folder\'s, where the server takes files with a message, and it runs the command', () => {
    const ran = vi.fn()
    registerCommands([{ id: 'agent.addFiles', title: ADD_FILES_ROW, group: 'Agent', run: ran }])
    agent.store.setState({ takesFiles: true })
    show()
    act(() => host.querySelector<HTMLElement>('[aria-label="Chat menu"]')?.click())
    expect(menuRows()).toEqual(['Copy the conversation', 'New chat', 'Chat history…', 'Agent, model and effort…', 'Folder the agent works in…', ADD_FILES_ROW, 'Style guide…'])
    act(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')][5].click())
    expect(ran).toHaveBeenCalledTimes(1)

    // No row of the folder, no row for files: a server that other computers can reach says neither.
    act(() => agent.store.setState({ takesFolders: false }))
    act(() => host.querySelector<HTMLElement>('[aria-label="Chat menu"]')?.click())
    expect(menuRows()).toEqual(['Copy the conversation', 'New chat', 'Chat history…', 'Agent, model and effort…', 'Style guide…'])
    unregisterCommands(['agent.addFiles'])
    agent.store.setState({ takesFiles: false })
  })

  it('a folder button of the kit stands in the row after the field, named "Choose a folder…"', () => {
    show()
    const button = chooseButton()
    expect(button?.getAttribute('aria-label')).toBe('Choose a folder…')
    expect(button?.classList.contains('k-iconbtn')).toBe(true)
    expect(button?.closest('[data-agent-setting="folder"]')).toBe(row())
    expect(field()?.compareDocumentPosition(button as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('going to the field from another tab opens the Agent tab and puts the keyboard in the field', () => {
    useUI.setState({ sidePanel: 'design', showUI: false })
    show()
    act(() => goToAgentFolder())
    act(() => void vi.advanceTimersByTime(50))
    expect(useUI.getState().sidePanel).toBe('agent')
    expect(useUI.getState().showUI).toBe(true)
    expect(document.activeElement).toBe(field())
  })

  it('run while the Agent tab is not in front, with the header in the page and not yet on the screen, it tries again and says nothing', () => {
    // The side panel keeps the Agent tab in the page, not shown, and draws it a moment after the tab is switched.
    const draw = nothingOnScreenYet()
    useUI.setState({ sidePanel: 'design' })
    show()
    act(() => goToAgentFolder())
    expect(useUI.getState().sidePanel).toBe('agent')
    expect(toasts()).toEqual([])
    expect(document.activeElement).not.toBe(field())
    expect(document.activeElement).not.toBe(box())
    draw()
    act(() => void vi.advanceTimersByTime(50))
    expect(toasts()).toEqual([])
    expect(document.activeElement).toBe(field())
  })

  it('a tab that the command brought forward is drawn before the next key is heard: the field has the keyboard then, with no timer passed, and a try that still waits leaves what is typed alone', async () => {
    const draw = nothingOnScreenYet()
    useUI.setState({ sidePanel: 'design' })
    show()
    // The side panel draws the tab as the key press that ran the command ends.
    await act(async () => {
      goToAgentFolder()
      draw()
    })
    expect(document.activeElement).toBe(field())
    type('l')
    act(() => void vi.advanceTimersByTime(50))
    expect([field()?.selectionStart, field()?.selectionEnd]).toEqual([1, 1])
  })

  it('where the header has no such row the app says why, and the keyboard goes to the message box', () => {
    agent.store.setState({ takesFolders: false })
    show()
    act(() => goToAgentFolder())
    act(() => void vi.advanceTimersByTime(50))
    expect(toasts()).toEqual(['This server starts the agent in no folder of yours: it is an older server, or one that other computers can reach.'])
    expect(document.activeElement).toBe(box())

    useUI.setState({ toasts: [] })
    agent.store.setState({ takesFolders: true })
    show({ diagram: '(tutorial)', tutorial: 'First steps' })
    act(() => goToAgentFolder())
    act(() => void vi.advanceTimersByTime(50))
    expect(toasts()).toEqual(['A chat about a tutorial works in no folder.'])
  })

  it('where the chat has no header at all the keyboard goes to that state\'s way out, and nothing is said', () => {
    act(() =>
      root.render(
        <section data-agent-panel="">
          <button type="button" data-agent-focus="">
            Save to the workspace and continue
          </button>
        </section>,
      ),
    )
    act(() => goToAgentFolder())
    act(() => void vi.advanceTimersByTime(50))
    expect(toasts()).toEqual([])
    expect(document.activeElement).toBe(host.querySelector('[data-agent-focus]'))
  })
})

describe('the note about the folder', () => {
  it('stands in the header, its last block, while a folder is set, with what the agent in use is given there, and can be put away: nothing hangs over the conversation', () => {
    agent.chooseFolder('~/code/shop')
    show()
    expect(hanging()).toEqual([])
    const note = host.querySelector<HTMLElement>('[data-agent-folder-note]')
    expect(note?.parentElement).toBe(host.querySelector('.agent__head'))
    expect(note?.nextElementSibling).toBeNull()
    expect(note?.querySelector('.k-status')?.textContent).toBe(`${NOTE} ${CLAUDE_FOLDER_NOTE}`)
    expect(note?.querySelector('button')?.textContent).toBe('Put away')
    // An agent the server says nothing of: the note is the same for it, without that sentence.
    act(() => agent.store.setState({ harnessChoice: 'mine' }))
    expect(host.querySelector('[data-agent-folder-note] .k-status')?.textContent).toBe(NOTE)

    act(() => host.querySelector<HTMLElement>('[data-agent-folder-note] button')?.click())
    expect(host.querySelector('[data-agent-folder-note]')).toBeNull()
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop', noted: true } })
    // It comes again with another folder.
    act(() => agent.chooseFolder('~/code/other'))
    expect(host.querySelector('[data-agent-folder-note] .k-status')?.textContent).toBe(NOTE.replace('~/code/shop', '~/code/other'))
  })

  it('put away under an agent that is given nothing of its own there, the note comes again when another agent\'s sentence belongs to it', () => {
    const note = () => host.querySelector('[data-agent-folder-note] .k-status')?.textContent
    agent.chooseFolder('~/code/shop')
    agent.store.setState({ harnessChoice: 'mine' })
    show()
    expect(note()).toBe(NOTE)
    act(() => host.querySelector<HTMLElement>('[data-agent-folder-note] button')?.click())
    expect(note()).toBeUndefined()
    // Claude Code's sentence was not on the note that was put away: the note hangs again, with it.
    act(() => agent.store.setState({ harnessChoice: 'claude' }))
    expect(note()).toBe(`${NOTE} ${CLAUDE_FOLDER_NOTE}`)
    act(() => host.querySelector<HTMLElement>('[data-agent-folder-note] button')?.click())
    expect(note()).toBeUndefined()
    // Put away with that sentence on it, it stays away for the agent it was said of and for one with none.
    act(() => agent.store.setState({ harnessChoice: 'mine' }))
    expect(note()).toBeUndefined()
    act(() => agent.store.setState({ harnessChoice: 'claude' }))
    expect(note()).toBeUndefined()
  })

  it('a long path is cut in its middle for the eyes, and whole for a resting pointer and a screen reader', () => {
    const long = `/Users/ada/code/${'a'.repeat(200)}/shop`
    agent.store.setState({ harnessChoice: 'mine' })
    agent.chooseFolder(long)
    show()
    const note = host.querySelector<HTMLElement>('[data-agent-folder-note]')
    const whole = NOTE.replace('~/code/shop', long)
    const cut = '/Users/ada/code/aaaa…aaaaaaaaaaaaaa/shop'
    expect(cut).toHaveLength(40)
    expect(note?.getAttribute('title')).toBe(whole)
    expect(note?.querySelector('.k-status__text > [aria-hidden="true"]')?.textContent).toBe(NOTE.replace('~/code/shop', cut))
    expect(note?.querySelector('[data-agent-folder-note-whole]')?.textContent).toBe(whole)
    // A path that needs no cut is said once.
    act(() => agent.chooseFolder('~/code/shop'))
    expect(host.querySelector('[data-agent-folder-note] .k-status')?.textContent).toBe(NOTE)
    expect(host.querySelector('[data-agent-folder-note]')?.hasAttribute('title')).toBe(false)
  })

  it('is not there once the server has refused that very text for the agent in use: it says nothing of starting then, and is back with another text', () => {
    agent.chooseFolder('~/code/shpo')
    show()
    expect(host.querySelector('[data-agent-folder-note]')).not.toBeNull()
    act(() => agent.store.setState({ refusedFolders: { checkout: { folder: '~/code/shpo', harness: 'claude' } } }))
    expect(host.querySelector('[data-agent-folder-note]')).toBeNull()
    act(() => agent.chooseFolder('~/code/shop'))
    expect(host.querySelector('[data-agent-folder-note] .k-status')?.textContent).toBe(`${NOTE} ${CLAUDE_FOLDER_NOTE}`)
  })

  it('is not there while a message the server refused for its folder waits for "Try again", also with the field corrected; the row then says nothing of starting for the refused text', () => {
    agent.chooseFolder('~/code/shpo')
    show()
    // The server refused the chat's one message for its folder.
    const asked = beginTurn(emptyChat('c1', 'checkout'), 'Document this codebase', 0)
    const refusedChat = turnRefused(asked, asked.turns[0].key, 'There is no folder at "~/code/shpo" on the computer this server runs on.')
    act(() => agent.store.setState({ chats: { checkout: refusedChat }, refusedFolders: { checkout: { folder: '~/code/shpo', harness: 'claude' } } }))
    expect(host.querySelector('[data-agent-folder-note]')).toBeNull()
    expect(row()?.getAttribute('title')).toBe('~/code/shpo. The server did not take your last message with this folder: its sentence under the message says why. Nothing is started in it until a message is taken.')
    // The field corrected: no note comes over the refusal, and the row says of the new text what the next message asks.
    act(() => agent.chooseFolder('~/code/shop'))
    expect(host.querySelector('[data-agent-folder-note]')).toBeNull()
    expect(row()?.getAttribute('title')).toBe('~/code/shop. With your next message the agent is started in this folder, if it is there, and may read the files in it. What it reads is sent to its provider.')
    // The chat left for a new one: no message waits, and the note of the corrected folder is due.
    act(() => agent.store.setState({ chats: { checkout: emptyChat('c2', 'checkout') } }))
    expect(host.querySelector('[data-agent-folder-note] .k-status')?.textContent).toBe(`${NOTE} ${CLAUDE_FOLDER_NOTE}`)
  })

  it('neither comes, goes nor changes while a pointer is down: a press that hands the field\'s text over finds the header as high at its release as at the press', () => {
    const note = () => host.querySelector('[data-agent-folder-note] .k-status')?.textContent ?? null
    const pointer = (what: 'pointerdown' | 'pointerup'): void => act(() => void window.dispatchEvent(new Event(what)))
    /** The pointer let go, and the task after it, in which the click it made has been given. */
    const letGo = (): void => {
      pointer('pointerup')
      act(() => void vi.advanceTimersByTime(0))
    }
    show()
    // A press takes the keyboard from the field, which hands its text over: the note of that folder waits for the release.
    pointer('pointerdown')
    act(() => agent.chooseFolder('~/code/shop'))
    expect(note()).toBeNull()
    letGo()
    expect(note()).toBe(`${NOTE} ${CLAUDE_FOLDER_NOTE}`)
    // A note that stands is the same note until the release, whatever the press hands over: another folder, or none.
    pointer('pointerdown')
    act(() => agent.chooseFolder('~/code/other'))
    expect(note()).toBe(`${NOTE} ${CLAUDE_FOLDER_NOTE}`)
    letGo()
    expect(note()).toBe(`${NOTE.replace('~/code/shop', '~/code/other')} ${CLAUDE_FOLDER_NOTE}`)
    pointer('pointerdown')
    act(() => agent.chooseFolder(''))
    expect(note()).not.toBeNull()
    letGo()
    expect(note()).toBeNull()
    // A press whose release never reaches the page keeps no note back: it is over when the browser's own menu
    // opens, and when the pointer is next seen with no button down.
    for (const over of [new Event('contextmenu'), Object.assign(new Event('pointermove'), { buttons: 0 })]) {
      pointer('pointerdown')
      act(() => void window.dispatchEvent(over))
      act(() => void vi.advanceTimersByTime(0))
      act(() => agent.chooseFolder('~/code/shop'))
      expect(note(), over.type).toBe(`${NOTE} ${CLAUDE_FOLDER_NOTE}`)
      act(() => agent.chooseFolder(''))
    }
    // The pointer seen moving with its button down is still pressed.
    pointer('pointerdown')
    act(() => void window.dispatchEvent(Object.assign(new Event('pointermove'), { buttons: 1 })))
    act(() => agent.chooseFolder('~/code/shop'))
    expect(note()).toBeNull()
    letGo()
    expect(note()).toBe(`${NOTE} ${CLAUDE_FOLDER_NOTE}`)
  })

  it('"Put away" pressed while the field hands another folder over puts away nothing of the new folder: its note stands when the pointer is let go', () => {
    const note = () => host.querySelector('[data-agent-folder-note] .k-status')?.textContent ?? null
    agent.chooseFolder('~/code/shop')
    show()
    // The press on "Put away" takes the keyboard from the field, which hands "~/code/other" over; the note shown is still the first folder's.
    act(() => void window.dispatchEvent(new Event('pointerdown')))
    act(() => agent.chooseFolder('~/code/other'))
    expect(note()).toBe(`${NOTE} ${CLAUDE_FOLDER_NOTE}`)
    act(() => host.querySelector<HTMLElement>('[data-agent-folder-note] button')?.click())
    act(() => void window.dispatchEvent(new Event('pointerup')))
    act(() => void vi.advanceTimersByTime(0))
    expect(state().folders).toEqual({ checkout: { folder: '~/code/other' } })
    expect(note()).toBe(`${NOTE.replace('~/code/shop', '~/code/other')} ${CLAUDE_FOLDER_NOTE}`)
  })

  it('listens for a press only where a folder can be set: on a server that takes none, and in a chat about a tutorial, the header hears no pointer', () => {
    const heard = vi.spyOn(window, 'addEventListener')
    const presses = (): number => heard.mock.calls.filter(([type]) => type === 'pointerdown').length
    agent.store.setState({ takesFolders: false })
    show()
    expect(presses()).toBe(0)
    act(() => agent.store.setState({ takesFolders: true }))
    expect(presses()).toBe(1)
  })

  it('one block at a time: the folder\'s note in the header first, then the agent\'s own, hanging as it always did', () => {
    agent.store.setState({ harnessChoice: 'kiro', folders: { checkout: { folder: '~/code/shop' } } })
    show()
    expect(hanging()).toEqual([])
    expect(host.querySelector('[data-agent-folder-note]')).not.toBeNull()
    expect(host.querySelector('[data-agent-note]')).toBeNull()
    act(() => host.querySelector<HTMLElement>('[data-agent-folder-note] button')?.click())
    expect(hanging()).toHaveLength(1)
    expect(host.querySelector('[data-agent-folder-note]')).toBeNull()
    expect(host.querySelector('[data-agent-note]')?.textContent).toContain('Not tried with a whole turn yet.')
    // With no folder set the agent's note hangs as it always did.
    act(() => agent.chooseFolder(''))
    expect(host.querySelector('[data-agent-note]')).not.toBeNull()
    expect(hanging()).toHaveLength(1)
  })
})

describe('the note about the folder in a low tab', () => {
  const LINE = "The agent's provider gets what the agent reads in ~/code/shop."
  const note = () => host.querySelector<HTMLElement>('[data-agent-folder-note]')
  const line = () => note()?.querySelector<HTMLButtonElement>('button[aria-expanded]') ?? null
  const buttons = () => [...(note()?.querySelectorAll('button') ?? [])].map((button) => button.textContent)
  /** How high the page says the Agent tab is: a page of a row lays nothing out. */
  let height = 0
  /** What each observer of a size was handed: called as a browser calls it when the tab changes its height. */
  let heard: Array<() => void> = []
  const resize = (to: number) => {
    height = to
    act(() => heard.forEach((tell) => tell()))
  }

  beforeEach(() => {
    height = 0
    heard = []
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.matches('[data-agent-panel]') ? height : 0
    })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(tell: () => void) {
          heard.push(tell)
        }
        observe(): void {}
        disconnect(): void {}
      },
    )
    agent.store.setState({ harnessChoice: 'mine' })
    agent.chooseFolder('~/code/shop')
  })

  afterEach(() => vi.unstubAllGlobals())

  it('a tab is low under one height, typed once; one that is 0 px high is not low', () => {
    expect([0, 1, LOW_TAB_UNDER - 1, LOW_TAB_UNDER].map(tabIsLow)).toEqual([false, true, true, false])
    // A window of 1280 by 720 is low in both interfaces, one of 1280 by 800 in neither.
    expect([548, 511, 628, 591].map(tabIsLow)).toEqual([true, true, false, false])
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'tabLow.ts'), 'utf8')
    expect(source.match(new RegExp(`\\b${LOW_TAB_UNDER}\\b`, 'g'))).toHaveLength(1)
  })

  it('in a tab with room, and in one whose height is not known, the note is whole with "Put away" as its only button', () => {
    for (const tab of [0, LOW_TAB_UNDER, 628]) {
      height = tab
      show()
      expect(note()?.querySelector('.k-status')?.textContent).toBe(NOTE)
      expect(buttons()).toEqual(['Put away'])
      expect(note()?.hasAttribute('title')).toBe(false)
      act(() => root.render(null))
    }
  })

  it('in a low tab the note is one button that is not open, from its first drawing: a short sentence to read, the whole note for a resting pointer and a screen reader, and no "Put away"', () => {
    height = 548
    show()
    expect(folderNoteLine('~/code/shop')).toBe(LINE)
    expect(buttons()).toHaveLength(1)
    expect(line()?.getAttribute('aria-expanded')).toBe('false')
    expect(line()?.querySelector('.agent__note-words')?.textContent).toBe(LINE)
    expect(line()?.getAttribute('title')).toBe(NOTE)
    expect(line()?.querySelector('.agent__sr')?.textContent).toBe(NOTE)
    expect(note()?.parentElement).toBe(host.querySelector('.agent__head'))
    expect(note()?.nextElementSibling).toBeNull()
    expect(hanging()).toEqual([])
  })

  it('a long path is cut in its middle on the line, and whole for a resting pointer and a screen reader', () => {
    const long = `/Users/ada/code/${'a'.repeat(200)}/shop`
    agent.chooseFolder(long)
    height = 548
    show()
    expect(line()?.querySelector('.agent__note-words')?.textContent).toBe(LINE.replace('~/code/shop', '/Users/ada/code/aaaa…aaaaaaaaaaaaaa/shop'))
    expect(line()?.getAttribute('title')).toBe(NOTE.replace('~/code/shop', long))
    expect(line()?.querySelector('.agent__sr')?.textContent).toBe(NOTE.replace('~/code/shop', long))
  })

  it('a path and a sentence of the agent with marks of markup and of direction are text on the line, in its title and for a screen reader, and make no element', () => {
    // "<img src=x>" and a mark that turns the direction of what follows it, each made from its numbers.
    const marks = String.fromCodePoint(60, 105, 109, 103, 32, 115, 114, 99, 61, 120, 62, 0x202e)
    agent.store.setState({ harnesses: [{ ...MINE, folderNote: `Given ${marks}there.` }] })
    agent.chooseFolder(`~/code/${marks}shop`)
    const set = state().folders.checkout?.folder ?? ''
    expect(set).toContain(marks)
    height = 548
    show()
    const whole = `${NOTE.replace('~/code/shop', set)} Given ${marks}there.`
    expect(line()?.getAttribute('title')).toBe(whole)
    expect(line()?.querySelector('.agent__sr')?.textContent).toBe(whole)
    expect(line()?.querySelector('.agent__note-words')?.textContent).toBe(LINE.replace('~/code/shop', set))
    expect([...(line()?.querySelectorAll('*') ?? [])].map((part) => part.tagName)).toEqual(['SPAN', 'SPAN', 'SPAN'])
    act(() => line()?.click())
    expect(note()?.querySelector('.k-status')?.textContent).toBe(whole)
    expect(note()?.querySelectorAll('img')).toHaveLength(0)
  })

  it('a press opens the note whole with "Put away" under it, the same press closes it to its line, and nothing more is kept in the browser', () => {
    height = 548
    show()
    const kept = window.localStorage.length
    const pressed = line()
    act(() => pressed?.click())
    expect(line()).toBe(pressed)
    expect(pressed?.getAttribute('aria-expanded')).toBe('true')
    expect(note()?.querySelector('.k-status')?.textContent).toBe(NOTE)
    expect(buttons()).toEqual([NOTE, 'Put away'])
    act(() => pressed?.click())
    expect(line()).toBe(pressed)
    expect(pressed?.getAttribute('aria-expanded')).toBe('false')
    expect(buttons()).toHaveLength(1)
    expect(window.localStorage.length).toBe(kept)
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop' } })
  })

  it('"Put away" in the open note puts it away as in a tab with room', () => {
    height = 548
    show()
    act(() => line()?.click())
    expect(line()?.getAttribute('aria-expanded')).toBe('true')
    act(() => [...(note()?.querySelectorAll('button') ?? [])].at(-1)?.click())
    expect(note()).toBeNull()
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop', noted: true } })
  })

  it('another folder set while the note is open: the note of that folder is a line that is not open', () => {
    height = 548
    show()
    act(() => line()?.click())
    act(() => agent.chooseFolder('~/code/other'))
    expect(line()?.getAttribute('aria-expanded')).toBe('false')
    expect(line()?.querySelector('.agent__note-words')?.textContent).toBe(folderNoteLine('~/code/other'))
  })

  it('a tab that is made lower or higher turns the note at once, with nothing loaded again', () => {
    height = 628
    show()
    expect(line()).toBeNull()
    resize(548)
    expect(line()?.getAttribute('aria-expanded')).toBe('false')
    resize(628)
    expect(line()).toBeNull()
    expect(buttons()).toEqual(['Put away'])
  })

  it('the stylesheet keeps the line that is not open on one line and cuts it at its end', () => {
    const words = ruleOf(settingsCss(), '.agent__note-line[aria-expanded="false"] > .agent__note-words')
    expect(words).toMatch(/white-space:\s*nowrap/)
    expect(words).toMatch(/text-overflow:\s*ellipsis/)
    expect(words).toMatch(/overflow:\s*hidden/)
  })

  describe('the two lines of words under the selects in the lowest tab', () => {
    const CODEX: AgentHarness = { id: 'codex', name: 'Codex CLI', installed: false }
    const answers = () => host.querySelector<HTMLElement>('.agent__head > [data-agent-answers]')
    const workingOn = () => host.querySelector<HTMLElement>('.agent__head > .agent__diagram')
    /** The classes of the two lines: a line with `agent__sr` is said to a screen reader and not drawn. */
    const classes = () => [answers()?.className, workingOn()?.className]
    const DRAWN = ['agent__answers', 'agent__diagram']
    const LEFT_OUT = ['agent__answers agent__sr', 'agent__diagram agent__sr']

    it('a tab is the lowest under a second height, typed once; one that is 0 px high is not the lowest, and the lowest tab is low', () => {
      expect([0, 1, LOWEST_TAB_UNDER - 1, LOWEST_TAB_UNDER].map(tabIsLowest)).toEqual([false, true, true, false])
      // A window of 1280 by 600 is the lowest in both interfaces, one of 1280 by 720 in neither.
      expect([428, 391, 548, 511].map(tabIsLowest)).toEqual([true, true, false, false])
      expect([428, 391, LOWEST_TAB_UNDER - 1].map(tabIsLow)).toEqual([true, true, true])
      const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'tabLow.ts'), 'utf8')
      expect(source.match(new RegExp(`\\b${LOWEST_TAB_UNDER}\\b`, 'g'))).toHaveLength(1)
    })

    it('in the lowest tab, where the agent can answer and the chat is about a drawing, neither line is drawn and a screen reader has the words of both', () => {
      height = 548
      show()
      const words = [answers()?.textContent, workingOn()?.textContent]
      expect(words).toEqual(['What will answer: My agent, as it is set up', 'Working on Untitled diagram'])
      act(() => root.render(null))
      height = 428
      show()
      expect(classes()).toEqual(LEFT_OUT)
      expect([answers()?.textContent, workingOn()?.textContent]).toEqual(words)
    })

    it('in the lowest tab the line of an agent that cannot answer is drawn, and so are the sentences of a chat about a tutorial', () => {
      agent.store.setState({ harnesses: [CODEX, MINE], harnessChoice: 'codex' })
      height = 428
      show()
      expect(answers()?.textContent).toBe('Codex CLI cannot answer yet')
      expect(classes()).toEqual(['agent__answers', 'agent__diagram agent__sr'])
      act(() => root.render(null))
      show({ tutorial: 'Build a story' })
      expect(host.querySelector('[data-agent-tutorial]')?.className).toBe('agent__diagram')
    })

    it('in the lowest tab the line of an agent that cannot answer and has commands to run is drawn with its button', () => {
      agent.store.setState({ harnesses: [{ ...CODEX, terminalLines: { install: 'fetch-agent --get codex' } }, MINE], harnessChoice: 'codex' })
      height = 428
      show()
      expect(answers()?.textContent).toBe(`Codex CLI cannot answer yet${SET_IT_UP}`)
      expect(answers()?.querySelector('button')?.textContent).toBe(SET_IT_UP)
      expect(classes()).toEqual(['agent__answers', 'agent__diagram agent__sr'])
    })

    it('in a tab that is not the lowest, and in one whose height is not known, both lines are drawn', () => {
      for (const tab of [0, LOWEST_TAB_UNDER, 548, 628]) {
        height = tab
        show()
        expect(classes()).toEqual(DRAWN)
        expect(host.querySelectorAll('.agent__head > .agent__sr')).toHaveLength(0)
        act(() => root.render(null))
      }
    })

    it('a tab that is made lower and higher again turns both lines at once, with nothing loaded again', () => {
      height = 548
      show()
      const lines = [answers(), workingOn()]
      expect(classes()).toEqual(DRAWN)
      resize(428)
      expect(classes()).toEqual(LEFT_OUT)
      expect(line()?.getAttribute('aria-expanded')).toBe('false')
      resize(548)
      expect(classes()).toEqual(DRAWN)
      expect([answers(), workingOn()]).toEqual(lines)
    })

    it('the stylesheet gives the line of what answers no place and no size of its own: what is said to a screen reader alone takes it out of the head', () => {
      expect(ruleOf(settingsCss(), '.agent__answers')).not.toMatch(/(?<![-\w])(position|width|height|display|clip-path)\s*:/)
    })
  })
})

describe('the empty chat', () => {
  const hint = () => host.querySelector('.agent__start-hint')?.textContent?.replace(/\s+/g, ' ').trim()
  const TODAY = 'The agent sees the diagram, what you have selected and what you change as you go, and you can keep working while it does.'

  it('says a second sentence where the server starts the agent in a folder, whatever the field holds', () => {
    act(() => root.render(<Suggestions />))
    expect(hint()).toBe(`${TODAY} It reads a folder you name.`)
    act(() => agent.chooseFolder('~/code/shop'))
    expect(hint()).toBe(`${TODAY} It reads a folder you name.`)
    act(() => agent.store.setState({ takesFolders: false }))
    expect(hint()).toBe(TODAY)
  })
})

describe('the stylesheet', () => {
  it('lays the row out in one rule that lets nothing wrap, and changes no rule of the three selects or the doors', () => {
    const css = settingsCss()
    const rule = (selector: string) => ruleOf(css, selector)
    expect(rule('.agent__folder')).toMatch(/white-space:\s*nowrap/)
    expect(rule('.agent__folder')).toMatch(/grid-template-columns:\s*auto minmax\(0, 1fr\)/)
    expect(rule('.agent__folder')).not.toMatch(/height/)
    // One rule names the row, and none names its field: the field is the kit's, one line high.
    expect(css.split('}').filter((block) => block.split('{')[0].includes('agent__folder'))).toHaveLength(1)
    expect(css).not.toMatch(/\.k-input/)
    // The selects' grid and the doors' column are what they were.
    expect(rule('.agent__who')).toMatch(/grid-template-columns:\s*repeat\(auto-fit, minmax\(152px, 1fr\)\)/)
    expect(rule('.agent__doors')).toMatch(/flex-direction:\s*column/)
  })
})
