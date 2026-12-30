import { linkSync, mkdirSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { inflateSync } from 'node:zlib'
import type { BrandNamed, BrandsDoor } from '../src/api/brandsForBatch'
import { isPlainId } from '../src/api/fields'
import { judgeSentArtwork } from '../src/api/sentArtwork'
import { FONT_CUTS } from '../src/files/fontCut'
import type { FontCutName } from '../src/files/fontCut'
import { FONT_LIMITS, readFont } from '../src/files/fontRead'
import type { FontRead } from '../src/files/fontRead'
import type { Brand, BrandFont } from '../src/look/brand'
import { BRAND_FORMAT, BRAND_LIMITS, readBrand, readBrandText } from '../src/look/brandRead'
import type { BrandRead, JudgePicture } from '../src/look/brandRead'
import { bytesOf, inFolderHeld, isOwnFile, isOwnFolder, layFile, lookAt, namesOf, temporaryFor, textOf } from './keptFolder'

/**
 * The brands of a workspace: the folder `brands`, one file each, named by the id of the brand and the ending of
 * such a file. A person may write one there by hand, keep the folder in git and hand it on.
 *
 * - AN ID IS A PLAIN ID (`isPlainId`), as that of a new diagram is, and every path is made of one: no name
 *   leads out of the folder. A file whose name says no such id is no brand and is passed by. So is one of the
 *   id "none": an operation takes the brand off a drawing by that word.
 * - NO LINK IS FOLLOWED: neither the folder nor a file of it is read, written or removed through one
 *   (./keptFolder.ts).
 * - WHAT LIES THERE IS NOT TRUSTED: each file is read by the reader of brands, to its bound, every time, and the
 *   font files that a brand names by the reader of fonts, where the brand is kept or laid on a drawing.
 * - A brand is written whole or not at all, and never over one that stands unless the caller says so: also not
 *   over one that another program lays there in the same moment.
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
export interface BrandKeptHere extends Pick<BrandRead, 'left' | 'picturesLeft'> {
  brand: Brand
  written: Record<string, unknown>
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
  const { brand, faults, left, picturesLeft } = readBrandText(text, judge, true)
  if (!brand || faults.length > 0) return { unreadable: faults.join(' ') }
  return { brand, written: JSON.parse(text) as Record<string, unknown>, ...(left && { left }), ...(picturesLeft && { picturesLeft }) }
}

/** A font file as it was read, or why the app does not take it. */
export const fontOf = (bytes: Uint8Array): FontRead | { refusal: string } => readFont(bytes, (packed, length) => inflateSync(packed, { maxOutputLength: length }))

/** A brand with what its font files were read to. `refused`: files that are no font for a brand; `absent`: files that do not lie there. A sentence each. */
function withFont(dir: string, brand: Brand): { brand: Brand; refused: string[]; absent: string[] } {
  const [refused, absent]: string[][] = [[], []]
  const cuts: NonNullable<BrandFont['cuts']> = {}
  for (const cut of FONT_CUTS) {
    const file = brand.font?.[cut]
    if (file === undefined) continue
    const bytes = bytesOf(folderOf(dir), file, FONT_LIMITS.bytes)
    const read = bytes && fontOf(bytes)
    if (!read) absent.push(`"font.${cut}": ${file} does not lie in the folder "${FOLDER}" as a plain file of at most ${FONT_LIMITS.bytes / 1024} KB.`)
    else if ('refusal' in read) refused.push(`"font.${cut}": ${file} cannot be used. ${read.refusal}`)
    else cuts[cut] = { hash: read.hash, widths: read.widths }
  }
  return { brand: brand.font && Object.keys(cuts).length > 0 ? { ...brand, font: { ...brand.font, cuts } } : brand, refused, absent }
}

/** The door that a batch asks for the brands that it names: each is read once a batch, however many operations name it. */
export function brandsOf(dir: string): BrandsDoor {
  const read = new Map<string, BrandNamed | null>()
  return {
    named: (id) => {
      if (!read.has(id)) {
        const found = brandAt(dir, id)
        read.set(id, found && !('unreadable' in found) ? { ...found, brand: withFont(dir, found.brand).brand } : found)
      }
      return read.get(id) ?? null
    },
    ids: () => brandIds(dir).ids,
  }
}

const TOO_LARGE = `The file of this brand would hold more than ${BRAND_LIMITS.bytes / 1024} KB.`

/** What came of laying a brand in the folder. `absent`: font files that it names and that do not lie there. `faults`: what is wrong with it; nothing was written then. `failed`: the short name of what the disk said, where it did not take the file; `stood`: whether a brand of this id lies there still. */
export type BrandWritten = { brand: Brand; warnings: string[]; picturesLeft?: string[]; absent: string[]; replaced: boolean; changed: boolean } | { faults: string[] } | { refused: 'stands' | 'folder' | 'full' } | { failed: string; stood: boolean }

/**
 * The text of a brand's file: what was sent, so that a rule keeps the name of its colour, but for the words and
 * pictures that its reader cleans: those were judged a moment ago. Written for a person to read, and in one line where it would be too long so.
 */
function textOfBrand(sent: Record<string, unknown>, brand: Brand): string | null {
  const file = { ...sent, name: brand.name, ...(brand.font && { font: brand.font }), ...(brand.pictures && { pictures: brand.pictures }) }
  const reads = (text: string): boolean => readBrandText(text, NOT_JUDGED, true).faults.length === 0
  return [`${JSON.stringify(file, null, 2)}\n`, `${JSON.stringify(file)}\n`].find(reads) ?? null
}

/** What a disk says that takes no second name for a file. */
const NO_SECOND_NAME: ReadonlySet<string | undefined> = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'])

/**
 * Writes a new file of the folder whole: false where a file has its name by then, which is left as it is. The
 * name is given to the written file as a second one, which fails where the name is taken; a rename would lay it over
 * what another program wrote since the look. On a disk without second names it is looked at once more and renamed.
 */
function newFileLaid(folder: string, name: string, text: string): boolean {
  return inFolderHeld(folder, (at) => {
    const temporary = temporaryFor(at, name)
    const file = path.join(at, name)
    try {
      writeFileSync(temporary, text, { mode: 0o600, flag: 'wx' })
      try {
        linkSync(temporary, file)
      } catch (error) {
        const { code } = error as NodeJS.ErrnoException
        if (code === 'EEXIST') return false
        if (!NO_SECOND_NAME.has(code)) throw error
        if (lookAt(file) !== undefined) return false
        renameSync(temporary, file)
      }
      return true
    } finally {
      rmSync(temporary, { force: true })
    }
  })
}

/** The short name of what the disk said. @throws the failure itself where it is none of the disk's */
function codeOf(failure: unknown): string {
  const { code } = failure as NodeJS.ErrnoException
  if (typeof code !== 'string') throw failure
  return code
}

/** How old a temporary file is, in thousandths of a second, before nobody can be writing it any more. */
const LEFT_BEHIND_AFTER = 60_000
const TEMPORARY_END = /^[0-9a-f]{12}\.tmp$/

/** Takes away the temporary files of a brand that a program left behind when it was stopped half way. */
function leftBehindGone(folder: string, name: string): void {
  inFolderHeld(folder, (at) => {
    const start = `.${name}.`
    for (const found of namesOf(at, MOST_NAMES).names) {
      if (!found.startsWith(start) || !TEMPORARY_END.test(found.slice(start.length))) continue
      const file = path.join(at, found)
      const seen = lookAt(file)
      if (seen?.isFile() && Date.now() - seen.mtimeMs > LEFT_BEHIND_AFTER) unlinkSync(file)
    }
  })
}

/** Keeps a brand under an id. It is read before the folder is touched. `replace`: one that stands may go. */
export function layBrand(dir: string, id: string, sent: unknown, replace: boolean): BrandWritten {
  const name = fileOf(id)
  const read = readBrand(sent, judgeSentArtwork)
  if (!read.brand || read.faults.length > 0) return { faults: read.faults }
  const text = textOfBrand(sent as Record<string, unknown>, read.brand)
  if (text === null) return { faults: [TOO_LARGE] }
  const { brand, refused, absent } = withFont(dir, read.brand)
  if (refused.length > 0) return { faults: refused }
  const said = { brand, warnings: read.warnings, ...(read.picturesLeft && { picturesLeft: read.picturesLeft }), absent }
  const folder = folderOf(dir)
  const stands = folderStands(dir)
  if (stands === 'other') return { refused: 'folder' }
  try {
    if (stands === 'none') mkdirSync(folder)
    leftBehindGone(folder, name)
    const there = lookAt(path.join(folder, name))
    if (there !== undefined && !replace) return { refused: 'stands' }
    if (there?.isDirectory()) return { refused: 'folder' }
    if (there === undefined && brandIds(dir).ids.length >= MOST_BRANDS) return { refused: 'full' }
    const changed = textOf(folder, name, BRAND_LIMITS.bytes) !== text
    if (!replace) return newFileLaid(folder, name, text) ? { ...said, replaced: false, changed } : { refused: 'stands' }
    if (changed) layFile(folder, name, text)
    return { ...said, replaced: there !== undefined, changed }
  } catch (error) {
    return { failed: codeOf(error), stood: lookAt(path.join(folder, name)) !== undefined }
  }
}

/** What came of giving a brand a font file. `faults`: what is wrong with the file or its name. `none`: there is no brand of this id. `failed`: the short name of what the disk said, where it did not take a file; the brand stands as it was. */
export type FontWritten = { brand: Brand; file: string; font: FontRead; changed: boolean } | { faults: string[] } | { refused: 'none' | 'stands' | 'regular' | 'name' } | { failed: string }

/**
 * Gives the brand of an id the file of one cut of its font. It is read before anything is written, lies beside the
 * brand under a name of the server's making, so that no two brands share a file, and the brand names it from then
 * on. The font comes first: a brand never names a file that is not whole yet.
 */
export function layFont(dir: string, id: string, cut: FontCutName, bytes: Uint8Array, name: string | undefined, replace: boolean): FontWritten {
  const font = fontOf(bytes)
  if ('refusal' in font) return { faults: [font.refusal] }
  const found = brandAt(dir, id, NOT_JUDGED)
  if (!found) return { refused: 'none' }
  if ('unreadable' in found) return { faults: [`${brandFile(id)} cannot be read as a brand: ${found.unreadable}`] }
  const stood = found.brand.font
  if (cut !== 'regular' && stood?.regular === undefined) return { refused: 'regular' }
  const called = name ?? (cut === 'regular' ? font.name : undefined) ?? stood?.name
  if (called === undefined) return { refused: 'name' }
  const file = `${id}.${cut}.${font.type === 'font/woff' ? 'woff' : 'ttf'}`
  const written = { ...found.written, font: { ...stood, name: called, [cut]: file } }
  const { brand, faults } = readBrand(written, NOT_JUDGED, true)
  if (!brand || faults.length > 0) return { faults }
  const text = textOfBrand(written, brand)
  if (text === null) return { faults: [TOO_LARGE] }
  const folder = folderOf(dir)
  const same = (one: string): boolean => bytesOf(folder, one, FONT_LIMITS.bytes)?.equals(bytes) === true
  const others = [file, stood?.[cut]].filter((one) => one !== undefined && lookAt(path.join(folder, one)) !== undefined && !same(one))
  if (others.length > 0 && !replace) return { refused: 'stands' }
  const laid = same(file)
  const said = textOf(folder, fileOf(id), BRAND_LIMITS.bytes) === text
  try {
    if (!laid) layFile(folder, file, bytes)
    if (!said) layFile(folder, fileOf(id), text)
  } catch (error) {
    return { failed: codeOf(error) }
  }
  return { brand: withFont(dir, brand).brand, file: `${FOLDER}/${file}`, font, changed: !laid || !said }
}

/** The font files that a brand names and that lie beside it. */
export function fontFilesOf(dir: string, id: string): string[] {
  const found = brandAt(dir, id)
  if (!found || 'unreadable' in found) return []
  return FONT_CUTS.flatMap((cut) => found.brand.font?.[cut] ?? []).filter((file) => lookAt(path.join(folderOf(dir), file)) !== undefined)
}

/** Takes the file of a brand away: false where none lies there. What bears its name and is no plain file is left, and said, and so is why the disk did not let it go. */
export function removeBrandFile(dir: string, id: string): boolean | 'other' | { failed: string } {
  const name = fileOf(id)
  if (folderStands(dir) !== 'own') return false
  const folder = folderOf(dir)
  try {
    leftBehindGone(folder, name)
    return inFolderHeld(folder, (at) => {
      const file = path.join(at, name)
      const there = lookAt(file)
      if (there === undefined) return false
      if (!isOwnFile(there)) return 'other'
      unlinkSync(file)
      return true
    })
  } catch (error) {
    return { failed: codeOf(error) }
  }
}
