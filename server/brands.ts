import { mkdirSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import type { BrandNamed, BrandsDoor } from '../src/api/brandsForBatch'
import { isPlainId } from '../src/api/fields'
import { judgeSentArtwork } from '../src/api/sentArtwork'
import type { Brand } from '../src/look/brand'
import { BRAND_FORMAT, BRAND_LIMITS, readBrand, readBrandText } from '../src/look/brandRead'
import type { JudgePicture, RuleLeft } from '../src/look/brandRead'
import { inFolderHeld, isOwnFile, isOwnFolder, layFile, lookAt, namesOf, textOf } from './keptFolder'

/**
 * The brands of a workspace: the folder `brands`, one file each, named by the id of the brand and the ending of
 * such a file. A person may write one there by hand, keep the folder in git and hand it on.
 *
 * - AN ID IS A PLAIN ID (`isPlainId`), as that of a new diagram is, and every path is made of one: no name
 *   leads out of the folder. A file whose name says no such id is no brand and is passed by. So is one of the
 *   id "none": an operation takes the brand off a drawing by that word.
 * - NO LINK IS FOLLOWED: neither the folder nor a file of it is read, written or removed through one
 *   (./keptFolder.ts).
 * - WHAT LIES THERE IS NOT TRUSTED: each file is read by the reader of brands, to its bound, every time.
 * - A brand is written whole or not at all, and never over one that stands unless the caller says so.
 *
 * It answers what it finds and says nothing: ./brandDoor.ts has the sentences, for the server and for a folder alike.
 */

const FOLDER = 'brands'
const END = `.${BRAND_FORMAT}.json`

/** Whether a brand can have this id. */
export const isBrandId = (id: string): boolean => isPlainId(id) && id !== 'none'

/** How many brands a workspace keeps. */
export const MOST_BRANDS = 200
/** How many names of the folder are looked at: other files may lie there, such as fonts. */
const MOST_NAMES = 2_000

const folderOf = (dir: string): string => path.join(dir, FOLDER)

/** The name of a brand's file, with its folder: how a message names it. */
export const brandFile = (id: string): string => `${FOLDER}/${fileOf(id)}`
const fileOf = (id: string): string => {
  if (!isPlainId(id)) throw new Error('A brand is named by a plain id.')
  return `${id}${END}`
}

/** How the folder stands: a folder of its own, not there yet, or something else under its name, which nothing is read or written through. */
export function folderStands(dir: string): 'own' | 'none' | 'other' {
  const folder = folderOf(dir)
  if (isOwnFolder(folder)) return 'own'
  return lookAt(folder) === undefined ? 'none' : 'other'
}

/** The ids of the brands, sorted, as far as the bounds go, and whether more names lie there. None where the folder is not there or is not to be read. */
export function brandIds(dir: string): { ids: string[]; more: boolean } {
  try {
    const { names, more } = namesOf(folderOf(dir), MOST_NAMES)
    const ids = names.filter((name) => name.endsWith(END)).map((name) => name.slice(0, -END.length)).filter(isBrandId)
    return { ids: ids.slice(0, MOST_BRANDS), more: more || ids.length > MOST_BRANDS }
  } catch {
    return { ids: [], more: false }
  }
}

/** A brand as its file has it: read, with the text and the object that it was read from. */
export interface BrandKeptHere {
  brand: Brand
  written: Record<string, unknown>
  left?: readonly RuleLeft[]
}

const NOT_PLAIN = `it is no plain file of at most ${BRAND_LIMITS.bytes / 1024} KB in UTF-8.`

/** Takes a picture as it is: for a list, which says that a brand has a logo and draws none. Judging one can take a second. */
export const NOT_JUDGED: JudgePicture = (svg) => ({ artSvg: svg, warnings: [] })

/** The brand of an id; null where nothing lies under its name, and why it is not read where something does. */
export function brandAt(dir: string, id: string, judge: JudgePicture = judgeSentArtwork): BrandKeptHere | { unreadable: string } | null {
  if (!isBrandId(id) || folderStands(dir) !== 'own') return null
  const folder = folderOf(dir)
  if (lookAt(path.join(folder, fileOf(id))) === undefined) return null
  const text = textOf(folder, fileOf(id), BRAND_LIMITS.bytes)
  if (text === null) return { unreadable: NOT_PLAIN }
  const { brand, faults, left } = readBrandText(text, judge, true)
  if (!brand || faults.length > 0) return { unreadable: faults.join(' ') }
  return { brand, written: JSON.parse(text) as Record<string, unknown>, ...(left && { left }) }
}

/** The door that a batch asks for the brands that it names: each is read once a batch, however many operations name it. */
export function brandsOf(dir: string): BrandsDoor {
  const read = new Map<string, BrandNamed | null>()
  return {
    named: (id) => {
      if (!read.has(id)) read.set(id, brandAt(dir, id))
      return read.get(id) ?? null
    },
    ids: () => brandIds(dir).ids,
  }
}

/** What came of laying a brand in the folder. `faults`: what is wrong with it; nothing was written then. */
export type BrandWritten = { brand: Brand; warnings: string[]; replaced: boolean; changed: boolean } | { faults: string[] } | { refused: 'stands' | 'folder' | 'full' }

/**
 * The text of a brand's file: what was sent, so that a rule keeps the name of its colour, but for the words and
 * pictures that its reader cleans. Written for a person to read, and in one line where it would be too long so.
 */
function textOfBrand(sent: Record<string, unknown>, brand: Brand): string | null {
  const file = { ...sent, name: brand.name, ...(brand.font && { font: brand.font }), ...(brand.pictures && { pictures: brand.pictures }) }
  const reads = (text: string): boolean => readBrandText(text, judgeSentArtwork).faults.length === 0
  return [`${JSON.stringify(file, null, 2)}\n`, `${JSON.stringify(file)}\n`].find(reads) ?? null
}

/** Keeps a brand under an id. It is read before the folder is touched. `replace`: one that stands may go. */
export function layBrand(dir: string, id: string, sent: unknown, replace: boolean): BrandWritten {
  const name = fileOf(id)
  const { brand, faults, warnings } = readBrand(sent, judgeSentArtwork)
  if (!brand || faults.length > 0) return { faults }
  const text = textOfBrand(sent as Record<string, unknown>, brand)
  if (text === null) return { faults: [`The file of this brand would hold more than ${BRAND_LIMITS.bytes / 1024} KB.`] }
  const folder = folderOf(dir)
  const stands = folderStands(dir)
  if (stands === 'other') return { refused: 'folder' }
  if (stands === 'none') mkdirSync(folder)
  const there = lookAt(path.join(folder, name))
  if (there !== undefined && !replace) return { refused: 'stands' }
  if (there?.isDirectory()) return { refused: 'folder' }
  if (there === undefined && brandIds(dir).ids.length >= MOST_BRANDS) return { refused: 'full' }
  const changed = textOf(folder, name, BRAND_LIMITS.bytes) !== text
  if (changed) layFile(folder, name, text)
  return { brand, warnings, replaced: there !== undefined, changed }
}

/** Takes the file of a brand away: false where none lies there. What bears its name and is no plain file is left, and said. */
export function removeBrandFile(dir: string, id: string): boolean | 'other' {
  const name = fileOf(id)
  if (folderStands(dir) !== 'own') return false
  return inFolderHeld(folderOf(dir), (at) => {
    const file = path.join(at, name)
    const there = lookAt(file)
    if (there === undefined) return false
    if (!isOwnFile(there)) return 'other'
    unlinkSync(file)
    return true
  })
}
