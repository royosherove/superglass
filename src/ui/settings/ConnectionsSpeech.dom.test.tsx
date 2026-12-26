// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { agent } from '../agent/agent'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { previewPlayer, servicesHanded } from '../voice/voice'
import { notHanded, SPEECH_SERVICES } from '../voice/words'
import type { SpeechServiceId } from '../voice/words'
import { HEAR_IT, HEARD_SENTENCE, NOT_HEARD } from './agentVoiceWords'
import { voicesListed } from './ConnectionsPart'
import { CHOSEN_NOT_LISTED, CONNECTIONS_TITLE, FIRST_VOICE, HEAR_STOP, HEAR_WHAT, LIST_AGAIN, LIST_STOP, LIST_VOICES, LIST_WHAT, LISTED_TOO_OFTEN, LOOK, NOT_ALL_VOICES, notListed, READS_CHOSEN, READS_FIRST, READS_WITH, SPEECH_HEADING, SPEECH_READY, SPEECH_WHAT } from './connectionsWords'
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

/**
 * "Hear it" under the open list of a service: when it is drawn, what a press sends, what ends its request and
 * what a press that failed says. A line gets no answer until the page ends its request, unless a row says so.
 */
describe('"Hear it" under the open list of the voices of a speech service', () => {
  const ALOUD = '/api/voice/aloud'
  const WORD_OF_SERVER = 'A word of the server that is never drawn.'
  let line: ReturnType<typeof held>
  let aloud: () => Response | Promise<Response>
  const hearer = (service: SpeechServiceId) => row(service).querySelector<HTMLButtonElement>('.settings__speech-hear button')
  const hearers = () => buttons().filter((one) => one.closest('.settings__speech-hear') !== null)
  const sent = () => asked.filter((one) => one.path === ALOUD).map((one) => JSON.parse(String(one.init?.body)) as unknown)
  const lineOf = (service: SpeechServiceId, id: string) => ({ provider: service, voice: id, text: HEARD_SENTENCE })

  beforeEach(() => {
    const others = globalThis.fetch
    line = held()
    aloud = line.answer
    vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
      if (path !== ALOUD) return others(path, init)
      asked.push({ path, init })
      return aloud()
    })
  })

  afterEach(() => act(() => previewPlayer.stop()))

  it('is not drawn before a list is open; under the open list it is one button, named for a screen reader by its service, with one sentence of what a press sends', async () => {
    told(['elevenlabs', 'cartesia'])
    expect(hearers()).toEqual([])
    await listed('cartesia')
    expect([hearers().length, hearer('cartesia')?.textContent, hearer('cartesia')?.getAttribute('aria-label'), row('cartesia').querySelector('.settings__speech-hear p')?.textContent]).toEqual([1, HEAR_IT, 'Hear it: Cartesia', HEAR_WHAT])
    await listed('elevenlabs')
    expect([hearers().length, hearer('cartesia'), hearer('elevenlabs')?.getAttribute('aria-label'), sent()]).toEqual([1, null, 'Hear it: ElevenLabs', []])
    const attributes = [...part().querySelectorAll('.settings__speech-hear, .settings__speech-hear *')].flatMap((one) => [...one.attributes].map(({ value }) => value))
    expect(attributes.filter((value) => /Alto|Bass|Cantor|made_/.test(value))).toEqual([])
  })

  it('sends at a press one line with the service of its row, the id of the marked row and the one sentence of the app, and says a word of stopping while the line is on its way', async () => {
    told(['elevenlabs', 'cartesia'])
    await listed('cartesia')
    press(options()[2])
    press(hearer('cartesia')!)
    expect(sent()).toEqual([lineOf('cartesia', 'made_bass')])
    expect([hearer('cartesia')?.textContent, hearer('cartesia')?.getAttribute('aria-label'), pages().length, said()]).toEqual([HEAR_STOP, 'Stop: Cartesia', 1, ''])
  })

  it('with the first row marked reads with the first voice of the page', async () => {
    told(['elevenlabs'])
    await listed('elevenlabs')
    press(hearer('elevenlabs')!)
    expect(sent()).toEqual([lineOf('elevenlabs', 'made_alto')])
  })

  it.each([
    ['begins with an entry whose id is none', { voices: [{ id: 12, name: 'No id of a voice' }, voice('made_bass', 'Bass of Wick')] }],
    ['names its first voice by an empty name', { voices: [voice('made_alto', ''), voice('made_bass', 'Bass of Wick')] }],
  ])('is not drawn while the first row is marked where the page %s: nothing is sent until a voice is marked', async (_what, voices) => {
    told(['cartesia'])
    answers.cartesia = () => json(voices)
    await listed('cartesia')
    expect([hearers().length, row('cartesia').textContent?.includes(HEAR_WHAT), sent()]).toEqual([0, false, []])
    press(options().at(-1)!)
    press(hearer('cartesia')!)
    expect(sent()).toEqual([lineOf('cartesia', 'made_bass')])
  })

  it('is not drawn while the voice that is kept is not among the voices listed: the kept value is never sent', async () => {
    kept.items.set(KEY('cartesia'), 'made_elsewhere')
    takeOutOfPage(page)
    page = placeInPage()
    show()
    told(['cartesia'])
    await listed('cartesia')
    expect([hearers().length, row('cartesia').textContent?.includes(HEAR_WHAT), sent()]).toEqual([0, false, []])
  })

  it('leaves the repeats of a held key unanswered', async () => {
    told(['cartesia'])
    await listed('cartesia')
    const down = (repeat: boolean): boolean => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true })
      act(() => void hearer('cartesia')!.dispatchEvent(event))
      return event.defaultPrevented
    }
    expect([down(false), down(true)]).toEqual([false, true])
  })

  it('ends its request at a second press and sends nothing more', async () => {
    told(['cartesia'])
    await listed('cartesia')
    press(hearer('cartesia')!)
    expect(line.ended()).toBe(false)
    press(hearer('cartesia')!)
    expect([line.ended(), sent().length, hearer('cartesia')?.textContent, said()]).toEqual([true, 1, HEAR_IT, ''])
  })

  it.each<[string, () => void | Promise<void>]>([
    ['a pick of another row', () => press(options()[1])],
    ['a press of List again', () => press(lister('cartesia')!)],
    ['the list of the other service opening', () => listed('elevenlabs')],
    ['Settings closing', () => act(() => useUI.getState().openDialog(null))],
    [
      'the page being hidden',
      () => {
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
        act(() => void document.dispatchEvent(new Event('visibilitychange')))
      },
    ],
  ])('ends its request at %s, and sends nothing more', async (_what, does) => {
    told(['elevenlabs', 'cartesia'])
    await listed('cartesia')
    press(options()[2])
    press(hearer('cartesia')!)
    expect(line.ended()).toBe(false)
    await does()
    expect([line.ended(), sent().length]).toEqual([true, 1])
  })

  it.each<[string, number | null, number]>([
    ['the row of the first voice while the first row is marked', null, 1],
    ['the first row while the row of the first voice is marked', 1, 0],
    ['the row that is marked', 2, 2],
  ])('ends its request at a pick of %s, sends nothing more and says its first word again', async (_what, marked, picked) => {
    told(['cartesia'])
    await listed('cartesia')
    if (marked !== null) press(options()[marked])
    press(hearer('cartesia')!)
    expect([line.ended(), hearer('cartesia')?.textContent]).toEqual([false, HEAR_STOP])
    press(options()[picked])
    expect([line.ended(), sent().length, hearer('cartesia')?.textContent]).toEqual([true, 1, HEAR_IT])
  })

  it.each<[string, () => Response | Promise<Response>, string]>([
    ['429', () => json({ error: WORD_OF_SERVER }, 429), LISTED_TOO_OFTEN],
    ['404', () => json({ error: WORD_OF_SERVER }, 404), NOT_HEARD],
    ['502', () => json({ error: WORD_OF_SERVER }, 502), NOT_HEARD],
    ['200 with no sound', () => json({ error: WORD_OF_SERVER }), NOT_HEARD],
    ['nothing: the answer breaks off', () => Promise.reject(new TypeError(WORD_OF_SERVER)), NOT_HEARD],
  ])('says one sentence for a press that is answered %s, where a screen reader hears it and until the next pick, never a word of the server, and asks nothing again', async (_what, answer, sentence) => {
    told(['cartesia'])
    await listed('cartesia')
    aloud = answer
    press(hearer('cartesia')!)
    await until(() => Boolean(said()))
    expect([said(), hearer('cartesia')?.textContent, sent().length, pages().length]).toEqual([sentence, HEAR_IT, 1, 1])
    expect(part().textContent).not.toContain(WORD_OF_SERVER)
    press(options()[2])
    expect([said(), sent().length]).toEqual(['', 1])
  })

  it('never sounds with the sentence of the voices of this computer: a line of either through the one player silences the other', async () => {
    told(['cartesia'])
    await listed('cartesia')
    // What the other part says, through a stand-in of a voice of this computer.
    const other: string[] = []
    const ofThisComputer = { hasVoice: () => true, speak: (_line: string, tell: (news: 'began') => void) => (tell('began'), true), silence: () => void other.push('silenced') }
    act(() => void previewPlayer.say(HEARD_SENTENCE, (news) => other.push(news), ofThisComputer))
    press(hearer('cartesia')!)
    expect([other, sent().length, line.ended()]).toEqual([['began', 'ended', 'silenced'], 1, false])
    act(() => void previewPlayer.say(HEARD_SENTENCE, () => {}, ofThisComputer))
    expect([line.ended(), hearer('cartesia')?.textContent, said(), sent().length]).toEqual([true, HEAR_IT, '', 1])
  })

  it('says nothing where the voice is heard: the button is Hear it again when the sound ends', async () => {
    /** A sound of the page that ends the moment it starts. */
    class Sounds {
      state = 'running'
      destination = {}
      decodeAudioData = () => Promise.resolve({ duration: 1 })
      createBufferSource() {
        const source = { buffer: null, onended: null as (() => void) | null, connect() {}, disconnect() {}, stop() {}, start: () => queueMicrotask(() => source.onended?.()) }
        return source
      }
    }
    vi.stubGlobal('AudioContext', Sounds)
    told(['cartesia'])
    await listed('cartesia')
    aloud = () => new Response(Uint8Array.from([1, 2]), { headers: { 'content-type': 'audio/mpeg' } })
    press(hearer('cartesia')!)
    await until(() => hearer('cartesia')?.textContent === HEAR_IT)
    expect([said(), sent()]).toEqual(['', [lineOf('cartesia', 'made_alto')]])
  })
})

describe('the row of a speech service, for a screen reader', () => {
  it('is a group that the name of its service names and its state describes, to the letter', async () => {
    told(['cartesia'])
    await listed('cartesia')
    press(options()[2])
    const tied = SPEECH_SERVICES.map(({ id }) => [row(id).getAttribute('role'), ...['aria-labelledby', 'aria-describedby'].map((tie) => document.getElementById(row(id).getAttribute(tie) ?? '')?.textContent)])
    expect(tied).toEqual([
      ['group', ELEVEN.name, notHanded(ELEVEN)],
      ['group', CARTESIA.name, `${SPEECH_READY}. ${READS_WITH} Bass of Wick.`],
    ])
  })
})

describe('a voice whose name draws nothing', () => {
  const signs = (...points: number[]): string => String.fromCodePoint(...points)
  /** Names that draw nothing: empty, blanks, signs of no width, marks of direction, a control sign. */
  const NOTHING = ['', '   ', signs(0x200b, 0x200d), signs(0x202e, 0x200f), signs(0x7)]

  it.each(NOTHING.map((name, at) => [at, name] as const))('is shown by its id in its row of the list and in the sentence of the voice that reads: name %i', async (_at, name) => {
    told(['cartesia'])
    answers.cartesia = () => json({ voices: [voice('made_alto', 'Alto of Tarn'), voice('made_mute', name, 'fr-FR')] })
    await listed('cartesia')
    expect(options().map((one) => one.textContent)).toEqual([`${FIRST_VOICE}Alto of Tarn`, 'Alto of Tarnen-GB', 'made_mutefr-FR'])
    press(options()[2])
    expect([state('cartesia'), kept.items.get(KEY('cartesia'))]).toEqual([`${SPEECH_READY}. ${READS_WITH} made_mute.`, 'made_mute'])
  })

  it('is shown by its id after the first row where it is the first voice of the page, and the first row says nothing after it where the page names no first voice', async () => {
    told(['cartesia'])
    answers.cartesia = () => json({ voices: [voice('made_mute', signs(0x200b)), voice('made_bass', 'Bass of Wick')] })
    await listed('cartesia')
    expect(options()[0].textContent).toBe(`${FIRST_VOICE}made_mute`)
    answers.cartesia = () => json({ voices: [voice('made_mute', ''), voice('made_bass', 'Bass of Wick')] })
    press(lister('cartesia')!)
    await until(() => options()[0]?.textContent === FIRST_VOICE)
    expect(options().map((one) => one.textContent)).toEqual([FIRST_VOICE, 'made_muteen-GB', 'Bass of Wicken-GB'])
  })

  it('stays to its letter where it draws: a name of symbols alone is no id', async () => {
    const symbols = signs(0x266a, 0x2605)
    told(['cartesia'])
    answers.cartesia = () => json({ voices: [voice('made_note', symbols)] })
    await listed('cartesia')
    press(options()[1])
    expect([options().map((one) => one.textContent), state('cartesia')]).toEqual([[`${FIRST_VOICE}${symbols}`, `${symbols}en-GB`], `${SPEECH_READY}. ${READS_WITH} ${symbols}.`])
  })
})
