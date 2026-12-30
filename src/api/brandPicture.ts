import type { BrandKept } from '../look/brand'
import { picturesLeftSay } from '../look/brandRead'
import { NAME } from '../name.mjs'
import { SPLIT_THE_BATCH } from './brandsForBatch'
import type { BrandHere, BrandsDoor, BrandsWork } from './brandsForBatch'
import { show, showId, showSome, showWhole } from './fields'

/**
 * A PICTURE OF THE BRAND IN THE PLACE OF AN SVG: "brand:logo", where an operation takes the text of a picture
 * ("artSvg", and the part { "is": "svg" }), is the picture "logo" of the brand that the drawing wears. A drawing
 * keeps the rules of its brand and none of its pictures, so the picture comes from the brand that this batch laid,
 * or from the workspace. It is then judged as any picture that was sent, and the shape keeps a copy of it.
 */

/** Where the pictures of the brand of a drawing are looked for. */
export interface BrandWorn {
  /** What the drawing keeps of its brand; undefined where it wears none. */
  kept?: BrandKept
  /** The brand that this batch laid, with its pictures. */
  laid?: BrandHere
  /** The brands of the workspace. */
  door?: BrandsDoor
  /** What is left of the work of the brands of this batch, for the door. */
  work?: BrandsWork
}

const ASKS = /^brand:([^\s<>]{1,200})$/i

const LAY = '{ "op": "setSettings", "brand": "<id>" }'

/** The picture that such a word asks for, or why there is none; null for a text that is no such word. The brand is asked for only then. */
export function brandPicture(sent: string, worn: () => BrandWorn): { svg: string } | { refusal: string } | null {
  const word = ASKS.exec(sent.trim())?.[1]
  if (word === undefined) return null
  // The reader keeps the names of pictures in small letters.
  const name = word.toLowerCase()
  const { kept, laid, door, work } = worn()
  if (!kept) return { refusal: `${show(sent.trim())} is a picture of the brand that the drawing wears, and it wears none. Lay the brand first: ${LAY}.` }
  const here = laid ?? (kept.id === undefined ? undefined : fromWorkspace(kept.id, door, work))
  if (here === 'past the bound') return { refusal: `${show(sent.trim())}: ${SPLIT_THE_BATCH}` }
  if (here === undefined) {
    const why = kept.id === undefined ? 'was sent as an object, and a drawing keeps no pictures of a brand' : `(${showId(kept.id)}) is not in this workspace, and a drawing keeps no pictures of a brand`
    return { refusal: `The brand ${showWhole(kept.name)} ${why}: send the picture itself as SVG, or keep the brand here with "${NAME.command} brand add <file.json> --as <id>" and lay it by that id.` }
  }
  const { brand, picturesLeft = [] } = here
  const pictures = brand.pictures ?? {}
  if (Object.hasOwn(pictures, name)) return { svg: pictures[name] }
  if (picturesLeft.includes(name)) return { refusal: `${show(name)} cannot be used. ${picturesLeftSay(picturesLeft)}` }
  const there = Object.keys(pictures)
  return { refusal: `The brand ${showWhole(brand.name)} has no picture ${show(name)}.${there.length > 0 ? ` It has: ${showSome(there, show, 8)}.` : ''} To give it one: "pictures": { "${name === 'logo' ? 'logo' : 'name'}": "<svg …>" } in the brand.` }
}

function fromWorkspace(id: string, door: BrandsDoor | undefined, work: BrandsWork | undefined): BrandHere | 'past the bound' | undefined {
  const found = door?.named(id, work)
  return found === 'past the bound' || (found && 'brand' in found) ? found : undefined
}
