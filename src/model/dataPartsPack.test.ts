import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { fallbackTile } from '../art/tile'
import { wearsPictureOf } from '../art/wears'
import { readCopiedShape } from '../packs/copied'
import { copiedShapeId } from '../packs/id'
import type { ShapeLists } from '../packs/shape'
import { shippedPacks } from '../packs/shipped'
import { cameAfterEveryPack, ofAPackAfter } from '../testing/cameAfterAPack'
import { cloudMakers } from './cloudMakers'
import { conceptById, conceptLook, CONCEPTS, createDocument, createNode, KINDS, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { parseDocument, serializeDocument } from './validate'

/**
 * The ten shapes of the pack "Data parts" (builtin/data-parts): the parts of stored data. A Record is one entry of a
 * table or a store, a Key is what finds it and a Pointer names the record that counts now. A Column is one named value
 * of every record, an Index a second way to find records, a Schema says which columns a table has, a Query reads the
 * records that fit, an Expiry is when a record goes by itself, a Ledger is changes written one after another and a
 * Change stream is the changes of a table in the order they happened, for whoever follows them. The
 * ten have one colour and are told apart by outline and sign; each is smaller than a Table. Icon tiles draws each with a tile of its own,
 * and the other sets show the picture of the built-in shape it is most like. None takes part when a diagram runs.
 */
const FILL = '#b7a6f2'
const shape = (part: string, name: string, kind: string, width: number, sign: string, wears: string) => ({ id: `data-parts-${part}`, name, kind, width, sign, wears })
const SHAPES = [
  shape('record', 'Record', 'box', 130, 'custom:record', 'table'),
  shape('key', 'Key', 'roundedBox', 120, 'custom:key', 'secret'),
  shape('pointer', 'Pointer', 'hexagon', 130, 'custom:pointer', 'memory-index'),
  shape('column', 'Column', 'box', 110, 'custom:column', 'table'),
  shape('index', 'Index', 'parallelogram', 130, 'custom:index', 'memory-index'),
  shape('schema', 'Schema', 'roundedBox', 130, 'custom:schema', 'spec'),
  shape('query', 'Query', 'hexagon', 120, 'custom:query', 'filter'),
  shape('expiry', 'Expiry', 'ellipse', 110, 'custom:expiry', 'schedule'),
  shape('ledger', 'Ledger', 'box', 140, 'custom:ledger', 'audit-log'),
  shape('change-stream', 'Change stream', 'pipe', 140, 'custom:change-stream', 'event-stream'),
]
const IDS: readonly string[] = SHAPES.map((one) => one.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'data-parts')
const files = () => shippedPacks().find((taken) => taken.id === 'data-parts')?.shapes ?? []
const SIGNS = signs as Record<string, { glyph: string }>
/** The words that people type for each of the ten, beside its name. */
const FOUND_BY: Readonly<Record<string, readonly string[]>> = {
  'data-parts-record': ['item', 'row', 'entry'],
  'data-parts-key': ['key family', 'primary key', 'partition key', 'pk'],
  'data-parts-pointer': ['flag', 'marker', 'current'],
  'data-parts-column': ['attribute', 'field'],
  'data-parts-index': ['lookup'],
  'data-parts-schema': ['structure', 'definition'],
  'data-parts-query': ['sql', 'scan'],
  'data-parts-expiry': ['ttl', 'expires'],
  'data-parts-ledger': ['journal'],
  'data-parts-change-stream': ['cdc', 'changes', 'feed'],
}

describe('the shapes of the pack "Data parts"', () => {
  it('are the ten files of the pack, in its order: Record, Key, Pointer, Column, Index, Schema, Query, Expiry, Ledger, Change stream, each id beginning with the folder’s name', () => {
    expect(pack()?.name).toBe('Data parts')
    expect(files().map((file) => file.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('data-parts-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('come with a pack whose small file says its three sentences to the letter', () => {
    expect(pack()?.about).toBe('Parts of stored data as shapes: record, key, pointer, column, index, schema, query, expiry, ledger and change stream.')
    expect(pack()?.use).toBe('When a drawing shows what a table or a store holds, how a record is found, read and changed, and when it goes. For the store itself, see Table in Architecture.')
    expect(pack()?.together).toBe('A Table holds Records in Columns, as its Schema says. A Key or an Index finds one Record, a Query reads many. An Expiry says when one goes, a Ledger keeps each change, a Change stream hands it on and a Pointer names the one that counts now.')
  })

  it('come in a pack that stays off the left bar and is no cloud maker’s: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('data-parts')
  })

  it('stand last in Architecture but for the packs that came later, the services of a cloud maker left out, each under its name, which is its label, with its outline and the colour of the pack, and smaller than a Table', () => {
    for (const { id, name, kind, width } of SHAPES) expect(concept(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind, style: { fill: FILL }, size: { width, depth: 60 } })
    const cameLater = ofAPackAfter('data-parts')
    expect(CONCEPTS.filter((spec) => spec.group === 'Architecture' && !cameLater(spec.id) && !cameAfterEveryPack(spec.id) && !cloudMakers().some((maker) => maker.shapes.some((one) => one.id === spec.id))).map((spec) => spec.id).slice(-IDS.length)).toEqual(IDS)
    const table = { ...KINDS[concept('table').kind].size, ...concept('table').size }
    for (const { id } of SHAPES) {
      const size = { ...KINDS[concept(id).kind].size, ...concept(id).size }
      expect([size.width < table.width, size.depth < table.depth], id).toEqual([true, true])
    }
  })

  it('say in their files a run of the role none; none says a sign, a likeness, a plain outline or a label', () => {
    for (const file of files()) {
      const said = JSON.parse(file.text) as Record<string, unknown>
      expect(said.run, file.id).toEqual({ role: 'none' })
      expect(Object.keys(said).filter((key) => ['like', 'glyph', 'plain', 'label', 'sim', 'aws'].includes(key)), file.id).toEqual([])
    }
  })

  it('are given no work by a run, as a Boundary is given none', () => {
    const drawing = createDocument()
    const runOf = (id: string) => resolveNodeFactory(drawing, createNode({ concept: id, layerId: drawing.layers[0].id }))
    for (const id of IDS) expect(runOf(id), id).toEqual(runOf('boundary'))
  })

  it('say each everyday word in the hint or in the words of the file, and no word of the hint a second time in the words', () => {
    for (const id of IDS) {
      const hint = concept(id).hint.toLowerCase().split(/[^a-z0-9]+/)
      const words = (concept(id).words ?? '').split(' ').filter((word) => word !== '')
      const said = [...concept(id).name.toLowerCase().split(' '), ...hint, ...words]
      expect(FOUND_BY[id].flatMap((typed) => typed.split(' ')).filter((word) => !said.includes(word)), id).toEqual([])
      expect(words.filter((word) => hint.includes(word)), id).toEqual([])
    }
  })

  it('are found by an agent that asks the catalogue: Key and Pointer first by their whole names, Record right behind a recording, which was there before it', () => {
    expect(findConcepts('key')[0].id).toBe('data-parts-key')
    expect(findConcepts('pointer')[0].id).toBe('data-parts-pointer')
    expect(findConcepts('record').slice(0, 2).map((one) => one.id)).toEqual(['mdf-recording', 'data-parts-record'])
    expect(findConcepts('key family')[0].id).toBe('data-parts-key')
  })

  it('are found by an agent that asks the catalogue for a later name: Column, Schema, Expiry and Ledger first, Index right behind a Memory index and Query right behind a Query engine, which were there before them', () => {
    for (const name of ['column', 'schema', 'expiry', 'ledger']) expect(findConcepts(name)[0].id, name).toBe(`data-parts-${name}`)
    expect(findConcepts('index').slice(0, 2).map((one) => one.id)).toEqual(['memory-index', 'data-parts-index'])
    expect(findConcepts('query').slice(0, 2).map((one) => one.id)).toEqual(['query-engine', 'data-parts-query'])
  })

  it('are found by an agent that asks the catalogue for “change stream”: a Change stream first and an Event stream right behind, which answered first before it; an Event stream answers first still for “stream” and “cdc”, a Change stream right behind', () => {
    expect(findConcepts('change stream').slice(0, 2).map((one) => one.id)).toEqual(['data-parts-change-stream', 'event-stream'])
    for (const typed of ['stream', 'cdc']) expect(findConcepts(typed).slice(0, 2).map((one) => one.id), typed).toEqual(['event-stream', 'data-parts-change-stream'])
    expect(['change', 'changes', 'feed'].map((typed) => findConcepts(typed)[0].id)).toEqual(['file-change', 'reviewer', 'event-stream'])
  })

  it('are listed for an agent that asks the catalogue for an everyday word of theirs', () => {
    for (const id of IDS) for (const typed of FOUND_BY[id]) expect(findConcepts(typed).map((one) => one.id), typed).toContain(id)
  })

  it('answer an agent first for 23 words of their names, hints and everyday words and for no other: a part of AWS stands right behind for “family” and a service of Cloudflare for “finds”', () => {
    const said = new Set(IDS.flatMap((id) => `${concept(id).name} ${concept(id).hint} ${concept(id).words ?? ''}`.toLowerCase().split(/[^a-z0-9]+/)).filter((word) => word !== ''))
    expect([...said].filter((word) => IDS.includes(findConcepts(word)[0]?.id)).sort()).toEqual(['altered', 'attribute', 'beside', 'column', 'current', 'deleting', 'expires', 'expiry', 'family', 'finds', 'journal', 'key', 'ledger', 'lookup', 'marker', 'never', 'nobody', 'partition', 'pk', 'pointer', 'primary', 'schema', 'ttl'])
    expect([findConcepts('family')[1].id, findConcepts('finds')[1].id]).toEqual(['aws-outposts-family', 'cloudflare-vectorize'])
  })

  it('leave the first answer of the catalogue as it was for the words that an agent or a script asked before they came', () => {
    const first = (typed: string) => findConcepts(typed)[0]?.id
    expect(['item', 'row', 'flag', 'index', 'table', 'data', 'store', 'document', 'version'].map(first)).toEqual([
      'task-item', 'cloudflare-browser-isolation', 'feature-flag', first('index'), 'table', 'database', 'threat-data-store', 'spec', 'skill-registry',
    ])
    expect(IDS).not.toContain(first('entry'))
    expect(IDS).not.toContain(first('index'))
  })

  it('are put on a drawing by an agent that names one: by its id, and by its name in any capitals', () => {
    for (const { id, name } of SHAPES) {
      for (const written of [id, name, name.toLowerCase()]) {
        const drawn = applyOps(createDocument('Named'), [{ op: 'addShape', concept: written }])
        expect(Object.values(drawn.doc.nodes).map((node) => node.concept), written).toEqual([id])
      }
    }
  })

  it('are saved in a drawing and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('What a table holds'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(drawn.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof drawn.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill }))
    expect(shapes(opened.doc)).toEqual(shapes(drawn.doc))
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(SHAPES.map((one) => one.name))
  })
})

describe('what was there before the pack "Data parts"', () => {
  /** The lists that a pack of a person is read with here: the outlines and the families of the app. */
  const LISTS: ShapeLists<string, string> = {
    kinds: Object.keys(KINDS),
    groups: ['Architecture'],
    hasGlyph: () => false,
    shipped: () => undefined,
  }

  it('reads a shape of a pack of a person that bears the name of one of the ten as before, and keeps it under the id of its own pack, a folder named data-parts too', () => {
    for (const [file, name] of SHAPES.map((one) => [one.id.replace('data-parts-', ''), one.name])) {
      const read = readCopiedShape(file, JSON.stringify({ name, hint: 'A part of a made-up ledger', group: 'Architecture', kind: 'box' }), LISTS)
      expect(read, name).toMatchObject({ ok: true, shape: { id: file, name } })
      for (const folder of ['orchard-ledger', 'data-parts']) {
        const id = copiedShapeId(folder, file)
        expect(id, `${folder} ${file}`).toBe(`x-${folder}.${file}`)
        expect(conceptById(id!), id!).toBeUndefined()
      }
    }
  })

  it('opens a drawing that holds the parts of a table of AWS with the same shapes', () => {
    const parts = ['aws-res-dynamodb-item', 'aws-res-dynamodb-attribute', 'aws-res-dynamodb-global-secondary-index', 'aws-res-dynamodb-table']
    const drawn = applyOps(createDocument('Orders of a made-up shop'), parts.map((id) => ({ op: 'addShape', concept: id })))
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    expect(Object.values(opened.doc.nodes).map((node) => node.concept)).toEqual(parts)
  })

  it('opens a drawing that holds the older shapes that the seven later ones are most like with the same shapes, and nothing mended', () => {
    const older = ['memory-index', 'query-engine', 'table', 'event-stream', 'audit-log', 'data-catalog', 'schedule']
    const drawn = applyOps(createDocument('Stock of a made-up bakery'), older.map((id) => ({ op: 'addShape', concept: id })))
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    expect(Object.values(opened.doc.nodes).map((node) => node.concept)).toEqual(older)
  })
})

describe('how a shape of the pack "Data parts" is drawn', () => {
  const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')

  it('is a tile of its own in Icon tiles, in the colour of the pack, and no two of the ten are alike', () => {
    for (const { id } of SHAPES) {
      expect(conceptLook(concept(id), 'tiles'), id).toMatchObject({ kind: 'art', art: `tiles/${id}` })
      expect(packArtwork(`tiles/${id}`)?.bodyFill, id).toBe(FILL)
    }
    expect(new Set(SHAPES.map(({ id }) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(SHAPES.length)
  })

  it('is no tile of a Table, a Database, a Secret, a Feature flag, a Result, a Memory index, a Data catalog, a Query engine, a Schedule, a Timer, an Audit log or an Event stream', () => {
    const theirs = ['table', 'database', 'secret', 'feature-flag', 'result', 'memory-index', 'data-catalog', 'query-engine', 'schedule', 'programs-timer', 'audit-log', 'event-stream'].map((id) => JSON.stringify(packArtwork(`tiles/${id}`)))
    for (const { id } of SHAPES) expect(theirs, id).not.toContain(JSON.stringify(packArtwork(`tiles/${id}`)))
  })

  it('is the tile that the app’s own tile maker draws with the sign of its row in the table of signs, and the tile shows that sign', () => {
    for (const { id, sign } of SHAPES) {
      expect(SIGNS[id]?.glyph, id).toBe(sign)
      const made = fallbackTile({ ...concept(id), glyph: sign })
      expect(made, id).toContain('data-role="mark"')
      expect(packArtwork(`tiles/${id}`), id).toEqual(parseArtwork(made as string).artwork)
    }
  })

  it('wears, in each of the other sets, that set’s picture of the built-in shape it is most like', () => {
    expect(others).toHaveLength(7)
    for (const { id, wears } of SHAPES) {
      expect(wearsPictureOf(id), id).toBe(wears)
      for (const set of others) {
        expect(conceptLook(concept(id), set).art, `${id} in ${set}`).toBe(`${set}/${id}`)
        expect(packArtwork(`${set}/${id}`), `${id} in ${set}`).toEqual(packArtwork(`${set}/${wears}`))
      }
    }
  })

  it('is its outline in its colour in Classic shapes', () => {
    for (const { id, kind } of SHAPES) {
      const look = conceptLook(concept(id), 'classic')
      expect({ kind: look.kind, art: look.art, fill: look.style.fill }, id).toEqual({ kind, art: undefined, fill: FILL })
    }
  })

  it('has a sign that no other of the ten has, and no other shape of Architecture, a cloud maker’s service that stands there counted', () => {
    const mine = SHAPES.map((one) => one.sign)
    expect(new Set(mine).size).toBe(SHAPES.length)
    const neighbours = CONCEPTS.filter((spec) => spec.group === 'Architecture' && !IDS.includes(spec.id))
    expect(neighbours.filter((spec) => mine.includes(SIGNS[spec.id]?.glyph) || (spec.glyph !== undefined && mine.includes(spec.glyph))).map((spec) => spec.id)).toEqual([])
  })
})
