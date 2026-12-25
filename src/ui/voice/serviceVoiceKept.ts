import { browserKey, readItem, removeItem, writeItem } from '../../store/browserMemory'
import { SPEECH_SERVICES } from './words'
import type { SpeechServiceId } from './words'

/**
 * Which voice a person chose for each speech service: the id of the voice, kept in this browser under a key
 * that bears the id of its service, and nowhere else. Ids alone: no name of a voice, no language and no word
 * that a service said is kept. What the browser holds may have been written by another program, so it is read
 * anew each time and taken only where it is the id of a voice under a service of the table: anything else is
 * no choice, and the first voice of the service reads. Only the part Connections of Settings writes it.
 */

/** The id of a voice as the server takes it. */
const VOICE_ID = /^[A-Za-z0-9_-]{1,100}$/

const isService = (id: unknown): id is SpeechServiceId => SPEECH_SERVICES.some((service) => service.id === id)

/** Whether a value is the id of a voice: text that the server takes as one, and no name that every object bears or that a service of the table goes by. */
export const isVoiceId = (value: unknown): value is string => typeof value === 'string' && VOICE_ID.test(value) && !(value in Object.prototype) && !isService(value)

const keyOf = (service: SpeechServiceId): string => browserKey(`voice.service.${service}`)

/** The choices of this visit that the browser did not keep. */
const ofVisit = new Map<SpeechServiceId, string>()

/** The voice that a person chose for this service; null where none is chosen. */
export function keptVoice(service: SpeechServiceId): string | null {
  if (!isService(service)) return null
  const kept = ofVisit.get(service) ?? readItem(keyOf(service))
  return isVoiceId(kept) ? kept : null
}

/** Keeps the voice that a person chose for this service, or takes the choice back with null. What is no id of a voice changes nothing. */
export function keepVoice(service: SpeechServiceId, voice: string | null): void {
  if (!isService(service) || (voice !== null && !isVoiceId(voice))) return
  ofVisit.delete(service)
  if (voice === null) return removeItem(keyOf(service))
  // In a browser that keeps nothing the choice holds for this visit of the page.
  if (writeItem(keyOf(service), voice) !== 'ok') ofVisit.set(service, voice)
}
