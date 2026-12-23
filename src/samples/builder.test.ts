import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, defaultShapeTheme, registerShapeTheme } from '../art/registry'
import { readFactory, simulate } from '../factory/engine'
import { describeChange } from '../factory/simulate'
import { DEFAULT_SETTINGS } from '../model/defaults'
import { connectDefaults, DEFAULT_FACTORY_DOC, defaultLinkRole, LINK_ROLE_STYLE, resolveEdgeFactory } from '../model/factory'
import { layerElevation } from '../model/layers'
import { applyShapeTheme } from '../model/themes'
import type { LinkRole } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { linkSpec, orbitPose, startDiagram } from './builder'
import type { ScenarioSpec } from './builder'
import { call, columns, handOff, on, relation, skipped, uses } from './factory/kit'
import { background, fill, layerTint, lineColor } from './palette'
import { themesUnderTest } from './testThemes'

/** A shape theme for these tests: a 100 by 80 badge for two concepts, nothing for the rest. */
const BADGE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80" data-height="18"><rect x="5" y="5" width="90" height="70" rx="12" ry="12" fill="#4a154b" data-role="body"/></svg>'
registerShapeTheme({ id: 'badges', name: 'Badges', description: 'For tests.' }, { slack: BADGE, 'unit-tests': BADGE })

function twoShapes() {
  const d = startDiagram('Test')
  d.layer('base', { name: 'Base', color: '#5b8cff' })
  d.shape('base', 'a', { at: [-100, 0], label: 'A' })
  d.shape('base', 'b', { at: [100, 20], label: 'B', kind: 'diamond' })
  return d
}

describe('diagram builder', () => {
  it('turns keys into readable ids', () => {
    const d = twoShapes()
    d.link('a', 'b')
    d.link('a', 'b', { key: 'a_to_b_again' })
    d.view('home', 'Home', orbitPose([0, 0, 0], 0, 45, 1000))
    const doc = d.build()
    expect(doc.layers.map((l) => l.id)).toEqual(['l_base'])
    expect(Object.keys(doc.nodes)).toEqual(['n_a', 'n_b'])
    expect(Object.keys(doc.edges)).toEqual(['e_a_to_b', 'e_a_to_b_again'])
    expect(doc.views.map((v) => v.id)).toEqual(['v_home'])
    expect(doc.nodes.n_b).toMatchObject({ kind: 'diamond', label: 'B', layerId: 'l_base', position: { x: 100, z: 20 } })
    expect(doc.edges.e_a_to_b).toMatchObject({ source: { nodeId: 'n_a', side: 'auto' }, target: { nodeId: 'n_b', side: 'auto' } })
  })

  it('stacks layers bottom to top and puts the marked one on the ground', () => {
    const d = startDiagram('Stack')
    d.layer('low', { name: 'Low', color: '#111111' })
    d.layer('mid', { name: 'Mid', color: '#222222', ground: true })
    d.layer('high', { name: 'High', color: '#333333' })
    d.shape('mid', 'a', { at: [0, 0] })
    const doc = d.build()
    expect(doc.layers.map((l) => l.name)).toEqual(['Low', 'Mid', 'High'])
    expect(doc.layers.map((l) => l.color)).toEqual(['#111111', '#222222', '#333333'])
    expect(doc.groundLayerId).toBe('l_mid')
    expect(layerElevation(doc, 'l_low')).toBeLessThan(0)
    expect(layerElevation(doc, 'l_high')).toBeGreaterThan(0)
  })

  it('defaults the ground to the first layer', () => {
    const d = startDiagram('Ground')
    d.layer('one', { name: 'One', color: '#111111' })
    d.layer('two', { name: 'Two', color: '#222222' })
    expect(d.build().groundLayerId).toBe('l_one')
  })

  it('applies settings without sharing them between documents', () => {
    const a = startDiagram('A', { background: '#f3f5f9', sim: { seed: 7 } })
    a.layer('base', { name: 'Base', color: '#5b8cff' })
    const doc = a.build()
    expect(doc.settings.background).toBe('#f3f5f9')
    expect(doc.settings.sim).toEqual({ ...DEFAULT_SETTINGS.sim, seed: 7 })
    expect(doc.settings.gridSize).toBe(DEFAULT_SETTINGS.gridSize)
    expect(DEFAULT_SETTINGS.sim.seed).not.toBe(7)
  })

  it('passes sides, bend points, style and flow through to the connector', () => {
    const d = twoShapes()
    d.link('a', 'b', {
      from: 'e',
      to: 'n',
      via: [[100, 0]],
      label: 'go',
      routing: 'curved',
      style: { dash: 'dashed' },
      flow: { weight: 3 },
    })
    const edge = d.build().edges.e_a_to_b
    expect(edge.source.side).toBe('e')
    expect(edge.target.side).toBe('n')
    expect(edge.waypoints).toEqual([{ x: 100, z: 0 }])
    expect(edge).toMatchObject({ label: 'go', routing: 'curved', flow: { weight: 3 } })
    expect(edge.style.dash).toBe('dashed')
  })

  it('puts an end somewhere along its side when asked to, and in the middle when not', () => {
    const d = twoShapes()
    d.link('a', 'b', { from: 'n', fromOffset: -0.5, to: 'w' })
    d.link('a', 'b', { key: 'back', from: 'e', to: 'n', toOffset: 0.25 })
    d.link('a', 'b', { key: 'plain', from: 'e', to: 'w' })
    // An offset means nothing on a side the router picks: the document does not carry one there.
    d.link('a', 'b', { key: 'auto', fromOffset: 0.5 })
    const { edges } = d.build()
    expect(edges.e_a_to_b.source).toEqual({ nodeId: 'n_a', side: 'n', offset: -0.5 })
    expect(edges.e_a_to_b.target).toEqual({ nodeId: 'n_b', side: 'w' })
    expect(edges.e_back.source).toEqual({ nodeId: 'n_a', side: 'e' })
    expect(edges.e_back.target).toEqual({ nodeId: 'n_b', side: 'n', offset: 0.25 })
    expect(edges.e_plain.source).toEqual({ nodeId: 'n_a', side: 'e' })
    expect(edges.e_auto.source).toEqual({ nodeId: 'n_a', side: 'auto' })
  })

  it('lays a loop where a link from a shape to itself says its logic, and refuses a logic between two shapes', () => {
    const d = twoShapes()
    d.link('a', 'a', { label: 'again', logic: 'recursive' })
    expect(() => d.link('a', 'b', { logic: 'recursive' })).toThrow(/says a logic and joins two shapes/)
    expect(d.build().edges.e_a_to_a).toMatchObject({ source: { nodeId: 'n_a' }, target: { nodeId: 'n_a' }, label: 'again', logic: 'recursive' })
  })

  it('refuses duplicates and dangling references', () => {
    const d = twoShapes()
    expect(() => d.layer('base', { name: 'Again', color: '#000000' })).toThrow(/layer "base" is defined twice/)
    expect(() => d.shape('base', 'a', { at: [0, 0] })).toThrow(/shape "a" is defined twice/)
    expect(() => d.shape('nowhere', 'c', { at: [0, 0] })).toThrow(/unknown layer "nowhere"/)
    expect(() => d.link('a', 'missing')).toThrow(/unknown shape "missing"/)
    expect(() => d.link('missing', 'a')).toThrow(/unknown shape "missing"/)
    expect(() => d.link('a', 'a')).toThrow(/joins a shape to itself/)
    d.link('a', 'b')
    expect(() => d.link('a', 'b')).toThrow(/defined twice/)
    d.view('v', 'View', orbitPose([0, 0, 0], 0, 45, 1000))
    expect(() => d.view('v', 'Again', orbitPose([0, 0, 0], 0, 45, 1000))).toThrow(/view "v" is defined twice/)
    expect(() => startDiagram('Empty').build()).toThrow(/has no layers/)
  })

  it('writes the state that a shape says, a ready word or any other short one, on that shape alone, and refuses a text that is no state', () => {
    const d = twoShapes()
    d.shape('base', 'c', { at: [300, 0], label: 'C', state: 'planned' })
    d.shape('base', 'd', { at: [500, 0], label: 'D', state: 'on order' })
    expect(() => d.shape('base', 'e', { at: [700, 0], state: ' planned ' })).toThrow(/shape "e" says the state " planned ", which a drawing does not keep as written/)
    expect(() => d.shape('base', 'f', { at: [700, 0], state: 'x'.repeat(25) })).toThrow(/shape "f" says the state/)
    const { nodes } = d.build()
    expect([nodes.n_c.state, nodes.n_d.state]).toEqual(['planned', 'on order'])
    expect(Object.values(nodes).filter((node) => 'state' in node).map((node) => node.id)).toEqual(['n_c', 'n_d'])
  })
})

describe('sub-diagrams', () => {
  /** A root with two services, and one diagram that both of them explode into. */
  function withInside() {
    const d = twoShapes()
    const inside = d.diagram('inside_service', 'Inside a service')
    inside.layer('code', { name: 'Code', color: '#2fc5a0' })
    inside.layer('data', { name: 'Data', color: '#f6a23c', ground: true })
    inside.shape('code', 'handler', { at: [0, 0], label: 'Handler' })
    inside.shape('data', 'table', { at: [0, 200], kind: 'cylinder', label: 'Table' })
    inside.link('handler', 'table', { from: 's', to: 'n' })
    inside.view('home', 'Home', orbitPose([0, 0, 0], 0, 45, 1000))
    return { d, inside }
  }

  it('leaves `diagrams` out of a document that has none', () => {
    const doc = twoShapes().build()
    expect('diagrams' in doc).toBe(false)
    expect(doc.nodes.n_a.explodesTo).toBeUndefined()
  })

  it('files a sub-diagram under a readable id, with its own layers, shapes, connectors and views', () => {
    const { d } = withInside()
    d.explode('a', 'inside_service')
    const doc = d.build()
    expect(Object.keys(doc.diagrams ?? {})).toEqual(['g_inside_service'])
    const sub = doc.diagrams!.g_inside_service
    expect(sub).toMatchObject({ id: 'g_inside_service', name: 'Inside a service', groundLayerId: 'l_inside_service_data' })
    expect(sub.layers.map((l) => [l.id, l.name])).toEqual([
      ['l_inside_service_code', 'Code'],
      ['l_inside_service_data', 'Data'],
    ])
    expect(Object.keys(sub.nodes)).toEqual(['n_inside_service_handler', 'n_inside_service_table'])
    expect(sub.nodes.n_inside_service_table).toMatchObject({ kind: 'cylinder', layerId: 'l_inside_service_data', position: { x: 0, z: 200 } })
    expect(Object.keys(sub.edges)).toEqual(['e_inside_service_handler_to_table'])
    expect(sub.edges.e_inside_service_handler_to_table).toMatchObject({
      source: { nodeId: 'n_inside_service_handler', side: 's' },
      target: { nodeId: 'n_inside_service_table', side: 'n' },
    })
    expect(sub.views.map((v) => v.id)).toEqual(['v_inside_service_home'])
    // The root is untouched by what went into the sub-diagram.
    expect(Object.keys(doc.nodes)).toEqual(['n_a', 'n_b'])
    expect(doc.layers.map((l) => l.id)).toEqual(['l_base'])
  })

  it('lets several shapes share one sub-diagram', () => {
    const { d } = withInside()
    d.explode(['a', 'b'], 'inside_service')
    const doc = d.build()
    expect(doc.nodes.n_a.explodesTo).toBe('g_inside_service')
    expect(doc.nodes.n_b.explodesTo).toBe('g_inside_service')
    expect(Object.keys(doc.diagrams ?? {})).toHaveLength(1)
  })

  it('lets a shape inside a sub-diagram explode further', () => {
    const { d, inside } = withInside()
    d.explode('a', 'inside_service')
    const deeper = d.diagram('inside_table', 'Inside the table')
    deeper.layer('rows', { name: 'Rows', color: '#5b8cff' })
    deeper.shape('rows', 'row', { at: [0, 0] })
    inside.explode('table', 'inside_table')
    const doc = d.build()
    expect(doc.diagrams!.g_inside_service.nodes.n_inside_service_table.explodesTo).toBe('g_inside_table')
    expect(Object.keys(doc.diagrams!)).toEqual(['g_inside_service', 'g_inside_table'])
  })

  it('keeps keys local to their diagram, and ids unique in the whole document', () => {
    const d = twoShapes()
    const inside = d.diagram('inside', 'Inside')
    // The same keys as in the root are fine: they become different ids.
    inside.layer('base', { name: 'Base', color: '#5b8cff' })
    inside.shape('base', 'a', { at: [0, 0] })
    inside.shape('base', 'b', { at: [300, 0] })
    inside.link('a', 'b')
    d.link('a', 'b')
    d.explode('a', 'inside')
    const doc = d.build()
    expect(Object.keys(doc.edges)).toEqual(['e_a_to_b'])
    expect(Object.keys(doc.diagrams!.g_inside.edges)).toEqual(['e_inside_a_to_b'])
    expect(doc.diagrams!.g_inside.edges.e_inside_a_to_b.source.nodeId).toBe('n_inside_a')

    // A root key that happens to spell out a sub-diagram's id is refused instead of shipping two shapes with one id.
    const clash = twoShapes()
    clash.shape('base', 'inside_a', { at: [400, 0] })
    const sub = clash.diagram('inside', 'Inside')
    sub.layer('base', { name: 'Base', color: '#5b8cff' })
    expect(() => sub.shape('base', 'a', { at: [0, 0] })).toThrow(/the id "n_inside_a" is used twice in the diagram "inside"/)
  })

  it('refuses sub-diagrams that are broken or that nobody could open', () => {
    const { d, inside } = withInside()
    expect(() => d.diagram('inside_service', 'Again')).toThrow(/diagram "inside_service" is defined twice/)
    expect(() => d.diagram('nameless', '  ')).toThrow(/diagram "nameless" has no name/)
    expect(() => d.explode('a', 'nowhere')).toThrow(/explode into the unknown diagram "nowhere"/)
    expect(() => d.explode('missing', 'inside_service')).toThrow(/unknown shape "missing" explodes into "inside_service"/)
    expect(() => inside.explode('handler', 'inside_service')).toThrow(/explodes into the diagram it is in/)
    expect(() => inside.shape('nowhere', 'x', { at: [0, 0] })).toThrow(/unknown layer "nowhere" in the diagram "inside_service"/)
    expect(() => inside.link('handler', 'missing')).toThrow(/unknown shape "missing" in the diagram "inside_service"/)
    // Nothing explodes into it yet.
    expect(() => d.build()).toThrow(/no shape explodes into the diagram "inside_service"/)
    d.explode('a', 'inside_service')
    expect(() => d.explode('a', 'inside_service')).toThrow(/shape "a" explodes into two diagrams/)
    expect(() => d.build()).not.toThrow()

    const empty = twoShapes()
    empty.diagram('hollow', 'Hollow')
    empty.explode('a', 'hollow')
    expect(() => empty.build()).toThrow(/diagram "hollow" has no layers/)
  })

  it('refuses a sub-diagram that only its own descendants lead to', () => {
    const d = twoShapes()
    const one = d.diagram('one', 'One')
    one.layer('base', { name: 'Base', color: '#5b8cff' })
    one.shape('base', 'x', { at: [0, 0] })
    const two = d.diagram('two', 'Two')
    two.layer('base', { name: 'Base', color: '#5b8cff' })
    two.shape('base', 'y', { at: [0, 0] })
    // The two point at each other, but nothing in the root points at either.
    one.explode('x', 'two')
    two.explode('y', 'one')
    expect(() => d.build()).toThrow(/no shape explodes into the diagram "one"/)
  })

  it('says where a connector goes in and comes out one level down: `toInside` and `fromInside` name a shape of the diagram that its end explodes into, by the key it has there', () => {
    const { d } = withInside()
    d.explode(['a', 'b'], 'inside_service')
    d.link('a', 'b', { fromInside: 'table', toInside: 'handler' })
    const edge = d.build().edges.e_a_to_b
    expect(edge.source).toMatchObject({ nodeId: 'n_a', inside: 'n_inside_service_table' })
    expect(edge.target).toMatchObject({ nodeId: 'n_b', inside: 'n_inside_service_handler' })
  })

  it('looks a way in up when the document is built, so a connector may be drawn before its shape explodes; an end that says none has no `inside`', () => {
    const { d } = withInside()
    d.link('a', 'b', { toInside: 'handler' })
    d.link('b', 'a')
    d.explode('b', 'inside_service')
    const { e_a_to_b: said, e_b_to_a: unsaid } = d.build().edges
    expect(said.target.inside).toBe('n_inside_service_handler')
    expect([said.source, unsaid.source, unsaid.target].map((end) => 'inside' in end)).toEqual([false, false, false])
  })

  it('refuses a way in at a shape that explodes into no diagram, and one that names no shape of the diagram inside', () => {
    const { d } = withInside()
    d.explode('a', 'inside_service')
    d.link('a', 'b', { toInside: 'handler' })
    expect(() => d.build()).toThrow(/connector "a_to_b" names the shape "handler" inside "b", which explodes into no diagram/)
    const { d: other } = withInside()
    other.explode('a', 'inside_service')
    other.link('b', 'a', { toInside: 'missing' })
    expect(() => other.build()).toThrow(/connector "b_to_a" names the unknown shape "missing" in the diagram "inside_service"/)
    // A connector of a diagram inside says where it is.
    const { d: deep, inside } = withInside()
    deep.explode('a', 'inside_service')
    inside.link('table', 'handler', { toInside: 'row' })
    expect(() => deep.build()).toThrow(/connector "table_to_handler" in the diagram "inside_service" names the shape "row" inside "handler", which explodes into no diagram/)
  })
})

describe('linkSpec', () => {
  it('merges style and flow instead of replacing them', () => {
    const merged = linkSpec(
      { style: { color: '#2f5fd0', dash: 'dashed' }, flow: { speed: 320 } },
      { flow: { weight: 0.6 } },
      { from: 'e', to: 'w', style: { arrowEnd: 'none' } },
    )
    expect(merged).toEqual({
      from: 'e',
      to: 'w',
      style: { color: '#2f5fd0', dash: 'dashed', arrowEnd: 'none' },
      flow: { speed: 320, weight: 0.6 },
    })
  })

  it('leaves its inputs alone', () => {
    const preset = { style: { dash: 'dashed' as const }, flow: { speed: 320 } }
    linkSpec(preset, { style: { color: '#000000' }, flow: { weight: 2 } })
    expect(preset).toEqual({ style: { dash: 'dashed' }, flow: { speed: 320 } })
  })
})

describe('orbitPose', () => {
  it('looks from the south at azimuth 0 and from the east at 90', () => {
    expect(orbitPose([0, 0, 0], 0, 0, 1000).position).toEqual([0, 0, 1000])
    expect(orbitPose([0, 0, 0], 90, 0, 1000).position).toEqual([1000, 0, 0])
  })

  it('rises with elevation and keeps its distance from the target', () => {
    const pose = orbitPose([100, 50, -200], 30, 35, 2000)
    expect(pose.target).toEqual([100, 50, -200])
    expect(pose.position[1]).toBeGreaterThan(50)
    const d = Math.hypot(pose.position[0] - 100, pose.position[1] - 50, pose.position[2] + 200)
    expect(d).toBeGreaterThan(1998)
    expect(d).toBeLessThan(2002)
    expect(pose.projection).toBe('perspective')
    expect(pose.zoom).toBe(1)
  })
})

describe('palette lookups', () => {
  it('finds colours by id', () => {
    expect(fill('red')).toBe('#ff6b63')
    expect(lineColor('blue')).toBe('#2f5fd0')
    expect(background('paper')).toBe('#f3f5f9')
    expect(layerTint('blue')).toBe('#5b8cff')
  })

  it('throws on a name it does not know rather than falling back', () => {
    expect(() => fill('mauve')).toThrow(/Unknown fill colour "mauve"/)
    expect(() => lineColor('mauve')).toThrow(/Unknown line colour/)
    expect(() => background('mauve')).toThrow(/Unknown background preset/)
  })
})

describe('shape themes', () => {
  function inTheme(theme: string | undefined) {
    const d = startDiagram('Themed', { shapeTheme: theme })
    d.layer('base', { name: 'Base', color: '#5b8cff' })
    return d
  }

  it('starts in the theme new diagrams start in, unless it is given one', () => {
    expect(inTheme(undefined).build().settings.shapeTheme).toBe(defaultShapeTheme())
    expect(inTheme(CLASSIC_THEME).build().settings.shapeTheme).toBe(CLASSIC_THEME)
    expect(inTheme('badges').build().settings.shapeTheme).toBe('badges')
    // A theme this build does not have is drawn with the basic shapes, and the document says so.
    expect(inTheme('no-such-theme').build().settings.shapeTheme).toBe(CLASSIC_THEME)
  })

  it('leaves a setting that is passed as undefined at its default', () => {
    const doc = startDiagram('Defaults', { background: undefined, layerSpacing: undefined, gridSize: 40 })
    doc.layer('base', { name: 'Base', color: '#5b8cff' })
    expect(doc.build().settings).toMatchObject({ background: DEFAULT_SETTINGS.background, layerSpacing: DEFAULT_SETTINGS.layerSpacing, gridSize: 40 })
  })

  it('draws a concept shape the way the theme of the document draws it', () => {
    const d = inTheme('badges')
    d.shape('base', 'slack', { concept: 'slack', at: [0, 0] })
    expect(d.build().nodes.n_slack).toMatchObject({
      kind: 'art',
      art: 'badges/slack',
      concept: 'slack',
      label: 'Slack',
      size: { width: 100, depth: 80, height: 18 },
      position: { x: 0, z: 0 },
    })
    const classic = inTheme(CLASSIC_THEME)
    classic.shape('base', 'slack', { concept: 'slack', at: [0, 0] })
    expect(classic.build().nodes.n_slack).toMatchObject({ kind: 'roundedBox', concept: 'slack' })
    expect(classic.build().nodes.n_slack.art).toBeUndefined()
  })

  it('leaves alone what the theme does not draw: other concepts, plain shapes, shapes with artwork of their own', () => {
    const d = inTheme('badges')
    d.shape('base', 'db', { concept: 'database', at: [0, 0] })
    d.shape('base', 'box', { label: 'Plain', at: [300, 0] })
    d.shape('base', 'own', { artSvg: BADGE, label: 'Mine', at: [600, 0] })
    const { nodes } = d.build()
    expect(nodes.n_db.kind).toBe('cylinder')
    expect(nodes.n_box.kind).toBe('roundedBox')
    expect(nodes.n_own).toMatchObject({ kind: 'art', artSvg: BADGE })
    expect(nodes.n_own.art).toBeUndefined()
  })

  it('carries an even resize of a concept shape over to its artwork, and keeps colours that were chosen', () => {
    // The basic Slack shape is 130 by 70: twice that, in a colour of its own.
    const spec = { concept: 'slack', at: [0, 0], size: { width: 260, depth: 140 }, style: { fill: '#123456' } } as const
    const d = inTheme('badges')
    d.shape('base', 'slack', spec)
    const node = d.build().nodes.n_slack
    expect(node.size).toMatchObject({ width: 200, depth: 160 })
    expect(node.style.fill).toBe('#123456')
  })

  it('builds exactly what switching the finished diagram to the theme would give, and back', () => {
    const build = (theme: string) => {
      const d = inTheme(theme)
      d.shape('base', 'slack', { concept: 'slack', at: [0, 0], size: { width: 260, depth: 140 } })
      d.shape('base', 'tests', { concept: 'unit-tests', label: 'Tests', at: [300, 0], style: { fontSize: 20 } })
      d.shape('base', 'db', { concept: 'database', at: [600, 0] })
      d.link('slack', 'tests', { from: 'e', to: 'w' })
      const inside = d.diagram('inside', 'Inside')
      inside.layer('base', { name: 'Base', color: '#5b8cff' })
      inside.shape('base', 'slack', { concept: 'slack', at: [0, 0] })
      d.explode('db', 'inside')
      return { ...d.build(), id: '' }
    }
    expect(applyShapeTheme(build(CLASSIC_THEME), 'badges')).toEqual(build('badges'))
    expect(applyShapeTheme(build('badges'), CLASSIC_THEME)).toEqual(build(CLASSIC_THEME))
    // The diagram inside is in the theme too.
    expect(build('badges').diagrams!.g_inside.nodes.n_inside_slack.kind).toBe('art')
  })
})

describe('the AI factory in the builder', () => {
  /** An agent that asks a person and a model, with a reviewer after it. */
  function line() {
    const d = startDiagram('Line', { shapeTheme: CLASSIC_THEME })
    d.layer('base', { name: 'Base', color: '#5b8cff' })
    d.shape('base', 'ticket', { concept: 'new-ticket', at: [-480, 0] })
    d.shape('base', 'agent', { concept: 'ephemeral-agent', at: [-240, 0], factory: { laps: 3 } })
    d.shape('base', 'model', { concept: 'bedrock', at: [0, 240] })
    d.shape('base', 'reviewer', { concept: 'reviewer', at: [0, 0] })
    d.link('ticket', 'agent', { from: 'e', to: 'w', factory: { role: 'flow' } })
    d.link('agent', 'model', { from: 'e', to: 'n', via: [[0, 0]], factory: { role: 'call', times: 4 } })
    d.link('agent', 'reviewer', { from: 'e', to: 'w', factory: { role: 'flow' } })
    return d
  }

  it('stores what a shape does in a run only when it is given', () => {
    const doc = line().build()
    expect(doc.nodes.n_agent.factory).toEqual({ laps: 3 })
    expect(doc.nodes.n_ticket.factory).toBeUndefined()
    expect(doc.nodes.n_model.factory).toBeUndefined()
  })

  it("stores a connector's role only where the model's rules would read it as something else", () => {
    const doc = line().build()
    // A trigger to an agent is a hand-off and an agent to a model is a call by the rules: nothing to store.
    expect(doc.edges.e_ticket_to_agent.factory).toBeUndefined()
    expect(doc.edges.e_agent_to_model.factory).toEqual({ times: 4 })
    // An agent to a person reads as a call: the hand-off that was meant is stored.
    expect(doc.edges.e_agent_to_reviewer.factory).toEqual({ role: 'flow' })
  })

  it('takes a role back that another stored role makes needless: an agent posts a message, which goes on to a conversation', () => {
    // The reference's connectors 31 and 32, with the hand-off that brings a turn to the agent. With nothing stored
    // the message is handed on to the conversation, so the post is a step of a line and the agent hands the work
    // to it (3.2, rule 5): both read otherwise than they are meant.
    const drawn = (postFirst: boolean) => {
      const d = startDiagram('Posts', { shapeTheme: CLASSIC_THEME })
      d.layer('base', { name: 'Base', color: '#5b8cff' })
      d.shape('base', 'conversation', { concept: 'conversation', at: [-240, 0] })
      d.shape('base', 'agent', { concept: 'always-on-agent', at: [0, 0] })
      d.shape('base', 'mail', { concept: 'ephemeral-agent', at: [240, 0] })
      d.shape('base', 'post', { concept: 'post-message', at: [0, 240] })
      d.link('conversation', 'agent', { factory: { role: 'flow' } })
      // Drawn in either order: which of the two comes first in the document changes nothing.
      if (postFirst) d.link('agent', 'post', { factory: { role: 'call', times: 2 } })
      d.link('post', 'conversation', { factory: { role: 'call' } })
      if (!postFirst) d.link('agent', 'post', { factory: { role: 'call', times: 2 } })
      // A second agent that posts (the reference's connector 48), with nothing else set on its connector.
      d.link('mail', 'post', { factory: { role: 'call' } })
      return d.build()
    }
    for (const postFirst of [true, false]) {
      const doc = drawn(postFirst)
      // With nothing stored all of them would be hand-offs, so a round stores a call on the three that are meant
      // as calls; two of those are then needless.
      const bare = { ...doc, edges: Object.fromEntries(Object.values(doc.edges).map((edge) => [edge.id, { ...edge, factory: undefined }])) }
      expect(Object.values(bare.edges).map((edge) => defaultLinkRole(bare, edge))).toEqual(['flow', 'flow', 'flow', 'flow'])
      // Every connector is what it was meant to be.
      expect(Object.fromEntries(Object.values(doc.edges).map((edge) => [edge.id, resolveEdgeFactory(doc, edge).role]))).toEqual({
        e_conversation_to_agent: 'flow',
        e_agent_to_post: 'call',
        e_post_to_conversation: 'call',
        e_mail_to_post: 'call',
      })
      // One role is stored, on the connector the rules read otherwise in the finished drawing: once the post
      // is a call into the conversation it hands no work on, and what an agent does by asking is a call.
      expect(doc.edges.e_post_to_conversation.factory).toStrictEqual({ role: 'call' })
      // What else was set on a connector stays; a connector with nothing else set stores nothing at all.
      expect(doc.edges.e_agent_to_post.factory).toStrictEqual({ times: 2 })
      expect(Object.hasOwn(doc.edges.e_mail_to_post, 'factory')).toBe(false)
      expect(Object.hasOwn(doc.edges.e_conversation_to_agent, 'factory')).toBe(false)
      for (const edge of Object.values(doc.edges)) if (edge.factory?.role !== undefined) expect(defaultLinkRole(doc, edge), edge.id).not.toBe(edge.factory.role)
    }
  })

  it('merges what presets say about a run, like their style and flow', () => {
    expect(linkSpec({ factory: { role: 'call' } }, { factory: { times: 2 } }, { style: { dash: 'dashed' } })).toEqual({
      factory: { role: 'call', times: 2 },
      style: { dash: 'dashed' },
    })
  })

  it('has no AI factory part until a scenario is added', () => {
    expect(line().build().factory).toBeUndefined()
  })

  it('gives a drawing with a scenario an AI factory part of four lists and no key of an older file', () => {
    const runs = line()
    runs.scenario('one', { name: 'One ticket', about: 'A ticket goes through.' })
    const part = runs.build().factory
    expect(Object.keys(part ?? {}).sort()).toEqual(['kept', 'kinds', 'office', 'scenarios'])
    expect(part).toMatchObject({ scenarios: [{ id: 's_one' }], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] })
  })

  it('turns a scenario into ids: the scenario, its steps, the shapes and connectors it names', () => {
    const d = line()
    d.scenario('told', {
      name: 'One ticket',
      about: 'A ticket goes to the agent and on to a person.',
      steps: [
        { hop: 'ticket_to_agent', say: 'A ticket comes in.', title: 'In' },
        { hop: ['agent_to_model'], say: 'The agent asks a model.', label: 'draft' },
        { at: 'reviewer', say: 'A person is next.' },
      ],
    })
    d.scenario('week', {
      name: 'A busy week',
      about: 'Tickets all week.',
      load: 'stream',
      starts: [{ at: 'agent', count: 3 }],
      changes: [
        { shape: 'reviewer', set: { workers: 3 }, say: 'Three reviewers' },
        { link: 'agent_to_model', set: { times: 8 }, from: 60 },
        { concept: 'bedrock', set: { takes: 12 } },
      ],
      expects: [{ measure: 'line', at: 'reviewer', is: 'under', value: 5, say: 'A short line' }],
      clock: { lasts: 3600 },
    })
    const factory = d.build().factory!
    expect(factory).toMatchObject({ kinds: [], kept: [], office: { from: 9, to: 17, weekends: false } })
    expect(factory.scenarios.map((s) => s.id)).toEqual(['s_told', 's_week'])
    const [told, week] = factory.scenarios
    expect(told).toMatchObject({ name: 'One ticket', load: 'one', starts: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } })
    expect(told.steps).toEqual([
      { id: 's_told_1', hops: [{ edge: 'e_ticket_to_agent' }], say: 'A ticket comes in.', title: 'In' },
      { id: 's_told_2', hops: [{ edge: 'e_agent_to_model', label: 'draft' }], say: 'The agent asks a model.' },
      { id: 's_told_3', hops: [], say: 'A person is next.', at: { node: 'n_reviewer' } },
    ])
    expect(week.load).toBe('stream')
    expect(week.clock).toEqual({ day: 0, hour: 9, lasts: 3600, seed: 1 })
    expect(week.starts).toEqual([{ at: { node: 'n_agent' }, when: 0, count: 3 }])
    expect(week.changes).toEqual([
      { target: { node: 'n_reviewer' }, set: { workers: 3 }, say: 'Three reviewers' },
      { target: { edge: 'e_agent_to_model' }, set: { times: 8 }, from: 60 },
      { target: { concept: 'bedrock' }, set: { takes: 12 } },
    ])
    expect(week.expects).toEqual([{ measure: 'line', at: { node: 'n_reviewer' }, is: 'under', value: 5, say: 'A short line' }])
  })

  it('refuses a scenario that names what is not in the diagram, has no words, or is defined twice', () => {
    const scenario = { name: 'One ticket', about: 'A ticket goes through.' }
    expect(() => line().scenario('a', { ...scenario, steps: [{ hop: 'agent_to_nowhere', say: 'It goes.' }] })).toThrow(/unknown connector "agent_to_nowhere"/)
    expect(() => line().scenario('a', { ...scenario, starts: [{ at: 'nobody' }] })).toThrow(/unknown shape "nobody"/)
    expect(() => line().scenario('a', { ...scenario, changes: [{ set: { workers: 2 } }] })).toThrow(/one shape, one connector or one concept/)
    expect(() => line().scenario('a', { ...scenario, about: '' })).toThrow(/needs a name and a sentence/)
    const d = line()
    d.scenario('a', scenario)
    expect(() => d.scenario('a', scenario)).toThrow(/defined twice/)
  })

  it('refuses a step that says nothing and moves nothing, and a fold with no step before it', () => {
    const scenario = { name: 'One ticket', about: 'A ticket goes through.' }
    // No hop and no caption: there is nothing to tell.
    expect(() => line().scenario('a', { ...scenario, steps: [{ say: ' ' }] })).toThrow(/step 1 of scenario "a" has no caption and no hop/)
    expect(() => line().scenario('a', { ...scenario, steps: [{ hop: 'ticket_to_agent', say: 'In.' }, { at: 'agent', say: '' }] })).toThrow(
      /step 2 of scenario "a" has no caption and no hop/,
    )
    expect(() => line().scenario('a', { ...scenario, steps: [{ hop: [], say: '' }] })).toThrow(/no caption and no hop/)
    // A fold is told with the step before it: the first step has none.
    expect(() => line().scenario('a', { ...scenario, steps: [{ hop: 'ticket_to_agent', say: ' ' }] })).toThrow(
      /step 1 of scenario "a" is a fold \(a hop with no caption\), and there is no step before it/,
    )
    expect(() => line().scenario('a', { ...scenario, steps: [{ hop: 'ticket_to_agent', say: 'In.' }, { hop: 'agent_to_model', say: '' }] })).not.toThrow()
  })

  it('refuses a shape to bring onto the stage that is not in the diagram', () => {
    const scenario = { name: 'One ticket', about: 'A ticket goes through.' }
    expect(() => line().scenario('a', { ...scenario, steps: [{ hop: 'ticket_to_agent', say: 'In.', shows: ['agent', 'nobody'] }] })).toThrow(
      /"shows" of step 1 of scenario "a" names the unknown shape "nobody"/,
    )
  })

  it('refuses a what-if with no name, with nothing to change, with the key of another, or with a moment in a change', () => {
    const scenario = { name: 'One ticket', about: 'A ticket goes through.' }
    const two = { shape: 'reviewer', set: { workers: 2 } }
    const whatIf = (changes: ScenarioSpec['changes'], name = 'A second reviewer') => ({ ...scenario, whatIfs: [{ key: 'second', name, changes: changes ?? [] }] })
    expect(() => line().scenario('a', whatIf([two], ' '))).toThrow(/what-if "second" of scenario "a" needs a name and something to change/)
    expect(() => line().scenario('a', whatIf([]))).toThrow(/needs a name and something to change/)
    expect(() => line().scenario('a', whatIf([{ set: { workers: 2 } }]))).toThrow(/one shape, one connector or one concept/)
    expect(() => line().scenario('a', whatIf([{ shape: 'nobody', set: { workers: 2 } }]))).toThrow(/unknown shape "nobody"/)
    // A what-if holds for the whole run (3.1): a moment in one of its changes would never be read.
    expect(() => line().scenario('a', whatIf([{ ...two, from: 60 }]))).toThrow(/a change of what-if "second" of scenario "a" has a "from" or an "until"/)
    expect(() => line().scenario('a', whatIf([two, { link: 'agent_to_model', set: { times: 2 }, until: 0 }]))).toThrow(/a "from" or an "until"/)
    expect(() =>
      line().scenario('a', {
        ...scenario,
        whatIfs: [
          { key: 'second', name: 'A second reviewer', changes: [two] },
          { key: 'second', name: 'Three reviewers', changes: [{ shape: 'reviewer', set: { workers: 3 } }] },
        ],
      }),
    ).toThrow(/scenario "a" has two what-ifs with one key/)
    // The scenario's own changes may have a moment, as before.
    expect(() => line().scenario('a', { ...scenario, changes: [{ ...two, from: 60, until: 120 }] })).not.toThrow()
  })

  /** A scenario with everything 3.1 gives one: a start of three with a name, a fold, notes, shapes that arrive, two what-ifs. */
  const everything: ScenarioSpec = {
    name: 'A ticket in a busy week',
    about: 'A ticket goes to the agent and on to a person.',
    load: 'stream',
    starts: [{ at: 'ticket', count: 3, label: 'Fix the login timeout' }, { at: 'agent', when: 60 }],
    steps: [
      { hop: 'ticket_to_agent', say: 'A ticket comes in.', title: 'In', notes: 'Say who files the tickets.', shows: ['ticket', 'agent'] },
      { hop: 'agent_to_model', say: '' },
      { hop: 'agent_to_reviewer', say: '  ', shows: ['reviewer'] },
      { at: 'reviewer', say: 'A person is next.', shows: [] },
    ],
    whatIfs: [
      { key: 'second_reviewer', name: 'A second reviewer', changes: [{ shape: 'reviewer', set: { workers: 2 } }] },
      {
        key: 'slower_model',
        name: 'A slower model',
        about: 'The model takes three times as long.',
        changes: [{ concept: 'bedrock', set: { takes: 18 }, say: 'Three times as slow' }, { link: 'agent_to_model', set: { times: 2 } }],
      },
    ],
    clock: { lasts: 3600 },
  }

  it('writes the name of the lead, the notes of a step, the shapes it brings onto the stage, and a fold', () => {
    const d = line()
    d.scenario('all', everything)
    const [all] = d.build().factory!.scenarios
    // The label is the first one's: with a count of three the other two are named by their kind and number (3.1).
    expect(all.starts).toStrictEqual([{ at: { node: 'n_ticket' }, when: 0, count: 3, label: 'Fix the login timeout' }, { at: { node: 'n_agent' }, when: 60 }])
    expect(all.steps).toStrictEqual([
      { id: 's_all_1', hops: [{ edge: 'e_ticket_to_agent' }], say: 'A ticket comes in.', title: 'In', notes: 'Say who files the tickets.', shows: [{ node: 'n_ticket' }, { node: 'n_agent' }] },
      // A fold: its hop, and a caption that is empty whatever blank was written.
      { id: 's_all_2', hops: [{ edge: 'e_agent_to_model' }], say: '' },
      { id: 's_all_3', hops: [{ edge: 'e_agent_to_reviewer' }], say: '', shows: [{ node: 'n_reviewer' }] },
      // An empty list of shapes is not written: it would say that the story brings its shapes on.
      { id: 's_all_4', hops: [], say: 'A person is next.', at: { node: 'n_reviewer' } },
    ])
  })

  it('keeps what-ifs with their scenario under ids of their own, and writes no list where there are none', () => {
    const d = line()
    d.scenario('all', everything)
    d.scenario('plain', { name: 'One ticket', about: 'A ticket goes through.', starts: [{ at: 'ticket' }], steps: [{ hop: 'ticket_to_agent', say: 'In.' }] })
    const [all, plain] = d.build().factory!.scenarios
    expect(all.whatIfs).toStrictEqual([
      { id: 'w_second_reviewer', name: 'A second reviewer', changes: [{ target: { node: 'n_reviewer' }, set: { workers: 2 } }] },
      {
        id: 'w_slower_model',
        name: 'A slower model',
        about: 'The model takes three times as long.',
        changes: [
          { target: { concept: 'bedrock' }, set: { takes: 18 }, say: 'Three times as slow' },
          { target: { edge: 'e_agent_to_model' }, set: { times: 2 } },
        ],
      },
    ])
    // Nothing is written that was not said: no list of what-ifs, no label, no notes, no shapes.
    expect(Object.keys(plain).sort()).toEqual(['about', 'changes', 'clock', 'expects', 'id', 'load', 'name', 'starts', 'steps'])
    expect(plain.starts).toStrictEqual([{ at: { node: 'n_ticket' }, when: 0 }])
    expect(plain.steps).toStrictEqual([{ id: 's_plain_1', hops: [{ edge: 'e_ticket_to_agent' }], say: 'In.' }])
  })

  it('writes no words that are only blanks, and none with blanks round them: a name for the lead, notes, a title, a sentence', () => {
    const d = line()
    d.scenario('blank', {
      name: 'One ticket',
      about: 'A ticket goes through.',
      // A label of three blanks is no name: the first of the three is named by its kind and number, like the others.
      starts: [{ at: 'ticket', count: 3, label: '   ' }, { at: 'agent', when: 60, label: '  Fix the login timeout ' }],
      steps: [
        { hop: 'ticket_to_agent', say: 'In.', title: ' ', notes: '   ', label: '\t' },
        { hop: 'agent_to_model', say: 'It asks.', title: ' Asks ', notes: '  Say which model it is.\n', label: ' draft ' },
      ],
      changes: [{ shape: 'reviewer', set: { workers: 3 }, say: '  ' }, { concept: 'bedrock', set: { takes: 12 }, say: ' A slower model ' }],
      expects: [
        { measure: 'done', is: 'over', value: 0, say: ' ' },
        { measure: 'line', at: 'reviewer', is: 'under', value: 5, say: ' A short line ' },
      ],
      whatIfs: [
        { key: 'second', name: 'A second reviewer', about: '  ', changes: [{ shape: 'reviewer', set: { workers: 2 }, say: ' ' }] },
        { key: 'third', name: 'Three reviewers', about: ' One more than two. ', changes: [{ shape: 'reviewer', set: { workers: 3 }, say: ' Three of them ' }] },
      ],
    })
    const doc = d.build()
    const [blank] = doc.factory!.scenarios
    expect(blank.starts).toStrictEqual([{ at: { node: 'n_ticket' }, when: 0, count: 3 }, { at: { node: 'n_agent' }, when: 60, label: 'Fix the login timeout' }])
    expect(blank.steps).toStrictEqual([
      { id: 's_blank_1', hops: [{ edge: 'e_ticket_to_agent' }], say: 'In.' },
      { id: 's_blank_2', hops: [{ edge: 'e_agent_to_model', label: 'draft' }], say: 'It asks.', title: 'Asks', notes: 'Say which model it is.' },
    ])
    expect(blank.changes).toStrictEqual([{ target: { node: 'n_reviewer' }, set: { workers: 3 } }, { target: { concept: 'bedrock' }, set: { takes: 12 }, say: 'A slower model' }])
    expect(blank.expects).toStrictEqual([
      { measure: 'done', is: 'over', value: 0 },
      { measure: 'line', at: { node: 'n_reviewer' }, is: 'under', value: 5, say: 'A short line' },
    ])
    expect(blank.whatIfs).toStrictEqual([
      { id: 'w_second', name: 'A second reviewer', changes: [{ target: { node: 'n_reviewer' }, set: { workers: 2 } }] },
      { id: 'w_third', name: 'Three reviewers', about: 'One more than two.', changes: [{ target: { node: 'n_reviewer' }, set: { workers: 3 }, say: 'Three of them' }] },
    ])
    // Nowhere in the scenario is there a text of blanks, or one with a blank at an end (the fold's '' is not written here).
    const texts: string[] = []
    JSON.stringify(blank, (_key, value: unknown) => {
      if (typeof value === 'string') texts.push(value)
      return value
    })
    expect(texts.filter((text) => text.trim() !== text || text === '')).toEqual([])
    // And the file opens as it was saved.
    const parsed = parseDocument(serializeDocument(doc))
    expect(parsed.warnings).toEqual([])
    expect(parsed.repairs).toBe(0)
    expect(parsed.doc).toEqual(doc)
  })

  it('builds such a scenario the same twice, and it opens from a file as it was saved, with nothing repaired', () => {
    const build = () => {
      const d = line()
      d.scenario('all', everything)
      d.scenario('plain', { name: 'One ticket', about: 'A ticket goes through.' })
      return d.build()
    }
    const doc = build()
    expect({ ...build(), id: '' }).toEqual({ ...doc, id: '' })
    const parsed = parseDocument(serializeDocument(doc))
    expect(parsed.warnings).toEqual([])
    expect(parsed.repairs).toBe(0)
    expect(parsed.doc).toEqual(doc)
    // And what was read has the fold, the label, the notes, the shapes and the what-ifs, key for key.
    expect(parsed.doc.factory?.scenarios[0]).toStrictEqual(doc.factory?.scenarios[0])
  })

  it('builds the same scenarios every time', () => {
    const build = () => {
      const d = line()
      d.scenario('told', { name: 'One ticket', about: 'A ticket goes through.', steps: [{ hop: 'ticket_to_agent', say: 'A ticket comes in.' }] })
      return { ...d.build(), id: '' }
    }
    expect(build()).toEqual(build())
    expect(build().factory).not.toBe(build().factory)
  })
})

describe('phases in the builder', () => {
  /** A drawing of three phases with one layer, and nothing drawn yet. */
  function phased(settings: Parameters<typeof startDiagram>[1] = {}) {
    const d = startDiagram('Phased', { shapeTheme: CLASSIC_THEME, ...settings })
    d.phases([
      { key: 'today', name: 'Today', about: 'What is there now.' },
      { key: 'pilot', name: 'Pilot', about: 'The first try.' },
      { key: 'scale', name: 'Scale', about: 'Everywhere.' },
    ])
    d.layer('base', { name: 'Base', color: '#5b8cff' })
    return d
  }

  /** What a shape or a connector says of phases, field for field as its file would. */
  const marks = (item: object) => Object.fromEntries(Object.entries(item).filter(([key]) => key === 'phase' || key === 'until'))

  it('writes the phases in order under readable ids, and no list where there are none', () => {
    const d = phased()
    d.shape('base', 'a', { at: [0, 0], label: 'A' })
    expect(d.build().phases).toEqual([
      { id: 'p_today', name: 'Today', about: 'What is there now.' },
      { id: 'p_pilot', name: 'Pilot', about: 'The first try.' },
      { id: 'p_scale', name: 'Scale', about: 'Everywhere.' },
    ])
    expect('phases' in twoShapes().build()).toBe(false)
  })

  it('says by key with which phase a shape and a connector come in and from which they are gone', () => {
    const d = phased()
    d.shape('base', 'old', { at: [-200, 0], label: 'Old', until: 'scale' })
    d.shape('base', 'new', { at: [200, 0], label: 'New', phase: 'pilot' })
    d.shape('base', 'trial', { at: [0, 200], label: 'Trial', phase: 'pilot', until: 'scale' })
    d.shape('base', 'always', { at: [0, -200], label: 'Always' })
    d.link('old', 'always', { until: 'pilot' })
    d.link('always', 'new', { phase: 'scale' })
    d.link('always', 'trial', { phase: 'pilot', until: 'scale' })
    d.link('old', 'new')
    const doc = d.build()
    expect(marks(doc.nodes.n_old)).toEqual({ until: 'p_scale' })
    expect(marks(doc.nodes.n_new)).toEqual({ phase: 'p_pilot' })
    expect(marks(doc.nodes.n_trial)).toEqual({ phase: 'p_pilot', until: 'p_scale' })
    expect(marks(doc.nodes.n_always)).toEqual({})
    expect(marks(doc.edges.e_old_to_always)).toEqual({ until: 'p_pilot' })
    expect(marks(doc.edges.e_always_to_new)).toEqual({ phase: 'p_scale' })
    expect(marks(doc.edges.e_always_to_trial)).toEqual({ phase: 'p_pilot', until: 'p_scale' })
    expect(marks(doc.edges.e_old_to_new)).toEqual({})
  })

  it('writes no field for the first phase: what comes in with it is there from the first, as a file says it', () => {
    const d = phased()
    d.shape('base', 'a', { at: [-200, 0], label: 'A', phase: 'today' })
    d.shape('base', 'b', { at: [200, 0], label: 'B', phase: 'today', until: 'pilot' })
    d.link('a', 'b', { phase: 'today' })
    const doc = d.build()
    expect(marks(doc.nodes.n_a)).toEqual({})
    expect(marks(doc.nodes.n_b)).toEqual({ until: 'p_pilot' })
    expect(marks(doc.edges.e_a_to_b)).toEqual({})
  })

  it('reads the keys of what is inside a diagram from the same list: a document has one list of phases', () => {
    const d = phased()
    d.shape('base', 'agent', { at: [0, 0], label: 'Agent', phase: 'pilot' })
    const inside = d.diagram('inside_agent', 'Inside the agent')
    inside.layer('steps', { name: 'Steps', color: '#2fc5a0' })
    inside.shape('steps', 'read', { at: [-200, 0], label: 'Read' })
    inside.shape('steps', 'checklist', { at: [200, -100], label: 'Checklist', until: 'scale' })
    inside.shape('steps', 'rules', { at: [200, 100], label: 'Rules', phase: 'scale' })
    inside.link('read', 'checklist', { until: 'scale' })
    inside.link('read', 'rules', { phase: 'scale' })
    d.explode('agent', 'inside_agent')
    expect(() => inside.shape('steps', 'more', { at: [0, 300], phase: 'later' })).toThrow(/shape "more" names the unknown phase "later" in the diagram "inside_agent"/)
    const within = d.build().diagrams?.g_inside_agent
    expect(marks(within?.nodes.n_inside_agent_checklist ?? {})).toEqual({ until: 'p_scale' })
    expect(marks(within?.nodes.n_inside_agent_rules ?? {})).toEqual({ phase: 'p_scale' })
    expect(marks(within?.edges.e_inside_agent_read_to_checklist ?? {})).toEqual({ until: 'p_scale' })
    expect(marks(within?.edges.e_inside_agent_read_to_rules ?? {})).toEqual({ phase: 'p_scale' })
  })

  it('refuses a phase with the key of another, and one with no name or no sentence about it', () => {
    const d = phased()
    expect(() => d.phases([{ key: 'pilot', name: 'Pilot again', about: 'Once more.' }])).toThrow(/phase "pilot" is defined twice/)
    expect(() => d.phases([{ key: 'later', name: ' ', about: 'Some day.' }])).toThrow(/phase "later" needs a name and a sentence about it/)
    expect(() => d.phases([{ key: 'later', name: 'Later', about: '' }])).toThrow(/phase "later" needs a name and a sentence about it/)
    // What was refused is not kept: the key is still free.
    d.phases([{ key: 'later', name: 'Later', about: 'Some day.' }])
    d.shape('base', 'a', { at: [0, 0], label: 'A', phase: 'later' })
    expect(d.build().phases?.map((phase) => phase.id)).toEqual(['p_today', 'p_pilot', 'p_scale', 'p_later'])
  })

  it('refuses a phase that is not there, on a shape and on a connector, and leaves the key free', () => {
    const d = phased()
    expect(() => d.shape('base', 'a', { at: [-200, 0], phase: 'later' })).toThrow(/shape "a" names the unknown phase "later"/)
    expect(() => d.shape('base', 'a', { at: [-200, 0], until: 'later' })).toThrow(/shape "a" names the unknown phase "later"/)
    d.shape('base', 'a', { at: [-200, 0], label: 'A' })
    d.shape('base', 'b', { at: [200, 0], label: 'B' })
    expect(() => d.link('a', 'b', { phase: 'later' })).toThrow(/connector "a_to_b" names the unknown phase "later"/)
    expect(() => d.link('a', 'b', { until: 'later' })).toThrow(/connector "a_to_b" names the unknown phase "later"/)
    d.link('a', 'b')
    expect(Object.keys(d.build().edges)).toEqual(['e_a_to_b'])
    // A drawing that names no phases has none to come in with.
    expect(() => twoShapes().shape('base', 'c', { at: [0, 300], phase: 'pilot' })).toThrow(/shape "c" names the unknown phase "pilot"/)
  })

  it('refuses what would be gone before it comes in: from the phase it comes in with, from an earlier one, from the first', () => {
    const d = phased()
    const gone = (key: string) => new RegExp(`is gone from the phase "${key}", which is not later than the phase it comes in with`)
    expect(() => d.shape('base', 'a', { at: [-200, 0], phase: 'pilot', until: 'pilot' })).toThrow(gone('pilot'))
    expect(() => d.shape('base', 'a', { at: [-200, 0], phase: 'scale', until: 'pilot' })).toThrow(gone('pilot'))
    expect(() => d.shape('base', 'a', { at: [-200, 0], until: 'today' })).toThrow(/shape "a" is gone from the phase "today"/)
    d.shape('base', 'a', { at: [-200, 0], label: 'A' })
    d.shape('base', 'b', { at: [200, 0], label: 'B' })
    expect(() => d.link('a', 'b', { phase: 'scale', until: 'scale' })).toThrow(/connector "a_to_b" is gone from the phase "scale"/)
  })

  it('builds a drawing in phases the same twice, and it opens from a file as it was saved, with nothing repaired', () => {
    const build = () => {
      const d = phased()
      d.shape('base', 'old', { at: [-200, 0], label: 'Old', until: 'scale' })
      d.shape('base', 'new', { at: [200, 0], label: 'New', phase: 'pilot' })
      d.link('old', 'new', { phase: 'pilot', until: 'scale' })
      return d.build()
    }
    const doc = build()
    expect({ ...build(), id: '' }).toEqual({ ...doc, id: '' })
    const parsed = parseDocument(serializeDocument(doc))
    expect(parsed.warnings).toEqual([])
    expect(parsed.repairs).toBe(0)
    expect(parsed.doc).toEqual(doc)
    expect(parsed.doc.phases).toStrictEqual(doc.phases)
    expect(parsed.doc.factory).toStrictEqual(doc.factory)
  })

  it('says by the key of a phase where a shape stands from that phase on: one entry a phase under the id of the phase, in the order of the phases, with the place and nothing else', () => {
    const d = phased()
    d.shape('base', 'desk', { at: [-200, 0], label: 'Desk', moves: [{ from: 'pilot', to: [200, 120] }] })
    d.shape('base', 'cart', { at: [0, 300], label: 'Cart', moves: [{ from: 'scale', to: [0, 500] }, { from: 'pilot', to: [0, 400] }] })
    d.shape('base', 'stall', { at: [0, -300], label: 'Stall', phase: 'pilot', moves: [{ from: 'scale', to: [200, -300] }] })
    const { nodes } = d.build()
    expect(nodes.n_desk.later).toEqual([{ from: 'p_pilot', position: { x: 200, z: 120 } }])
    expect(nodes.n_desk.position).toEqual({ x: -200, z: 0 })
    expect(nodes.n_cart.later).toEqual([{ from: 'p_pilot', position: { x: 0, z: 400 } }, { from: 'p_scale', position: { x: 0, z: 500 } }])
    expect([marks(nodes.n_stall), nodes.n_stall.later]).toEqual([{ phase: 'p_pilot' }, [{ from: 'p_scale', position: { x: 200, z: -300 } }]])
  })

  it('refuses a place that the model would take away, each by its sentence, and leaves the key free', () => {
    const d = phased()
    const moved = (spec: Partial<Parameters<typeof d.shape>[2]>) => () => d.shape('base', 'a', { at: [0, 0], label: 'A', ...spec })
    expect(moved({ moves: [{ from: 'later', to: [100, 0] }] })).toThrow(/shape "a" moves from the unknown phase "later"/)
    const early = (key: string) => new RegExp(`shape "a" moves from the phase "${key}", which is not later than the phase it comes in with`)
    expect(moved({ moves: [{ from: 'today', to: [100, 0] }] })).toThrow(early('today'))
    expect(moved({ phase: 'pilot', moves: [{ from: 'pilot', to: [100, 0] }] })).toThrow(early('pilot'))
    expect(moved({ phase: 'scale', moves: [{ from: 'pilot', to: [100, 0] }] })).toThrow(early('pilot'))
    const gone = (key: string) => new RegExp(`shape "a" moves from the phase "${key}", which is not earlier than the phase it is gone from`)
    expect(moved({ until: 'pilot', moves: [{ from: 'pilot', to: [100, 0] }] })).toThrow(gone('pilot'))
    expect(moved({ until: 'pilot', moves: [{ from: 'scale', to: [100, 0] }] })).toThrow(gone('scale'))
    expect(moved({ moves: [{ from: 'pilot', to: [100, 0] }, { from: 'pilot', to: [200, 0] }] })).toThrow(/shape "a" moves twice from the phase "pilot"/)
    expect(moved({ moves: [{ from: 'pilot', to: [100, 0] }, { from: 'pilot', to: [100, 0] }] })).toThrow(/shape "a" moves twice from the phase "pilot"/)
    const stands = (key: string) => new RegExp(`shape "a" moves from the phase "${key}" to the place where it stands already`)
    expect(moved({ moves: [{ from: 'pilot', to: [0, 0] }] })).toThrow(stands('pilot'))
    expect(moved({ moves: [{ from: 'pilot', to: [100, 0] }, { from: 'scale', to: [100, 0] }] })).toThrow(stands('scale'))
    // A drawing that names no phases has none to move from.
    expect(() => twoShapes().shape('base', 'c', { at: [0, 300], moves: [{ from: 'pilot', to: [0, 400] }] })).toThrow(/shape "c" moves from the unknown phase "pilot"/)
    moved({})()
    expect(Object.keys(d.build().nodes)).toEqual(['n_a'])
  })

  it('writes no place of a later phase for a shape that says none', () => {
    const d = phased()
    d.shape('base', 'a', { at: [-200, 0], label: 'A' })
    d.shape('base', 'b', { at: [200, 0], label: 'B', phase: 'pilot', until: 'scale', moves: [] })
    for (const node of Object.values(d.build().nodes)) expect('later' in node, node.id).toBe(false)
  })

  it.each(themesUnderTest())('keeps the place of a later phase in the %s theme, and the drawing opens from a file as it was saved, with nothing repaired', (theme) => {
    const d = phased({ shapeTheme: theme })
    d.shape('base', 'desk', { concept: 'service', at: [-200, 0], label: 'Desk', moves: [{ from: 'pilot', to: [200, 120] }] })
    const doc = d.build()
    expect(doc.nodes.n_desk.later).toEqual([{ from: 'p_pilot', position: { x: 200, z: 120 } }])
    const parsed = parseDocument(serializeDocument(doc))
    expect([parsed.warnings, parsed.repairs]).toEqual([[], 0])
    expect(parsed.doc.nodes).toEqual(doc.nodes)
  })
})

describe('the kit the AI factory examples are drawn with', () => {
  /** A ticket line drawn with the kit: every kind of connector once, and the two that the rules would read otherwise. */
  function drawn() {
    const d = startDiagram('Kit', { shapeTheme: CLASSIC_THEME })
    d.layer('base', { name: 'Base', color: '#5b8cff' })
    const [c0, c1, c2, c3] = columns(4)
    d.shape('base', 'ticket', { concept: 'new-ticket', at: [c0, 0] })
    d.shape('base', 'agent', { concept: 'ephemeral-agent', at: [c1, 0], factory: { laps: 3 } })
    d.shape('base', 'reviewer', { concept: 'reviewer', at: [c2, 0] })
    d.shape('base', 'main', { concept: 'source-control', at: [c3, 0] })
    d.shape('base', 'model', { concept: 'bedrock', at: [c1, 240] })
    d.shape('base', 'computers', { concept: 'computer', at: [c2, 240] })
    d.shape('base', 'checkpoint', { concept: 'checkpoint', at: [c3, 240] })
    d.shape('base', 'console', { concept: 'agent-console', at: [c0, 240], factory: { role: 'none' } })
    d.link('ticket', 'agent', handOff)
    d.link('agent', 'model', linkSpec(call, { factory: { times: 4 } }))
    d.link('agent', 'computers', uses)
    // The reviewer hands the work on, so an agent to this person is a hand-off by the rules, too.
    d.link('agent', 'reviewer', handOff)
    d.link('reviewer', 'main', on('approved'))
    d.link('reviewer', 'agent', linkSpec(on('changed', 'warn'), { key: 'changed' }))
    d.link('agent', 'main', linkSpec(on('gaveUp', 'bad', 'gave up'), { key: 'gave_up' }))
    d.link('console', 'agent', relation)
    // A relation that ends at a computer (the reference's "cloned from"): the rules would read a use.
    d.link('checkpoint', 'computers', relation)
    return d
  }

  it('lays columns 240 apart, centred on the origin', () => {
    expect(columns(1)).toEqual([0])
    expect(columns(4)).toEqual([-360, -120, 120, 360])
  })

  it('draws every connector as the app draws one of its role: the look, and the data flow in Basic', () => {
    const doc = drawn().build()
    const roles: Record<string, LinkRole> = {
      e_ticket_to_agent: 'flow',
      e_agent_to_model: 'call',
      e_agent_to_computers: 'uses',
      e_agent_to_reviewer: 'flow',
      e_reviewer_to_main: 'flow',
      e_changed: 'flow',
      e_gave_up: 'flow',
      e_console_to_agent: 'link',
      e_checkpoint_to_computers: 'link',
    }
    expect(Object.keys(doc.edges)).toEqual(Object.keys(roles))
    for (const edge of Object.values(doc.edges)) {
      const role = resolveEdgeFactory(doc, edge).role
      expect(role, edge.id).toBe(roles[edge.id])
      // What the connect tool would give it in AI factory is what it already has (7.4's third rule).
      const asMade = connectDefaults(doc, edge)
      expect(asMade.style, edge.id).toEqual(edge.style)
      expect(asMade.flow, edge.id).toEqual(edge.flow)
      expect(edge.style, edge.id).toMatchObject(LINK_ROLE_STYLE[role])
      // In Basic packets travel a hand-off and a call, and never a use or a relation (16, check 26).
      expect(edge.flow?.enabled !== false, edge.id).toBe(role === 'flow' || role === 'call')
    }
  })

  it('has the data flow of a use off, and it is still read as a use with no role stored', () => {
    expect(uses.flow).toEqual({ enabled: false })
    expect(relation.flow).toEqual({ enabled: false })
    expect(handOff.flow).toBeUndefined()
    expect(call.flow).toBeUndefined()
    const doc = drawn().build()
    const use = doc.edges.e_agent_to_computers
    expect(use.flow).toEqual({ enabled: false })
    expect(use.style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot', arrowStart: 'none' })
    // A computer is read before "data flow off" (3.2, rule 2): nothing needs to be stored.
    expect(use.factory).toBeUndefined()
    expect(defaultLinkRole(doc, use)).toBe('uses')
  })

  it('stores a role only where the rules would read the connector otherwise', () => {
    const doc = drawn().build()
    const stored = Object.fromEntries(Object.values(doc.edges).flatMap((edge) => (edge.factory?.role ? [[edge.id, edge.factory.role]] : [])))
    // One of the nine: a relation that ends at a computer, which the rules read as a use (3.2, rule 2).
    expect(stored).toEqual({ e_checkpoint_to_computers: 'link' })
    expect(defaultLinkRole(doc, doc.edges.e_checkpoint_to_computers)).toBe('uses')
    // A relation to a shape that takes no part needs none: its data flow is off, and that reads as a relation.
    expect(doc.edges.e_console_to_agent.factory).toBeUndefined()
    expect(doc.edges.e_console_to_agent.style).toMatchObject({ dash: 'dotted', arrowEnd: 'none' })
  })

  it('draws a hand-off for one outcome with the outcome as its label, a way back or a way out in colour', () => {
    const doc = drawn().build()
    expect(doc.edges.e_reviewer_to_main).toMatchObject({ label: 'approved', factory: { on: 'approved' } })
    expect(doc.edges.e_changed).toMatchObject({ label: 'changed', factory: { on: 'changed' }, style: { color: lineColor('orange'), dash: 'solid' } })
    expect(doc.edges.e_gave_up).toMatchObject({ label: 'gave up', factory: { on: 'gaveUp' }, style: { color: lineColor('red'), dash: 'solid' } })
    expect(doc.edges.e_reviewer_to_main.style.color).not.toBe(lineColor('orange'))
  })

  it('writes "Skip it" to the letter of 10.6, rule 9: eleven fields, and the first outcome alone', () => {
    expect(skipped('approved')).toStrictEqual({
      by: 'code',
      workers: 0,
      takes: 0,
      varies: 0,
      hours: 'always',
      outcomes: { approved: 1 },
      cost: 0,
      costPerHour: 0,
      tokens: 0,
      fails: 0,
      catches: 0,
    })
    expect(Object.keys(skipped('passed'))).toEqual(['by', 'workers', 'takes', 'varies', 'hours', 'outcomes', 'cost', 'costPerHour', 'tokens', 'fails', 'catches'])
    expect(skipped('passed').outcomes).toEqual({ passed: 1 })
    // A set of its own each time: a what-if may be changed without changing another.
    expect(skipped('approved')).not.toBe(skipped('approved'))
    expect(skipped('approved').outcomes).not.toBe(skipped('approved').outcomes)
  })

  it('a skipped reviewer passes the work straight on by its first outcome: no person, no time, no cost there', () => {
    const d = drawn()
    d.scenario('one', {
      name: 'One ticket',
      about: 'A ticket goes to the agent and on to a person.',
      starts: [{ at: 'ticket', label: 'Fix the login timeout' }],
      whatIfs: [{ key: 'no_review', name: 'No human review', changes: [{ shape: 'reviewer', set: skipped('approved') }] }],
    })
    const doc = d.build()
    const [one] = doc.factory!.scenarios
    expect(one.whatIfs?.[0].changes).toEqual([{ target: { node: 'n_reviewer' }, set: skipped('approved') }])
    const graph = readFactory(doc)
    // Simulate reads a change that sets exactly this as "is skipped" (10.6, rule 6), and no other change so.
    expect(describeChange({ target: { node: 'n_reviewer' }, set: skipped('approved') }, graph)).toBe('Reviewer is skipped')
    expect(describeChange({ target: { node: 'n_reviewer' }, set: { ...skipped('approved'), takes: 60 } }, graph)).not.toMatch(/skipped/)
    const asDrawn = simulate(graph, one, { part: 'lead' })
    const without = simulate(graph, { ...one, changes: [...one.changes, ...(one.whatIfs?.[0].changes ?? [])] }, { part: 'lead' })
    for (const run of [asDrawn, without]) {
      expect(run.stopped).toBe('finished')
      expect(run.totals).toMatchObject({ started: 1, done: 1, failed: 0 })
      expect(run.stations.n_reviewer.outcomes).toEqual({ approved: 1 })
      expect(run.stations.n_main.finished).toBe(1)
    }
    expect(asDrawn.totals.touches).toBe(1)
    expect(without.totals.touches).toBe(0)
    const visit = (run: typeof asDrawn) => run.spans.filter((span) => span.at === 'n_reviewer' && span.kind === 'work').reduce((sum, span) => sum + (span.end - span.start), 0)
    expect(visit(asDrawn)).toBeGreaterThan(0)
    expect(visit(without)).toBe(0)
    expect(without.stations.n_reviewer.cost).toBe(0)
    expect(without.ended).toBeLessThan(asDrawn.ended)
  })
})
