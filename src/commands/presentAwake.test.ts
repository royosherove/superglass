// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { keepScreenAwake } from './presentAwake'

/*
 * The screen stays awake while presenting: a lock is asked for as presenting starts,
 * asked for again when the page comes back into sight (the browser lets go of it when the page is hidden), and
 * given back as presenting ends. A browser with no wake lock, or one that refuses it, presents all the same.
 */

interface FakeLock {
  released: boolean
  release(): Promise<void>
}

let requests: FakeLock[] = []
let refuse = false
let visibility: DocumentVisibilityState = 'visible'

const settle = () => new Promise((done) => setTimeout(done, 0))

function setVisibility(state: DocumentVisibilityState): void {
  visibility = state
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  requests = []
  refuse = false
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: {
      request: (type: string) => {
        expect(type).toBe('screen')
        if (refuse) return Promise.reject(new Error('NotAllowedError'))
        const lock: FakeLock = {
          released: false,
          release: () => {
            lock.released = true
            return Promise.resolve()
          },
        }
        requests.push(lock)
        return Promise.resolve(lock)
      },
    },
  })
})

afterEach(() => {
  delete (navigator as { wakeLock?: unknown }).wakeLock
})

describe('keepScreenAwake', () => {
  it('holds a screen lock while presenting and gives it back at the end', async () => {
    const letGo = keepScreenAwake()
    await settle()
    expect(requests).toHaveLength(1)
    expect(requests[0].released).toBe(false)
    letGo()
    await settle()
    expect(requests[0].released).toBe(true)
  })

  it('asks again when the page comes back into sight, since the browser let go of the lock while it was hidden', async () => {
    const letGo = keepScreenAwake()
    await settle()
    setVisibility('hidden')
    requests[0].released = true
    await settle()
    expect(requests).toHaveLength(1)
    setVisibility('visible')
    await settle()
    expect(requests).toHaveLength(2)
    expect(requests[1].released).toBe(false)
    letGo()
    await settle()
    expect(requests[1].released).toBe(true)
  })

  it('does not ask twice while it holds a lock, nor after presenting is over', async () => {
    const letGo = keepScreenAwake()
    await settle()
    setVisibility('visible')
    await settle()
    expect(requests).toHaveLength(1)
    letGo()
    setVisibility('hidden')
    setVisibility('visible')
    await settle()
    expect(requests).toHaveLength(1)
  })

  it('gives back a lock that arrives after presenting ended', async () => {
    const letGo = keepScreenAwake()
    letGo()
    await settle()
    expect(requests).toHaveLength(1)
    expect(requests[0].released).toBe(true)
  })

  it('presents all the same where the browser refuses a lock or has none', async () => {
    refuse = true
    const letGo = keepScreenAwake()
    await settle()
    expect(requests).toHaveLength(0)
    letGo()
    delete (navigator as { wakeLock?: unknown }).wakeLock
    expect(() => keepScreenAwake()()).not.toThrow()
  })
})
