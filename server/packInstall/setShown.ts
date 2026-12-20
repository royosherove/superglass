import { drawableConcepts } from '../../src/art/grammar'
import type { PackSetFiles } from '../../src/extend/packs/manifest'
import { SET_SHOWN_LIMITS } from '../../src/extend/packs/sampleFiles'
import type { LookedPack, MemoryPack } from './look'
import type { Planned } from './write'

/**
 * What an answer of a look hands of the icon set of each pack, so that the list can draw a few concepts in the
 * set before the pack is installed.
 *
 * - ONLY WHAT THE CHECK OF A SET WROTE OUT IS HANDED: the text that an install writes of a file of the set
 *   (`writes`), never the bytes of the file. A set that was left has no file in the look, and nothing is handed.
 * - NOTHING IS OPENED AND NOTHING IS ASKED OF ANY HOST: the texts are in the look's hand.
 * - EVERY BOUND IS ASKED BEFORE A TEXT IS LAID (`SET_SHOWN_LIMITS`): the grammar, and the pictures of the first
 *   concepts of the catalogue that the set draws by hand, so many and no more. A set is handed whole or not at
 *   all: none of a set whose grammar or one of whose handed pictures is past its bytes. The sets of one answer
 *   take so many bytes in it and no more, as JSON writes them: the first set that does not fit and every set
 *   after it are left out.
 */

type Shown = Pick<LookedPack | MemoryPack, 'card' | 'files'>

/** What the sets of one answer may still take in it, in bytes. */
interface Room {
  bytes: number
}

/** The bytes that a text takes in an answer. */
const inAnswer = (text: string): number => Buffer.byteLength(JSON.stringify(text))

/** Where each concept that a set can draw stands in the catalogue. */
const placeInCatalogue = (): ReadonlyMap<string, number> => new Map(drawableConcepts().map(({ id }, at) => [id, at]))

function shownOf({ card, files }: Shown, place: ReadonlyMap<string, number>, room: Room): PackSetFiles | null {
  if (card.iconSet === undefined) return null
  const written = files.flatMap(({ kind, name, writes }) => (writes ? [{ kind, name, svg: writes }] : []))
  const grammar = written.find(({ kind }) => kind === 'setGrammar')?.svg ?? null
  const byHand = written.filter(({ kind }) => kind === 'setPicture').sort((one, other) => (place.get(one.name) ?? Infinity) - (place.get(other.name) ?? Infinity))
  const pictures = byHand.slice(0, SET_SHOWN_LIMITS.pictures).map(({ name, svg }) => ({ name, svg }))
  if (grammar !== null && Buffer.byteLength(grammar) > SET_SHOWN_LIMITS.grammarBytes) return null
  if (pictures.some(({ svg }) => Buffer.byteLength(svg) > SET_SHOWN_LIMITS.pictureBytes)) return null
  const takes = [...(grammar === null ? [] : [grammar]), ...pictures.flatMap(({ name, svg }) => [name, svg])].reduce((sum, text) => sum + inAnswer(text), 0)
  if (takes > room.bytes) {
    // A small set after one that did not fit stays out too: nothing more of a set is handed in this answer.
    room.bytes = 0
    return null
  }
  room.bytes -= takes
  return { grammar, pictures }
}

/** For each pack of a look what is handed of its icon set; null for a pack that an install would not write, and for one that brings no set that an install writes. */
export function setShownOf(packs: readonly Shown[], plan: readonly Planned[]): (PackSetFiles | null)[] {
  const place = placeInCatalogue()
  const room: Room = { bytes: SET_SHOWN_LIMITS.answerBytes }
  return packs.map((pack, at) => (plan[at].does === 'install' || plan[at].does === 'replace' ? shownOf(pack, place, room) : null))
}
