import { afterEach, describe, expect, it, vi } from 'vitest'
import { LISTS_A_MINUTE } from '../aloud/routes'
import { startedStandIn } from '../testing/standInService'
import { OWN_LIST, service } from '../testing/voiceServer'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** The stretches that the hearing takes of a page in a minute (../index.ts). */
const STRETCHES_A_MINUTE = 80
/** What a stretch that is counted and is no WAV is answered, and what one past the count is. */
const [COUNTED, FULL] = [415, 429]

/** How the date of the machine moves between two askings, in milliseconds. */
const SWINGS: [string, number[]][] = [
  ['an hour back and forth again', [-HOUR, HOUR, HOUR]],
  ['a second back and forth again', [-1_000, 1_000, 1_000]],
  ['back and forth as a saw', Array.from({ length: 12 }, (_, at) => (at % 2 === 0 ? -59_000 : 70_000))],
]

/** The date of the machine as the row sets it. */
function dateOfTheRow() {
  const date = { at: 1_800_000_000_000 }
  vi.spyOn(Date, 'now').mockImplementation(() => date.at)
  return date
}

afterEach(() => void vi.restoreAllMocks())

/** Hands the hearing one stretch that is no WAV: it is counted, and no program is asked. */
async function hear(url: string): Promise<number> {
  const answer = await fetch(`${url}/api/voice/hear`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: 'no sound' })
  await answer.arrayBuffer()
  return answer.status
}

/** Asks for the list of the speech services, as the app's own page does. */
async function list(url: string): Promise<number> {
  const answer = await fetch(`${url}/api/voice/voices`, { headers: OWN_LIST })
  await answer.arrayBuffer()
  return answer.status
}

async function times(count: number, ask: () => Promise<number>): Promise<number[]> {
  const statuses: number[] = []
  for (let at = 0; at < count; at++) statuses.push(await ask())
  return statuses
}

const all = (count: number, status: number): number[] => Array.from({ length: count }, () => status)

describe('the count of a minute of the hearing', () => {
  it.each(SWINGS)('is moved by the clock that the service is handed, and not by the date of the machine: %s', async (_what, moves) => {
    const clock = { at: 4_000 }
    const url = await service({}, true, { now: () => clock.at })
    const date = dateOfTheRow()
    expect(await times(STRETCHES_A_MINUTE, () => hear(url))).toEqual(all(STRETCHES_A_MINUTE, COUNTED))
    for (const move of moves) {
      date.at += move
      expect(await hear(url)).toBe(FULL)
    }
    clock.at += MINUTE - 1
    expect(await hear(url)).toBe(FULL)
    clock.at += 1
    expect(await hear(url)).toBe(COUNTED)
  })
})

describe('a voice service that is handed no clock', () => {
  // A row ends within seconds: on the clock of the process no count of it grows a minute old.
  it.each(SWINGS)('keeps its counts of the hearing and of the lists full while the date of the machine moves: %s', async (_what, moves) => {
    const { provider } = await startedStandIn()
    const url = await service({}, true, { providers: [provider] })
    const date = dateOfTheRow()
    expect(await times(STRETCHES_A_MINUTE, () => hear(url))).toEqual(all(STRETCHES_A_MINUTE, COUNTED))
    expect(await times(LISTS_A_MINUTE, () => list(url))).toEqual(all(LISTS_A_MINUTE, 200))
    const said: number[][] = []
    for (const move of moves) {
      date.at += move
      said.push([await hear(url), await list(url)])
    }
    expect(said).toEqual(moves.map(() => [FULL, FULL]))
  })
})
