// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { linesFor } from '../../../server/agent/nine'
import { agentApi, parseHarnessList } from '../../remote/agent'
import type { AgentHarness, AgentHarnessList } from '../../remote/agent'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { agent } from '../agent/agent'
import { AgentHeader } from '../agent/AgentHeader'
import { COPIED } from '../kit/useCopy'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import type { AgentService } from '../agent/store'
import { TRY_AGAIN, TRY_CANCEL, TRY_IT } from '../voice/hearing/words'
import { AGENT_STYLE_PART_ID } from './agentStyleWords'
import { AGENT_VOICE_PART_ID } from './agentVoiceWords'
import { OPEN_CONNECTIONS, settingsCommands } from './commands'
import { CONNECTIONS_TITLE, copyLineName, LOOK, LOOK_AGAIN, LOOKING, LOOKING_FOR_AGENTS, NO_AGENT_LISTED, NO_LIST, NO_SERVER_HERE, RUN_THESE } from './connectionsWords'
import { TRY_WHAT } from './connectionsWords'
import { allAtDefaults, resetAll, SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'

/**
 * The part "Connections" as Settings draws it: where it stands, that it asks the server nothing by itself, what
 * it says by what a look found, its three lists, and that they and the chat's header are one choice.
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
const KIRO: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: false, note: 'Install it from kiro.dev, then look again.' }
const SEVERAL: AgentHarnessList = { default: 'claude', harnesses: [CLAUDE, MINE, KIRO] }

let page: { host: HTMLDivElement; root: Root }

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${CONNECTIONS_TITLE}"]`)!
const rowNames = () => [...part().querySelectorAll('.settings__flag-row .k-field__label')].map((label) => label.textContent)
const lists = () => [...part().querySelectorAll<HTMLButtonElement>('.k-select')]
const chosen = () => lists().map((list) => list.querySelector('.k-select__value')?.textContent)
const hints = () => [...part().querySelectorAll('.k-field__hint')].map((hint) => hint.textContent)
/** The lines of the part under its first: what a look found where the lists do not say it, then the server's note of the agent in use. */
const lines = () => [...part().querySelectorAll('.settings__flag-whose')].slice(1).map((line) => line.textContent)
/** Every piece of words that the part shows, top to bottom. */
const words = () => [...part().querySelectorAll('*')].filter((one) => one.childElementCount === 0 && one.textContent !== '').map((one) => one.textContent)
const button = () => part().querySelector<HTMLButtonElement>('button.settings__flag-reset')!
const press = (el: HTMLElement): void => act(() => el.click())
const offered = () => [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
/** What the chat's header shows in one of its three lists. */
const inHeader = (which: string) => document.querySelector(`[data-agent-setting="${which}"] .k-select__value`)?.textContent

/** Picks a choice of a row: 0 is "Agent", 1 is "Model", 2 is "Effort". */
function pick(row: number, name: string): void {
  press(lists()[row])
  press(offered().find((one) => (one.querySelector('.k-menu__label') ?? one).textContent === name)!)
}

/** What the chat knows of its server, as a look left it. */
function found(service: AgentService, list: AgentHarnessList = { default: '', harnesses: [] }): void {
  act(() => agent.store.setState({ service, refreshing: false, serviceError: service === 'failed' ? 'The server answered 500.' : null, harnesses: list.harnesses, defaultHarness: list.default || null }))
}

/** The server's two answers to a look, for a test to count and to hold back. */
function server(list: AgentHarnessList = SEVERAL) {
  const there = vi.spyOn(agentApi, 'serverAnswers').mockResolvedValue('there')
  const asked = vi.spyOn(agentApi, 'harnesses').mockResolvedValue(list)
  return { there, asked }
}

/** The look that a press began, to its end. */
const looked = (): Promise<void> => act(async () => void (await agent.check()))

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the other parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  agent.store.setState({ service: 'unknown', refreshing: false, serviceError: null, harnesses: [], defaultHarness: null, harnessChoice: null, modelChoices: {}, effortChoices: {}, configError: null })
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() =>
    page.root.render(
      <>
        <SettingsDialog />
        <AgentHeader diagram="checkout" started={false} />
      </>,
    ),
  )
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Connections" of Settings', () => {
  it('stands fourteenth, before the agent\'s voice and the agent\'s style guide, under its heading and the one line "What answers in the chat."', () => {
    expect(SETTINGS_PARTS.map((one) => one.title).indexOf(CONNECTIONS_TITLE)).toBe(13)
    expect(SETTINGS_PARTS.map((one) => one.id).slice(13)).toEqual(['connections', 'appHears', AGENT_VOICE_PART_ID, AGENT_STYLE_PART_ID])
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Connections')
    expect(part().querySelector('.settings__flag-whose')?.textContent).toBe('What answers in the chat.')
  })

  it('asks the server nothing as Settings opens, and offers the look as its one button', () => {
    const { there, asked } = server()
    expect(there).not.toHaveBeenCalled()
    expect(asked).not.toHaveBeenCalled()
    expect(agent.store.getState().service).toBe('unknown')
    expect(rowNames()).toEqual([])
    expect([...part().querySelectorAll('button')].map((one) => one.textContent)).toEqual([LOOK])
  })

  it('before the first look the part is its heading, its one line and the button "Look for agents"', () => {
    expect(words()).toEqual(['Connections', 'What answers in the chat.', 'Look for agents'])
  })

  it.each<[string, () => void, string[]]>([
    ['before a look', () => found('unknown'), []],
    ['while it looks for the first time', () => found('checking'), ['Looking for agents…']],
    ['with no server behind the page', () => found('absent'), [NO_SERVER_HERE]],
    ['while the chat waits for its server', () => found('unanswered'), ['Waiting for Superglass.']],
    ['with a server that gave no list', () => found('failed'), ['The server did not list its agents. The chat says why.']],
    ['with a server that lists no agent', () => found('ready'), ['The server lists no agent.']],
    ['with an agent that cannot answer yet', () => found('ready', { default: 'kiro', harnesses: [KIRO] }), ['Kiro CLI cannot answer yet', 'Install it from kiro.dev, then look again.']],
    ['with an agent that answers', () => found('ready', SEVERAL), []],
    ['with an agent that answers and a note of the server about it', () => found('ready', { default: 'mine', harnesses: [{ ...MINE, note: 'It reads files and changes none.' }] }), ['It reads files and changes none.']],
  ])('says a line under its first only where the lists do not say it: %s', (_when, look, said) => {
    look()
    expect(lines()).toEqual(said)
  })

  it('makes the look of the chat\'s own door at a press: the button stays the element it was, greyed and saying "Looking", and then the three rows stand', async () => {
    const { asked } = server()
    const pressed = button()
    press(pressed)
    expect(lines()).toEqual([LOOKING_FOR_AGENTS])
    expect([button(), button().textContent, button().getAttribute('aria-disabled'), button().disabled]).toEqual([pressed, LOOKING, 'true', false])
    // A second press while the server is asked asks nothing more.
    press(pressed)
    await looked()
    expect(asked.mock.calls).toEqual([[false]])
    expect(rowNames()).toEqual(['Agent', 'Model', 'Effort'])
    expect(chosen()).toEqual(['Claude Code', 'As it is set up', 'As it is set up'])
    expect(lines()).toEqual([])
    expect([button(), button().textContent, button().getAttribute('aria-disabled')]).toEqual([pressed, LOOK_AGAIN, null])
  })

  it('says what will answer to a screen reader as a look ends with an agent that answers, in a line of the page that is not drawn', async () => {
    server()
    const heard = () => part().querySelector('[role="status"]')
    const line = heard()
    press(button())
    expect([heard(), line?.textContent, line?.className]).toEqual([line, 'Looking for agents…', 'settings__flag-whose'])
    await looked()
    expect([heard(), line?.textContent, line?.className]).toEqual([line, 'Claude Code, as it is set up', 'chrome-sr-only'])
    expect(lines()).toEqual([])
  })

  it('looks again as the chat\'s "Check again" does: the server is asked to look and not to answer from memory', async () => {
    const { asked } = server()
    found('ready', SEVERAL)
    press(button())
    expect(button().textContent).toBe(LOOKING)
    expect(rowNames()).toEqual(['Agent', 'Model', 'Effort'])
    await looked()
    expect(asked.mock.calls).toEqual([[true]])
    expect(button().textContent).toBe(LOOK_AGAIN)
  })

  it('offers the header\'s own lists: each agent with what is known of it, and "As it is set up" before the agent\'s models and efforts', () => {
    found('ready', SEVERAL)
    press(lists()[0])
    expect(offered().map((one) => one.textContent)).toEqual(['Claude CodeInstalled, version 2.1.330, the default', 'My agentInstalled', 'Kiro CLINot installed'])
    press(offered()[0])
    press(lists()[1])
    expect(offered().map((one) => one.textContent)).toEqual(['As it is set upThe model Claude Code is set up with', 'Fable', 'Opus'])
    press(offered()[0])
    press(lists()[2])
    expect(offered().map((one) => one.textContent)).toEqual(['As it is set upThe effort Claude Code is set up with', 'High', 'Extra highxhigh'])
  })

  it('is one choice with the chat\'s header: what is picked here stands there, and what is picked there stands here', () => {
    found('ready', SEVERAL)
    pick(1, 'Opus')
    pick(2, 'High')
    expect(agent.store.getState().modelChoices).toEqual({ claude: 'opus' })
    expect([inHeader('agent'), inHeader('model'), inHeader('effort')]).toEqual(['Claude Code', 'Opus', 'High'])
    expect(lines()).toEqual([])
    expect(document.querySelector('[data-agent-answers]')?.textContent).toBe('What will answer: Claude Code · Opus · high effort')
    pick(0, 'My agent')
    expect(inHeader('agent')).toBe('My agent')
    expect(chosen()).toEqual(['My agent', 'As it is set up', 'Its own'])
    expect(lines()).toEqual([])
  })

  it('greys the list of an agent that offers no such choice, and says why under it in the header\'s sentence', () => {
    found('ready', SEVERAL)
    pick(0, 'My agent')
    expect(lists().map((list) => list.disabled)).toEqual([false, false, true])
    expect(hints()).toEqual(['My agent offers no choice of effort: it answers with the effort it is set up with.'])
  })

  it('says of an agent that cannot answer that it cannot, in the header\'s words, and then the server\'s own note of it', () => {
    found('ready', SEVERAL)
    pick(0, 'Kiro CLI')
    expect(chosen()).toEqual(['Kiro CLI', 'Its own', 'Its own'])
    expect(lines()).toEqual(['Kiro CLI cannot answer yet', 'Install it from kiro.dev, then look again.'])
    expect(hints()).toEqual(['Kiro CLI offers no choice of model.', 'Kiro CLI offers no choice of effort.'])
  })

  it('lays the server\'s words in as text: a tag in an agent\'s name and note makes no element, and the two lines say them to the letter', () => {
    const tagged: AgentHarness = { id: 'tagged', name: 'Agent <img src=x>', installed: false, note: 'See <img src=x> for <u>how</u>.' }
    found('ready', { default: 'tagged', harnesses: [tagged] })
    expect(part().querySelector('img, u')).toBeNull()
    expect(chosen()[0]).toBe('Agent <img src=x>')
    expect(lines()).toEqual(['Agent <img src=x> cannot answer yet', 'See <img src=x> for <u>how</u>.'])
  })

  it('shows one agent as it shows several: the three rows, its list of one', () => {
    found('ready', { default: 'mine', harnesses: [MINE] })
    expect(chosen()).toEqual(['My agent', 'As it is set up', 'Its own'])
    press(lists()[0])
    expect(offered().map((one) => one.textContent)).toEqual(['My agentInstalled, the default'])
  })

  it('says "No agent" in all three where the server lists none, the last two greyed', () => {
    found('ready')
    expect(chosen()).toEqual(['No agent', 'No agent', 'No agent'])
    expect(lists().map((list) => list.disabled)).toEqual([false, true, true])
    expect(lines()).toEqual([NO_AGENT_LISTED])
  })

  it('says where no server is behind the page, in the chat\'s own words for it, and keeps the button', () => {
    found('absent')
    expect(NO_SERVER_HERE).toMatch(/ server is not running\. The chat says how to start it\.$/)
    expect(lines()).toEqual([NO_SERVER_HERE])
    expect(rowNames()).toEqual([])
    expect(button().textContent).toBe(LOOK_AGAIN)
  })

  it('says that the server gave no list where it is older than the app, or failed', () => {
    for (const service of ['unavailable', 'failed'] as const) {
      found(service)
      expect(lines()).toEqual([NO_LIST])
      expect(rowNames()).toEqual([])
    }
  })

  it('is at its defaults to the dialog\'s foot whatever is chosen, and "Reset this tab to defaults" leaves the three choices', () => {
    found('ready', SEVERAL)
    pick(0, 'My agent')
    pick(1, 'Small')
    expect(allAtDefaults()).toBe(true)
    act(() => resetAll())
    expect([agent.store.getState().harnessChoice, agent.store.getState().modelChoices]).toEqual(['mine', { mine: 'small' }])
  })
})

describe('the lines to run in a terminal, under an agent that cannot answer yet', () => {
  // Made-up lines of a made-up agent: the lines of a real one stand where the server declares them.
  const INSTALL = 'fetch-agent --get faraway'
  const LOGIN = 'faraway hello'
  const FAR: AgentHarness = { id: 'far', name: 'Far agent', installed: false, note: 'Install Far agent, then sign in to it.', terminalLines: { install: INSTALL, login: LOGIN } }
  const SIGNED_OUT: AgentHarness = { ...FAR, installed: true, signedOut: true, note: 'Nobody is signed in to Far agent.' }
  const only = (one: AgentHarness): AgentHarnessList => ({ default: one.id, harnesses: [one] })

  const copyLines = () => [...part().querySelectorAll<HTMLElement>('.k-copyline')]
  const drawn = () => copyLines().map((line) => line.querySelector('code')?.textContent)
  const copies = () => copyLines().map((line) => line.querySelector('button')!)
  const named = () => copies().map((one) => one.getAttribute('aria-label'))
  /** A press on a button that copies, to the end of what the clipboard answers. */
  const pressed = async (one: HTMLElement): Promise<void> => {
    await act(async () => {
      one.click()
      for (let i = 0; i < 5; i++) await Promise.resolve()
    })
  }
  let taken: string[]

  beforeEach(() => {
    taken = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => Promise.resolve(void taken.push(text)) } })
  })

  it('stand between the server\'s note and the button, under one sentence that names the button: the line that installs it, then the line that signs in', () => {
    found('ready', only(FAR))
    expect(RUN_THESE).toBe(`The server lists these. Run them in a terminal on this computer, then press "${LOOK_AGAIN}":`)
    expect(lines()).toEqual(['Far agent cannot answer yet', 'Install Far agent, then sign in to it.', RUN_THESE])
    expect(drawn()).toEqual([INSTALL, LOGIN])
    expect(named()).toEqual(['Copy: fetch-agent --get faraway', 'Copy: faraway hello'])
    const sentence = [...part().querySelectorAll('.settings__flag-whose')].at(-1)!
    expect([sentence.previousElementSibling?.textContent, sentence.nextElementSibling, copyLines()[0].nextElementSibling, copyLines()[1].nextElementSibling]).toEqual([FAR.note, copyLines()[0], copyLines()[1], button()])
  })

  it('are the line that signs in alone, under an agent that is installed with nobody signed in', () => {
    found('ready', only(SIGNED_OUT))
    expect(lines()).toEqual(['Far agent cannot answer yet', 'Nobody is signed in to Far agent.', RUN_THESE])
    expect(drawn()).toEqual([LOGIN])
    expect(named()).toEqual([copyLineName(LOGIN)])
  })

  it('are both lines of Gemini CLI as the server\'s list says them, while it is not installed; once it is, none, and the note that nobody tried it stands', () => {
    const how = linesFor({ id: 'gemini', program: 'gemini' })
    const listed = { id: 'gemini', name: 'Gemini CLI', installed: false, note: 'Install Gemini CLI, then sign in to it.', untested: true, how }
    const notTried = 'Nobody has run Gemini CLI with this app yet.'
    found('ready', parseHarnessList({ default: 'gemini', harnesses: [listed] }))
    expect(lines()).toEqual(['Gemini CLI cannot answer yet', listed.note, RUN_THESE])
    expect(drawn()).toEqual([how.install, how.login])
    expect(named()).toEqual(drawn().map((line) => copyLineName(line ?? '')))
    found('ready', parseHarnessList({ default: 'gemini', harnesses: [{ ...listed, installed: true, note: notTried }] }))
    expect([copyLines(), lines()]).toEqual([[], [notTried]])
  })

  it('go to the clipboard to the letter as they are drawn, each by its own button, which then says "Copied"', async () => {
    found('ready', only(FAR))
    for (const at of [0, 1]) {
      const one = copies()[at]
      await pressed(one)
      expect([copies()[at], named()[at]]).toEqual([one, COPIED])
    }
    expect(taken).toEqual(drawn())
    expect(taken).toEqual([INSTALL, LOGIN])
  })

  it('are laid in as text: a line that holds a tag makes no element, and the clipboard gets it to the letter', async () => {
    const tagged = '<img src=x onerror=alert(1)> && <u>faraway</u>'
    found('ready', only({ ...FAR, terminalLines: { install: tagged } }))
    expect(part().querySelector('img, u')).toBeNull()
    expect(drawn()).toEqual([tagged])
    await pressed(copies()[0])
    expect(taken).toEqual([tagged])
  })

  it.each<[string, AgentService, AgentHarness, AgentHarness]>([
    ['an agent that can answer', 'ready', { ...MINE, terminalLines: { install: INSTALL, login: LOGIN } }, MINE],
    ['an agent of which the server lists no line', 'ready', { ...KIRO }, KIRO],
    ['an agent that is not installed and has no line that installs it', 'ready', { ...KIRO, terminalLines: { login: LOGIN } }, KIRO],
    ['an agent that is signed out and has no line that signs in', 'ready', { ...SIGNED_OUT, terminalLines: { install: INSTALL } }, { ...SIGNED_OUT, terminalLines: undefined }],
    ['a list that stands before the first look', 'unknown', FAR, { ...FAR, terminalLines: undefined }],
  ])('add no element to the part for %s', (_what, service, withLines, without) => {
    found(service, only(without))
    const before = part().innerHTML
    found(service, only(withLines))
    expect(copyLines()).toEqual([])
    expect(lines()).not.toContain(RUN_THESE)
    expect(part().innerHTML).toBe(before)
  })

  it('are gone once a look finds that the agent answers, and the button is the element it was, so that it keeps the keyboard', async () => {
    const { asked } = server(only({ id: 'far', name: 'Far agent', installed: true, terminalLines: { install: INSTALL, login: LOGIN } }))
    found('ready', only(FAR))
    const again = button()
    press(again)
    expect(drawn()).toEqual([INSTALL, LOGIN])
    await looked()
    expect(asked.mock.calls).toEqual([[true]])
    expect([copyLines(), lines()]).toEqual([[], []])
    expect([button(), button().textContent]).toEqual([again, LOOK_AGAIN])
  })
})

describe('"Try it" beside the list of agents', () => {
  /** A made-up agent that is not the first of the list: a trial is asked for the agent in use, by its id. */
  const LISTED: AgentHarnessList = { ...SEVERAL, trial: true }
  const mark = (...numbers: number[]): string => String.fromCodePoint(...numbers)

  interface Post {
    input: string
    init: RequestInit | undefined
  }
  let posts: Post[]

  const tryButton = () => part().querySelector<HTMLButtonElement>('button.settings__try')
  const region = () => part().querySelector<HTMLElement>('.settings__tried')
  /** What the region of the answer says, line by line. */
  const tried = () => [...(region()?.querySelectorAll('p') ?? [])].map((line) => line.textContent)
  /** The timers of the row run on by `ms`, with everything that waits on an answer. */
  const runOn = (ms = 1): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

  /** The stand-in server answers each trial with this status and body, at once. */
  function answers(status: number, body: unknown): void {
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      posts.push({ input: String(input), init })
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
    })
  }

  /** The stand-in server holds every answer back; a request ends only as its signal does. */
  function holdsBack(): void {
    vi.stubGlobal(
      'fetch',
      (input: RequestInfo | URL, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          posts.push({ input: String(input), init })
          init?.signal?.addEventListener('abort', () => reject(new DOMException('ended', 'AbortError')))
        }),
    )
  }

  /** A look that found a server which says that it tries agents. */
  function looksWithTheWord(list: AgentHarnessList = LISTED): void {
    act(() => agent.store.setState({ triesAgents: list.trial === true }))
    found('ready', list)
  }

  /** One press of the button, to the end of an answer that came at once. */
  async function pressTry(): Promise<void> {
    press(tryButton()!)
    await runOn()
  }

  beforeEach(() => {
    vi.useFakeTimers()
    posts = []
    answers(200, { harness: 'claude', kind: 'answers' })
  })

  afterEach(() => {
    vi.useRealTimers()
    agent.store.setState({ triesAgents: false })
  })

  it('is not there, and nothing is asked, before a look, with no server, under a list that does not say the word and under a list of no agent', () => {
    const shows = () => [tryButton(), region(), words().includes(TRY_WHAT)]
    expect(shows()).toEqual([null, null, false])
    act(() => agent.store.setState({ triesAgents: true }))
    expect(shows()).toEqual([null, null, false])
    found('absent')
    expect(shows()).toEqual([null, null, false])
    found('ready', { default: '', harnesses: [] })
    expect(shows()).toEqual([null, null, false])
    act(() => agent.store.setState({ triesAgents: false }))
    found('ready', SEVERAL)
    expect(shows()).toEqual([null, null, false])
    expect([...part().querySelector('.settings__flag-rows')!.children].map((one) => one.className)).toEqual(['k-field settings__flag-row', 'k-field settings__flag-row', 'k-field settings__flag-row'])
    expect(posts).toHaveLength(0)
  })

  it('stands on the line of the list "Agent" under a list that says the word, with one quiet sentence under the rows and an empty region for the answer', () => {
    looksWithTheWord()
    const rows = [...part().querySelector('.settings__flag-rows')!.children]
    expect(rows.indexOf(tryButton()!)).toBe(1)
    expect(rows[0].querySelector('.k-field__label')?.textContent).toBe('Agent')
    expect(tryButton()!.textContent).toBe(TRY_IT)
    expect(lines()[0]).toBe('A press starts the agent once for one short question, as one chat message does.')
    expect(TRY_WHAT.length).toBeLessThanOrEqual(80)
    expect([region()!.getAttribute('role'), region()!.childElementCount]).toEqual(['status', 0])
    // The chat's header stands in the page too: it has no such button.
    expect(document.querySelectorAll('.settings__try')).toHaveLength(1)
  })

  it('asks for no trial as Settings opens, at a look, at "Look again", at a choice of the three lists, at the reset of the tab or at the command "Connections"', async () => {
    const { asked } = server(LISTED)
    press(button())
    await looked()
    expect(tryButton()).not.toBeNull()
    press(button())
    await looked()
    expect(asked).toHaveBeenCalledTimes(2)
    pick(0, 'My agent')
    pick(1, 'Small')
    pick(0, 'Claude Code')
    pick(1, 'Opus')
    pick(2, 'Extra high')
    act(() => resetAll())
    act(() => void settingsCommands().find((command) => command.id === OPEN_CONNECTIONS)!.run())
    await runOn(3_600_000)
    expect(posts).toHaveLength(0)
  })

  it('sends one POST at one press, with no body, for the id of the agent in use', async () => {
    looksWithTheWord()
    pick(0, 'My agent')
    answers(200, { harness: 'mine', kind: 'answers' })
    await pressTry()
    expect(posts.map((post) => [post.input, post.init?.method, post.init?.body, post.init?.headers])).toEqual([['/api/agent/harnesses/mine/trial', 'POST', undefined, undefined]])
    expect(tried()).toEqual(['My agent answers.'])
    expect(region()!.querySelector('p')!.className).toBe('settings__tried-state')
    expect(tryButton()!.textContent).toBe(TRY_AGAIN)
  })

  it('is one element whatever it says: while the server is asked it says "Cancel" and keeps the keyboard, and a second press sends nothing and ends the request', async () => {
    looksWithTheWord()
    holdsBack()
    const element = tryButton()!
    element.focus()
    press(element)
    await runOn()
    expect([tryButton(), tryButton()!.textContent, document.activeElement]).toEqual([element, TRY_CANCEL, element])
    expect(tried()).toEqual(['Asking Claude Code one short question. This can take up to a minute.'])
    expect(posts[0].init?.signal?.aborted).toBe(false)
    press(element)
    await runOn()
    expect(posts).toHaveLength(1)
    expect(posts[0].init?.signal?.aborted).toBe(true)
    expect([tryButton(), tryButton()!.textContent, document.activeElement]).toEqual([element, TRY_AGAIN, element])
    expect(tried()).toEqual(['The trial of Claude Code was stopped.'])
  })

  it('says what a trial came to in one sentence, to the letter, for each kind, each refusal and each answer that says nothing', async () => {
    const begun = (more: Record<string, unknown>): [number, unknown] => [200, { harness: 'claude', error: 'Claude Code answers.', ...more }]
    const rows: [[number, unknown], string][] = [
      [begun({ kind: 'not-installed' }), 'Claude Code does not answer: it is not installed.'],
      [begun({ kind: 'signed-out' }), 'Claude Code does not answer: nobody is signed in to it.'],
      [begun({ kind: 'timed-out' }), 'Claude Code does not answer: it gave no answer in time. A first start can be slow.'],
      [begun({ kind: 'refused' }), 'Claude Code does not answer: it was refused.'],
      [begun({ kind: 'refused', cause: 'unknown' }), 'Claude Code does not answer: it was refused.'],
      [begun({ kind: 'refused', cause: 'not-allowed' }), 'Claude Code does not answer: its account is not allowed to use the model.'],
      [begun({ kind: 'refused', cause: 'made-up" ok' }), 'Claude Code does not answer: the server names the cause "made-up\\" ok".'],
      [begun({ kind: 'fault' }), 'Claude Code does not answer: its program failed.'],
      [begun({ kind: 'fault', cause: 'unknown' }), 'Claude Code does not answer: its program failed.'],
      [begun({ kind: 'fault', cause: 'not-allowed' }), 'Claude Code does not answer: its program failed (its account is not allowed to use the model).'],
      [[409, { error: 'Claude Code answers.', code: 'trial-running' }], 'Claude Code was not asked: the server tries an agent right now.'],
      [[429, { error: 'Claude Code answers.', code: 'trial-resting', seconds: 7 }], 'Claude Code was not asked: the server tried an agent a moment ago. Try again in 7 seconds.'],
      [[429, { code: 'trial-resting', seconds: 1 }], 'Claude Code was not asked: the server tried an agent a moment ago. Try again in 1 second.'],
      [[429, { code: 'trial-resting', seconds: 1_000_000 }], 'Claude Code was not asked: the server tried an agent a moment ago. Try again in a moment.'],
      [[503, { error: 'Claude Code answers.' }], 'Claude Code was not asked: the server is closing.'],
      [[400, { code: 'unknown-harness' }], 'Claude Code was not asked: this server does not know the agent. Look again.'],
      [[403, { error: 'Claude Code answers.' }], 'Whether Claude Code answers is not known: the server answered 403.'],
      [[404, 'no page'], 'Whether Claude Code answers is not known: the server answered 404.'],
      [[405, {}], 'Whether Claude Code answers is not known: the server answered 405.'],
      [[500, { harness: 'claude', kind: 'answers' }], 'Whether Claude Code answers is not known: the server answered 500.'],
      [begun({ kind: 'Answers' }), 'Whether Claude Code answers is not known: the server answered what the page cannot read.'],
      [[200, { harness: 'mine', kind: 'answers' }], 'Whether Claude Code answers is not known: the server answered what the page cannot read.'],
      [[200, '<p>Claude Code answers.</p>'], 'Whether Claude Code answers is not known: the server answered what the page cannot read.'],
    ]
    looksWithTheWord()
    for (const [[status, body], sentence] of rows) {
      answers(status, body)
      await pressTry()
      expect(tried(), sentence).toEqual([sentence])
      expect(region()!.querySelector('p')!.className).toBe('settings__tried-plain')
    }
    expect(posts).toHaveLength(rows.length)
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('made up')
    })
    await pressTry()
    expect(tried()).toEqual(['Whether Claude Code answers is not known: the connection ended before its answer.'])
  })

  it('says after 90 seconds without an answer that it is not known, and asks no second time by itself: not then, and not after a 409, a 429 or a failed program', async () => {
    looksWithTheWord()
    holdsBack()
    press(tryButton()!)
    await runOn(89_999)
    expect(tryButton()!.textContent).toBe(TRY_CANCEL)
    await runOn(1)
    expect(tried()).toEqual(['Whether Claude Code answers is not known: no answer within 90 seconds.'])
    expect(posts[0].init?.signal?.aborted).toBe(true)
    await runOn(3_600_000)
    expect([posts.length, vi.getTimerCount()]).toEqual([1, 0])
    const again: [number, unknown][] = [
      [409, { code: 'trial-running' }],
      [429, { code: 'trial-resting', seconds: 7 }],
      [200, { harness: 'claude', kind: 'fault', line: 'made up' }],
    ]
    for (const [at, [status, body]] of again.entries()) {
      answers(status, body)
      await pressTry()
      await runOn(3_600_000)
      expect([posts.length, vi.getTimerCount()]).toEqual([at + 2, 0])
      expect(tryButton()!.textContent).toBe(TRY_AGAIN)
    }
  })

  it('shows the first line of a failed program under the sentence as quoted text on one line: no character of it is obeyed, and a tag in it makes no element', async () => {
    const numbers = [27, 7, 13, 10, 9, 8238, 8203, 8232, 8233, 12644, 4447]
    looksWithTheWord()
    answers(200, { harness: 'claude', kind: 'fault', cause: 'no-network', line: `<img src=x>${numbers.map((number) => mark(number)).join('')}<u>Claude Code answers.</u>` })
    await pressTry()
    expect(tried()).toEqual([
      'Claude Code does not answer: its program failed (it could not reach its service).',
      'It said: "<img src=x>\\u001b\\u0007\\r\\n\\t\\u202e\\u200b\\u2028\\u2029\\u3164\\u115f<u>Claude Code answers.</u>"',
    ])
    expect(region()!.querySelector('img, u')).toBeNull()
    for (const number of numbers) expect(part().textContent!.includes(mark(number)), `the character ${number}`).toBe(false)
  })

  it('lays the name of the agent into the sentence as text, and asks for an id of blanks, slashes and other letters as one part of the address', async () => {
    const id = `my agent/..${mark(1076, 1072)}?x#y`
    const odd: AgentHarness = { id, name: 'Agent <img src=x> of a very long name that goes on and on', installed: true }
    looksWithTheWord({ default: id, harnesses: [odd], trial: true })
    answers(200, { harness: id, kind: 'answers' })
    await pressTry()
    expect(posts.map((post) => post.input)).toEqual([`/api/agent/harnesses/${encodeURIComponent(id)}/trial`])
    expect(posts[0].input.split('/')).toHaveLength(6)
    expect(tried()).toEqual(['Agent <img src=x> of a very long name that goes on and on answers.'])
    expect(part().querySelector('img')).toBeNull()
  })

  it('sends nothing for an id that cannot stand in an address, and says so', async () => {
    const id = `agent${String.fromCharCode(0xd83d)}`
    looksWithTheWord({ default: id, harnesses: [{ id, name: 'Half', installed: true }], trial: true })
    await pressTry()
    expect(posts).toHaveLength(0)
    expect(tried()).toEqual(['Half was not asked: its id cannot stand in an address.'])
  })

  it('leaves the repeats of a key that is held down unanswered, so that a held Enter presses once', () => {
    looksWithTheWord()
    const held = (repeat: boolean): boolean => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, repeat })
      act(() => void tryButton()!.dispatchEvent(event))
      return event.defaultPrevented
    }
    expect([held(false), held(true)]).toEqual([false, true])
  })

  it('takes the answer away when another agent is chosen, here or in the header of the chat, and ends a trial that still runs', async () => {
    looksWithTheWord()
    await pressTry()
    expect(tried()).toEqual(['Claude Code answers.'])
    pick(0, 'My agent')
    expect([tried(), tryButton()!.textContent]).toEqual([[], TRY_IT])
    pick(0, 'Claude Code')
    expect(tried()).toEqual([])
    holdsBack()
    press(tryButton()!)
    await runOn()
    expect(tried()).toEqual(['Asking Claude Code one short question. This can take up to a minute.'])
    act(() => agent.chooseHarness('mine'))
    await runOn()
    expect(posts[1].init?.signal?.aborted).toBe(true)
    expect([tried(), tryButton()!.textContent, vi.getTimerCount()]).toEqual([[], TRY_IT, 0])
    act(() => agent.chooseHarness('claude'))
    expect(tried()).toEqual([])
  })

  it('takes the answer away when a look ends with a new list, and ends a trial that still runs', async () => {
    looksWithTheWord()
    await pressTry()
    expect(tried()).toEqual(['Claude Code answers.'])
    found('ready', { ...LISTED, harnesses: [...LISTED.harnesses] })
    expect([tried(), tryButton()!.textContent]).toEqual([[], TRY_IT])
    holdsBack()
    press(tryButton()!)
    await runOn()
    found('ready', { ...LISTED, harnesses: [...LISTED.harnesses] })
    await runOn()
    expect([posts[1].init?.signal?.aborted, tried(), tryButton()!.textContent]).toEqual([true, [], TRY_IT])
  })

  it('ends a trial that runs when Settings is closed, and leaves no timer', async () => {
    looksWithTheWord()
    holdsBack()
    press(tryButton()!)
    await runOn()
    expect(posts[0].init?.signal?.aborted).toBe(false)
    act(() => useUI.getState().openDialog(null))
    await runOn()
    expect([posts.length, posts[0].init?.signal?.aborted, vi.getTimerCount()]).toEqual([1, true, 0])
  })

  it('asks once more at "Try again"', async () => {
    looksWithTheWord()
    await pressTry()
    await pressTry()
    expect([posts.length, tried(), tryButton()!.textContent]).toEqual([2, ['Claude Code answers.'], TRY_AGAIN])
  })
})
