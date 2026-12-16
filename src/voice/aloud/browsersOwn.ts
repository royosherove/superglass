import type { LineNews, Speaker } from './player'

/**
 * The browser's own voice, and the one file of the app that names it. It speaks ONLY WITH A VOICE THAT THE
 * BROWSER SAYS IS MADE ON THIS MACHINE (`localService`): a browser may list voices of a remote service beside
 * them, and a line said with one of those would leave the machine, so none is ever used, also where it is the
 * browser's default and where no other voice is there. The voice is handed to every line by its object, never
 * left to the browser to choose: a line whose utterance does not carry it is not spoken. A voice of this machine
 * that shares its name and its language with a voice that is not made here is not used either, nor listed
 * (`voicesNotOffered` says which, so that a page can say why). The
 * list may be empty as a page loads and come later: it is asked anew each time. A person may choose which of
 * these voices reads (`voicesOfThisMachine` lists them): the choice is looked for among them alone, anew at
 * every line. A browser may throw at whatever it is asked: that is answered here as no voice, and nothing is
 * thrown out of this file.
 */

/** The part of a page that speaks. A test hands in a stand-in (./testing/standInVoice.ts). */
export interface SpeakingPage {
  speechSynthesis?: Pick<SpeechSynthesis, 'getVoices' | 'speak' | 'cancel'>
  SpeechSynthesisUtterance?: new (text: string) => SpeechSynthesisUtterance
}

/** A voice of this machine as plain facts for a list: never the browser's object. */
export interface VoiceHere {
  /** What tells it from the other voices of the list, and what is kept of a person's choice. */
  key: string
  name: string
  /** Its language, as the browser writes it. */
  lang: string
  /** The voice that reads where a person chose none. */
  isDefault: boolean
  /** The voice that reads now. */
  reads: boolean
}

/** A voice made on this machine that is not offered, because a voice that is not made here bears its name. */
export interface VoiceNotOffered {
  /** What tells it from the other voices, to compare a person's choice with. */
  key: string
  /** Its name, as the browser writes it. */
  name: string
}

/** What the browser answers, and `otherwise` where it throws as it is asked. */
function asked<T>(ask: () => T, otherwise: T): T {
  try {
    return ask()
  } catch {
    return otherwise
  }
}

/** One voice to read with: the browser's object for a line, and what was read of it, each field once. */
interface Read {
  voice: SpeechSynthesisVoice
  key: string
  name: string
  lang: string
  /** Whether the browser marks it as its default. */
  browsersDefault: boolean
}

/**
 * The voices to read with, which is the one question that the list and the speaker both ask, and beside them
 * the voices made on this machine that are not offered for their name: one walk of the list answers both. A
 * voice is made on this machine only where its mark is `true` itself both as the voice is read and again once
 * the whole list is read, and not where its mark throws as it is read; an answer that is no list holds none,
 * and a thing of the list that is no voice is passed over, as is a voice of this machine of which a field
 * throws. A browser may find the voice of a line by its name: a voice of this machine whose name a voice that
 * is not made here also bears, in whatever language, is therefore no voice to read with, wherever the two
 * stand in the list. Where the name of a voice that is not made here throws as it is read, it may be the name
 * of any voice: then there is no voice to read with, and none that is not offered.
 */
function voicesHere(listed: unknown): { toReadWith: Read[]; notOffered: Read[] } {
  /** The names of the voices that are not made here, in whatever language. */
  const elsewhere = new Set<string>()
  /** Whether the name of a voice that is not made here could be read: it is then one of those names. */
  const named = (name: () => string): boolean => {
    const read = asked((): { is: string } | null => ({ is: name() }), null)
    if (read !== null) elsewhere.add(read.is)
    return read !== null
  }
  const madeHere = (one: SpeechSynthesisVoice): boolean => asked(() => one.localService === true, false)
  /** The voices whose mark was `true` itself as they were read, each with its fields: null where one of them threw. */
  const marked: Array<{ one: SpeechSynthesisVoice; read: Read | null }> = []
  for (const voice of asked((): unknown[] => (Array.isArray(listed) ? [...listed] : []), [])) {
    if (typeof voice !== 'object' || voice === null) continue
    const one = voice as SpeechSynthesisVoice
    if (madeHere(one)) marked.push({ one, read: asked((): Read | null => ({ voice: one, key: one.voiceURI, name: one.name, lang: one.lang, browsersDefault: one.default }), null) })
    else if (!named(() => one.name)) return { toReadWith: [], notOffered: [] }
  }
  // The mark of each of them is read again once the whole list is read: a voice is made here where it is `true` itself both times.
  const here: Read[] = []
  for (const { one, read } of marked) {
    if (!madeHere(one)) {
      if (!named(() => (read === null ? one.name : read.name))) return { toReadWith: [], notOffered: [] }
    } else if (read !== null) here.push(read)
  }
  const shared = ({ name }: Read): boolean => elsewhere.has(name)
  return { toReadWith: here.filter((one) => !shared(one)), notOffered: here.filter(shared) }
}

/**
 * Of the voices to read with, the one a person chose where it is among them; else the browser's default where
 * it is one of them, else the first; null where there is none. A choice that names none of them, a remote voice
 * of that name too, is passed over: what was chosen is only ever compared.
 */
const readerOf = (here: readonly Read[], chosen: string | null): Read | null => here.find((one) => one.key === chosen) ?? here.find((one) => one.browsersDefault) ?? here[0] ?? null

/** The page's speech and its maker of utterances: null in a page that cannot speak. */
function speechOf(page: SpeakingPage): { synth: NonNullable<SpeakingPage['speechSynthesis']>; Utterance: NonNullable<SpeakingPage['SpeechSynthesisUtterance']> } | null {
  const { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance } = page
  return synth && Utterance ? { synth, Utterance } : null
}

/** What the browser lists now: nothing in a page that cannot speak, and nothing where the browser throws as it is asked. */
const listOf = (page: SpeakingPage): unknown => asked(() => speechOf(page)?.synth.getVoices(), undefined)

/** The voices to read with as the browser lists them now, each once, with the one that reads given what a person chose. */
export function voicesOfThisMachine(page: SpeakingPage = globalThis, chosen: string | null = null): VoiceHere[] {
  const here = voicesHere(listOf(page)).toReadWith
  const [usual, reads] = [readerOf(here, null), readerOf(here, chosen)]
  /** The keys met so far: of two voices under one key the first has the row. */
  const keys = new Set<string>()
  return here
    .filter(({ key }) => keys.size < keys.add(key).size)
    .map((one) => ({ key: one.key, name: one.name, lang: one.lang, isDefault: one === usual, reads: one === reads }))
}

/** The voices made on this machine that are not offered for their name, as the browser lists them now. */
export function voicesNotOffered(page: SpeakingPage = globalThis): VoiceNotOffered[] {
  return voicesHere(listOf(page)).notOffered.map(({ key, name }) => ({ key, name }))
}

/** How a line that the app itself silenced ends: no fault. */
const SILENCED: readonly SpeechSynthesisErrorCode[] = ['canceled', 'interrupted']

const newsOf = (error: SpeechSynthesisErrorCode): LineNews => (SILENCED.includes(error) ? 'ended' : error === 'not-allowed' ? 'refused' : 'failed')

/** The speaker is told which voice a person chose by its caller, at every line: null where they chose none. */
export function browsersOwnVoice(page: SpeakingPage = globalThis, chosen: () => string | null = () => null): Speaker {
  const reader = (): Read | null => readerOf(voicesHere(listOf(page)).toReadWith, chosen())
  // Asked once as the page loads: a list that comes later has begun to come before the first answer.
  reader()
  const silence = (): void => asked(() => page.speechSynthesis?.cancel(), undefined)
  return {
    hasVoice: () => reader() !== null,
    speak(line, tell) {
      const own = reader()
      if (own === null) return false
      let told = tell
      /** Whether the browser was asked to say the line: it may have taken it before it threw. */
      let asking = false
      try {
        const speech = speechOf(page)
        if (!speech) return false
        const utterance = new speech.Utterance(line)
        utterance.voice = own.voice
        // An utterance with another voice, or with none, would be said by a voice of the browser's choosing.
        if (utterance.voice !== own.voice) return false
        utterance.lang = own.lang
        utterance.onstart = () => told('began')
        utterance.onend = () => told('ended')
        utterance.onerror = (event) => told(newsOf(event.error))
        asking = true
        speech.synth.speak(utterance)
        return true
      } catch {
        // A line that the browser threw at was not handed over: whatever comes of it is told to nobody, and
        // where the browser may have taken it before it threw, it is silenced.
        told = () => undefined
        if (asking) silence()
        return false
      }
    },
    silence,
  }
}
