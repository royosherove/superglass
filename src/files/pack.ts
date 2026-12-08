/**
 * A copy of a document with its stored pictures in hand, for what must draw them without waiting and without a
 * server: the exporters read a picture shape's `imageSrc` in builders that do not wait, and a stored picture's
 * bytes lie in the workspace's store. The copy is for one export: it is never saved, never put in the undo
 * history, never sent to the workspace.
 */

import { boundsBrokenIn, notDrawnSays } from '../art/imageText'
import type { ArchDocument, DiagramContent, NodeItem } from '../model/types'
import { dataUrl } from './base64'
import { isPicture } from './kinds'
import { usedFiles } from './refs'
import { entry } from './table'
import type { FileTable } from './table'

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
 * and is named. A document that uses no stored picture is answered as it is, untouched.
 */
export async function withPictures(doc: ArchDocument, read: ReadFile): Promise<PicturesInHand> {
  const files: FileTable = doc.files ?? {}
  const pictures = [...usedFiles(doc)].filter((id) => isPicture(files[id].type))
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
    else {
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

/** The formats that are written from the document as it is: nothing in them draws a picture from the table. */
const AS_IT_IS: readonly string[] = ['json', 'md']

export interface ForExport extends PicturesInHand {
  /** What is said of the pictures that the export leaves out because a browser is not handed them (src/art/imageText.ts); '' where there is none. */
  notDrawn: string
}

/** The document an export in this format is made from: with its pictures in hand, or as it is. */
export async function forExport(doc: ArchDocument, format: string, read: ReadFile): Promise<ForExport> {
  if (AS_IT_IS.includes(format)) return { doc, notHere: [], withSmall: 0, notDrawn: '' }
  const inHand = await withPictures(doc, read)
  return { ...inHand, notDrawn: notDrawnSays(boundsBrokenIn(inHand.doc), 'of the drawing') }
}
