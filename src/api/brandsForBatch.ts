import type { Brand } from '../look/brand'
import type { BrandRead } from '../look/brandRead'
import { NAME } from '../name.mjs'
import { didYouMean, show, showId, showSome } from './fields'
import type { Fail } from './fields'

/**
 * THE BRANDS OF A BATCH: a brand that an operation names is one that its workspace keeps. A brand is a small
 * file, so nothing is read before the batch: whoever has a workspace hands the batch a door to its brands
 * (`ApplyOptions`), which is asked only where an operation names one.
 */

/** What the workspace has under a name: the brand as its reader read it, or why it could not be read. */
export type BrandNamed = BrandHere | { unreadable: string }

/** A brand that was read, and what of it was left out. */
export interface BrandHere extends Pick<BrandRead, 'left' | 'picturesLeft'> {
  brand: Brand
}

export interface BrandsDoor {
  /** The brand of this id; null where the workspace has none. */
  named: (id: string) => BrandNamed | null
  /** The ids of its brands: asked only where an operation names one that is not there. */
  ids: () => readonly string[]
}

/** The most brands that a refusal names. */
const MOST_NAMED = 20

/** How a workspace gets a brand, for one that has none. */
const KEEP_ONE = `"${NAME.command} brand from <diagram> --as <id>" takes one from a diagram that looks right (tool: save_brand), or send the brand itself as an object.`

/** What is said of a name that no brand of the workspace has: the nearest, and those there are. */
function noSuchBrand(written: string, ids: readonly string[]): string {
  if (ids.length === 0) return `"brand" ${showId(written)}: this workspace has no brand yet. ${KEEP_ONE}`
  return `"brand" ${showId(written)} is not a brand of this workspace.${didYouMean(written, ids)} Its brands: ${showSome(ids, show, MOST_NAMED)}.`
}

/** The brand that an operation names. Refused, with what to send instead, where the workspace has none of that name or cannot read it. */
export function brandNamed(written: string, door: BrandsDoor, fail: Fail): BrandHere {
  const found = door.named(written)
  if (!found) return fail(noSuchBrand(written, door.ids()))
  if ('unreadable' in found) return fail(`"brand" ${showId(written)} cannot be laid: ${found.unreadable}`)
  return found
}
