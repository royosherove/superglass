import { describe, expect, it } from 'vitest'
import { chipAt, FRAME_YOUNG_MS } from './chip'
import type { SourceFrame } from './said'

const frame: SourceFrame = { state: 'connected', account: '1234', region: 'eu-west-1', sources: 3, behind: 12 }
/** 26 November 2026, 20:41:07, by this machine's clock. */
const AT = new Date(2026, 10, 26, 20, 41, 7).getTime()

describe('the chip of the connection to AWS', () => {
  it('says nothing on a drawing with nothing bound while no frame has come, and "not connected" where a shape is bound', () => {
    expect(chipAt(null, 0, false, AT)).toBeNull()
    expect(chipAt(null, 0, true, AT)).toEqual({ state: 'off', words: 'AWS: not connected' })
  })

  it('says a recorded request for as long as nothing else comes: no account is behind it', () => {
    expect(chipAt({ frame: { ...frame, state: 'recorded' }, at: AT }, 0, true, AT + 60_000)).toEqual({ state: 'recorded', words: 'AWS: a recorded request (no account)' })
  })

  it('says a connection by the last four digits of its account, and how far behind the drawing is: the frame\'s own lag and the hold', () => {
    expect(chipAt({ frame, at: AT }, 2, true, AT + FRAME_YOUNG_MS - 1)).toEqual({ state: 'connected', words: 'AWS …1234, eu-west-1, 3 sources · about 14 s behind' })
  })

  it('says that the connection stopped, and when it last spoke, once its latest frame is fifteen seconds old', () => {
    expect(chipAt({ frame, at: AT }, 0, true, AT + FRAME_YOUNG_MS)).toEqual({ state: 'stopped', words: 'The connection to AWS stopped at 20:41.' })
    expect(chipAt({ frame: { ...frame, state: 'ended' }, at: AT }, 0, true, AT)).toMatchObject({ state: 'stopped' })
  })
})
