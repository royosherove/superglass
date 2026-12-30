// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { visitNow } from './visited'

beforeEach(() => window.localStorage.clear())

describe('whether the app was opened in this browser before', () => {
  it('is no at the first load that asks, and yes from then on', () => {
    expect([visitNow(), visitNow(), visitNow()]).toEqual(['first', 'later', 'later'])
    expect(window.localStorage.length).toBe(1)
  })

  it('is not known in a browser that keeps nothing', () => {
    const refuses = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect([visitNow(), visitNow()]).toEqual(['unknown', 'unknown'])
    refuses.mockRestore()
  })
})
