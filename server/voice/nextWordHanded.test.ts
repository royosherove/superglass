import { describe, expect, it } from 'vitest'
import { ANSWER_MS, askOnly } from './aloud/ask'
import { cartesia } from './aloud/cartesia'
import { elevenLabs } from './aloud/elevenlabs'
import { FAULTS } from './aloud/provider'
import { LISTS_A_MINUTE } from './aloud/routes'
import { MOST_KEPT_WORDS, withoutOwnKey } from './speechServices'
import { IDS, KEYS, OLDER_NAME, PASSED_OVER, WRITINGS, keyedStandIns, list, nextOf, partsOf, unhurried } from './testing/keyedStandIns'
import type { Answered, Id } from './testing/keyedStandIns'
import { manyVoices } from './testing/standInCartesia'
import { service } from './testing/voiceServer'

/** The answer of a list that failed, to the letter. */
const FAILED = FAULTS.failed
const isFailed = ({ status, body }: Answered): boolean => status === FAILED.status && body === JSON.stringify({ error: FAILED.error })
/** So many made-up voices that a list has four pages. */
const WALKED = 170
const PAGES = 4
const VOICES: Record<Id, unknown[]> = {
  elevenlabs: Array.from({ length: WALKED }, (_, at) => ({ voice_id: `walked_${at}`, name: `Walked ${at}`, labels: { language: 'en' } })),
  cartesia: manyVoices(WALKED),
}
/** One page of one voice as each stand-in writes it, with this word for the page that follows. */
const PAGE_WITH: Record<Id, (next: string) => unknown> = {
  elevenlabs: (next) => ({ voices: VOICES.elevenlabs.slice(0, 1), has_more: true, next_page_token: next }),
  cartesia: (next) => ({ data: VOICES.cartesia.slice(0, 1), has_more: true, next_page: next }),
}
/** What each stand-in is asked for one list of the route: whether it is ready, then the page. */
const ASKED_A_LIST = 2
type StandIns = Awaited<ReturnType<typeof keyedStandIns>>

/** The first page of a service, answered by its stand-in with this word for the page that follows. */
async function firstPageNaming(url: string, { at }: StandIns, id: Id, word: string): Promise<Answered> {
  const page = PAGE_WITH[id](word)
  at[id].next({ page }, { page })
  return list(url, id)
}

/** The pages of a list from its first, each asked with the word that the page before named. */
async function walk(url: string, id: Id): Promise<Answered[]> {
  const pages = [await list(url, id)]
  while (pages.length <= PAGES && nextOf(pages[pages.length - 1]) !== undefined) pages.push(await list(url, id, nextOf(pages[pages.length - 1])))
  return pages
}

/** The longest that a row of many lists may take: it asks so many lists, one after the other. */
const boundOf = (lists: number): number => 30_000 + lists * 1_000

describe.each(IDS)('a word for the next page of the voices of %s', (id) => {
  const other = IDS.find((one) => one !== id) as Id

  it('that no page of this server named is answered as a list that failed, and no service is asked', async () => {
    const standIns = await keyedStandIns(VOICES)
    const url = await unhurried(standIns.env)
    for (const word of ['a-word-of-a-program', 'from-50', (VOICES.cartesia[49] as { id: string }).id]) expect(isFailed(await list(url, id, word))).toBe(true)
    expect(standIns.received()).toEqual({ elevenlabs: 0, cartesia: 0 })
  })

  it.each(WRITINGS)('that the service named with a key written %s in it is not told to the page, and is answered as a list that failed with the service asked nothing more', async (_how, write) => {
    const standIns = await keyedStandIns(VOICES)
    const url = await unhurried({ ...standIns.env, [OLDER_NAME]: PASSED_OVER })
    let asked = 0
    for (const key of [KEYS.elevenlabs, KEYS.cartesia, PASSED_OVER]) {
      const first = await firstPageNaming(url, standIns, id, `page_${write(key)}_2`)
      asked += ASKED_A_LIST
      expect([first.status, (JSON.parse(first.body) as { voices: unknown[] }).voices.length, nextOf(first)]).toEqual([200, 1, undefined])
      const answer = await list(url, id, `page_${write(key)}_2`)
      expect(isFailed(answer)).toBe(true)
      for (const part of partsOf(key)) expect(first.whole + answer.whole).not.toContain(part)
      expect(standIns.received()).toEqual({ [id]: asked, [other]: 0 })
    }
  })

  it(`is taken where the server named it: a list of ${PAGES} pages is walked, every request reaches the service to the byte as a service that keeps no word is sent it, and a word goes a second time`, async () => {
    const { at, env, requests } = await keyedStandIns(VOICES)
    const make = id === 'cartesia' ? cartesia : elevenLabs
    const plain = await unhurried({}, [withoutOwnKey(make(askOnly([{ host: '127.0.0.1', port: at[id].port }], ANSWER_MS), KEYS[id], at[id].url), KEYS[id])])
    const looking = await unhurried(env)
    const [asPlain, asLooking] = [await walk(plain, id), await walk(looking, id)]
    expect(asPlain.map((page) => page.status)).toEqual(Array.from({ length: PAGES }, () => 200))
    expect(asLooking.map(({ status, body }) => [status, body])).toEqual(asPlain.map(({ status, body }) => [status, body]))
    const sent = requests(id)
    expect(sent).toHaveLength(2 * PAGES * ASKED_A_LIST)
    expect(sent.slice(PAGES * ASKED_A_LIST)).toEqual(sent.slice(0, PAGES * ASKED_A_LIST))
    // Whether it is ready is one address, and each page has its own.
    expect(new Set(sent.map(({ path }) => path)).size).toBe(PAGES + 1)
    const again = await list(looking, id, nextOf(asLooking[0]))
    expect([again.status, again.body]).toEqual([200, asLooking[1].body])
  })

  it('is taken by the server that named it and for the service that named it: a server that was started anew and the other service answer it as a list that failed, and no service is asked', async () => {
    const standIns = await keyedStandIns(VOICES)
    const first = await unhurried(standIns.env)
    const word = nextOf(await list(first, id))
    expect(typeof word).toBe('string')
    const before = standIns.received()
    expect(isFailed(await list(await unhurried(standIns.env), id, word))).toBe(true)
    expect(isFailed(await list(first, other, word))).toBe(true)
    expect(standIns.received()).toEqual(before)
  })

  it(`is taken while it is one of the newest ${MOST_KEPT_WORDS} that its service named: after one word more the oldest is answered as a list that failed, and the next oldest goes`, async () => {
    const standIns = await keyedStandIns(VOICES)
    const url = await unhurried(standIns.env)
    const words = Array.from({ length: MOST_KEPT_WORDS + 1 }, (_, nth) => `word-of-the-row-${nth}`)
    for (const word of words) expect(nextOf(await firstPageNaming(url, standIns, id, word))).toBe(word)
    const asked = (MOST_KEPT_WORDS + 1) * ASKED_A_LIST
    expect(standIns.received()[id]).toBe(asked)
    expect(isFailed(await list(url, id, words[0]))).toBe(true)
    expect(standIns.received()[id]).toBe(asked)
    expect((await list(url, id, words[1])).status).toBe(200)
    expect(standIns.received()[id]).toBe(asked + ASKED_A_LIST)
  }, boundOf(MOST_KEPT_WORDS + 2))

  it('that its service names a second time is kept once, as the newest', async () => {
    const standIns = await keyedStandIns(VOICES)
    const url = await unhurried(standIns.env)
    const words = Array.from({ length: MOST_KEPT_WORDS + 1 }, (_, nth) => `word-of-the-row-${nth}`)
    // The first word, the others up to the bound, the first once more, and then one word more.
    for (const word of [...words.slice(0, MOST_KEPT_WORDS), words[0], words[MOST_KEPT_WORDS]]) await firstPageNaming(url, standIns, id, word)
    expect((await list(url, id, words[0])).status).toBe(200)
    expect(isFailed(await list(url, id, words[1]))).toBe(true)
  }, boundOf(MOST_KEPT_WORDS + 4))

  it(`spends no list of the minute where it is not taken: twenty such words in a minute that does not pass, then ${LISTS_A_MINUTE} lists are answered and the next is told to wait`, async () => {
    const standIns = await keyedStandIns(VOICES)
    const url = await service(standIns.env, true, { now: () => 0 })
    for (let nth = 0; nth < 20; nth++) expect(isFailed(await list(url, id, nth % 2 === 0 ? `no-word-of-a-page-${nth}` : WRITINGS[nth % WRITINGS.length][1](KEYS[id])))).toBe(true)
    for (let nth = 0; nth < LISTS_A_MINUTE; nth++) expect((await list(url, id)).status).toBe(200)
    const late = await list(url, id)
    expect([late.status, (JSON.parse(late.body) as { error: string }).error]).toEqual([429, `This server lists voices at most ${LISTS_A_MINUTE} times in a minute.`])
    expect(standIns.received()).toEqual({ [id]: LISTS_A_MINUTE * ASKED_A_LIST, [other]: 0 })
  })
})
