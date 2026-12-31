import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { loadSample } from '../samples'
import { checkAnswered, describeCheck } from './check'
import { clearestView, readFrom } from './clearestView'
import { opened, PICTURE_MOST, PICTURE_SIZE } from './pictureNames'
import { smallNamesSaid } from './smallNames'

/** The names of shapes that a 3D picture draws too small to read, and no plate shows. The bakery is made up. */

/** Shelves in rows of `row`, as many rows: too many for each of their names to have a plate beside its shelf. */
function shelves(row: number, across: number, deep: number, kind: NodeItem['kind'] = 'art'): ArchDocument {
  const doc = createDocument('Bakery')
  for (let at = 0; at < row * row; at++) {
    const id = `s${at}`
    doc.nodes[id] = createNode({ id, kind, label: `Rye bread shelf ${at}`, layerId: doc.layers[0].id, x: (at % row) * across, z: Math.floor(at / row) * deep, size: { width: 60, depth: 40, height: 10 } })
  }
  return doc
}

const USUAL = { ...PICTURE_SIZE, stage: PICTURE_SIZE, layerNames: true, most: PICTURE_MOST }
const said = (doc: ArchDocument, picture = USUAL) => smallNamesSaid(doc, readFrom(undefined, doc, PICTURE_SIZE)!, picture)?.message

describe('the names of shapes that are too small to read in a 3D picture', () => {
  it('are counted, the first three by name, with the size of a picture that makes them large enough', () => {
    expect(said(shelves(9, 200, 70))).toBe('The names of 6 shapes are too small to read in this picture (about 6 px high): "Rye bread shelf 18", "Rye bread shelf 19", "Rye bread shelf 20" and 3 more. A picture of 3200 x 2000 px makes them 11 px.')
    expect(said(shelves(9, 200, 70), { ...USUAL, width: 3200, height: 2000 })).toBeUndefined()
  })

  it('are asked of parts of the drawing where no picture is large enough', () => {
    expect(said(shelves(8, 200, 120, 'box'))).toBe('The name of 1 shape is too small to read in this picture (about 3 px high): "Rye bread shelf 9". Take the picture in parts ("shapes" or "layer").')
  })

  it('are none where a plate shows each', () => {
    expect(said(shelves(8, 160, 120))).toBeUndefined()
  })

  it('are not known for a view that the page takes back for the picture', () => {
    const doc = shelves(9, 200, 70)
    const { small, pose } = readFrom(undefined, doc, PICTURE_SIZE)!
    const near = { ...pose!, position: pose!.position.map((at, axis) => pose!.target[axis] + (at - pose!.target[axis]) * 0.55) as [number, number, number] }
    expect(smallNamesSaid(doc, { small, pose }, USUAL)?.names).toHaveLength(6)
    expect(smallNamesSaid(doc, { small, pose: near }, USUAL)).toBeNull()
  })

  it('are told as small and not as hidden, also where the plate of the title of a zone has the only room', () => {
    const view = opened(loadSample('agent-platform-2027')!, null)!
    const { small, faults } = readFrom(undefined, view, PICTURE_SIZE)!
    expect(small.map(({ node }) => node.label)).toEqual(['Wait for\ndocuments'])
    expect(faults).toEqual(['the words "reads"'])
  })

  it('are a note of the check, and no finding', () => {
    const report = checkAnswered(shelves(9, 200, 70))
    expect(report.findings).toEqual([])
    expect(report.notes).toEqual([
      { kind: 'small-in-3d', message: 'In 3D the names of 6 shapes are too small to read in a picture of 1600 x 1000 px (about 6 px high): "Rye bread shelf 18" (s18), "Rye bread shelf 19" (s19), "Rye bread shelf 20" (s20) and 3 more. A picture of 3200 x 2000 px makes them 11 px.', shapes: ['s18', 's19', 's20', expect.any(String), expect.any(String), expect.any(String)] },
    ])
    expect(describeCheck(report)).not.toContain('clearest')
  })

  it('choose between views that hide as much, and never against one that hides less', () => {
    const doc = shelves(9, 200, 70)
    const best = clearestView(doc, PICTURE_SIZE)!
    expect(readFrom(undefined, doc, PICTURE_SIZE)!.small.length).toBeGreaterThan(5)
    expect([best.look.round === 35 && best.look.up === 35, best.faults, best.partly, best.small]).toEqual([false, 0, 0, []])
  })

  it('are told of the usual view only where no plate stands a pixel or two away either, and of a camera that is known as it is', () => {
    const view = opened(loadSample('data-flows')!, null)!
    const { small, pose } = readFrom(undefined, view, PICTURE_SIZE)!
    const saved = readFrom({ id: 'v1', name: 'Saved', pose: pose! }, view, PICTURE_SIZE)!
    expect(small.map(({ node }) => node.id)).toEqual(['n_a01_gateway', 'n_a02_database', 'n_ta02_legend'])
    expect(saved.small.map(({ node }) => node.id)).toEqual(['n_a01_app', ...small.map(({ node }) => node.id)])
  })

  it('send no drawing of more than 200 shapes and connectors with nothing hidden to the other views', () => {
    expect(clearestView(shelves(15, 160, 260), PICTURE_SIZE)!.look).toMatchObject({ round: 35, up: 35 })
  })
})
