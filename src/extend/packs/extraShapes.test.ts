// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runScenario } from '../../api/factory'
import { applyOps } from '../../api/ops'
import type { Op } from '../../api/ops'
import { parseArtwork } from '../../art'
import { importSvgArtwork } from '../../art/importSvg'
import { createDocument } from '../../model/defaults'
import { readCopiedShape } from '../../packs/copied'
import { canNameShapes, copiedShapeId } from '../../packs/id'
import { shippedPacks } from '../../packs/shipped'
import { layCopiedShapes } from '../../ui/myShapes/copiedShapes'
import type { ShapeRoads } from '../../ui/myShapes/copiedShapes'
import type { PackList } from './client'
import { COPIED_SHAPE_LISTS } from './lists'
import { PACK_FILE, readManifest, SERVED_KINDS } from './manifest'
import { readPackPath } from './packPath'

/**
 * The packs of extra shapes (examples/extra-shapes): every folder there is one pack, and each is held by the
 * readers that the app reads a copied pack with. A new folder is held by these rows with no new line.
 */
const ROOT = resolve(import.meta.dirname, '../../../examples/extra-shapes')
/** The one web address that a picture must hold: the namespace on its root, which makes the file an SVG. */
const SVG_NAMESPACE = 'xmlns="http://www.w3.org/2000/svg"'
const WEB_ADDRESS = /[a-z][a-z0-9+.-]*:\/\/|www\./i
/** The page of a pack, written by `pack check --page`: the one file at a pack's top, beside the small file, that the app does not read. */
const PACK_PAGE = 'README.md'

interface PackOnDisk {
  id: string
  /** Every file of the folder by its path from the folder, with forward slashes, and its text. */
  files: Map<string, string>
}

function filesUnder(folder: string, from = ''): [string, string][] {
  return readdirSync(resolve(folder, from), { withFileTypes: true }).flatMap((entry) => {
    const path = from === '' ? entry.name : `${from}/${entry.name}`
    return entry.isDirectory() ? filesUnder(folder, path) : [[path, readFileSync(resolve(folder, path), 'utf8')] as [string, string]]
  })
}

const PACKS: PackOnDisk[] = readdirSync(ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => ({ id: entry.name, files: new Map(filesUnder(resolve(ROOT, entry.name))) }))

/** Each file of every pack that the app's reader of paths takes as `kind`, as "<pack>/<path>" with the name the reader gives it and its text. */
function filesOf(kind: 'shape' | 'shapePicture' | 'icon'): { pack: PackOnDisk; where: string; name: string; text: string }[] {
  return PACKS.flatMap((pack) =>
    [...pack.files].flatMap(([path, text]) => {
      const read = readPackPath(path)
      return 'kind' in read && read.kind === kind ? [{ pack, where: `${pack.id}/${path}`, name: read.name, text }] : []
    }),
  )
}

/** Every shape of every pack as the reader of a copied pack reads its file, with the picture beside it where it has one. */
function shapesRead() {
  return filesOf('shape').map(({ pack, where, name, text }) => ({ where, said: JSON.parse(text) as Record<string, unknown>, read: readCopiedShape(name, text, COPIED_SHAPE_LISTS), picture: pack.files.get(`shapes/${name}.svg`) }))
}

const manifestOf = (pack: PackOnDisk) => readManifest(pack.files.get(PACK_FILE) ?? '', SERVED_KINDS)

describe('the packs of extra shapes (examples/extra-shapes)', () => {
  it('every small file says superglass-pack and is taken whole, nothing left', () => {
    expect(PACKS.length).toBeGreaterThan(0)
    for (const pack of PACKS) {
      expect(JSON.parse(pack.files.get(PACK_FILE) ?? '{}'), pack.id).toMatchObject({ format: 'superglass-pack' })
      expect(manifestOf(pack), pack.id).toMatchObject({ ok: true, said: { left: [] } })
    }
    const notOfAPack = PACKS.flatMap((pack) =>
      [...pack.files.keys()].filter((path) => {
        if (path === PACK_PAGE) return false
        const read = readPackPath(path)
        return 'left' in read || read.kind === 'loosePicture' || (read.kind === 'shapePicture' && !pack.files.has(`shapes/${read.name}.json`))
      }).map((path) => `${pack.id}/${path}`),
    )
    expect(notOfAPack).toEqual([])
  })

  it("every shape's file is taken by the reader of a copied pack", () => {
    const shapes = shapesRead()
    expect(shapes.length).toBeGreaterThan(0)
    expect(shapes.filter(({ read }) => !read.ok || read.left.length > 0).map(({ where, read }) => ({ where, read }))).toEqual([])
  })

  it("every picture is in the app's own form: the importer says nothing", async () => {
    for (const { where, text } of [...filesOf('shapePicture'), ...filesOf('icon')]) {
      expect(parseArtwork(text).problems, where).toEqual([])
      const drawn = await importSvgArtwork(text)
      expect(drawn?.problems, where).toEqual([])
      expect(drawn?.svg, where).toContain('<svg')
    }
  })

  it("a shape with a picture says the picture's size and its body's colour in its file", () => {
    const differing = shapesRead().flatMap(({ where, read, picture }) => {
      const artwork = picture === undefined ? null : parseArtwork(picture).artwork
      if (!artwork || !read.ok) return []
      const drawn = { size: { width: artwork.width, depth: artwork.depth, height: artwork.height }, fill: artwork.bodyFill }
      const said = { size: read.shape.size, fill: read.shape.style?.fill }
      return JSON.stringify(said) === JSON.stringify(drawn) ? [] : [{ where, said, drawn }]
    })
    expect(differing).toEqual([])
  })

  it('no zone has a picture', () => {
    expect(shapesRead().filter(({ read, picture }) => read.ok && read.shape.kind === 'zone' && picture !== undefined).map(({ where }) => where)).toEqual([])
  })

  it('every sample names a shape of its pack', () => {
    const unknown = PACKS.flatMap((pack) => {
      const read = manifestOf(pack)
      const samples = read.ok ? (read.said.samples ?? []) : []
      return samples.filter((id) => !pack.files.has(`shapes/${id}.json`)).map((id) => `${pack.id}: ${id}`)
    })
    expect(unknown).toEqual([])
  })

  it('no file holds a character above 126 or a web address', () => {
    const holding = PACKS.flatMap((pack) =>
      [...pack.files].flatMap(([path, text]) => {
        // A picture's root names the namespace of SVG, once: that one address is taken out before the file is looked through.
        const looked = path.endsWith('.svg') ? text.replace(SVG_NAMESPACE, '') : text
        const above = [...text].some((character) => character.charCodeAt(0) > 126)
        return above || WEB_ADDRESS.test(looked) ? [`${pack.id}/${path}`] : []
      }),
    )
    expect(holding).toEqual([])
  })

  it("a folder's name can name shapes and is no folder of builtin/", () => {
    const builtin = shippedPacks().map((pack) => pack.id)
    expect(PACKS.map((pack) => pack.id).filter((id) => !canNameShapes(id) || builtin.includes(id))).toEqual([])
  })

  it('every run a shape says is taken whole', () => {
    const cut = shapesRead().flatMap(({ where, said, read }) => {
      const taken = read.ok ? { run: read.shape.run, sim: read.shape.sim } : {}
      return JSON.stringify(taken) === JSON.stringify({ run: said.run, sim: said.sim }) ? [] : [{ where, said: { run: said.run, sim: said.sim }, taken }]
    })
    expect(cut).toEqual([])
  })

  it("every shape is found by its pack's folder name: its words begin with it", () => {
    expect(shapesRead().filter(({ where, said }) => !String(said.words).startsWith(`${where.split('/')[0]} `)).map(({ where }) => where)).toEqual([])
  })
})

/** One shape of a pack as the reader of a copied pack takes it, with its picture where it has one. */
function shapeOf(pack: string, id: string) {
  const one = shapesRead().find(({ where }) => where === `${pack}/shapes/${id}.json`)
  return { picture: one?.picture, taken: one?.read.ok ? one.read.shape : undefined }
}

/** A frame that holds lines of text: a zone with no picture, so that a text laid inside is selected on its own and moves with it. */
function holdsLines(pack: string, frame: string, line: string): void {
  expect({ kind: shapeOf(pack, frame).taken?.kind, picture: shapeOf(pack, frame).picture }, frame).toEqual({ kind: 'zone', picture: undefined })
  expect(shapeOf(pack, line).taken?.kind).toBe('text')
}

describe('the Entity relationship pack (examples/extra-shapes/er)', () => {
  it('a table holds its columns: it is a zone with no picture, and a column is a text', () => {
    holdsLines('er', 'table', 'column')
  })
})

describe('the UML pack (examples/extra-shapes/uml)', () => {
  const shape = (id: string) => shapeOf('uml', id)

  it('a class and an interface hold their members: each is a zone with no picture, and a member is a text', () => {
    for (const frame of ['class', 'interface']) holdsLines('uml', frame, 'member')
  })

  it("a lifeline's name stands in its head, and its dashes are one path", () => {
    const { artwork } = parseArtwork(shape('lifeline').picture ?? '')
    expect(artwork?.label).toBe('face')
    expect(artwork?.elements.map(({ tag, role }) => ({ tag, role }))).toEqual([{ tag: 'rect', role: 'body' }, { tag: 'path', role: 'detail' }])
    expect(artwork?.elements[1].geometry.d.match(/M/g)?.length).toBeGreaterThan(1)
  })

  it('a state is also found by the words action, activity and step', () => {
    expect(shape('state').taken?.words?.split(' ')).toEqual(expect.arrayContaining(['action', 'activity', 'step']))
  })
})

/** The folder of packs as the server lists it to the page: the packs handed, each with the shapes that its files bring. */
function listed(...packs: PackOnDisk[]): PackList {
  const shapesOfPack = (pack: PackOnDisk) => filesOf('shape').filter((file) => file.pack === pack).map(({ name }) => name)
  return { folder: ROOT, packs: packs.map((pack) => ({ id: pack.id, name: pack.id, byHand: true, icons: [], shapes: shapesOfPack(pack), mark: 'as on disk', left: [], faults: [] })), left: [], unread: null }
}

/** The two roads by which the page lays the shapes of a pack, with the files on disk in place of the server. */
function roadsTo(pack: PackOnDisk): ShapeRoads {
  const picture = (id: string) => pack.files.get(`shapes/${id}.svg`) ?? null
  return { ask: async (_, ids) => ids.map((id) => ({ id, text: pack.files.get(`shapes/${id}.json`) ?? '', picture: picture(id) !== null, svg: picture(id) })), picture: importSvgArtwork }
}

describe('the BPMN pack (examples/extra-shapes/bpmn)', () => {
  const pack = PACKS.find(({ id }) => id === 'bpmn') as PackOnDisk

  it('a start event is a source and an end event makes a result', () => {
    expect(shapeOf('bpmn', 'start-event').taken).toMatchObject({ run: { role: 'source' }, sim: { role: 'source' } })
    expect(shapeOf('bpmn', 'end-event').taken?.run).toMatchObject({ makes: 'result' })
  })

  it('a start event, a task, an exclusive gateway and two end events run: work leaves by both ends', async () => {
    const shapes = [['start', 'start-event'], ['task', 'task'], ['gateway', 'exclusive-gateway'], ['one', 'end-event'], ['other', 'end-event']]
    const arrows = [['start', 'task'], ['task', 'gateway'], ['gateway', 'one'], ['gateway', 'other']]
    const ops: Op[] = [...shapes.map(([id, file]): Op => ({ op: 'addShape', id, concept: copiedShapeId(pack.id, file) ?? undefined })), ...arrows.map(([from, to]): Op => ({ op: 'connect', from, to }))]
    await layCopiedShapes(listed(pack), roadsTo(pack))
    try {
      // No number is set: the run is what the five files say, over the working day that the app runs a drawing for.
      const { totals, stations } = runScenario(applyOps(createDocument('A process'), ops).doc, {}, '2026-01-01T00:00:00.000Z')
      expect(totals.started).toBeGreaterThan(0)
      expect(stations.one.finished).toBeGreaterThan(0)
      expect(stations.other.finished).toBeGreaterThan(0)
      expect(stations.one.finished + stations.other.finished).toBe(totals.done)
    } finally {
      // What this row laid into the model is taken out again: no other row sees a pack.
      await layCopiedShapes(listed(), roadsTo(pack))
    }
  })
})

describe('the Kitchen line pack (examples/extra-shapes/kitchen)', () => {
  const pack = PACKS.find(({ id }) => id === 'kitchen') as PackOnDisk

  it('an order ticket is a source, a table makes a result, and the pass sends a plate on or back', () => {
    expect(shapeOf('kitchen', 'order-ticket').taken).toMatchObject({ run: { role: 'source' }, sim: { role: 'source' } })
    expect(shapeOf('kitchen', 'table').taken?.run).toMatchObject({ makes: 'result' })
    expect(Object.keys(shapeOf('kitchen', 'pass').taken?.run?.outcomes ?? {})).toEqual(['sent', 'sent back'])
  })

  it('an order ticket, a prep board, a stove, an oven, a grill, a pass and a table run: plates reach the table, and the report names a stove, an oven or a grill as the place where work waits', async () => {
    const stations = ['stove', 'oven', 'grill']
    const shapes = ['order-ticket', 'prep', ...stations, 'pass', 'table']
    const arrows = [['order-ticket', 'prep'], ...stations.flatMap((station) => [['prep', station], [station, 'pass']]), ['pass', 'table']]
    const ops: Op[] = [...shapes.map((id): Op => ({ op: 'addShape', id, concept: copiedShapeId(pack.id, id) ?? undefined })), ...arrows.map(([from, to]): Op => ({ op: 'connect', from, to }))]
    await layCopiedShapes(listed(pack), roadsTo(pack))
    try {
      // No number is set and no arrow says a word: the run is what the seven files say, over the working day that the app runs a drawing for.
      const { totals, stations: ran, problems } = runScenario(applyOps(createDocument('A kitchen'), ops).doc, {}, '2026-01-01T00:00:00.000Z')
      expect(totals.started).toBeGreaterThan(0)
      expect(ran.table.finished).toBeGreaterThan(0)
      // Every plate that the pass lets go arrives at the table, whichever of its two outcomes it had, and the report asks for no fix.
      expect({ atTheTable: ran.table.arrived, done: totals.done, problems }).toEqual({ atTheTable: ran.pass.finished, done: ran.table.finished, problems: [] })
      expect(stations).toContain(totals.bottleneck)
    } finally {
      // What this row laid into the model is taken out again: no other row sees a pack.
      await layCopiedShapes(listed(), roadsTo(pack))
    }
  })
})
