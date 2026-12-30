import type { SvgWork } from '../art/readSvg'
import type { Brand } from '../look/brand'
import { BRAND_LIMITS } from '../look/brandRead'
import type { BrandRead, JudgePicture } from '../look/brandRead'
import { NAME } from '../name.mjs'
import { didYouMean, show, showId, showSome } from './fields'
import type { Fail } from './fields'
import { judgeSentArtwork } from './sentArtwork'

/**
 * THE BRANDS OF A BATCH: a brand that an operation names is one that its workspace keeps. A brand is a small
 * file, so nothing is read before the batch: whoever has a workspace hands the batch a door to its brands
 * (`ApplyOptions`), which is asked only where an operation names one.
 *
 * THEIR WORK IS BOUNDED TOGETHER (`BrandsWork`), whether an operation names a brand or sends it: each is read once a
 * batch and draws on one count, and one that comes when nothing is left of it is refused. A brand begins while some is
 * left and is then read as if it stood alone, so a batch with one brand reads what a look at that brand reads.
 */

/** What is left of the steps that the brands of one batch may take, counted as those of its pictures are. */
export type BrandsWork = SvgWork

/** What the parts of a brand draw on it, by measure: a step is less than a thousandth of a thousandth of a second. */
export const BRAND_STEPS = {
  /** All the brands of a batch: as much as three of the fullest. */
  batch: 3 * BRAND_LIMITS.work,
  /** The rules and colours of one. */
  brand: 5_000,
  /** One font file. */
  font: 40_000,
} as const

export const brandsWork = (): BrandsWork => ({ left: BRAND_STEPS.batch })

/** The judge of a brand's pictures: each is judged on the bound of its own brand, and what it drew is counted for the batch. */
export const judgeCounted = (work: BrandsWork): JudgePicture => (svg, own) => {
  const before = own.left
  const judged = judgeSentArtwork(svg, own)
  work.left -= before - own.left
  return judged
}

/** The brands that the operations of one batch sent as objects, by their words, and what is left of its work. */
export interface BrandsOfBatch {
  work: BrandsWork
  sent: Map<string, BrandHere>
}

export const brandsOfBatch = (): BrandsOfBatch => ({ work: brandsWork(), sent: new Map() })

/** Said of the brand that comes past the bound. */
export const SPLIT_THE_BATCH = 'the brands of this batch ask for more work than one batch may, so none of it was done. Split it here: send the operations before this one, then this one and the rest as a batch of their own.'

/** What the workspace has under a name: the brand as its reader read it, why it could not be read, or that nothing is left of the work of the batch. */
export type BrandNamed = BrandHere | { unreadable: string } | 'past the bound'

/** A brand that was read, and what of it was left out. */
export interface BrandHere extends Pick<BrandRead, 'left' | 'picturesLeft'> {
  brand: Brand
}

export interface BrandsDoor {
  /** The brand of this id, read on the work of the batch, where it is asked for one; null where the workspace has none. */
  named: (id: string, work?: BrandsWork) => BrandNamed | null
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
export function brandNamed(written: string, door: BrandsDoor, work: BrandsWork, fail: Fail): BrandHere {
  const found = door.named(written, work)
  if (!found) return fail(noSuchBrand(written, door.ids()))
  if (found === 'past the bound') return fail(`"brand" ${showId(written)}: ${SPLIT_THE_BATCH}`)
  if ('unreadable' in found) return fail(`"brand" ${showId(written)} cannot be laid: ${found.unreadable}`)
  return found
}
