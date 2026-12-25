import { describe, expect, it } from 'vitest'
import { variableWritten } from '../../../src/api/variables.mjs'
import { FEWEST_KEY_SIGNS, speechServices, withoutOwnKey } from '../speechServices'
import { startStandInCartesia } from '../testing/standInCartesia'
import { startStandInElevenLabs } from '../testing/standInElevenLabs'
import type { SpeechProvider, VoicePage } from './provider'

/** A key that no service ever gave: plainly made up, of letters, digits and hyphens, so that it could be the id of a voice. */
const KEY = 'made-up-key-of-no-service-0051'
/** The longest key that a server takes. */
const LONG_KEY = 'made-up-'.padEnd(512, 'x0')

/** Each service behind its stand-in: how it writes a voice and a page, and the variables that hand it to a server. */
const SERVICES = [
  {
    name: 'ElevenLabs',
    names: [variableWritten('ELEVENLABS_API_KEY'), variableWritten('ELEVENLABS_URL')],
    start: startStandInElevenLabs,
    voice: (id: string, name: string, language: string): unknown => ({ voice_id: id, name, labels: { language } }),
    page: (voices: unknown[], next?: string): unknown => ({ voices, has_more: next !== undefined, next_page_token: next ?? null }),
  },
  {
    name: 'Cartesia',
    names: [variableWritten('CARTESIA_API_KEY'), variableWritten('CARTESIA_URL')],
    start: startStandInCartesia,
    voice: (id: string, name: string, language: string): unknown => ({ id, name, language }),
    page: (voices: unknown[], next?: string): unknown => ({ data: voices, has_more: next !== undefined, ...(next === undefined ? {} : { next_page: next }) }),
  },
] as const

/** The page of voices that a server is told by the service that its environment made, where the service answers this page. */
async function told(service: (typeof SERVICES)[number], key: string, voices: unknown[], next?: string): Promise<VoicePage> {
  const standIn = await service.start(key)
  standIn.next({ page: service.page(voices, next) })
  const [made] = speechServices({ [service.names[0]]: key, [service.names[1]]: standIn.url })
  const page = await made.voices()
  if (typeof page === 'string') throw new Error(page)
  expect(standIn.asked).toHaveLength(1)
  return page
}
const ids = (page: VoicePage): unknown[] => page.voices.map((voice) => (voice as { id: unknown }).id)

describe.each(SERVICES)('a page of voices of $name, as the server that was handed its key is told it', (service) => {
  const honest = (at: number): unknown => service.voice(`honest-${at}`, `Honest ${at}`, 'en')

  it.each<[string, (key: string) => unknown, string]>([
    ['as its name', (key) => service.voice('odd-1', key, 'en'), KEY],
    ['inside its name, behind the word Bearer', (key) => service.voice('odd-2', `Bearer ${key} `, 'en'), KEY],
    ['as its language', (key) => service.voice('odd-3', 'Odd', key), KEY],
    ['as its id', (key) => service.voice(key, 'Odd', 'en'), KEY],
    ['in a name of which the first hundred signs alone would be told, the key being 512 signs long', (key) => service.voice('odd-5', `Voice ${key}`, 'en'), LONG_KEY],
  ])('holds no voice that bears the key of the service %s, and the voices around it stand in their order', async (_where, odd, key) => {
    const page = await told(service, key, [honest(1), odd(key), honest(2)])
    expect(ids(page)).toEqual(['honest-1', 'honest-2'])
    expect(JSON.stringify(page)).not.toContain(key.slice(0, 16))
  })

  it('holds no word for the next page that bears the key, and its voices stand', async () => {
    const page = await told(service, KEY, [honest(1), honest(2)], KEY)
    expect([ids(page), page.next]).toEqual([['honest-1', 'honest-2'], undefined])
  })

  it('holds every one of 90 honest voices in their order, and the word for the next page', async () => {
    const voices = Array.from({ length: 90 }, (_, at) => honest(at))
    const page = await told(service, KEY, voices, 'next-page-of-voices')
    expect([ids(page), typeof page.next]).toEqual([voices.map((_, at) => `honest-${at}`), 'string'])
  })
})

describe('a service freed of its own key', () => {
  /** A service that answers this page, and the count of the readings of each text of its voices. */
  function made(page: VoicePage | 'failed') {
    const provider: SpeechProvider = { id: 'made', name: 'Made', keeps: '', ready: async () => true, voices: async () => page, speak: async () => 'failed' }
    return provider
  }

  it('leaves none of 200 honest voices out beside a made-up key, and keeps their order', async () => {
    const voices = Array.from({ length: 200 }, (_, at) => ({ id: `voice-${at}`, name: `Made up ${at}`, language: 'en' }))
    expect(await withoutOwnKey(made({ voices }), KEY).voices()).toEqual({ voices })
  })

  it('reads each text of a voice once: 300 texts of 100 voices, 3,000 signs in all', async () => {
    const read = { texts: 0, signs: 0 }
    const text = (value: string) => ({ get: () => (read.texts++, (read.signs += value.length), value), enumerable: true })
    const voices = Array.from({ length: 100 }, (_, at) => Object.defineProperties({}, { id: text(`voice-0${String(at).padStart(3, '0')}`), name: text('Made up 01'), language: text('en-0000000') }))
    const page = await withoutOwnKey(made({ voices }), KEY).voices()
    expect([typeof page === 'string' ? 0 : page.voices.length, read]).toEqual([100, { texts: 300, signs: 3000 }])
  })

  it(`looks for a key of ${FEWEST_KEY_SIGNS} signs or more: a shorter one leaves nothing out`, async () => {
    const voices = [{ id: 'voice-1', name: 'Seven77 and Eight888', language: 'en' }]
    expect(await withoutOwnKey(made({ voices }), 'Seven77').voices()).toEqual({ voices })
    expect(await withoutOwnKey(made({ voices }), 'Eight888').voices()).toEqual({ voices: [] })
  })

  it('hands on a fault and a page that is no list as the service answered them, and every other door of the service as it is', async () => {
    const odd = { voices: 'none' } as unknown as VoicePage
    expect([await withoutOwnKey(made('failed'), KEY).voices(), await withoutOwnKey(made(odd), KEY).voices()]).toEqual(['failed', odd])
    const service = made({ voices: [] })
    const freed = withoutOwnKey(service, KEY)
    expect([freed.id, freed.name, freed.ready, freed.speak]).toEqual([service.id, service.name, service.ready, service.speak])
  })
})
