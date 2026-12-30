import { describe, expect, it, vi } from 'vitest'
import type { Press } from './press'
import { ASK_EVERY_MS, createPressing, SILENT_MS } from './pressing'
import type { PressingDeps, Sent } from './pressing'
import { HOLDS, NOT_ANSWERED, SILENT } from './words'

type Kept = Parameters<PressingDeps['keep']>[0]
const running = (step: string, then?: string[]) => ({ state: 'running', version: '0.4.0', step, ...(then && { then }) })
const FAILED: Press = { state: 'failed', version: '0.4.0', says: 'It failed.', line: null, again: true }

/** A page with a server that answers what the row says, a clock of its own and a stream. */
function page({ sent = { began: true } as Sent, kept = null as Kept, held = null as string | null, stays = HOLDS.unsaved as string } = {}) {
  let at = 0
  let due: (() => void) | null = null
  let heard = (_data: string): void => undefined
  const state = { answer: null as unknown, asked: 0, sent: [] as string[], kept, loads: 0, held, streams: 0 }
  const it = createPressing({
    send: async (version) => (state.sent.push(version), sent),
    readAnswer: async () => ((state.asked += 1), state.answer),
    hear: (to) => {
      heard = to
      state.streams += 1
      return () => void ((state.streams -= 1), (heard = () => undefined))
    },
    heldBy: () => state.held,
    loadAgain: async () => ((state.loads += 1), stays),
    keep: (pressed) => void (state.kept = pressed),
    kept: () => state.kept?.version ?? null,
    later: (run, ms) => {
      expect(ms).toBe(ASK_EVERY_MS)
      due = run
      return () => void (due = null)
    },
    now: () => at,
  })
  return {
    state,
    it,
    now: () => it.store.getState(),
    hears: (said: unknown) => heard(typeof said === 'string' ? said : JSON.stringify(said)),
    /** A second goes by: the question that is due is asked, and its answer is this. */
    second: async (answer: unknown, ms = ASK_EVERY_MS) => {
      state.answer = answer
      at += ms
      const run = due
      due = null
      run?.()
      await vi.dynamicImportSettled()
    },
    waits: () => due !== null,
  }
}
const runs = (press: unknown) => ({ version: '0.3.0', press })

describe('a press of Update and restart', () => {
  it('names the version, follows every step from the stream and by a question a second, and loads the page again once the new version answers', async () => {
    const { it: pressing, state, now, hears, second, waits } = page()
    const end = pressing.watch({ state: 'ready' })
    await pressing.press('0.4.0')
    expect([state.sent, now().press]).toEqual([['0.4.0'], { ...running('waiting'), then: [] }])
    hears(running('fetching'))
    expect(now().press).toMatchObject({ step: 'fetching' })
    await second(runs(running('installing')))
    expect(now().press).toMatchObject({ step: 'installing' })
    hears(running('restarting', ['Type /mcp.']))
    // Between the two servers nobody answers.
    await second(null)
    expect([state.loads, state.kept]).toEqual([0, { version: '0.4.0', then: ['Type /mcp.'] }])
    await second({ version: '0.4.0' })
    expect([state.loads, now().over, waits()]).toEqual([1, { version: '0.4.0', stays: HOLDS.unsaved }, false])
    end()
    expect(state.streams).toBe(0)
  })

  it('that the server refuses begins nothing: its sentence stands until the next press', async () => {
    const { it: pressing, state, now, waits } = page({ sent: { began: false, says: 'An agent is working in a chat.' } })
    await pressing.press('0.4.0')
    expect([now().refused, now().press, state.kept, waits()]).toEqual(['An agent is working in a chat.', null, null, false])
  })

  it('that nobody answers says so', async () => {
    const { it: pressing, now, state } = page({ sent: null })
    await pressing.press('0.4.0')
    expect([now().refused, now().sending, state.kept]).toEqual([NOT_ANSWERED, false, null])
  })

  it('is not sent while this page makes a video, and is once it is made', async () => {
    const { it: pressing, state, now } = page({ held: HOLDS.film })
    await pressing.press('0.4.0')
    expect([state.sent, now().refused]).toEqual([[], HOLDS.film])
    state.held = null
    await pressing.press('0.4.0')
    expect([state.sent, now().refused]).toEqual([['0.4.0'], null])
  })

  it('is sent once, however often it is pressed before the answer', async () => {
    const { it: pressing, state } = page()
    await Promise.all([pressing.press('0.4.0'), pressing.press('0.4.0')])
    expect(state.sent).toHaveLength(1)
  })

  it('that failed ends the questions, and a page loaded later finds what happened beside the news', async () => {
    const { it: pressing, state, now, second, waits } = page()
    await pressing.press('0.4.0')
    await second(runs(FAILED))
    expect([now().press, state.kept, waits(), state.loads]).toEqual([FAILED, null, false, 0])
    await pressing.press('0.4.0')
    expect(now().press).toMatchObject({ state: 'running' })
  })

  it('is over with a sentence where the server gives no answer for a minute', async () => {
    const { it: pressing, now, second, waits } = page()
    await pressing.press('0.4.0')
    await second(null, SILENT_MS - 1)
    expect(now().press).toMatchObject({ state: 'running' })
    await second(null, 1)
    expect([now().press, waits()]).toEqual([{ state: 'failed', version: '0.4.0', says: SILENT, line: null, again: false }, false])
  })

  it('is gone on with where the card stood back for a while', async () => {
    const { it: pressing, state, second, waits } = page()
    const end = pressing.watch({ state: 'ready' })
    await pressing.press('0.4.0')
    end()
    expect(waits()).toBe(false)
    pressing.watch({ state: 'ready' })
    await second({ version: '0.4.0' })
    expect(state.loads).toBe(1)
  })

  it('is forgotten where the server that answers knows of none: it was stopped and started', async () => {
    const { it: pressing, state, now, second, waits } = page()
    await pressing.press('0.4.0')
    await second(runs({ state: 'ready' }))
    expect([now().press, state.kept, waits()]).toEqual([{ state: 'ready' }, null, false])
  })
})

describe('an update that another window began', () => {
  it('is followed, and at its end this page does not load itself again', async () => {
    const { it: pressing, state, now, hears, second } = page()
    pressing.watch(undefined)
    hears('no JSON {')
    hears(running('fetching'))
    expect(now().press).toMatchObject({ step: 'fetching' })
    await second({ version: '0.4.0' })
    expect([state.loads, now().over]).toEqual([0, { version: '0.4.0', stays: null }])
  })

  it('is this page’s own where it was pressed before the page was loaded again by hand', async () => {
    const { it: pressing, state, second } = page({ kept: { version: '0.4.0', then: [] } })
    pressing.watch({ state: 'running', version: '0.4.0', step: 'fetching', then: [] })
    await second({ version: '0.4.0' })
    expect(state.loads).toBe(1)
  })
})
