import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { fileOf, importsOf, sourcesOf } from '../../testing/imports'

const KEY = { elevenlabs: 'superglass.voice.service.elevenlabs', cartesia: 'superglass.voice.service.cartesia' } as const
let kept: ReturnType<typeof memoryStorage>

/** The module as a page that loads now reads it. */
const loaded = async () => {
  vi.resetModules()
  return import('./serviceVoiceKept')
}

/** A memory of the browser that refuses every call. */
const refusing = () => {
  const refuse = (): never => {
    throw new Error('refused')
  }
  return { length: 0, key: refuse, getItem: refuse, setItem: refuse, removeItem: refuse }
}

beforeEach(() => {
  kept = memoryStorage()
  vi.stubGlobal('localStorage', kept)
})

afterEach(() => vi.unstubAllGlobals())

describe('the voice that a person chose for a speech service', () => {
  it('is none as the app opens, and this browser keeps nothing of it', async () => {
    const { keptVoice } = await loaded()
    expect([keptVoice('elevenlabs'), keptVoice('cartesia'), kept.items.size]).toEqual([null, null, 0])
  })

  it('is kept under the key of its service as the id of the voice alone, and the other service has none', async () => {
    const { keepVoice, keptVoice } = await loaded()
    keepVoice('cartesia', 'voice_made_up_7')
    expect([...kept.items]).toEqual([[KEY.cartesia, 'voice_made_up_7']])
    expect([keptVoice('cartesia'), keptVoice('elevenlabs')]).toEqual(['voice_made_up_7', null])
    expect((await loaded()).keptVoice('cartesia')).toBe('voice_made_up_7')
  })

  it('is read anew each time: what another tab kept since holds at the next reading', async () => {
    const { keepVoice, keptVoice } = await loaded()
    keepVoice('elevenlabs', 'voice_a')
    kept.items.set(KEY.elevenlabs, 'voice_b')
    expect(keptVoice('elevenlabs')).toBe('voice_b')
    kept.items.delete(KEY.elevenlabs)
    expect(keptVoice('elevenlabs')).toBeNull()
  })

  it('taken back, keeps nothing: the key is gone and the key of the other service stays', async () => {
    const { keepVoice, keptVoice } = await loaded()
    keepVoice('elevenlabs', 'voice_a')
    keepVoice('cartesia', 'voice_c')
    keepVoice('elevenlabs', null)
    expect([keptVoice('elevenlabs'), [...kept.items]]).toEqual([null, [[KEY.cartesia, 'voice_c']]])
  })

  it('takes an id of 100 signs and of digits alone, as the server does', async () => {
    const { keepVoice, keptVoice } = await loaded()
    keepVoice('elevenlabs', 'a'.repeat(100))
    keepVoice('cartesia', '0042')
    expect([keptVoice('elevenlabs'), keptVoice('cartesia')]).toEqual(['a'.repeat(100), '0042'])
  })

  it.each<[string, string]>([
    ['nothing', ''],
    ['101 signs', 'a'.repeat(101)],
    ['100,000 signs', 'a'.repeat(100_000)],
    ['a blank inside', 'voice one'],
    ['a line break', 'voice\none'],
    ['a slash', 'voice/one'],
    ['a sign that draws nothing', `voice${String.fromCodePoint(0x200b)}one`],
    ['a name of the prototype', '__proto__'],
    ['another name of the prototype', 'constructor'],
    ['a third name of the prototype', 'toString'],
    ['an object as text', '{"id":"voice_one"}'],
    ['the id of the other service', 'cartesia'],
    ['the id of its own service', 'elevenlabs'],
  ])('is no choice where the memory holds %s under the key: nothing is thrown, and such a value is not written either', async (_what, wrong) => {
    const { isVoiceId, keepVoice, keptVoice } = await loaded()
    kept.items.set(KEY.elevenlabs, wrong)
    expect([keptVoice('elevenlabs'), isVoiceId(wrong)]).toEqual([null, false])
    kept.items.clear()
    keepVoice('elevenlabs', wrong)
    expect([keptVoice('elevenlabs'), kept.items.size]).toEqual([null, 0])
  })

  it('is no choice where the writing is handed what is no text: a number, an object, nothing at all', async () => {
    const { keepVoice, keptVoice } = await loaded()
    for (const wrong of [42, { id: 'voice_one' }, undefined, ['voice_one']]) keepVoice('elevenlabs', wrong as never)
    expect([keptVoice('elevenlabs'), kept.items.size]).toEqual([null, 0])
  })

  it('is never read or written under a key of a service that the table does not hold', async () => {
    const { keepVoice, keptVoice } = await loaded()
    kept.items.set('superglass.voice.service.made-up', 'voice_a')
    kept.items.set('superglass.voice.service.__proto__', 'voice_a')
    const read = vi.spyOn(kept, 'getItem')
    const written = vi.spyOn(kept, 'setItem')
    for (const service of ['made-up', '__proto__', 'ElevenLabs', '']) {
      keepVoice(service as never, 'voice_b')
      expect(keptVoice(service as never)).toBeNull()
    }
    expect([read.mock.calls.length, written.mock.calls.length, kept.items.size]).toEqual([0, 0, 2])
  })

  it('holds for the visit in a browser whose memory refuses every reading and writing, and a page that loads later has none', async () => {
    vi.stubGlobal('localStorage', refusing())
    const { keepVoice, keptVoice } = await loaded()
    expect(keptVoice('elevenlabs')).toBeNull()
    keepVoice('elevenlabs', 'voice_a')
    expect([keptVoice('elevenlabs'), keptVoice('cartesia')]).toEqual(['voice_a', null])
    keepVoice('elevenlabs', null)
    expect(keptVoice('elevenlabs')).toBeNull()
    keepVoice('elevenlabs', 'voice_a')
    expect((await loaded()).keptVoice('elevenlabs')).toBeNull()
  })
})

describe('who may change the voice of a speech service, held by the sources', () => {
  const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
  const KEPT = 'src/ui/voice/serviceVoiceKept.ts'
  /** The files that take a name from the file of the kept choice. */
  const taking = (name: RegExp): string[] => sourcesOf('src').filter((file) => importsOf(file).some((line) => fileOf(line.from, file) === KEPT && name.test(line.takes)))

  it('the writing is taken by no file but the part Connections of Settings, and the reading by the page that hands it to its door and by that part', () => {
    expect(taking(/\bkeepVoice\b/)).toEqual(['src/ui/settings/ConnectionsPart.tsx'])
    expect(taking(/\bkeptVoice\b/)).toEqual(['src/ui/settings/ConnectionsPart.tsx', 'src/ui/voice/voice.ts'])
  })

  it('no file of the remote, the operations, the commands, the server, the command line or the tools names the choice or its key', () => {
    const far = ['src/remote', 'src/api', 'src/commands', 'src/persistence', 'mcp', 'cli', 'server'].flatMap((folder) => sourcesOf(folder))
    expect(far.length).toBeGreaterThan(200)
    expect(far.filter((file) => /keepVoice|keptVoice|serviceVoiceKept|voice\.service\b/.test(readFileSync(resolve(ROOT, file), 'utf8')))).toEqual([])
  })
})
