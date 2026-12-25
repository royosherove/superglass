// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { agent } from '../agent/agent'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { servicesHanded } from '../voice/voice'
import { notHanded, SPEECH_SERVICES } from '../voice/words'
import type { SpeechServiceId } from '../voice/words'
import { voicesListed } from './ConnectionsPart'
import { CHOSEN_NOT_LISTED, CONNECTIONS_TITLE, FIRST_VOICE, LIST_AGAIN, LIST_STOP, LIST_VOICES, LIST_WHAT, LISTED_TOO_OFTEN, LOOK, NOT_ALL_VOICES, notListed, READS_CHOSEN, READS_FIRST, READS_WITH, SPEECH_HEADING, SPEECH_READY, SPEECH_WHAT } from './connectionsWords'
import { SettingsDialog } from './SettingsDialog'

/**
 * The speech services at the end of the part "Connections" of Settings: when they are drawn, what each row
 * says, what a press asks, what is drawn of an answer and what a choice keeps. Every row counts requests,
 * rows and signs; the ids, names and languages are made up.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const [ELEVEN, CARTESIA] = SPEECH_SERVICES
const KEY = (service: SpeechServiceId): string => `superglass.voice.service.${service}`
const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const voice = (id: string, name: string, language = 'en-GB') => ({ id, name, language })
const THREE = { voices: [voice('made_alto', 'Alto of Tarn'), voice('made_bass', 'Bass of Wick', 'fr-FR'), voice('made_cant', 'Cantor of Lune', 'de-DE')] }

let page: { host: HTMLDivElement; root: Root }
let kept: ReturnType<typeof memoryStorage>
/** What the other parts of Settings ask as it opens (how the app hears, the style guide of the agent): no speech service is asked for either. */
const ASKED_BY_OTHER_PARTS = ['/api/voice', '/api/agent/style']
let opening: string[]
/** Every other request of the page, and what the server answers for a page of voices of each service. */
let asked: { path: string; init?: RequestInit }[]
let answers: Partial<Record<SpeechServiceId, () => Response | Promise<Response>>>

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${CONNECTIONS_TITLE}"]`)!
const buttons = () => [...part().querySelectorAll<HTMLButtonElement>('button')]
const rows = () => [...part().querySelectorAll<HTMLElement>('.settings__speech-row')]
const row = (service: SpeechServiceId) => part().querySelector<HTMLElement>(`.settings__speech-row[data-speech="${service}"]`)!
const state = (service: SpeechServiceId) => row(service).querySelector('.settings__speech-state')?.textContent
const lister = (service: SpeechServiceId) => row(service).querySelector<HTMLButtonElement>('button')
const box = () => part().querySelector<HTMLElement>('[role="listbox"]')
const options = () => [...part().querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
const said = () => part().querySelector('.settings__speech-said')?.textContent
const pages = () => asked.filter((one) => one.path.startsWith('/api/voice/voices')).map((one) => one.path.slice('/api/voice/voices'.length))
const lines = () => asked.filter((one) => one.init?.method !== undefined || one.init?.body !== undefined).length

/** What the server of the page said that it was handed: null where no answer with a list came. */
const told = (ids: SpeechServiceId[] | null): void => act(() => servicesHanded.store.setState({ ids: ids ?? [], listed: ids !== null }))
const show = (): void => act(() => page.root.render(<SettingsDialog />))
const press = (el: HTMLElement): void => act(() => el.click())
const key = (name: string): void => act(() => void box()!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
/** Waits until the page shows what a row expects of it. */
const until = async (holds: () => boolean): Promise<void> => {
  for (let turn = 0; turn < 500 && !holds(); turn++) await act(() => new Promise<void>((done) => setTimeout(done)))
  expect(holds()).toBe(true)
}
/** A press of the button of a service, until its list or its sentence stands. */
const listed = async (service: SpeechServiceId): Promise<void> => {
  press(lister(service)!)
  await until(() => (lister(service)?.textContent === LIST_AGAIN && row(service).contains(box())) || Boolean(said()))
}
/** An answer that comes only when the row lets it, and ends with the request. */
const held = (): { answer: () => Promise<Response>; ended: () => boolean } => {
  let ended = false
  return {
    ended: () => ended,
    answer: () =>
      new Promise<Response>((_, refuse) => {
        const signal = asked.at(-1)?.init?.signal
        signal?.addEventListener('abort', () => {
          ended = true
          refuse(new DOMException('ended', 'AbortError'))
        })
      }),
  }
}

beforeEach(() => {
  kept = memoryStorage()
  asked = []
  opening = []
  answers = { elevenlabs: () => json(THREE), cartesia: () => json(THREE) }
  vi.stubGlobal('localStorage', kept)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (ASKED_BY_OTHER_PARTS.includes(path)) return (opening.push(path), json({}))
    asked.push({ path, init })
    const service = SPEECH_SERVICES.find((one) => path === `/api/voice/voices?provider=${one.id}`)
    return service === undefined ? json({ error: 'Not a route of this row.' }, 500) : answers[service.id]!()
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  agent.store.setState({ service: 'unknown', refreshing: false, serviceError: null, harnesses: [], defaultHarness: null, harnessChoice: null, modelChoices: {}, effortChoices: {}, configError: null })
  voicesListed.setState({ pages: {}, open: null })
  told(null)
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  show()
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  told(null)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the speech services in the part "Connections" of Settings', () => {
  it('are not drawn where the server answered no list: the part is its heading, its one line and its one button, and Settings opened asks what its other parts ask and no speech route', () => {
    expect(opening).toEqual(['/api/voice', '/api/agent/style'])
    expect([rows().length, buttons().map((one) => one.textContent), part().textContent?.includes(SPEECH_HEADING), asked.length]).toEqual([0, [LOOK], false, 0])
  })

  it('with an answer of none are a heading line, one sentence and a row for each service that says its variable: no button more, and nothing is asked', () => {
    told([])
    expect([part().querySelector('.settings__speech-head')?.textContent, part().querySelector('.settings__speech-head + p')?.textContent]).toEqual([SPEECH_HEADING, SPEECH_WHAT])
    expect(rows().map((one) => [one.querySelector('.settings__speech-name')?.textContent, one.querySelector('.settings__speech-state')?.textContent])).toEqual(SPEECH_SERVICES.map((service) => [service.name, notHanded(service)]))
    expect([buttons().length, part().textContent?.includes(LIST_WHAT), asked.length]).toEqual([1, false, 0])
  })

  it('with one service told say Ready on its row with one button, and the variable of the other with none', () => {
    told(['cartesia'])
    expect([state('cartesia'), lister('cartesia')?.textContent, state('elevenlabs'), lister('elevenlabs')]).toEqual([`${SPEECH_READY}. ${READS_FIRST}`, LIST_VOICES, notHanded(ELEVEN), null])
    expect([buttons().length, part().textContent?.includes(LIST_WHAT), asked.length]).toEqual([2, true, 0])
  })

  it('with both told have two buttons, each named for a screen reader by its service', () => {
    told(['elevenlabs', 'cartesia'])
    expect(buttons().length).toBe(3)
    expect(SPEECH_SERVICES.map((service) => lister(service.id)?.getAttribute('aria-label'))).toEqual(['List voices: ElevenLabs', 'List voices: Cartesia'])
  })

  it('ask at a press one page of the voices of the service of the row, with no text, and nothing else', async () => {
    told(['elevenlabs', 'cartesia'])
    await listed('cartesia')
    expect([pages(), asked.length, lines(), asked[0].init?.cache, asked[0].init?.redirect]).toEqual([['?provider=cartesia'], 1, 0, 'no-store', 'error'])
    expect(options().map((one) => one.textContent)).toEqual([`${FIRST_VOICE}Alto of Tarn`, 'Alto of Tarnen-GB', 'Bass of Wickfr-FR', 'Cantor of Lunede-DE'])
    expect([box()?.getAttribute('aria-label'), row('cartesia').contains(box()), lister('cartesia')?.textContent]).toEqual(['Voices of Cartesia', true, LIST_AGAIN])
  })

  it('end the request at a second press while the server is asked, and ask nothing more', async () => {
    told(['cartesia'])
    const waits = held()
    answers.cartesia = waits.answer
    press(lister('cartesia')!)
    expect([lister('cartesia')?.textContent, asked.length]).toEqual([LIST_STOP, 1])
    press(lister('cartesia')!)
    await until(() => waits.ended())
    expect([lister('cartesia')?.textContent, asked.length, box(), said()]).toEqual([LIST_VOICES, 1, null, ''])
  })

  it('end the request when Settings closes while the server is asked', async () => {
    told(['cartesia'])
    const waits = held()
    answers.cartesia = waits.answer
    press(lister('cartesia')!)
    act(() => useUI.getState().openDialog(null))
    await until(() => waits.ended())
    expect([asked.length, voicesListed.getState().pages]).toEqual([1, {}])
  })

  it('draw 200 voices at the most of an answer of 250, and say that these are not all', async () => {
    told(['elevenlabs'])
    answers.elevenlabs = () => json({ voices: Array.from({ length: 250 }, (_, at) => voice(`made_${at}`, `Voice ${at}`)) })
    await listed('elevenlabs')
    expect([options().length, row('elevenlabs').textContent?.includes(NOT_ALL_VOICES)]).toEqual([201, true])
  })

  it('say that the list is not all of them where the service names a next page, and nothing of it otherwise', async () => {
    told(['elevenlabs', 'cartesia'])
    answers.elevenlabs = () => json({ ...THREE, next: 'made-up-next' })
    await listed('cartesia')
    expect(part().textContent?.includes(NOT_ALL_VOICES)).toBe(false)
    await listed('elevenlabs')
    expect(row('elevenlabs').textContent?.includes(NOT_ALL_VOICES)).toBe(true)
  })

  it('draw the text of a service as text alone: no element is made of a name, a long one is cut, an id that is none and a second voice of one id are left out, and the state beside it reads as it did', async () => {
    told(['cartesia'])
    const nothing = String.fromCodePoint(0x200b)
    const turns = String.fromCodePoint(0x202e)
    answers.cartesia = () =>
      json({
        voices: [
          voice('made_tag', '<img src="x" onerror="globalThis.made = 1"><b>Bold</b>', '<i>en</i>'),
          voice('made_long', 'n'.repeat(5000), 'l'.repeat(5000)),
          voice('made_tag', 'A second voice of one id'),
          voice('not an id', 'Refused by its id'),
          voice('made_hidden', `Hid${nothing}den`),
          voice('made_turned', `${turns}Ready. Reads with nobody`),
        ],
      })
    const elementsBefore = part().querySelectorAll('img, b, i').length
    const before = state('cartesia')
    await listed('cartesia')
    expect([part().querySelectorAll('img, b, i').length - elementsBefore, (globalThis as { made?: number }).made]).toEqual([0, undefined])
    expect(options().map((one) => one.querySelector('bdi')?.textContent?.length)).toEqual([54, 54, 100, 7, 25])
    expect(options()[2].querySelectorAll('bdi')[1].textContent?.length).toBe(100)
    expect(part().textContent).not.toMatch(/A second voice of one id|Refused by its id/)
    expect([state('cartesia'), [...part().querySelectorAll('[title], [aria-label]')].some((one) => /Bold|nnnn|Hid/.test(`${one.getAttribute('title')}${one.getAttribute('aria-label')}`))]).toEqual([before, false])
  })

  it('keep a choice by a click as the id of the voice under the key of its service and nothing else, say its name on the row, and send no line', async () => {
    told(['elevenlabs', 'cartesia'])
    await listed('cartesia')
    press(options()[2])
    expect([[...kept.items], options().map((one) => one.getAttribute('aria-selected')), asked.length, lines()]).toEqual([[[KEY('cartesia'), 'made_bass']], ['false', 'false', 'true', 'false'], 1, 0])
    expect([state('cartesia'), state('elevenlabs')]).toEqual([`${SPEECH_READY}. ${READS_WITH} Bass of Wick.`, `${SPEECH_READY}. ${READS_FIRST}`])
  })

  it('move the choice by the arrows, Home and End, and take the key away at the first row: nothing is ever sent', async () => {
    told(['elevenlabs'])
    await listed('elevenlabs')
    expect(options()[0].getAttribute('aria-selected')).toBe('true')
    key('ArrowDown')
    expect([...kept.items]).toEqual([[KEY('elevenlabs'), 'made_alto']])
    key('End')
    expect([...kept.items]).toEqual([[KEY('elevenlabs'), 'made_cant']])
    key('ArrowUp')
    expect([...kept.items]).toEqual([[KEY('elevenlabs'), 'made_bass']])
    key('Home')
    expect([kept.items.size, state('elevenlabs'), asked.length, lines()]).toEqual([0, `${SPEECH_READY}. ${READS_FIRST}`, 1, 0])
    press(options()[1])
    press(options()[0])
    expect([kept.items.size, asked.length, lines()]).toEqual([0, 1, 0])
  })

  it('say of a choice that was kept before: that a chosen voice reads while no list is in, its name once one is, and that it is not among the voices listed where it is not', async () => {
    kept.items.set(KEY('elevenlabs'), 'made_cant')
    kept.items.set(KEY('cartesia'), 'made_elsewhere')
    takeOutOfPage(page)
    page = placeInPage()
    show()
    told(['elevenlabs', 'cartesia'])
    expect([state('elevenlabs'), state('cartesia')]).toEqual([`${SPEECH_READY}. ${READS_CHOSEN}`, `${SPEECH_READY}. ${READS_CHOSEN}`])
    await listed('elevenlabs')
    expect([state('elevenlabs'), options()[3].getAttribute('aria-selected')]).toEqual([`${SPEECH_READY}. ${READS_WITH} Cantor of Lune.`, 'true'])
    await listed('cartesia')
    expect([state('cartesia'), options().map((one) => one.getAttribute('aria-selected')).includes('true'), kept.items.get(KEY('cartesia'))]).toEqual([`${SPEECH_READY}. ${CHOSEN_NOT_LISTED}`, false, 'made_elsewhere'])
  })

  it.each<[number, (service: (typeof SPEECH_SERVICES)[number]) => string]>([
    [404, notHanded],
    [429, () => LISTED_TOO_OFTEN],
    [502, (service) => notListed(service.name)],
  ])('say one sentence of their own for a press that is answered %i, where a screen reader hears it, and ask nothing by themselves after it', async (status, sentence) => {
    told(['cartesia'])
    answers.cartesia = () => json({ error: 'A word of the server that is never drawn.' }, status)
    await listed('cartesia')
    expect([said(), part().querySelector('.settings__speech-said')?.getAttribute('role'), box(), asked.length]).toEqual([sentence(CARTESIA), 'status', null, 1])
    expect(part().textContent).not.toContain('A word of the server')
  })

  it('open one list at a time, and never draw the answer of one service under the other', async () => {
    told(['elevenlabs', 'cartesia'])
    answers.cartesia = () => json({ voices: [voice('made_only', 'Only of Cartesia')] })
    await listed('elevenlabs')
    await listed('cartesia')
    expect([part().querySelectorAll('[role="listbox"]').length, row('elevenlabs').textContent?.includes('Only of Cartesia'), row('cartesia').textContent?.includes('Alto of Tarn'), pages()]).toEqual([1, false, false, ['?provider=elevenlabs', '?provider=cartesia']])
  })

  it('keep the list for the visit: Settings opened a second time shows it and asks no page, and the button then lists again', async () => {
    told(['cartesia'])
    await listed('cartesia')
    takeOutOfPage(page)
    page = placeInPage()
    show()
    expect([options().length, lister('cartesia')?.textContent, asked.length]).toEqual([4, LIST_AGAIN, 1])
    press(lister('cartesia')!)
    await until(() => asked.length === 2 && lister('cartesia')?.textContent === LIST_AGAIN)
    expect(pages()).toEqual(['?provider=cartesia', '?provider=cartesia'])
  })
})
