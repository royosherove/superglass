import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { fallbackTile } from '../art/tile'
import { wearsPictureOf } from '../art/wears'
import { shippedPacks } from '../packs/shipped'
import { cloudMakers } from './cloudMakers'
import { conceptById, conceptLook, CONCEPTS, createDocument, createNode, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { parseDocument, serializeDocument } from './validate'

/**
 * The ten shapes of the pack "Files and programs" (builtin/programs): what runs on one computer and the files it
 * reads and writes. The six that run have one colour and the four that are read another; Icon tiles draws each
 * with a tile of its own, told apart by outline and sign, and the seven other sets show the picture of the
 * built-in shape it is most like. A file and a variable take no part when a diagram runs; the six that run are
 * plain steps. No name and no hint says a maker or a product.
 */
const RUNS = '#5cc8b8'
const IS_READ = '#d9b36c'
const shape = (part: string, name: string, kind: string, runs: boolean, sign: string, wears: string) => ({ id: `programs-${part}`, name, kind, fill: runs ? RUNS : IS_READ, runs, sign, wears })
const SHAPES = [
  shape('script', 'Script', 'roundedBox', true, 'square-terminal', 'code-step'),
  shape('system-service', 'System service', 'hexagon', true, 'cog', 'service'),
  shape('config-file', 'Config file', 'note', false, 'toggle-right', 'file-context'),
  shape('data-file', 'Data file', 'note', false, 'custom:data-file', 'file-context'),
  shape('log-file', 'Log file', 'note', false, 'notebook-pen', 'audit-log'),
  shape('terminal-session', 'Terminal session', 'box', true, 'terminal', 'dev-environment'),
  shape('cli-tool', 'CLI tool', 'roundedBox', true, 'custom:cli-tool', 'saved-command'),
  shape('process', 'Process', 'box', true, 'cpu', 'service'),
  shape('timer', 'Timer', 'ellipse', true, 'alarm-clock', 'schedule'),
  shape('environment-variable', 'Environment variable', 'box', false, 'variable', 'secret'),
]
const IDS: readonly string[] = SHAPES.map((one) => one.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'programs')
const files = () => shippedPacks().find((taken) => taken.id === 'programs')?.shapes ?? []
const SIGNS = signs as Record<string, { glyph: string }>

describe('the shapes of the pack "Files and programs"', () => {
  it('are the files of the pack, in its order: Script, System service, Config file, Data file, Log file, Terminal session, CLI tool, Process, Timer, Environment variable', () => {
    expect(pack()?.name).toBe('Files and programs')
    expect(files().map((file) => file.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('programs-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('come with a pack that says what it is, when to use it and how its shapes go together', () => {
    expect(pack()?.about).toBe('The programs of one computer as shapes, from a script to a process and a timer, with the files they read and write.')
    expect(pack()?.use).toBe('When a drawing shows what runs on one machine and which files it reads and writes. For services across machines, see Architecture; for devices, Network.')
    expect(pack()?.together).toBe('A Timer or a System service starts a Script. A Script runs CLI tools, each a Process while it runs. A Process reads a Config file and Environment variables, works on Data files and writes a Log file. A person types in a Terminal session.')
  })

  it('come in a pack that stays off the left bar and is no cloud maker’s: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('programs')
  })

  it('stand in Architecture right after the shapes of the pack Network, the last that came before them, each under its name, which is its label, with its outline and its colour', () => {
    for (const { id, name, kind, fill } of SHAPES) expect(concept(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind, style: { fill } })
    const architecture = CONCEPTS.filter((spec) => spec.group === 'Architecture').map((spec) => spec.id)
    expect(architecture.slice(architecture.indexOf('net-vlan') + 1).slice(0, IDS.length)).toEqual(IDS)
  })

  it('say in their files that they take no part in a run where they are read and nothing of a run where they run; none says a sign, what it is like, a plain outline, a label or a size', () => {
    for (const file of files()) {
      const said = JSON.parse(file.text) as Record<string, unknown>
      expect(said.run, file.id).toEqual(SHAPES.find((one) => one.id === file.id)?.runs ? undefined : { role: 'none' })
      expect(Object.keys(said).filter((key) => ['like', 'glyph', 'plain', 'label', 'size', 'sim', 'aws'].includes(key)), file.id).toEqual([])
    }
  })

  it('run as a plain step where they run, as a Server of the pack Network does, and are given no work by a run where they are read, as a Boundary is given none', () => {
    const drawing = createDocument()
    const runOf = (id: string) => resolveNodeFactory(drawing, createNode({ concept: id, layerId: drawing.layers[0].id }))
    for (const { id, runs } of SHAPES) expect(runOf(id), id).toEqual(runOf(runs ? 'net-server' : 'boundary'))
  })

  it('say a maker or a product in no name and no hint', () => {
    const products = ['systemd', 'tmux', 'bash', 'zsh', 'linux', 'unix', 'windows', 'macos', 'ubuntu', 'powershell', 'launchd', 'cron', 'docker']
    for (const id of IDS) {
      const said = `${concept(id).name} ${concept(id).hint}`.toLowerCase().split(/[^a-z0-9]+/)
      expect(said.filter((word) => products.includes(word)), id).toEqual([])
    }
  })

  it('are found by an agent that asks the catalogue, each among the first three by its whole name', () => {
    for (const { id, name } of SHAPES) expect(findConcepts(name).slice(0, 3).map((one) => one.id), name).toContain(id)
  })

  it('are saved in a drawing and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('What runs on one computer'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(drawn.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof drawn.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill }))
    expect(shapes(opened.doc)).toEqual(shapes(drawn.doc))
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(SHAPES.map((one) => one.name))
  })
})

describe('how a shape of the pack "Files and programs" is drawn', () => {
  const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')

  it('is a tile of its own in Icon tiles, in the colour of those that run or of those that are read, and no two of the ten are alike', () => {
    for (const { id, fill } of SHAPES) {
      expect(conceptLook(concept(id), 'tiles'), id).toMatchObject({ kind: 'art', art: `tiles/${id}` })
      expect(packArtwork(`tiles/${id}`)?.bodyFill, id).toBe(fill)
    }
    expect(new Set(SHAPES.map(({ id }) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(SHAPES.length)
  })

  it('is the tile that the app’s own tile maker draws with the sign of its row in the table of signs, and the tile shows that sign', () => {
    for (const { id, sign } of SHAPES) {
      expect(SIGNS[id]?.glyph, id).toBe(sign)
      const made = fallbackTile({ ...concept(id), glyph: sign })
      expect(made, id).toContain('data-role="mark"')
      expect(packArtwork(`tiles/${id}`), id).toEqual(parseArtwork(made as string).artwork)
    }
  })

  it('wears, in each of the seven other sets, that set’s picture of the built-in shape it is most like', () => {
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
    for (const { id, kind, fill } of SHAPES) {
      const look = conceptLook(concept(id), 'classic')
      expect({ kind: look.kind, art: look.art, fill: look.style.fill }, id).toEqual({ kind, art: undefined, fill })
    }
  })

  it('has a sign that no other of the ten has, and no other shape of Architecture, a cloud maker’s service that stands there counted', () => {
    const mine = SHAPES.map((one) => one.sign)
    expect(new Set(mine).size).toBe(SHAPES.length)
    const ofAMaker = new Set(cloudMakers().flatMap((maker) => maker.shapes.map((one) => one.id)))
    const neighbours = CONCEPTS.filter((spec) => spec.group === 'Architecture' && !IDS.includes(spec.id))
    expect(neighbours.some((spec) => ofAMaker.has(spec.id))).toBe(true)
    expect(neighbours.filter((spec) => mine.includes(SIGNS[spec.id]?.glyph) || (spec.glyph !== undefined && mine.includes(spec.glyph))).map((spec) => spec.id)).toEqual([])
  })
})
