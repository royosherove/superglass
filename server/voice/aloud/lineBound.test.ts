import { describe, expect, it } from 'vitest'
import { plainPage, rowClock } from '../testing/plainPage'
import { startedStandIn } from '../testing/standInService'
import { ownLine, service } from '../testing/voiceServer'
import { LINES_AT_ONCE, LINE_MS, MOST_SOUND_BYTES } from './routes'

const LINE = { provider: 'stand-in', voice: 'bright', text: 'Put a checker behind the planner.' }

/** The voice service with the service of the tests handed in, on the clock of the row. */
async function road() {
  const clock = rowClock()
  const { speech, provider } = await startedStandIn()
  const url = await service({}, true, { providers: [provider], after: clock.after })
  const next = (name: string) => fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': name, ...ownLine(url) }, body: JSON.stringify(LINE) })
  return { clock, speech, url, next }
}

describe('the bound of a whole line', () => {
  it('is five minutes, asked of the clock when the line takes its place', async () => {
    const { clock, speech, url } = await road()
    speech.next({ endless: true, pauseMs: 0 })
    plainPage(url, 'desk', LINE)
    await expect.poll(() => clock.standing(LINE_MS)).toHaveLength(1)
    expect(LINE_MS).toBe(300_000)
  })

  it('frees the places of four pages that take none of their sound, and ends their requests to the service', async () => {
    const { clock, speech, url, next } = await road()
    for (let at = 0; at < LINES_AT_ONCE; at++) {
      speech.next({ endless: true, pauseMs: 0 })
      plainPage(url, `desk-${at}`, LINE)
    }
    await expect.poll(() => speech.asked).toHaveLength(LINES_AT_ONCE)
    await expect.poll(() => clock.standing(LINE_MS)).toHaveLength(LINES_AT_ONCE)
    expect((await next('a-fifth-desk')).status).toBe(429)
    expect(speech.asked.map(({ ended }) => ended)).toEqual([false, false, false, false])
    for (const wait of clock.standing(LINE_MS)) wait.over()
    await expect.poll(() => speech.asked.map(({ ended }) => ended)).toEqual([true, true, true, true])
    const fifth = await next('a-fifth-desk')
    expect([fifth.status, (await fifth.arrayBuffer()).byteLength]).toEqual([200, 44 + 3 * 320])
    expect(clock.standing(LINE_MS)).toEqual([])
  })

  it('never ends a line that ended before it: a page that takes its sound slowly gets every byte, and the wait is called off', async () => {
    const { clock, speech, url, next } = await road()
    speech.next({ endless: true, pauseMs: 0 })
    const page = plainPage(url, 'desk', LINE)
    await expect.poll(() => clock.standing(LINE_MS)).toHaveLength(1)
    const [wait] = clock.standing(LINE_MS)
    page.takeSlowly(2)
    await expect.poll(() => page.sound(), { timeout: 30_000 }).toBe(MOST_SOUND_BYTES)
    await expect.poll(() => clock.standing(LINE_MS)).toEqual([])
    // Fired late all the same, it ends nothing: the connection of the page stays open and reads its next line.
    wait.over()
    expect((await next('desk')).status).toBe(200)
    expect(page.closed()).toBe(false)
  })

  it('ends a line that goes on past it, though its page took a little of the sound now and then', async () => {
    const { clock, speech, url, next } = await road()
    speech.next({ endless: true, pauseMs: 0 })
    const page = plainPage(url, 'desk', LINE)
    for (let round = 1; round <= 3; round++) {
      page.take(64 * 1024)
      await expect.poll(() => page.taken()).toBeGreaterThanOrEqual(round * 64 * 1024)
    }
    expect([page.closed(), speech.asked.map(({ ended }) => ended)]).toEqual([false, [false]])
    expect((await next('desk')).status).toBe(429)
    for (const wait of clock.standing(LINE_MS)) wait.over()
    await expect.poll(() => speech.asked.map(({ ended }) => ended)).toEqual([true])
    expect((await next('desk')).status).toBe(200)
  })
})
