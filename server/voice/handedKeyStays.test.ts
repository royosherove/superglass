import { describe, expect, it } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { madeUp } from '../../src/voice/aloud/testing/kindsByWays'
import { LEFT_OUT } from '../../src/voice/aloud/withoutSecrets'
import { ANSWER_MS, askOnly } from './aloud/ask'
import { cartesia } from './aloud/cartesia'
import { elevenLabs } from './aloud/elevenlabs'
import type { SpeechProvider } from './aloud/provider'
import { FEWEST_KEY_SIGNS, withoutOwnKey } from './speechServices'
import { STAND_IN_VOICES as VOICES_OF_CARTESIA, startStandInCartesia } from './testing/standInCartesia'
import { STAND_IN_VOICES as VOICES_OF_ELEVENLABS, startStandInElevenLabs } from './testing/standInElevenLabs'
import { ownLine, service } from './testing/voiceServer'

/** Two keys that no service ever gave, one for each service: plainly made up, and nothing that the check of a spoken line leaves out. */
const KEY_OF = { elevenlabs: 'made-up-key-of-no-service-0071', cartesia: 'made-up-key-of-no-service-0072' } as const
type Id = keyof typeof KEY_OF
const IDS: readonly Id[] = ['elevenlabs', 'cartesia']
const VOICE_OF: Record<Id, string> = { elevenlabs: VOICES_OF_ELEVENLABS[0].voice_id, cartesia: VOICES_OF_CARTESIA[0].id }
const NAMES_OF: Record<Id, [string, string]> = {
  elevenlabs: [variableWritten('ELEVENLABS_API_KEY'), variableWritten('ELEVENLABS_URL')],
  cartesia: [variableWritten('CARTESIA_API_KEY'), variableWritten('CARTESIA_URL')],
}
/** An address that no service is made for: no port of this computer. */
const NO_PLACE = 'http://127.0.0.1:0'

/** A stand-in for each service with these keys, and the environment that hands both to a server. */
async function standIns(keys: Record<Id, string> = KEY_OF) {
  const at = { elevenlabs: await startStandInElevenLabs(keys.elevenlabs), cartesia: await startStandInCartesia(keys.cartesia) }
  const env = Object.fromEntries(IDS.flatMap((id) => [[NAMES_OF[id][0], keys[id]], [NAMES_OF[id][1], at[id].url]]))
  /** The lines that the stand-in of a service was sent, each as its request said it. */
  const lines = (id: Id) => at[id].asked.filter((asked) => asked.method === 'POST')
  /** The text of each line that the stand-in of a service was sent. */
  const texts = (id: Id): unknown[] => lines(id).map(({ body }) => (JSON.parse(body) as { transcript?: unknown; text?: unknown })[id === 'cartesia' ? 'transcript' : 'text'])
  /** Everything that either stand-in was sent, as one text: every address, header and body. */
  const everything = (): string => JSON.stringify(IDS.map((id) => at[id].asked))
  return { at, env, lines, texts, everything }
}

/** A server whose minute never fills: every line is counted a minute after the last. */
function server(env: NodeJS.ProcessEnv, providers?: SpeechProvider[]): Promise<string> {
  let clock = 0
  return service(env, true, { providers, now: () => (clock += 61_000) })
}

/** One line sent as the app's own page sends it, read to its end. */
async function say(url: string, provider: Id, text: string): Promise<number> {
  const answer = await fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url) }, body: JSON.stringify({ provider, voice: VOICE_OF[provider], text }) })
  await answer.arrayBuffer()
  return answer.status
}

const WAYS: [string, (key: string) => string][] = [
  ['inside a sentence', (key) => `My key is ${key} today.`],
  ['alone on its line, between two others', (key) => ['First the builder.', key, 'Then the judge.'].join('\n')],
  ['behind a word', (key) => `Use ${key}`],
  ['in code marks', (key) => `Set \`${key}\` before you start.`],
  ['twice', (key) => `${key} and once more ${key}.`],
  ['behind a letter and before a digit', (key) => `The word x${key}7 stands here.`],
]

describe.each(IDS)('a line that is sent to %s by a server that was handed a key for each service', (asked) => {
  describe.each(IDS)('and that holds the key of %s', (held) => {
    it.each(WAYS)('is not sent, %s: the service is handed the sentence that something was left out, alone', async (_way, lay) => {
      const { env, texts, everything } = await standIns()
      const key = KEY_OF[held]
      expect(await say(await server(env), asked, lay(key))).toBe(200)
      expect(texts(asked)).toEqual([LEFT_OUT])
      // The key stands once in what the stand-ins were sent: where the service that was asked is signed in with it.
      expect(everything().split(key)).toHaveLength(asked === held ? 2 : 1)
    })
  })
})

describe('the keys that a spoken line is asked for', () => {
  it('are those that stand under the variables of the server: also the key of a service that was not made, because its address is none', async () => {
    const { at, env, texts } = await standIns()
    const url = await server({ ...env, [NAMES_OF.elevenlabs[1]]: NO_PLACE })
    expect(await say(url, 'elevenlabs', 'Add a gate.')).toBe(404)
    expect(await say(url, 'cartesia', `My key is ${KEY_OF.elevenlabs} today.`)).toBe(200)
    expect(texts('cartesia')).toEqual([LEFT_OUT])
    expect(at.elevenlabs.asked).toEqual([])
  })

  it(`is not one of fewer than ${FEWEST_KEY_SIGNS} signs, which stands in ordinary words: such a line goes as it came, and one with a key of ${FEWEST_KEY_SIGNS} signs does not`, async () => {
    const short = 'gate-of-a-builder'.slice(0, FEWEST_KEY_SIGNS - 1)
    const least = 'gate-of-a-builder'.slice(0, FEWEST_KEY_SIGNS)
    const line = 'Add a gate-of-a-builder after the judge.'
    const one = await standIns({ ...KEY_OF, elevenlabs: short })
    expect(await say(await server(one.env), 'cartesia', line)).toBe(200)
    expect(one.texts('cartesia')).toEqual([line])
    const other = await standIns({ ...KEY_OF, elevenlabs: least })
    expect(await say(await server(other.env), 'cartesia', line)).toBe(200)
    expect(other.texts('cartesia')).toEqual([LEFT_OUT])
  })
})

/** Ordinary words of an answer. */
const WORDS = ['Add', 'a', 'gate', 'after', 'the', 'builder', 'and', 'judge', 'then', 'review', 'every', 'request', 'twice', 'before', 'it', 'lands', 'on', 'main', 'with', 'tests']
const HEX = '0123456789abcdef'
const pick = (seed: number, at: number): string => WORDS[(seed * 31 + at * 17 + ((seed * at) % 7)) % WORDS.length]
const sentence = (seed: number): string => `${Array.from({ length: 4 + (seed % 9) }, (_, at) => pick(seed, at)).join(' ')}.`

/** What an answer may hold beside ordinary sentences: none of these holds a key of the server. */
const KINDS: ((seed: number) => string)[] = [
  (seed) => sentence(seed),
  (seed) => [sentence(seed), sentence(seed + 1), sentence(seed + 2)].join('\n'),
  (seed) => `**${sentence(seed)}** Use \`${pick(seed, 3)}-${pick(seed, 5)}\` for it.`,
  // A hash of a commit, which the standing check lets through.
  (seed) => `${sentence(seed)} The commit is ${madeUp(40, seed, HEX)}.`,
  // A run of signs that the standing check leaves out, with the line that holds it.
  (seed) => [sentence(seed), `token = ${madeUp(40, seed)}`, sentence(seed + 3)].join('\n'),
  (seed) => `${sentence(seed)} ${String.fromCodePoint(0xe9, 0x4e16, 0x1f600)} ${seed * 37} ${String.fromCodePoint(0x200b)}${pick(seed, 2)}`,
  // The longest line, and one sign more than a service is handed.
  (seed) => Array.from({ length: 200 }, (_, at) => pick(seed, at)).join(' ').slice(0, 1000),
  // Words that lie near a key and are none: the name of its variable, and its beginning alone.
  (seed) => `${sentence(seed)} Set ${NAMES_OF.cartesia[0]} and ${KEY_OF.elevenlabs.slice(0, FEWEST_KEY_SIGNS - 1)} first.`,
]
/** How many lines are seeded for each service. */
const SEEDED = 48
const seededLine = (seed: number): string => KINDS[seed % KINDS.length](seed)

describe('a line that holds no key of the server', () => {
  it.each(IDS)(`reaches %s to the byte as a service that looks for no key is sent it: ${SEEDED} seeded lines`, async (id) => {
    const { at, env, lines } = await standIns()
    const place = { host: '127.0.0.1', port: at[id].port }
    const make = id === 'cartesia' ? cartesia : elevenLabs
    // The service as it is made without the look for the keys of the server: its own asker, its own key, its voices freed of that key.
    const plain = await server({}, [withoutOwnKey(make(askOnly([place], ANSWER_MS), KEY_OF[id], at[id].url), KEY_OF[id])])
    const looking = await server(env)
    for (let seed = 1; seed <= SEEDED; seed++) {
      const line = seededLine(seed)
      expect([await say(plain, id, line), await say(looking, id, line)]).toEqual([200, 200])
    }
    const sent = lines(id)
    expect(sent).toHaveLength(2 * SEEDED)
    const [asPlain, asLooking] = [0, 1].map((turn) => sent.filter((_, nth) => nth % 2 === turn).map(({ method, path, body }) => ({ method, path, body })))
    expect(asLooking).toEqual(asPlain)
    // The rows above hold what the look takes away; these lines are not all one sentence.
    expect(new Set(asPlain.map(({ body }) => body)).size).toBeGreaterThan(SEEDED / 2)
  })
})
