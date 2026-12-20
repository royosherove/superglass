import { readIconSet, setCounts } from '../../art/check'
import type { IconSetContent } from '../../art/check'
import type { KindWork } from '../kinds'
import { SET_WAITS } from './kind'
import { papersAfter } from './papers'
import { showsOfSet } from './shows'

/**
 * The work of the kind "icons": what reads a set's content and says what it adds. Loaded with the first use of the kind, never with
 * the app's start: the check brings the grammar, the table of signs and the 43 signs the app's own glyph set
 * does not have. Pure: it runs in the tab and in the server's process.
 */

/** A set's content once it is read: fresh objects, every field of the grammar filled (src/art/check.ts). */
export type IconsContent = IconSetContent

/** "1 picture", "12 pictures". */
function pictures(n: number): string {
  return n === 1 ? '1 picture' : `${n} pictures`
}

/**
 * One sentence of what a set adds, for the card that asks: how many pictures it drew itself, and what draws the
 * rest (its grammar, or Icon tiles for a set that has none).
 */
export function saysOfSet(content: IconsContent): string {
  const { own } = setCounts(content)
  const rest = content.grammar ? 'its grammar for the rest' : 'Icon tiles for the rest'
  const drew = own === 0 ? 'every picture from its grammar' : `${pictures(own)} of its own, ${rest}`
  return `It adds an icon set: ${drew}. ${SET_WAITS}`
}

/**
 * What a put that says "merge" comes to: the kept set with the sent pictures laid over it, and the sent grammar
 * where one was sent. So an agent sends 190 pictures in several calls. It passes the door again.
 */
function mergedSet(kept: IconsContent, sent: IconsContent): IconsContent {
  const grammar = sent.grammar ?? kept.grammar
  return { pictures: { ...kept.pictures, ...sent.pictures }, ...(grammar ? { grammar } : {}) }
}

/** The same counts as the sheet says them over every concept: "12 pictures of its own, 178 from its grammar." */
export function sheetSaid(content: IconsContent): string {
  const { own, rest } = setCounts(content)
  return `${pictures(own)} of its own, ${rest} from ${content.grammar ? 'its grammar' : 'Icon tiles'}.`
}

export const iconsWork: KindWork<IconsContent> = {
  check(content, problems) {
    const read = readIconSet(content)
    problems.push(...read.problems)
    return read.content
  },
  says: saysOfSet,
  shows: showsOfSet,
  remembers: papersAfter,
  merges: mergedSet,
}
