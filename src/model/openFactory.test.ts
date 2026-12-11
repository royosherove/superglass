import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { fallbackTile } from '../art/tile'
import { wearsPictureOf } from '../art/wears'
import { shippedPacks } from '../packs/shipped'
import { libraryEntries, searchLibrary } from '../ui/rail/library'
import { conceptById, conceptLook, CONCEPTS, createDocument, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { parseDocument, serializeDocument } from './validate'

/**
 * The shapes of the pack "Open Factory Spec" (builtin/open-factory): the parts of a software factory in the
 * words of that spec. A card for the factory itself; a blueprint from Start through stages and human gates to
 * End; the foreman and the workers who do the stages; what starts work, where it runs and who judges it. Icon
 * tiles draws each with a tile of its own; the six other sets show the picture of the built-in shape it is
 * most like.
 */
const shape = (part: string, name: string, label: string, kind: string, fill: string, sign: string, wears: string) => ({ id: `open-factory-${part}`, name, label, kind, fill, sign, wears })
const SHAPES = [
  shape('configuration', 'Factory configuration', 'Factory', 'note', '#cfe8ff', 'factory', 'file-context'),
  shape('stage', 'Blueprint stage', 'Stage', 'roundedBox', '#8fc7ff', 'milestone', 'agent-step'),
  shape('gate', 'Human gate', 'Human gate', 'hexagon', '#ff9a3d', 'hand', 'ask-person'),
  shape('start', 'Blueprint start', 'Start', 'ellipse', '#2fc55e', 'circle-play', 'new-ticket'),
  shape('end', 'Blueprint end', 'End', 'ellipse', '#1d1f24', 'flag-triangle-right', 'result'),
  shape('foreman', 'Foreman', 'Foreman', 'cloud', '#1fc8b8', 'megaphone', 'orchestrator'),
  shape('worker', 'Factory worker', 'Worker', 'cloud', '#a8ecc0', 'pickaxe', 'custom-agent'),
  shape('automation', 'Factory automation', 'Automation', 'ellipse', '#ffd23f', 'zap', 'trigger'),
  shape('webhook', 'Webhook source', 'Webhook', 'pipe', '#ffe58a', 'plug-zap', 'webhook'),
  shape('runner', 'Factory runner', 'Runner', 'box', '#9aa6c0', 'container', 'computer'),
  shape('scorer', 'Scorer', 'Scorer', 'roundedBox', '#d9c7ff', 'award', 'evaluator'),
  shape('benchmark', 'Factory benchmark', 'Benchmark', 'box', '#c7b3ff', 'chart-bar', 'evals'),
]
const IDS: readonly string[] = SHAPES.map((one) => one.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
const SIGNS = signs as Record<string, { glyph: string }>

describe('the shapes of the pack "Open Factory Spec"', () => {
  it('are the files of the pack, in the order of the spec\'s own parts: the factory, a blueprint from stage to end, who works it, what starts it, where it runs, who judges it', () => {
    const pack = SHIPPED_PACKS.find((taken) => taken.id === 'open-factory')
    expect(pack?.name).toBe('Open Factory Spec')
    expect(pack?.shapes.map((one) => one.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('open-factory-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('come with a pack that says what it is, when to use it and how its shapes go together', () => {
    const pack = SHIPPED_PACKS.find((taken) => taken.id === 'open-factory')
    expect(pack?.about).toBe('The parts of a software factory in the words of the Open Factory Spec: stages, gates, workers, automations and runners.')
    expect(pack?.use).toBe('When a software factory is written down as Open Factory Spec files, by your team or by others. For a skill, see Extensions; for a repository, Work and code.')
    expect(pack?.together).toBe('Automations start work. A blueprint runs from Start through stages to End, and a stage may wait at a human gate. Each stage names its worker; workers run on runners. Scorers grade finished work; benchmarks replay tasks to compare models.')
  })

  it('stand in Architecture between the shapes of the C4 model and the zones of the pack "Cloud", each under its name and its label, with its outline and its colour', () => {
    for (const { id, name, label, kind, fill } of SHAPES) {
      expect(concept(id), id).toMatchObject({ name, label, group: 'Architecture', kind, style: { fill } })
    }
    const architecture = CONCEPTS.filter((spec) => spec.group === 'Architecture').map((spec) => spec.id)
    const first = architecture.indexOf(IDS[0])
    expect(architecture.slice(first, first + IDS.length)).toEqual(IDS)
    expect([architecture[first - 1], architecture[first + IDS.length]]).toEqual(['c4-infrastructure-node', 'cloud-account'])
  })

  it('say the spec in the words they are found by, and its maker nowhere', () => {
    for (const id of IDS) {
      const { name, label, hint, words } = concept(id)
      expect(words?.split(' ').slice(0, 3), id).toEqual(['open', 'factory', 'spec'])
      expect([name, label, hint, words ?? ''].join(' ').toLowerCase(), id).not.toContain('warp')
    }
  })

  it('say in their files neither how they run nor what they are like, and name no sign and no plain outline', () => {
    const files = shippedPacks().find((pack) => pack.id === 'open-factory')?.shapes ?? []
    expect(files.map((file) => file.id).sort()).toEqual([...IDS].sort())
    for (const file of files) {
      const said = Object.keys(JSON.parse(file.text) as Record<string, unknown>)
      expect(said.filter((key) => ['like', 'run', 'glyph', 'plain'].includes(key)), file.id).toEqual([])
    }
  })
})

describe('how a shape of the Open Factory Spec is drawn', () => {
  const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')

  it('is a tile of its own in Icon tiles, in its own colour, and no two of the twelve are alike', () => {
    for (const { id, fill } of SHAPES) {
      expect(conceptLook(concept(id), 'tiles'), id).toMatchObject({ kind: 'art', art: `tiles/${id}` })
      expect(packArtwork(`tiles/${id}`)?.bodyFill, id).toBe(fill)
    }
    expect(new Set(IDS.map((id) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(IDS.length)
  })

  it('is the tile that the app\'s own tile maker draws with the sign of its row in the table of signs', () => {
    for (const { id, sign } of SHAPES) {
      expect(SIGNS[id]?.glyph, id).toBe(sign)
      const made = fallbackTile({ ...concept(id), glyph: sign })
      expect(packArtwork(`tiles/${id}`), id).toEqual(parseArtwork(made as string).artwork)
    }
  })

  it('wears, in each of the six other sets, that set\'s picture of the built-in shape it is most like', () => {
    expect(others).toHaveLength(6)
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

  it('has a sign that no other of the twelve has, and no other shape of Architecture or of Flow', () => {
    const mine = SHAPES.map((one) => one.sign)
    expect(new Set(mine).size).toBe(IDS.length)
    const neighbours = CONCEPTS.filter((spec) => (spec.group === 'Architecture' || spec.group === 'Flow') && !IDS.includes(spec.id))
    expect(neighbours.filter((spec) => mine.includes(SIGNS[spec.id]?.glyph)).map((spec) => spec.id)).toEqual([])
  })
})

describe('finding the shapes of the Open Factory Spec', () => {
  const entries = libraryEntries()
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(entries, typed)
    return found.entries[found.best]?.id
  }

  it('"open factory spec" lists the twelve in the Library, the factory\'s card first', () => {
    expect(searchLibrary(entries, 'open factory spec').entries.map((entry) => entry.id)).toEqual(IDS)
    expect(leads('open factory spec')).toBe('open-factory-configuration')
  })

  it('"open factory spec" lists the twelve first to an agent that asks the catalogue', () => {
    expect(findConcepts('open factory spec').map((found) => found.id).slice(0, IDS.length)).toEqual(IDS)
  })

  it.each(SHAPES.map((one) => [one.name.toLowerCase(), one.id]))('"%s", the whole name of a shape of the pack, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['start', 'open-factory-start'],
    ['worker', 'open-factory-worker'],
    ['runner', 'open-factory-runner'],
    ['benchmark', 'open-factory-benchmark'],
  ])('"%s", the whole label of a shape of the pack that no older shape has, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['factory', 'factory-engineer'],
    ['stage', 'factory-stage'],
    ['end', 'e2e-tests'],
    ['automation', 'automation'],
    ['webhook', 'webhook'],
    ['gate', 'llm-gateway'],
    ['human', 'human-in-the-loop'],
    ['source', 'source-control'],
    ['approval', 'approval-gate'],
    ['agent', 'agent-loop'],
    ['trigger', 'trigger'],
    ['event', 'event-message'],
    ['cron', 'schedule'],
    ['sandbox', 'sandbox'],
    ['step', 'step'],
  ])('"%s" still leads to the shape it led to before the pack came: "%s"', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['repositories', 'open-factory-configuration'],
    ['blueprint approval', 'open-factory-gate'],
    ['rubric', 'open-factory-scorer'],
    ['suite', 'open-factory-benchmark'],
  ])('"%s", a word that people type for a shape of the pack and that found nothing before, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })
})

describe('a drawing with the twelve', () => {
  it('is saved and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('A blueprint'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(drawn.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof drawn.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill }))
    expect(shapes(opened.doc)).toEqual(shapes(drawn.doc))
    expect(shapes(opened.doc).map((one) => one.concept)).toEqual(IDS)
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(SHAPES.map((one) => one.label))
  })
})
