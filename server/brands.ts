import { createHash } from 'node:crypto'
import { linkSync, mkdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { inflateSync } from 'node:zlib'
import { BRAND_STEPS, brandsWork, judgeCounted } from '../src/api/brandsForBatch'
import type { BrandNamed, BrandsDoor } from '../src/api/brandsForBatch'
import { isPlainId, isRecord, showWhole } from '../src/api/fields'
import { judgeSentArtwork } from '../src/api/sentArtwork'
import { FONT_CUTS } from '../src/files/fontCut'
import type { FontCutName } from '../src/files/fontCut'
import { fontAnew } from '../src/files/fontAnew'
import { FONT_LIMITS, readFont } from '../src/files/fontRead'
import type { FontRead, Inflate } from '../src/files/fontRead'
import { sha256 } from '../src/files/sha256'
import type { Brand, BrandFont } from '../src/look/brand'
import { BRAND_FORMAT, BRAND_LIMITS, readBrand, readBrandText } from '../src/look/brandRead'
import type { BrandRead, JudgePicture } from '../src/look/brandRead'
import { oneLine } from '../src/model/line'
import { bytesOf, inFolderHeld, isOwnFile, isSameFile, layFile, lookAt, namesOf, seenAt, takenOff, temporaryFor, textOf } from './keptFolder'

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
  // One look: a folder that another program makes between two of them is no link.
  const seen = lookAt(folderOf(dir))
  return seen === undefined ? 'none' : seen.isDirectory() ? 'own' : 'other'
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

/** Said where the folder may be listed and not entered. */
const NOT_ENTERED = `the folder "${FOLDER}" may not be entered.`
const NOT_PLAIN = `it is no plain file of at most ${BRAND_LIMITS.bytes / 1024} KB in UTF-8.`

/** Takes a picture as it is: for a list, which says that a brand has a logo and draws none. Judging one can take a second. */
export const NOT_JUDGED: JudgePicture = (svg) => ({ artSvg: svg, warnings: [] })

/** The brand of an id; null where nothing lies under its name, and why it is not read where something does. */
export function brandAt(dir: string, id: string, judge: JudgePicture = judgeSentArtwork): BrandKeptHere | { unreadable: string } | null {
  if (!isBrandId(id) || folderStands(dir) !== 'own') return null
  const folder = folderOf(dir)
  const seen = seenAt(path.join(folder, fileOf(id)))
  if (seen === undefined) return null
  if (seen === 'unseen') return { unreadable: NOT_ENTERED }
  const text = brandText(folder, fileOf(id))
  if (text === null) return { unreadable: NOT_PLAIN }
  const { brand, faults, left, picturesLeft } = readBrandText(text, judge, true)
  if (!brand || faults.length > 0) return { unreadable: faults.join(' ') }
  return { brand, written: JSON.parse(text) as Record<string, unknown>, ...(left && { left }), ...(picturesLeft && { picturesLeft }) }
}

const unpack: Inflate = (packed, length) => inflateSync(packed, { maxOutputLength: length })

/** The names of the pictures that the file of a brand says, for a brand that is not read; undefined where nobody can say them: the file says no "pictures", or nothing that can be read at all. */
export function pictureNamesAt(dir: string, id: string): string[] | undefined {
  try {
    const said = JSON.parse(brandText(folderOf(dir), fileOf(id)) ?? '') as unknown
    const pictures = isRecord(said) ? said.pictures : undefined
    return isRecord(pictures) ? Object.keys(pictures) : undefined
  } catch {
    return undefined
  }
}

/** A font file as it was read, or why the app does not take it. */
export const fontOf = (bytes: Uint8Array): FontRead | { refusal: string } => readFont(bytes, unpack)

/** A brand with what its font files were read to. `refused`: files that are no font for a brand; `absent`: files that do not lie there. A sentence each. `reads`: who reads a file. */
function withFont(dir: string, brand: Brand, reads = fontOf): { brand: Brand; refused: string[]; absent: string[] } {
  const [refused, absent]: string[][] = [[], []]
  const cuts: NonNullable<BrandFont['cuts']> = {}
  for (const cut of FONT_CUTS) {
    const file = brand.font?.[cut]
    if (file === undefined) continue
    const bytes = bytesOf(folderOf(dir), file, FONT_LIMITS.bytes)
    const read = bytes && reads(bytes)
    if (!read) absent.push(`"font.${cut}": ${file} does not lie in the folder "${FOLDER}" as a plain file of at most ${FONT_LIMITS.bytes / 1024} KB.`)
    else if ('refusal' in read) refused.push(`"font.${cut}": ${file} cannot be used. ${read.refusal}`)
    else cuts[cut] = { hash: read.hash, widths: read.widths }
  }
  return { brand: brand.font && Object.keys(cuts).length > 0 ? { ...brand, font: { ...brand.font, cuts } } : brand, refused, absent }
}

/**
 * The door that a batch asks for the brands that it names. Each is read once a batch, however many operations name it,
 * and so is a font file that several brands have, whatever its name: they are told apart by their bytes.
 */
export function brandsOf(dir: string): BrandsDoor {
  const read = new Map<string, BrandNamed | null>()
  const fonts = new Map<string, ReturnType<typeof fontOf>>()
  return {
    named: (id, work = brandsWork()) => {
      const before = read.get(id)
      if (before !== undefined) return before
      if (work.left <= 0) return 'past the bound'
      work.left -= BRAND_STEPS.brand
      const fontRead: typeof fontOf = (bytes) => {
        const hash = createHash('sha256').update(bytes).digest('hex')
        const known = fonts.get(hash)
        if (known) return known
        work.left -= BRAND_STEPS.font
        const font = fontOf(bytes)
        fonts.set(hash, font)
        return font
      }
      const found = brandAt(dir, id, judgeCounted(work))
      const named = found && !('unreadable' in found) ? { ...found, brand: withFont(dir, found.brand, fontRead).brand } : found
      read.set(id, named)
      return named
    },
    ids: () => brandIds(dir).ids,
  }
}

const TOO_LARGE = `The file of this brand would hold more than ${BRAND_LIMITS.bytes / 1024} KB.`

/** The name of a font that somebody sent, where it holds a mark that turns the text behind it: what is wrong with it. A font's own name of that kind is not read at all. */
const nameFault = (name: string | undefined): string[] => (name === undefined || oneLine(name) === name ? [] : [`The name of the font, ${showWhole(name)}, holds a mark that nobody sees and that turns the text behind it: type it without.`])

/** What came of laying a brand in the folder. `fontGone`: the font of the brand that stood there, where this one has none, with those of its files that lie there still. `absent`: font files that it names and that do not lie there. `faults`: what is wrong with it; `losing`: the pictures that were to stay and would not; nothing was written then. `DiskFailed`: the disk did not take the file. */
export type BrandWritten = { brand: Brand; warnings: string[]; picturesLeft?: string[]; absent: string[]; fontGone?: { name: string; files: string[] }; replaced: boolean; changed: boolean } | { faults: string[] } | { refused: 'stands' | 'folder' | 'full' } | { losing: string[] } | DiskFailed

/** What the disk said, by its short name, and what lies under the name of the brand after it: `unseen` where that cannot be looked at. */
export interface DiskFailed {
  failed: string
  stands: boolean | 'unseen'
  /** The font file that was put in its place before: the brand does not say so yet. */
  fontLaid?: string
}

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
const NO_SECOND_NAME: ReadonlySet<string | undefined> = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EISDIR'])

/**
 * Writes a new file of the folder whole: false where a file has its name by then, which is left as it is. The
 * name is given to the written file as a second one, which fails where the name is taken; a rename would lay it over
 * what another program wrote since the look. On a disk without second names it is looked at once more and renamed.
 * Once the file has its name it is laid, whatever becomes of its first one (`twinsOf`).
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
      takenOff(temporary)
    }
  })
}

/** What the disk said of a file of the folder. @throws the failure itself where it is none of the disk's */
function diskFailed(failure: unknown, folder: string, name: string): DiskFailed {
  const { code } = failure as NodeJS.ErrnoException
  if (typeof code !== 'string') throw failure
  const seen = seenAt(path.join(folder, name))
  return { failed: code, stands: seen === 'unseen' ? seen : seen !== undefined }
}

/** How old a temporary file is, in thousandths of a second, before nobody can be writing it any more. */
const LEFT_BEHIND_AFTER = 60_000
const TEMPORARY_END = /^[0-9a-f]{12}\.tmp$/

/** The names in the folder that a program gives the file of a brand while it writes it. */
function temporariesOf(at: string, name: string): string[] {
  const start = `.${name}.`
  return namesOf(at, MOST_NAMES).names.filter((found) => found.startsWith(start) && TEMPORARY_END.test(found.slice(start.length))).map((found) => path.join(at, found))
}

/**
 * How many temporary names the file of a brand still bears: a program that was stopped after it gave the file its
 * name, and before it took the first one off, leaves both. Each is taken off, whatever its age, since nobody writes
 * through it any more; one that the disk does not let go is a name of this very file, and no way out of the folder.
 */
function twinsOf(folder: string, name: string): number {
  return inFolderHeld(folder, (at) => {
    const file = path.join(at, name)
    if ((lookAt(file)?.nlink ?? 1) <= 1) return 0
    return temporariesOf(at, name).filter((one) => isSameFile(one, file) && !takenOff(one)).length
  })
}

/** The text of a brand's file; null where it is no plain file of its bytes. */
function brandText(folder: string, name: string): string | null {
  try {
    return textOf(folder, name, BRAND_LIMITS.bytes, 1 + twinsOf(folder, name))
  } catch {
    return null
  }
}

/** Takes away the temporary files of a brand that a program left behind when it was stopped half way. One that does not go stops nothing. */
function leftBehindGone(folder: string, name: string): void {
  try {
    inFolderHeld(folder, (at) => {
      for (const file of temporariesOf(at, name)) {
        const seen = lookAt(file)
        if (seen?.isFile() && Date.now() - seen.mtimeMs > LEFT_BEHIND_AFTER) takenOff(file)
      }
    })
  } catch {
    // What the folder says to the step that comes next is the answer.
  }
}

/** Makes the folder, also where another program makes it in the same moment: false where something else stands there by then. */
function folderOfItsOwn(dir: string): boolean {
  try {
    mkdirSync(folderOf(dir))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  return folderStands(dir) !== 'other'
}

/** Keeps a brand under an id. It is read before the folder is touched. `replace`: one that stands may go. `stay`: names of its pictures without which it is not kept. */
export function layBrand(dir: string, id: string, sent: unknown, replace: boolean, stay: readonly string[] = []): BrandWritten {
  const name = fileOf(id)
  const read = readBrand(sent, judgeSentArtwork)
  if (!read.brand || read.faults.length > 0) return { faults: read.faults }
  const losing = (read.picturesLeft ?? []).filter((name) => stay.includes(name))
  if (losing.length > 0) return { losing }
  const called = nameFault(read.brand.font?.name)
  if (called.length > 0) return { faults: called }
  const text = textOfBrand(sent as Record<string, unknown>, read.brand)
  if (text === null) return { faults: [TOO_LARGE] }
  const { brand, refused, absent } = withFont(dir, read.brand)
  if (refused.length > 0) return { faults: refused }
  const said = { brand, warnings: read.warnings, ...(read.picturesLeft && { picturesLeft: read.picturesLeft }), absent }
  const folder = folderOf(dir)
  const stands = folderStands(dir)
  if (stands === 'other') return { refused: 'folder' }
  try {
    if (stands === 'none' && !folderOfItsOwn(dir)) return { refused: 'folder' }
    leftBehindGone(folder, name)
    const there = lookAt(path.join(folder, name))
    if (there !== undefined && !replace) return { refused: 'stands' }
    if (there?.isDirectory()) return { refused: 'folder' }
    if (there === undefined && brandIds(dir).ids.length >= MOST_BRANDS) return { refused: 'full' }
    if (there === undefined && newFileLaid(folder, name, text)) return { ...said, replaced: false, changed: true }
    // One stands: it stood at the look, or another program laid it since.
    if (!replace) return { refused: 'stands' }
    const changed = brandText(folder, name) !== text
    const gone = brand.font ? undefined : fontAt(dir, id)
    if (changed) layFile(folder, name, text)
    return { ...said, ...(gone && { fontGone: gone }), replaced: true, changed }
  } catch (error) {
    return diskFailed(error, folder, name)
  }
}

/**
 * What came of giving a brand a font file. `renamed`: what the brand called its font before, where the name in the
 * file took its place. `faults`: what is wrong with the file or its name. `none`: there is no brand of this id;
 * `stands`: the brand has another file for this cut; `lies`: a file that it does not name has the place, and
 * `folder`: a folder does. `DiskFailed`: the disk did not take a file.
 */
export type FontWritten = { brand: Brand; file: string; font: FontRead; changed: boolean; renamed?: string } | { faults: string[] } | { refused: 'none' | 'regular' | 'name' } | { refused: 'stands' | 'lies' | 'folder'; file: string } | DiskFailed

/**
 * Gives the brand of an id the file of one cut of its font. It is read before anything is written, lies beside the
 * brand under a name of the server's making, so that no two brands share a file, and the brand names it from then
 * on. The font comes first: a brand never names a file that is not whole yet. `looks`: nothing is written, and a bold
 * cut may come before the regular one.
 */
export function layFont(dir: string, id: string, cut: FontCutName, bytes: Uint8Array, name: string | undefined, replace: boolean, looks = false): FontWritten {
  const font = fontOf(bytes)
  if ('refusal' in font) return { faults: [font.refusal] }
  // A font that cannot be handed out to be drawn in is of no use to a brand.
  const drawn = fontAnew(bytes, unpack, { name: 'brand', cut })
  if ('refusal' in drawn) return { faults: [drawn.refusal] }
  const found = brandAt(dir, id, NOT_JUDGED)
  if (!found) return { refused: 'none' }
  if ('unreadable' in found) return { faults: [`${brandFile(id)} cannot be read as a brand: ${found.unreadable}`] }
  const stood = found.brand.font
  if (!looks && cut !== 'regular' && stood?.regular === undefined) return { refused: 'regular' }
  const wrong = nameFault(name)
  if (wrong.length > 0) return { faults: wrong }
  const called = name ?? (cut === 'regular' ? font.name : undefined) ?? stood?.name ?? (looks && cut !== 'regular' ? (font.name ?? id) : undefined)
  if (called === undefined) return { refused: 'name' }
  const file = `${id}.${cut}.${font.type === 'font/woff' ? 'woff' : 'ttf'}`
  const written = { ...found.written, font: { ...stood, name: called, [cut]: file } }
  const { brand, faults } = readBrand(written, NOT_JUDGED, true)
  if (!brand || faults.length > 0) return { faults }
  const text = textOfBrand(written, brand)
  if (text === null) return { faults: [TOO_LARGE] }
  const folder = folderOf(dir)
  const same = (one: string): boolean => bytesOf(folder, one, FONT_LIMITS.bytes)?.equals(bytes) === true
  const taken = (one: string): boolean => lookAt(path.join(folder, one)) !== undefined && !same(one)
  const place = `${FOLDER}/${file}`
  if (lookAt(path.join(folder, file))?.isDirectory()) return { refused: 'folder', file: place }
  const own = stood?.[cut]
  if (!replace && own !== undefined && taken(own)) return { refused: 'stands', file: `${FOLDER}/${own}` }
  if (!replace && taken(file)) return { refused: 'lies', file: place }
  const renamed = name === undefined && stood !== undefined && stood.name !== called ? { renamed: stood.name } : {}
  const laid = same(file)
  const said = brandText(folder, fileOf(id)) === text
  const changed = !laid || !said
  if (looks) return { brand, file: place, font, changed, ...renamed }
  let fontLies = false
  try {
    if (!laid) {
      layFile(folder, file, bytes)
      fontLies = true
    }
    if (!said) layFile(folder, fileOf(id), text)
  } catch (error) {
    return { ...diskFailed(error, folder, fileOf(id)), ...(fontLies && { fontLaid: place }) }
  }
  return { brand: withFont(dir, brand).brand, file: place, font, changed, ...renamed }
}

/** How many fonts that were written anew are kept at hand, the last asked for among them. */
const MOST_AT_HAND = 8
const atHand = new Map<string, Uint8Array>()
/** The hash of a font file that was read once, by its place, its size and when it was written: a folder of brands is not read whole for each font. */
const hashes = new Map<string, { stood: string; hash: string }>()

/** The bytes of a font file with the hash that is asked for; null where the file is not there or has another. */
function withHash(folder: string, file: string, hash: string): Uint8Array | null {
  const at = path.join(folder, file)
  const seen = lookAt(at)
  if (!isOwnFile(seen)) return null
  const stood = `${seen.ino} ${seen.size} ${seen.mtimeMs}`
  const before = hashes.get(at)
  if (before?.stood === stood && before.hash !== hash) return null
  const bytes = bytesOf(folder, file, FONT_LIMITS.bytes)
  if (!bytes) return null
  if (hashes.size >= MOST_NAMES) hashes.clear()
  hashes.set(at, { stood, hash: sha256(bytes) })
  return hashes.get(at)?.hash === hash ? bytes : null
}

/** The brand that named a font when it was last asked for, by the folder and the hash. */
const namedLast = new Map<string, string>()

/** The brands of a folder, with the one first that named this font before: the others are then not read. */
function* idsFor(dir: string, asked: string): Generator<string> {
  const last = namedLast.get(asked)
  if (last !== undefined) yield last
  for (const id of brandIds(dir).ids) if (id !== last) yield id
}

/**
 * The font of a brand of this folder, by the hash of its file, written anew for whoever draws in it
 * (../src/files/fontAnew.ts); null where no brand names a file with this hash. The bytes of the file itself are
 * handed to nobody.
 */
export function fontByHash(dir: string, hash: string): Uint8Array | null {
  const asked = `${hash} ${dir}`
  for (const id of idsFor(dir, asked)) {
    const found = brandAt(dir, id, NOT_JUDGED)
    if (!found || 'unreadable' in found) continue
    for (const cut of FONT_CUTS) {
      const file = found.brand.font?.[cut]
      const bytes = file === undefined ? null : withHash(folderOf(dir), file, hash)
      if (!bytes) continue
      const key = `${cut} ${hash}`
      const made = atHand.get(key) ?? fontAnew(bytes, unpack, { name: `brand-${hash.slice(0, 16)}`, cut })
      if ('refusal' in made) continue
      if (namedLast.size >= MOST_NAMES) namedLast.clear()
      namedLast.set(asked, id)
      atHand.delete(key)
      atHand.set(key, made)
      if (atHand.size > MOST_AT_HAND) atHand.delete(atHand.keys().next().value!)
      return made
    }
  }
  return null
}

/** The font of the brand that stands under an id: its name, and those of its files that lie beside it. */
export function fontAt(dir: string, id: string): { name: string; files: string[] } | undefined {
  const found = brandAt(dir, id, NOT_JUDGED)
  const font = found && 'brand' in found ? found.brand.font : undefined
  return font && { name: font.name, files: FONT_CUTS.flatMap((cut) => font[cut] ?? []).filter((file) => lookAt(path.join(folderOf(dir), file)) !== undefined) }
}

/** Takes the file of a brand away: false where none lies there. What bears its name and is no plain file is left, and said, and so is why the disk did not let it go. */
export function removeBrandFile(dir: string, id: string): boolean | 'other' | DiskFailed {
  const name = fileOf(id)
  if (folderStands(dir) !== 'own') return false
  const folder = folderOf(dir)
  try {
    leftBehindGone(folder, name)
    return inFolderHeld(folder, (at) => {
      const file = path.join(at, name)
      const names = 1 + twinsOf(at, name)
      const there = seenAt(file)
      if (there === undefined) return false
      if (there === 'unseen') return { failed: 'EACCES', stands: 'unseen' }
      if (!isOwnFile(there, names)) return 'other'
      unlinkSync(file)
      return true
    })
  } catch (error) {
    return diskFailed(error, folder, name)
  }
}
