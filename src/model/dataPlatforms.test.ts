import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { fallbackTile } from '../art/tile'
import { wearsPictureOf } from '../art/wears'
import { shippedPacks } from '../packs/shipped'
import { flatPixels, lineWidth, nameBlock, namePlaces, readableSize } from '../scene/names/nameRules'
import { faceLabelBox, standingSize } from '../scene/nodes/labelLayout'
import { displayText, wrapLines } from '../scene/nodes/labelText'
import { fitScale, fontVariant } from '../scene/nodes/textFit'
import { cloudMakers } from './cloudMakers'
import { conceptById, conceptLook, CONCEPTS, createDocument, createNode, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import type { NodeItem } from './types'
import { parseDocument, serializeDocument } from './validate'

/**
 * The seventeen shapes of the pack "Data platforms" (builtin/data-platforms), for drawings of a data lake and of analytics: five platforms, their
 * tables, two open table formats, and the files and recordings that fill them. A platform is a cylinder in the colour of its brand and its tables
 * wear that colour. The five tables of a platform are plain rounded boxes with their names inside, in every icon set, three of them wider than the
 * outline's own box because their names are long; Icon tiles draws each of the
 * twelve others with a tile of its own, told apart by its sign, and the other sets show the picture of the built-in shape it is most like.
 * No picture is a maker's: a sign says what the thing does; the mark of ClickHouse, of Snowflake, of Delta table and of Iceberg table recalls the logo of the
 * product, and the mark of Databricks and of Parquet files says what the thing is by a plain form (bricks, a sheet cut into columns).
 *
 * Eight general shapes stand in front of them in the catalogue, for what a drawing of data has whoever made it: Data lake, a zone to put files and tables in, and Data catalog,
 * Ingestion job, Topic, Query engine, Data warehouse, Dashboard and Notebook, each in a colour that is no brand's, with a sign of its own.
 */
const CLICKHOUSE = '#faff69'
const DATABRICKS = '#ff3621'
const AZURE = '#0078ae'
/** A stand-in until the colour of Edelbyte's brand is known: the three shape files of Edelbyte and its tile say the same value. */
const EDELBYTE = '#6a5acd'

interface Shape {
  id: string
  name: string
  kind: string
  fill: string
  sign?: string
  wears?: string
  /** The width that its file says, where its name is too long for the box of its outline. */
  width?: number
}
type Drawn = Required<Omit<Shape, 'width'>>
const drawn = (id: string, name: string, kind: string, fill: string, sign: string, wears: string): Drawn => ({ id, name, kind, fill, sign, wears })
/** A table of a platform: a plain rounded box in the colour of its platform, which no set draws a picture of. */
const plainTable = (id: string, name: string, fill: string, width?: number): Shape => ({ id, name, kind: 'roundedBox', fill, width })
/** A frame that other shapes are put in, as a zone of the pack Cloud: no set draws a picture of it. */
const zone = (id: string, name: string, fill: string): Shape => ({ id, name, kind: 'zone', fill })
const SHAPES: readonly Shape[] = [
  drawn('data-catalog', 'Data catalog', 'roundedBox', '#b5c45a', 'library', 'table'),
  drawn('ingestion-job', 'Ingestion job', 'roundedBox', '#e889ad', 'refresh-cw', 'step'),
  drawn('topic', 'Topic', 'pipe', '#e0ad82', 'chevrons-right', 'queue'),
  drawn('query-engine', 'Query engine', 'roundedBox', '#9db2e3', 'file-search', 'service'),
  drawn('data-warehouse', 'Data warehouse', 'cylinder', '#8c6444', 'landmark', 'database'),
  drawn('dashboard', 'Dashboard', 'roundedBox', '#45b8ac', 'monitor', 'service'),
  drawn('notebook', 'Notebook', 'note', '#e9d8a6', 'flask-conical', 'file-context'),
  zone('data-lake', 'Data lake', '#5cc49a'),
  drawn('clickhouse', 'ClickHouse', 'cylinder', CLICKHOUSE, 'funnel', 'database'),
  plainTable('clickhouse-table', 'ClickHouse table', CLICKHOUSE),
  drawn('databricks', 'Databricks', 'cylinder', DATABRICKS, 'warehouse', 'database'),
  plainTable('databricks-managed-table', 'Databricks managed table', DATABRICKS, 250),
  drawn('databricks-foreign-catalog', 'Databricks foreign catalog', 'roundedBox', DATABRICKS, 'external-link', 'table'),
  drawn('azure-data-explorer', 'Azure Data Explorer', 'cylinder', AZURE, 'telescope', 'database'),
  plainTable('azure-data-explorer-table', 'Azure Data Explorer table', AZURE, 250),
  drawn('iceberg-table', 'Iceberg table', 'roundedBox', '#8fd3f4', 'mountain', 'table'),
  drawn('delta-table', 'Delta table', 'roundedBox', '#19b3c4', 'git-compare', 'table'),
  drawn('parquet-files', 'Parquet files', 'note', '#50acee', 'custom:file-stack', 'storage'),
  drawn('mdf-recording', 'MDF recording', 'note', '#e0a23c', 'activity', 'storage'),
  drawn('signal-catalog', 'Signal catalog', 'note', '#c9a0dc', 'book-open', 'file-context'),
  drawn('dataset', 'Dataset', 'note', '#9aa7b1', 'folder', 'storage'),
  drawn('edelbyte', 'Edelbyte', 'cylinder', EDELBYTE, 'gem', 'database'),
  plainTable('edelbyte-table', 'Edelbyte table', EDELBYTE),
  plainTable('edelbyte-lake-table', 'Edelbyte lake table', EDELBYTE, 190),
  drawn('snowflake', 'Snowflake', 'cylinder', '#0f7299', 'snowflake', 'database'),
]
const isDrawn = (one: Shape): one is Drawn => one.sign !== undefined
const DRAWN = SHAPES.filter(isDrawn)
const ZONES = SHAPES.filter((one) => one.kind === 'zone')
const PLAIN = SHAPES.filter((one) => !isDrawn(one) && one.kind !== 'zone')
/** The four platforms that have tables of their own in the pack. Snowflake and the general Data warehouse are cylinders too and have none. */
const PLATFORMS = SHAPES.filter((one) => ['clickhouse', 'databricks', 'azure-data-explorer', 'edelbyte'].includes(one.id))
const IDS: readonly string[] = SHAPES.map((one) => one.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'data-platforms')
const filesOf = (folder: string) => shippedPacks().find((taken) => taken.id === folder)?.shapes ?? []
const said = (file: { text: string }) => JSON.parse(file.text) as Record<string, unknown>
const SIGNS = signs as Record<string, { glyph: string }>
/** The zoom at which the look of the pack is taken: half. */
const HALF_ZOOM = 0.5
/** What a width in a shape's file has in hand: the page measures words a little wider than the table of the font does, which a row reads. */
const IN_HAND = 20

/** True where the stage finds room for a shape's readable name on the shape's own face in the flat view at this zoom: the lines the name is broken into at the size it is drawn at, measured at the size readable words are painted at. */
function nameStandsInside(node: NodeItem, zoom: number): boolean {
  const { fontSize, bold, italic } = node.style
  const variant = fontVariant(bold, italic)
  const text = displayText(node.label)
  const room = faceLabelBox(node.kind, standingSize(node), fontSize)
  const drawnAt = fontSize * fitScale(text, fontSize, room.maxWidth, room.maxHeight, variant)
  const lines = wrapLines(text, room.maxWidth, (line) => lineWidth(line, drawnAt, variant))
  const block = nameBlock(lines.map((line) => lineWidth(line, readableSize(drawnAt), variant)), readableSize(drawnAt))
  const shape = { x: 0, y: 0, width: node.size.width * flatPixels(zoom), height: node.size.depth * flatPixels(zoom) }
  return namePlaces({ id: node.id, lies: 'face', ...block, shape })[0].place === 'face'
}

describe('the shapes of the pack "Data platforms"', () => {
  it('are the files of the pack, in its order: the eight general shapes, Data catalog, Ingestion job, Topic, Query engine, Data warehouse, Dashboard, Notebook and the zone Data lake, and then ClickHouse and its table, Databricks with its managed table and its foreign catalog, Azure Data Explorer and its table, Iceberg table, Delta table, Parquet files, MDF recording, Signal catalog, Dataset, Edelbyte and its two tables, and Snowflake', () => {
    expect(pack()?.name).toBe('Data platforms')
    expect(filesOf('data-platforms').map((file) => file.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => IDS.includes(spec.id)).map((spec) => spec.id)).toEqual(IDS)
  })

  it('come with a pack that says what it is, when to use it and how its shapes go together, and names AWS S3, AWS Glue and AWS Athena', () => {
    expect(pack()?.about).toBe('Shapes for data lakes and analytics: recordings, Parquet files, table formats, five platforms and eight general shapes.')
    expect(pack()?.use).toBe('When a drawing shows how data gets from recordings or files into tables, or any other data lake or log analytics. It goes with AWS S3, AWS Glue and AWS Athena.')
    expect(pack()?.together).toBe('A Signal catalog decodes MDF recordings into Parquet files in a Data lake. An Ingestion job loads them into a platform\'s tables; a Query engine reads them in place, using a Data catalog. A Dashboard or a Notebook reads the tables.')
    for (const service of ['aws-simple-storage-service', 'aws-glue', 'aws-athena']) expect(pack()?.use, service).toContain(concept(service).label)
  })

  it('come in a pack that stays off the left bar and is no cloud maker’s: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('data-platforms')
  })

  it('stand in Architecture right after the shapes of the pack Files and programs, the last that came before them, each under its name, which is its label, with its outline and its colour', () => {
    for (const { id, name, kind, fill } of SHAPES) expect(concept(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind, style: { fill } })
    const architecture = CONCEPTS.filter((spec) => spec.group === 'Architecture').map((spec) => spec.id)
    expect(architecture.slice(architecture.indexOf('programs-environment-variable') + 1).slice(0, IDS.length)).toEqual(IDS)
  })

  it('say in their files that they run as the file of Database says it, and the zone Data lake as the file of Region says it; the five tables of a platform say that they stay plain, three of them say a width, and none says a sign, what it is like or a label', () => {
    const asDatabase = said(filesOf('architecture').find((file) => file.id === 'database')!).run
    const asRegion = said(filesOf('cloud').find((file) => file.id === 'cloud-region')!).run
    expect([asDatabase, asRegion].every((run) => run !== undefined)).toBe(true)
    const asTheOutline = createNode({ concept: 'clickhouse-table', layerId: createDocument().layers[0].id }).size
    for (const file of filesOf('data-platforms')) {
      expect(said(file).run, file.id).toEqual(ZONES.some((one) => one.id === file.id) ? asRegion : asDatabase)
      expect(said(file).plain, file.id).toBe(PLAIN.some((one) => one.id === file.id) ? true : undefined)
      const width = SHAPES.find((one) => one.id === file.id)?.width
      expect(said(file).size, file.id).toEqual(width === undefined ? undefined : { width, depth: asTheOutline.depth })
      expect(Object.keys(said(file)).filter((key) => ['like', 'glyph', 'label', 'sim', 'aws'].includes(key)), file.id).toEqual([])
    }
    expect(PLAIN).toHaveLength(5)
  })

  it('run as a Database runs, and the zone Data lake as a Region: a drawing of a data lake that is run passes through each of them', () => {
    const drawing = createDocument()
    const runOf = (id: string) => resolveNodeFactory(drawing, createNode({ concept: id, layerId: drawing.layers[0].id }))
    for (const id of IDS) expect(runOf(id), id).toEqual(runOf(ZONES.some((one) => one.id === id) ? 'cloud-region' : 'database'))
    expect(ZONES.map((one) => one.id)).toEqual(['data-lake'])
  })

  it('hold the name of a plain table inside its box at half zoom, and a table that says a width is no wider than its name needs: twenty less and the name stands under the box', () => {
    const layerId = createDocument().layers[0].id
    for (const { id, width } of PLAIN) {
      const node = createNode({ concept: id, layerId })
      expect(nameStandsInside(node, HALF_ZOOM), id).toBe(true)
      if (width !== undefined) expect(nameStandsInside({ ...node, size: { ...node.size, width: width - IN_HAND } }, HALF_ZOOM), id).toBe(false)
    }
  })

  it('give what belongs to a platform the colour of that platform: its tables, and the foreign catalog of Databricks', () => {
    const belongsTo = (platform: Shape) => SHAPES.filter((one) => one.id.startsWith(`${platform.id}-`))
    expect(PLATFORMS.map((platform) => belongsTo(platform).length)).toEqual([1, 2, 1, 2])
    for (const platform of PLATFORMS) for (const one of belongsTo(platform)) expect(concept(one.id).style?.fill, one.id).toBe(concept(platform.id).style?.fill)
  })

  it('are found by an agent that asks the catalogue, each among the first three by its whole name, and by “kusto”, “adx”, “parquet”, “iceberg”, “mf4”, “dbc” and “metastore”; and first of all by what people type for it: “olap”, “spark”, “kafka”, “hive”, “unity”, “airflow”, “dbt”, “etl”, “trino”, “duckdb”, “snowflake”, “dwh”, “jupyter”', () => {
    for (const { id, name } of SHAPES) expect(findConcepts(name).slice(0, 3).map((one) => one.id), name).toContain(id)
    const byAShortWord: readonly [word: string, shape: string][] = [['kusto', 'azure-data-explorer'], ['adx', 'azure-data-explorer'], ['parquet', 'parquet-files'], ['iceberg', 'iceberg-table'], ['mf4', 'mdf-recording'], ['dbc', 'signal-catalog'], ['metastore', 'data-catalog']]
    for (const [word, shape] of byAShortWord) expect(findConcepts(word).slice(0, 3).map((one) => one.id), word).toContain(shape)
    const typedForIt: readonly [word: string, shape: string][] = [['olap', 'clickhouse'], ['spark', 'databricks'], ['kafka', 'topic'], ['hive', 'data-catalog'], ['unity', 'data-catalog'], ['airflow', 'ingestion-job'], ['dbt', 'ingestion-job'], ['etl', 'ingestion-job'], ['trino', 'query-engine'], ['duckdb', 'query-engine'], ['snowflake', 'snowflake'], ['dwh', 'data-warehouse'], ['jupyter', 'notebook']]
    for (const [word, shape] of typedForIt) expect(findConcepts(word)[0]?.id, word).toBe(shape)
    expect(findConcepts('snowflake').map((one) => one.id)).not.toContain('data-warehouse')
    expect(findConcepts('hive metastore')[0]?.id).toBe('data-catalog')
    expect(findConcepts('unity catalog')[0]?.id).toBe('data-catalog')
  })

  it('are saved in a drawing and opened again as the same drawing, with nothing mended', () => {
    const laid = applyOps(createDocument('From recordings to tables'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(laid.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(laid.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof laid.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill }))
    expect(shapes(opened.doc)).toEqual(shapes(laid.doc))
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(SHAPES.map((one) => one.name))
  })
})

describe('how a shape of the pack "Data platforms" is drawn', () => {
  /** The tiles whose mark is a drawing of our own in place of the sign of the table: the first four recall the logo of the product, the last two say what the thing is by a plain form. */
  const MARK_OF_ITS_OWN: readonly string[] = ['clickhouse', 'snowflake', 'delta-table', 'iceberg-table', 'databricks', 'parquet-files']
  const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')
  const everySet = shapeThemes().map((set) => set.id)

  it('is a tile of its own in Icon tiles where it has a sign, in its colour, and no two of the nineteen are alike', () => {
    for (const { id, fill } of DRAWN) {
      expect(conceptLook(concept(id), 'tiles'), id).toMatchObject({ kind: 'art', art: `tiles/${id}` })
      expect(packArtwork(`tiles/${id}`)?.bodyFill, id).toBe(fill)
    }
    expect(DRAWN).toHaveLength(19)
    expect(new Set(DRAWN.map(({ id }) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(DRAWN.length)
  })

  it('is the tile that the app’s own tile maker draws with the sign of its row in the table of signs, and the tile shows that sign unless its mark is a drawing of its own', () => {
    for (const { id, sign } of DRAWN) {
      expect(SIGNS[id]?.glyph, id).toBe(sign)
      const made = fallbackTile({ ...concept(id), glyph: sign })
      expect(made, id).toContain('data-role="mark"')
      if (!MARK_OF_ITS_OWN.includes(id)) expect(packArtwork(`tiles/${id}`), id).toEqual(parseArtwork(made as string).artwork)
    }
  })

  it.each(MARK_OF_ITS_OWN)('%s: the mark is one form of its own in the ink of the sign, and the rest of the tile is the tile maker’s', (id) => {
    const made = parseArtwork(fallbackTile({ ...concept(id), glyph: SIGNS[id].glyph }) as string).artwork
    const drawn = packArtwork(`tiles/${id}`)
    const marks = (artwork: typeof drawn) => artwork?.elements.filter((element) => element.role === 'mark') ?? []
    const butTheMark = (artwork: typeof drawn) => artwork && { ...artwork, elements: artwork.elements.filter((element) => element.role !== 'mark') }
    expect(butTheMark(drawn)).toEqual(butTheMark(made))
    expect(marks(drawn)).toHaveLength(1)
    expect(marks(drawn)[0].stroke).toBe(marks(made)[0].stroke)
    expect(marks(drawn)[0].geometry).not.toEqual(marks(made)[0].geometry)
  })

  it('wears, in each of the other sets, that set’s picture of the built-in shape it is most like', () => {
    expect(others).toHaveLength(7)
    for (const { id, wears } of DRAWN) {
      expect(wearsPictureOf(id), id).toBe(wears)
      for (const set of others) {
        expect(conceptLook(concept(id), set).art, `${id} in ${set}`).toBe(`${set}/${id}`)
        expect(packArtwork(`${set}/${id}`), `${id} in ${set}`).toEqual(packArtwork(`${set}/${wears}`))
      }
    }
  })

  it('is a plain rounded box in the colour of its platform in every set where it is a table of a platform: it has no sign, no tile and wears no picture', () => {
    for (const { id, fill } of PLAIN) {
      expect([SIGNS[id], wearsPictureOf(id)], id).toEqual([undefined, undefined])
      for (const set of everySet) {
        const look = conceptLook(concept(id), set)
        expect({ kind: look.kind, art: look.art, fill: look.style.fill }, `${id} in ${set}`).toEqual({ kind: 'roundedBox', art: undefined, fill })
      }
    }
  })

  it('is a frame in its colour in every set where it is the zone Data lake: it has no sign, no tile and wears no picture', () => {
    for (const { id, fill } of ZONES) {
      expect([SIGNS[id], wearsPictureOf(id)], id).toEqual([undefined, undefined])
      for (const set of everySet) {
        const look = conceptLook(concept(id), set)
        expect({ kind: look.kind, art: look.art, fill: look.style.fill }, `${id} in ${set}`).toEqual({ kind: 'zone', art: undefined, fill })
      }
    }
  })

  it('is its outline in its colour in Classic shapes', () => {
    for (const { id, kind, fill } of SHAPES) {
      const look = conceptLook(concept(id), 'classic')
      expect({ kind: look.kind, art: look.art, fill: look.style.fill }, id).toEqual({ kind, art: undefined, fill })
    }
  })

  it('has a sign that no other of the pack has, and no other shape of Architecture, a cloud maker’s service that stands there counted', () => {
    const mine = DRAWN.map((one) => one.sign)
    expect(new Set(mine).size).toBe(DRAWN.length)
    const ofAMaker = new Set(cloudMakers().flatMap((maker) => maker.shapes.map((one) => one.id)))
    const neighbours = CONCEPTS.filter((spec) => spec.group === 'Architecture' && !IDS.includes(spec.id))
    expect(neighbours.some((spec) => ofAMaker.has(spec.id))).toBe(true)
    expect(neighbours.filter((spec) => mine.includes(SIGNS[spec.id]?.glyph) || (spec.glyph !== undefined && mine.includes(spec.glyph))).map((spec) => spec.id)).toEqual([])
  })
})
