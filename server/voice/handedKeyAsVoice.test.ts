import { describe, expect, it } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { madeUp } from '../../src/voice/aloud/testing/kindsByWays'
import { ANSWER_MS, askOnly } from './aloud/ask'
import { cartesia } from './aloud/cartesia'
import { elevenLabs } from './aloud/elevenlabs'
import { FAULTS } from './aloud/provider'
import type { SpeechProvider } from './aloud/provider'
import { FEWEST_KEY_SIGNS, withoutOwnKey } from './speechServices'
import { STAND_IN_VOICES as VOICES_OF_CARTESIA, startStandInCartesia } from './testing/standInCartesia'
import { STAND_IN_VOICES as VOICES_OF_ELEVENLABS, startStandInElevenLabs } from './testing/standInElevenLabs'
import { ownLine, service } from './testing/voiceServer'

/** Two keys that no service ever gave, one for each service: plainly made up, and each could stand as the id of a voice. */
const KEY_OF = { elevenlabs: 'made-up-key-of-no-service-0081', cartesia: 'made-up-key-of-no-service-0082' } as const
type Id = keyof typeof KEY_OF
const IDS: readonly Id[] = ['elevenlabs', 'cartesia']
const NAMES_OF: Record<Id, [string, string]> = {
  elevenlabs: [variableWritten('ELEVENLABS_API_KEY'), variableWritten('ELEVENLABS_URL')],
  cartesia: [variableWritten('CARTESIA_API_KEY'), variableWritten('CARTESIA_URL')],
}
/** An address that no service is made for: no port of this computer. */
const NO_PLACE = 'http://127.0.0.1:0'
/** What a voice is named by, and the longest id that the route takes. */
const ID_SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'
const MOST_ID = 100
const PLAIN = 'Add a gate after the builder.'

/** A stand-in for each service with these keys, and the environment that hands both to a server. */
async function standIns(keys: Record<Id, string> = KEY_OF) {
  const at = { elevenlabs: await startStandInElevenLabs(keys.elevenlabs), cartesia: await startStandInCartesia(keys.cartesia) }
  const env = Object.fromEntries(IDS.flatMap((id) => [[NAMES_OF[id][0], keys[id]], [NAMES_OF[id][1], at[id].url]]))
  /** How many requests each stand-in received. */
  const received = (): Record<Id, number> => ({ elevenlabs: at.elevenlabs.asked.length, cartesia: at.cartesia.asked.length })
  /** What the stand-in of a service received, each request by its method, its address and its body. */
  const requests = (id: Id) => at[id].asked.map(({ method, path, body }) => ({ method, path, body }))
  return { at, env, received, requests }
}

/** A server whose minute never fills: every line is counted a minute after the last. */
function server(env: NodeJS.ProcessEnv, providers?: SpeechProvider[]): Promise<string> {
  let clock = 0
  return service(env, true, { providers, now: () => (clock += 61_000) })
}

/** One line sent as the app's own page sends it: its status, and its head and body as one text. */
async function say(url: string, provider: Id, voice: string, text = PLAIN): Promise<{ status: number; body: string; whole: string }> {
  const answer = await fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url) }, body: JSON.stringify({ provider, voice, text }) })
  const body = Buffer.from(await answer.arrayBuffer()).toString('latin1')
  return { status: answer.status, body, whole: `${JSON.stringify([...answer.headers])}\n${body}` }
}

/** The answer of a voice that the service does not have, to the letter. */
const NO_SUCH_VOICE = FAULTS['no-such-voice']
const rest = (key: string): string => 'v'.repeat(MOST_ID - key.length)

const PLACES: [string, (key: string) => string][] = [
  ['alone', (key) => key],
  ['between letters', (key) => `Alto${key}Tarn`],
  [`at the head of an id of ${MOST_ID} signs`, (key) => key + rest(key)],
  [`at the end of an id of ${MOST_ID} signs`, (key) => rest(key) + key],
]

describe.each(IDS)('a voice that is asked of %s by a server that was handed a key for each service', (asked) => {
  describe.each(IDS)('and that holds the key of %s', (held) => {
    it.each(PLACES)('%s, is answered as a voice that the service does not have, and no service is asked', async (_place, lay) => {
      const { env, received } = await standIns()
      const url = await server(env)
      const key = KEY_OF[held]
      const half = Math.floor(key.length / 2)
      for (const text of [PLAIN, `My key is ${KEY_OF[asked]} today.`]) {
        const answer = await say(url, asked, lay(key), text)
        expect(answer.status).toBe(NO_SUCH_VOICE.status)
        expect(JSON.parse(answer.body)).toEqual({ error: NO_SUCH_VOICE.error })
        for (const part of [key, key.slice(0, half), key.slice(half)]) expect(answer.whole).not.toContain(part)
      }
      expect(received()).toEqual({ elevenlabs: 0, cartesia: 0 })
    })
  })
})

describe('the keys that a voice is asked for', () => {
  it('are those that stand under the variables of the server: also the key of a service that was not made, because its address is none', async () => {
    const { env, received } = await standIns()
    const url = await server({ ...env, [NAMES_OF.elevenlabs[1]]: NO_PLACE })
    const answer = await say(url, 'cartesia', KEY_OF.elevenlabs)
    expect([answer.status, JSON.parse(answer.body)]).toEqual([NO_SUCH_VOICE.status, { error: NO_SUCH_VOICE.error }])
    expect(received()).toEqual({ elevenlabs: 0, cartesia: 0 })
  })

  it('are looked for whole: a voice that holds a key but for its last sign goes to the service as it came', async () => {
    const { env, received, requests } = await standIns()
    const voice = `Alto${KEY_OF.elevenlabs.slice(0, -1)}`
    await say(await server(env), 'cartesia', voice)
    expect(received()).toEqual({ elevenlabs: 0, cartesia: 1 })
    expect(JSON.stringify(requests('cartesia'))).toContain(voice)
  })

  it(`is not one of fewer than ${FEWEST_KEY_SIGNS} signs: an id that holds such a key goes as it came, and one that holds a key of ${FEWEST_KEY_SIGNS} signs does not`, async () => {
    const short = 'gate-of-a-builder'.slice(0, FEWEST_KEY_SIGNS - 1)
    const least = 'gate-of-a-builder'.slice(0, FEWEST_KEY_SIGNS)
    const voice = 'A_gate-of-a-builder_7'
    const one = await standIns({ ...KEY_OF, elevenlabs: short })
    await say(await server(one.env), 'cartesia', voice)
    expect(one.received()).toEqual({ elevenlabs: 0, cartesia: 1 })
    expect(JSON.stringify(one.requests('cartesia'))).toContain(voice)
    const other = await standIns({ ...KEY_OF, elevenlabs: least })
    expect((await say(await server(other.env), 'cartesia', voice)).status).toBe(NO_SUCH_VOICE.status)
    expect(other.received()).toEqual({ elevenlabs: 0, cartesia: 0 })
  })
})

/** How many ids are seeded for each service. */
const SEEDED = 48
/** Ids that a careless reading takes for something else: names of the prototype, and the ids of the two services. */
const ODD_IDS = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'elevenlabs', 'cartesia', '7', '-', '_']
const OWN_IDS: Record<Id, string[]> = { elevenlabs: VOICES_OF_ELEVENLABS.map((voice) => voice.voice_id), cartesia: VOICES_OF_CARTESIA.map((voice) => voice.id) }
/** The ids of one service: the odd ones, its own, one of each end of the bound, and seeded ones of every length between. */
function seededIds(id: Id): string[] {
  const told = [...ODD_IDS, ...OWN_IDS[id], madeUp(1, 5, ID_SIGNS), madeUp(MOST_ID, 6, ID_SIGNS)]
  const more = Array.from({ length: SEEDED }, (_, seed) => madeUp(2 + ((seed * 37) % (MOST_ID - 2)), seed + 11, ID_SIGNS))
  return [...new Set([...told, ...more])].slice(0, SEEDED)
}
/** The longest that this row may take: it sends twice as many lines as it seeds, one after the other. */
const SEEDED_ROW_MS = 120_000

describe('a voice that holds no key of the server', () => {
  it.each(IDS)(`reaches %s to the byte as a service that looks for no key is sent it: ${SEEDED} seeded ids`, async (id) => {
    const { at, env, received, requests } = await standIns()
    const place = { host: '127.0.0.1', port: at[id].port }
    const make = id === 'cartesia' ? cartesia : elevenLabs
    // The service as it is made without the look for the keys of the server: its own asker, its own key, its voices freed of that key.
    const plain = await server({}, [withoutOwnKey(make(askOnly([place], ANSWER_MS), KEY_OF[id], at[id].url), KEY_OF[id])])
    const looking = await server(env)
    const ids = seededIds(id)
    expect(ids).toHaveLength(SEEDED)
    expect(ids.filter((one) => !/^[A-Za-z0-9_-]{1,100}$/.test(one) || IDS.some((held) => one.includes(KEY_OF[held])))).toEqual([])
    expect([Math.min(...ids.map((one) => one.length)), Math.max(...ids.map((one) => one.length))]).toEqual([1, MOST_ID])
    for (const voice of ids) {
      const [asPlain, asLooking] = [await say(plain, id, voice), await say(looking, id, voice)]
      expect([asLooking.status, asLooking.body]).toEqual([asPlain.status, asPlain.body])
    }
    const sent = requests(id)
    expect(received()[id]).toBe(2 * SEEDED)
    const [asPlain, asLooking] = [0, 1].map((turn) => sent.filter((_, nth) => nth % 2 === turn))
    expect(asLooking).toEqual(asPlain)
    // These ids are not all one: each request names its own.
    expect(new Set(asPlain.map(({ path, body }) => path + body)).size).toBe(SEEDED)
  }, SEEDED_ROW_MS)
})
