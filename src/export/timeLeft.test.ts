import { describe, expect, it } from 'vitest'
import { filmPace, FRAMES_BEFORE_SAID, timeLeft } from './timeLeft'
import type { FilmParts } from './timeLeft'

describe('how long is left of a film that is being made', () => {
  it('says nothing until thirty frames are made: a rate cannot be told from fewer', () => {
    expect(timeLeft(FRAMES_BEFORE_SAID - 1, 3000, 500)).toBe('')
    expect(timeLeft(FRAMES_BEFORE_SAID, 3000, 500)).not.toBe('')
  })

  it('says seconds under two minutes, from the rate of the frames made so far', () => {
    // 412 frames in 6.5 s: the 2,588 left take 40.8 s.
    expect(timeLeft(412, 3000, 6500)).toBe('about 41 s left')
    expect(timeLeft(1500, 3000, 119_000)).toBe('about 119 s left')
  })

  it('says minutes from two minutes on', () => {
    expect(timeLeft(1500, 3000, 120_000)).toBe('about 2 min left')
    expect(timeLeft(100, 10_000, 10_000)).toBe('about 17 min left')
  })

  it('never says less than a second, and says nothing once the last frame is in', () => {
    expect(timeLeft(2999, 3000, 60_000)).toBe('about 1 s left')
    expect(timeLeft(3000, 3000, 60_000)).toBe('')
  })

  it('says nothing of a count or a time that is no number', () => {
    expect(timeLeft(Number.NaN, 3000, 500)).toBe('')
    expect(timeLeft(100, 3000, 0)).toBe('')
  })
})

/** Milliseconds a frame of each part took to make. */
type Paces = { opening: number; steps: number; ending: number }

const seconds = (said: string): number | null => {
  const hit = /^about (\d+) (s|min) left$/.exec(said)
  return hit ? Number(hit[1]) * (hit[2] === 'min' ? 60 : 1) : null
}

/** A film made frame by frame at these paces: what was said after each frame, when, and what was truly left then. */
function makes(parts: FilmParts, total: number, paces: Paces): { at: number; said: number | null; truly: number }[] {
  const times: number[] = []
  let now = 0
  for (let done = 1; done <= total; done++) {
    now += done <= parts.opening ? paces.opening : done > total - parts.ending ? paces.ending : paces.steps
    times.push(now)
  }
  const pace = filmPace(0, parts)
  return times.map((time, index) => ({ at: time / 1000, said: seconds(pace.left(index + 1, total, time)), truly: (now - time) / 1000 }))
}

describe('the time left of a film that is not made at one pace', () => {
  it('is told from the whole run where the film has no parts', () => {
    const pace = filmPace(0)
    expect(pace.left(10, 3000, 1000)).toBe('')
    // 60 frames in 3 s: the 2,940 left take 147 s.
    expect(pace.left(60, 3000, 3000)).toBe('about 2 min left')
  })

  // The paces of four films of a one press's movie, measured on 26 November 2026.
  it.each([
    ['in 3D at 1280 × 720', { opening: 264, ending: 90, openingBesideSteps: 3.2 }, 2511, { opening: 47.4, steps: 12.8, ending: 46.3 }],
    ['in 3D at 1920 × 1080', { opening: 264, ending: 90, openingBesideSteps: 3.2 }, 2511, { opening: 52.6, steps: 16.9, ending: 54.9 }],
    ['of "Agent platform 2027"', { opening: 264, ending: 90, openingBesideSteps: 3.2 }, 2506, { opening: 44.2, steps: 15.2, ending: 11.7 }],
    ['flat at 1920 × 1080', { opening: 264, ending: 90, openingBesideSteps: 1.9 }, 2511, { opening: 24.8, steps: 13.0, ending: 25.2 }],
  ] as [string, FilmParts, number, Paces][])('is within a third of the truth from the tenth second on, or two and a half seconds where little is left: a movie %s', (_, parts, total, paces) => {
    const late = makes(parts, total, paces).filter((frame) => frame.at >= 10 && frame.truly >= 1)
    expect(late.length).toBeGreaterThan(1000)
    for (const { said, truly } of late) {
      expect(said).not.toBeNull()
      expect(Math.abs((said ?? 0) - truly)).toBeLessThanOrEqual(Math.max(truly / 3, 2.5))
    }
  })

  it('falls: from the tenth second on no frame says over a second more than the one before it', () => {
    const late = makes({ opening: 264, ending: 90, openingBesideSteps: 3.2 }, 2511, { opening: 47.4, steps: 12.8, ending: 46.3 }).filter((frame) => frame.at >= 10 && frame.said !== null)
    late.forEach((frame, index) => expect(frame.said).toBeLessThanOrEqual((late[Math.max(0, index - 1)].said ?? 0) + 1))
  })

  it('gives the pace reckoned from the opening up for the steps\' own as they are made', () => {
    // Steps that take twice what the opening lets one reckon (10 ms a frame): after 3,000 of them the 3,000 left are said within a third.
    const frames = makes({ opening: 300, ending: 0, openingBesideSteps: 3 }, 6300, { opening: 30, steps: 20, ending: 20 })
    const { said, truly } = frames[3299]
    expect(truly).toBeCloseTo(60, 5)
    expect(Math.abs((said ?? 0) - truly)).toBeLessThanOrEqual(truly / 3)
  })

  it('says nothing until thirty frames are made, and nothing once the last frame is in', () => {
    const frames = makes({ opening: 264, ending: 90, openingBesideSteps: 3.2 }, 2511, { opening: 47.4, steps: 12.8, ending: 46.3 })
    expect(frames[FRAMES_BEFORE_SAID - 2].said).toBeNull()
    expect(frames[FRAMES_BEFORE_SAID - 1].said).not.toBeNull()
    expect(frames[2510].said).toBeNull()
  })
})
