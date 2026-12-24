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
import { cloudMakers } from './cloudMakers'
import { conceptById, conceptLook, CONCEPTS, createDocument, createNode, KINDS, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { parseDocument, serializeDocument } from './validate'

/**
 * The three shapes of the pack "Data parts" (builtin/data-parts): the parts of stored data. A Record is one entry of a
 * table or a store, a Key is what finds it and a Pointer names the record that counts now. The three have one colour
 * and are told apart by outline and sign; each is smaller than a Table. Icon tiles draws each with a tile of its own,
 * and the other sets show the picture of the built-in shape it is most like. None takes part when a diagram runs.
 */
const FILL = '#b7a6f2'
const shape = (part: string, name: string, kind: string, width: number, sign: string, wears: string) => ({ id: `data-parts-${part}`, name, kind, width, sign, wears })
const SHAPES = [
  shape('record', 'Record', 'box', 130, 'custom:record', 'table'),
  shape('key', 'Key', 'roundedBox', 120, 'custom:key', 'secret'),
  shape('pointer', 'Pointer', 'hexagon', 130, 'custom:pointer', 'memory-index'),
]
const IDS: readonly string[] = SHAPES.map((one) => one.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'data-parts')
const files = () => shippedPacks().find((taken) => taken.id === 'data-parts')?.shapes ?? []
const SIGNS = signs as Record<string, { glyph: string }>
/** The words that people type for each of the three, beside its name. */
const FOUND_BY: Readonly<Record<string, readonly string[]>> = {
  'data-parts-record': ['item', 'row', 'entry'],
  'data-parts-key': ['key family', 'primary key', 'partition key', 'pk'],
  'data-parts-pointer': ['flag', 'marker', 'current'],
}

describe('the shapes of the pack "Data parts"', () => {
  it('are the three files of the pack, in its order: Record, Key, Pointer, each id beginning with the folder’s name', () => {
    expect(pack()?.name).toBe('Data parts')
    expect(files().map((file) => file.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('data-parts-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('come with a pack whose small file says its three sentences to the letter', () => {
    expect(pack()?.about).toBe('The parts of stored data as shapes: a record, the key that finds it and a pointer to the record that counts now.')
    expect(pack()?.use).toBe('When a drawing shows what a table or a store holds and how one record is found. For the store itself, see Database and Table in Architecture.')
    expect(pack()?.together).toBe('A Table or a Database of Architecture holds Records. A Key finds one Record. A Pointer names the Record that counts now, such as the current version.')
  })

  it('come in a pack that stays off the left bar and is no cloud maker’s: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('data-parts')
  })

  it('stand last in Architecture, each under its name, which is its label, with its outline and the colour of the pack, and smaller than a Table', () => {
    for (const { id, name, kind, width } of SHAPES) expect(concept(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind, style: { fill: FILL }, size: { width, depth: 60 } })
    expect(CONCEPTS.filter((spec) => spec.group === 'Architecture').map((spec) => spec.id).slice(-IDS.length)).toEqual(IDS)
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

  it('are listed for an agent that asks the catalogue for an everyday word of theirs', () => {
    for (const id of IDS) for (const typed of FOUND_BY[id]) expect(findConcepts(typed).map((one) => one.id), typed).toContain(id)
  })

  it('answer an agent first for nine words of their names, hints and everyday words and for no other: a part of AWS stands right behind for “family” and a service of Cloudflare for “finds”', () => {
    const said = new Set(IDS.flatMap((id) => `${concept(id).name} ${concept(id).hint} ${concept(id).words ?? ''}`.toLowerCase().split(/[^a-z0-9]+/)).filter((word) => word !== ''))
    expect([...said].filter((word) => IDS.includes(findConcepts(word)[0]?.id)).sort()).toEqual(['current', 'family', 'finds', 'key', 'marker', 'partition', 'pk', 'pointer', 'primary'])
    expect([findConcepts('family')[1].id, findConcepts('finds')[1].id]).toEqual(['aws-outposts-family', 'cloudflare-vectorize'])
  })

  it('leave the first answer of the catalogue as it was for the words that an agent or a script asked before they came', () => {
    const first = (typed: string) => findConcepts(typed)[0]?.id
    expect(['item', 'row', 'entry', 'flag', 'index', 'table', 'data', 'store', 'document', 'version'].map(first)).toEqual([
      'task-item', 'cloudflare-browser-isolation', 'edelbyte-lake-table', 'feature-flag', first('index'), 'table', 'database', 'threat-data-store', 'file-change', 'skill-registry',
    ])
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

  it('reads a shape named Record, Key or Pointer of a pack of a person as before, and keeps it under the id of its own pack, a folder named data-parts too', () => {
    for (const [file, name] of [['record', 'Record'], ['key', 'Key'], ['pointer', 'Pointer']]) {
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
})

describe('how a shape of the pack "Data parts" is drawn', () => {
  const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')

  it('is a tile of its own in Icon tiles, in the colour of the pack, and no two of the three are alike', () => {
    for (const { id } of SHAPES) {
      expect(conceptLook(concept(id), 'tiles'), id).toMatchObject({ kind: 'art', art: `tiles/${id}` })
      expect(packArtwork(`tiles/${id}`)?.bodyFill, id).toBe(FILL)
    }
    expect(new Set(SHAPES.map(({ id }) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(SHAPES.length)
  })

  it('is no tile of a Table, a Database, a Secret, a Feature flag, a Result or a Memory index', () => {
    const theirs = ['table', 'database', 'secret', 'feature-flag', 'result', 'memory-index'].map((id) => JSON.stringify(packArtwork(`tiles/${id}`)))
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

  it('has a sign that no other of the three has, and no other shape of Architecture, a cloud maker’s service that stands there counted', () => {
    const mine = SHAPES.map((one) => one.sign)
    expect(new Set(mine).size).toBe(SHAPES.length)
    const neighbours = CONCEPTS.filter((spec) => spec.group === 'Architecture' && !IDS.includes(spec.id))
    expect(neighbours.filter((spec) => mine.includes(SIGNS[spec.id]?.glyph) || (spec.glyph !== undefined && mine.includes(spec.glyph))).map((spec) => spec.id)).toEqual([])
  })
})
