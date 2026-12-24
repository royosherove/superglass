import { describe, expect, it } from 'vitest'
import { startedStandIn } from '../testing/standInService'
import { OWN_LIST, service } from '../testing/voiceServer'
import { FAULTS } from './provider'
import type { Voice } from './provider'
import { MOST_PLACES, MOST_VOICES } from './routes'

const MINUTE = 60_000
const FAILED = [502, { error: FAULTS.failed.error }]
/** What a made page throws where it cannot be read: no answer may carry it. */
const THROWN = 'laid over'

/**
 * The voice service handed the service of the tests and, under the name `made`, one that answers the page of the
 * row. Its clock is the row's: a row that asks more lists than a server takes in a minute moves it on.
 */
async function road(page?: unknown) {
  const clock = { at: 9_000 }
  const { speech, provider } = await startedStandIn()
  const url = await service({}, true, { providers: [{ ...provider, id: 'made', voices: () => Promise.resolve(page as never) }, provider], now: () => clock.at })
  /** The page of voices of a service, as the app's own page asks for it: its status and its body as text. */
  const list = async (of = 'made') => {
    const answer = await fetch(`${url}/api/voice/voices?provider=${of}`, { headers: OWN_LIST })
    return { status: answer.status, text: await answer.text() }
  }
  return { clock, speech, list }
}

const thrown = (): never => {
  throw new Error(THROWN)
}

const VOICE: Voice = { id: 'harbour', name: 'Harbour', language: 'en-GB' }
const OTHER: Voice = { id: 'meadow_2', name: 'Meadow', language: 'nl-NL' }

describe('what a service hands as a page of voices', () => {
  it('is read once: a page whose voices cannot be read a second time is answered whole', async () => {
    let read = 0
    const { list } = await road({ get voices() { return read++ > 0 ? thrown() : [VOICE, OTHER] }, next: 'page-2' })
    const { status, text } = await list()
    expect([status, JSON.parse(text)]).toEqual([200, { voices: [VOICE, OTHER], next: 'page-2' }])
  })

  it('is asked once for its voices, for its next and for each field of a voice', async () => {
    const asked = { voices: 0, next: 0, id: 0, name: 0, language: 0 }
    const voice = { get id() { return asked.id++, VOICE.id }, get name() { return asked.name++, VOICE.name }, get language() { return asked.language++, VOICE.language } }
    const { list } = await road({ get voices() { return asked.voices++, [voice] }, get next() { return asked.next++, 'page-2' } })
    const { status, text } = await list()
    expect(asked).toEqual({ voices: 1, next: 1, id: 1, name: 1, language: 1 })
    expect([status, JSON.parse(text)]).toEqual([200, { voices: [VOICE], next: 'page-2' }])
  })

  it('is walked as far as the 200th voice that the app is told of: of a list of 70,000 voices the fields of 200 are read', async () => {
    let read = 0
    const voices = Array.from({ length: 70_000 }, (_, at) => ({ get id() { return read++, `pier-${at}` }, name: `Pier ${at}`, language: 'en-GB' }))
    const { list } = await road({ voices })
    const { status, text } = await list()
    expect(read).toBe(MOST_VOICES)
    const told = (JSON.parse(text) as { voices: Voice[] }).voices
    expect([status, told.length, told[MOST_VOICES - 1]]).toEqual([200, MOST_VOICES, { id: 'pier-199', name: 'Pier 199', language: 'en-GB' }])
  })

  it.each<[string, () => unknown]>([
    ['its voices', () => ({ get voices() { return thrown() } })],
    ['one voice of its list', () => ({ voices: [VOICE, { ...OTHER, get id() { return thrown() } }] })],
    ['its next', () => ({ voices: [VOICE], get next() { return thrown() } })],
    ['anything of its list', () => ({ voices: new Proxy([VOICE], { get: thrown, has: thrown, ownKeys: thrown, getOwnPropertyDescriptor: thrown }) })],
  ])('is a service that failed where %s cannot be read at all, and the next list of the page is answered', async (_what, page) => {
    const { list } = await road(page())
    const { status, text } = await list()
    expect(text).not.toContain(THROWN)
    expect([status, JSON.parse(text)]).toEqual(FAILED)
    expect((await list('stand-in')).status).toBe(200)
  })
})

/** A list that says this length and holds at each place what `place` answers; it counts how often its length and its places are asked. */
function listThatSays(length: unknown, place: (at: number) => unknown = () => null) {
  const asked = { length: 0, places: 0 }
  const voices = new Proxy<unknown[]>([], {
    get(list, key, self) {
      if (key === 'length') return asked.length++, length
      return typeof key === 'string' && /^\d+$/.test(key) ? (asked.places++, place(Number(key))) : Reflect.get(list, key, self)
    },
  })
  return { asked, voices }
}

describe('the walk of a list of voices', () => {
  it('looks at 10,000 places at the most: of a million places the voice at the last place looked at is told, and the one after it is not read', async () => {
    const { asked, voices } = listThatSays(1_000_000, (at) => (at === MOST_PLACES - 1 ? VOICE : at === MOST_PLACES ? OTHER : null))
    const { list } = await road({ voices })
    const { status, text } = await list()
    expect(asked).toEqual({ length: 1, places: MOST_PLACES })
    expect(MOST_PLACES).toBe(10_000)
    expect([status, JSON.parse(text)]).toEqual([200, { voices: [VOICE] }])
  })

  it.each<[string, unknown, number]>([
    ['says no end', Number.POSITIVE_INFINITY, MOST_PLACES],
    ['is no number', 'a great many', 0],
    ['is under nought', -1, 0],
    ['is the text of a number', '3', 3],
  ])('ends where the length of the list %s', async (_what, length, places) => {
    const { asked, voices } = listThatSays(length)
    const { list } = await road({ voices })
    const { status, text } = await list()
    expect(asked).toEqual({ length: 1, places })
    expect([status, JSON.parse(text)]).toEqual([200, { voices: [] }])
  })

  it('takes the length as a number once: a length that is an object is turned into its number one time for three places', async () => {
    let turned = 0
    const { asked, voices } = listThatSays({ valueOf: () => (turned++, 3) }, () => VOICE)
    const { list } = await road({ voices })
    const { status, text } = await list()
    expect([turned, asked]).toEqual([1, { length: 1, places: 3 }])
    expect([status, JSON.parse(text)]).toEqual([200, { voices: [VOICE, VOICE, VOICE] }])
  })
})

/** How a page of voices was reckoned before its reading moved: the yardstick of the rows below. */
const asBefore = (() => {
  const VOICE_ID = /^[A-Za-z0-9_-]{1,100}$/
  const cut = (text: string): string => [...text.slice(0, 200)].slice(0, 100).join('')
  function known(voice: unknown): Voice | null {
    if (typeof voice !== 'object' || voice === null) return null
    const { id, name, language } = voice as Record<string, unknown>
    if (typeof id !== 'string' || !VOICE_ID.test(id) || typeof name !== 'string' || typeof language !== 'string') return null
    return { id, name: cut(name), language: cut(language) }
  }
  return (page: { voices?: unknown; next?: unknown }): { voices: Voice[]; next?: string } => {
    const voices = (Array.isArray(page.voices) ? page.voices : []).map(known).filter((voice) => voice !== null)
    const { next } = page
    return { voices: voices.slice(0, MOST_VOICES), ...(typeof next === 'string' && next !== '' && next.length <= 200 ? { next } : {}) }
  }
})()

/** Numbers from nought up to one, the same at every run. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0
    return state / 2 ** 32
  }
}

/** A sign of two units, a mark that turns the direction of writing and a line break, made from their numbers. */
const SIGNS = String.fromCodePoint(0x1f3b5, 0x202e, 0x0a)

/** A page of so many voices, with voices that the app is not told of strewn among them. */
function pageOf(count: number, random: () => number): { voices: unknown[]; next?: unknown } {
  const good = (at: number) => ({ id: `quay-${at}`, name: at % 9 === 0 ? `${SIGNS.repeat(40)} ${at}` : `Quay ${at}`, language: at % 2 === 0 ? 'en-GB' : 'pt-BR', sample: `/srv/voices/${at}.wav` })
  const notKnown = (at: number): unknown[] => [{ ...good(at), id: at }, { ...good(at), id: `quay/${at}` }, { id: `quay-${at}`, language: 'en-GB' }, null, `quay-${at}`]
  const voices = Array.from({ length: count }, (_, at) => (random() < 0.3 ? notKnown(at)[Math.floor(random() * 5)] : good(at)))
  return random() < 0.5 ? { voices, next: `after-${count}` } : { voices }
}

describe('a plain page of voices', () => {
  it('is answered byte for byte as it was reckoned before: of nought to 450 voices, of no list, with fields of its own, with a next of every kind', async () => {
    const random = seeded(2_837)
    const pages: unknown[] = [
      ...[0, 1, 7, 199, 200, 201, 320, 450].flatMap((count) => [pageOf(count, random), pageOf(count, random)]),
      { voices: 'none' },
      { voices: { 0: VOICE, length: 1 } },
      {},
      { voices: [VOICE, OTHER], total: 2, service: { voices: [OTHER] }, next: 'page-2', after: 'page-0' },
      { voices: [VOICE], next: 'n'.repeat(201) },
      { voices: [VOICE], next: 'n'.repeat(200) },
      { voices: [VOICE], next: '' },
      { voices: [VOICE], next: 7 },
      { voices: [OTHER], next: SIGNS },
    ]
    const { clock, speech, list } = await road()
    const differ: number[] = []
    for (const [at, page] of pages.entries()) {
      clock.at += MINUTE
      speech.next({})
      speech.next({ voices: page })
      const { status, text } = await list('stand-in')
      if (status !== 200 || text !== JSON.stringify(asBefore(JSON.parse(JSON.stringify(page)) as { voices?: unknown }))) differ.push(at)
    }
    expect(differ).toEqual([])
    expect(pages).toHaveLength(25)
  })
})
