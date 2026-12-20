import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { runScenario } from '../api/factory'
import { describeFactory } from '../api/factoryText'
import { applyOps } from '../api/ops'
import type { Op } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { fallbackTile } from '../art/tile'
import { wearsPictureOf } from '../art/wears'
import { adviseFactory } from '../factory/advice/advice'
import { readFactory } from '../factory/engine/graph'
import { shippedPacks } from '../packs/shipped'
import { libraryEntries, searchLibrary } from '../ui/rail/library'
import { conceptById, conceptLook, CONCEPTS, createDocument, createEdge, createNode, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveEdgeFactory, resolveNodeFactory } from './factory'
import { madeToSayWork } from './testing/madeToSayWork'
import { parseDocument, serializeDocument } from './validate'

/**
 * The shapes of the pack "Open Factory Spec" (builtin/open-factory): the parts of a software factory in the
 * words of that spec. A card for the factory itself; a blueprint from Start through stages and human gates to
 * End; the foreman and the workers who do the stages; what starts work, where it runs and who judges it. Icon
 * tiles draws each with a tile of its own; the other sets show the picture of the built-in shape it is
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
    expect(pack?.together).toBe('A blueprint runs from Start through stages to End. Draw a line from a stage to its worker and its human gate, from a worker to its runner, from a webhook to its automation, and from an automation to Start or, with no blueprint, to a worker.')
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

  it('say in their files what they are in a run by the key "run" alone: none says what it is like, and none names a sign or a plain outline', () => {
    const files = shippedPacks().find((pack) => pack.id === 'open-factory')?.shapes ?? []
    expect(files.map((file) => file.id).sort()).toEqual([...IDS].sort())
    for (const file of files) {
      const said = Object.keys(JSON.parse(file.text) as Record<string, unknown>)
      expect(said.filter((key) => ['like', 'glyph', 'plain'].includes(key)), file.id).toEqual([])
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

  it('wears, in each of the other sets, that set\'s picture of the built-in shape it is most like', () => {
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

describe('what a shape of the Open Factory Spec is when a drawing runs', () => {
  const doc = createDocument()
  const runOf = (id: string) => resolveNodeFactory(doc, createNode({ concept: id, layerId: 'layer' }))

  it.each([
    ['open-factory-stage', 'agent-step'],
    ['open-factory-gate', 'human-step'],
    ['open-factory-foreman', 'orchestrator'],
    ['open-factory-worker', 'custom-agent'],
    ['open-factory-webhook', 'webhook'],
    ['open-factory-runner', 'computer'],
  ])('%s runs as the older shape it is most like: %s', (id, older) => {
    expect(runOf(id)).toEqual(runOf(older))
  })

  it('an automation starts work as a trigger does, and what it makes is a task', () => {
    expect(runOf('open-factory-automation')).toEqual({ ...runOf('trigger'), makes: 'task' })
  })

  it.each(['open-factory-configuration', 'open-factory-scorer', 'open-factory-benchmark'])('%s takes no part: it stands beside the line', (id) => {
    expect(runOf(id).role).toBe('none')
  })

  it.each(['open-factory-start', 'open-factory-end'])('%s says nothing of a run: a plain step in code, as a shape of Architecture is', (id) => {
    expect(runOf(id)).toEqual(runOf('c4-container'))
  })
})

describe('a small blueprint as a factory', () => {
  // An automation feeds Start; three stages run to End, the second asks a human gate; the foreman and two workers do the stages on a runner; a scorer grades the last.
  const shapes: ReadonlyArray<[id: string, part: string]> = [
    ['automation', 'automation'],
    ['start', 'start'],
    ['spec', 'stage'],
    ['build', 'stage'],
    ['review', 'stage'],
    ['end', 'end'],
    ['gate', 'gate'],
    ['foreman', 'foreman'],
    ['coder', 'worker'],
    ['reviewer', 'worker'],
    ['runner', 'runner'],
    ['scorer', 'scorer'],
  ]
  const lines: ReadonlyArray<[from: string, to: string]> = [
    ['automation', 'start'],
    ['start', 'spec'],
    ['spec', 'build'],
    ['build', 'review'],
    ['review', 'end'],
    ['build', 'gate'],
    ['spec', 'foreman'],
    ['build', 'coder'],
    ['review', 'reviewer'],
    ['coder', 'runner'],
    ['reviewer', 'runner'],
    ['scorer', 'review'],
  ]
  const ops: Op[] = [...shapes.map(([id, part]): Op => ({ op: 'addShape', id, concept: `open-factory-${part}` })), ...lines.map(([from, to]): Op => ({ op: 'connect', from, to }))]
  const drawn = applyOps(createDocument('A blueprint'), ops).doc
  const factory = readFactory(drawn)
  const roleOf = (from: string, to: string) => [...factory.links.values()].find((link) => link.from === from && link.to === to)?.role

  it('has eleven shapes that take part, the three stages and the three workers that do them among them; the scorer stands beside', () => {
    const doers: Record<string, number> = {}
    for (const station of factory.stations.values()) if (station.role !== 'none') doers[station.by] = (doers[station.by] ?? 0) + 1
    expect(doers).toEqual({ agent: 6, person: 1, code: 2, system: 2 })
    expect(factory.stations.get('scorer')?.role).toBe('none')
  })

  it('starts work at the automation, hands it along the line, asks the gate and only relates the scorer', () => {
    expect(factory.entries).toEqual(['automation'])
    expect([['automation', 'start'], ['start', 'spec'], ['spec', 'build'], ['build', 'review'], ['review', 'end']].map(([from, to]) => roleOf(from, to))).toEqual(['flow', 'flow', 'flow', 'flow', 'flow'])
    expect(roleOf('build', 'gate')).toBe('call')
    expect(roleOf('scorer', 'review')).toBe('link')
  })

  it('lends the runner to the workers that run on it: a line from a worker to a Factory runner is a use', () => {
    expect([roleOf('coder', 'runner'), roleOf('reviewer', 'runner')]).toEqual(['uses', 'uses'])
  })

  it('reads a line from a stage to its foreman or worker as a use: it says who does the stage, and no work is handed to the worker', () => {
    expect([roleOf('spec', 'foreman'), roleOf('build', 'coder'), roleOf('review', 'reviewer')]).toEqual(['uses', 'uses', 'uses'])
  })

  it('ends work at End alone', () => {
    // A blueprint stores no number and no kind of work: with a kind of its own its text tells it as a factory.
    const said = describeFactory(madeToSayWork(drawn))
    expect(said).toContain('This drawing runs as 11 shapes that take part, 5 hand-offs, 1 call, 5 uses and 1 relation.')
    expect(said).toContain('Work starts at Automation and ends at End.')
  })

  it('has a worker ready the moment its stage takes it, and the stage then takes a place of the runner that the worker runs on', () => {
    const run = runScenario(drawn, {}, '2026-01-01T00:00:00.000Z')
    expect(['foreman', 'coder', 'reviewer', 'runner'].map((id) => factory.stations.get(id)?.readyWhenUsed)).toEqual([true, true, true, undefined])
    // The foreman has no line to the runner: the runner is taken once for each visit of Build and of Review.
    expect(run.stations.runner.arrived).toBe(run.stations.coder.arrived + run.stations.reviewer.arrived)
    expect(run.stations.runner.worked).toBeGreaterThan(0)
    expect(run.stations.runner.cost).toBeGreaterThan(0)
    expect(run.totals.time.forMachines).toBeGreaterThan(0)
  })

  it('charges a step once, at the price and the tokens of the worker that does it, and says them at the stage: the stage\'s own are not charged', () => {
    const run = runScenario(drawn, {}, '2026-01-01T00:00:00.000Z')
    const visits = (stage: string): number => run.stations[stage].finished
    expect(run.stations.spec.cost).toBeCloseTo(0.12 * visits('spec'), 6)
    expect(run.stations.build.cost).toBeCloseTo(0.9 * visits('build'), 6)
    expect(run.stations.review.cost).toBeCloseTo(0.9 * visits('review'), 6)
    expect([run.stations.spec.tokens, run.stations.build.tokens, run.stations.review.tokens]).toEqual([8_000 * visits('spec'), 60_000 * visits('build'), 60_000 * visits('review')])
    expect(['foreman', 'coder', 'reviewer'].map((id) => [run.stations[id].cost, run.stations[id].tokens])).toEqual([[0, 0], [0, 0], [0, 0]])
  })

  it('charges a price and tokens that a person sets on a worker for each visit of its stage', () => {
    const priced = applyOps(drawn, [{ op: 'updateShape', shape: 'coder', factory: { cost: 2, tokens: 100_000 } }]).doc
    const run = runScenario(priced, {}, '2026-01-01T00:00:00.000Z')
    expect(run.stations.build.cost).toBeCloseTo(2 * run.stations.build.finished, 6)
    expect(run.stations.build.tokens).toBe(100_000 * run.stations.build.finished)
    expect(run.stations.coder.cost).toBe(0)
  })

  it('charges a stage that no line gives a worker at its own price and tokens', () => {
    const alone: Op[] = [
      ...['automation', 'start', 'stage', 'end'].map((part): Op => ({ op: 'addShape', id: part, concept: `open-factory-${part}` })),
      ...[['automation', 'start'], ['start', 'stage'], ['stage', 'end']].map(([from, to]): Op => ({ op: 'connect', from, to })),
    ]
    const run = runScenario(applyOps(createDocument('A stage alone'), alone).doc, {}, '2026-01-01T00:00:00.000Z')
    expect(run.stations.stage.cost).toBeCloseTo(0.3 * run.stations.stage.finished, 6)
    expect(run.stations.stage.tokens).toBe(20_000 * run.stations.stage.finished)
  })

  it('starts work once, at the automation, where a webhook source has a line to it: the webhook starts nothing by itself and its line is a relation', () => {
    const fed = applyOps(drawn, [{ op: 'addShape', id: 'hook', concept: 'open-factory-webhook' }, { op: 'connect', from: 'hook', to: 'automation' }]).doc
    const read = readFactory(fed)
    expect(read.entries).toEqual(['automation'])
    expect([read.stations.get('hook')?.role, read.stations.get('automation')?.role]).toEqual(['none', 'source'])
    expect([...read.links.values()].find((link) => link.from === 'hook')?.role).toBe('link')
    expect(adviseFactory(fed, read).map((finding) => finding.say)).toEqual([])
    const started = (doc: typeof fed): number => runScenario(doc, {}, '2026-01-01T00:00:00.000Z').totals.started
    expect(started(fed)).toBe(started(drawn))
  })

  it('reads a webhook source with three thousand connectors as it reads one with one: each a hand-off, or each a relation once one of them ends at an automation', () => {
    const wide = createDocument('A hub')
    const lay = (concept: string) => {
      const node = createNode({ concept: `open-factory-${concept}`, layerId: wide.layers[0].id })
      wide.nodes[node.id] = node
      return node.id
    }
    const join = (source: string, target: string): void => {
      const edge = createEdge({ source, target })
      wide.edges[edge.id] = edge
    }
    const hook = lay('webhook')
    for (let i = 0; i < 3000; i++) join(hook, lay('stage'))
    const rolesOf = (): string[] => [...new Set(Object.values(wide.edges).map((edge) => resolveEdgeFactory(wide, edge).role))]
    expect(rolesOf()).toEqual(['flow'])
    // A document that changed is a new object to the resolvers: what they knew of the old one is not asked.
    const fed = { ...wide, nodes: { ...wide.nodes }, edges: { ...wide.edges } }
    const automation = createNode({ concept: 'open-factory-automation', layerId: fed.layers[0].id })
    fed.nodes[automation.id] = automation
    const wakes = createEdge({ source: hook, target: automation.id })
    fed.edges[wakes.id] = wakes
    expect([...new Set(Object.values(fed.edges).map((edge) => resolveEdgeFactory(fed, edge).role))]).toEqual(['link'])
  })

  it('lets a webhook source that has no line to an automation start work, as before', () => {
    const lone: Op[] = [{ op: 'addShape', id: 'hook', concept: 'open-factory-webhook' }, { op: 'addShape', id: 'stage', concept: 'open-factory-stage' }, { op: 'connect', from: 'hook', to: 'stage' }]
    const read = readFactory(applyOps(createDocument('A webhook'), lone).doc)
    expect(read.entries).toEqual(['hook'])
    expect([...read.links.values()].map((link) => link.role)).toEqual(['flow'])
  })

  it.each([
    ['an automation', 'automation'],
    ['Blueprint start', 'start'],
    ['the foreman', 'foreman'],
    ['another worker', 'worker'],
  ])('keeps a line from %s to a worker a hand-off', (_from, part) => {
    const two: Op[] = [{ op: 'addShape', id: 'from', concept: `open-factory-${part}` }, { op: 'addShape', id: 'to', concept: 'open-factory-worker' }, { op: 'connect', from: 'from', to: 'to' }]
    expect([...readFactory(applyOps(createDocument('Two'), two).doc).links.values()].map((link) => link.role)).toEqual(['flow'])
  })

  it('has nothing to fix', () => {
    expect(adviseFactory(drawn, factory).map((finding) => finding.say)).toEqual([])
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
