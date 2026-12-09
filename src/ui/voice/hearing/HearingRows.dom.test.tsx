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
import { HearingDialog } from './HearingDialog'
import { HearingRows } from './HearingRows'
import { STEPS } from './steps'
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

  it('opens as a dialog from the list’s command, which is never greyed, and "Try it" is one button that says what a press does', async () => {
    registerCommands(splitDefs(voiceCommands()))
    expect(getCommand('voice.hearing')?.title).toBe('How the app hears…')
    await draw(<HearingDialog />)
    expect(document.querySelector('[data-hearing]')).toBeNull()
    await act(async () => {
      runCommand('voice.hearing')
      for (let i = 0; i < 4; i++) await Promise.resolve()
    })
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(say.DIALOG_TITLE)
    expect(document.querySelector('[data-hearing-trial] button')?.textContent).toBe(say.TRY_IT)
    expect(document.querySelector('.hearing__keys')?.textContent).toBe('The arrow keys choose under “Send”.')
  })
})
