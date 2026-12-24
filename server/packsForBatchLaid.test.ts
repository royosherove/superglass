import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyOps } from '../src/api/ops'
import { withPackShapesLaid } from '../src/api/packsForBatch'
import { lookAtPackSets } from '../src/extend/icons/packSetsHere'
import { PACK_FILE } from '../src/extend/packs/manifest'
import { conceptById, createDocument } from '../src/model/defaults'
import type { ArchDocument, NodeItem } from '../src/model/types'
import { copiedShapeName } from '../src/packs/concept'
import { copiedShapeId } from '../src/packs/id'
import { holdPackSetsOf, PACKS_FOLDER } from './packs'

/**
 * A batch run with the shapes of the packs that stand in a workspace's folder laid: the look reads the files,
 * the batch places a shape as its file says, and afterwards nothing of the pack is laid.
 */

const small = (name: string): string => JSON.stringify({ format: 'superglass-pack', version: 1, name, about: 'Made up for a row.', brings: { shapes: { contract: 1 } } })
const VAT = JSON.stringify({ name: 'Dye vat', hint: 'Holds the colour', group: 'Work and code', kind: 'cylinder', label: 'Vat', size: { width: 170, depth: 110, height: 50 }, style: { fill: '#7a2d6b', stroke: '#3d2b12' }, sim: { delay: 0.5 } })
const RACK = JSON.stringify({ name: 'Drying rack', hint: 'Where the cloth dries', group: 'Work and code', kind: 'box' })
const KETTLE = JSON.stringify({ name: 'Kettle', hint: 'Boils the water', group: 'Work and code', kind: 'diamond', label: 'Kettle' })

const VAT_ID = copiedShapeId('dyeworks', 'vat')!
const RACK_ID = copiedShapeId('laundry', 'rack')!

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'packs-for-batch-'))
})

afterAll(async () => {
  // The look of the last row is of a folder that goes now: the next look of this process hands nothing of it.
  holdPackSetsOf(path.join(root, 'nowhere'))
  lookAtPackSets()
  await rm(root, { recursive: true, force: true })
})

/** A new workspace of a row, with these files in its folder of packs. */
async function workspaceWith(name: string, files: Record<string, string>): Promise<string> {
  const dir = path.join(root, name)
  for (const [file, text] of Object.entries(files)) {
    const at = path.join(dir, PACKS_FOLDER, file)
    await mkdir(path.dirname(at), { recursive: true })
    await writeFile(at, text)
  }
  return dir
}

/** The folder of the workspace that was named last: the batches of the rows ask for it. */
let asker = ''

/** Names this workspace as a server does at its start. */
function named(dir: string): void {
  asker = dir
  holdPackSetsOf(dir)
}

/** The next turn of the process: the look reads the folder anew after it. */
const nextTurn = (): Promise<void> => new Promise((done) => setImmediate(done))

/** A batch that places one shape of this concept on an empty drawing, with the shapes of the packs laid: the placed shape, and the name of the concept while the batch ran. */
function placed(concept: string): { node: NodeItem | undefined; name: string | undefined } {
  const doc: ArchDocument = createDocument()
  const ops = [{ op: 'addShape', concept }]
  return withPackShapesLaid(asker, doc, ops, () => {
    const name = conceptById(concept)?.name
    return { node: name === undefined ? undefined : Object.values(applyOps(doc, ops).doc.nodes)[0], name }
  })
}

describe('a batch with the shapes of the packs of a workspace laid', () => {
  it('places a shape with the outline, the size, the colours, the label and the data flow that its file says, and leaves nothing laid', async () => {
    named(await workspaceWith('two', { [`dyeworks/${PACK_FILE}`]: small('The dye works'), 'dyeworks/shapes/vat.json': VAT, [`laundry/${PACK_FILE}`]: small('The laundry'), 'laundry/shapes/rack.json': RACK }))
    const { node, name } = placed(VAT_ID)
    expect(name).toBe(copiedShapeName('Dye vat', 'The dye works'))
    expect(node).toMatchObject({ concept: VAT_ID, kind: 'cylinder', label: 'Vat', size: { width: 170, depth: 110, height: 50 }, style: { fill: '#7a2d6b', stroke: '#3d2b12' }, sim: { delay: 0.5 } })
    expect([conceptById(VAT_ID), conceptById(RACK_ID)]).toEqual([undefined, undefined])
    expect(placed(RACK_ID).node).toMatchObject({ concept: RACK_ID, kind: 'box', label: 'Drying rack' })
    expect(conceptById(RACK_ID)).toBeUndefined()
  })

  it('lays, after a pack was swapped for another between two turns, the shape of the new one', async () => {
    const dir = await workspaceWith('swapped', { [`dyeworks/${PACK_FILE}`]: small('The dye works'), 'dyeworks/shapes/vat.json': VAT })
    named(dir)
    expect(placed(VAT_ID).node).toMatchObject({ kind: 'cylinder', label: 'Vat' })
    await writeFile(path.join(dir, PACKS_FOLDER, `dyeworks/${PACK_FILE}`), small('The new dye works'))
    await writeFile(path.join(dir, PACKS_FOLDER, 'dyeworks/shapes/vat.json'), KETTLE)
    await nextTurn()
    const next = placed(VAT_ID)
    expect(next.name).toBe(copiedShapeName('Kettle', 'The new dye works'))
    expect(next.node).toMatchObject({ kind: 'diamond', label: 'Kettle' })
    expect(conceptById(VAT_ID)).toBeUndefined()
  })

  it('lays nothing for a workspace that has no such pack, and the batch is told that the workspace has no pack of that folder', async () => {
    const dir = await workspaceWith('bare', { [`laundry/${PACK_FILE}`]: small('The laundry'), 'laundry/shapes/rack.json': RACK })
    named(dir)
    await nextTurn()
    expect(placed(VAT_ID)).toEqual({ node: undefined, name: undefined })
    expect(() => applyOps(createDocument(), [{ op: 'addShape', concept: VAT_ID }], { packsOf: dir })).toThrow(
      `ops[0] (addShape): "concept" "${VAT_ID}" has the form of the id of a shape from a pack in the workspace's "packs" folder (a pack "dyeworks"), and the workspace has no pack "dyeworks". The packs of the workspace and the ids of their shapes are listed by the catalogue command ("superglass catalogue --packs", then "--pack <folder>"), the get_catalogue tool ("packs", then "pack") and GET /api/packs.`,
    )
  })
})
