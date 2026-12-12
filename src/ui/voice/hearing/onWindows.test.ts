// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { onWindows } from './onWindows'

const tell = (platform: string): void => void Object.defineProperty(navigator, 'platform', { configurable: true, get: () => platform })

afterEach(() => void Reflect.deleteProperty(navigator, 'platform'))

describe('whether this browser is on Windows', () => {
  it('is so for the platform that every Windows browser names, and not for a Mac or Linux', () => {
    expect(['Win32', 'MacIntel', 'Linux x86_64', 'iPhone'].filter((platform) => (tell(platform), onWindows()))).toEqual(['Win32'])
  })

  it('reads the name of the browser where it names no platform', () => {
    tell('')
    expect(navigator.userAgent).not.toContain('Windows')
    expect(onWindows()).toBe(false)
  })

  it('asks the browser each time it is called', () => {
    tell('MacIntel')
    expect(onWindows()).toBe(false)
    tell('Win32')
    expect(onWindows()).toBe(true)
  })
})
