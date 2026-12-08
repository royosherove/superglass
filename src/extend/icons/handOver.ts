import { makeSet } from '../../art/grammar'
import { setFormerFills } from '../../art/registry'
import type { ShapeThemeMaker } from '../../art/registry'
import type { Extension } from '../format'
import { papersOf } from './papers'
import type { IconsContent } from './work'

/**
 * How a set of the shelf reaches the registry (src/art/registry.ts), whether it is taken in (./take.ts) or laid
 * at rest (./rest.ts): the papers it had are said first, so that whoever hears of the set may ask at once which
 * colours it gave before, and then its pictures go over with its grammar as the maker of what it has not drawn.
 */

/** What draws the concepts a set has no picture for: its grammar's maker, or nothing for a set that has none. */
export function makerOf(content: IconsContent): ShapeThemeMaker | undefined {
  return content.grammar ? makeSet(content.grammar) : undefined
}

/** Says the papers `extension` had, then hands its pictures and its maker to `lay`, and answers what `lay` answers. */
export function handOver<T>(extension: Extension, lay: (pictures: IconsContent['pictures'], maker: ShapeThemeMaker | undefined) => T): T {
  const content = extension.content as IconsContent
  setFormerFills(extension.id, papersOf(extension.remembered))
  return lay(content.pictures, makerOf(content))
}
