import type { IncomingMessage, ServerResponse } from 'node:http'
import { isDeepStrictEqual } from 'node:util'
import { closest, isPlainId, isRecord, LONGEST_ID, show, showBare, showId, showLines, showSome, showWhole } from '../src/api/fields'
import { FONT_CUTS, lettersOf } from '../src/files/fontCut'
import type { FontCutName } from '../src/files/fontCut'
import { FONT_LIMITS } from '../src/files/fontRead'
import { isHash } from '../src/files/sha256'
import { fontKeptSays, keptOfBrand } from '../src/look/brand'
import type { Brand, BrandFont } from '../src/look/brand'
import { brandFrom, NOTHING_TO_TAKE } from '../src/look/brandFrom'
import { BRAND_FORMAT, BRAND_LIMITS, BRAND_VERSION, picturesLeftSay, rulesLeftSays } from '../src/look/brandRead'
import { cutTo } from '../src/model/line'
import type { ArchDocument } from '../src/model/types'
import { count as counted } from '../src/model/validate'
import { NAME } from '../src/name.mjs'
import { noRouteSaid } from './addressWritten'
import { brandAt, brandFile, brandIds, folderStands, fontAt, fontByHash, isBrandId, layBrand, layFont, MOST_BRANDS, NOT_JUDGED, pictureNamesAt, removeBrandFile } from './brands'
import type { DiskFailed } from './brands'
import { slugify, WorkspaceError } from './workspace'
import type { Workspace } from './workspace'

/**
 * What is asked of the brands of a workspace (./brands.ts), each answer as fields and as text: the routes under
 * `/api/brands`, and the command line where it works on a folder, ask the same functions, so both say the same.
 * - `GET /api/brands`: every brand.
 * - `GET /api/brands/<id>`: one, as its file says it.
 * - `PUT /api/brands/<id>`: keeps the brand that is the body, or takes it out of a diagram: `{ "from": "<diagram>", "name"?, "logo"? }`. Where one stands it is refused with 409, but with `?replace=true`; where pictures of that one would be lost to a brand out of a diagram, also then, but with `?force=true`.
 * - `DELETE /api/brands/<id>`: removes its file.
 * - `PUT /api/brands/<id>/font`: gives it a font: the body is the bytes of a .ttf or a .woff. `?cut=bold` is the bold cut, `?name=` what the font is called, `?replace=true` puts it in the place of one that the brand has, and `?dryRun=true` says what would come of it and writes nothing.
 * - `GET /api/fonts/<sha256>`: the font of a brand to draw in, by the hash of its file: a page reads the hash in the drawing.
 */

/** A brand in the list: what it holds, or why it is not read. */
export type BrandListed = { id: string; name: string; colours: number; rules: number; font?: string; logo?: true } | { id: string; error: string }

export interface BrandsListed {
  brands: BrandListed[]
  /** True where the folder holds more than is listed. */
  more: boolean
  text: string
}

export interface BrandShown {
  id: string
  /** The brand as its file says it. */
  brand: Record<string, unknown>
  text: string
}

export interface BrandSaved {
  id: string
  name: string
  colours: number
  rules: number
  /** True where a brand of this id stood. */
  replaced: boolean
  /** False where the file said this already: nothing was written. */
  changed: boolean
  /** The diagrams that wear an earlier state of it. */
  wornAsItWas: string[]
  warnings: string[]
  /** Of a brand that was taken from a diagram: what was taken and what was left, a phrase or a sentence each. */
  took?: string[]
  left?: string[]
  text: string
}

export interface BrandFontSaved {
  id: string
  /** What the font is called. */
  font: string
  cut: FontCutName
  /** The file, with its folder. */
  file: string
  /** How many letters, digits and marks were measured. */
  letters: number
  /** False where the brand had this very file already: nothing was written. */
  changed: boolean
  /** True where the place of the file was only looked at: nothing was written. */
  dryRun?: true
  wornAsItWas: string[]
  warnings: string[]
  text: string
}

export interface BrandRemoved {
  id: string
  deleted: true
  text: string
}

const plural = (count: number, one: string): string => `${counted(count)} ${one}${count === 1 ? '' : 's'}`

/** The different colours that a brand lays, wherever it says them. */
function coloursOf(brand: Brand): number {
  const words = [brand.settings, brand.connectors, brand.layers, ...(brand.shapes ?? []).map(({ style }) => style)].flatMap((said) => Object.values(said ?? {}))
  return new Set(words.filter((word) => typeof word === 'string' && word.startsWith('#'))).size
}

const figures = (brand: Brand): { name: string; colours: number; rules: number } => ({ name: brand.name, colours: coloursOf(brand), rules: brand.shapes?.length ?? 0 })
const figured = ({ colours, rules }: { colours: number; rules: number }): string => `${plural(colours, 'colour')}, ${plural(rules, 'rule')}`

/** Whether an operation finds a picture under "brand:logo" where a drawing wears this brand. */
const hasLogo = (brand: Brand): boolean => brand.pictures !== undefined && Object.hasOwn(brand.pictures, 'logo')

/** The most lines that an answer has of what was taken, and of what was left: all of them stand in the fields. */
const MOST_LINES = 25

/** What was taken from a diagram, or left, a line each. */
function linesOf(title: string, said: readonly string[]): string[] {
  if (said.length === 0) return []
  const more = said.length - MOST_LINES
  return [title, ...said.slice(0, MOST_LINES).map((one) => `- ${one}`), ...(more > 0 ? [`- and ${counted(more)} more.`] : [])]
}

/** The operation that lays a brand, as a sentence shows it. */
const laidBy = (id: string): string => `{ "op": "setSettings", "brand": "${id}" }`

const NO_BRANDS = `This workspace has no brand yet. ${NAME.command} brand from <diagram> --as <id> takes it from a diagram that looks right (tool: save_brand), and ${NAME.command} brand add <file.json> --as <id> keeps one that you wrote.`

/** The refusal of an id that no brand can have, with one that it can. */
export function refuseNoId(id: string): void {
  if (isBrandId(id)) return
  if (isPlainId(id)) throw new WorkspaceError('invalid', `No brand can have the id "${id}": ${laidBy(id)} takes the brand off a drawing. Use another, such as "plain".`)
  const near = /[a-z0-9]/i.test(id) ? slugify(id) : undefined
  throw new WorkspaceError('invalid', `The id of a brand has 1 to ${LONGEST_ID} lower-case letters, digits, "-" or "_", and starts with a letter or a digit; got ${showId(id)}.${near === undefined ? '' : ` Use "${near}".`}`)
}

/** The disk did not let a brand be written or taken away. */
class BrandNotWritten extends Error {}

const ROOM_USED_UP = 'your room on the disk is used up'

/** What the disk said, for the failures that a person can do something about. */
const DISK_SAID: Readonly<Record<string, string>> = {
  ENOSPC: 'the disk is full',
  EDQUOT: ROOM_USED_UP,
  // Node has no name for it and says its number: on Linux, and on a Mac.
  'Unknown system error -122': ROOM_USED_UP,
  'Unknown system error -69': ROOM_USED_UP,
  '': 'the disk refused',
  EROFS: 'the disk can only be read',
  EACCES: 'the folder "brands" may not be written to',
  EPERM: 'the folder "brands" may not be written to',
}

/** What came of a file that the disk did not let be written or taken away, with its reason and what stands there now. */
function diskSaid(id: string, did: string, { failed, stands, fontLaid }: DiskFailed): BrandNotWritten {
  const then = fontLaid !== undefined ? `Its font file ${fontLaid} is the new one already, and the brand does not say so yet: give the font again when there is room.` : stands === 'unseen' ? 'Nothing was changed.' : stands ? `The brand "${id}" stands as it was.` : 'Nothing was kept.'
  return new BrandNotWritten(`${brandFile(id)} could not be ${did}: ${DISK_SAID[failed] ?? failed}. ${then}`)
}

/** Refuses to go on where something else stands under the name of the folder. */
function refuseOtherFolder(dir: string): void {
  if (folderStands(dir) === 'other') throw new WorkspaceError('unreadable', '"brands" in this workspace is no folder of its own, such as a link: nothing is read or written there. Move it away, and the next brand that is kept makes the folder.')
}

/** The refusal of an id that no brand has. */
function noBrand(dir: string, id: string): WorkspaceError {
  const { ids } = brandIds(dir)
  const [near] = closest(id, ids, 1)
  const said = ids.length === 0 ? NO_BRANDS : `The brands here: ${showSome(ids, show, 20)}.`
  return new WorkspaceError('not-found', `There is no brand ${showId(id)}.${near === undefined ? '' : ` Did you mean "${near}"?`} ${said}`)
}

export function listBrands(dir: string): BrandsListed {
  refuseOtherFolder(dir)
  const { ids, more } = brandIds(dir)
  const brands = ids.flatMap((id): BrandListed[] => {
    const found = brandAt(dir, id, NOT_JUDGED)
    if (!found) return []
    return ['unreadable' in found ? { id, error: found.unreadable } : { id, ...figures(found.brand), ...(found.brand.font && { font: found.brand.font.name }), ...(hasLogo(found.brand) && { logo: true }) }]
  })
  if (brands.length === 0) return { brands, more, text: NO_BRANDS }
  const width = Math.max(...brands.map(({ id }) => id.length))
  const lines = brands.map((one) => `${one.id.padEnd(width)}  ${'error' in one ? `cannot be read: ${showBare(one.error)}` : `${showWhole(one.name)}, ${figured(one)}${one.font === undefined ? '' : `, font ${showWhole(one.font)}`}${one.logo ? ', a logo' : ''}`}`)
  const laid = brands.find((one) => !('error' in one))
  return { brands, more, text: [...lines, ...(more ? ['More files lie in the folder "brands" than are listed here.'] : []), ...(laid === undefined ? [] : ['', `On a whole drawing: ${laidBy(laid.id)}`])].join('\n') }
}

export function showBrand(dir: string, id: string): BrandShown {
  refuseNoId(id)
  refuseOtherFolder(dir)
  const found = brandAt(dir, id)
  if (!found) throw noBrand(dir, id)
  if ('unreadable' in found) throw new WorkspaceError('unreadable', `${brandFile(id)} cannot be read as a brand: ${found.unreadable}`)
  return { id, brand: found.written, text: [showLines(JSON.stringify(found.written, null, 2)), rulesLeftSays(found.left), picturesLeftSay(found.picturesLeft)].filter(Boolean).join('\n') }
}

/** The diagrams of the workspace that wear the brand of this id, but not as it is now. */
async function wornAsItWas(workspace: Workspace, id: string, brand: Brand): Promise<string[]> {
  const now: unknown = JSON.parse(JSON.stringify(keptOfBrand(brand, id)))
  const worn: string[] = []
  for (const listed of await workspace.list()) {
    if (listed.error !== undefined) continue
    const kept = await workspace.get(listed.id).then(({ document }) => document.settings.brand, () => undefined)
    if (kept?.id === id && !isDeepStrictEqual(JSON.parse(JSON.stringify(kept)), now)) worn.push(listed.id)
  }
  return worn
}

/** What is said of the diagrams that wear an earlier state of a brand; nothing where none does. */
const wornSays = (worn: readonly string[]): string =>
  worn.length === 0 ? '' : `${worn.length === 1 ? '1 diagram wears it as it was' : `${worn.length} diagrams wear it as it was`}: ${showSome(worn, showWhole, 20)}. Lay it anew on each with the line below.`

/** The command that gives a brand its font. */
const fontLine = (id: string): string => `${NAME.command} brand font ${id} <file.ttf> [--bold <file.ttf>]`

/** What is said of the font that went with the brand that stood there. */
const fontGoneSays = (id: string, { name, files }: { name: string; files: string[] }): string =>
  `The brand that stood here had the font ${showWhole(name)}, and this one has none.${files.length === 0 ? '' : ` Its ${files.length === 1 ? 'file is' : 'files are'} still in the folder "brands": ${files.join(', ')}.`} To give this one a font: ${fontLine(id)}`

/** What is said of a brand that was taken from a diagram. */
interface Taken {
  took: string[]
  left: string[]
  /** The pictures of the brand that stood there and come along. Those that find no room are refused, but where `force` lets them go. */
  stay: string[]
  /** Those that do not, and why. */
  lost?: PicturesLost
  force: boolean
}

/** Pictures of a brand that go with it: their names, undefined where nobody can say them, and why they cannot come along. */
interface PicturesLost {
  names?: string[]
  why: string
}

const TOO_MUCH_TOGETHER = 'Together its pictures ask for more work than a brand may.'

/** The refusal of a brand that would take the place of one whose pictures cannot come along. */
function wouldLose(id: string, { names, why }: PicturesLost): WorkspaceError {
  const lost = names ? `Pictures of the brand "${id}" that stands here would be lost with it, with no undo: ${showSome(names, show, 20)}.` : `A logo or another picture of the brand "${id}" that stands here may be lost with it, with no undo.`
  return new WorkspaceError('exists', `Nothing was written. ${lost} ${why} To keep them, keep this brand under another id. To let them go: --force beside --replace (?force=true over HTTP, "force": true in save_brand).`)
}

const wentSays = ({ names, why }: PicturesLost): string =>
  names ? `With the brand that stood here these pictures went: ${showSome(names, show, 20)}.` : `The brand that stood here could not be read, so a logo or another picture in it may have gone with it: ${why}`

/** Keeps a brand under an id. `replace`: one that stands there gives way. */
export async function saveBrand(workspace: Workspace, id: string, sent: unknown, replace: boolean, taken?: Taken): Promise<BrandSaved> {
  refuseNoId(id)
  refuseOtherFolder(workspace.dir)
  if (taken?.lost && !taken.force) throw wouldLose(id, taken.lost)
  const written = layBrand(workspace.dir, id, sent, replace, taken?.force ? [] : taken?.stay)
  if ('faults' in written) {
    const { faults } = written
    throw new WorkspaceError('invalid', `${faults.length === 1 ? 'The brand cannot be kept' : `The brand has ${faults.length} faults, and nothing was kept`}: ${faults.join(' ')}`)
  }
  if ('losing' in written) throw wouldLose(id, { names: written.losing, why: TOO_MUCH_TOGETHER })
  if ('failed' in written) throw diskSaid(id, 'written', written)
  if ('refused' in written) {
    if (written.refused === 'stands') throw new WorkspaceError('exists', `There is a brand "${id}" already, and it was left as it is. To put this one in its place, with no undo: --replace, or "replace": true (?replace=true over HTTP).`)
    if (written.refused === 'full') throw new WorkspaceError('invalid', `A workspace keeps ${MOST_BRANDS} brands at most.`)
    // The folder may have given way to something else since the look above.
    refuseOtherFolder(workspace.dir)
    throw new WorkspaceError('unreadable', `${brandFile(id)} is a folder: nothing was written.`)
  }
  const { brand, absent, fontGone, replaced, changed } = written
  // Of the pictures that stood here those that found no room beside a new logo went too.
  const went = (written.picturesLeft ?? []).filter((name) => taken?.stay.includes(name))
  const lost = went.length > 0 ? { names: [...(taken?.lost?.names ?? []), ...went], why: TOO_MUCH_TOGETHER } : taken?.lost
  const warnings = [lost ? wentSays(lost) : '', fontGone ? fontGoneSays(id, fontGone) : '', ...written.warnings, ...absent.map((one) => `${one} Give the brand its font: ${fontLine(id)}`), picturesLeftSay(written.picturesLeft?.filter((name) => !went.includes(name)))].filter(Boolean)
  const worn = replaced ? await wornAsItWas(workspace, id, brand) : []
  const name = showWhole(brand.name)
  const lines = [
    `${!changed ? `The brand "${id}" is this already: ${name}` : `${replaced ? 'Replaced' : 'Kept'} the brand "${id}": ${name}`}, ${figured(figures(brand))}.`,
    wornSays(worn),
    ...linesOf('Taken from the diagram:', taken?.took ?? []),
    ...linesOf('Left:', taken?.left ?? []),
    `On a whole drawing: ${laidBy(id)}`,
  ]
  return { id, ...figures(brand), replaced, changed, wornAsItWas: worn, warnings, ...(taken && { took: taken.took, left: taken.left }), text: lines.filter(Boolean).join('\n') }
}

/** The pictures of the brand that stands under an id, and those that cannot be had. `logo`: a new one takes the place of the old, which is no loss then. */
function picturesAt(dir: string, id: string, logo: string | undefined): { pictures: Record<string, string>; lost?: PicturesLost } {
  const stands = brandAt(dir, id)
  if (!stands) return { pictures: {} }
  const lostOf = (names: string[] | undefined, why: string): { lost?: PicturesLost } => {
    const gone = names?.filter((name) => logo === undefined || name.toLowerCase() !== 'logo')
    return gone?.length === 0 ? {} : { lost: { ...(gone && { names: gone }), why } }
  }
  if ('unreadable' in stands) return { pictures: {}, ...lostOf(pictureNamesAt(dir, id), `The brand cannot be read: ${showBare(stands.unreadable)}`) }
  return { pictures: stands.brand.pictures ?? {}, ...lostOf(stands.picturesLeft ?? [], TOO_MUCH_TOGETHER) }
}

/** What else is said of a brand that is taken from a drawing: what it is called (absent, as the drawing is), and its logo as SVG. */
export interface BrandToTake {
  name?: string
  logo?: string
}

/** Keeps the brand of a drawing under an id: its colours, its lines and the rules that its shapes show. A drawing has no pictures of a brand, so those of one that it takes the place of stay. Where some cannot, it is refused and they are named, but with `force`. */
export function saveBrandOf(workspace: Workspace, id: string, document: ArchDocument, { name, logo }: BrandToTake, replace: boolean, force = false): Promise<BrandSaved> {
  refuseNoId(id)
  const { pictures: kept, lost } = replace ? picturesAt(workspace.dir, id, logo) : { pictures: {} }
  const pictures = { ...kept, ...(logo !== undefined && { logo }) }
  const from = brandFrom(document, name ?? cutTo(document.name, BRAND_LIMITS.name))
  if (!from) throw new WorkspaceError('invalid', `There is no brand to take from ${showWhole(document.name)}. ${NOTHING_TO_TAKE}`)
  const stay = Object.keys(kept).filter((one) => logo === undefined || one !== 'logo')
  const took = [...from.took, ...(logo === undefined ? [] : ['the logo that was sent']), ...(stay.length > 0 ? [`of the brand that stood here its pictures: ${showSome(stay, show, 8)}`] : [])]
  return saveBrand(workspace, id, Object.keys(pictures).length === 0 ? from.file : { ...from.file, pictures }, replace, { took, left: from.left, stay, lost, force })
}

/** Keeps what is sent under an id: a brand, or `{ "from": "<diagram>", "name"?, "logo"? }`, which takes it out of a diagram of the workspace. */
export async function putBrand(workspace: Workspace, id: string, sent: unknown, replace: boolean, force = false): Promise<BrandSaved> {
  if (!isRecord(sent)) throw new WorkspaceError('invalid', `Send the brand as the request body: { "format": "${BRAND_FORMAT}", "version": ${BRAND_VERSION}, "name": "...", ... }, or { "from": "<diagram>" } to take it out of a diagram.`)
  if (!Object.hasOwn(sent, 'from')) return saveBrand(workspace, id, sent, replace)
  const { from, name, logo, ...more } = sent
  const [other] = Object.keys(more)
  if (other !== undefined) throw new WorkspaceError('invalid', `"from" takes the brand out of a diagram: send "name" and "logo" beside it and nothing else, without ${show(other)}.`)
  if (typeof from !== 'string') throw new WorkspaceError('invalid', '"from" must be the id of a diagram of this workspace.')
  if (name !== undefined && typeof name !== 'string') throw new WorkspaceError('invalid', '"name" must be a text: what the brand is called.')
  if (logo !== undefined && typeof logo !== 'string') throw new WorkspaceError('invalid', '"logo" must be a text: the logo of the brand as SVG.')
  return saveBrandOf(workspace, id, (await workspace.get(from)).document, { name, logo }, replace, force)
}

/** Gives a brand of the workspace the file of one cut of its font. `dryRun`: says what would come of it, and writes nothing. */
export async function saveFont(workspace: Workspace, id: string, cut: FontCutName, bytes: Uint8Array, name: string | undefined, replace: boolean, dryRun = false): Promise<BrandFontSaved> {
  refuseNoId(id)
  refuseOtherFolder(workspace.dir)
  const written = layFont(workspace.dir, id, cut, bytes, name, replace, dryRun)
  if ('faults' in written) throw new WorkspaceError('invalid', `The font was not taken, and the brand is as it was. ${written.faults.join(' ')}`)
  if ('failed' in written) throw diskSaid(id, 'given its font', written)
  if ('refused' in written) {
    if (written.refused === 'none') throw noBrand(workspace.dir, id)
    if (written.refused === 'stands') throw new WorkspaceError('exists', `The brand "${id}" has a ${cut} font file already, and it was left as it is. To put this one in its place, with no undo: --replace (?replace=true over HTTP).`)
    if (written.refused === 'lies') throw new WorkspaceError('exists', `The file ${written.file} lies there already, though the brand "${id}" does not name it, and it was left as it is. To put this one in its place, with no undo: --replace (?replace=true over HTTP).`)
    if (written.refused === 'folder') throw new WorkspaceError('unreadable', `${written.file} is a folder: nothing was written. Move it away, then give the font again.`)
    if (written.refused === 'regular') throw new WorkspaceError('invalid', `The brand "${id}" has no regular font yet, and a bold one goes with it. Give both: ${fontLine(id)}`)
    throw new WorkspaceError('invalid', 'The font does not say its name. Say what it is called: --name "<name>" (?name= over HTTP).')
  }
  const { brand, file, font, changed, renamed } = written
  const kept: BrandFont = brand.font ?? { name: '' }
  const letters = lettersOf(font)
  const measured = `${showWhole(kept.name)}${changed ? '' : ' already'}, ${cut}: ${file}, ${counted(letters)} letters measured.`
  const warnings = [
    ...(renamed === undefined ? [] : [`The brand called its font ${showWhole(renamed)}. It ${dryRun ? 'would say' : 'says'} ${showWhole(kept.name)}${dryRun ? '' : ' now'}, as the file does. To keep the earlier name, give the font again with --name (?name= over HTTP).`]),
    ...(font.viewOnly ? ['This font says that it may be put into files to be seen and printed, and not to be edited (fsType 4).'] : []),
  ]
  if (dryRun) {
    if (cut !== 'regular' && kept.regular === undefined) warnings.push('The brand has no regular font yet: give that one first.')
    return { id, font: kept.name, cut, file, letters, changed, dryRun, wornAsItWas: [], warnings, text: `Dry run: nothing was written. The brand "${id}" ${changed ? 'would have' : 'has'} the font ${measured}` }
  }
  const worn = changed ? await wornAsItWas(workspace, id, brand) : []
  const lines = [
    `The brand "${id}" ${changed ? 'has' : 'had'} the font ${measured}`,
    'You need the right to use this font: its licence says what you may do with it.',
    fontKeptSays(kept),
    wornSays(worn),
    `On a whole drawing: ${laidBy(id)}`,
  ]
  return { id, font: kept.name, cut, file, letters, changed, wornAsItWas: worn, warnings, text: lines.filter(Boolean).join('\n') }
}

export function removeBrand(dir: string, id: string): BrandRemoved {
  refuseNoId(id)
  refuseOtherFolder(dir)
  const files = fontAt(dir, id)?.files ?? []
  const removed = removeBrandFile(dir, id)
  if (typeof removed === 'object') throw diskSaid(id, 'removed', removed)
  if (removed === 'other') throw new WorkspaceError('unreadable', `${brandFile(id)} is no plain file, such as a link: it was left.`)
  if (!removed) throw noBrand(dir, id)
  return { id, deleted: true, text: `Removed the brand "${id}". A drawing that wears it keeps its colours and its rules.${files.length === 0 ? '' : ` Files of its font are left where they are, in the folder "brands": ${files.join(', ')}.`}` }
}

export interface BrandRequest {
  req: IncomingMessage
  res: ServerResponse
  /** The parts of the address after `brands`. */
  parts: string[]
  query: URLSearchParams
  workspace: Workspace
  /** The body as JSON, held to so many bytes. */
  readBody: (most: number, says: string) => Promise<unknown>
  /** The body as it came, held to so many bytes. */
  readBytes: (most: number, says: string) => Promise<Uint8Array>
  allow: (...methods: string[]) => void
  send: (res: ServerResponse, status: number, body: unknown, headers?: Record<string, string>) => void
  fail: (status: number, message: string) => never
}

/** Answers `GET /api/fonts/<sha256>`: the hash of a font file is all that is asked, and a font that was written anew is all that is answered. `also`: another folder whose brands are asked. */
export function fontRoute({ req, res, parts, workspace, allow, fail, also }: Pick<BrandRequest, 'req' | 'res' | 'parts' | 'workspace' | 'allow' | 'fail'> & { also?: string }): void {
  const [hash] = parts
  if (parts.length !== 1) return fail(404, noRouteSaid(req.method ?? 'GET', `/api/fonts/${parts.join('/')}`))
  allow('GET')
  if (!isHash(hash)) return fail(400, 'A font is asked for by the SHA-256 of its file: 64 hex digits, in small letters.')
  const font = fontByHash(workspace.dir, hash) ?? (also === undefined ? null : fontByHash(also, hash))
  if (!font) return fail(404, 'No brand of this workspace has a font file with this SHA-256.')
  res.writeHead(200, { 'Content-Type': 'font/ttf', 'Content-Length': font.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  res.end(font)
}

/** The most bytes of the body of a PUT: a brand of the size that is read, and the blanks of one that was written for a person. */
const MOST_BODY_BYTES = 256 * 1024

/** Answers a request for a brand; where the disk did not take what was to be written, with its reason. */
export async function brandRoute(request: BrandRequest): Promise<void> {
  try {
    await brandAnswered(request)
  } catch (error) {
    if (error instanceof BrandNotWritten) return request.fail(500, error.message)
    throw error
  }
}

async function brandAnswered({ req, res, parts, query, workspace, readBody, readBytes, allow, send, fail }: BrandRequest): Promise<void> {
  const [id, more] = parts
  // Any other word is refused: passed over, a call that was only to be tried would be done.
  const asks = (word: string): boolean => {
    const said = query.get(word)
    if (said !== null && !['1', 'true', '0', 'false'].includes(said)) throw new WorkspaceError('invalid', `"${word}" in the address must be 1 or 0: ?${word}=1.`)
    return said === '1' || said === 'true'
  }
  const replace = asks('replace')
  if (parts.length === 2 && more === 'font') {
    allow('PUT')
    const cut = query.get('cut') ?? 'regular'
    const known = FONT_CUTS.find((one) => one === cut)
    if (!known) return fail(400, `"cut" is ${FONT_CUTS.map((one) => `"${one}"`).join(' or ')}, not ${show(cut)}.`)
    const bytes = await readBytes(FONT_LIMITS.bytes, `A font file is ${FONT_LIMITS.bytes / 1024} KB at the most. Give one with fewer letters, such as its Latin part.`)
    return send(res, 200, await saveFont(workspace, id, known, bytes, query.get('name') ?? undefined, replace, asks('dryRun')))
  }
  if (parts.length > 1) return fail(404, noRouteSaid(req.method ?? 'GET', `/api/brands/${parts.join('/')}`))
  if (id === undefined) {
    allow('GET')
    return send(res, 200, listBrands(workspace.dir))
  }
  allow('GET', 'PUT', 'DELETE')
  if (req.method === 'GET') return send(res, 200, showBrand(workspace.dir, id))
  if (req.method === 'DELETE') return send(res, 200, removeBrand(workspace.dir, id))
  if (asks('dryRun')) return fail(400, '"dryRun" is there for the font of a brand alone: PUT /api/brands/<id>/font?dryRun=1. Nothing was written.')
  const body = await readBody(MOST_BODY_BYTES, `The body of a brand is ${MOST_BODY_BYTES / 1024} KB at the most.`)
  const saved = await putBrand(workspace, id, body, replace, asks('force'))
  return send(res, saved.replaced ? 200 : 201, saved)
}
