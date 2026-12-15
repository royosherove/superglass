import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { browsersOwnVoice, voicesOfThisMachine } from './browsersOwn'
import type { SpeakingPage } from './browsersOwn'
import type { LineNews } from './player'
import { OF_THIS_MACHINE, REMOTE_DEFAULT, standInVoice } from './testing/standInVoice'
import type { ListedVoice } from './testing/standInVoice'

const told = (): { news: LineNews[]; tell(news: LineNews): void } => {
  const news: LineNews[] = []
  return { news, tell: (one) => void news.push(one) }
}

/** A second voice of this machine. */
const SECOND: ListedVoice = { ...OF_THIS_MACHINE, name: 'Second', lang: 'en-AU', voiceURI: 'second' }

/** A voice that is not made on this machine and bears the name and the language of `voice`. */
const remoteLike = (voice: ListedVoice): ListedVoice => ({ ...voice, localService: false, default: false, voiceURI: `far ${voice.voiceURI}` })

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

  it('has no voice, and loads all the same, where the browser throws as it is asked for its voices: no row, no line; a list that comes later is heard', () => {
    const { page, voice } = standInVoice()
    const listed = page.speechSynthesis!.getVoices
    page.speechSynthesis!.getVoices = () => {
      throw new Error('no voices')
    }
    const own = browsersOwnVoice(page)
    expect(own.hasVoice()).toBe(false)
    expect(own.speak('Added Gate after Builder.', () => {})).toBe(false)
    expect(voice.asked).toEqual([])
    expect(voicesOfThisMachine(page)).toEqual([])
    page.speechSynthesis!.getVoices = listed
    expect(own.hasVoice()).toBe(true)
    expect(voicesOfThisMachine(page).map((one) => one.key)).toEqual(['machine'])
  })

  it('passes over what is no voice in the browser’s list: the voices beside it are listed and read, and a list of such things alone is no voice', () => {
    const { page, voice } = standInVoice()
    voice.voices = [null, undefined, 7, 'Machine', OF_THIS_MACHINE, true, SECOND] as unknown as ListedVoice[]
    expect(voicesOfThisMachine(page).map((one) => one.key)).toEqual(['machine', 'second'])
    const own = browsersOwnVoice(page, () => 'second')
    expect(own.speak('One.', () => {})).toBe(true)
    expect(voice.asked).toEqual([{ text: 'One.', voice: SECOND }])
    voice.voices = [null, undefined, 7, 'Machine', true] as unknown as ListedVoice[]
    expect(own.hasVoice()).toBe(false)
    expect(own.speak('Two.', () => {})).toBe(false)
    expect(voicesOfThisMachine(page)).toEqual([])
    expect(voice.asked).toHaveLength(1)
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

  it('lists the voices made on this machine as plain facts, each once, with the one that reads: a remote voice is in no row', () => {
    const { page } = standInVoice([REMOTE_DEFAULT, OF_THIS_MACHINE, { ...SECOND, default: true }, { ...SECOND, name: 'Second again' }])
    expect(voicesOfThisMachine(page)).toEqual([
      { key: 'machine', name: 'Machine', lang: 'en-GB', isDefault: false, reads: false },
      { key: 'second', name: 'Second', lang: 'en-AU', isDefault: true, reads: true },
    ])
    expect(voicesOfThisMachine(page, 'machine').map((voice) => [voice.key, voice.isDefault, voice.reads])).toEqual([
      ['machine', false, true],
      ['second', true, false],
    ])
    expect(voicesOfThisMachine(standInVoice([REMOTE_DEFAULT]).page, 'remote')).toEqual([])
    expect(voicesOfThisMachine({})).toEqual([])
  })

  it('reads with the voice that a person chose where it is made on this machine, asked anew at every line', () => {
    const { page, voice } = standInVoice([{ ...OF_THIS_MACHINE, default: true }, SECOND])
    let chosen: string | null = 'second'
    const own = browsersOwnVoice(page, () => chosen)
    own.speak('One.', () => {})
    chosen = null
    own.speak('Two.', () => {})
    expect(voice.asked.map((line) => line.voice?.name)).toEqual(['Second', 'Machine'])
  })

  it('does not read with a remote voice that bears what was chosen, nor by a kept text that names no voice: the default of this machine reads', () => {
    for (const kept of ['second', '', 'nobody', 'x'.repeat(100_000)]) {
      const { page, voice } = standInVoice([{ ...REMOTE_DEFAULT, voiceURI: 'second' }, OF_THIS_MACHINE, { ...SECOND, voiceURI: 'other' }])
      const own = browsersOwnVoice(page, () => kept)
      expect(own.speak('One.', () => {})).toBe(true)
      expect(voice.asked, kept.slice(0, 8)).toEqual([{ text: 'One.', voice: OF_THIS_MACHINE }])
      voice.voices = [{ ...REMOTE_DEFAULT, voiceURI: 'second' }]
      expect(own.hasVoice()).toBe(false)
      expect(own.speak('Two.', () => {})).toBe(false)
    }
  })

  describe('a voice of this machine whose name a voice that is not made here also bears', () => {
    it('is in no row of the list, wherever the other voice stands and whatever its mark is but `true` itself', () => {
      const lists = [
        [remoteLike(SECOND), OF_THIS_MACHINE, SECOND],
        [OF_THIS_MACHINE, SECOND, remoteLike(SECOND)],
        [OF_THIS_MACHINE, SECOND, { ...remoteLike(SECOND), voiceURI: 'second' }],
        [OF_THIS_MACHINE, SECOND, { ...remoteLike(SECOND), localService: 'true' as unknown as boolean }],
      ]
      for (const voices of lists) expect(voicesOfThisMachine(standInVoice(voices).page).map((voice) => voice.key)).toEqual(['machine'])
    })

    it('does not read where a person chose it before the other voice came: the default of this machine reads, and the choice again once the other voice is gone', () => {
      const usual = { ...OF_THIS_MACHINE, default: true }
      const { page, voice } = standInVoice([usual, SECOND])
      const own = browsersOwnVoice(page, () => 'second')
      own.speak('One.', () => {})
      voice.voices = [usual, SECOND, remoteLike(SECOND)]
      own.speak('Two.', () => {})
      expect(voicesOfThisMachine(page, 'second')).toEqual([{ key: 'machine', name: 'Machine', lang: 'en-GB', isDefault: true, reads: true }])
      voice.voices = [usual, SECOND]
      own.speak('Three.', () => {})
      expect(voice.asked.map((line) => line.voice?.name)).toEqual(['Second', 'Machine', 'Second'])
    })

    it('is passed over where it is the browser’s default: the next voice of this machine reads, and the list says so', () => {
      const { page, voice } = standInVoice([remoteLike(OF_THIS_MACHINE), { ...OF_THIS_MACHINE, default: true }, SECOND])
      const own = browsersOwnVoice(page)
      expect(own.speak('One.', () => {})).toBe(true)
      expect(voice.asked).toEqual([{ text: 'One.', voice: SECOND }])
      expect(voicesOfThisMachine(page)).toEqual([{ key: 'second', name: 'Second', lang: 'en-AU', isDefault: true, reads: true }])
    })

    it('leaves no voice where every voice of this machine is such a one: no row, and no line is handed to the browser, chosen or not', () => {
      for (const chosen of [null, 'machine', 'second']) {
        const { page, voice } = standInVoice([REMOTE_DEFAULT, remoteLike(OF_THIS_MACHINE), { ...OF_THIS_MACHINE, default: true }, SECOND, remoteLike(SECOND)])
        const own = browsersOwnVoice(page, () => chosen)
        expect(own.hasVoice()).toBe(false)
        expect(own.speak('One.', () => {})).toBe(false)
        expect(voice.asked).toEqual([])
        expect(voicesOfThisMachine(page, chosen)).toEqual([])
      }
    })

    it('is no voice to read with where the other voice bears its name in another language or in none; it is a voice as any other where the other bears its language under another name', () => {
      const { page, voice } = standInVoice([{ ...remoteLike(SECOND), lang: 'en-US' }, { ...remoteLike(OF_THIS_MACHINE), name: 'Other' }, OF_THIS_MACHINE, SECOND])
      expect(voicesOfThisMachine(page).map((one) => one.key)).toEqual(['machine'])
      browsersOwnVoice(page, () => 'second').speak('One.', () => {})
      expect(voice.asked).toEqual([{ text: 'One.', voice: OF_THIS_MACHINE }])
      const bare = standInVoice([{ ...remoteLike(SECOND), lang: 'en-US' }, OF_THIS_MACHINE, { ...SECOND, lang: '' }])
      expect(voicesOfThisMachine(bare.page).map((one) => one.key)).toEqual(['machine'])
    })
  })

  it('falls back to the default where the chosen voice left the list, and where it turned remote while a line waits', () => {
    const { page, voice } = standInVoice([OF_THIS_MACHINE, SECOND])
    const own = browsersOwnVoice(page, () => 'second')
    own.speak('One.', () => {})
    voice.voices = [OF_THIS_MACHINE]
    own.speak('Two.', () => {})
    voice.voices = [OF_THIS_MACHINE, { ...SECOND, localService: false }]
    own.speak('Three.', () => {})
    expect(voice.asked.map((line) => line.voice?.name)).toEqual(['Second', 'Machine', 'Machine'])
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
