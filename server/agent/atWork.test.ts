import { describe, expect, it } from 'vitest'
import { MOST_AT_WORK } from '../../src/api/atWork'
import { parseConfig } from './harnesses'

describe('the news of who is at work', () => {
  it('names as many chats as a server may be set to run at once: a config may ask for that many, and for no more', () => {
    expect(parseConfig({ limits: { maxRunning: MOST_AT_WORK } }).limits.maxRunning).toBe(MOST_AT_WORK)
    expect(() => parseConfig({ limits: { maxRunning: MOST_AT_WORK + 1 } })).toThrow(`"limits.maxRunning" must be a number between 1 and ${MOST_AT_WORK}.`)
  })
})
