import { createReadStream } from 'node:fs'
import type { Stats } from 'node:fs'
import { constants, lstat, open } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { ARTWORK_MAX, judgeSentArtwork } from '../../src/api/sentArtwork'
import { svgParts } from '../../src/api/svgPart'
import { NOTHING_DRAWN, parseArtwork } from '../../src/art/parse'
import { svgWorkOfBatch } from '../../src/art/readSvg'
import { svgIsFirst } from '../../src/drop/svgFirst'
import { shapeNameOf } from '../../src/drop/words'
import { HEAD_BYTES, isPicture, typeOfBytes } from '../../src/files/kinds'
import { sizeWords } from '../../src/files/words'
import { markWritten } from '../../src/model/formatMarks'
import type { Size3 } from '../../src/model/types'
import type { Context } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import type { ExitCode } from '../errors'
import { noFileAt } from '../files'
import { commandName } from '../host/installed'
import { bytesUpTo, PastBound } from '../io'
import { placeTyped } from '../many'
import { failureSaid, LONGEST_PATH, pathInMarks, pathSaid } from '../pathSaid'
import { toCopy } from '../toCopy'
import { expandHome } from '../where'

/**
 * A shape out of an SVG file of this computer: the file is read here, within the bound of a sent picture, and its
 * text goes on as the operation that takes one (`artSvg`, or the part `svg` for one that stands). The judge of the
 * operation is asked here first, so that a file that makes no shape is refused by its name and before any diagram
 * is asked for.
 */

/** The most bytes that a text of `ARTWORK_MAX` characters can be. */
const MOST_BYTES = 3 * ARTWORK_MAX

/** The longer side of a drawing that lies flat, where no size is given: that of one that is dropped, and of one that stands. */
const LONGER_SIDE = 120

const MOST_CHARACTERS = `${ARTWORK_MAX.toLocaleString('en-US')} characters`

const refused = (typed: string, said: string, exit: ExitCode = EXIT.refused): CliError => new CliError(`${pathInMarks(typed)} ${said}`, exit)

const isALink = (typed: string): CliError => refused(typed, 'is a link. Give the path of the SVG file itself.')

const tooLarge = (typed: string, held: string): CliError =>
  refused(typed, `is too large (${held}): an SVG for a shape has at most ${MOST_CHARACTERS}. Simplify it in a drawing tool and save it again.`)

/** Refuses what stands at the path and is no plain file, by its kind. A folder, a pipe, a socket and a device end as for every command that reads a file: no file is there. */
function heldPlain(typed: string, found: Stats): void {
  if (found.isSymbolicLink()) throw isALink(typed)
  if (found.isFile()) return
  const kind = found.isDirectory() ? 'folder' : found.isFIFO() ? 'pipe' : found.isSocket() ? 'socket' : 'device'
  throw refused(typed, `is a ${kind}. What passes is one SVG file of at most ${MOST_CHARACTERS}.`, EXIT.notFound)
}

/**
 * Opens the plain file at a path. It is looked at first, since the opening of a device may do something; what was
 * opened is asked again, and a link that took the place of the file since the look is not followed.
 */
async function opened(typed: string, file: string): Promise<{ handle: FileHandle; bytes: number }> {
  heldPlain(typed, await lstat(file))
  // Windows knows neither of the last two, which then add nothing: a link is found there by the look alone.
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
  try {
    const found = await handle.stat()
    heldPlain(typed, found)
    return { handle, bytes: found.size }
  } catch (error) {
    await handle.close()
    throw error
  }
}

/** The text of the SVG file at a path. `photo` is the line that adds a picture of another kind. */
async function svgText(ctx: Context, typed: string, photo: string): Promise<string> {
  const file = path.resolve(ctx.io.cwd, expandHome(typed, ctx.io.home))
  try {
    const { handle, bytes } = await opened(typed, file)
    try {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0)
      if (isPicture(typeOfBytes(buffer.subarray(0, bytesRead)))) throw refused(typed, `is not an SVG. A picture like it is added with: ${photo}`)
      if (bytes > MOST_BYTES) throw tooLarge(typed, sizeWords(bytes))
      const text = new TextDecoder().decode(await bytesUpTo(createReadStream(file, { fd: handle, autoClose: false, start: 0 }), MOST_BYTES))
      if (text.length > ARTWORK_MAX) throw tooLarge(typed, sizeWords(bytes))
      if (!svgIsFirst(text)) throw refused(typed, 'is not an SVG: an SVG is a text that begins with <svg.')
      return text
    } finally {
      await handle.close()
    }
  } catch (error) {
    if (error instanceof CliError) throw error
    if (error instanceof PastBound) throw tooLarge(typed, `more than ${sizeWords(MOST_BYTES)}`)
    const { code } = error as NodeJS.ErrnoException
    if (code === 'ENOENT') throw noFileAt(file)
    if (code === 'ELOOP') throw isALink(typed)
    throw new CliError(`${pathSaid(file)} cannot be read: ${failureSaid(error)}`)
  }
}

/** An `<image>` of a picture, under whatever prefix the file has for SVG. */
const IMAGE = /<(?:[\w.-]+:)?image[\s/>]/i

/** What the judge says of tags that draw nothing here, and of how many more sentences it has: no reason why a drawing did not come. */
const NO_DRAWING = /<[^<>]{1,30}> is not part of the artwork format and was ignored\.\s*|\d+ more problems? (?:is|are) not listed\.\s*/g

/** The size of the picture as the judge of a sent one keeps it. @throws CliError where it makes no shape */
function judged(typed: string, svg: string): { kept: string; width: number; depth: number } {
  const named = pathInMarks(typed)
  const answer = judgeSentArtwork(svg, svgWorkOfBatch(), { is: named, of: `${named}: ` })
  const artwork = 'refusal' in answer ? null : parseArtwork(answer.artSvg).artwork
  if (!('refusal' in answer) && artwork) return { kept: answer.artSvg, width: artwork.width, depth: artwork.depth }
  const why = 'refusal' in answer ? answer.refusal : NOTHING_DRAWN
  if (!why.includes(NOTHING_DRAWN)) throw new CliError(why, EXIT.refused)
  const dropped = why.slice(0, why.indexOf(NOTHING_DRAWN)).slice(`${named} cannot be used as artwork: `.length).replace(NO_DRAWING, '').trim()
  if (dropped !== '') throw refused(typed, `makes no shape: ${dropped} Change it in a drawing tool and save it again.`)
  if (IMAGE.test(svg)) throw refused(typed, 'holds only a photo, and a photo makes no shape. An SVG with filled or outlined shapes passes: trace the photo in a drawing tool.')
  throw refused(typed, 'draws nothing. An SVG with filled or outlined shapes passes.')
}

/** The way out that the operation names, and the same one as it is typed here. */
const FLAT_SENT = 'send it as "artSvg" in place of "parts"'
const FLAT_TYPED = 'leave --standing out'

/** Refuses a picture that cannot stand in 3D, with the reason that the operation would give. */
function heldStanding(typed: string, kept: string): void {
  const stood = svgParts(svgWorkOfBatch()).outlines({ is: 'svg', svg: kept }, 1)
  if (!('problems' in stood)) return
  const why = stood.problems.map((problem) => problem.replace(/^part 1: /, '').replace(FLAT_SENT, FLAT_TYPED)).join(' ')
  throw refused(typed, `cannot be used with --standing: ${why}`)
}

/** Adds a figure of the file; a refusal of the parts that the look before did not meet is said of the file too. */
export async function standingUp<T>(typed: string, adding: Promise<T>): Promise<T> {
  try {
    return await adding
  } catch (error) {
    const [, why] = (error instanceof CliError && /^"parts" cannot be used: (.*?)(?: A part is \{.*)?$/s.exec(error.message)) || []
    if (why === undefined) throw error
    const said = [...new Set(why.split(/(?:^| )part \d+: /).filter((one) => one !== ''))].join(' ').replaceAll('"path" draws no closed outline.', 'an outline in it is too fine to stand.')
    throw refused(typed, `cannot be used with --standing: ${said} Simplify it in a drawing tool, or ${FLAT_TYPED}: it then lies flat.`)
  }
}

/** The warnings of an added picture that say that something it draws is not in the diagram. */
const LEFT_OUT = /^ops\[0\] \(addShape\): (?:"artSvg"|part 1): (?:Only the .* were kept\.|.*only the first part of it was read\.|Photos and other embedded images were left out\.|<image> is not part .*|A <\w+> element (?:was|had geometry that could not be read and was) dropped.*)$/

/** The answer of an added picture, which says itself where only a part of the file came: "Added" alone reads as the whole. */
export function withWhatCame<Said extends { text: string; warnings?: readonly string[] }>(typed: string, laid: Said): Said {
  return laid.warnings?.some((warning) => LEFT_OUT.test(warning)) ? { ...laid, text: `${laid.text}\nOnly a part of ${pathInMarks(typed)} is in the shape: the warnings say what was left out.` } : laid
}

export interface SvgAsked {
  /** The diagram as it was typed, for a line to copy. */
  diagram: string
  standing?: boolean
  size?: Partial<Size3>
  /** The name that the shape is called after; the file's own where none is given. */
  name?: string
}

/** The fields of an `addShape`: one of `artSvg`, for a picture that lies flat, and `parts`. */
export interface SvgFields {
  label: string
  artSvg?: string
  parts?: Record<string, unknown>
  size?: Partial<Size3>
}

/** The fields of an `addShape` that make a shape of the SVG file at a path: its label, its picture or its figure, and its size. */
export async function svgShape(ctx: Context, typed: string, { diagram, standing = false, size, name }: SvgAsked): Promise<SvgFields> {
  if (typed.trim() === '') throw new UsageError('--svg takes the path of an SVG file.', 'add-shape')
  const photo = `${commandName()} files add ${toCopy(typed, '<the file>', LONGEST_PATH)} --diagram ${toCopy(diagram, '<the diagram>', LONGEST_PATH)}${placeTyped(ctx.globals)}`
  const svg = await svgText(ctx, typed, photo)
  const { kept, width, depth } = judged(typed, svg)
  const label = shapeNameOf(name ?? path.basename(typed), 'Drawing')
  if (standing) {
    heldStanding(typed, kept)
    return { label, parts: { [markWritten('parts')]: 'shape/1', parts: [{ is: 'svg', svg }] }, size }
  }
  const scale = LONGER_SIDE / Math.max(width, depth)
  const fitted = (side: number): number => Math.max(1, Math.round(side * scale))
  return { label, artSvg: svg, size: size ?? { width: fitted(width), depth: fitted(depth) } }
}

/** The line that makes a shape of the SVG file at a path as it was typed: `diagram` is a place to fill in where none was named. */
export function svgTyped(ctx: Context, typed: string, { diagram, standing = false }: { diagram?: string; standing?: boolean } = {}): string {
  const into = diagram === undefined ? '<diagram>' : toCopy(diagram, '<the diagram>', LONGEST_PATH)
  return `${commandName()} add-shape ${into} --svg ${toCopy(typed, '<the file>', LONGEST_PATH)}${standing ? ' --standing' : ''}${placeTyped(ctx.globals)}`
}
