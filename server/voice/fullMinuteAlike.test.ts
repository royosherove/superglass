import { describe, expect, it } from 'vitest'
import { FAULTS } from './aloud/provider'
import { LINES_AT_ONCE, LINES_A_MINUTE, LISTS_A_MINUTE } from './aloud/routes'
import { KEYS, WRITINGS_OF_AN_ID, keyedStandIns, list, nextOf, say, unhurried } from './testing/keyedStandIns'
import type { Answered } from './testing/keyedStandIns'
import { STAND_IN_VOICES, manyVoices } from './testing/standInCartesia'
import { ownLine, service } from './testing/voiceServer'

/** A voice that the stand-in of Cartesia has, and one that it does not have. */
const A_VOICE = STAND_IN_VOICES[0].id
const NO_VOICE = 'no-voice-of-the-stand-in'
/** Voices that hold a key of the server: the key of the other service in every writing of an id, and the own key. */
const KEYED = [...WRITINGS_OF_AN_ID.map(([, write]) => write(KEYS.elevenlabs)), KEYS.cartesia]
/** What each stand-in is asked for one list of the route: whether it is ready, then the page. */
const ASKED_A_LIST = 2
/** The longest that a row of a whole minute of lines may take. */
const MINUTE_ROW_MS = 60_000

/** An answer but for the time it was sent: its status, its other heads and its body. */
const said = ({ status, whole }: Answered): string => `${status} ${whole.replace(/\["date","[^"]*"\],?/, '')}`
/** The sentence and the wait of an answer that tells to wait. */
const waitOf = ({ status, body }: Answered): [number, string] => [status, (JSON.parse(body) as { error: string }).error]

/** A line that the stand-in of Cartesia holds without an answer until the row cuts it. */
function heldLine(url: string, page: Record<string, string> = {}): { cut(): Promise<unknown> } {
  const cutIn = new AbortController()
  const answer = fetch(`${url}/api/voice/aloud`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...ownLine(url), ...page },
    body: JSON.stringify({ provider: 'cartesia', voice: A_VOICE, text: 'Add a gate after the builder.' }),
    signal: cutIn.signal,
  }).catch(() => 'cut')
  return { cut: () => (cutIn.abort(), answer) }
}

/** Every voice of the row, asked one after the other: each is answered as the voice that the service does not have is. */
async function answeredAlike(url: string, sentence: string): Promise<void> {
  const honest = await say(url, 'cartesia', NO_VOICE)
  expect(waitOf(honest)).toEqual([429, sentence])
  for (const voice of [A_VOICE, ...KEYED]) expect(said(await say(url, 'cartesia', voice)), voice).toBe(said(honest))
}

describe('a line that is not taken now', () => {
  it(`is answered alike in a minute that is full, whatever its voice: after ${LINES_A_MINUTE} lines a voice that the service has, one that it does not have and ${KEYED.length} that hold a key are told to wait, and no service is asked`, async () => {
    const { env, received } = await keyedStandIns()
    const url = await service(env, true, { now: () => 0 })
    for (let at = 0; at < LINES_A_MINUTE; at++) expect((await say(url, 'cartesia', A_VOICE)).status).toBe(200)
    await answeredAlike(url, `This server reads at most ${LINES_A_MINUTE} lines aloud in a minute.`)
    expect(received()).toEqual({ elevenlabs: 0, cartesia: LINES_A_MINUTE })
  }, MINUTE_ROW_MS)

  it('is answered alike while a line of its page is being read, whatever its voice, and no service is asked', async () => {
    const { at, env, received } = await keyedStandIns()
    const url = await unhurried(env)
    at.cartesia.next({ silent: true })
    const line = heldLine(url)
    await expect.poll(() => at.cartesia.held()).toBe(1)
    await answeredAlike(url, 'One line at a time: the last one is still being read.')
    expect(received()).toEqual({ elevenlabs: 0, cartesia: 1 })
    expect(await line.cut()).toBe('cut')
  })

  it(`is answered alike while ${LINES_AT_ONCE} lines of other pages are being read, whatever its voice, and no service is asked`, async () => {
    const { at, env, received } = await keyedStandIns()
    const url = await unhurried(env)
    const lines: ReturnType<typeof heldLine>[] = []
    for (let nth = 0; nth < LINES_AT_ONCE; nth++) {
      at.cartesia.next({ silent: true })
      lines.push(heldLine(url, { 'X-Superglass-Client': `page-${nth}` }))
      await expect.poll(() => at.cartesia.held()).toBe(nth + 1)
    }
    await answeredAlike(url, 'This server is reading as many lines as it can. Try again in a moment.')
    expect(received()).toEqual({ elevenlabs: 0, cartesia: LINES_AT_ONCE })
    expect(await Promise.all(lines.map((line) => line.cut()))).toEqual(lines.map(() => 'cut'))
  })
})

describe('a minute that has room for one line more', () => {
  it(`keeps its room through ${KEYED.length * 4} voices that hold a key: ${LINES_A_MINUTE - 1} lines, those voices, then one line is spoken and the next is told to wait`, async () => {
    const { env, received } = await keyedStandIns()
    const url = await service(env, true, { now: () => 0 })
    for (let at = 0; at < LINES_A_MINUTE - 1; at++) expect((await say(url, 'cartesia', A_VOICE)).status).toBe(200)
    for (let at = 0; at < KEYED.length * 4; at++) expect((await say(url, 'cartesia', KEYED[at % KEYED.length])).status).toBe(FAULTS['no-such-voice'].status)
    expect((await say(url, 'cartesia', A_VOICE)).status).toBe(200)
    expect(waitOf(await say(url, 'cartesia', A_VOICE))).toEqual([429, `This server reads at most ${LINES_A_MINUTE} lines aloud in a minute.`])
    expect(received()).toEqual({ elevenlabs: 0, cartesia: LINES_A_MINUTE })
  }, MINUTE_ROW_MS)
})

describe('a list of voices in a minute that is full', () => {
  it(`is answered alike whatever its word after: after ${LISTS_A_MINUTE} lists the first page, a word that the service named, a word that it never named and words that hold a key are told to wait, and no service is asked`, async () => {
    const { env, received } = await keyedStandIns({ cartesia: manyVoices(170) })
    const url = await service(env, true, { now: () => 0 })
    const named = nextOf(await list(url, 'cartesia'))
    expect(named).toBeTypeOf('string')
    for (let nth = 1; nth < LISTS_A_MINUTE; nth++) expect((await list(url, 'cartesia')).status).toBe(200)
    const first = await list(url, 'cartesia')
    expect(waitOf(first)).toEqual([429, `This server lists voices at most ${LISTS_A_MINUTE} times in a minute.`])
    for (const word of [named, 'no-word-of-a-page', ...KEYED]) expect(said(await list(url, 'cartesia', word)), word).toBe(said(first))
    expect(received()).toEqual({ elevenlabs: 0, cartesia: LISTS_A_MINUTE * ASKED_A_LIST })
  })
})
