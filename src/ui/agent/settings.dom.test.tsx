// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentApi } from '../../remote/agent'
import type { AgentHarness, AgentHarnessList } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { MessageList } from '../kit'
import { AGENT_STYLE_PART_ID, STYLE_GUIDE_ROW } from '../settings/agentStyleWords'
import { CONNECTIONS_PART_ID } from '../settings/connectionsWords'
import { askedPart, forgetAskedPart } from '../settings/openAt'
import { SETTINGS_PARTS } from '../settings/parts'
import { SettingsDialog } from '../settings/SettingsDialog'
import { chooseAgentSetting } from './actions'
import { agent } from './agent'
import { AgentHeader } from './AgentHeader'
import { applyEvent, beginTurn, emptyChat, turnAccepted } from './chat'
import { Composer } from './Composer'
import { Conversation } from './Conversation'
import { ITS_OWN } from './picks'
import { HarnessMissing, Suggestions } from './States'
import { countWhatIsInThePageAsOnScreen, nothingOnScreenYet, placeInPage, takeOutOfPage } from './testing/panelDom'
import { SET_IT_UP, SET_IT_UP_DOES } from './words'

/**
 * The agent, its model and its effort in the chat (docs/agent.md, "Choosing the agent, the model and the
 * effort"), in a DOM without layout: the three selects of the header and its words, the ways to them, the line
 * on each answer, the line of an empty chat and the sentence where the agent cannot answer. How it looks, at
 * which width the three stand under each other, and a real server are tried in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CLAUDE: AgentHarness = {
  id: 'claude',
  name: 'Claude Code',
  installed: true,
  version: '2.1.330 (Claude Code)',
  models: [
    { id: 'fable', name: 'Fable' },
    { id: 'opus', name: 'Opus' },
  ],
  efforts: [
    { id: 'high', name: 'High' },
    { id: 'xhigh', name: 'Extra high' },
  ],
}
const MINE: AgentHarness = { id: 'mine', name: 'My agent', installed: true, models: [{ id: 'small', name: 'Small' }] }
const KIRO: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true }

let host: HTMLDivElement
let root: Root

const select = (which: string) => host.querySelector<HTMLButtonElement>(`[data-agent-setting="${which}"] [role="combobox"]`)
const shown = (which: string) => select(which)?.querySelector('.k-select__value')?.textContent ?? null
/** What a pointer that rests on one of the three is told. */
const told = (which: string) => host.querySelector(`[data-agent-setting="${which}"]`)?.getAttribute('title') ?? null
const words = () => host.querySelector<HTMLElement>('[data-agent-answers]')
const answers = () => words()?.textContent ?? null
/** The three selects and the line of words, as the very elements they are. */
const standing = () => [select('agent'), select('model'), select('effort'), words()]
const options = () => [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const state = () => agent.store.getState()

function showHeader(): void {
  act(() =>
    root.render(
      <section data-agent-panel="">
        <AgentHeader diagram="checkout" started={false} />
      </section>,
    ),
  )
}

/** Opens a select with a press and presses one of its options, by its label. */
function pick(which: string, label: string): void {
  act(() => select(which)?.click())
  const option = options().find((item) => item.textContent?.startsWith(label))
  if (!option) throw new Error(`The ${which} select has no option "${label}": ${options().map((item) => item.textContent).join(' | ')}`)
  act(() => option.click())
}

beforeEach(() => {
  vi.useFakeTimers()
  countWhatIsInThePageAsOnScreen()
  HTMLElement.prototype.scrollIntoView = () => {}
  window.localStorage?.clear?.()
  useRemote.setState({ documentId: 'checkout' })
  useUI.setState({ sidePanel: 'agent', showUI: true, toasts: [] })
  agent.store.setState({ service: 'ready', harnesses: [CLAUDE, MINE, KIRO], defaultHarness: 'claude', harnessChoice: null, modelChoices: {}, effortChoices: {}, configError: null, chats: {}, drafts: {} })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  useRemote.setState({ documentId: null })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the header of the chat', () => {
  it('reads as a sentence: the agent, its model and its effort, each with the option in use', () => {
    showHeader()
    const group = host.querySelector('[role="group"][aria-label="What answers"]')
    expect([...(group?.querySelectorAll('.agent__pick-name') ?? [])].map((name) => name.textContent)).toEqual(['Agent', 'Model', 'Effort'])
    expect(['agent', 'model', 'effort'].map((which) => select(which)?.getAttribute('aria-label'))).toEqual(['Agent', 'Model', 'Effort'])
    expect([shown('agent'), shown('model'), shown('effort')]).toEqual(['Claude Code', 'As it is set up', 'As it is set up'])
    expect(answers()).toBe('What will answer: Claude Code, as it is set up')
  })

  it('offers "As it is set up" first, then the agent\'s own options, each with the program\'s word where the name differs', () => {
    showHeader()
    act(() => select('effort')?.click())
    expect(options().map((option) => option.textContent)).toEqual(['As it is set upThe effort Claude Code is set up with', 'High', 'Extra highxhigh'])
    act(() => select('effort')?.click())
    act(() => select('model')?.click())
    expect(options().map((option) => option.textContent)).toEqual(['As it is set upThe model Claude Code is set up with', 'Fable', 'Opus'])
  })

  it('a choice shows in its select and in the words, and goes back to "as it is set up"', () => {
    showHeader()
    pick('model', 'Opus')
    expect(state().modelChoices).toEqual({ claude: 'opus' })
    expect(shown('model')).toBe('Opus')
    expect(answers()).toBe('What will answer: Claude Code · Opus')
    pick('effort', 'Extra high')
    expect(state().effortChoices).toEqual({ claude: 'xhigh' })
    expect(answers()).toBe('What will answer: Claude Code · Opus · extra high effort')
    pick('model', 'As it is set up')
    expect(state().modelChoices).toEqual({})
    expect(answers()).toBe('What will answer: Claude Code · extra high effort')
  })

  it('offers each of the two only where the agent in use has the list, and each agent keeps its own choice', () => {
    showHeader()
    pick('model', 'Opus')
    pick('agent', 'My agent')
    expect(shown('agent')).toBe('My agent')
    // Its own list of models, nothing chosen yet; no list of efforts, so nothing to choose there.
    expect(shown('model')).toBe('As it is set up')
    expect(select('model')?.disabled).toBe(false)
    expect(select('effort')?.disabled).toBe(true)
    expect(answers()).toBe('What will answer: My agent, as it is set up')
    pick('model', 'Small')
    pick('agent', 'Kiro CLI')
    expect([select('model')?.disabled, select('effort')?.disabled]).toEqual([true, true])
    expect(answers()).toBe('What will answer: Kiro CLI, as it is set up')
    pick('agent', 'Claude Code')
    expect([shown('model'), shown('effort')]).toEqual(['Opus', 'As it is set up'])
    expect([select('model')?.disabled, select('effort')?.disabled]).toEqual([false, false])
    expect(state().modelChoices).toEqual({ claude: 'opus', mine: 'small' })
  })

  it('the chat\'s menu has "Agent, model and effort…", which puts the keyboard on the first of the three', () => {
    showHeader()
    act(() => host.querySelector<HTMLElement>('[aria-label="Chat menu"]')?.click())
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    expect(items.map((item) => item.querySelector('.k-menu__label')?.textContent)).toEqual(['Copy the conversation', 'New chat', 'Chat history…', 'Agent, model and effort…', 'Style guide…'])
    act(() => items[3].click())
    act(() => void vi.advanceTimersByTime(50))
    expect(document.activeElement).toBe(select('agent'))
    // The keyboard is on the select; its list is not opened for the person.
    expect(select('agent')?.getAttribute('aria-expanded')).toBe('false')
  })

  it('the chat\'s menu has "Style guide…", which opens Settings at the part "Agent\'s style guide"', () => {
    showHeader()
    act(() => host.querySelector<HTMLElement>('[aria-label="Chat menu"]')?.click())
    const row = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.querySelector('.k-menu__label')?.textContent === STYLE_GUIDE_ROW)
    act(() => row?.click())
    expect(useUI.getState().dialog).toBe('settings')
    expect(askedPart()).toBe(AGENT_STYLE_PART_ID)
    expect(SETTINGS_PARTS.find((part) => part.id === AGENT_STYLE_PART_ID)?.title).toBe('Agent’s style guide')
    act(() => useUI.getState().openDialog(null))
    forgetAskedPart()
  })

  it('for someone who came with the mouse the list is opened: the kit would let go of the select otherwise', () => {
    showHeader()
    // No focus ring: the press of a pointer put the keyboard there, and the kit takes it back when the press is over.
    const matches = HTMLElement.prototype.matches
    vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector: string) {
      return selector === ':focus-visible' ? false : matches.call(this, selector)
    })
    act(() => chooseAgentSetting('agent', false))
    expect(document.activeElement).toBe(select('agent'))
    expect(select('agent')?.getAttribute('aria-expanded')).toBe('true')
    expect(options().map((option) => option.textContent?.slice(0, 11))).toEqual(['Claude Code', 'My agentIns', 'Kiro CLIIns'])
  })
})

/**
 * Choosing an agent, a model or an effort moves nothing: the rest of the interface keeps its place while a
 * person picks. What a DOM without layout can see of that is here; the pixels are measured in
 * the running app, frame by frame.
 */
describe('choosing moves nothing', () => {
  const LONG = 'Opus 4.7 with a million tokens of context, from agent.json'
  const codex: AgentHarness = { id: 'codex', name: 'Codex CLI', installed: false, note: 'Install Codex CLI.' }
  const signedOut: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true, note: 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.', signedOut: true }

  it('the places of Model and Effort are there for an agent with no lists: switched off, saying "Its own", and why to a resting pointer', () => {
    agent.store.setState({ harnessChoice: 'kiro' })
    showHeader()
    expect([...host.querySelectorAll('.agent__pick-name')].map((name) => name.textContent)).toEqual(['Agent', 'Model', 'Effort'])
    expect(['agent', 'model', 'effort'].map((which) => select(which)?.getAttribute('aria-label'))).toEqual(['Agent', 'Model', 'Effort'])
    expect([shown('agent'), shown('model'), shown('effort')]).toEqual(['Kiro CLI', ITS_OWN, ITS_OWN])
    expect(ITS_OWN).toBe('Its own')
    expect([select('agent')?.disabled, select('model')?.disabled, select('effort')?.disabled]).toEqual([false, true, true])
    expect(told('model')).toBe('Kiro CLI offers no choice of model: it answers with the model it is set up with.')
    expect(told('effort')).toBe('Kiro CLI offers no choice of effort: it answers with the effort it is set up with.')
    // A press on a place that is switched off opens no list.
    act(() => select('model')?.click())
    expect(options()).toEqual([])
    // An agent with one of the two lists: the other place stays, switched off.
    act(() => agent.store.setState({ harnessChoice: 'mine' }))
    expect([shown('model'), shown('effort')]).toEqual(['As it is set up', ITS_OWN])
    expect([select('model')?.disabled, select('effort')?.disabled]).toEqual([false, true])
  })

  it('the three selects and the line of words are the same elements for every agent: none is taken out and put back', () => {
    agent.store.setState({ harnesses: [CLAUDE, MINE, KIRO, codex, signedOut] })
    showHeader()
    const first = standing()
    expect(first.every((element) => element !== null)).toBe(true)
    // Both lists, one, none, not installed, nobody signed in, and back.
    for (const id of ['mine', 'kiro', 'codex', 'claude']) {
      act(() => agent.store.setState({ harnessChoice: id }))
      standing().forEach((element, at) => expect(element, `${id}: ${['Agent', 'Model', 'Effort', 'the words'][at]}`).toBe(first[at]))
    }
    act(() => agent.store.setState({ harnesses: [CLAUDE, signedOut], harnessChoice: 'kiro' }))
    standing().forEach((element, at) => expect(element, `signed out: ${['Agent', 'Model', 'Effort', 'the words'][at]}`).toBe(first[at]))
    expect(answers()).toBe('Kiro CLI cannot answer yet')
    // And through a choice of model and of effort.
    act(() => agent.store.setState({ harnessChoice: 'claude' }))
    pick('model', 'Opus')
    pick('effort', 'Extra high')
    standing().forEach((element, at) => expect(element, `chosen: ${['Agent', 'Model', 'Effort', 'the words'][at]}`).toBe(first[at]))
    // The line of words is one line of the header for every agent: one element, there or not for the same agent always.
    expect(host.querySelectorAll('[data-agent-answers]').length).toBe(1)
  })

  it('a select says the whole name of what it shows to a resting pointer, and so does the line of words', () => {
    agent.store.setState({ harnesses: [{ ...CLAUDE, models: [...(CLAUDE.models ?? []), { id: 'claude-opus-4-7', name: LONG }] }, MINE, KIRO] })
    showHeader()
    expect([told('agent'), told('model'), told('effort')]).toEqual(['Claude Code', 'As it is set up: the model Claude Code is set up with', 'As it is set up: the effort Claude Code is set up with'])
    pick('model', LONG)
    pick('effort', 'Extra high')
    // The select holds the name whole (the stylesheet cuts what does not fit; a screen reader reads all of it).
    expect(shown('model')).toBe(LONG)
    expect([told('model'), told('effort')]).toEqual([LONG, 'Extra high'])
    expect(words()?.getAttribute('title')).toBe(`Claude Code · ${LONG} · extra high effort`)
    expect(answers()).toBe(`What will answer: Claude Code · ${LONG} · extra high effort`)
    // The open list shows every name whole, with the program's own word under it.
    act(() => select('model')?.click())
    expect(options().map((option) => option.textContent)).toContain(`${LONG}claude-opus-4-7`)
  })

  it('the stylesheet lets no name wrap: a select is one line high, the words under the selects are one line', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'settings.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = (selector: string) => css.split('}').find((block) => block.split('{')[0].trim() === selector)?.split('{')[1] ?? ''
    // Nothing in it undoes the kit's one line and its ellipsis for a select: no rule names the select's text,
    // and the select has the kit's own height.
    expect(css).not.toMatch(/\.k-select__value/)
    expect(rule('.agent__pick .k-select')).not.toMatch(/height/)
    expect(rule('.agent__pick .k-select')).not.toMatch(/white-space/)
    // The open lists show every name whole: there a long one takes a second line.
    const lists = css.split('}').find((block) => block.includes(".k-listbox[aria-label='Model'] .k-menu__label")) ?? ''
    expect(lists.split('{')[0]).toMatch(/\.k-listbox\[aria-label='Agent'\] \.k-menu__label,\s*\.k-listbox\[aria-label='Model'\] \.k-menu__label,\s*\.k-listbox\[aria-label='Effort'\] \.k-menu__label/)
    expect(lists.split('{')[1]).toMatch(/white-space:\s*normal/)
    expect(rule('.agent__answers')).toMatch(/white-space:\s*nowrap/)
    expect(rule('.agent__answers')).toMatch(/text-overflow:\s*ellipsis/)
    expect(rule('.agent__answers')).toMatch(/overflow:\s*hidden/)
    // What there is to know about the agent in use is out of the header's flow.
    expect(rule('.agent__head-note')).toMatch(/position:\s*absolute/)
    // The empty chat's line, of an agent that cannot answer, is as high as its words and is cut after three lines.
    expect(rule('.agent__start-who')).not.toMatch(/min-height/)
    expect(rule('.agent__start-who')).toMatch(/line-clamp:\s*3/)
  })

  it('the stylesheets keep what hangs out of the header and the conversation readable under it; "As it is set up" has its room', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const read = (file: string) => readFileSync(join(here, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = (css: string, selector: string) => css.split('}').find((block) => block.split('{')[0].trim() === selector)?.split('{')[1] ?? ''
    const settings = read('settings.css')
    const chat = read('../../styles/agent.css')
    // A column of 152px: the words every select starts with are whole where two or three columns are at their narrowest.
    expect(rule(settings, '.agent__who')).toMatch(/grid-template-columns:\s*repeat\(auto-fit, minmax\(152px, 1fr\)\)/)
    // The note and the notice are as high as their words and leave two lines of the conversation in view:
    // never higher than the room between the header and the foot less those two lines; beyond that they scroll in themselves.
    for (const hangs of [rule(settings, '.agent__head-note'), rule(chat, '.agent__foot > .agent__notice')]) {
      expect(hangs).toMatch(/position:\s*absolute/)
      expect(hangs).toMatch(/max-height:[^;]*var\(--agent-room, 100vh\) - var\(--agent-two-lines\)/)
      expect(hangs).toMatch(/overflow-y:\s*auto/)
      expect(hangs).not.toMatch(/[^-]height:/)
    }
    expect(rule(chat, '.agent')).toMatch(/--agent-two-lines:\s*calc\(2 \* 1\.45 \* var\(--text-md\)\)/)
    // The conversation's head and foot are room inside the scrolling list, outside its content (the kit follows
    // the content's size), and the empty chat keeps the same room.
    expect(rule(chat, '.agent__log .k-msglist__scroll::before')).toMatch(/height:\s*var\(--agent-head, 0px\)/)
    expect(rule(chat, '.agent__log .k-msglist__scroll::after')).toMatch(/height:\s*var\(--agent-foot, 0px\)/)
    expect(rule(chat, '.agent__start > :first-child')).toMatch(/margin-top:\s*calc\(var\(--sp-4\) \+ var\(--agent-head, 0px\)\)/)
    expect(rule(chat, '.agent__start > :last-child')).toMatch(/margin-bottom:\s*calc\(var\(--sp-3\) \+ var\(--agent-foot, 0px\)\)/)
    // A place that is switched off has a solid line: a dashed one changes how a graphics card draws everything around it.
    expect(rule(settings, '.agent__pick .k-select:disabled')).toMatch(/border-color:\s*var\(--line\)/)
    expect(settings).not.toMatch(/dashed|dotted/)
    // "Jump to latest" stands above the notice.
    expect(rule(chat, '.agent__log .k-msglist__jump')).toMatch(/margin-bottom:\s*var\(--agent-jump, 0px\)/)
    // The notice's way out is in view whenever the notice is: where it scrolls in itself its row of buttons keeps
    // to its foot, on the panel's background, and only the words scroll.
    const way = rule(chat, '.agent__foot > .agent__notice > .agent__notice-actions')
    expect(way).toMatch(/position:\s*sticky/)
    expect(way).toMatch(/bottom:\s*0/)
    expect(way).toMatch(/background:\s*var\(--bg-panel\)/)
    // The empty chat's line keeps to the foot of its box, in view, where the things to ask are higher than the box.
    expect(rule(settings, '.agent__start-who')).toMatch(/position:\s*sticky/)
    expect(rule(settings, '.agent__start-who')).toMatch(/bottom:\s*0/)
    expect(rule(settings, '.agent__start-who')).toMatch(/background:\s*var\(--bg-panel\)/)
  })

  it('the lists stay while the server is asked again and through its answer: the same selects, none switched off, the choice kept', async () => {
    let answer: (list: AgentHarnessList) => void = () => {}
    vi.spyOn(agentApi, 'serverAnswers').mockResolvedValue('there')
    vi.spyOn(agentApi, 'harnesses').mockReturnValue(new Promise<AgentHarnessList>((resolve) => (answer = resolve)))
    showHeader()
    const first = standing()
    let asked: Promise<void> = Promise.resolve()
    await act(async () => {
      asked = agent.check(true)
      await Promise.resolve()
    })
    // The question is on its way, and a choice is made meanwhile.
    expect(state().refreshing).toBe(true)
    expect(state().harnesses.length).toBe(3)
    pick('model', 'Opus')
    pick('effort', 'High')
    expect([select('model')?.disabled, select('effort')?.disabled]).toEqual([false, false])
    expect([shown('model'), shown('effort')]).toEqual(['Opus', 'High'])
    standing().forEach((element, at) => expect(element, `in flight: ${at}`).toBe(first[at]))
    // The answer: the same agents, as the new objects a new answer is.
    await act(async () => {
      answer(structuredClone({ default: 'claude', harnesses: [CLAUDE, MINE, KIRO] }))
      await asked
    })
    expect(state().refreshing).toBe(false)
    expect(state().harnesses[0]).not.toBe(CLAUDE)
    expect([shown('agent'), shown('model'), shown('effort')]).toEqual(['Claude Code', 'Opus', 'High'])
    expect([select('model')?.disabled, select('effort')?.disabled]).toEqual([false, false])
    standing().forEach((element, at) => expect(element, `answered: ${at}`).toBe(first[at]))
    expect(answers()).toBe('What will answer: Claude Code · Opus · high effort')
  })

  it('what there is to know about the agent in use hangs from the header in a block of its own, after everything that is laid out', () => {
    agent.store.setState({ harnesses: [CLAUDE, signedOut], harnessChoice: 'kiro', configError: 'agent.json: it has a field this server does not know.' })
    showHeader()
    const head = host.querySelector('.agent__head')
    const note = head?.querySelector('[data-agent-note]')
    expect(note?.className).toBe('agent__head-note')
    expect(note?.querySelector('.k-status')?.textContent).toBe('Not signed in yet: run "kiro-cli login" in a terminal, then try again.')
    expect(note?.querySelector('[data-agent-add]')?.textContent).toBe('To add an agent of your own, or a model, edit agent.json in the workspace folder: docs/agent.md says how.')
    expect([...(note?.querySelectorAll('button') ?? [])].map((button) => button.textContent)).toEqual(['Put away'])
    // The last thing of the header: what is wrong with agent.json is said in the header's own lines, before it.
    expect(head?.lastElementChild).toBe(note)
    expect(note?.previousElementSibling?.textContent).toBe('agent.json: it has a field this server does not know.')
    // An agent with nothing to say of itself has no such block.
    act(() => agent.store.setState({ harnessChoice: 'claude' }))
    expect(host.querySelector('[data-agent-note]')).toBeNull()
  })

  it('an empty chat ends with the things to ask where the agent can answer; an agent that cannot says so last, under them, and takes none of them out', () => {
    // Basic has the empty chat's own list of things to ask; a view of AI factory may put its own under the box.
    const was = useUI.getState().appMode
    useUI.setState({ appMode: 'basic' })
    try {
      act(() => root.render(<Suggestions />))
      const start = host.querySelector('.agent__start')
      const ideas = start?.querySelector('.agent__ideas')
      expect(ideas).not.toBeNull()
      // Who answers is the header's to say: the things to ask are the last of the empty chat, whatever is chosen.
      expect(start?.lastElementChild).toBe(ideas)
      act(() => agent.store.setState({ modelChoices: { claude: 'opus' } }))
      expect(host.querySelector('[data-agent-who]')).toBeNull()
      expect(start?.lastElementChild).toBe(ideas)
      // An agent that cannot answer: its line comes under them. The stylesheet cuts a line that is too long: the whole of it for a resting pointer.
      act(() => agent.store.setState({ harnesses: [CLAUDE, signedOut], harnessChoice: 'kiro' }))
      const who = host.querySelector('[data-agent-who]')
      expect(start?.lastElementChild).toBe(who)
      expect(who?.previousElementSibling).toBe(ideas)
      expect(who?.getAttribute('title')).toBe('Kiro CLI cannot answer yet. Change the agent above.')
    } finally {
      useUI.setState({ appMode: was })
    }
  })

  it('why nothing can be sent is one hint of two lines at the most, the whole of it for a resting pointer', () => {
    act(() => root.render(<Composer diagram="checkout" working={false} blocked="Codex CLI is not installed, so nothing can be sent to it." />))
    const hint = host.querySelector('#agent-composer-hint')
    expect(hint?.textContent).toBe('Codex CLI is not installed, so nothing can be sent to it.')
    expect(hint?.getAttribute('title')).toBe('Codex CLI is not installed, so nothing can be sent to it.')
    expect(hint?.hasAttribute('data-agent-blocked')).toBe(true)
    act(() => root.render(<Composer diagram="checkout" working={false} blocked={null} />))
    expect(host.querySelector('#agent-composer-hint')?.textContent).toBe('Enter sends. Shift+Enter makes a new line.')
    expect(host.querySelector('#agent-composer-hint')?.hasAttribute('data-agent-blocked')).toBe(false)
    expect(host.querySelector('#agent-composer-hint')?.hasAttribute('title')).toBe(false)
  })
})

/**
 * The note of the agent in use and the notice of an agent that is not installed hang over the
 * conversation, and the conversation stays readable under them. In a DOM without layout the lengths are given by
 * hand; the real ones are measured in the running app.
 */
describe('what hangs over the conversation', () => {
  const codex: AgentHarness = { id: 'codex', name: 'Codex CLI', installed: false, note: 'Install Codex CLI.' }
  const signedOut: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true, note: 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.', signedOut: true }
  const untried: AgentHarness = { id: 'gemini', name: 'Gemini CLI', installed: true, note: 'Its recipe was never tried on this computer.' }
  const note = () => host.querySelector<HTMLElement>('[data-agent-note]')
  const putAway = () => [...(note()?.querySelectorAll('button') ?? [])].find((button) => button.textContent === 'Put away')
  const described = (which: string) => document.getElementById(select(which)?.getAttribute('aria-describedby') ?? '-')

  it('the note can be put away, and comes again when another agent that has one is chosen', () => {
    agent.store.setState({ harnesses: [CLAUDE, signedOut, untried], harnessChoice: 'kiro' })
    showHeader()
    const first = standing()
    expect(note()?.querySelector('.k-status')?.textContent).toBe(signedOut.note)
    act(() => putAway()?.click())
    expect(note()).toBeNull()
    // Nothing else of the header goes with it, and a choice of nothing else brings it back.
    standing().forEach((element, at) => expect(element, `put away: ${at}`).toBe(first[at]))
    expect(answers()).toBe('Kiro CLI cannot answer yet')
    act(() => agent.store.setState({ configError: 'agent.json: one mistake.' }))
    expect(note()).toBeNull()
    // Another agent that has a note shows its own; and the first agent's is there again after it.
    act(() => agent.store.setState({ harnessChoice: 'gemini' }))
    expect(note()?.querySelector('.k-status')?.textContent).toBe(untried.note)
    act(() => agent.store.setState({ harnessChoice: 'kiro' }))
    expect(note()?.querySelector('.k-status')?.textContent).toBe(signedOut.note)
    // Put away once more, then an agent with no note and back: it comes again too.
    act(() => putAway()?.click())
    act(() => agent.store.setState({ harnessChoice: 'claude' }))
    expect(note()).toBeNull()
    act(() => agent.store.setState({ harnessChoice: 'kiro' }))
    expect(note()).not.toBeNull()
  })

  it('a place that is switched off says why as its description, and so does the Agent select, where the keyboard stops before it', () => {
    agent.store.setState({ harnessChoice: 'kiro' })
    showHeader()
    const model = 'Kiro CLI offers no choice of model: it answers with the model it is set up with.'
    const effort = 'Kiro CLI offers no choice of effort: it answers with the effort it is set up with.'
    expect([described('model')?.textContent, described('effort')?.textContent]).toEqual([model, effort])
    expect(described('agent')?.textContent).toBe(`${model} ${effort}`)
    // The descriptions are the same elements for every agent, and say nothing where there is a choice.
    const elements = ['agent', 'model', 'effort'].map(described)
    // They are not drawn (a description is read from a hidden element all the same): what they say changes no pixel.
    expect(elements.every((element) => element !== null && element.hidden)).toBe(true)
    act(() => agent.store.setState({ harnessChoice: 'claude' }))
    expect(['agent', 'model', 'effort'].map(described)).toEqual(elements)
    expect(elements.map((element) => element?.textContent)).toEqual(['', '', ''])
    act(() => agent.store.setState({ harnessChoice: 'mine' }))
    expect(elements.map((element) => element?.textContent)).toEqual(['My agent offers no choice of effort: it answers with the effort it is set up with.', '', 'My agent offers no choice of effort: it answers with the effort it is set up with.'])
  })

  it('an agent that cannot answer is not said to answer: not by a place that is switched off, and not by the palette', () => {
    agent.store.setState({ harnesses: [CLAUDE, codex, signedOut], harnessChoice: 'codex' })
    showHeader()
    expect([told('model'), told('effort')]).toEqual(['Codex CLI offers no choice of model.', 'Codex CLI offers no choice of effort.'])
    expect(described('model')?.textContent).toBe('Codex CLI offers no choice of model.')
    expect(described('agent')?.textContent).toBe('Codex CLI offers no choice of model. Codex CLI offers no choice of effort.')
    act(() => chooseAgentSetting('model'))
    expect(toasts()).toEqual(['Codex CLI offers no choice of model.'])
    // Nobody is signed in to it: the same.
    act(() => agent.store.setState({ harnessChoice: 'kiro' }))
    expect(told('effort')).toBe('Kiro CLI offers no choice of effort.')
    act(() => chooseAgentSetting('effort'))
    expect(toasts()[1]).toBe('Kiro CLI offers no choice of effort.')
  })

  /**
   * A chat of numbers: a header 100px high, 200px between it and the foot, a conversation 1000px high in it,
   * and a hanging thing 150px high. The list scrolls as a browser's does (never past its end). `kit`: the list is
   * the kit's own, which follows its end. `inside`: so many px of the hanging thing's words are under its own fold.
   */
  function chat(hangs: 'notice' | 'note', { kit = false, inside = 0 }: { kit?: boolean; inside?: number } = {}) {
    let top = 0
    let own = 0
    const isHanging = (element: Element) => inside > 0 && element.matches('.agent__notice, .agent__head-note')
    const panel = () => host.querySelector<HTMLElement>('[data-agent-panel]')
    const px = (name: string) => parseFloat(panel()?.style.getPropertyValue(name) || '0')
    const isList = (element: Element) => element.matches('.k-msglist__scroll')
    const height = () => Math.max(200, 1000 + px('--agent-head') + px('--agent-foot'))
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const rect = (y: number, h: number) => ({ x: 0, y, top: y, bottom: y + h, left: 0, right: 300, width: 300, height: h, toJSON: () => ({}) })
      if (this.matches('.agent__head')) return rect(0, 100)
      if (this.matches('.agent__foot')) return rect(300, 100)
      if (this.matches('.agent__notice, .agent__head-note')) return rect(0, 150)
      return rect(0, 0)
    })
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return isList(this) ? 200 : isHanging(this) ? 100 : 0
    })
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      return isList(this) ? height() : isHanging(this) ? 100 + inside : 0
    })
    vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (this: Element) {
      return isList(this) ? Math.min(top, height() - 200) : isHanging(this) ? own : 0
    })
    vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (this: Element, value: number) {
      if (isList(this)) top = Math.max(0, Math.min(value, height() - 200))
      else if (isHanging(this)) own = Math.max(0, Math.min(value, inside))
    })
    const show = (there: boolean) =>
      act(() =>
        root.render(
          <section data-agent-panel="">
            {hangs === 'note' ? <AgentHeader diagram="checkout" started /> : <header className="agent__head" />}
            {kit ? (
              <MessageList className="agent__log" />
            ) : (
              <div className="k-msglist agent__log">
                <div className="k-msglist__scroll" tabIndex={0} />
              </div>
            )}
            <div className="agent__foot">{hangs === 'notice' && there && <HarnessMissing harness={codex} fallback={CLAUDE} />}</div>
          </section>,
        ),
      )
    const list = () => host.querySelector<HTMLElement>('.k-msglist__scroll')
    return {
      show,
      /** The lengths the stylesheets read from the panel, as they stand. */
      lengths: () => ({ room: px('--agent-room'), head: px('--agent-head'), foot: px('--agent-foot'), jump: px('--agent-jump'), top: list()?.scrollTop }),
      /** The person scrolls the list to a place (the scroll bar), or turns the wheel over an element. */
      scrollTo: (value: number) => {
        const element = list()
        if (!element) return
        element.scrollTop = value
        act(() => void element.dispatchEvent(new Event('scroll')))
      },
      wheel: (over: Element | null | undefined, deltaY: number) => act(() => void over?.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true }))),
      key: (key: string) => act(() => void list()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))),
      list,
    }
  }

  it('the notice comes and nothing of the conversation changes; the foot comes when the person scrolls on, and "Jump to latest" stands above the notice', () => {
    const room = chat('notice')
    room.show(false)
    room.scrollTo(800)
    room.show(true)
    // The moment of the choice: the list is where it was, and as long as it was. Only the room for the notice is known.
    expect(room.lengths()).toEqual({ room: 200, head: 0, foot: 0, jump: 0, top: 800 })
    // The wheel over the notice scrolls the conversation: on past its end, into a foot as high as the notice.
    room.wheel(host.querySelector('.agent__notice'), 40)
    expect(room.lengths()).toEqual({ room: 200, head: 0, foot: 150, jump: 150, top: 950 })
    // And back up: the list is scrolled, the foot stays while the notice hangs.
    room.wheel(host.querySelector('.agent__notice'), -300)
    expect(room.lengths()).toEqual({ room: 200, head: 0, foot: 150, jump: 150, top: 650 })
    // End on the list: its last line stands above the notice.
    room.key('End')
    room.scrollTo(950)
    expect(room.lengths().top).toBe(950)
  })

  it('the notice goes and nothing moves: what of the foot is in view stays until it is scrolled away', () => {
    const room = chat('notice')
    room.show(true)
    room.scrollTo(400)
    expect(room.lengths()).toEqual({ room: 200, head: 0, foot: 150, jump: 150, top: 400 })
    // Out of view, the foot goes with the notice: the list is as long as its conversation again.
    room.show(false)
    expect(room.lengths()).toEqual({ room: 200, head: 0, foot: 0, jump: 150, top: 400 })
    // The place of "Jump to latest" goes back with the person's next scroll, and the panel keeps no length.
    room.scrollTo(390)
    expect(room.lengths()).toEqual({ room: 0, head: 0, foot: 0, jump: 0, top: 390 })
    expect(host.querySelector<HTMLElement>('[data-agent-panel]')?.getAttribute('style') ?? '').toBe('')
    // Scrolled into the foot when the notice goes: the list stays where it is, to the pixel.
    room.show(true)
    room.key('End')
    expect(room.lengths()).toMatchObject({ foot: 150, top: 390 })
    // (The browser's own answer to the key: the list goes to its end, which is the foot's now.)
    room.scrollTo(950)
    expect(room.lengths()).toMatchObject({ foot: 150, top: 950 })
    room.show(false)
    expect(room.lengths()).toMatchObject({ foot: 150, top: 950 })
    // The person scrolls up by 60: as much of the foot goes; further up, all of it.
    room.scrollTo(890)
    expect(room.lengths()).toMatchObject({ foot: 90, top: 890 })
    room.scrollTo(500)
    expect(room.lengths()).toEqual({ room: 0, head: 0, foot: 0, jump: 0, top: 500 })
  })

  it('a list that follows its own end gets no foot: only the person\'s scroll brings it', () => {
    const room = chat('notice')
    room.show(false)
    room.scrollTo(800)
    room.show(true)
    // The list's own scroll to its end (its box changed size): a scroll that ends at the end.
    room.scrollTo(800)
    expect(room.lengths()).toEqual({ room: 200, head: 0, foot: 0, jump: 150, top: 800 })
    // The person scrolls away from the end: now the room is there, below what is in view.
    room.scrollTo(700)
    expect(room.lengths()).toEqual({ room: 200, head: 0, foot: 150, jump: 150, top: 700 })
  })

  it('the note comes and nothing of the conversation changes; the head comes with the person\'s scroll, and with a scroll of its own length', () => {
    agent.store.setState({ harnesses: [CLAUDE, signedOut], harnessChoice: 'claude' })
    const room = chat('note')
    room.show(true)
    room.scrollTo(300)
    act(() => agent.store.setState({ harnessChoice: 'kiro' }))
    expect(note()).not.toBeNull()
    expect(room.lengths()).toEqual({ room: 200, head: 0, foot: 0, jump: 0, top: 300 })
    // The wheel over the conversation: the head is there, and the list is as far from its first line as it was.
    room.wheel(room.list(), -10)
    expect(room.lengths()).toEqual({ room: 200, head: 150, foot: 0, jump: 0, top: 450 })
    // At the top the first line stands under the head, clear of the note.
    room.scrollTo(0)
    expect(room.lengths()).toMatchObject({ head: 150, top: 0 })
    // The note is put away: nothing moves; the head goes as it is scrolled out of view.
    act(() => putAway()?.click())
    expect(note()).toBeNull()
    expect(room.lengths()).toMatchObject({ head: 150, top: 0 })
    room.scrollTo(100)
    expect(room.lengths()).toMatchObject({ head: 50, top: 0 })
    room.scrollTo(400)
    expect(room.lengths()).toEqual({ room: 0, head: 0, foot: 0, jump: 0, top: 350 })
  })

  it('at the very top the head comes when the person asks for what is higher still, not when they scroll down', () => {
    agent.store.setState({ harnesses: [CLAUDE, signedOut], harnessChoice: 'kiro' })
    const room = chat('note')
    room.show(true)
    room.wheel(room.list(), 30)
    expect(room.lengths()).toMatchObject({ head: 0, top: 0 })
    room.key('Home')
    expect(room.lengths()).toMatchObject({ head: 150, top: 0 })
  })

  it('the first notch of the wheel upward under a fresh note moves the conversation: the kit\'s list is told its new place and does not go back to its end', () => {
    agent.store.setState({ harnesses: [CLAUDE, signedOut], harnessChoice: 'claude' })
    const room = chat('note', { kit: true })
    room.show(true)
    // The kit's list stands at its end and follows it; the note comes and nothing changes.
    expect(room.lengths().top).toBe(800)
    act(() => agent.store.setState({ harnessChoice: 'kiro' }))
    expect(room.lengths()).toEqual({ room: 200, head: 0, foot: 0, jump: 0, top: 800 })
    // One notch upward, shorter than the note is high: the head comes with a scroll of its own length,
    room.wheel(room.list(), -100)
    expect(room.lengths()).toMatchObject({ head: 150, top: 950 })
    // and the browser's own scroll of the notch stays. (The list remembered its place of before the head, saw a
    // scroll that was not upward of it, took it for its own following and went to its end again.)
    room.scrollTo(850)
    expect(room.lengths()).toMatchObject({ head: 150, top: 850 })
    expect(host.querySelector('.k-msglist__jump')?.textContent).toBe('Jump to latest')
    // The scroll bar instead of the wheel (the list hears of it before anything else does): the same.
    act(() => putAway()?.click())
    room.scrollTo(2000)
    expect(room.lengths()).toMatchObject({ head: 0, top: 800 })
    act(() => agent.store.setState({ harnessChoice: 'claude' }))
    act(() => agent.store.setState({ harnessChoice: 'kiro' }))
    room.scrollTo(740)
    expect(room.lengths()).toMatchObject({ head: 150, top: 890 })
    expect(host.querySelector('.k-msglist__jump')).not.toBeNull()
  })

  it('a notice that scrolls in itself takes the wheel as far as it goes that way and hands the rest on to the conversation', () => {
    const room = chat('notice', { inside: 50 })
    room.show(true)
    room.scrollTo(400)
    const notice = host.querySelector<HTMLElement>('.agent__notice')
    if (!notice) throw new Error('The notice is not there')
    /** The browser scrolls the notice in itself, and the notice tells of it. */
    const turned = (to: number) => {
      notice.scrollTop = to
      act(() => void notice.dispatchEvent(new Event('scroll')))
    }
    expect(room.lengths()).toMatchObject({ foot: 150, top: 400 })
    // 50px of its words are under its own fold. A wheel of 30 is all its own: the browser scrolls the notice.
    room.wheel(notice, 30)
    expect(room.lengths().top).toBe(400)
    turned(30)
    // Of the next 30, 20 are its own and 10 go on to the conversation.
    room.wheel(notice, 30)
    expect(room.lengths().top).toBe(410)
    turned(50)
    // At its own end the whole wheel is the conversation's.
    room.wheel(notice, 30)
    expect(room.lengths().top).toBe(440)
    // And back up: 50 its own, 30 the conversation's; at its own top, all of it.
    room.wheel(notice, -80)
    expect(room.lengths().top).toBe(410)
    turned(0)
    room.wheel(notice, -10)
    expect(room.lengths().top).toBe(400)
    // A browser may scroll the notice by a wheel before the wheel is heard: what the notice took is not counted twice.
    notice.scrollTop = 50
    room.wheel(notice, 60)
    expect(room.lengths().top).toBe(410)
    turned(50)
    notice.scrollTop = 0
    room.wheel(notice, -400)
    expect(room.lengths().top).toBe(60)
  })
})

describe('the commands that choose', () => {
  it('each opens the Agent tab and its select, the list showing', () => {
    useUI.setState({ sidePanel: 'design', showUI: false })
    showHeader()
    for (const which of ['agent', 'model', 'effort'] as const) {
      act(() => chooseAgentSetting(which))
      expect(useUI.getState().sidePanel).toBe('agent')
      expect(useUI.getState().showUI).toBe(true)
      expect(document.activeElement, which).toBe(select(which))
      expect(select(which)?.getAttribute('aria-expanded'), which).toBe('true')
      // Escape closes the list again.
      act(() => void select(which)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
      expect(select(which)?.getAttribute('aria-expanded'), which).toBe('false')
    }
  })

  it('where the agent in use offers no such choice, says so and goes to the agent\'s select', () => {
    agent.store.setState({ harnessChoice: 'kiro' })
    showHeader()
    act(() => chooseAgentSetting('model'))
    expect(toasts()).toEqual(['Kiro CLI offers no choice of model: it answers with the model it is set up with.'])
    expect(document.activeElement).toBe(select('agent'))
    expect(select('agent')?.getAttribute('aria-expanded')).toBe('false')
    act(() => chooseAgentSetting('effort'))
    expect(toasts()[1]).toBe('Kiro CLI offers no choice of effort: it answers with the effort it is set up with.')
  })

  it('waits for the server\'s list before it looks for the select', () => {
    agent.store.setState({ service: 'checking', harnesses: [] })
    showHeader()
    act(() => chooseAgentSetting('model'))
    // No list yet: the place of the model is switched off, and nobody is sent to it.
    expect(select('model')?.disabled).toBe(true)
    expect(select('model')?.getAttribute('aria-expanded')).toBe('false')
    expect(toasts()).toEqual([])
    act(() => agent.store.setState({ service: 'ready', harnesses: [CLAUDE] }))
    act(() => void vi.advanceTimersByTime(200))
    expect(document.activeElement).toBe(select('model'))
    expect(select('model')?.getAttribute('aria-expanded')).toBe('true')
  })

  it.each(['agent', 'model', 'effort'] as const)(
    'a tab that "choose the %s" brought forward is drawn before the next key is heard: its select has the keyboard then, the list showing, with no timer passed, and a try that still waits does not open a list that Esc closed',
    async (which) => {
      useUI.setState({ sidePanel: 'design' })
      const draw = nothingOnScreenYet()
      showHeader()
      // The side panel draws the tab as the key press that ran the command ends.
      await act(async () => {
        chooseAgentSetting(which)
        draw()
      })
      expect(document.activeElement).toBe(select(which))
      expect(select(which)?.getAttribute('aria-expanded')).toBe('true')
      act(() => void select(which)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
      act(() => void vi.advanceTimersByTime(50))
      expect(select(which)?.getAttribute('aria-expanded')).toBe('false')
    },
  )
})

describe('what answered, and who will', () => {
  it('each answer says what it was asked with', () => {
    let chat = beginTurn(emptyChat('c1', 'checkout'), 'Explain this', 500, 'Claude Code', 'Opus', 'High')
    chat = turnAccepted(chat, chat.turns[0].key, '1')
    chat = applyEvent(chat, { type: 'text', turn: '1', delta: 'It is a checkout.' }, 600)
    chat = applyEvent(chat, { type: 'done', turn: '1', ok: true, stopped: false }, 700)
    chat = beginTurn(chat, 'And now?', 900, 'Claude Code')
    chat = turnAccepted(chat, chat.turns[1].key, '2')
    act(() => root.render(<Conversation chat={chat} />))
    expect([...host.querySelectorAll('[data-agent-by]')].map((line) => line.textContent)).toEqual(['Claude Code · Opus · high effort', 'Claude Code, as it is set up'])
    // The line is part of the answer's row, above what the agent wrote.
    const first = host.querySelector('[data-agent-msg$=":agent"]')
    expect(first?.textContent).toContain('Claude Code · Opus · high effortIt is a checkout.')
  })

  it('an empty chat leaves who answers to the three selects of the header: it says nothing of Claude Code with a model and an effort chosen, nor of Kiro CLI', () => {
    agent.store.setState({ modelChoices: { claude: 'opus' }, effortChoices: { claude: 'high' } })
    act(() =>
      root.render(
        <section data-agent-panel="">
          <AgentHeader diagram="checkout" started={false} />
          <Suggestions />
        </section>,
      ),
    )
    const emptyChat = () => host.querySelector('.agent__start')?.textContent ?? ''
    expect(emptyChat()).toContain('Build with an agent')
    expect([shown('agent'), shown('model'), shown('effort')]).toEqual(['Claude Code', 'Opus', 'High'])
    expect(host.querySelector('[data-agent-who]')).toBeNull()
    expect(emptyChat()).not.toMatch(/Claude Code|Opus|will answer/)
    act(() => agent.store.setState({ harnessChoice: 'kiro' }))
    expect(shown('agent')).toBe('Kiro CLI')
    expect(host.querySelector('[data-agent-who]')).toBeNull()
    expect(emptyChat()).not.toMatch(/Kiro CLI|will answer/)
  })

  it('where the agent is not installed, the sentence stays and names the file that adds one, with the document', () => {
    const codex: AgentHarness = { id: 'codex', name: 'Codex CLI', installed: false, note: 'Install Codex CLI (npm install -g @openai/codex), then run "codex login".' }
    act(() => root.render(<HarnessMissing harness={codex} fallback={CLAUDE} />))
    expect(host.textContent).toContain('Codex CLI is not installed on this computer. Install Codex CLI (npm install -g @openai/codex), then run "codex login".')
    const more = host.querySelector('[data-agent-add]')
    expect(more?.textContent).toBe('To add an agent of your own, or a model, edit agent.json in the workspace folder: docs/agent.md says how.')
    expect(more?.querySelector('a')?.getAttribute('href')).toBe('/api/agent/docs')
    expect([...host.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Use Claude Code', 'Check again'])
  })

  it('where nobody is signed in to the agent, its sentence stays in the header and the file is named under it', () => {
    const kiro: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true, note: 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.' }
    agent.store.setState({ harnesses: [CLAUDE, kiro], harnessChoice: 'kiro' })
    showHeader()
    expect(host.querySelector('.agent__head')?.textContent).toContain('Not signed in yet: run "kiro-cli login" in a terminal, then try again.')
    expect(host.querySelector('[data-agent-add]')?.textContent).toBe('To add an agent of your own, or a model, edit agent.json in the workspace folder: docs/agent.md says how.')
    // An agent with nothing to say of itself has no such line.
    act(() => agent.store.setState({ harnessChoice: 'claude' }))
    expect(host.querySelector('[data-agent-add]')).toBeNull()
  })

  it('an agent that is not installed is not said to answer: the header and the empty chat say so in a few words, and why is said once', () => {
    const codex: AgentHarness = { id: 'codex', name: 'Codex CLI', installed: false, note: 'Install Codex CLI.' }
    agent.store.setState({ harnesses: [CLAUDE, codex], harnessChoice: 'codex' })
    showHeader()
    expect(answers()).toBe('Codex CLI cannot answer yet')
    // Nothing to choose for it: the places of its model and its effort stand there, switched off.
    expect([select('model')?.disabled, select('effort')?.disabled]).toEqual([true, true])
    act(() => root.render(<Suggestions />))
    expect(host.querySelector('[data-agent-who]')?.textContent).toBe('Codex CLI cannot answer yet. Change the agent above.')
    // The sentence that says why is the notice's alone (above): neither the header nor the empty chat repeats it.
    act(() =>
      root.render(
        <section data-agent-panel="">
          <AgentHeader diagram="checkout" started={false} />
          <Suggestions />
          <HarnessMissing harness={codex} fallback={CLAUDE} />
        </section>,
      ),
    )
    expect(host.textContent?.split('not installed').length).toBe(2)
  })

  it('an agent that nobody is signed in to is not said to answer either; one with a note of another kind is', () => {
    const note = 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.'
    const kiro: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true, note, signedOut: true }
    const codex: AgentHarness = { id: 'codex', name: 'Codex CLI', installed: true, note: 'This recipe was written from the documentation and has not been tried on a real installation.' }
    agent.store.setState({ harnesses: [CLAUDE, kiro, codex], harnessChoice: 'kiro' })
    act(() =>
      root.render(
        <section data-agent-panel="">
          <AgentHeader diagram="checkout" started={false} />
          <Suggestions />
        </section>,
      ),
    )
    expect(answers()).toBe('Kiro CLI cannot answer yet')
    expect(host.querySelector('[data-agent-who]')?.textContent).toBe('Kiro CLI cannot answer yet. Change the agent above.')
    expect(host.textContent).not.toContain('will answer')
    // Why, and what to do, once: the server's own sentence, in the header.
    expect(host.textContent?.split('signed in').length).toBe(2)
    expect(host.querySelector('.agent__head')?.textContent).toContain(note)
    // A recipe that was never tried says so and may well answer: the header says that it will, and the empty chat's line goes.
    act(() => agent.store.setState({ harnessChoice: 'codex' }))
    expect(answers()).toBe('What will answer: Codex CLI, as it is set up')
    expect(host.querySelector('[data-agent-who]')).toBeNull()
  })
})

describe('the button after the words of an agent that cannot answer yet', () => {
  /** Not on this computer, with a command that installs it and one that signs in. */
  const FAR: AgentHarness = { id: 'far', name: 'Far agent', installed: false, note: 'Install Far agent, then sign in to it.', terminalLines: { install: 'fetch-agent --get faraway', login: 'faraway hello' } }
  /** On this computer with nobody signed in, and a command that signs in. */
  const SIGNED_OUT: AgentHarness = { id: 'signed-out', name: 'Signed-out agent', installed: true, signedOut: true, note: 'Nobody is signed in to it.', terminalLines: { login: 'faraway hello' } }
  /** Not on this computer, and no command installs it. */
  const AWAY: AgentHarness = { id: 'away', name: 'Agent that is away', installed: false, terminalLines: { login: 'away hello' } }
  const button = () => words()?.querySelector<HTMLButtonElement>('button') ?? null
  const use = (id: string) => act(() => agent.store.setState({ harnessChoice: id }))
  const box = () => host.querySelector<HTMLElement>('[data-agent-message]')
  /** The header over the message box, with Settings in the page as the app has it. */
  const showChat = () =>
    act(() =>
      root.render(
        <>
          <section data-agent-panel="">
            <AgentHeader diagram="checkout" started={false} />
            <Composer diagram="checkout" working={false} blocked={null} />
          </section>
          <SettingsDialog />
        </>,
      ),
    )

  beforeEach(() => agent.store.setState({ harnesses: [CLAUDE, FAR, SIGNED_OUT, AWAY], harnessChoice: 'far' }))

  afterEach(() => {
    act(() => useUI.getState().openDialog(null))
    forgetAskedPart()
  })

  it('stands after the words of an agent that is not installed and has a command that installs it, and of one that nobody is signed in to and has a command that signs in', () => {
    showHeader()
    for (const name of ['Far agent', 'Signed-out agent']) {
      use(name === 'Far agent' ? 'far' : 'signed-out')
      expect(answers()).toBe(`${name} cannot answer yet${SET_IT_UP}`)
      expect(button()?.textContent).toBe(SET_IT_UP)
      expect(button()?.type).toBe('button')
      expect(words()?.lastElementChild).toBe(button())
    }
  })

  it('is not there for an agent that can answer, for one that has no command to run, or before the server has listed its agents: the header is what it is without it', () => {
    showHeader()
    const head = () => host.querySelector('.agent__head')?.innerHTML
    use('claude')
    expect(words()?.outerHTML).toBe('<p class="agent__answers" data-agent-answers="" title="Claude Code, as it is set up"><span class="agent__sr">What will answer: </span>Claude Code, as it is set up</p>')
    use('away')
    expect(words()?.outerHTML).toBe('<p class="agent__answers" data-agent-answers="" title="Agent that is away cannot answer yet">Agent that is away cannot answer yet</p>')
    // The same agent with no line of its own at all: not one element differs.
    const withALine = head()
    act(() => agent.store.setState({ harnesses: [CLAUDE, { ...AWAY, terminalLines: undefined }] }))
    expect(head()).toBe(withALine)
    act(() => agent.store.setState({ harnesses: [CLAUDE, FAR], harnessChoice: 'far', service: 'checking' }))
    expect(words()?.outerHTML).toBe('<p class="agent__answers" data-agent-answers="" title="Far agent cannot answer yet">Far agent cannot answer yet</p>')
  })

  it('a press opens Settings asked for the part Connections, and asks the server nothing', () => {
    const check = vi.spyOn(agent, 'check')
    const list = vi.spyOn(agentApi, 'harnesses')
    showHeader()
    act(() => button()?.click())
    expect(useUI.getState().dialog).toBe('settings')
    expect(askedPart()).toBe(CONNECTIONS_PART_ID)
    expect([check.mock.calls, list.mock.calls]).toEqual([[], []])
  })

  it('the line of words is one element, a child of the header, through every choice', () => {
    showHeader()
    const line = words()
    for (const id of ['claude', 'signed-out', 'away', 'far', 'kiro', 'far']) {
      use(id)
      expect(words(), id).toBe(line)
    }
    expect(line?.parentElement?.className).toBe('agent__head')
    expect(line?.className).toBe('agent__answers')
    expect(host.querySelectorAll('[data-agent-answers]')).toHaveLength(1)
  })

  it('when Settings closes and the agent still cannot answer, the keyboard is back on the button', () => {
    showChat()
    button()?.focus()
    act(() => button()?.click())
    expect(document.querySelector('.k-dialog')?.contains(document.activeElement)).toBe(true)
    act(() => useUI.getState().openDialog(null))
    act(() => void vi.runOnlyPendingTimers())
    expect(document.activeElement).toBe(button())
  })

  it('when Settings closes and the agent answers by then, the button is gone and the keyboard is in the message box', () => {
    showChat()
    button()?.focus()
    act(() => button()?.click())
    act(() => agent.store.setState({ harnesses: [CLAUDE, { id: FAR.id, name: FAR.name, installed: true }] }))
    expect([button(), answers()]).toEqual([null, 'What will answer: Far agent, as it is set up'])
    act(() => useUI.getState().openDialog(null))
    act(() => void vi.runOnlyPendingTimers())
    expect(box()).not.toBeNull()
    expect(document.activeElement).toBe(box())
  })

  it('Settings opened another way leaves the keyboard where it puts it: the message box takes it only after the button was pressed', () => {
    showChat()
    act(() => agent.store.setState({ harnessChoice: 'claude' }))
    act(() => useUI.getState().openDialog('settings'))
    act(() => useUI.getState().openDialog(null))
    act(() => void vi.runOnlyPendingTimers())
    expect(document.activeElement).not.toBe(box())
  })

  it('a pointer that rests on the button is told where it leads, and nothing else; one that rests on the words is told the words whole', () => {
    showHeader()
    const over = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(over, 'pointerType', { value: 'mouse' })
    act(() => void button()?.dispatchEvent(over))
    act(() => void vi.advanceTimersByTime(600))
    const bubble = document.querySelector('[role="tooltip"]')
    expect(bubble?.textContent).toBe(SET_IT_UP_DOES)
    // The sentence is the description of the button for a screen reader.
    expect(button()?.getAttribute('aria-describedby')).toBe(bubble?.id)
    expect(button()?.closest('[title]')).toBeNull()
    const said = words()?.querySelector('[title]')
    expect([said?.getAttribute('title'), said?.textContent]).toEqual(['Far agent cannot answer yet', 'Far agent cannot answer yet'])
  })

  it('the stylesheet keeps the button whole and on the line of the words: the words give way with an ellipsis, and the ring of the keyboard is drawn inside the button', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'settings.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = (selector: string) => css.split('}').find((block) => block.split('{')[0].trim() === selector)?.split('{')[1] ?? ''
    // The words stand on the line as one box that is never wider than the line less the room of the button.
    expect(rule('.agent__cannot')).toMatch(/display:\s*inline-block/)
    expect(rule('.agent__cannot')).toMatch(/max-width:\s*calc\(100% - [\d.]+em\)/)
    expect(rule('.agent__cannot')).toMatch(/overflow:\s*hidden/)
    expect(rule('.agent__cannot')).toMatch(/text-overflow:\s*ellipsis/)
    // The button is a word of the line: no height, no border and no padding above or below make the line higher.
    expect(rule('.agent__set-up')).not.toMatch(/(?<![-\w])(height|position|display)\s*:/)
    expect(rule('.agent__set-up')).toMatch(/padding:\s*0 /)
    expect(rule('.agent__set-up')).toMatch(/border:\s*0/)
    expect(rule('.agent__set-up')).toMatch(/--focus-ring:\s*inset /)
    // Two rules, and no other names the button or the words in front of it.
    expect(css.split('}').filter((block) => /agent__(cannot|set-up)/.test(block.split('{')[0]))).toHaveLength(2)
  })
})
