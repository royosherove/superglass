/**
 * FOR TESTS ALONE: a drawing in which a shape stands by a 3D model, made as a person's own is: a small model file
 * goes through the reader and its form lies inside the drawing. A figure of parts stands beside it.
 *
 * The reader's own test helpers are imported by tests alone, so a case hands over what it takes from them: the
 * file, and `readModelsHere`, which lets a realm with no worker read models for a while.
 */
import { inflateSync } from 'node:zlib'
import { dataUrl } from '../../files/base64'
import { entry, factsOf } from '../../files/table'
import type { FileSolid } from '../../files/table'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { holdModelsOf, modelShown } from '../../scene/nodes/modelsHeld'
import type { ModelHere } from '../../scene/nodes/stageModels'
import { bodyModel } from '../../solid/body'
import { readModelFile } from '../../solid/model'
import { baseOf, boxOfModel } from '../../solid/solid'
import { LEGO_PERSON } from '../../solid/testing/figures'
import { partsOf } from '../../solid/testing/partsOf'
import { stageHoldsModels } from '../modelsInHand'

/** The file of the drawing's one model, and the shape that stands by it. */
export const MODEL = { file: 'f1', shape: 'cube' }

/** Lets model files be read in this realm from here on; what it answers puts the realm back as it was. */
type ReadHere = () => () => void

/** A drawing of the figure "Lego person" and, beside it, the shape "Cube" that stands by the model the reader makes of a file. */
export async function drawingWithModel(file: Blob, readHere: ReadHere): Promise<ArchDocument> {
  const back = readHere()
  const read = await readModelFile(file).finally(back)
  if (!read.ok) throw new Error(`The reader refused the file: ${read.why}`)
  const solid: FileSolid = { triangles: read.triangles, box: read.box, ...(read.plain ? { plain: true } : {}) }
  const facts = factsOf(read.stored)
  const doc = createDocument('Parts and a model')
  const layerId = doc.layers[0].id
  doc.files = { [MODEL.file]: entry('cube.stl.solid', facts, { data: dataUrl(facts.type, read.stored), solid }) }
  doc.nodes.lego = createNode({ id: 'lego', layerId, parts: partsOf(LEGO_PERSON), x: -200 })
  doc.nodes[MODEL.shape] = { ...createNode({ id: MODEL.shape, layerId, kind: 'art', label: 'Cube', x: 200, size: baseOf(boxOfModel(solid)) }), file: MODEL.file }
  return doc
}

/** One more shape that stands by the drawing's model. */
export function standsByModel(doc: ArchDocument, id: string, more: Partial<NodeItem> = {}): NodeItem {
  const node = { ...doc.nodes[MODEL.shape], id, label: id, position: { x: 400, z: 0 }, ...more }
  doc.nodes[id] = node
  return node
}

/** What the stage has in hand of the model a shape stands by, or null. */
export function heldFor(doc: ArchDocument, id: string): ModelHere | null {
  const model = bodyModel(doc.nodes[id], doc.files)
  const shown = model ? modelShown(id, model) : null
  return shown?.state === 'here' ? shown : null
}

/**
 * Makes this realm a page whose stage has the drawing open: the stage reads the drawing's models and paints their
 * pictures, and the exports are told where its hold is, as the page's own exports tell them (../index.ts).
 */
export async function openOnStage(doc: ArchDocument, readHere: ReadHere): Promise<void> {
  stageHoldsModels(async () => modelShown)
  const back = readHere()
  try {
    holdModelsOf(doc, false)
    for (let turn = 0; turn < 200 && !heldFor(doc, MODEL.shape)?.picture; turn++) await new Promise((resolve) => setTimeout(resolve, 5))
  } finally {
    back()
  }
  if (!heldFor(doc, MODEL.shape)?.picture) throw new Error('The model was not painted.')
}

/** The pixels of a PNG that the exports wrote (8-bit RGBA, rows unfiltered), from its data URL. */
export function pixelsOf(png: string): { width: number; height: number; rgba: Uint8Array } {
  const bytes = Buffer.from(png.slice(png.indexOf(',') + 1), 'base64')
  const [width, height] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
  const packed: Buffer[] = []
  for (let at = 8; at < bytes.length; at += 12 + bytes.readUInt32BE(at)) {
    if (bytes.toString('latin1', at + 4, at + 8) === 'IDAT') packed.push(bytes.subarray(at + 8, at + 8 + bytes.readUInt32BE(at)))
  }
  const rows = inflateSync(Buffer.concat(packed))
  const rgba = new Uint8Array(width * height * 4)
  for (let row = 0; row < height; row++) rgba.set(rows.subarray(row * (width * 4 + 1) + 1, (row + 1) * (width * 4 + 1)), row * width * 4)
  return { width, height, rgba }
}
