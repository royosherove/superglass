import { describe, expect, it } from 'vitest'
import { madeUp } from '../../src/voice/aloud/testing/kindsByWays'
import { ANSWER_MS, askOnly } from './aloud/ask'
import { cartesia } from './aloud/cartesia'
import { elevenLabs } from './aloud/elevenlabs'
import { keyLook, withoutOwnKey } from './speechServices'
import { IDS, KEYS, NEAR_A_KEY, OLDER_NAME, PASSED_OVER, keyedStandIns, say, unhurried } from './testing/keyedStandIns'
import type { Id } from './testing/keyedStandIns'

/** What a voice is named by, and the longest id that the route takes. */
const ID_SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'
const MOST_ID = 100
/** The keys of the server of this file. */
const ALL_KEYS = [KEYS.elevenlabs, KEYS.cartesia, PASSED_OVER]
/** Ids near each key of the server that hold none. */
const NEAR_IDS = ALL_KEYS.flatMap((key) => NEAR_A_KEY.map(([, write]) => write(key)))
/** Where the ids near a key stand among the seeded ones. */
const NEAR_FROM = 40
/** One seeded id of every length from 1 to the longest, the ids near a key in the place of some: the same for the same service. */
function honestIds(id: Id): string[] {
  const seeded = Array.from({ length: MOST_ID }, (_, at) => madeUp(at + 1, 3011 + at + IDS.indexOf(id) * 500, ID_SIGNS))
  return seeded.map((one, at) => NEAR_IDS[at - NEAR_FROM] ?? one)
}
/** The longest that a row may take: it sends twice as many lines as it has ids, one after the other. */
const HONEST_ROW_MS = 250_000

describe('a voice that holds no key of the server in any writing', () => {
  it.each(IDS)(`reaches %s to the byte as a service that looks for no key is sent it: ${MOST_ID} seeded ids of 1 to ${MOST_ID} signs, ${NEAR_IDS.length} of them near a key`, async (id) => {
    const { at, env, received, requests } = await keyedStandIns()
    const make = id === 'cartesia' ? cartesia : elevenLabs
    // The service as it is made without the look for the keys of the server: its own asker, its own key, its voices freed of that key.
    const plain = await unhurried({}, [withoutOwnKey(make(askOnly([{ host: '127.0.0.1', port: at[id].port }], ANSWER_MS), KEYS[id], at[id].url), KEYS[id])])
    const looking = await unhurried({ ...env, [OLDER_NAME]: PASSED_OVER })
    const ids = honestIds(id)
    const look = keyLook(ALL_KEYS)
    expect(new Set(ids).size).toBe(MOST_ID)
    expect(ids.filter((one) => !/^[A-Za-z0-9_-]{1,100}$/.test(one) || look.written(one))).toEqual([])
    expect([Math.min(...ids.map((one) => one.length)), Math.max(...ids.map((one) => one.length))]).toEqual([1, MOST_ID])
    for (const voice of ids) {
      const [asPlain, asLooking] = [await say(plain, id, voice), await say(looking, id, voice)]
      expect([asLooking.status, asLooking.body]).toEqual([asPlain.status, asPlain.body])
    }
    const sent = requests(id)
    expect(received()[id]).toBe(2 * MOST_ID)
    const [asPlain, asLooking] = [0, 1].map((turn) => sent.filter((_, nth) => nth % 2 === turn))
    expect(asLooking).toEqual(asPlain)
    // These ids are not all one: each request names its own.
    expect(new Set(asPlain.map(({ path, body }) => path + body)).size).toBe(MOST_ID)
  }, HONEST_ROW_MS)
})
