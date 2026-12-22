// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { askForScreen, keepEscape, leaveScreen, onScreen, onScreenChanged, screenCouldBeGiven } from './screen'
import { installScreenStandIn } from './screenStandIn'

/*
 * The browser's whole screen, asked for in one place. The browser is a stand-in: jsdom has no whole screen and
 * no lock on keys. What a real browser does with Escape while the lock is held cannot be tried here.
 */

const screen = installScreenStandIn()

beforeEach(() => {
  screen.reset()
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true })
})
afterEach(() => screen.hasLock(false))

describe('asking the browser for the whole screen', () => {
  it('asks before it returns, without the browser’s own bar, and answers that it was given', async () => {
    const asked = askForScreen()
    expect(screen.asked).toHaveBeenCalledWith({ navigationUI: 'hide' })
    expect(await asked).toBe(true)
    expect(onScreen()).toBe(true)
  })

  it('answers no when the browser refuses, and when asking fails outright', async () => {
    screen.answer = 'refuse'
    expect(await askForScreen()).toBe(false)
    screen.answer = 'throw'
    expect(await askForScreen()).toBe(false)
    expect(onScreen()).toBe(false)
  })

  it('does not ask a page that may not have the whole screen', async () => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => false })
    expect(await askForScreen()).toBe(false)
    expect(screen.asked).not.toHaveBeenCalled()
  })
})

describe('whether the browser could give the whole screen', () => {
  it('says yes for a page that may have it and has the means to ask, and asks for nothing', () => {
    expect(screenCouldBeGiven()).toBe(true)
    expect([screen.asked.mock.calls, onScreen()]).toEqual([[], false])
  })

  it('says no for a page that may not have it, as a page in a frame that was not allowed it', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => false })
    expect(screenCouldBeGiven()).toBe(false)
  })

  it('says no where the browser does not say a plain yes, and where it has nothing to ask with', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => undefined })
    const unsaid = screenCouldBeGiven()
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true })
    const ask = document.documentElement.requestFullscreen
    Reflect.deleteProperty(document.documentElement, 'requestFullscreen')
    const nothingToAskWith = screenCouldBeGiven()
    document.documentElement.requestFullscreen = ask
    expect([unsaid, nothingToAskWith, screenCouldBeGiven()]).toEqual([false, false, true])
  })
})

describe('leaving it, and hearing that it was left', () => {
  it('leaves only a whole screen the page has', async () => {
    leaveScreen()
    expect(screen.left).not.toHaveBeenCalled()
    await askForScreen()
    leaveScreen()
    expect(screen.left).toHaveBeenCalledTimes(1)
    expect(onScreen()).toBe(false)
  })

  it('tells of each change, whoever made it, until told to stop', () => {
    const heard = vi.fn()
    const stop = onScreenChanged(heard)
    screen.change(document.documentElement)
    screen.change(null)
    expect(heard).toHaveBeenCalledTimes(2)
    stop()
    screen.change(document.documentElement)
    expect(heard).toHaveBeenCalledTimes(2)
  })
})

describe('Escape on the whole screen', () => {
  it('is kept for the page where the browser has a lock on keys, and the answer says so', async () => {
    screen.hasLock(true)
    expect(await keepEscape()).toBe(true)
    expect(screen.lock.lock).toHaveBeenCalledWith(['Escape'])
  })

  it('is the browser’s where it has no lock, or where the lock is refused', async () => {
    expect(await keepEscape()).toBe(false)
    screen.hasLock(true)
    screen.lock.lock.mockRejectedValueOnce(new DOMException('not allowed'))
    expect(await keepEscape()).toBe(false)
  })

  it('is let go when the page leaves the whole screen, however that happened, and not when it gets it', () => {
    screen.hasLock(true)
    screen.change(document.documentElement)
    expect(screen.lock.unlock).not.toHaveBeenCalled()
    screen.change(null)
    expect(screen.lock.unlock).toHaveBeenCalledTimes(1)
  })
})
