import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, CameraPose, NodeItem } from '../model/types'
import { poseOf, USUAL } from './pictureEye'
import { titlesBehind, titlesBehindSaid } from './titlesBehind'

const STAGE = { width: 1600, height: 1000 }

type Made = Partial<NodeItem> & { at: [number, number]; high?: number }

/** A bakery of one zone with an oven in its north-west corner, before the title from the usual side, and a till further on. */
function bakery(oven: Partial<Made> = {}, more: Record<string, Made> = {}): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  const lay = (id: string, { at: [x, z], high, size, ...rest }: Made): void => {
    doc.nodes[id] = createNode({ id, layerId, x, z, ...rest, size: size ?? { width: 120, depth: 80, height: high ?? 44 } })
  }
  lay('bakers', { kind: 'zone', label: 'Night bakers', at: [0, 0], size: { width: 640, depth: 360, height: 2 } })
  lay('oven', { label: '', at: [-210, -90], high: 30, ...oven })
  lay('till', { label: 'Till', at: [180, 60] })
  for (const [id, made] of Object.entries(more)) lay(id, made)
  return doc
}

/** The usual camera with the whole zone in its picture. */
function camera(up = USUAL.up): CameraPose {
  const places = [-340, 340].flatMap((x) => [-200, 200].flatMap((z) => [0, 90].map((y) => ({ x, y, z }))))
  return poseOf({ ...USUAL, up }, places, STAGE)
}

/** That camera so many units lower: the title is that much nearer the top of the picture. */
function lowered(by: number): CameraPose {
  const { position: [x, y, z], target: [east, up, south], ...lens } = camera()
  return { ...lens, position: [x, y - by, z], target: [east, up - by, south] }
}

const seen = (doc: ArchDocument, { shapes = ['oven', 'till'], pose = camera(), times = 1 } = {}) => titlesBehind(doc, shapes, pose, STAGE, times).map(({ zone, standsClear }) => [zone.id, standsClear])

describe('the titles of zones that a 3D picture of some shapes hides', () => {
  it('finds the title that lies behind a shape, and that it is seen once it faces the camera', () => {
    expect(seen(bakery())).toEqual([['bakers', true]])
  })

  it('finds none where no shape stands before the title, where it faces the camera, and where no zone holds the shapes', () => {
    expect(seen(bakery({ at: [-60, 90] }))).toEqual([])
    const facing = bakery()
    facing.settings.labelMode = 'billboard'
    expect(seen(facing)).toEqual([])
    expect(seen(bakery(), { shapes: [] })).toEqual([])
    expect(seen(bakery({}, { shed: { label: 'Shed', at: [900, 0] } }), { shapes: ['shed'] })).toEqual([])
  })

  it('does not count on the title that faces the camera where the shape is too tall for it or has its own name there, where it is too small and where the picture may cut it', () => {
    expect(seen(bakery({ high: 160 }))).toEqual([['bakers', false]])
    expect(seen(bakery({ label: 'Oven' }))).toEqual([['bakers', false]])
    expect(seen(bakery(), { times: 0.2 })).toEqual([['bakers', false]])
    expect(seen(bakery(), { pose: lowered(100) })).toEqual([['bakers', false]])
  })

  it('tells the titles of a zone and of the zone round it', () => {
    const doc = bakery({}, {
      house: { kind: 'zone', label: 'Bread house', at: [-10, -20], size: { width: 700, depth: 440, height: 2 } },
      silo: { label: 'Flour silo', at: [-285, -185] },
    })
    expect(seen(doc, { shapes: ['oven'] }).map(([id]) => id)).toEqual(['bakers', 'house'])
  })

  it('leaves out a shape of another layer, a title that the picture cuts and a view so low that the names stand up', () => {
    const doc = bakery({ at: [-60, 90] })
    doc.layers.push({ ...doc.layers[0], id: 'loft', name: 'Loft' })
    doc.nodes.oven = { ...bakery().nodes.oven, layerId: 'loft' }
    expect(seen(doc, { shapes: ['till'] })).toEqual([])
    expect(seen(bakery(), { pose: lowered(160) })).toEqual([])
    expect(seen(bakery(), { pose: camera(12) })).toEqual([])
  })
})

describe('what is said of them', () => {
  const zone = (label: string): NodeItem => createNode({ id: label.toLowerCase(), kind: 'zone', label, layerId: 'l1', x: 0, z: 0 })
  const behind = (label: string, standsClear = true, inPart = false) => ({ zone: zone(label), standsClear, inPart })

  it('names the option where it shows the title, and nothing where it does not', () => {
    expect(titlesBehindSaid([])).toBeNull()
    expect(titlesBehindSaid([behind('Night bakers')])).toBe('The title of 1 zone is hidden in this picture by the shapes before it: "Night bakers". "options.labelMode": "billboard" shows it.')
    expect(titlesBehindSaid([behind('Night bakers', false, true)])).toBe('The title of 1 zone is partly hidden in this picture by the shapes before it: "Night bakers".')
  })

  it('is said in docs/api.md as it is said under a picture', () => {
    expect(readFileSync('docs/api.md', 'utf8')).toContain(`\`${titlesBehindSaid([behind('Payments team')])}\``)
  })

  it('names the titles that the option shows where it does not show them all', () => {
    expect(titlesBehindSaid([behind('Bakers'), behind('Millers')])).toBe('The titles of 2 zones are hidden in this picture by the shapes before them: "Bakers", "Millers". "options.labelMode": "billboard" shows them.')
    expect(titlesBehindSaid([behind('Bakers'), behind('Millers', false)])).toBe('The titles of 2 zones are hidden in this picture by the shapes before them: "Bakers", "Millers". "options.labelMode": "billboard" shows "Bakers".')
  })
})
