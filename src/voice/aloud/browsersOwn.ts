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
 *
 * At each asking every field of every voice is read once, into a plain record (`VoiceRecord`), and every answer
 * is made on those records alone (`voicesOn`): what a voice would answer at a second reading is never asked.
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

/**
 * What was read of one voice of the browser's list, each field once: texts and true or false, and nothing of
 * the browser. A field that threw as it was read is null, and so is a name, a language or an address that is
 * no text.
 */
export interface VoiceRecord {
  name: string | null
  /** Its language, as the browser writes it. */
  lang: string | null
  /** The address of its service: what tells it from the other voices. */
  address: string | null
  /** Whether the browser's mark was `true` itself: false too where the mark threw. */
  madeHere: boolean
  /** Whether the browser marks it as its default. */
  browsersDefault: boolean | null
}

/** A record of a voice made on this machine of which every field could be read. */
type ReadWhole = VoiceRecord & { name: string; lang: string; address: string; browsersDefault: boolean }

const readWhole = (one: VoiceRecord): one is ReadWhole => one.madeHere && one.name !== null && one.lang !== null && one.address !== null && one.browsersDefault !== null

/** The text that a field answers: null where it throws as it is read and where it answers no text. */
function textOf(field: () => unknown): string | null {
  const read = asked(field, null)
  return typeof read === 'string' ? read : null
}

/**
 * One reading of the browser's list: the record of each voice in the order of the list, and beside each record
 * the browser's object, which is kept for one use, to be handed to a line. The list is copied once and each
 * field of each voice is read once; an answer that is no list holds none, and a thing of the list that is no
 * object, or that the list holds a second time, is passed over.
 */
function readingOf(listed: unknown): Map<VoiceRecord, SpeechSynthesisVoice> {
  const read = new Map<VoiceRecord, SpeechSynthesisVoice>()
  const met = new Set<object>()
  for (const thing of asked((): unknown[] => (Array.isArray(listed) ? [...listed] : []), [])) {
    if (typeof thing !== 'object' || thing === null || met.has(thing)) continue
    met.add(thing)
    const one = thing as SpeechSynthesisVoice
    const record: VoiceRecord = {
      madeHere: asked(() => one.localService === true, false),
      name: textOf(() => one.name),
      lang: textOf(() => one.lang),
      address: textOf(() => one.voiceURI),
      browsersDefault: asked((): boolean | null => Boolean(one.default), null),
    }
    read.set(record, one)
  }
  return read
}

/**
 * Of the voices to read with, the one a person chose where it is among them; else the browser's default where
 * it is one of them, else the first; null where there is none. A choice that names none of them, a remote voice
 * of that name too, is passed over: what was chosen is only ever compared.
 */
const readerOf = (offered: readonly ReadWhole[], chosen: string | null): ReadWhole | null => offered.find((one) => one.address === chosen) ?? offered.find((one) => one.browsersDefault) ?? offered[0] ?? null

/**
 * Every answer about the voices, made on the records of one reading and on what a person chose, and on nothing
 * of the browser: the rows of the voices that are offered, the voices that are not offered for their name, and
 * the record of the voice that reads. A voice is offered where it is made on this machine, every field of it
 * could be read, and no voice that is not made here bears its name: a browser may find the voice of a line by
 * its name, in whatever language and wherever the two stand in the list. Where the name of a voice that is not
 * made here could not be read, it may be the name of any voice: then no voice is offered, and none is named as
 * not offered. Of two offered voices under one key the first has the row.
 */
export function voicesOn(records: readonly VoiceRecord[], chosen: string | null): { voices: VoiceHere[]; notOffered: VoiceNotOffered[]; reads: ReadWhole | null } {
  const elsewhere = records.filter((one) => !one.madeHere)
  if (elsewhere.some((one) => one.name === null)) return { voices: [], notOffered: [], reads: null }
  const names = new Set(elsewhere.map((one) => one.name))
  const here = records.filter(readWhole)
  const offered = here.filter((one) => !names.has(one.name))
  const [usual, reads] = [readerOf(offered, null), readerOf(offered, chosen)]
  const keys = new Set<string>()
  return {
    voices: offered.filter(({ address }) => keys.size < keys.add(address).size).map((one) => ({ key: one.address, name: one.name, lang: one.lang, isDefault: one === usual, reads: one === reads })),
    notOffered: here.filter((one) => names.has(one.name)).map(({ address, name }) => ({ key: address, name })),
    reads,
  }
}

/** The page's speech and its maker of utterances: null in a page that cannot speak. */
function speechOf(page: SpeakingPage): { synth: NonNullable<SpeakingPage['speechSynthesis']>; Utterance: NonNullable<SpeakingPage['SpeechSynthesisUtterance']> } | null {
  const { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance } = page
  return synth && Utterance ? { synth, Utterance } : null
}

/** What the browser lists now: nothing in a page that cannot speak, and nothing where the browser throws as it is asked. */
const listOf = (page: SpeakingPage): unknown => asked(() => speechOf(page)?.synth.getVoices(), undefined)

/**
 * The voices to read with as the browser lists them now, each once, with the one that reads given what a
 * person chose, and the voices made on this machine that are not offered for their name: one reading of the
 * list answers both.
 */
export function voicesAsked(page: SpeakingPage = globalThis, chosen: string | null = null): { voices: VoiceHere[]; notOffered: VoiceNotOffered[] } {
  const { voices, notOffered } = voicesOn([...readingOf(listOf(page)).keys()], chosen)
  return { voices, notOffered }
}

/** The voices to read with as the browser lists them now, each once, with the one that reads given what a person chose. */
export const voicesOfThisMachine = (page: SpeakingPage = globalThis, chosen: string | null = null): VoiceHere[] => voicesAsked(page, chosen).voices

/** The voices made on this machine that are not offered for their name, as the browser lists them now. */
export const voicesNotOffered = (page: SpeakingPage = globalThis): VoiceNotOffered[] => voicesAsked(page).notOffered

/** How a line that the app itself silenced ends: no fault. */
const SILENCED: readonly SpeechSynthesisErrorCode[] = ['canceled', 'interrupted']

const newsOf = (error: SpeechSynthesisErrorCode): LineNews => (SILENCED.includes(error) ? 'ended' : error === 'not-allowed' ? 'refused' : 'failed')

/** The speaker is told which voice a person chose by its caller, at every line: null where they chose none. */
export function browsersOwnVoice(page: SpeakingPage = globalThis, chosen: () => string | null = () => null): Speaker {
  /** The voice that reads now, by one reading of the list: the browser's object for the line, and the language of its record. */
  const reader = (): { voice: SpeechSynthesisVoice; lang: string } | null => {
    const read = readingOf(listOf(page))
    const { reads } = voicesOn([...read.keys()], chosen())
    const voice = reads && read.get(reads)
    return reads && voice ? { voice, lang: reads.lang } : null
  }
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
