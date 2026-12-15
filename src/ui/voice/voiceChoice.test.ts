import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'

const KEY = 'superglass.voice.chosen'
let kept: ReturnType<typeof memoryStorage>

/** The module as a page that loads now reads it. */
const loaded = async () => {
  vi.resetModules()
  return import('./voiceChoice')
}

beforeEach(() => {
  kept = memoryStorage()
  vi.stubGlobal('localStorage', kept)
})

afterEach(() => vi.unstubAllGlobals())

describe('the voice that a person chose to read the answers', () => {
  it('is none as the app opens, and this browser keeps nothing of it', async () => {
    const { voiceChoice } = await loaded()
    expect(voiceChoice.getState().key).toBeNull()
    expect(kept.items.size).toBe(0)
  })

  it('is kept under one key of this browser as what tells the voice from another, and a page that loads later reads it', async () => {
    const { chooseVoice, voiceChoice } = await loaded()
    chooseVoice('second')
    expect(voiceChoice.getState().key).toBe('second')
    expect([...kept.items]).toEqual([[KEY, 'second']])
    expect((await loaded()).voiceChoice.getState().key).toBe('second')
  })

  it('given back to the browser, keeps nothing: the key is gone', async () => {
    const { chooseVoice, voiceChoice } = await loaded()
    chooseVoice('second')
    chooseVoice(null)
    expect(voiceChoice.getState().key).toBeNull()
    expect(kept.items.size).toBe(0)
    expect((await loaded()).voiceChoice.getState().key).toBeNull()
  })
})
