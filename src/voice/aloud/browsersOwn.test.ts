import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { browsersOwnVoice } from './browsersOwn'
import type { SpeakingPage } from './browsersOwn'
import type { LineNews } from './player'
import { OF_THIS_MACHINE, REMOTE_DEFAULT, standInVoice } from './testing/standInVoice'

const told = (): { news: LineNews[]; tell(news: LineNews): void } => {
  const news: LineNews[] = []
  return { news, tell: (one) => void news.push(one) }
}

describe('the browser’s own voice', () => {
  it('is named by one file of the app: no other file that is neither a test nor a stand-in names it', () => {
    const files = (readdirSync('src', { recursive: true }) as string[]).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$|(^|\/)testing\//.test(file))
    expect(files.length).toBeGreaterThan(500)
    const naming = files.filter((file) => /speechSynthesis|SpeechSynthesisUtterance/.test(readFileSync(`src/${file}`, 'utf8')))
    expect(naming).toEqual(['voice/aloud/browsersOwn.ts'])
  })

  it('speaks with a voice made on this machine, handed to the line by its object: the default of them, else the first', () => {
    const second = { ...OF_THIS_MACHINE, name: 'Second', lang: 'en-AU' }
    const { page, voice } = standInVoice([REMOTE_DEFAULT, OF_THIS_MACHINE, second])
    const own = browsersOwnVoice(page)
    expect(own.hasVoice()).toBe(true)
    expect(own.speak('Added Gate after Builder.', () => {})).toBe(true)
    voice.voices = [REMOTE_DEFAULT, OF_THIS_MACHINE, { ...second, default: true }]
    own.speak('Again.', () => {})
    expect(voice.asked).toEqual([
      { text: 'Added Gate after Builder.', voice: OF_THIS_MACHINE },
      { text: 'Again.', voice: { ...second, default: true } },
    ])
  })

  it('never speaks with a remote voice: a list of remote voices alone is no voice, and no line is handed to the browser', () => {
    const { page, voice } = standInVoice([REMOTE_DEFAULT, { ...REMOTE_DEFAULT, name: 'Other', default: false }])
    const own = browsersOwnVoice(page)
    expect(own.hasVoice()).toBe(false)
    expect(own.speak('Added Gate after Builder.', () => {})).toBe(false)
    expect(voice.asked).toEqual([])
  })

  it('takes a voice as made on this machine only where the browser marks it with `true` itself, never by another value', () => {
    for (const mark of ['true', 'false', 'no', 1, {}, [true]]) {
      const { page, voice } = standInVoice([{ ...OF_THIS_MACHINE, localService: mark as unknown as boolean }])
      const own = browsersOwnVoice(page)
      expect(own.hasVoice(), JSON.stringify(mark)).toBe(false)
      expect(own.speak('Added Gate after Builder.', () => {})).toBe(false)
      expect(voice.asked).toEqual([])
    }
  })

  it('does not speak a line whose utterance does not carry the voice it was handed', () => {
    const spoken: unknown[] = []
    /** An utterance that does not keep a voice: the browser would choose one by itself. */
    class Keepless {
      lang = ''
      readonly text: string
      constructor(text: string) {
        this.text = text
      }
      get voice(): null {
        return null
      }
      set voice(_voice: unknown) {}
    }
    const page = { speechSynthesis: { getVoices: () => [OF_THIS_MACHINE], speak: (line: unknown) => void spoken.push(line), cancel() {} }, SpeechSynthesisUtterance: Keepless } as unknown as SpeakingPage
    const own = browsersOwnVoice(page)
    expect(own.hasVoice()).toBe(true)
    expect(own.speak('Added Gate after Builder.', () => {})).toBe(false)
    expect(spoken).toEqual([])
  })

  it('has no voice, and loads all the same, where the browser answers its voices by no list', () => {
    for (const answer of [undefined, null, 'Machine', { 0: OF_THIS_MACHINE, length: 1 }]) {
      const { page, voice } = standInVoice()
      voice.voices = answer as unknown as []
      const own = browsersOwnVoice(page)
      expect(own.hasVoice(), JSON.stringify(answer)).toBe(false)
      expect(own.speak('Added Gate after Builder.', () => {})).toBe(false)
      expect(voice.asked).toEqual([])
      // A list that comes later is heard as any other.
      voice.voices = [OF_THIS_MACHINE]
      expect(own.hasVoice()).toBe(true)
    }
  })

  it('hears a list that comes late, and one that turns remote while a line waits', () => {
    const { page, voice } = standInVoice([])
    const own = browsersOwnVoice(page)
    expect(own.hasVoice()).toBe(false)
    voice.voices = [OF_THIS_MACHINE]
    expect(own.hasVoice()).toBe(true)
    voice.voices = [REMOTE_DEFAULT]
    expect(own.speak('Added Gate after Builder.', () => {})).toBe(false)
    expect(voice.asked).toEqual([])
  })

  it('has no voice in a page that cannot speak', () => {
    const own = browsersOwnVoice({})
    expect(own.hasVoice()).toBe(false)
    expect(own.speak('Added Gate after Builder.', () => {})).toBe(false)
    own.silence()
  })

  it('tells that a line began and ended, that the browser refused it, or that the voice failed; a line that was silenced ended', () => {
    const { page, voice } = standInVoice()
    const own = browsersOwnVoice(page)
    const line = told()
    own.speak('One.', line.tell)
    voice.begin()
    voice.end()
    own.speak('Two.', line.tell)
    voice.refuse()
    own.speak('Three.', line.tell)
    voice.fail()
    own.speak('Four.', line.tell)
    own.silence()
    expect(voice.cancelled).toBe(1)
    expect(line.news).toEqual(['began', 'ended', 'refused', 'failed', 'ended'])
  })
})
