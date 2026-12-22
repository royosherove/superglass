import { describe, expect, it } from 'vitest'
import { describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of set_view with a phase or a whole pose: the person reads that
 * their agent put a phase in hand, or laid the camera, beside whatever else the call asked of the view.
 */

const mark = (...points: number[]): string => String.fromCodePoint(...points)
const told = (asked: Record<string, unknown>): string => describeToolCall('mcp__superglass__set_view', { id: 'depot', ...asked }).line

describe('the chat names a phase put in hand and a pose of the camera', () => {
  it('says the phase by the word that was sent, cut where it is long, and every phase for the word none', () => {
    expect(told({ phase: 'Trial yard' })).toBe('Showed the phase "Trial yard"')
    expect(told({ phase: 'none' })).toBe('Showed every phase')
    expect(told({ phase: 'x'.repeat(200) }).length).toBeLessThan(90)
  })

  it('writes out each mark of a phase that no person sees: an escape, a mark that turns the direction of the text and a bell', () => {
    const said = told({ phase: `${mark(0x1b)}[2J${mark(0x202e)}drawkcab${mark(0x07)} yard` })
    expect(said).toBe('Showed the phase "\\u001b[2J\\u202edrawkcab\\u0007 yard"')
    for (const point of [0x1b, 0x202e, 0x07]) expect(said.includes(mark(point)), `U+${point.toString(16)}`).toBe(false)
    // A phase that would close its quotation marks does not.
    expect(told({ phase: 'A" and moved the camera' })).toBe('Showed the phase "A\\" and moved the camera"')
  })

  it('says that the camera was laid, and both where both were sent', () => {
    const pose = { position: [300, 400, 500], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
    expect(told({ pose })).toBe('Moved the camera to a given position')
    expect(told({ pose, phase: 'Trial yard' })).toBe('Moved the camera to a given position and showed the phase "Trial yard"')
  })

  it('what is no phase and no pose says what every other call of the view says', () => {
    expect(told({ phase: 7, pose: 'above' })).toBe('Changed the view')
  })
})
