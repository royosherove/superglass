import { stat } from 'node:fs/promises'
import path from 'node:path'
import { show } from '../../src/api/fields'
import { VIEWER_FILE } from '../../src/embed/block/blockAddress.mjs'
import type { ArchDocument } from '../../src/model/types'
import { parseDocument } from '../../src/model/validate'
import { parserSaid } from '../args'
import type { Context } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { writeOutput } from '../files'
import { bytes } from '../format'
import { isPath, pathSaid } from '../pathSaid'
import { expandHome } from '../where'
import type { DiagramHandle, ReadDiagram } from '../where'
import type { Beside, PartsLeft } from './viewerBesidePage'

/**
 * What `superglass embed` does the same for one diagram and for several: the page that --out names, the drawing as
 * the validator takes it, and what is said of the files beside the page.
 */

/** The endings of a page that --out writes: no other name is written. A drawing whose own name ends so is held apart by `refusePageOverDrawing`. */
const PAGE_ENDS = /\.html?$/i

/** The page of --out: its name as it was typed, and where it is written. */
export interface Page {
  typed: string
  at: string
}

/**
 * The page of --out.
 * @throws UsageError where the name is not that of a page
 */
export function pageAt(out: string, { io }: Context): Page {
  if (out === '-' || !isPath(out) || !PAGE_ENDS.test(out)) {
    throw new UsageError(`--out takes the name of a page to write, a file that ends in .html or .htm; got ${show(out)}. Without --out the block is printed.`)
  }
  return { typed: out, at: path.resolve(io.cwd, expandHome(out, io.home)) }
}

/**
 * Whether two paths name one file, by whatever spelling, link or capitals the disk reads them as the same: the
 * file's device and its number there. False where either is not there.
 */
async function oneFile(first: string, second: string): Promise<boolean> {
  const [one, other] = await Promise.all([first, second].map((file) => stat(file, { bigint: true }).catch(() => undefined)))
  return one !== undefined && other !== undefined && one.dev === other.dev && one.ino === other.ino
}

/**
 * Refuses a page whose name is the file of the drawing that is read: the page would replace the drawing.
 * @throws UsageError where they are one file; nothing was written by then
 */
export async function refusePageOverDrawing(page: Page, handle: DiagramHandle): Promise<void> {
  const drawing = handle.file()
  if (drawing === null || !(await oneFile(page.at, drawing))) return
  throw new UsageError(`--out ${show(page.typed)} names the drawing that is read, ${handle.describe()}: a page is never written over its drawing, so nothing was written. Give the page a name of its own.`)
}

/**
 * Writes a page and says where it stands and how many bytes it is.
 * @throws CliError (exit 4) where the name is a link: nothing is written through it
 */
export async function pageWritten(file: string, page: string): Promise<{ at: string; size: number }> {
  const letters = new TextEncoder().encode(page)
  return { at: await writeOutput(file, letters), size: letters.byteLength }
}

/**
 * The drawing that a block is made of, as the validator takes it. A file was read through the validator; what
 * a server answered passes it here, as a file of now does, so that nothing reaches a page from either that
 * the validator leaves out.
 * @throws CliError (exit 4) where a server answered what is no drawing
 */
export function drawingTaken(handle: DiagramHandle, read: ReadDiagram): { document: ArchDocument; warnings: string[] } {
  if (handle.kind !== 'server') return read
  const noDrawing = (why: string): CliError => new CliError(`What the server answered for ${handle.describe()} cannot be opened as a drawing: ${why}`, EXIT.refused)
  // The types are a promise of this build's server: one of another build keeps none of them.
  const said: unknown = read.warnings
  if (!Array.isArray(said) || !said.every((warning): warning is string => typeof warning === 'string')) throw noDrawing('its warnings are not a list of sentences.')
  try {
    const { doc, warnings } = parseDocument(read.document)
    return { document: doc, warnings: [...said, ...warnings] }
  } catch (error) {
    throw noDrawing(parserSaid(error))
  }
}

/** Said of the files beside a page that an earlier run may have left unfinished: the first of them, how many more, and that they stay. */
export function partsLeftSaid({ named, count }: PartsLeft): string {
  const more = count - named.length
  const them = count === 1 ? 'it' : 'them'
  return `an earlier run with --offline that was stopped may have left ${named.map(pathSaid).join(', ')}${more > 0 ? ` and ${more} more` : ''} beside the page. This run leaves ${them} there. If no other run is writing beside this page now, nothing needs ${them} and you can remove ${them}.`
}

/** The line that says what became of a file beside the page. The viewer is large, and a second page of the folder takes the same one. */
export const besideSaid = ({ file, out, bytes: size, written }: Beside): string => (written ? `Wrote ${pathSaid(out)} (${bytes(size)})${file === VIEWER_FILE ? ': one for every page of this folder' : ''}` : `Left ${pathSaid(out)} as it is: the same file is there already`)
