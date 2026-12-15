import { describe, expect, it } from 'vitest'
import { browsersOwnVoice } from './browsersOwn'
import { BEGINS_WITHIN_MS, createPlayer, longestMs } from './player'
import type { LineNews } from './player'
import { REMOTE_DEFAULT, standInVoice } from './testing/standInVoice'

/** The player on a stand-in of the browser's voice, with the one timer it sets at a time run by hand: no row waits by a clock. */
function setup(voices?: Parameters<typeof standInVoice>[0]) {
  const { page, voice } = standInVoice(voices)
  const timers = new Map<number, { fn(): void; ms: number }>()
  let ids = 0
  const player = createPlayer({
    speaker: browsersOwnVoice(page),
    setTimeout(fn, ms) {
      ids += 1
      timers.set(ids, { fn, ms })
      return ids
    },
    clearTimeout: (handle) => void timers.delete(handle as number),
  })
  const news: [string, LineNews][] = []
  const say = (line: string): boolean => player.say(line, (one) => void news.push([line, one]))
  return { player, voice, timers, news, say }
}

describe('the player of an answer’s line', () => {
  it('says a line and tells when it begins and ends', () => {
    const { voice, news, say, timers } = setup()
    expect(say('Added Gate after Builder.')).toBe(true)
    voice.begin()
    voice.end()
    expect(voice.asked.map((line) => line.text)).toEqual(['Added Gate after Builder.'])
    expect(news).toEqual([
      ['Added Gate after Builder.', 'began'],
      ['Added Gate after Builder.', 'ended'],
    ])
    expect(timers.size).toBe(0)
  })

  it('says one line at a time: a new line silences the one before it, which is told as ended', () => {
    const { voice, news, say } = setup()
    say('One.')
    voice.begin()
    say('Two.')
    expect(voice.cancelled).toBe(1)
    voice.begin()
    voice.end()
    expect(news).toEqual([
      ['One.', 'began'],
      ['One.', 'ended'],
      ['Two.', 'began'],
      ['Two.', 'ended'],
    ])
  })

  it('is silent at once when stopped, tells it as an end and never as a fault, and silences nothing where no line is said', () => {
    const { player, voice, news, say } = setup()
    player.stop()
    expect(voice.cancelled).toBe(0)
    say('One.')
    voice.begin()
    player.stop()
    player.stop()
    expect(voice.cancelled).toBe(1)
    expect(news).toEqual([
      ['One.', 'began'],
      ['One.', 'ended'],
    ])
  })

  it('tells a line that the browser refused and one whose voice failed, each once', () => {
    const { voice, news, say } = setup()
    say('One.')
    voice.refuse()
    say('Two.')
    voice.begin()
    voice.fail()
    expect(news).toEqual([
      ['One.', 'refused'],
      ['Two.', 'began'],
      ['Two.', 'failed'],
    ])
  })

  it('silences a line that neither ends nor fails at a bound by the count of its letters, and tells it as ended: no voice speaks on past it', () => {
    const { voice, news, say, timers } = setup()
    say('Added Gate after Builder.')
    voice.begin()
    const [bound] = [...timers.values()]
    expect(timers.size).toBe(1)
    expect(bound.ms).toBe(longestMs('Added Gate after Builder.'))
    expect(longestMs('x'.repeat(100)) - longestMs('')).toBe(20_000)
    bound.fn()
    expect(news.at(-1)).toEqual(['Added Gate after Builder.', 'ended'])
    expect(voice.cancelled).toBe(1)
    voice.end()
    expect(news).toHaveLength(2)
    // The next line is said at once, behind nothing.
    expect(say('Next.')).toBe(true)
    voice.begin()
    expect(voice.cancelled).toBe(1)
    expect(news.at(-1)).toEqual(['Next.', 'began'])
  })

  it('counts that bound from when the voice begins the line: until then a shorter one stands, and is gone once it begins', () => {
    const { voice, say, timers } = setup()
    say('Added Gate after Builder.')
    expect(BEGINS_WITHIN_MS).toBeLessThan(longestMs(''))
    expect([...timers.values()].map((timer) => timer.ms)).toEqual([BEGINS_WITHIN_MS])
    voice.begin()
    expect([...timers.values()].map((timer) => timer.ms)).toEqual([longestMs('Added Gate after Builder.')])
    // A voice that says twice that it began does not begin the bound anew.
    const [bound] = [...timers.values()]
    voice.begin()
    expect([...timers.values()]).toEqual([bound])
    voice.end()
    expect(timers.size).toBe(0)
  })

  it('silences a voice that has not begun a line within the shorter bound and tells the line as failed: it never speaks late', () => {
    const { voice, news, say, timers } = setup()
    say('Done.')
    const [bound] = [...timers.values()]
    bound.fn()
    expect(voice.cancelled).toBe(1)
    expect(news).toEqual([['Done.', 'failed']])
    expect(timers.size).toBe(0)
    voice.begin()
    voice.end()
    expect(news).toEqual([['Done.', 'failed']])
  })

  it('never cuts a line at the bound of the line before it', () => {
    const { voice, news, say, timers } = setup()
    say('One.')
    const [waiting] = [...timers.values()]
    voice.begin()
    const [speaking] = [...timers.values()]
    voice.end()
    say('Two.')
    voice.begin()
    // A timer that runs though it was taken back.
    waiting.fn()
    speaking.fn()
    expect(voice.cancelled).toBe(0)
    expect(news.at(-1)).toEqual(['Two.', 'began'])
  })

  it('says nothing and sets no bound where the browser has no voice made on this machine', () => {
    const { player, voice, news, say, timers } = setup([REMOTE_DEFAULT])
    expect(player.canSpeak()).toBe(false)
    expect(say('Added Gate after Builder.')).toBe(false)
    expect(voice.asked).toEqual([])
    expect(news).toEqual([])
    expect(timers.size).toBe(0)
  })
})
