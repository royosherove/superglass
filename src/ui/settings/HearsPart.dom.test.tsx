// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import type { HearingAbout } from '../../voice/about'
import type { RecogniserEvents } from '../../voice/recogniser'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { NO_SERVER, SERVE_COMMAND } from '../agent/words'
import { voiceCommands } from '../voice/commands'
import { trial } from '../voice/hearing/here'
import { TRY_IT } from '../voice/hearing/words'
import { fromFaultToHearing } from '../voice/voice'
import { HEARING_TITLE } from '../voice/words'
import { AGENT_VOICE_PART_ID } from './agentVoiceWords'
import { CONNECTIONS_PART_ID } from './connectionsWords'
import { HEARS_PART_ID, HEARS_TITLE } from './hearsWords'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { SETTINGS_TABS } from './tabs'

/**
 * The part "How the app hears" as Settings draws it on the tab "Agent": one closed line as the dialog opens, and
 * behind it the rows that say what hears. The server is a stand-in that counts how often it was asked; "Try it"
 * runs on a recogniser of this file, which counts the tracks of a microphone that stand open and hears nothing.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The tracks that the trial's recogniser holds open. */
const mic = vi.hoisted(() => ({ open: 0 }))

vi.mock('../voice/hearing/here', async () => {
  const { createTrial } = await import('../voice/hearing/trial')
  let events: RecogniserEvents | null = null
  return {
    trial: createTrial({
      recogniser: {
        about: { id: 'counted', soundGoes: 'stays-here', wordsAsSpoken: true },
        available: async () => true,
        start(to) {
          mic.open += 1
          events = to
        },
        stop() {},
        cancel() {
          if (events === null) return
          mic.open -= 1
          const told = events
          events = null
          told.onEnd()
        },
      },
      about: async () => ({ way: 'whisper', where: 'this machine', answers: true }),
      allowedBefore: async () => true,
      now: () => 0,
      setTimeout: () => null,
      clearTimeout: () => undefined,
    }),
  }
})

let page: { host: HTMLDivElement; root: Root }
/** What the stand-in server says of hearing: null where no server answers. */
let about: HearingAbout | null
/** How often the stand-in server was asked what can hear. */
let asked: number
/** What watches whether the part's rows are in sight: the row tells it, as a browser does after it has drawn. */
let sights: Set<{ tell(): void }>

const part = () => document.querySelector<HTMLElement>(`[data-settings-part="${HEARS_PART_ID}"]`)!
const line = () => part().querySelector<HTMLButtonElement>('.settings__part-head button')!
const rows = () => document.getElementById(line().getAttribute('aria-controls')!)!
const hearing = () => rows().querySelector<HTMLElement>('[data-hearing]')!
const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((one) => one.textContent === name)!

/** The browser tells what is in sight, and what was asked of the server meanwhile arrives. */
async function look(): Promise<void> {
  await act(async () => {
    sights.forEach((sight) => sight.tell())
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function press(el: HTMLElement): Promise<void> {
  act(() => el.click())
  await look()
}

/** Settings as it always opens, on its first tab. */
async function openSettings(): Promise<void> {
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
  await look()
}

/** "Try it" pressed behind the open line of the part: the trial holds one track. */
async function beginTrial(): Promise<void> {
  await openSettings()
  await press(tab('Agent'))
  await press(line())
  await press(rows().querySelector<HTMLButtonElement>('[data-hearing-trial] button')!)
  expect([trial.store.getState().phase, mic.open]).toEqual(['listening', 1])
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  about = { way: 'whisper', where: 'this machine', answers: false }
  asked = 0
  vi.stubGlobal('fetch', async (address: string) => {
    if (address === '/api/voice') asked += 1
    return about === null ? new Response('', { status: 404 }) : Response.json({ hear: about })
  })
  sights = new Set()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private watched: Element | null = null
      private readonly hears: (seen: Array<{ isIntersecting: boolean }>) => void
      constructor(hears: (seen: Array<{ isIntersecting: boolean }>) => void) {
        this.hears = hears
      }
      observe(watched: Element): void {
        this.watched = watched
        sights.add(this)
      }
      disconnect(): void {
        sights.delete(this)
      }
      tell(): void {
        this.hears([{ isIntersecting: !this.watched?.closest('[hidden]') }])
      }
    },
  )
  countWhatIsInThePageAsOnScreen()
  page = placeInPage()
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  takeOutOfPage(page)
  trial.cancel()
  mic.open = 0
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "How the app hears" of Settings', () => {
  it('stands on the tab "Agent" right over the voice that reads aloud, under the words of its command: one closed line as Settings opens, its heading the button that opens its rows, and nothing beside it', async () => {
    await openSettings()
    await press(tab('Agent'))
    expect(SETTINGS_TABS.find(({ id }) => id === 'agent')?.parts.slice(0, 3)).toEqual([CONNECTIONS_PART_ID, HEARS_PART_ID, AGENT_VOICE_PART_ID])
    expect(SETTINGS_PARTS.map((one) => one.id).slice(13, 16)).toEqual([CONNECTIONS_PART_ID, HEARS_PART_ID, AGENT_VOICE_PART_ID])
    expect(`${HEARS_TITLE}…`).toBe(HEARING_TITLE)
    expect([line().type, line().textContent, line().getAttribute('aria-expanded'), rows().hidden]).toEqual(['button', HEARS_TITLE, 'false', true])
    expect([...part().querySelector('.settings__part-line')!.children].map((one) => one.tagName)).toEqual(['H3'])
  })

  it('asks the server what can hear only while its rows are in sight: not as Settings opens, not on its tab while the line is closed, once as the line opens, and once more when the line opens again', async () => {
    await openSettings()
    expect(asked).toBe(0)
    await press(tab('Agent'))
    expect(asked).toBe(0)
    await press(line())
    expect([asked, hearing().dataset.hearing]).toEqual([1, 'no-answer'])
    await press(line())
    expect([asked, rows().hidden]).toEqual([1, true])
    // A Whisper program may have been started while the line was closed: the rows that come back say what answers now.
    about = { way: 'whisper', where: 'this machine', answers: true }
    await press(line())
    expect([asked, hearing().dataset.hearing]).toEqual([2, 'answers'])
  })

  it.each<[string, () => Promise<void>]>([
    ['the line is closed', () => press(line())],
    ['another tab shows', () => press(tab('General'))],
    ['Settings closes', async () => act(() => useUI.getState().openDialog(null))],
  ])('“Try it” begun, and then %s: the trial is cancelled and no track of a microphone stays open', async (_how, leave) => {
    await beginTrial()
    await leave()
    expect([trial.store.getState().phase, mic.open]).toEqual(['idle', 0])
  })

  it('“Try it” begun and left alone holds its one track while its rows stay in sight', async () => {
    await beginTrial()
    await look()
    expect([trial.store.getState().phase, mic.open, rows().querySelector('[data-hearing-trial] button')?.textContent === TRY_IT]).toEqual(['listening', 1, false])
  })

  it('with no server behind the page says that none runs, with the line that starts one', async () => {
    about = null
    await openSettings()
    await press(tab('Agent'))
    await press(line())
    expect(hearing().dataset.hearing).toBe('no-server')
    expect(hearing().textContent).toContain(NO_SERVER)
    expect(hearing().querySelector('code.k-copyline__text')?.textContent).toBe(SERVE_COMMAND)
  })
})

describe('the doors to "How the app hears"', () => {
  it.each<[string, () => void]>([
    ['the command of the list', () => void voiceCommands().find((command) => command.id === 'voice.hearing')!.run()],
    ['the button of the sign and the button under the box, after a fault', fromFaultToHearing],
  ])('%s: Settings opens on the tab "Agent" with the line of the part open, the part at the top of the tab and the keyboard on its line, and the rows ask the server once', async (_door, open) => {
    const intoSight = vi.spyOn(Element.prototype, 'scrollIntoView')
    act(() => page.root.render(<SettingsDialog />))
    act(open)
    await look()
    expect(useUI.getState().dialog).toBe('settings')
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Agent')
    expect([line().getAttribute('aria-expanded'), rows().hidden]).toEqual(['true', false])
    expect(intoSight.mock.calls.some(([how], at) => intoSight.mock.instances[at] === part() && (how as ScrollIntoViewOptions).block === 'start')).toBe(true)
    expect(document.activeElement).toBe(line())
    expect(asked).toBe(1)
  })
})
