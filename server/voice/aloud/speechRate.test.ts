import { describe, expect, it } from 'vitest'
import { rowClock } from '../testing/plainPage'
import { startedStandIn } from '../testing/standInService'
import { OWN_LIST, ownLine, service } from '../testing/voiceServer'
import { ANSWER_MS } from './ask'
import { LINES_A_MINUTE, LINES_AT_ONCE, LISTS_A_MINUTE } from './routes'
import type { After } from './routes'

const LINE = { provider: 'stand-in', voice: 'calm', text: 'Move the reviewer under the gate.' }
const MOST_LINES = 'This server reads at most 30 lines aloud in a minute.'
const MOST_LISTS = 'This server lists voices at most 6 times in a minute.'
const MINUTE = 60_000

/** The voice service with the service of the tests handed in, on a clock that the row moves. */
async function road({ after, boundMs }: { after?: After; boundMs?: number } = {}) {
  const clock = { at: 5_000 }
  const { speech, provider } = await startedStandIn(boundMs)
  const url = await service({}, true, { providers: [provider], after, now: () => clock.at })
  const line = (name: string, headers: Record<string, string> = {}, sent: unknown = LINE, signal?: AbortSignal) =>
    fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': name, ...ownLine(url), ...headers }, body: JSON.stringify(sent), signal })
  const list = (query = '') => fetch(`${url}/api/voice/voices${query}`, { headers: OWN_LIST })
  /** So many lines, each under a name of its own and read to its end: their statuses. */
  const lines = async (count: number, from = 0) => {
    const statuses: number[] = []
    for (let at = from; at < from + count; at++) {
      const answer = await line(`desk-${at}`)
      await answer.arrayBuffer()
      statuses.push(answer.status)
    }
    return statuses
  }
  return { clock, speech, url, line, list, lines }
}

/** The status of a refusal, the seconds and the milliseconds that it says to wait, and its sentence. */
const refusal = async (answer: Response) => {
  const { error, wait } = (await answer.json()) as { error: string; wait: number }
  return [answer.status, answer.headers.get('retry-after'), wait, error]
}

const all = (count: number, status: number) => Array.from({ length: count }, () => status)

describe('the lines that a server has read aloud in a minute', () => {
  it('are thirty at the most, whatever the pages name themselves: the next is told the true wait, and is read once the first is a minute old', async () => {
    const { clock, speech, line, lines } = await road()
    // One line a second: the first at 5,000 on the clock of the row, the thirtieth at 34,000.
    for (let at = 0; at < LINES_A_MINUTE; at++) {
      expect(await lines(1, at)).toEqual([200])
      clock.at += 1_000
    }
    clock.at += 4_500
    expect(await refusal(await line('desk-30'))).toEqual([429, '26', 25_500, MOST_LINES])
    clock.at += 25_499
    expect(await refusal(await line('desk-30'))).toEqual([429, '1', 1, MOST_LINES])
    expect(speech.asked).toHaveLength(30)
    clock.at += 1
    expect(await lines(1, 30)).toEqual([200])
    // The second line is a minute old a second later.
    expect(await refusal(await line('desk-31'))).toEqual([429, '1', 1_000, MOST_LINES])
    expect(speech.asked).toHaveLength(31)
  })

  it('count no request that was refused: a hundred of every kind, and thirty lines are still read', async () => {
    const { speech, url, line, lines } = await road()
    const cutIn = new AbortController()
    const held: Response[] = []
    for (let at = 0; at < LINES_AT_ONCE; at++) {
      speech.next({ pieces: 3_000, pauseMs: 100 })
      held.push(await line(`held-${at}`, {}, LINE, cutIn.signal))
    }
    const refused: Response[] = []
    for (let round = 0; round < 15; round++) {
      refused.push(await fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(LINE) }))
      refused.push(await line('desk', {}, { ...LINE, speed: 2 }))
      refused.push(await line('desk', {}, { ...LINE, provider: 'elsewhere' }))
      refused.push(await line('desk', {}, { ...LINE, text: 'a'.repeat(1_001) }))
      refused.push(await line('desk', { 'Content-Type': 'text/plain' }))
      refused.push(await line('held-0'))
      refused.push(await line('desk'))
    }
    expect(refused.map(({ status }) => status)).toEqual(Array.from({ length: 15 }, () => [403, 400, 404, 413, 415, 429, 429]).flat())
    expect(refused).toHaveLength(105)
    expect(held.map(({ status }) => status)).toEqual(all(LINES_AT_ONCE, 200))
    cutIn.abort()
    await expect.poll(() => speech.asked.every(({ ended }) => ended)).toBe(true)
    expect(await lines(LINES_A_MINUTE - LINES_AT_ONCE)).toEqual(all(26, 200))
    expect(await refusal(await line('desk'))).toEqual([429, '60', 60_000, MOST_LINES])
    expect(speech.asked).toHaveLength(30)
  })
})

describe('the lists of voices that a server has asked for in a minute', () => {
  it('are six at the most, the list of the services and a page of voices alike: the seventh asks the service nothing and is told the true wait', async () => {
    const { clock, speech, list } = await road()
    const refused = [await list('?provider=stand-in&voice=calm'), await list('?provider=elsewhere'), await list(`?provider=stand-in&after=${'a'.repeat(201)}`)]
    expect(refused.map(({ status }) => status)).toEqual([400, 404, 400])
    const six = [await list(), await list(), await list(), await list('?provider=stand-in'), await list('?provider=stand-in'), await list('?provider=stand-in')]
    expect(six.map(({ status }) => status)).toEqual(all(LISTS_A_MINUTE, 200))
    expect(speech.asked).toHaveLength(9)
    clock.at += 12_300
    expect(await refusal(await list())).toEqual([429, '48', 47_700, MOST_LISTS])
    expect(await refusal(await list('?provider=stand-in'))).toEqual([429, '48', 47_700, MOST_LISTS])
    expect(speech.asked).toHaveLength(9)
    clock.at += 47_700
    expect((await list()).status).toBe(200)
  })

  it('take nothing from the thirty lines', async () => {
    const { speech, list, lines } = await road()
    for (let at = 0; at < LISTS_A_MINUTE + 3; at++) await list()
    expect(await lines(LINES_A_MINUTE)).toEqual(all(30, 200))
    expect(speech.asked.filter(({ door }) => door === '/stand-in/speak')).toHaveLength(30)
  })

  it('are not counted on a server that was handed no service: it asks nothing', async () => {
    const url = await service({}, true, { now: () => 5_000 })
    const answers: unknown[] = []
    for (let at = 0; at < 20; at++) answers.push(await (await fetch(`${url}/api/voice/voices`, { headers: OWN_LIST })).json())
    expect(answers).toEqual(Array.from({ length: 20 }, () => ({ providers: [] })))
  })

  it('leave six requests open at a service at the most, where a hundred pages ask at once', async () => {
    const clock = rowClock()
    const { speech, list } = await road({ after: clock.after, boundMs: 60 * MINUTE })
    for (let at = 0; at < LISTS_A_MINUTE; at++) speech.next({ silent: true })
    const statuses: number[] = []
    const answers = Array.from({ length: 100 }, () => list().then((answer) => (statuses.push(answer.status), answer)))
    await expect.poll(() => statuses).toEqual(all(94, 429))
    await expect.poll(() => clock.standing(ANSWER_MS)).toHaveLength(LISTS_A_MINUTE)
    expect(speech.asked.map(({ ended }) => ended)).toEqual(Array.from({ length: LISTS_A_MINUTE }, () => false))
    for (const wait of clock.standing(ANSWER_MS)) wait.over()
    expect((await Promise.all(answers)).filter(({ status }) => status === 200)).toHaveLength(LISTS_A_MINUTE)
  })
})

describe('a clock that is set back an hour while a minute is full', () => {
  const AN_HOUR = 60 * MINUTE

  it('costs the lines one minute at the most: the next is told to wait a minute, asks the stand-in nothing, and is read a minute on', async () => {
    const { clock, speech, line, lines } = await road()
    clock.at = 2 * AN_HOUR
    expect(await lines(LINES_A_MINUTE)).toEqual(all(30, 200))
    clock.at -= AN_HOUR
    expect(await refusal(await line('desk-30'))).toEqual([429, '60', MINUTE, MOST_LINES])
    clock.at += MINUTE - 1
    expect(await refusal(await line('desk-30'))).toEqual([429, '1', 1, MOST_LINES])
    expect(speech.asked).toHaveLength(30)
    clock.at += 1
    expect(await lines(1, 30)).toEqual([200])
  })

  it('costs the lists one minute at the most: the next is told to wait a minute, asks the stand-in nothing, and is answered a minute on', async () => {
    const { clock, speech, list } = await road()
    clock.at = 2 * AN_HOUR
    for (let at = 0; at < LISTS_A_MINUTE; at++) expect((await list()).status).toBe(200)
    clock.at -= AN_HOUR
    expect(await refusal(await list())).toEqual([429, '60', MINUTE, MOST_LISTS])
    expect(await refusal(await list('?provider=stand-in'))).toEqual([429, '60', MINUTE, MOST_LISTS])
    expect(speech.asked).toHaveLength(LISTS_A_MINUTE)
    clock.at += MINUTE
    expect((await list('?provider=stand-in')).status).toBe(200)
  })
})

