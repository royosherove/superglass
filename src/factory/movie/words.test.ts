import { describe, expect, it } from 'vitest'
import { tenths, tooFastWords } from './words'

describe('what an agent is told of a way in that is too fast', () => {
  const CURE = /To cure one: give it time \(\{ "setMark": \{ "mark": <its number>, "seconds": <seconds> \} \}\); .* or say that a jump is meant \("way": "cut"\)\.$/

  it('says nothing where no way in is too fast', () => {
    expect(tooFastWords([])).toBe('')
  })

  it('names the camera mark by its number and its id, what the eye meets, how long would do, and the cures', () => {
    const said = tooFastWords([{ number: 5, mark: 'mark-9', seconds: 0.2, wants: 3.61, fastest: { widths: 6.02, degrees: 12 } }])
    expect(said).toMatch(/^The way in to camera mark 5 \(mark-9\) is too fast to follow: in its 0\.2 s the picture moves 602 % of its width a second \(the eye follows 33 %\); 3\.7 s would do\. /)
    expect(said).toMatch(CURE)
  })

  it('speaks of the turn where the turn is further past the eye’s pace than the move, and never asks for more than a way in may take', () => {
    const said = tooFastWords([{ number: 2, mark: 'm2', seconds: 4, wants: 400, fastest: { widths: 0.4, degrees: 283 } }])
    expect(said).toContain('in its 4 s the camera turns 283 degrees a second (the eye follows 30); 60 s would do.')
  })

  it('names the camera mark that follows at once as the one to give time, and no length of its own, where that one hurries it', () => {
    const said = tooFastWords([
      { number: 7, mark: 'm7', seconds: 4, wants: 9.7, hurriedBy: 8, fastest: { widths: 0.39, degrees: 72 } },
      { number: 8, mark: 'm8', seconds: 0.2, wants: 2.8, fastest: { widths: 2.45, degrees: 408 } },
    ])
    expect(said).toContain('The way in to camera mark 7 (m7) is too fast to follow: in its 4 s the camera turns 72 degrees a second (the eye follows 30); camera mark 8 follows at once and hurries it: give that one time first. The way in to camera mark 8 (m8) is too fast to follow: in its 0.2 s ')
    expect(said).not.toContain('9.7 s would do')
    expect(said).toContain('2.8 s would do.')
  })

  it('says of a way in that was left no time that the picture jumps, and each way in its own sentence before the one cure', () => {
    const said = tooFastWords([
      { number: 3, mark: 'm3', seconds: 0, wants: 2, fastest: { widths: 0, degrees: 0 } },
      { number: 4, mark: 'm4', seconds: 1, wants: 2, fastest: { widths: 0.5, degrees: 0 } },
    ])
    expect(said).toMatch(/^The way in to camera mark 3 \(m3\) is left no time, so the picture jumps there\. The way in to camera mark 4 \(m4\) is too fast to follow: /)
    expect(said.match(/To cure one/g)).toHaveLength(1)
  })

  it('says seconds to the tenth', () => {
    expect([tenths(3.0467), tenths(0.25), tenths(3.21, Math.ceil)]).toEqual(['3 s', '0.3 s', '3.3 s'])
  })
})
