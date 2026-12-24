import { describe, expect, it } from 'vitest'
import { rowClock } from '../testing/plainPage'
import { startedStandIn } from '../testing/standInService'
import { ownLine, service } from '../testing/voiceServer'
import { ANSWER_MS } from './ask'
import { FAULTS } from './provider'
import type { Sound } from './provider'
import { LINES_AT_ONCE, LINE_MS } from './routes'

const LINE = { provider: 'never', voice: 'calm', text: 'Join the planner to the store.' }

/**
 * The voice service on the clock of the row, handed the service of the tests and, under the name `never`, one
 * whose speak takes no signal and settles only where the row settles it.
 */
async function road() {
  const clock = rowClock()
  const { provider } = await startedStandIn()
  const spoken: { signal: AbortSignal; settle: (sound: Sound) => void }[] = []
  const speak = (_text: string, _voice: string, signal: AbortSignal) => new Promise<Sound>((settle) => void spoken.push({ signal, settle }))
  const url = await service({}, true, { providers: [{ ...provider, id: 'never', speak }, provider], after: clock.after })
  const line = (name: string, to = 'never') =>
    fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': name, ...ownLine(url) }, body: JSON.stringify({ ...LINE, provider: to }) })
  return { clock, spoken, line }
}

const said = async (answer: Response) => [answer.status, ((await answer.json()) as { error?: string }).error]

describe('a service whose speak does not settle', () => {
  it('is answered 503 when the bound of one asking is over: its signal fires, and the next line of the page is read at once', async () => {
    const { clock, spoken, line } = await road()
    const answer = line('bench')
    await expect.poll(() => clock.standing(ANSWER_MS)).toHaveLength(1)
    expect(spoken.map(({ signal }) => signal.aborted)).toEqual([false])
    clock.standing(ANSWER_MS)[0].over()
    expect(await said(await answer)).toEqual([503, FAULTS['no-answer'].error])
    expect(spoken.map(({ signal }) => signal.aborted)).toEqual([true])
    expect(clock.standing(LINE_MS)).toEqual([])
    expect((await line('bench', 'stand-in')).status).toBe(200)
  })

  it('holds no place past that bound: after four such lines a fifth page is read', async () => {
    const { clock, line } = await road()
    const four = Array.from({ length: LINES_AT_ONCE }, (_, at) => line(`bench-${at}`))
    await expect.poll(() => clock.standing(ANSWER_MS)).toHaveLength(LINES_AT_ONCE)
    expect((await line('a-fifth-bench', 'stand-in')).status).toBe(429)
    for (const wait of clock.standing(ANSWER_MS)) wait.over()
    expect((await Promise.all(four)).map(({ status }) => status)).toEqual([503, 503, 503, 503])
    expect((await line('a-fifth-bench', 'stand-in')).status).toBe(200)
  })

  it('never passes on a sound that comes after the bound, and does not begin its walk', async () => {
    const { clock, spoken, line } = await road()
    const answer = line('bench')
    await expect.poll(() => clock.standing(ANSWER_MS)).toHaveLength(1)
    clock.standing(ANSWER_MS)[0].over()
    expect(await said(await answer)).toEqual([503, FAULTS['no-answer'].error])
    let walks = 0
    spoken[0].settle({ type: 'audio/wav', pieces: { [Symbol.asyncIterator]: () => (walks++, { next: () => Promise.resolve({ done: true, value: undefined }) }) } })
    expect((await line('bench', 'stand-in')).status).toBe(200)
    expect(walks).toBe(0)
  })
})
