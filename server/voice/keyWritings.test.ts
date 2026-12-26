import { describe, expect, it } from 'vitest'
import { LEFT_OUT } from '../../src/voice/aloud/withoutSecrets'
import { FAULTS } from './aloud/provider'
import { LINES_A_MINUTE } from './aloud/routes'
import { FEWEST_KEY_SIGNS, keyLook } from './speechServices'
import type { KeyLook } from './speechServices'
import { IDS, KEYS, NAMES_OF, NEAR_A_KEY, OLDER_NAME, PASSED_OVER, WRITINGS, WRITINGS_OF_AN_ID, keyedStandIns, partsOf, say, unhurried } from './testing/keyedStandIns'
import type { Id } from './testing/keyedStandIns'
import { STAND_IN_VOICES } from './testing/standInCartesia'
import { service } from './testing/voiceServer'

/** The answer of a voice that the service does not have, to the letter. */
const NO_SUCH_VOICE = FAULTS['no-such-voice']
/** An address that no service is made for: no port of this computer. */
const NO_PLACE = 'http://127.0.0.1:0'
/** A voice that the stand-in of Cartesia has. */
const A_VOICE = STAND_IN_VOICES[0].id

describe('the look for a speech key in a voice and in a word for the next page', () => {
  const look = (): KeyLook => keyLook([KEYS.elevenlabs])

  it.each(WRITINGS)('holds a key that is written %s, alone and inside a longer text', (_how, write) => {
    const written = write(KEYS.elevenlabs)
    expect([look().written(written), look().written(`Alto_${written}_Tarn`)]).toEqual([true, true])
  })

  it.each(NEAR_A_KEY)('holds no key in %s', (_what, write) => {
    expect(look().written(write(KEYS.elevenlabs))).toBe(false)
  })

  it(`looks for a key of ${FEWEST_KEY_SIGNS} signs or more: one of ${FEWEST_KEY_SIGNS - 1} is held by no text`, () => {
    const short = 'Gate7ab'
    expect(short).toHaveLength(FEWEST_KEY_SIGNS - 1)
    expect([keyLook([short]).written(`A_${short}_7`), keyLook([`${short}c`]).written(`A_${short}c_7`)]).toEqual([false, true])
  })

  it(`holds a key of ${FEWEST_KEY_SIGNS} signs with fewer letters and digits as it was handed, and in no other writing`, () => {
    const key = 'g-a-t-e7'
    expect(key).toHaveLength(FEWEST_KEY_SIGNS)
    expect([keyLook([key]).written(`A_${key}_7`), keyLook([key]).written('A_GATE7_7')]).toEqual([true, false])
  })

  it('holds in the text of a line a key as it was handed: of the writings, the key itself and the key with a mark behind it', () => {
    const held = WRITINGS.filter(([, write]) => look().whole(`My key is ${write(KEYS.elevenlabs)} today.`)).map(([how]) => how)
    expect(held).toEqual(['as it was handed', 'with a joining mark (U+0301) behind its last letter'])
  })
})

/** The keys that a server holds, each with the environment that hands it beside the two of the stand-ins. */
const HELD: [string, string, NodeJS.ProcessEnv][] = [
  ['the key of ElevenLabs', KEYS.elevenlabs, {}],
  ['the key of Cartesia', KEYS.cartesia, {}],
  ['the key of a service that was not made, because its address is none', KEYS.elevenlabs, { [NAMES_OF.elevenlabs[1]]: NO_PLACE }],
  ['a key under the older name of a variable that is set under both', PASSED_OVER, { [OLDER_NAME]: `  ${PASSED_OVER} ` }],
]

describe.each(HELD)('a voice that holds %s', (_whose, key, more) => {
  const made: readonly Id[] = more[NAMES_OF.elevenlabs[1]] === NO_PLACE ? ['cartesia'] : IDS

  it.each(WRITINGS_OF_AN_ID)('written %s, is answered as a voice that the service does not have, and no service is asked', async (_how, write) => {
    const { env, received } = await keyedStandIns()
    const url = await unhurried({ ...env, ...more })
    for (const asked of made) {
      const answer = await say(url, asked, write(key))
      expect([answer.status, JSON.parse(answer.body)]).toEqual([NO_SUCH_VOICE.status, { error: NO_SUCH_VOICE.error }])
      for (const part of [...partsOf(key), ...partsOf(write(key))]) expect(answer.whole).not.toContain(part)
    }
    expect(received()).toEqual({ elevenlabs: 0, cartesia: 0 })
  })
})

describe('a line whose text holds a key under the older name of a variable that is set under both', () => {
  it('is handed to the service as the sentence that something was left out', async () => {
    const { env, requests } = await keyedStandIns()
    const url = await unhurried({ ...env, [OLDER_NAME]: PASSED_OVER })
    expect((await say(url, 'cartesia', A_VOICE, `My key is ${PASSED_OVER} today.`)).status).toBe(200)
    const sent = requests('cartesia')
    expect(sent).toHaveLength(1)
    expect((JSON.parse(sent[0].body) as { transcript: string }).transcript).toBe(LEFT_OUT)
  })
})

/** The voices of the row of the minute that hold a key. */
const REFUSED_VOICES = 40
/** The longest that the row of the minute may take: it sends seventy-two lines, one after the other. */
const MINUTE_ROW_MS = 90_000

describe('a voice that holds a key of the server, in a minute that does not pass', () => {
  it(`spends none of its ${LINES_A_MINUTE} lines: ${REFUSED_VOICES} such voices, then ${LINES_A_MINUTE} lines are spoken, the next is told to wait, and such a voice is then told to wait as well`, async () => {
    const { env, received } = await keyedStandIns()
    const url = await service(env, true, { now: () => 0 })
    const refused = (at: number): Promise<{ status: number }> => say(url, 'cartesia', WRITINGS_OF_AN_ID[at % WRITINGS_OF_AN_ID.length][1](KEYS.elevenlabs))
    for (let at = 0; at < REFUSED_VOICES; at++) expect((await refused(at)).status).toBe(NO_SUCH_VOICE.status)
    for (let at = 0; at < LINES_A_MINUTE; at++) expect((await say(url, 'cartesia', A_VOICE)).status).toBe(200)
    const late = await say(url, 'cartesia', A_VOICE)
    expect([late.status, (JSON.parse(late.body) as { error: string }).error]).toEqual([429, `This server reads at most ${LINES_A_MINUTE} lines aloud in a minute.`])
    expect((await refused(0)).status).toBe(late.status)
    expect(received()).toEqual({ elevenlabs: 0, cartesia: LINES_A_MINUTE })
  }, MINUTE_ROW_MS)
})
