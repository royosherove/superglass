// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../../../commands/registry'
import type { Command } from '../../../../commands/registry'
import { SHAPE } from '../../../../factory/words/leanLines'
import { createDocument, createNode } from '../../../../model/defaults'
import { useDoc } from '../../../../store/docStore'
import { startShell } from '../../../../store/shellChoice'
import { useUI } from '../../../../store/uiStore'
import { agent } from '../../../agent/agent'
import { layRewording } from '../../../chrome/leanPlace'
import { asWhereNoFolderCame, folderHasCome, layDoors, toolLineFailed } from '../../../chrome/leanStands'
import { forgetSlash } from '../../../chrome/paletteKey'
import { startSimpleWords } from '../../../lean/simpleWords'
import { registerFactoryView } from '../../slots'
import { StageCard } from '../../StageCard'
import { ASK_TO_DRAW } from '../buildWords'
import { BuildCard } from './BuildCard'

/**
 * The Build card in its two states, on the real stores: the invitation on a diagram with no shape, and nothing
 * at all otherwise (docs/design/ai-factory-spec.md, 8.7). The commands its buttons run are stand-ins with the
 * ids and chords of the real ones (taken back after each test); the agent chat is a stand-in too.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const given = vi.hoisted(() => ({ drafts: {} as Record<string, string> }))

vi.mock('../../../agent/agent', () => ({
  agent: {
    currentDraft: () => given.drafts[''] ?? '',
    setDraft: vi.fn((text: string) => {
      given.drafts[''] = text
    }),
  },
}))

const ran: string[] = []
const command = (id: string, keys: string[]): Command => ({ id, title: id, group: 'File', keys, run: () => void ran.push(id) })
/** The three commands of the card's buttons, with the chords the app gives them. */
const COMMANDS: Command[] = [command('help.palette', ['Mod+K', '/']), command('file.examples', ['Alt+Mod+O']), command('agent.chat', ['J', 'Mod+J'])]
const sentence = () => host.querySelector('p')?.textContent

let host: HTMLDivElement
let root: Root

const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)
const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.startsWith(name))!

function click(el: HTMLElement): void {
  act(() => el.click())
}

/** One shape on the stage: the diagram is no longer empty. */
function drawOne(): void {
  act(() => {
    useDoc.getState().apply((draft) => {
      draft.nodes.first = createNode({ id: 'first', layerId: draft.layers[0].id, x: 0, z: 0, label: 'Agent' })
    })
  })
}

beforeEach(() => {
  ran.length = 0
  given.drafts = {}
  vi.clearAllMocks()
  forgetSlash()
  useDoc.getState().setDocument(createDocument('Untitled diagram'))
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, sidePanel: 'design', dialog: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<BuildCard />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands(COMMANDS.map((each) => each.id))
  layRewording(null)
  startShell(null)
  asWhereNoFolderCame()
})

describe('on a diagram with no shape', () => {
  it('invites: a title, one sentence that says how to draw, three buttons and no third line', () => {
    expect(q('[data-testid="build-start"]')).not.toBeNull()
    expect(host.querySelector('h2')?.textContent).toBe('Start a factory')
    expect([...host.querySelectorAll('p')].map((el) => el.textContent)).toEqual(['Pick a part on the left, or double-click the stage and type.'])
    expect([...host.querySelectorAll('button')].map((el) => el.textContent)).toEqual(['Add a shape', 'Open an example', ASK_TO_DRAW])
    // The title, the sentence and the row of buttons: nothing after the buttons.
    expect([...q('[data-testid="build-start"]')!.children].map((el) => el.tagName)).toEqual(['H2', 'P', 'DIV'])
  })

  it('before the commands exist, the buttons do the plain thing and show no chord', () => {
    expect(host.querySelector('.k-kbd')).toBeNull()
    click(button('Add a shape'))
    expect(useUI.getState().dialog).toBe('palette')
    click(button('Open an example'))
    expect(useUI.getState().dialog).toBe('examples')
    act(() => useUI.getState().setShowUI(false))
    click(button(ASK_TO_DRAW))
    expect(useUI.getState()).toMatchObject({ sidePanel: 'agent', showUI: true })
  })

  it('each button runs its command and shows that command’s chord', () => {
    act(() => registerCommands(COMMANDS))
    expect(button('Open an example').getAttribute('aria-keyshortcuts')).toMatch(/Alt\+(Meta|Control)\+O/)
    expect(button('Open an example').querySelector('.k-kbd')).not.toBeNull()
    expect(button(ASK_TO_DRAW).getAttribute('aria-keyshortcuts')).toBe('J')
    click(button('Add a shape'))
    click(button('Open an example'))
    click(button(ASK_TO_DRAW))
    expect(ran).toEqual(['help.palette', 'file.examples', 'agent.chat'])
    // The command did it: the card did not also do the plain thing.
    expect(useUI.getState().dialog).toBeNull()
  })

  it('says the keyboard’s way first, by the key of the list of commands and shapes, and its first button shows that key', () => {
    act(() => registerCommands(COMMANDS))
    expect(sentence()).toBe('Press / and type what you want: person, AI agent, queue. Or pick a part on the left, or double-click the stage and type.')
    expect(button('Add a shape').getAttribute('aria-keyshortcuts')).toBe('/')
    expect(button('Add a shape').querySelector('.k-kbd')?.textContent).toBe('/')
    expect([...host.querySelectorAll('button')].map((el) => el.getAttribute('data-command'))).toEqual(['help.palette', 'file.examples', 'agent.chat'])
  })

  it('"Add a shape" hands the keyboard to the stage as it opens the list, so that Enter then drops what was picked', () => {
    act(() => registerCommands(COMMANDS))
    const add = button('Add a shape')
    add.focus()
    expect(document.activeElement).toBe(add)
    click(add)
    expect(ran).toEqual(['help.palette'])
    // A dialog gives the focus back to what held it when it opened: nothing did, so the next Enter is the stage's.
    expect(document.activeElement).toBe(document.body)
  })

  it('names the list’s other key on a keyboard that types its slash with Shift+7, as the status bar does', () => {
    act(() => registerCommands(COMMANDS))
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', code: 'Digit7', shiftKey: true })))
    expect(sentence()).toMatch(/^Press (⌘K|CtrlK) and type what you want: person, AI agent, queue\. Or pick a part on the left/)
    expect(button('Add a shape').getAttribute('aria-keyshortcuts')).toMatch(/^(Meta|Control)\+K$/)
  })

  it('the button that asks the agent leaves the start of a sentence in the message box, unless something is typed there', () => {
    click(button(ASK_TO_DRAW))
    expect(agent.setDraft).toHaveBeenCalledWith('Draw a factory for: ', 'Draw a factory for: ')
    expect(given.drafts['']).toBe('Draw a factory for: ')
    given.drafts[''] = 'Add a reviewer'
    click(button(ASK_TO_DRAW))
    expect(agent.setDraft).toHaveBeenCalledTimes(1)
    expect(given.drafts['']).toBe('Add a reviewer')
  })

  it('the first shape takes the card away, and the last shape gone brings the invitation back', () => {
    drawOne()
    expect(host.childNodes).toHaveLength(0)
    act(() => useDoc.getState().removeNodes(['first']))
    expect(q('[data-testid="build-start"]')).not.toBeNull()
  })

  it('does not invite inside the empty diagram of a shape: a factory is started from the main one', () => {
    act(() => {
      const empty = createDocument('Inside')
      empty.openDiagramId = 'inner'
      empty.trail = []
      useDoc.getState().setDocument(empty)
    })
    expect(host.childNodes).toHaveLength(0)
  })
})

describe('on a diagram with no shape, where the simple UI’s tool line stands', () => {
  const CLASSIC = 'Press / and type what you want: person, AI agent, queue. Or pick a part on the left, or double-click the stage and type.'
  /** The simple UI comes into use in a page that was drawn in the classic UI: its folder lays the table of rewordings and says that it has come. */
  function simpleUIComes(): void {
    startSimpleWords()
    act(() => {
      startShell('lean')
      folderHasCome()
    })
  }

  it('the sentence says “Shape…” under the drawing where it said the shapes on the left, without the list’s key and with it; where the tool line failed, and back in the classic UI, it is the classic sentence to the letter', () => {
    simpleUIComes()
    expect(sentence()).toBe(`Pick one from “${SHAPE}” under the drawing, or double-click the stage and type.`)
    act(() => registerCommands(COMMANDS))
    expect(sentence()).toBe(`Press / and type what you want: person, AI agent, queue. Or pick one from “${SHAPE}” under the drawing, or double-click the stage and type.`)
    act(() => toolLineFailed())
    expect(sentence()).toBe(CLASSIC)
    act(() => startShell('full'))
    expect(sentence()).toBe(CLASSIC)
  })

  it('the sentence is the classic one while the simple UI’s folder is on its way: no table is laid yet', () => {
    act(() => registerCommands(COMMANDS))
    act(() => startShell('lean'))
    expect(sentence()).toBe(CLASSIC)
  })

  it('"Add a shape" presses the door of “Shape…” where the tool line has laid it, and does not open the list of commands itself; its words, its key and its command’s mark are what they were; where no door is laid it opens the list of commands, as in the classic UI', () => {
    act(() => registerCommands(COMMANDS))
    simpleUIComes()
    const pressed: string[] = []
    layDoors({ shapes: () => void pressed.push('the door of “Shape…”') })
    const add = button('Add a shape')
    expect([add.textContent, add.getAttribute('aria-keyshortcuts'), add.getAttribute('data-command'), add.disabled]).toEqual(['Add a shape/', '/', 'help.palette', false])
    click(add)
    expect([pressed, ran, useUI.getState().dialog]).toEqual([['the door of “Shape…”'], [], null])
    layDoors({ shapes: undefined })
    click(add)
    expect([pressed, ran]).toEqual([['the door of “Shape…”'], ['help.palette']])
  })
})

describe('on a diagram with shapes', () => {
  beforeEach(drawOne)

  it('is nothing at all: no row, no "Colour by" and no legend of Build’s own', () => {
    expect(host.childNodes).toHaveLength(0)
    expect(q('[data-testid="build-card"]')).toBeNull()
    expect(q('[data-testid="build-legend"]')).toBeNull()
    expect(document.body.textContent).not.toContain('Colour by')
  })
})

describe('in the shell’s place for a card', () => {
  let takeBack: (() => void) | undefined

  beforeEach(() => {
    takeBack = registerFactoryView('build', { Card: BuildCard })
    act(() => root.render(<StageCard />))
  })

  afterEach(() => takeBack?.())

  it('the invitation stands in the frame, and a diagram with shapes leaves the frame empty, which the shell hides', () => {
    const frame = () => q('[data-testid="stage-card"]')!
    expect(frame().querySelector('[data-testid="build-start"]')).not.toBeNull()
    expect(frame().matches(':empty')).toBe(false)
    drawOne()
    // `.factory-card:empty { display: none }` (factory.css): no child and no text is what makes it match.
    expect(frame().childNodes).toHaveLength(0)
    expect(frame().matches(':empty')).toBe(true)
  })
})
