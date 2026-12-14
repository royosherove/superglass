import { describe, expect, it } from 'vitest'
import { parseArtwork, serializeArtwork } from '../art/parse'
import type { Artwork } from '../art/parse'
import { conceptLook, conceptById, createDocument, swatch } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { catalogue } from './catalogue'
import { OpError } from './fields'
import { applyOps } from './ops'
import type { Op } from './ops'
import { describeDocument, summarize } from './outline'

function blank(): ArchDocument {
  const doc = createDocument('Test')
  doc.id = 'd_test'
  doc.layers[0].id = 'l1'
  doc.layers[0].name = 'Services'
  doc.groundLayerId = 'l1'
  return doc
}

const FACTORY: Op[] = [
  { op: 'addLayer', name: 'Agents' },
  { op: 'addShape', label: 'Planner', concept: 'orchestrator', layer: 'Agents' },
  { op: 'addShape', label: 'Coder', concept: 'ephemeral-agent', layer: 'Agents' },
  { op: 'addShape', label: 'Reviewer', concept: 'ephemeral-agent', layer: 'Agents' },
  { op: 'addShape', label: 'Orders DB', concept: 'database' },
  { op: 'addShape', label: 'Users DB', concept: 'database' },
  { op: 'addShape', label: 'Jobs', concept: 'queue' },
  { op: 'addShape', label: 'Lonely', kind: 'box' },
  { op: 'connect', from: 'Planner', to: 'Coder', label: 'assigns' },
  { op: 'connect', from: 'Planner', to: 'Reviewer' },
  { op: 'connect', from: 'Coder', to: 'Jobs', label: 'enqueues' },
  { op: 'connect', from: 'Coder', to: 'Orders DB' },
]

function factory(): ArchDocument {
  return applyOps(blank(), FACTORY).doc
}

function refusal(ops: unknown[], from: ArchDocument = factory()): string {
  try {
    applyOps(from, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  throw new Error('the ops were applied, but should have been refused')
}

/** A document is only right when the validator has nothing to repair in it. */
function clean(doc: ArchDocument): void {
  expect(parseDocument(JSON.parse(serializeDocument(doc))).warnings).toEqual([])
}

describe('updateWhere', () => {
  it('changes every shape that matches a rule and says how many did', () => {
    const { doc, results, warnings } = applyOps(factory(), [{ op: 'updateWhere', shapes: { concept: 'database' }, set: { style: { fill: 'teal' } } }])
    expect(results[0]).toMatchObject({ op: 'updateWhere', matched: 2 })
    expect(results[0].ids).toHaveLength(2)
    const databases = Object.values(doc.nodes).filter((n) => n.concept === 'database')
    expect(databases.map((n) => n.style.fill)).toEqual([swatch('teal'), swatch('teal')])
    expect(Object.values(doc.nodes).filter((n) => n.concept !== 'database').every((n) => n.style.fill !== swatch('teal'))).toBe(true)
    expect(warnings).toEqual([])
    clean(doc)
  })

  it('filters by kind, family, layer, label pattern, colour, connectors and sub-diagrams, joined with and', () => {
    const count = (shapes: Record<string, unknown>, from = factory()): number =>
      applyOps(from, [{ op: 'updateWhere', shapes, set: { locked: true } }]).results[0].matched as number
    expect(count({})).toBe(7)
    expect(count({ kind: 'box' })).toBe(1)
    expect(count({ concept: ['database', 'queue'] })).toBe(3)
    expect(count({ family: 'Agents' })).toBe(3)
    expect(count({ layer: 'Agents' })).toBe(3)
    expect(count({ layer: ['Agents', 'l1'] })).toBe(7)
    expect(count({ label: '*db' })).toBe(2)
    expect(count({ label: 'orders db' })).toBe(1)
    expect(count({ labelMatches: '^(coder|reviewer)$' })).toBe(2)
    expect(count({ connected: false })).toBe(2)
    expect(count({ connected: true, layer: 'Services' })).toBe(2)
    expect(count({ family: 'Agents', not: { concept: 'orchestrator' } })).toBe(2)
    expect(count({ among: ['Planner', 'Jobs', 'Lonely'], connected: true })).toBe(2)
    const withSub = applyOps(factory(), [{ op: 'createSubDiagram', shape: 'Planner' }]).doc
    expect(count({ hasSubDiagram: true }, withSub)).toBe(1)
    const teal = applyOps(factory(), [{ op: 'updateShape', shape: 'Jobs', style: { fill: 'teal' } }]).doc
    expect(count({ fill: 'teal' }, teal)).toBe(1)
    expect(count({ fill: swatch('teal').toUpperCase() }, teal)).toBe(1)
  })

  it('changes connectors by rule: by label, by what is at their ends, by style', () => {
    const { doc, results } = applyOps(factory(), [
      { op: 'updateWhere', connectors: { to: { concept: ['queue', 'database'] } }, set: { style: { dash: 'dashed' } } },
      { op: 'updateWhere', connectors: { from: 'Planner' }, set: { style: { color: 'red' }, routing: 'curved' } },
      { op: 'updateWhere', connectors: { label: '' }, set: { label: 'uses' } },
      { op: 'updateWhere', connectors: { crossLayer: true }, set: { style: { width: 4 } } },
    ])
    expect(results.map((r) => r.matched)).toEqual([2, 2, 2, 2])
    expect(Object.values(doc.edges).filter((e) => e.style.dash === 'dashed').map((e) => e.id)).toEqual(['e3', 'e4'])
    expect(doc.edges.e1.routing).toBe('curved')
    expect(doc.edges.e2.label).toBe('uses')
    expect(doc.edges.e1.label).toBe('assigns')
    expect(doc.edges.e3.style.width).toBe(4)
    clean(doc)
  })

  it('turns matching shapes into another concept, kind or layer, and leaves them consistent', () => {
    const { doc, results } = applyOps(factory(), [
      { op: 'updateWhere', shapes: { concept: 'ephemeral-agent' }, set: { concept: 'always-on-agent' } },
      { op: 'updateWhere', shapes: { concept: 'database' }, set: { kind: 'hexagon', layer: 'Agents' } },
    ])
    expect(results[0].matched).toBe(2)
    const look = conceptLook(conceptById('always-on-agent')!, 'tiles')
    for (const id of results[0].ids!) {
      const node = doc.nodes[id]
      expect(node).toMatchObject({ concept: 'always-on-agent', kind: look.kind, art: look.art, size: look.size })
      // Its own label is kept: only a label that was still the old concept's default is replaced.
      expect(['Coder', 'Reviewer']).toContain(node.label)
    }
    for (const id of results[1].ids!) expect(doc.nodes[id]).toMatchObject({ kind: 'hexagon', layerId: doc.layers[1].id })
    clean(doc)
  })

  it('works in one sub-diagram, or in every diagram of the document with "everywhere"', () => {
    const made = applyOps(factory(), [{ op: 'createSubDiagram', shape: 'Planner', name: 'Inside planner' }])
    const sub = made.results[0].id as string
    const from = applyOps(made.doc, [
      { op: 'addShape', label: 'Notes DB', concept: 'database', diagram: sub },
      { op: 'addShape', label: 'Router', concept: 'service', diagram: sub },
    ]).doc
    const fill = { style: { fill: 'pink' } }
    expect(applyOps(from, [{ op: 'updateWhere', shapes: { concept: 'database' }, set: fill }]).results[0].matched).toBe(2)
    expect(applyOps(from, [{ op: 'updateWhere', shapes: { concept: 'database' }, set: fill, diagram: sub }]).results[0].matched).toBe(1)
    const everywhere = applyOps(from, [{ op: 'updateWhere', shapes: { concept: 'database' }, set: fill, everywhere: true }])
    expect(everywhere.results[0].matched).toBe(3)
    expect(Object.values(everywhere.doc.diagrams![sub].nodes).find((n) => n.label === 'Notes DB')!.style.fill).toBe(swatch('pink'))
    // A layer that only the root has matches nothing inside, instead of being refused.
    expect(applyOps(from, [{ op: 'updateWhere', shapes: { layer: 'Agents' }, set: fill, everywhere: true }]).results[0].matched).toBe(3)
  })

  it('matching nothing is a warning, not an error', () => {
    const { results, warnings, doc } = applyOps(factory(), [{ op: 'updateWhere', shapes: { concept: 'cache' }, set: { style: { fill: 'red' } } }])
    expect(results[0]).toMatchObject({ matched: 0, ids: [] })
    expect(warnings[0]).toMatch(/matched nothing/)
    expect(doc).toEqual(factory())
  })

  it('refuses a rule or a change it cannot read, in words', () => {
    expect(refusal([{ op: 'updateWhere', set: { locked: true } }])).toMatch(/give either "shapes".*or "connectors"/)
    expect(refusal([{ op: 'updateWhere', shapes: {} }])).toMatch(/"set" is required/)
    expect(refusal([{ op: 'updateWhere', shapes: {}, set: {} }])).toMatch(/"set" changes nothing\. For shapes it takes: kind, concept/)
    expect(refusal([{ op: 'updateWhere', shapes: {}, set: { label: 'x' } }])).toMatch(/unknown field "set.label"/)
    expect(refusal([{ op: 'updateWhere', shapes: { concept: 'databse' }, set: { locked: true } }])).toMatch(/Did you mean "database"/)
    expect(refusal([{ op: 'updateWhere', shapes: { family: 'Robots' }, set: { locked: true } }])).toMatch(/"shapes.family" "Robots" is not one of "Agents"/)
    expect(refusal([{ op: 'updateWhere', shapes: { layer: 'Nowhere' }, set: { locked: true } }])).toMatch(/is not the id or the name of a layer/)
    expect(refusal([{ op: 'updateWhere', shapes: { colour: 'red' }, set: { locked: true } }])).toMatch(/unknown field "shapes.colour"/)
    expect(refusal([{ op: 'updateWhere', shapes: { labelMatches: '(' }, set: { locked: true } }])).toMatch(/is not a regular expression/)
    expect(refusal([{ op: 'updateWhere', connectors: {}, set: { kind: 'box' } }])).toMatch(/unknown field "set.kind"/)
    expect(refusal([{ op: 'updateWhere', shapes: {}, set: { layer: 'Agents' }, everywhere: true }])).toMatch(/cannot be used with "everywhere"/)
  })

  describe('asked with a field named "where"', () => {
    const TEAL = { style: { fill: 'teal' } }
    const FIELDS = 'Fields here: "shapes", "connectors", "set", "everywhere".'
    /** The example as the refusals beside it say it: the sentence for "where" must show the same one. */
    const example = (): string => /like (\{.*\})\.$/.exec(refusal([{ op: 'updateWhere', shapes: {} }]))?.[1] ?? ''
    const way = (): string => `Choose what to change with "shapes" (a rule for shapes) or "connectors" (a rule for connectors), in every diagram at once with "everywhere": true, and put the change in "set", like ${example()}.`

    it('is refused in one line that says which fields take the rule and the change, before its list of fields', () => {
      const message = refusal([{ op: 'updateWhere', where: { concept: 'database' }, set: TEAL }])
      expect(message).toBe(`ops[0] (updateWhere): unknown field "where". ${way()} ${FIELDS}`)
      expect(message).not.toContain('\n')
      expect(message).not.toContain('Did you mean')
    })

    it('is refused with a rule beside it too, and nothing of the drawing changes', () => {
      const doc = factory()
      const lock: Op = { op: 'updateShape', shape: 'Planner', locked: true }
      expect(refusal([lock, { op: 'updateWhere', shapes: { concept: 'database' }, where: { concept: 'queue' }, set: TEAL }], doc)).toBe(`ops[1] (updateWhere): unknown field "where". ${way()} ${FIELDS}`)
      expect(doc).toEqual(factory())
    })

    it('shows an example that is taken as it stands', () => {
      const { results, doc } = applyOps(factory(), [JSON.parse(example())])
      expect(results[0]).toMatchObject({ matched: 2 })
      expect(Object.values(doc.nodes).filter((node) => node.style.fill === swatch('teal')).map((node) => node.label)).toEqual(['Orders DB', 'Users DB'])
    })

    it.each(['wher', 'Where'])('says no such sentence for "%s": its list of fields is the answer', (field) => {
      expect(refusal([{ op: 'updateWhere', [field]: { concept: 'database' }, set: TEAL }])).toBe(`ops[0] (updateWhere): unknown field "${field}". ${FIELDS}`)
    })

    it('says no such sentence on another operation, and addLayer keeps its own "where"', () => {
      expect(refusal([{ op: 'updateShape', shape: 'Planner', where: { concept: 'database' } }])).toMatch(/^ops\[0\] \(updateShape\): unknown field "where"\. Fields here: /)
      expect(applyOps(factory(), [{ op: 'addLayer', name: 'Top', where: 'above' }]).doc.layers.map((layer) => layer.name)).toContain('Top')
    })
  })
})

describe('a shape whose concept changes', () => {
  it('becomes that concept as the document theme draws it, keeping what was made its own', () => {
    const from = applyOps(factory(), [{ op: 'updateShape', shape: 'Planner', style: { bold: true }, size: { width: 300 } }]).doc
    const { doc } = applyOps(from, [{ op: 'updateShape', shape: 'Planner', concept: 'reviewer' }])
    const look = conceptLook(conceptById('reviewer')!, 'tiles')
    const node = Object.values(doc.nodes).find((n) => n.label === 'Planner')!
    expect(node).toMatchObject({ concept: 'reviewer', kind: look.kind, art: look.art })
    expect(node.size).toEqual({ ...look.size, width: 300 })
    expect(node.style.bold).toBe(true)
    clean(doc)
  })

  it('takes the new default label when it still had the old one, and null only clears the tag', () => {
    const made = applyOps(blank(), [{ op: 'addShape', concept: 'database' }])
    const { doc } = applyOps(made.doc, [{ op: 'updateShape', shape: 'n1', concept: 'queue' }])
    expect(doc.nodes.n1.label).toBe(conceptById('queue')!.label)
    expect(doc.nodes.n1.kind).toBe(conceptLook(conceptById('queue')!, 'tiles').kind)
    const cleared = applyOps(doc, [{ op: 'updateShape', shape: 'n1', concept: null }]).doc
    expect(cleared.nodes.n1.concept).toBeUndefined()
    expect(cleared.nodes.n1.kind).toBe(doc.nodes.n1.kind)
  })

  it('cannot be made artwork by kind alone', () => {
    expect(refusal([{ op: 'updateShape', shape: 'Lonely', kind: 'art' }])).toMatch(/becomes artwork through its concept/)
  })
})

describe('shape themes', () => {
  it('setSettings switches the theme of the whole document the way the app does', () => {
    const made = applyOps(factory(), [{ op: 'createSubDiagram', shape: 'Planner' }])
    const sub = made.results[0].id as string
    const from = applyOps(made.doc, [{ op: 'addShape', label: 'Inner', concept: 'orchestrator', diagram: sub }]).doc
    expect(from.nodes.n1).toMatchObject({ kind: 'art', art: 'tiles/orchestrator' })
    const { doc } = applyOps(from, [{ op: 'setSettings', shapeTheme: 'classic' }])
    expect(doc.settings.shapeTheme).toBe('classic')
    expect(doc.nodes.n1.kind).toBe(conceptById('orchestrator')!.kind)
    expect(doc.nodes.n1.art).toBeUndefined()
    expect(Object.values(doc.diagrams![sub].nodes)[0].art).toBeUndefined()
    // Positions, labels and connectors stay.
    expect(doc.nodes.n1.position).toEqual(from.nodes.n1.position)
    expect(Object.keys(doc.edges)).toEqual(Object.keys(from.edges))
    // A shape added afterwards is drawn in the new theme, and the way back restores the pictures.
    const back = applyOps(doc, [{ op: 'addShape', label: 'Late', concept: 'orchestrator' }, { op: 'setSettings', shapeTheme: 'tiles' }]).doc
    expect(back.nodes.n1).toEqual(from.nodes.n1)
    expect(Object.values(back.nodes).find((n) => n.label === 'Late')).toMatchObject({ kind: 'art', art: 'tiles/orchestrator' })
    clean(back)
  })

  it('refuses a theme that does not exist and names the ones that do', () => {
    expect(refusal([{ op: 'setSettings', shapeTheme: 'tile' }])).toMatch(/is not a shape theme\. Did you mean "tiles"\? Themes: .*"classic"/)
  })

  it('the outline and the summary name the theme, and the catalogue is sized for a theme', () => {
    expect(describeDocument(factory())).toMatch(/^Settings: shape theme tiles, background /m)
    expect(summarize(applyOps(factory(), [{ op: 'setSettings', shapeTheme: 'classic' }]).doc).shapeTheme).toBe('classic')
    const tiles = catalogue('tiles')
    const classic = catalogue('classic')
    expect(tiles.theme).toBe('tiles')
    expect(classic.theme).toBe('classic')
    expect(tiles.themes.map((t) => t.id)).toContain('classic')
    const pick = (data: typeof tiles) => data.concepts.find((concept) => concept.id === 'orchestrator')!
    expect(pick(tiles).picture).toBe(true)
    expect(pick(classic).picture).toBe(false)
    expect(pick(tiles).size).toEqual(conceptLook(conceptById('orchestrator')!, 'tiles').size)
    expect(pick(classic).size).toEqual(conceptLook(conceptById('orchestrator')!, 'classic').size)
    expect(catalogue('no-such-theme').theme).toBe(catalogue().theme)
  })
})

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect x="4" y="4" width="112" height="72" rx="8" fill="#3d6dff"/><circle cx="60" cy="40" r="18" fill="#ffffff"/></svg>'

/** The same picture as the artwork format writes it, which is how a document holds it. */
const PLAIN = serializeArtwork(parseArtwork(PICTURE).artwork as Artwork)

describe('addShape with a picture of its own', () => {
  it('makes an artwork shape whose footprint follows the picture', () => {
    const { doc } = applyOps(blank(), [{ op: 'addShape', label: 'Mine', artSvg: PICTURE }])
    expect(doc.nodes.n1).toMatchObject({ kind: 'art', artSvg: PLAIN, label: 'Mine', size: { width: 120, depth: 80 } })
    expect(doc.nodes.n1.art).toBeUndefined()
    expect(describeDocument(doc)).toMatch(/n1 "Mine" \[art, own picture\]/)
    clean(doc)
  })

  it('keeps the picture as it was understood, not the text it was sent', () => {
    const sent =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="alert(1)"><script>alert(1)</script>' +
      '<rect x="0" y="0" width="100" height="100" fill="#f00" onclick="alert(2)"/><image href="http://example.com/x.png" width="10" height="10"/></svg>'
    const { doc, warnings } = applyOps(blank(), [{ op: 'addShape', label: 'Mine', artSvg: sent }])
    const kept = doc.nodes.n1.artSvg ?? ''
    expect(kept).toMatch(/^<svg /)
    expect(kept).toContain('<rect ')
    expect(kept).not.toMatch(/onload|onclick|script|image|example\.com/)
    // What was left out is said, and the document needs no repair when it is read back.
    expect(warnings.some((warning) => /"artSvg"/.test(warning))).toBe(true)
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.repairs).toBe(0)
    expect(read.doc.nodes.n1.artSvg).toBe(kept)
    // What is kept is the plain form: sending that form again keeps it to the letter.
    expect(applyOps(blank(), [{ op: 'addShape', label: 'Mine', artSvg: kept }]).doc.nodes.n1.artSvg).toBe(kept)
    expect(applyOps(blank(), [{ op: 'addShape', label: 'Mine', artSvg: PLAIN }]).doc.nodes.n1.artSvg).toBe(PLAIN)
  })

  it('refuses text that is not artwork, and a kind that contradicts it', () => {
    expect(refusal([{ op: 'addShape', artSvg: '<p>hello</p>' }], blank())).toMatch(/"artSvg" cannot be used as artwork/)
    expect(refusal([{ op: 'addShape', artSvg: PICTURE, kind: 'box' }], blank())).toMatch(/leave "kind" out/)
    expect(refusal([{ op: 'addShape', kind: 'art' }], blank())).toMatch(/needs its picture/)
  })
})

describe('connector ends', () => {
  it('connect takes a side and a place along it for each end', () => {
    const { doc } = applyOps(factory(), [{ op: 'connect', from: 'Jobs', to: 'Lonely', fromSide: 'e', fromOffset: 0.5, toSide: 'n', toOffset: -1 }])
    expect(doc.edges.e5.source).toEqual({ nodeId: 'n6', side: 'e', offset: 0.5 })
    expect(doc.edges.e5.target).toEqual({ nodeId: 'n7', side: 'n', offset: -1 })
    clean(doc)
  })

  it('an offset needs a compass side', () => {
    expect(refusal([{ op: 'connect', from: 'Jobs', to: 'Lonely', fromOffset: 0.5 }])).toMatch(/"fromOffset" says where along a side.*needs "fromSide" to be n, s, e or w \(it is "auto"\)/)
    expect(refusal([{ op: 'connect', from: 'Jobs', to: 'Lonely', toSide: 'up', toOffset: 0.5 }])).toMatch(/"toOffset"/)
    expect(refusal([{ op: 'connect', from: 'Jobs', to: 'Lonely', fromSide: 'e', fromOffset: 2 }])).toMatch(/between -1 and 1/)
    expect(refusal([{ op: 'updateConnector', connector: 'e1', toOffset: 0.2 }])).toMatch(/needs "toSide"/)
  })

  it('updateConnector moves an end along its side, drops the place with the side, and clears it with null', () => {
    const placed = applyOps(factory(), [{ op: 'updateConnector', connector: 'e1', fromSide: 's', fromOffset: 0.25, toSide: 'n', toOffset: 0 }]).doc
    expect(placed.edges.e1.source).toEqual({ nodeId: 'n1', side: 's', offset: 0.25 })
    expect(placed.edges.e1.target).toEqual({ nodeId: 'n2', side: 'n', offset: 0 })
    const moved = applyOps(placed, [{ op: 'updateConnector', connector: 'e1', fromOffset: -0.5 }]).doc
    expect(moved.edges.e1.source.offset).toBe(-0.5)
    const auto = applyOps(placed, [{ op: 'updateConnector', connector: 'e1', fromSide: 'auto', toOffset: null }]).doc
    expect(auto.edges.e1.source).toEqual({ nodeId: 'n1', side: 'auto' })
    expect(auto.edges.e1.target).toEqual({ nodeId: 'n2', side: 'n' })
    clean(auto)
  })

  it('updateConnector re-attaches an end to another shape', () => {
    const placed = applyOps(factory(), [{ op: 'updateConnector', connector: 'e1', toSide: 'n', toOffset: 0.5, waypoints: [{ x: 10, z: 10 }] }]).doc
    const { doc } = applyOps(placed, [{ op: 'updateConnector', connector: 'e1', to: 'Jobs' }])
    // The side, the place and the bends belonged to the old shape.
    expect(doc.edges.e1.target).toEqual({ nodeId: 'n6', side: 'auto' })
    expect(doc.edges.e1.source.nodeId).toBe('n1')
    expect(doc.edges.e1.waypoints).toBeUndefined()
    const sided = applyOps(placed, [{ op: 'updateConnector', connector: { from: 'Planner', to: 'Coder' }, from: 'Reviewer', fromSide: 'w', fromOffset: 0.5 }]).doc
    expect(sided.edges.e1.source).toEqual({ nodeId: 'n3', side: 'w', offset: 0.5 })
    // An end moved onto the shape at the other end: the connector is a loop, and the answer says so.
    const looped = applyOps(factory(), [{ op: 'updateConnector', connector: 'e1', to: 'Planner' }])
    expect(looped.doc.edges.e1).toMatchObject({ source: { nodeId: 'n1' }, target: { nodeId: 'n1', side: 'auto' } })
    expect(looped.results[0].say).toMatch(/^Updated e1 \("Planner" to itself\)\./)
    clean(doc)
  })
})
