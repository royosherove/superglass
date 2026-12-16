import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { browsersOwnVoice, voicesNotOffered, voicesOfThisMachine } from './browsersOwn'
import type { SpeakingPage } from './browsersOwn'
import { createPlayer } from './player'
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

/** What a browser may throw: an Error, and a thing that is no Error. */
const THROWN: Array<[string, unknown]> = [
  ['an Error', new Error('refused')],
  ['a thing that is no Error', 'refused'],
]

/** A copy of `voice` whose `field` throws as it is read. */
const throwing = (voice: ListedVoice, field: keyof ListedVoice, thrown: unknown = new Error('refused')): ListedVoice =>
  Object.defineProperty({ ...voice }, field, {
    get: () => {
      throw thrown
    },
  })

/** A copy of `voice` whose mark answers in turn, round and round: the word `throws` is a reading that throws. */
const turning = (voice: ListedVoice, marks: ReadonlyArray<boolean | 'throws'>): ListedVoice => {
  let readings = 0
  return Object.defineProperty({ ...voice }, 'localService', {
    get: () => {
      const mark = marks[readings++ % marks.length]
      if (mark === 'throws') throw new Error('refused')
      return mark
    },
  })
}

/** A copy of `voice` whose `field` does `turn` each time it is read, and then answers as `voice` does. */
const turningAnother = (voice: ListedVoice, field: keyof ListedVoice, turn: () => void): ListedVoice => Object.defineProperty({ ...voice }, field, { get: () => (turn(), voice[field]) })

/** A stand-in of the browser's voice whose list is made anew by `list` each time it is asked. */
const listedAnew = (list: () => ListedVoice[]): ReturnType<typeof standInVoice> => {
  const standIn = standInVoice()
  Object.defineProperty(standIn.voice, 'voices', { get: list })
  return standIn
}

/** What a reading answers, or the word `throws`. */
const read = (reading: () => unknown): unknown => {
  try {
    return reading()
  } catch {
    return 'throws'
  }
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

  it('says which voices made on this machine are not offered for their name, as plain facts: none where every voice is offered, where no voice of this machine is listed, and where the browser throws', () => {
    const { page, voice } = standInVoice([remoteLike(SECOND), OF_THIS_MACHINE, SECOND, { ...SECOND, voiceURI: 'third' }])
    expect(voicesNotOffered(page)).toEqual([
      { key: 'second', name: 'Second' },
      { key: 'third', name: 'Second' },
    ])
    expect(voicesOfThisMachine(page).map((one) => one.key)).toEqual(['machine'])
    for (const listed of [[OF_THIS_MACHINE, SECOND], [], [REMOTE_DEFAULT, remoteLike(SECOND)], [throwing(SECOND, 'name'), remoteLike(SECOND)]]) {
      voice.voices = listed
      expect(voicesNotOffered(page)).toEqual([])
    }
    voice.voices = [throwing(remoteLike(SECOND), 'localService'), SECOND]
    expect(voicesNotOffered(page)).toEqual([{ key: 'second', name: 'Second' }])
    page.speechSynthesis!.getVoices = () => {
      throw new Error('no voices')
    }
    expect(voicesNotOffered(page)).toEqual([])
  })

  describe('where the browser throws', () => {
    it.each(THROWN.flatMap(([what, thrown]) => (['speechSynthesis', 'SpeechSynthesisUtterance'] as const).map((name) => [name, what, thrown] as const)))(
      'has no voice, and loads all the same, where the page’s %s throws %s as it is read: no row, no line, and silence does nothing; a speech that no longer throws is heard',
      (name, _what, thrown) => {
        const { page, voice } = standInVoice()
        const whole = page[name]
        let throws = true
        Object.defineProperty(page, name, {
          get: () => {
            if (throws) throw thrown
            return whole
          },
        })
        const own = browsersOwnVoice(page)
        expect(own.hasVoice()).toBe(false)
        expect(own.speak('One.', () => {})).toBe(false)
        expect(read(() => own.silence())).toBe(undefined)
        expect(voicesOfThisMachine(page)).toEqual([])
        expect(voice.asked).toEqual([])
        throws = false
        expect(own.hasVoice()).toBe(true)
        expect(voicesOfThisMachine(page).map((one) => one.key)).toEqual(['machine'])
      },
    )

    it.each(THROWN)('takes a voice whose mark throws %s as it is read as not made here: it is in no row and never reads, and its name takes its twins away', (_what, thrown) => {
      const unmarked = throwing({ ...SECOND, name: 'Machine' }, 'localService', thrown)
      const { page, voice } = standInVoice([OF_THIS_MACHINE, unmarked, SECOND])
      expect(voicesOfThisMachine(page).map((one) => one.key)).toEqual(['second'])
      const own = browsersOwnVoice(page, () => 'machine')
      expect(own.speak('One.', () => {})).toBe(true)
      expect(voice.asked.map((line) => line.voice)).toEqual([SECOND])
      voice.voices = [unmarked]
      expect([own.hasVoice(), own.speak('Two.', () => {}), voicesOfThisMachine(page)]).toEqual([false, false, []])
      expect(voice.asked).toHaveLength(1)
    })

    it.each((['name', 'voiceURI', 'lang', 'default'] as const).flatMap((field) => THROWN.map(([what, thrown]) => [field, what, thrown] as const)))(
      'passes over a voice of this machine whose `%s` throws %s as it is read: the voices beside it are listed and read, and alone it is no voice',
      (field, _what, thrown) => {
        const unread = throwing(OF_THIS_MACHINE, field, thrown)
        const { page, voice } = standInVoice([unread, SECOND])
        expect(voicesOfThisMachine(page, 'machine').map((one) => [one.key, one.reads])).toEqual([['second', true]])
        const own = browsersOwnVoice(page, () => 'machine')
        expect(own.speak('One.', () => {})).toBe(true)
        expect(voice.asked.map((line) => line.voice)).toEqual([SECOND])
        voice.voices = [unread]
        expect([own.hasVoice(), own.speak('Two.', () => {}), voicesOfThisMachine(page)]).toEqual([false, false, []])
        expect(voice.asked).toHaveLength(1)
      },
    )

    it.each(THROWN)('answers false where the maker of an utterance, the handing of the voice or `speak` throws %s, and tells nothing of that line afterwards', (_what, thrown) => {
      const refuse = (): never => {
        throw thrown
      }
      const { page, voice } = standInVoice()
      const { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance } = page
      const own = browsersOwnVoice(page)
      const line = told()
      page.SpeechSynthesisUtterance = function () {
        refuse()
      } as unknown as typeof Utterance
      expect(own.speak('One.', line.tell)).toBe(false)
      page.SpeechSynthesisUtterance = function () {
        return Object.defineProperty({}, 'voice', { set: refuse })
      } as unknown as typeof Utterance
      expect(own.speak('Two.', line.tell)).toBe(false)
      expect(voice.asked).toEqual([])
      page.SpeechSynthesisUtterance = Utterance
      const takes = synth!.speak
      synth!.speak = refuse
      expect(own.speak('Three.', line.tell)).toBe(false)
      // A browser that took the line and threw then.
      synth!.speak = (utterance) => {
        takes(utterance)
        refuse()
      }
      expect(own.speak('Four.', line.tell)).toBe(false)
      voice.begin()
      voice.end()
      expect(line.news).toEqual([])
      synth!.speak = takes
      expect(own.speak('Five.', line.tell)).toBe(true)
      voice.begin()
      expect(line.news).toEqual(['began'])
    })

    it.each(THROWN)('silences a line that the browser took before its `speak` threw %s, once, and tells nothing of it; a line that the browser was never asked to say is not silenced, a silencing that throws is answered here, and a good line afterwards is handed and told', (_what, thrown) => {
      const refuse = (): never => {
        throw thrown
      }
      const { page, voice } = standInVoice()
      const { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance } = page
      const own = browsersOwnVoice(page)
      const line = told()
      const [takes, silences] = [synth!.speak, synth!.cancel]
      synth!.speak = (utterance) => {
        takes(utterance)
        refuse()
      }
      expect(own.speak('One.', line.tell)).toBe(false)
      expect([voice.asked.map((one) => one.text), voice.cancelled]).toEqual([['One.'], 1])
      page.SpeechSynthesisUtterance = function () {
        refuse()
      } as unknown as typeof Utterance
      expect(own.speak('Two.', line.tell)).toBe(false)
      expect(voice.cancelled).toBe(1)
      page.SpeechSynthesisUtterance = Utterance
      synth!.cancel = refuse
      expect(read(() => own.speak('Three.', line.tell))).toBe(false)
      // The browser still holds that line, and tells of it late.
      voice.begin()
      voice.end()
      expect(line.news).toEqual([])
      synth!.speak = takes
      synth!.cancel = silences
      expect(own.speak('Four.', line.tell)).toBe(true)
      voice.begin()
      expect([line.news, voice.asked.map((one) => one.text), voice.cancelled]).toEqual([['began'], ['One.', 'Three.', 'Four.'], 1])
    })

    it('leaves no line with the browser where `speak` threw after it took a line of the player: it is silenced once and told nothing, a stop then silences nothing more, and the next line is said', () => {
      const { page, voice } = standInVoice()
      const synth = page.speechSynthesis!
      const takes = synth.speak
      synth.speak = (utterance) => {
        takes(utterance)
        throw new Error('refused')
      }
      const player = createPlayer({ speaker: browsersOwnVoice(page), setTimeout: () => 0, clearTimeout: () => {} })
      const line = told()
      expect(player.say('One.', line.tell)).toBe(false)
      expect(voice.cancelled).toBe(1)
      player.stop()
      expect([voice.cancelled, line.news]).toEqual([1, []])
      synth.speak = takes
      expect(player.say('Two.', line.tell)).toBe(true)
      voice.begin()
      expect([line.news, voice.asked.map((one) => one.text), voice.cancelled]).toEqual([['began'], ['One.', 'Two.'], 1])
    })

    it.each(THROWN)('does nothing where the browser throws %s as it is silenced', (_what, thrown) => {
      const { page } = standInVoice()
      page.speechSynthesis!.cancel = () => {
        throw thrown
      }
      expect(read(() => browsersOwnVoice(page).silence())).toBe(undefined)
    })

    it('hands every line over with a voice whose mark is `true` itself and whose name no voice of another mark bears, whichever field of whichever voice throws', () => {
      const fields = ['localService', 'name', 'voiceURI', 'lang', 'default'] as const
      for (const field of fields)
        for (const [, thrown] of THROWN)
          for (const hard of [OF_THIS_MACHINE, remoteLike(OF_THIS_MACHINE), remoteLike(SECOND), { ...SECOND, name: 'Machine' }]) {
            const listed = [OF_THIS_MACHINE, throwing(hard, field, thrown), SECOND, { ...SECOND, voiceURI: 'third' }]
            const { page, voice } = standInVoice(listed)
            for (const chosen of [null, 'machine', 'second', 'third', 'far machine']) browsersOwnVoice(page, () => chosen).speak('One.', () => {})
            expect(voice.asked.length).toBeLessThanOrEqual(5)
            for (const { voice: handed } of voice.asked) {
              expect(fields.map((one) => read(() => handed![one]))).not.toContain('throws')
              expect(handed!.localService).toBe(true)
              expect(listed.filter((one) => read(() => one.localService) !== true && read(() => one.name) === handed!.name)).toHaveLength(0)
            }
          }
    })
  })

  describe('a voice whose mark or whose name cannot be relied on', () => {
    it.each([
      ['`true`, then `false`', [true, false]],
      ['`false`, then `true`', [false, true]],
      ['`true`, then throws', [true, 'throws']],
      ['throws, then `true`', ['throws', true]],
    ] as const)('is not made here where its mark answers %s, round and round: the mark is read again once the whole list is read; it is in no row, no line is handed with it, and its name takes its twins away', (_what, marks) => {
      const { page, voice } = standInVoice([turning(OF_THIS_MACHINE, marks)])
      const own = browsersOwnVoice(page)
      for (const line of ['One.', 'Two.', 'Three.', 'Four.']) expect([own.hasVoice(), own.speak(line, () => {}), voicesOfThisMachine(page)]).toEqual([false, false, []])
      expect(voice.asked).toEqual([])
      voice.voices = [turning({ ...SECOND, name: 'Machine' }, marks), OF_THIS_MACHINE, SECOND]
      for (const line of ['Five.', 'Six.', 'Seven.']) {
        expect(voicesOfThisMachine(page).map((one) => one.key)).toEqual(['second'])
        expect(voicesNotOffered(page)).toEqual([{ key: 'machine', name: 'Machine' }])
        expect(own.speak(line, () => {})).toBe(true)
      }
      expect(voice.asked.map((line) => line.voice)).toEqual([SECOND, SECOND, SECOND])
    })

    it.each(THROWN)('leaves no voice at all where it is not made here and its name throws %s as it is read: no row, no line, and none is said to share its name; the voices are heard again once it has left', (_what, thrown) => {
      const far = remoteLike(SECOND)
      const unmarked = Object.defineProperty(throwing(far, 'name', thrown), 'localService', {
        get: () => {
          throw thrown
        },
      })
      for (const unnamed of [throwing(far, 'name', thrown), throwing({ ...far, localService: 'true' as unknown as boolean }, 'name', thrown), unmarked]) {
        for (const listed of [
          [OF_THIS_MACHINE, unnamed, SECOND],
          [unnamed, OF_THIS_MACHINE],
          [OF_THIS_MACHINE, SECOND, remoteLike(SECOND), unnamed],
        ]) {
          const { page, voice } = standInVoice(listed)
          const own = browsersOwnVoice(page, () => 'machine')
          expect([own.hasVoice(), own.speak('One.', () => {}), voicesOfThisMachine(page, 'machine'), voicesNotOffered(page)]).toEqual([false, false, [], []])
          expect(voice.asked).toEqual([])
          voice.voices = [OF_THIS_MACHINE, SECOND]
          expect([own.hasVoice(), own.speak('Two.', () => {})]).toEqual([true, true])
          expect(voice.asked).toEqual([{ text: 'Two.', voice: OF_THIS_MACHINE }])
        }
      }
    })

    it('leaves no voice at all where its mark is `true` at its first reading alone and its name throws as it is read', () => {
      const shifting = Object.defineProperty(turning(SECOND, [true, false]), 'name', {
        get: () => {
          throw new Error('refused')
        },
      })
      const { page, voice } = standInVoice([OF_THIS_MACHINE, shifting])
      const own = browsersOwnVoice(page)
      for (const line of ['One.', 'Two.', 'Three.']) expect([own.hasVoice(), own.speak(line, () => {}), voicesOfThisMachine(page), voicesNotOffered(page)]).toEqual([false, false, [], []])
      expect(voice.asked).toEqual([])
    })

    describe('whose mark another thing of the list turns as that thing is read', () => {
      /** Lays the mark of `voice`: `true`, `false`, or a reading that throws. */
      const mark = (voice: ListedVoice, to: boolean | { thrown: unknown }): void => {
        const throws = (): never => {
          throw (to as { thrown: unknown }).thrown
        }
        Object.defineProperty(voice, 'localService', typeof to === 'boolean' ? { value: to, configurable: true } : { get: throws, configurable: true })
      }
      /** The other thing: a voice, and the field of it whose reading turns the mark of the first voice. */
      const OTHERS = [
        ['the mark of a voice that is not made here', REMOTE_DEFAULT, 'localService'],
        ['the name of a voice that is not made here', REMOTE_DEFAULT, 'name'],
        ['the mark of a voice of this machine', SECOND, 'localService'],
        ['the key of a voice of this machine', SECOND, 'voiceURI'],
      ] as const
      const TURNS: Array<[string, boolean | { thrown: unknown }]> = [['`false`', false], ...THROWN.map(([what, thrown]): [string, { thrown: unknown }] => [`a reading that throws ${what}`, { thrown }])]

      it.each(OTHERS.flatMap(([what, other, field]) => TURNS.map(([how, to]) => [what, how, other, field, to] as const)))(
        'is not made here where the reading of %s turns its mark to %s, wherever the two stand in the list: its mark is read again once the whole list is read; it is in no row and no line is handed with it',
        (_what, _how, other, field, to) => {
          for (const order of [(first: ListedVoice, later: ListedVoice) => [first, later], (first: ListedVoice, later: ListedVoice) => [later, first]]) {
            const turned = { ...OF_THIS_MACHINE }
            const another = turningAnother(other, field, () => mark(turned, to))
            // The browser lists the first voice as made here at every asking; the other thing turns it as the list is read.
            const { page, voice } = listedAnew(() => (mark(turned, true), order(turned, another)))
            const own = browsersOwnVoice(page, () => 'machine')
            // The other voice reads where it is of this machine; else there is none.
            const reads = other.localService
            for (const line of ['One.', 'Two.', 'Three.']) {
              expect(voicesOfThisMachine(page, 'machine').map((one) => [one.key, one.reads])).toEqual(reads ? [['second', true]] : [])
              expect(voicesNotOffered(page)).toEqual([])
              expect([own.hasVoice(), own.speak(line, () => {})]).toEqual([reads, reads])
            }
            expect(voice.asked.map((line) => line.voice === another)).toEqual(reads ? [true, true, true] : [])
          }
        },
      )

      it('gives its name to the names of the voices that are not made here: a voice of this machine of the same name is not offered, and the list says so', () => {
        const turned = { ...OF_THIS_MACHINE }
        const twin = { ...SECOND, name: 'Machine' }
        const another = turningAnother(REMOTE_DEFAULT, 'name', () => mark(turned, false))
        const { page, voice } = listedAnew(() => (mark(turned, true), [turned, twin, another]))
        const own = browsersOwnVoice(page, () => 'second')
        for (const line of ['One.', 'Two.']) {
          expect([own.hasVoice(), own.speak(line, () => {}), voicesOfThisMachine(page, 'second')]).toEqual([false, false, []])
          expect(voicesNotOffered(page)).toEqual([{ key: 'second', name: 'Machine' }])
        }
        expect(voice.asked).toEqual([])
      })
    })

    it('changes nothing for voices that answer the same at every reading: they are offered and read with by the one rule, in every list of up to three voices of twenty-four kinds', () => {
      const kinds: ListedVoice[] = []
      for (const mark of [true, false, 'true'])
        for (const name of ['A', 'B'])
          for (const voiceURI of ['a', 'b'])
            for (const usual of [true, false]) kinds.push({ name, localService: mark as boolean, default: usual, lang: 'en-GB', voiceURI })
      const lists: ListedVoice[][] = [[]]
      for (const first of kinds) {
        lists.push([first])
        for (const second of kinds) {
          lists.push([first, second])
          for (const third of kinds) lists.push([first, second, third])
        }
      }
      let handed = 0
      for (const list of lists)
        for (const chosen of [null, 'a', 'b']) {
          const listed = list.map((kind) => ({ ...kind }))
          // The rule, written apart from the app.
          const elsewhere = listed.filter((one) => one.localService !== true).map((one) => one.name)
          const offered = listed.filter((one) => one.localService === true && !elsewhere.includes(one.name))
          const reader = offered.find((one) => one.voiceURI === chosen) ?? offered.find((one) => one.default) ?? offered[0] ?? null
          const { page, voice } = standInVoice(listed)
          const own = browsersOwnVoice(page, () => chosen)
          expect([own.hasVoice(), own.speak('One.', () => {})]).toEqual([reader !== null, reader !== null])
          expect(voice.asked.map((line) => listed.indexOf(line.voice!))).toEqual(reader === null ? [] : [listed.indexOf(reader)])
          expect(voicesOfThisMachine(page, chosen).map((one) => [one.key, one.reads])).toEqual(
            offered.filter((one) => one === offered.find((first) => first.voiceURI === one.voiceURI)).map((one) => [one.voiceURI, one === reader]),
          )
          expect(voicesNotOffered(page).map((one) => one.key)).toEqual(listed.filter((one) => one.localService === true && elsewhere.includes(one.name)).map((one) => one.voiceURI))
          handed += voice.asked.length
        }
      // A row that hands no line holds nothing.
      expect([lists.length, handed]).toEqual([14_425, 13_656])
    })
  })

  it('reads each voice a bounded number of times at one listing: ten times the voices are about ten times the readings', () => {
    const readings = (count: number): number => {
      let keysRead = 0
      const voices = Array.from({ length: count }, (_, at) =>
        Object.defineProperty({ ...OF_THIS_MACHINE, name: `Voice ${at}` }, 'voiceURI', {
          get: () => {
            keysRead += 1
            return `voice ${at}`
          },
        }),
      )
      expect(voicesOfThisMachine(standInVoice(voices).page, `voice ${count - 1}`)).toHaveLength(count)
      return keysRead
    }
    const [few, many] = [readings(500), readings(5_000)]
    expect(many / few).toBeGreaterThan(5)
    expect(many / few).toBeLessThan(20)
  })
})
