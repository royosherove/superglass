// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../../commands/meta'
import { getCommand, registerCommands, runCommand } from '../../../commands/registry'
import { useUI } from '../../../store/uiStore'
import type { HearingAbout } from '../../../voice/about'
import { placeInPage, takeOutOfPage } from '../../agent/testing/panelDom'
import { SERVE_COMMAND } from '../../agent/words'
import { voiceCommands } from '../commands'
import { sendWay, setSendWay } from '../sendWay'
import { HEARS_PART_ID } from '../../settings/hearsWords'
import { askedPart, forgetAskedPart } from '../../settings/openAt'
import { HearingRows } from './HearingRows'
import { AGENT_PROMPT, MAC_SCRIPT, STEPS } from './steps'
import * as say from './words'

let host: HTMLDivElement
let root: Root
let about: HearingAbout | null

/** Draws, and lets the answer of `GET /api/voice` arrive. */
async function draw(what: React.ReactNode): Promise<void> {
  await act(async () => {
    root.render(what)
    await Promise.resolve()
  })
  await act(async () => {
    for (let i = 0; i < 4; i++) await Promise.resolve()
  })
}

const rows = (): HTMLElement => document.querySelector<HTMLElement>('[data-hearing]')!
const steps = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[data-hearing-step]')]
/** The names of the buttons that copy, in the order of the page. */
const copyNames = (): (string | null)[] => [...rows().querySelectorAll('.k-copyline button')].map((button) => button.getAttribute('aria-label'))

beforeEach(() => {
  about = { way: 'whisper', where: 'this machine', answers: false }
  vi.stubGlobal('fetch', async () => (about === null ? new Response('', { status: 404 }) : Response.json({ hear: about })))
  useUI.setState({ appMode: 'factory', dialog: null })
  ;({ host, root } = placeInPage())
})

afterEach(() => {
  takeOutOfPage({ host, root })
  act(() => setSendWay('pause'))
  vi.unstubAllGlobals()
})

describe('"How the app hears"', () => {
  it('while no Whisper answers on a person’s own machine, says so and shows the steps first: step 0 at their head, then "Try it" and "Send"', async () => {
    await draw(<HearingRows />)
    expect(rows().dataset.hearing).toBe('no-answer')
    expect(rows().textContent).toContain('The sound goes to Whisper on this machine; Superglass keeps none of it.')
    expect(rows().querySelector('[data-hearing-answers]')?.textContent).toBe(say.NO_ANSWER)
    expect(steps().map((step) => step.dataset.hearingStep)).toEqual(['git', 'cmake', 'get', 'model', 'build', 'start'])
    expect(steps()[0].querySelector('h4')?.textContent).toBe('Step 0. Your Mac has git')
    const parts = [...rows().querySelectorAll('h3')].map((head) => head.textContent)
    expect(parts).toEqual([say.STEPS_HEAD, say.TRY_HEAD, say.SEND_HEAD, say.GOOD_TO_KNOW])
  })

  it('gives every line of every step its own Copy, a line that checks the step where its own line does not, and what to see where a page says it: a step with nothing to see has no such row', async () => {
    await draw(<HearingRows />)
    for (const [index, step] of STEPS.entries()) {
      const drawn = steps()[index]
      const lines = [...step.lines, ...(step.check === undefined ? [] : [step.check]), ...(step.orElse === undefined ? [] : [step.orElse])]
      expect([...drawn.querySelectorAll('code.k-copyline__text')].map((code) => code.textContent), step.id).toEqual(lines)
      expect([...drawn.querySelectorAll('.k-copyline button')].map((button) => button.getAttribute('aria-label')), step.id).toEqual(lines.map((line) => `Copy: ${line}`))
      expect(drawn.querySelector('[data-hearing-sees]')?.textContent, step.id).toBe(step.prints !== undefined ? `${say.YOU_SEE}: ${step.prints}` : step.sees)
      // What a page gives to the letter is set as the Terminal's own; what it says in words is not.
      expect(drawn.querySelector('[data-hearing-sees] code')?.textContent, step.id).toBe(step.prints)
      // A step whose own line does not show that it worked has a line that checks it, or is checked by "Try it".
      expect(step.check !== undefined || step.orElse !== undefined || step.prints !== undefined, step.id).toBe(true)
    }
    // One step's pages say neither: it keeps the line that checks it.
    expect(steps().filter((step) => step.querySelector('[data-hearing-sees]') === null).map((step) => step.dataset.hearingStep)).toEqual(['get'])
  })

  it('each step 0 says in its note what the line for a missing program installs, and CMake’s where its own installer is', async () => {
    await draw(<HearingRows />)
    const noteOf = (id: string) => rows().querySelector(`[data-hearing-step="${id}"] .hearing__quiet`)?.textContent
    expect(noteOf('git')).toBe('It installs Apple’s Command Line Tools, with the compiler that step 3 needs.')
    expect(noteOf('cmake')).toBe('It installs CMake with Homebrew, ready-made for a Mac with Apple silicon. CMake’s own installer is at cmake.org/download.')
  })

  it('says plainly that nobody ran the steps, and what the microphone does while the page is hidden', async () => {
    await draw(<HearingRows />)
    expect(rows().querySelector('[data-hearing-nobody-ran]')?.textContent).toBe(say.NOBODY_RAN)
    expect(say.NOBODY_RAN).toMatch(/^Nobody at Superglass has run these steps on a Mac/)
    expect(rows().textContent).toContain('While this page is hidden (another tab, a window in front of it) the microphone pauses: nothing is heard, written down or sent.')
  })

  it('once a Whisper answers puts "Try it" first and the steps after "Send"; "Check again" asks the server anew', async () => {
    await draw(<HearingRows />)
    about = { way: 'whisper', where: 'this machine', answers: true }
    const again = [...rows().querySelectorAll('button')].find((button) => button.textContent === say.CHECK_AGAIN)!
    await act(async () => {
      again.click()
      for (let i = 0; i < 4; i++) await Promise.resolve()
    })
    expect(rows().dataset.hearing).toBe('answers')
    expect(rows().querySelector('[data-hearing-answers]')?.textContent).toBe(say.ANSWERS)
    expect([...rows().querySelectorAll('h3')].map((head) => head.textContent)).toEqual([say.TRY_HEAD, say.SEND_HEAD, say.STEPS_HEAD, say.GOOD_TO_KNOW])
  })

  it('shows no steps where the Whisper is not the person’s own to start: the server hears, or its operator sets it up', async () => {
    about = { way: 'whisper', where: 'the server', answers: true }
    await draw(<HearingRows />)
    expect(steps()).toEqual([])
    expect(copyNames()).toEqual([])
    expect(rows().textContent).toContain(say.SERVER_HEARS)
    takeOutOfPage({ host, root })
    ;({ host, root } = placeInPage())
    about = { way: 'whisper', where: 'another machine', host: 'whisper.example.com', answers: false }
    await draw(<HearingRows />)
    expect(steps()).toEqual([])
    expect(rows().textContent).toContain(say.SERVER_CANNOT)
    expect(rows().textContent).toContain("The sound is passed by this app's server to whisper.example.com; Superglass keeps none of it.")
  })

  it('says that no server runs where none answers, with the line that starts it', async () => {
    about = null
    await draw(<HearingRows />)
    expect(rows().dataset.hearing).toBe('no-server')
    expect(steps()).toEqual([])
    expect(copyNames()).toEqual([`Copy: ${SERVE_COMMAND}`])
    expect(rows().querySelector('code.k-copyline__text')?.textContent).toBe(SERVE_COMMAND)
  })

  it('the row "Send" turns the way a spoken message goes and says what each way does', async () => {
    await draw(<HearingRows />)
    const row = (): HTMLElement => rows().querySelector<HTMLElement>('[data-hearing-send]')!
    expect(row().dataset.hearingSend).toBe('pause')
    expect(row().textContent).toContain('Your words go 1.5 seconds after you stop talking.')
    const say_ = [...row().querySelectorAll<HTMLElement>('[role="radio"], button')].find((option) => option.textContent === say.SEND_OPTIONS.say)!
    act(() => say_.click())
    expect(sendWay.getState().way).toBe('say')
    expect(localStorage.getItem('superglass.voice.send')).toBe('say')
    expect(row().textContent).toContain('Nothing goes by itself')
  })

  it('asks the server nothing while it is drawn out of sight, and once each time it comes into sight', async () => {
    const asked = vi.fn(async () => Response.json({ hear: about }))
    vi.stubGlobal('fetch', asked)
    await draw(<HearingRows shown={false} />)
    expect([asked.mock.calls.length, rows().dataset.hearing]).toEqual([0, 'looking'])
    await draw(<HearingRows shown />)
    expect([asked.mock.calls.length, rows().dataset.hearing]).toEqual([1, 'no-answer'])
    await draw(<HearingRows shown={false} />)
    await draw(<HearingRows shown />)
    expect(asked.mock.calls.length).toBe(2)
  })

  it('is opened by the list’s command, which is never greyed: Settings, at the part that draws these rows; and "Try it" is one button that says what a press does', async () => {
    registerCommands(splitDefs(voiceCommands()))
    expect([getCommand('voice.hearing')?.title, getCommand('voice.hearing')?.enabled]).toEqual(['How the app hears…', undefined])
    act(() => void runCommand('voice.hearing'))
    expect([useUI.getState().dialog, askedPart()]).toEqual(['settings', HEARS_PART_ID])
    forgetAskedPart()
    await draw(<HearingRows />)
    expect(document.querySelector('[data-hearing-trial] button')?.textContent).toBe(say.TRY_IT)
  })
})

describe('the script and the prompt of "How the app hears"', () => {
  /** What the clipboard was handed, press by press. */
  let handed: string[]
  beforeEach(() => {
    handed = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void handed.push(text) } })
  })
  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
  })

  /** What the part says from its head down to the first step, paragraph by paragraph, a text to copy by the name of its Copy. */
  const beforeTheSteps = (): (string | null)[] =>
    [...rows().querySelectorAll('[data-hearing-steps] > :not([data-hearing-step])')]
      .map((child) => (child.matches('.k-copyline') ? child.querySelector('button')!.getAttribute('aria-label') : child.textContent))
      .slice(0, -say.AFTER_STEPS.length)

  /** The text to copy whose Copy has this name, and that Copy. */
  const toCopy = (name: string): { text: string | null; press: () => Promise<void> } => {
    const line = [...rows().querySelectorAll('[data-hearing-steps] > .k-copyline')].find((own) => own.querySelector('button')?.getAttribute('aria-label') === name)!
    return {
      text: line.querySelector('code')!.textContent,
      press: () =>
        act(async () => {
          line.querySelector('button')!.click()
          for (let i = 0; i < 4; i++) await Promise.resolve()
        }),
    }
  }

  it('the part "Start Whisper on this computer" begins with one script and its Copy, then one prompt for a coding agent and its Copy, then the sentence about the agent of the chat; the two sentences of the steps stand under "Or step by step, on a Mac:" as before', async () => {
    await draw(<HearingRows />)
    expect(say.STEPS_HEAD).toBe('Start Whisper on this computer')
    expect(beforeTheSteps()).toEqual([say.STEPS_HEAD, say.SCRIPT_LEAD, say.COPY_SCRIPT, say.SCRIPT_DOES, say.PROMPT_LEAD, say.COPY_PROMPT, say.CHAT_AGENT_CANNOT, say.STEP_BY_STEP, say.STEPS_LEAD, say.NOBODY_RAN])
    expect(toCopy(say.COPY_SCRIPT).text).toBe(MAC_SCRIPT)
    expect(toCopy(say.COPY_PROMPT).text).toBe(AGENT_PROMPT)
    expect(say.PROMPT_LEAD).toBe('Or give this to a coding agent on your own computer:')
    // The two lines that open another way stand out as the labels of a step do.
    expect([...rows().querySelectorAll('[data-hearing-steps] > p.hearing__label')].map((line) => line.textContent)).toEqual([say.PROMPT_LEAD, say.STEP_BY_STEP])
    expect(say.SCRIPT_LEAD).toBe('One script does it all: copy it, paste it into the Terminal and run it. Read it first: nobody at Superglass has run it yet.')
    expect(say.SCRIPT_DOES).toBe('It puts whisper.cpp into the folder whisper.cpp in your home folder, downloads the model (1.5 GiB), builds it and starts it. It asks for no password and removes nothing. Whisper runs in that window: leave it open.')
    expect(say.STEP_BY_STEP).toBe('Or step by step, on a Mac:')
  })

  it('each Copy hands the clipboard its text to the letter, and its name says what it copies, never the text', async () => {
    await draw(<HearingRows />)
    expect([say.COPY_SCRIPT, say.COPY_PROMPT]).toEqual(['Copy the script for a Mac or Linux', 'Copy the prompt for a coding agent'])
    await toCopy(say.COPY_SCRIPT).press()
    await toCopy(say.COPY_PROMPT).press()
    expect(handed).toEqual([MAC_SCRIPT, AGENT_PROMPT])
  })

  it('says in one sentence that the agent of the chat cannot install it: what the app gives that agent and what it does not, with no word of files, of a shell or of one agent', async () => {
    await draw(<HearingRows />)
    const sentence = rows().querySelector('[data-hearing-chat-agent]')?.textContent
    expect(sentence).toBe('The agent in the Agent tab cannot do this for you: Superglass gives it tools that change diagrams, and none that installs a program on your computer.')
    expect(sentence).not.toMatch(/file|shell|command|Claude|Codex|Kiro|Gemini|--/)
  })

  /** Tells the page which computer its browser is on, until the row ends. */
  const tell = (platform: string): void => void Object.defineProperty(navigator, 'platform', { configurable: true, get: () => platform })
  afterEach(() => void Reflect.deleteProperty(navigator, 'platform'))

  it('on a Windows browser one sentence stands in the place of the script and sends a person to the prompt, which keeps its Copy: no script is drawn', async () => {
    tell('Win32')
    await draw(<HearingRows />)
    expect(beforeTheSteps()).toEqual([say.STEPS_HEAD, say.ON_WINDOWS, say.COPY_PROMPT, say.CHAT_AGENT_CANNOT, say.STEP_BY_STEP, say.STEPS_LEAD, say.NOBODY_RAN])
    expect(say.ON_WINDOWS).toBe('On Windows, give the prompt below to a coding agent on your own computer.')
    expect(rows().textContent).not.toContain('set -e')
    await toCopy(say.COPY_PROMPT).press()
    expect(handed).toEqual([AGENT_PROMPT])
  })

  it.each(['MacIntel', 'Linux x86_64'])('on a browser that says %s the script stands first', async (platform) => {
    tell(platform)
    await draw(<HearingRows />)
    expect(beforeTheSteps().slice(0, 4)).toEqual([say.STEPS_HEAD, say.SCRIPT_LEAD, say.COPY_SCRIPT, say.SCRIPT_DOES])
  })

  it('moves with the steps: after "Send" once a Whisper answers', async () => {
    about = { way: 'whisper', where: 'this machine', answers: true }
    await draw(<HearingRows />)
    const marks = [...rows().querySelectorAll('[data-hearing-send], [data-hearing-steps] > .k-copyline, [data-hearing-chat-agent], [data-hearing-step]')].map((part) => (part.matches('[data-hearing-send]') ? 'send' : part.matches('.k-copyline') ? 'copy' : part.matches('[data-hearing-step]') ? 'step' : 'sentence'))
    expect(marks.slice(0, 5)).toEqual(['send', 'copy', 'copy', 'sentence', 'step'])
  })
})
