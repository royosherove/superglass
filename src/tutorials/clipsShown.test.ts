// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { clipsShown, showClips } from './clipsShown'

/* The switch for the tutorials' clips: on until it is pressed, and one key of the browser's memory when it is off. */

beforeEach(() => window.localStorage.clear())

describe('the switch for the clips', () => {
  it('shows the clips in a browser that remembers nothing, and keeps nothing for that', () => {
    expect(clipsShown()).toBe(true)
    expect(window.localStorage.length).toBe(0)
  })

  it('keeps one key while the clips are hidden, and none once they are shown again', () => {
    showClips(false)
    expect(clipsShown()).toBe(false)
    expect({ ...window.localStorage }).toEqual({ 'superglass.tutorial.clips': 'off' })
    showClips(true)
    expect(clipsShown()).toBe(true)
    expect(window.localStorage.length).toBe(0)
  })
})
