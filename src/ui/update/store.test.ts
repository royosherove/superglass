import { describe, expect, it } from 'vitest'
import { NPM_PACKAGE } from '../../name.mjs'
import { ASK_AGAIN_MS, ASK_EVERY_MS, createUpdateNews } from './store'
import type { UpdateNewsDeps } from './store'

/** The store of the card, handed fakes: no row asks a network or a browser, and the clock is the row's own, turned by hand. */

const lineFor = (latest: string): string => `npm install -g ${NPM_PACKAGE}@${latest}`
const NEWER = { state: 'newer', latest: '0.4.0', version: '0.3.0', line: lineFor('0.4.0') }
const NEWS = { latest: '0.4.0', version: '0.3.0', line: lineFor('0.4.0'), way: 'global', whatsNew: [] }
/** A server in its first minute: it looks, and has not heard of the registry yet. */
const NOT_HEARD = { check: 'on', state: 'unknown', version: '0.3.0', latest: null, line: null }
const QUIET_LOAD = { firstCard: false, welcome: false, firstRun: false, practice: false }

interface World {
  mayAsk: boolean
  server: boolean
  answer: unknown
  load: typeof QUIET_LOAD
  /** Nobody sees the page. */
  hidden: boolean
  /** What the browser keeps; `keeps: false` is a browser that can keep nothing. */
  kept: string | null
  keeps: boolean
}

function made(over: Partial<World> = {}) {
  const world: World = { mayAsk: true, server: true, answer: NEWER, load: QUIET_LOAD, hidden: false, kept: null, keeps: true, ...over }
  const asked = { health: 0, update: 0, load: 0 }
  let line: ((up: boolean) => void) | null = null
  let seen: (() => void) | null = null
  /** The clock: what waits on it, and how often the one question of a server that has not heard yet was set to wait. */
  const clock = { now: 0, waits: [] as { at: number; run: () => void }[], set: 0 }
  const deps: UpdateNewsDeps = {
    mayAskServer: () => world.mayAsk,
    serverIsThere: async () => {
      asked.health++
      return world.server
    },
    readAnswer: async () => {
      asked.update++
      return world.answer
    },
    onLine: (heard) => {
      line = heard
      return () => {
        line = null
      }
    },
    load: () => {
      asked.load++
      return world.load
    },
    skipped: () => world.kept,
    skip: (version) => {
      if (world.keeps) world.kept = version
    },
    later: (run, ms) => {
      const wait = { at: clock.now + ms, run }
      if (ms === ASK_AGAIN_MS) clock.set++
      clock.waits.push(wait)
      return () => {
        clock.waits = clock.waits.filter((one) => one !== wait)
      }
    },
    hidden: () => world.hidden,
    onSeen: (heard) => {
      seen = heard
      return () => {
        seen = null
      }
    },
  }
  /** The page is put away, or looked at again. */
  const see = async (sees: boolean): Promise<void> => {
    world.hidden = !sees
    if (sees) seen?.()
    await settled()
  }
  const news = createUpdateNews(deps)
  /** Every question that is under way has ended. */
  const settled = async (): Promise<void> => {
    for (let turn = 0; turn < 10; turn++) await Promise.resolve()
  }
  /** The clock is turned on by so many milliseconds: what was due runs, and what it asked is answered. */
  const turn = async (ms: number): Promise<void> => {
    clock.now += ms
    const due = clock.waits.filter((wait) => wait.at <= clock.now)
    clock.waits = clock.waits.filter((wait) => wait.at > clock.now)
    for (const wait of due) wait.run()
    await settled()
  }
  return { world, asked, news, settled, clock, turn, see, card: () => news.store.getState().card, lineIs: (up: boolean) => line?.(up), heard: () => line !== null || seen !== null }
}

const AN_HOUR = 60 * 60 * 1000

describe('when the page asks its server for news of a newer version', () => {
  it('asks once as the watch begins, and the card is the news of the answer', async () => {
    const page = made()
    page.news.watch()
    await page.settled()
    expect(page.asked).toMatchObject({ health: 1, update: 1 })
    expect(page.card()).toEqual(NEWS)
  })

  it('asks nothing at all where the page may not ask for a server', async () => {
    const page = made({ mayAsk: false })
    page.news.watch()
    await page.settled()
    expect(page.asked).toMatchObject({ health: 0, update: 0 })
    expect(page.card()).toBeNull()
  })

  it('does not ask for the news where no server answered the quiet question', async () => {
    const page = made({ server: false })
    page.news.watch()
    await page.settled()
    expect(page.asked).toMatchObject({ health: 1, update: 0 })
    expect(page.card()).toBeNull()
  })

  it.each([
    ['knows of nothing newer', { ...NEWER, state: 'current', latest: '0.3.0', line: null }],
    ['does not look', { check: 'off', why: 'installed', state: null, version: '0.3.0', latest: null, line: null }],
    ['has not heard yet and does not say that it looks', { ...NOT_HEARD, check: undefined }],
    ['cannot be read', 'not an object {'],
    ['is nothing', null],
  ])('asks no sooner than every page does where the answer %s: once more after ten minutes, and nothing before', async (_, answer) => {
    const page = made({ answer })
    page.news.watch()
    await page.settled()
    expect(page.clock.set).toBe(0)
    await page.turn(ASK_EVERY_MS - 1)
    expect(page.asked).toMatchObject({ health: 1, update: 1 })
    await page.turn(1)
    expect(page.asked).toMatchObject({ health: 2, update: 2 })
  })

  it('asks by no clock where the card stands: nothing waits on the clock, and a day later nothing more was asked', async () => {
    const page = made({ answer: NEWER })
    page.news.watch()
    await page.settled()
    expect(page.clock).toMatchObject({ set: 0, waits: [] })
    await page.turn(24 * AN_HOUR)
    expect(page.asked).toMatchObject({ health: 1, update: 1 })
  })

  it('asks by no clock where no server answered: a day later nothing more was asked', async () => {
    const page = made({ server: false, answer: NOT_HEARD })
    page.news.watch()
    await page.settled()
    expect(page.clock.set).toBe(0)
    await page.turn(24 * AN_HOUR)
    expect(page.asked).toMatchObject({ health: 1, update: 0 })
  })

  it('the first hello of the line after a load that found its server asks nothing more', async () => {
    const page = made()
    page.news.watch()
    await page.settled()
    page.lineIs(true)
    await page.settled()
    expect(page.asked.update).toBe(1)
  })

  it('asks once each time the line is back after it was gone', async () => {
    const page = made({ answer: { ...NEWER, state: 'unknown', latest: null, line: null } })
    page.news.watch()
    await page.settled()
    expect(page.card()).toBeNull()
    page.lineIs(true)
    page.lineIs(false)
    page.world.answer = NEWER
    page.lineIs(true)
    await page.settled()
    expect(page.asked.update).toBe(2)
    expect(page.card()).toEqual(NEWS)
    page.lineIs(false)
    page.lineIs(true)
    await page.settled()
    expect(page.asked.update).toBe(3)
  })

  it('a server that comes after a load that found none is asked at the first hello of the line', async () => {
    const page = made({ server: false })
    page.news.watch()
    await page.settled()
    page.world.server = true
    page.lineIs(true)
    await page.settled()
    expect(page.asked).toMatchObject({ health: 2, update: 1 })
    expect(page.card()).toEqual(NEWS)
  })

  it('a hello that comes while the question of the load is under way is that question', async () => {
    const page = made()
    page.news.watch()
    page.lineIs(true)
    await page.settled()
    expect(page.asked).toMatchObject({ health: 1, update: 1 })
  })

  it.each([
    ['says what the last one said', NEWER],
    ['gives another of the three commands', { ...NEWER, line: `npx ${NPM_PACKAGE}@0.4.0 start` }],
    ['names another newer version, with its command', { ...NEWER, latest: '0.5.0', line: lineFor('0.5.0') }],
    ['says another version runs', { ...NEWER, version: '0.2.0' }],
    ['no longer says newer', { ...NEWER, state: 'current' }],
    ['cannot be read', 'not an object {'],
  ])('a card that stands stays as it is until its cross: a later answer that %s changes nothing of it', async (_, later) => {
    const page = made()
    page.news.watch()
    await page.settled()
    const before = page.card()
    page.world.answer = later
    page.lineIs(false)
    page.lineIs(true)
    await page.settled()
    expect(page.asked.update).toBe(2)
    expect(page.card()).toBe(before)
    expect(page.card()).toEqual(NEWS)
  })

  it('a command that the page does not write itself is no card, and nothing is kept', async () => {
    const page = made({ answer: { ...NEWER, line: `${lineFor('0.4.0')} && more` } })
    page.news.watch()
    await page.settled()
    expect(page.asked.update).toBe(1)
    expect(page.card()).toBeNull()
    page.news.skip()
    expect(page.world.kept).toBeNull()
  })

  it('the one who stops watching is told of the line no more', () => {
    const page = made()
    const stop = page.news.watch()
    expect(page.heard()).toBe(true)
    stop()
    expect(page.heard()).toBe(false)
  })
})

describe('a server that looks and has not heard yet, as in its first minute', () => {
  it('is asked once more, 90 seconds after that answer and not a moment before: the card is the news of the second answer', async () => {
    expect(ASK_AGAIN_MS).toBe(90_000)
    const page = made({ answer: NOT_HEARD })
    page.news.watch()
    await page.settled()
    expect(page.asked.update).toBe(1)
    expect(page.clock.set).toBe(1)
    page.world.answer = NEWER
    await page.turn(ASK_AGAIN_MS - 1)
    expect(page.asked.update).toBe(1)
    expect(page.card()).toBeNull()
    await page.turn(1)
    expect(page.asked).toMatchObject({ health: 2, update: 2 })
    expect(page.card()).toEqual(NEWS)
  })

  it('is asked so once: a second answer that still says not heard yet is asked after when every page asks again, ten minutes later', async () => {
    const page = made({ answer: NOT_HEARD })
    page.news.watch()
    await page.settled()
    await page.turn(ASK_AGAIN_MS)
    expect(page.asked.update).toBe(2)
    await page.turn(ASK_EVERY_MS - 1)
    expect(page.asked.update).toBe(2)
    await page.turn(1)
    expect(page.asked.update).toBe(3)
    expect(page.clock.set).toBe(1)
  })

  it('the line that is back is asked as ever after the question by the clock, and sets no second clock', async () => {
    const page = made({ answer: NOT_HEARD })
    page.news.watch()
    await page.settled()
    await page.turn(ASK_AGAIN_MS)
    page.lineIs(false)
    page.lineIs(true)
    await page.settled()
    expect(page.asked.update).toBe(3)
    await page.turn(ASK_EVERY_MS - 1)
    expect(page.asked.update).toBe(3)
    expect(page.clock.set).toBe(1)
  })

  it('answers that come before the 90 seconds are over set no second clock, and the one question by the clock is asked at its time', async () => {
    const page = made({ answer: NOT_HEARD })
    page.news.watch()
    await page.settled()
    await page.turn(30_000)
    page.lineIs(false)
    page.lineIs(true)
    await page.settled()
    expect(page.asked.update).toBe(2)
    expect(page.clock.set).toBe(1)
    await page.turn(ASK_AGAIN_MS - 30_000 - 1)
    expect(page.asked.update).toBe(2)
    await page.turn(1)
    expect(page.asked.update).toBe(3)
    await page.turn(ASK_EVERY_MS - 1)
    expect(page.asked.update).toBe(3)
  })

  it('a card that came before the 90 seconds were over stands, and the clock asks nothing', async () => {
    const page = made({ answer: NOT_HEARD })
    page.news.watch()
    await page.settled()
    page.world.answer = NEWER
    page.lineIs(false)
    page.lineIs(true)
    await page.settled()
    const before = page.card()
    expect(before).toEqual(NEWS)
    await page.turn(AN_HOUR)
    expect(page.asked.update).toBe(2)
    expect(page.card()).toBe(before)
  })

  it('the first answer that says not heard yet sets the clock, whichever question it answered: a server that comes after a load that found none', async () => {
    const page = made({ server: false, answer: NOT_HEARD })
    page.news.watch()
    await page.settled()
    expect(page.clock.set).toBe(0)
    page.world.server = true
    page.lineIs(true)
    await page.settled()
    expect(page.asked.update).toBe(1)
    expect(page.clock.set).toBe(1)
    page.world.answer = NEWER
    await page.turn(ASK_AGAIN_MS)
    expect(page.asked.update).toBe(2)
    expect(page.card()).toEqual(NEWS)
  })

  it('the question by the clock asks for no news where its server is gone, and the line that is back asks', async () => {
    const page = made({ answer: NOT_HEARD })
    page.news.watch()
    await page.settled()
    page.world.server = false
    await page.turn(ASK_AGAIN_MS)
    expect(page.asked).toMatchObject({ health: 2, update: 1 })
    page.world.server = true
    page.world.answer = NEWER
    page.lineIs(true)
    await page.settled()
    expect(page.asked.update).toBe(2)
    expect(page.card()).toEqual(NEWS)
    await page.turn(AN_HOUR)
    expect(page.asked.update).toBe(2)
  })

  it('the one who stops watching calls the clock off: nothing is asked later', async () => {
    const page = made({ answer: NOT_HEARD })
    const stop = page.news.watch()
    await page.settled()
    expect(page.clock.waits.map(({ at }) => at)).toEqual([ASK_AGAIN_MS, ASK_EVERY_MS])
    stop()
    expect(page.clock.waits).toHaveLength(0)
    await page.turn(AN_HOUR)
    expect(page.asked.update).toBe(1)
  })
})

describe('a page that stays open', () => {
  const CURRENT = { check: 'on', state: 'current', version: '0.3.0', latest: '0.3.0', line: null }

  it('asks again ten minutes after its last question and not a moment before, for as long as it has no card: the card comes with the answer that has news, and then the clock asks nothing', async () => {
    expect(ASK_EVERY_MS).toBe(10 * 60 * 1000)
    const page = made({ answer: CURRENT })
    page.news.watch()
    await page.settled()
    for (const times of [2, 3, 4]) {
      await page.turn(ASK_EVERY_MS - 1)
      expect(page.asked.update).toBe(times - 1)
      await page.turn(1)
      expect(page.asked.update).toBe(times)
    }
    page.world.answer = NEWER
    await page.turn(ASK_EVERY_MS)
    expect(page.card()).toEqual(NEWS)
    expect(page.clock.waits).toEqual([])
    await page.turn(AN_HOUR)
    expect(page.asked.update).toBe(5)
  })

  it('counts the ten minutes from its last question, whoever asked it: the line that is back begins them anew', async () => {
    const page = made({ answer: CURRENT })
    page.news.watch()
    await page.settled()
    await page.turn(ASK_EVERY_MS - 1)
    page.lineIs(false)
    page.lineIs(true)
    await page.settled()
    expect(page.asked.update).toBe(2)
    await page.turn(ASK_EVERY_MS - 1)
    expect(page.asked.update).toBe(2)
    await page.turn(1)
    expect(page.asked.update).toBe(3)
    expect(page.clock.waits).toHaveLength(1)
  })

  it('asks nothing while nobody sees it, and once when it is looked at again after ten minutes', async () => {
    const page = made({ answer: CURRENT })
    page.news.watch()
    await page.settled()
    await page.see(false)
    for (let hour = 0; hour < 5; hour++) await page.turn(AN_HOUR)
    expect(page.asked).toMatchObject({ health: 1, update: 1 })
    page.world.answer = NEWER
    await page.see(true)
    expect(page.asked).toMatchObject({ health: 2, update: 2 })
    expect(page.card()).toEqual(NEWS)
  })

  it('asks nothing when it is looked at again before the ten minutes are over: the question comes at its time', async () => {
    const page = made({ answer: CURRENT })
    page.news.watch()
    await page.settled()
    await page.see(false)
    await page.turn(ASK_EVERY_MS - 1)
    await page.see(true)
    expect(page.asked.update).toBe(1)
    await page.turn(1)
    expect(page.asked.update).toBe(2)
  })

  it('keeps the question of a server that had not heard yet for when it is seen, and asks it once', async () => {
    const page = made({ answer: NOT_HEARD, hidden: true })
    page.news.watch()
    await page.settled()
    await page.turn(ASK_AGAIN_MS)
    await page.turn(AN_HOUR)
    expect(page.asked.update).toBe(1)
    await page.see(true)
    await page.see(true)
    expect(page.asked.update).toBe(2)
  })

  it('goes on asking after the cross: another newer version is a card of its own', async () => {
    const page = made()
    page.news.watch()
    await page.settled()
    page.news.skip()
    await page.turn(ASK_EVERY_MS)
    expect(page.asked.update).toBe(2)
    expect(page.card()).toBeNull()
    page.world.answer = { ...NEWER, latest: '0.5.0', line: lineFor('0.5.0') }
    await page.turn(ASK_EVERY_MS)
    expect(page.card()).toMatchObject({ latest: '0.5.0' })
  })

  it('asks no more by the clock once its server is gone, and again when the line is back', async () => {
    const page = made({ answer: CURRENT })
    page.news.watch()
    await page.settled()
    page.world.server = false
    await page.turn(ASK_EVERY_MS)
    expect(page.asked).toMatchObject({ health: 2, update: 1 })
    await page.turn(AN_HOUR)
    expect(page.asked.health).toBe(2)
    page.world.server = true
    page.lineIs(true)
    await page.settled()
    await page.turn(ASK_EVERY_MS)
    expect(page.asked.update).toBe(3)
  })

  it.each(['firstCard', 'welcome', 'firstRun', 'practice'] as const)('sets no clock in a load that shows no card whatever is out: %s', async (fact) => {
    const page = made({ load: { ...QUIET_LOAD, [fact]: true } })
    page.news.watch()
    await page.settled()
    expect(page.clock.waits).toEqual([])
  })
})

describe('one card a page load', () => {
  it.each([
    ['had a card of a first run', { firstCard: true }],
    ['has the welcome card', { welcome: true }],
    ['started on the first-run example', { firstRun: true }],
    ['is a practice session', { practice: true }],
  ] as const)('no card in a load that %s', async (_, fact) => {
    const page = made({ load: { ...QUIET_LOAD, ...fact } })
    page.news.watch()
    await page.settled()
    expect(page.asked.update).toBe(1)
    expect(page.card()).toBeNull()
  })

  it('what the load is, is read once, when the first answer has come: a load that was quiet stays quiet', async () => {
    const page = made({ load: { ...QUIET_LOAD, practice: true } })
    page.news.watch()
    await page.settled()
    page.world.load = QUIET_LOAD
    page.lineIs(false)
    page.lineIs(true)
    await page.settled()
    expect(page.asked).toMatchObject({ update: 2, load: 1 })
    expect(page.card()).toBeNull()
  })
})

describe('the cross closes the card for good for that version', () => {
  it('nothing is kept until the cross is pressed; then the version, and the card is gone', async () => {
    const page = made()
    page.news.watch()
    await page.settled()
    expect(page.world.kept).toBeNull()
    page.news.skip()
    expect(page.world.kept).toBe('0.4.0')
    expect(page.card()).toBeNull()
  })

  it('closed and loaded again: no card', async () => {
    const page = made({ kept: '0.4.0' })
    page.news.watch()
    await page.settled()
    expect(page.card()).toBeNull()
  })

  it('another newer version brings the card back', async () => {
    const page = made({ kept: '0.4.0', answer: { ...NEWER, latest: '0.5.0', line: lineFor('0.5.0') } })
    page.news.watch()
    await page.settled()
    expect(page.card()).toEqual({ ...NEWS, latest: '0.5.0', line: lineFor('0.5.0') })
  })

  it('after the cross a later answer that names another newer version is a card of its own', async () => {
    const page = made()
    page.news.watch()
    await page.settled()
    page.news.skip()
    page.world.answer = { ...NEWER, latest: '0.5.0', line: lineFor('0.5.0') }
    page.lineIs(false)
    page.lineIs(true)
    await page.settled()
    expect(page.card()).toEqual({ ...NEWS, latest: '0.5.0', line: lineFor('0.5.0') })
  })

  it('a browser that can keep nothing: the card goes for this page load', async () => {
    const page = made({ keeps: false })
    page.news.watch()
    await page.settled()
    page.news.skip()
    expect(page.world.kept).toBeNull()
    page.lineIs(false)
    page.lineIs(true)
    await page.settled()
    expect(page.asked.update).toBe(2)
    expect(page.card()).toBeNull()
  })

  it('a press with no card keeps nothing', () => {
    const page = made()
    page.news.skip()
    expect(page.world.kept).toBeNull()
  })
})
