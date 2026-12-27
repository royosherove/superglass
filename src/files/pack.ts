/**
 * A copy of a document with its stored pictures in hand, for what must draw them without waiting and without a
 * server: the exporters read a picture shape's `imageSrc` in builders that do not wait, and a stored picture's
 * bytes lie in the workspace's store. The copy is for one export: it is never saved, never put in the undo
 * history, never sent to the workspace.
 */

import { boundsBrokenIn, notDrawnSays } from '../art/imageText'
import { canvasPictureFill, shapePictureFill, wearsPicture } from '../model/pictureFill'
import type { ArchDocument, DiagramContent, NodeItem } from '../model/types'
import { dataUrl } from './base64'
import { isPicture } from './kinds'
import { usedFiles } from './refs'
import { entry, entryOf } from './table'
import type { FileTable } from './table'
import { fileWords } from './words'

/** The bytes of a file of the document's table, by its id; null where they are not here. */
export type ReadFile = (id: string) => Promise<Uint8Array | null>

export interface PicturesInHand {
  doc: ArchDocument
  /** The names of the pictures whose bytes are not here. */
  notHere: string[]
  /** How many of those have a small picture, which stands in. */
  withSmall: number
}

const mapped = <T>(record: Record<string, T>, change: (value: T) => T): Record<string, T> => Object.fromEntries(Object.entries(record).map(([key, value]) => [key, change(value)]))

/**
 * The document with every picture it uses in hand: each used picture entry holds its bytes (`data`), and each
 * picture shape that names one has them as its `imageSrc`. A picture that is not here gets its small picture
 * and is named. A document that uses no stored picture is answered as it is, untouched. `wanted`: which of the
 * used pictures the file draws; any other is not asked for and not named. `named`: which of those are named
 * where they are not here; any other is said by whoever asked, in a sentence of its own.
 */
export async function withPictures(doc: ArchDocument, read: ReadFile, wanted: (id: string) => boolean = () => true, named: (id: string) => boolean = () => true): Promise<PicturesInHand> {
  const files: FileTable = doc.files ?? {}
  const pictures = [...usedFiles(doc)].filter((id) => isPicture(files[id].type) && wanted(id))
  if (pictures.length === 0) return { doc, notHere: [], withSmall: 0 }

  const inHand: FileTable = { ...files }
  const shown = new Map<string, string>()
  const notHere: string[] = []
  let withSmall = 0
  for (const id of pictures) {
    const file = files[id]
    const bytes = file.data === undefined ? await read(id) : null
    const data = file.data ?? (bytes === null ? undefined : dataUrl(file.type, bytes))
    if (data !== undefined) inHand[id] = entry(file.name, file, { ...file, data })
    else if (named(id)) {
      notHere.push(file.name)
      if (file.preview !== undefined) withSmall += 1
    }
    const picture = data ?? file.preview
    if (picture !== undefined) shown.set(id, picture)
  }

  const withPicture = (node: NodeItem): NodeItem => {
    const picture = node.kind === 'image' && node.imageSrc === undefined && node.file !== undefined ? shown.get(node.file) : undefined
    return picture === undefined ? node : { ...node, imageSrc: picture }
  }
  const drawn = <T extends DiagramContent>(diagram: T): T => ({ ...diagram, nodes: mapped(diagram.nodes, withPicture) })
  const copy: ArchDocument = { ...drawn(doc), files: inHand }
  if (doc.diagrams) copy.diagrams = mapped(doc.diagrams, drawn)
  if (doc.trail) copy.trail = doc.trail.map(drawn)
  return { doc: copy, notHere, withSmall }
}

/**
 * What a file does with a picture that fills the canvas, or a shape or a zone: it `carries` the picture (its
 * bytes are in hand), it leaves the picture out and `says` so in one sentence, or it leaves the picture out and
 * is `silent`, where nobody looks for it.
 */
export type FillAnswer = 'carries' | 'says' | 'silent'

export interface FormatLine {
  /** Written from the document as it is: nothing is read and nothing is said for it, whatever else its line says. */
  asItIs: boolean
  /** The picture that fills the canvas. */
  canvas: FillAnswer
  /** A picture that fills a shape or a zone. */
  shape: FillAnswer
}

/**
 * The formats of an export, one line each. JSON holds the words and the table of files whole; Markdown writes
 * no look. A picture of the stage and a film show what the stage draws: the picture of the canvas, whose bytes
 * are in hand for it, and no picture that fills a shape.
 */
export const FORMAT_TABLE: Readonly<Record<string, FormatLine>> = {
  json: { asItIs: true, canvas: 'carries', shape: 'carries' },
  md: { asItIs: true, canvas: 'silent', shape: 'silent' },
  yaml: { asItIs: true, canvas: 'silent', shape: 'silent' },
  svg: { asItIs: false, canvas: 'says', shape: 'says' },
  pdf: { asItIs: false, canvas: 'says', shape: 'says' },
  pptx: { asItIs: false, canvas: 'says', shape: 'says' },
  glb: { asItIs: false, canvas: 'says', shape: 'says' },
  png: { asItIs: false, canvas: 'carries', shape: 'silent' },
  jpeg: { asItIs: false, canvas: 'carries', shape: 'silent' },
  webp: { asItIs: false, canvas: 'carries', shape: 'silent' },
  mp4: { asItIs: false, canvas: 'carries', shape: 'silent' },
  webm: { asItIs: false, canvas: 'carries', shape: 'silent' },
  gif: { asItIs: false, canvas: 'carries', shape: 'silent' },
}

/** What a document names of its table of files, by who names it. */
interface FilesNamed {
  /** The picture that fills the canvas. */
  canvas: string | undefined
  /** The pictures that fill a shape or a zone. */
  shapes: Set<string>
  /** The files that a shape names as its own: a picture shape's picture. */
  own: Set<string>
}

/** Every diagram of a document, as an export reads them: the one on the stage, those inside shapes, those under an open one. */
const diagramsOf = (doc: ArchDocument): DiagramContent[] => [doc, ...Object.values(doc.diagrams ?? {}), ...(doc.trail ?? [])]

/**
 * One walk over a document for the pictures that fill its seats and for the files that its shapes name as
 * their own. A shape of a kind that wears no picture counts for no fill.
 */
function filesNamed(doc: ArchDocument): FilesNamed {
  const shapes = new Set<string>()
  const own = new Set<string>()
  for (const diagram of diagramsOf(doc)) {
    for (const node of Object.values(diagram.nodes)) {
      if (node.file !== undefined) own.add(node.file)
      const fill = wearsPicture(node.kind) ? shapePictureFill(doc, node) : undefined
      if (fill) shapes.add(fill.id)
    }
  }
  return { canvas: canvasPictureFill(doc, doc.settings)?.id, shapes, own }
}

/** Whether a file of this line draws a picture of the table: one that a shape names as its own, or a fill that the file carries. */
function drawnBy(line: FormatLine, named: FilesNamed): (id: string) => boolean {
  return (id) => named.own.has(id) || (line.canvas === 'carries' && named.canvas === id) || (line.shape === 'carries' && named.shapes.has(id))
}

export interface ForExport extends PicturesInHand {
  /** What is said of the pictures that the export leaves out because a browser is not handed them (src/art/imageText.ts); '' where there is none. */
  notDrawn: string
  /** What is said, once, of a picture that fills the canvas or a shape and that the file leaves out, or of the picture of its canvas that the file draws and that is not here; '' where there is nothing to say. */
  leftOut: string
}

/**
 * The document an export in this format is made from: with the pictures that the file draws in hand, or as it
 * is. A text that is no format of the table is answered as a file that draws every picture and says nothing of
 * a fill.
 */
export async function forExport(doc: ArchDocument, format: string, read: ReadFile): Promise<ForExport> {
  const line = Object.hasOwn(FORMAT_TABLE, format) ? FORMAT_TABLE[format] : undefined
  if (line?.asItIs) return { doc, notHere: [], withSmall: 0, notDrawn: '', leftOut: '' }
  const named = filesNamed(doc)
  // The picture that the file draws on its canvas: a small picture never stands in for it and no shape lacks it, so where it is not here it is said in a sentence of its own.
  const drawn = line?.canvas === 'carries' ? named.canvas : undefined
  const inHand = await withPictures(doc, read, line && drawnBy(line, named), (id) => id !== drawn || named.own.has(id))
  const says = line !== undefined && ((line.canvas === 'says' && named.canvas !== undefined) || (line.shape === 'says' && named.shapes.size > 0))
  const away = drawn === undefined ? undefined : entryOf(inHand.doc, drawn)
  const leftOut = says ? fileWords.fillLeftOut : away !== undefined && away.data === undefined ? fileWords.canvasNotDrawn(away.name, 'not-here') : ''
  return { ...inHand, notDrawn: notDrawnSays(boundsBrokenIn(inHand.doc), 'of the drawing'), leftOut }
}
