import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode, DEFAULT_EDGE_STYLE } from '../../model/defaults'
import { connectDefaults, edgeLookForRole, resolveEdgeFactory } from '../../model/factory'
import type { ArchDocument, EdgeFactory, EdgeItem, EdgePatch, EdgeStyle, LinkRole } from '../../model/types'
import { readFactory } from '../engine'
import type { FactoryGraph, Link } from '../engine/types'
import type { HeadsSaid } from '../../model/headsSaid'
import { isStoreCall, nextRole, onChange, readWriteChange, relookOthers, roleChange, roleChanges, ROLE_ORDER, withPatch } from './connect'

/** A coding agent, a model, a store, a record, a computer and a reviewer, and one connector from the agent to each. */
function drawing(connectors: Record<string, { to: string; factory?: Partial<EdgeFactory>; style?: Partial<EdgeStyle>; label?: string }> = {}): ArchDocument {
  const doc = createDocument('Connectors')
  const layerId = doc.layers[0].id
  const shapes: Array<[string, string]> = [
    ['trigger', 'chat-message'],
    ['coder', 'ephemeral-agent'],
    ['ci', 'ci-pipeline'],
    ['model', 'bedrock'],
    ['memory', 'long-term-memory'],
    ['traces', 'traces'],
    ['computer', 'computer'],
    ['zone', 'sandbox'],
  ]
  shapes.forEach(([id, concept], column) => {
    doc.nodes[id] = createNode({ id, concept, layerId, x: column * 240, z: 0 })
  })
  doc.edges.start = createEdge({ id: 'start', source: 'trigger', target: 'coder' })
  for (const [id, spec] of Object.entries(connectors)) {
    const edge = createEdge({ id, source: 'coder', target: spec.to, ...(spec.style ? { style: spec.style } : {}), ...(spec.label !== undefined ? { label: spec.label } : {}) })
    if (spec.factory) edge.factory = { ...spec.factory }
    doc.edges[id] = edge
  }
  return doc
}

/** What the store does with a patch: the look and the label laid over, a run property that is `undefined` removed. */
function patched(edge: EdgeItem, patch: EdgePatch): EdgeItem {
  const next: EdgeItem = { ...edge, style: { ...edge.style, ...patch.style } }
  if (patch.label !== undefined) next.label = patch.label
  if (patch.flow) next.flow = { ...edge.flow, ...patch.flow }
  if (patch.factory) {
    const bag: Record<string, unknown> = { ...edge.factory }
    for (const [key, value] of Object.entries(patch.factory)) {
      if (value === undefined) delete bag[key]
      else bag[key] = value
    }
    if (Object.keys(bag).length > 0) next.factory = bag
    else delete next.factory
  }
  return next
}

/** The four parts of a look that say what a connector is. */
const lookOf = (style: EdgeStyle): Pick<EdgeStyle, 'dash' | 'width' | 'arrowStart' | 'arrowEnd'> => ({
  dash: style.dash,
  width: style.width,
  arrowStart: style.arrowStart,
  arrowEnd: style.arrowEnd,
})
const roleLook = (role: LinkRole): ReturnType<typeof lookOf> => lookOf({ ...DEFAULT_EDGE_STYLE, ...edgeLookForRole(role) })

function linkIn(graph: FactoryGraph, id: string): Link {
  const link = graph.links.get(id)
  if (!link) throw new Error(`no link ${id}`)
  return link
}

describe('ROLE_ORDER and nextRole', () => {
  it('is a hand-off, a call, a use, a relation, and round again', () => {
    expect(ROLE_ORDER).toEqual(['flow', 'call', 'uses', 'link'])
    expect(nextRole('flow')).toBe('call')
    expect(nextRole('call')).toBe('uses')
    expect(nextRole('uses')).toBe('link')
    expect(nextRole('link')).toBe('flow')
    expect(Object.isFrozen(ROLE_ORDER)).toBe(true)
  })
})

describe('roleChange', () => {
  it('stores the role and gives the look of the new role to a connector that still had the look of the old one', () => {
    const doc = drawing({ way: { to: 'ci' } })
    const edge = doc.edges.way
    expect(resolveEdgeFactory(doc, edge).role).toBe('flow')
    const patch = roleChange(doc, edge, 'call')
    expect(patch.factory).toEqual({ role: 'call', on: undefined, share: undefined })
    // A call is drawn thinner; nothing else of a hand-off's look differs.
    expect(patch.style).toEqual({ width: 1.75 })
    expect(lookOf(patched(edge, patch).style)).toEqual(roleLook('call'))
  })

  it('goes round the four roles and back to the look it began with', () => {
    const doc = drawing({ way: { to: 'ci' } })
    const began = { ...doc.edges.way.style }
    let role: LinkRole = 'flow'
    for (let step = 0; step < 4; step++) {
      role = nextRole(role)
      doc.edges.way = patched(doc.edges.way, roleChange(doc, doc.edges.way, role))
      expect(resolveEdgeFactory(doc, doc.edges.way).role).toBe(role)
      expect(lookOf(doc.edges.way.style)).toEqual(roleLook(role))
    }
    expect(role).toBe('flow')
    expect(doc.edges.way.style).toEqual(began)
    expect(doc.edges.way.factory).toEqual({ role: 'flow' })
  })

  it('there and back leaves a look the person changed alone', () => {
    const doc = drawing({ way: { to: 'ci', style: { dash: 'dashed', width: 4, color: '#ff00ff' } } })
    const mine = { ...doc.edges.way.style }
    const there = roleChange(doc, doc.edges.way, 'call')
    expect(there.style).toBeUndefined()
    doc.edges.way = patched(doc.edges.way, there)
    const back = roleChange(doc, doc.edges.way, 'flow')
    expect(back.style).toBeUndefined()
    doc.edges.way = patched(doc.edges.way, back)
    expect(doc.edges.way.style).toEqual(mine)
    expect(resolveEdgeFactory(doc, doc.edges.way).role).toBe('flow')
  })

  it('keeps the colour and the opacity the person chose while the look follows the role', () => {
    const doc = drawing({ way: { to: 'ci', style: { color: '#ff00ff', opacity: 0.5 } } })
    const next = patched(doc.edges.way, roleChange(doc, doc.edges.way, 'uses'))
    expect(next.style).toMatchObject({ color: '#ff00ff', opacity: 0.5, dash: 'dashed', arrowEnd: 'dot' })
  })

  it('restyles a connector from before roles had looks: a call drawn as every connector was', () => {
    const doc = drawing({ ask: { to: 'model' } })
    const edge = doc.edges.ask
    expect(resolveEdgeFactory(doc, edge).role).toBe('call')
    expect(lookOf(edge.style)).toEqual(roleLook('flow'))
    const patch = roleChange(doc, edge, 'uses')
    expect(lookOf(patched(edge, patch).style)).toEqual(roleLook('uses'))
  })

  it('drops the fields of the role it had', () => {
    const doc = drawing({
      way: { to: 'ci', factory: { role: 'flow', on: 'failed', share: 0.4, carries: 'pull-request' } },
      ask: { to: 'model', factory: { role: 'call', times: 8, parks: true, share: 0.5, carries: 'model-call' } },
    })
    // A hand-off that becomes a call loses what it was taken for and its share; what it carries stays.
    expect(roleChange(doc, doc.edges.way, 'call').factory).toEqual({ role: 'call', on: undefined, share: undefined })
    expect(patched(doc.edges.way, roleChange(doc, doc.edges.way, 'call')).factory).toEqual({ role: 'call', carries: 'pull-request' })
    // "Takes only" is a hand-off's too (the specification's 8.4): it goes with "When" and "Share".
    const picky = drawing({ way: { to: 'ci', factory: { role: 'flow', on: 'failed', only: 'pull-request', carries: 'pull-request' } } })
    const call = roleChange(picky, picky.edges.way, 'call').factory
    expect(call).toHaveProperty('only', undefined)
    expect(Object.keys(call ?? {}).sort()).toEqual(['on', 'only', 'role', 'share'])
    expect(patched(picky.edges.way, roleChange(picky, picky.edges.way, 'uses')).factory).toEqual({ role: 'uses', carries: 'pull-request' })
    // Kept a hand-off, it keeps the kind it takes.
    expect(patched(picky.edges.way, roleChange(picky, picky.edges.way, 'flow')).factory).toEqual({ role: 'flow', on: 'failed', only: 'pull-request', carries: 'pull-request' })
    // A call that becomes a hand-off loses how often it is made: that share would be read as a weight.
    expect(roleChange(doc, doc.edges.ask, 'flow').factory).toEqual({ role: 'flow', times: undefined, parks: undefined, share: undefined })
    expect(patched(doc.edges.ask, roleChange(doc, doc.edges.ask, 'link')).factory).toEqual({ role: 'link', carries: 'model-call' })
  })

  it('takes the word of the outcome off the label with the outcome, and leaves a label of the person\'s own', () => {
    const doc = drawing({
      red: { to: 'ci', factory: { on: 'failed' }, label: 'failed' },
      gave: { to: 'ci', factory: { on: 'gaveUp' }, label: 'Gave up' },
      own: { to: 'ci', factory: { on: 'failed' }, label: 'red build' },
      plain: { to: 'ci', label: 'next' },
    })
    // The label was how the branch was seen on the stage: a call has no branch to show.
    expect(roleChange(doc, doc.edges.red, 'call')).toMatchObject({ factory: { role: 'call', on: undefined }, label: '' })
    expect(patched(doc.edges.red, roleChange(doc, doc.edges.red, 'call'))).toMatchObject({ label: '', factory: { role: 'call' } })
    expect(roleChange(doc, doc.edges.gave, 'link').label).toBe('')
    expect('label' in roleChange(doc, doc.edges.own, 'call')).toBe(false)
    expect('label' in roleChange(doc, doc.edges.plain, 'call')).toBe(false)
    // Stored again as the hand-off it is, nothing about it changes.
    expect('label' in roleChange(doc, doc.edges.red, 'flow')).toBe(false)
  })

  it('a use or a relation made a hand-off or a call carries packets in Basic again (the data flow comes with the look)', () => {
    // Drawn to a computer in AI factory: a use, made with its data flow off (`connectDefaults`).
    const doc = drawing({ work: { to: 'computer' } })
    doc.edges.work = { ...doc.edges.work, ...connectDefaults(doc, doc.edges.work) }
    expect(resolveEdgeFactory(doc, doc.edges.work).role).toBe('uses')
    expect(doc.edges.work.flow?.enabled).toBe(false)
    for (const role of ['flow', 'call'] as const) {
      const patch = roleChange(doc, doc.edges.work, role)
      expect(patch.flow, role).toEqual({ enabled: true })
      // It is then as the model makes a connector of that role: nothing more for `connectDefaults` to change.
      const made = patched(doc.edges.work, patch)
      expect(connectDefaults(doc, made).flow?.enabled, role).toBe(true)
    }
    // A use made a relation: neither carries data, so nothing is said of the data flow.
    expect(roleChange(doc, doc.edges.work, 'link').flow).toBeUndefined()
    // A relation, stored with its data flow off, made a hand-off: on again.
    const dotted = drawing({ note: { to: 'ci', factory: { role: 'link' } } })
    dotted.edges.note = { ...dotted.edges.note, ...connectDefaults(dotted, dotted.edges.note) }
    expect(dotted.edges.note.flow?.enabled).toBe(false)
    expect(roleChange(dotted, dotted.edges.note, 'flow').flow).toEqual({ enabled: true })
  })

  it('leaves a data flow that is not the one a use is made with, and says nothing of it the other way', () => {
    // A use whose data flow is on (a person turned it on, or a drawing from before uses had theirs off): no word.
    const doc = drawing({ work: { to: 'computer', factory: { role: 'uses' } } })
    expect(doc.edges.work.flow?.enabled).not.toBe(false)
    expect(roleChange(doc, doc.edges.work, 'flow').flow).toBeUndefined()
    // A hand-off made a use, a relation or a call keeps its data flow as it is (see `roleChange`): turned off,
    // the drawing would read it as a relation once its role is no longer stored.
    const way = drawing({ way: { to: 'ci' } })
    for (const role of ['uses', 'link', 'call'] as const) expect(roleChange(way, way.edges.way, role).flow, role).toBeUndefined()
    // A hand-off whose data flow a person turned off stays off as a call, and the role stored again changes nothing.
    const off = drawing({ way: { to: 'ci', factory: { role: 'flow' } } })
    off.edges.way = { ...off.edges.way, flow: { ...off.edges.way.flow, enabled: false } }
    expect(roleChange(off, off.edges.way, 'call').flow).toBeUndefined()
    expect(roleChange(off, off.edges.way, 'flow').flow).toBeUndefined()
  })

  it('stores the role the drawing already said, and changes nothing else', () => {
    const doc = drawing({ ask: { to: 'model', factory: { times: 8 } } })
    const patch = roleChange(doc, doc.edges.ask, 'call')
    expect(patch).toEqual({ factory: { role: 'call' } })
    expect(patched(doc.edges.ask, patch).factory).toEqual({ times: 8, role: 'call' })
  })

  it('does not change the connector it is given', () => {
    const doc = drawing({ way: { to: 'ci', factory: { on: 'failed' } } })
    const before = JSON.stringify(doc.edges.way)
    roleChange(doc, doc.edges.way, 'link')
    expect(JSON.stringify(doc.edges.way)).toBe(before)
  })
})

describe('roleChanges: what a role changes, the connectors that read otherwise for it included', () => {
  /** A ticket, an agent, a gateway and a model drawn left to right, each connector with the look it is made with. */
  function line(): ArchDocument {
    const doc = createDocument('A line')
    const layerId = doc.layers[0].id
    const shapes: Array<[string, string]> = [
      ['ticket', 'new-ticket'],
      ['agent', 'ephemeral-agent'],
      ['gateway', 'llm-gateway'],
      ['model', 'bedrock'],
    ]
    shapes.forEach(([id, concept], column) => {
      doc.nodes[id] = createNode({ id, concept, layerId, x: column * 240, z: 0 })
    })
    for (const [id, source, target] of [
      ['a', 'ticket', 'agent'],
      ['b', 'agent', 'gateway'],
      ['c', 'gateway', 'model'],
    ]) {
      const edge = createEdge({ id, source, target })
      doc.edges[id] = edge
      doc.edges[id] = { ...edge, ...connectDefaults(doc, edge) }
    }
    return doc
  }
  /** The document with every patch laid over it, as the store lays them in one undo step. */
  const laid = (doc: ArchDocument, patches: Record<string, EdgePatch>): ArchDocument => {
    const edges = { ...doc.edges }
    for (const [id, patch] of Object.entries(patches)) edges[id] = patched(doc.edges[id], patch)
    return { ...doc, edges }
  }
  const role = (doc: ArchDocument, id: string): LinkRole => resolveEdgeFactory(doc, doc.edges[id]).role

  it('"This is: Hand-off" on the call into the model: the call into the gateway reads as a hand-off now, and gets a hand-off\'s look', () => {
    const doc = line()
    expect(['a', 'b', 'c'].map((id) => role(doc, id))).toEqual(['flow', 'call', 'call'])
    expect(doc.edges.b.style.width).toBe(roleLook('call').width)
    // The patch of the one connector alone leaves the other as it was drawn: a hand-off as thin as a call.
    const alone = laid(doc, { c: roleChange(doc, doc.edges.c, 'flow') })
    expect(role(alone, 'b')).toBe('flow')
    expect(lookOf(alone.edges.b.style)).toEqual(roleLook('call'))
    // With the others: both read as hand-offs and both look like one.
    const patches = roleChanges(doc, ['c'], 'flow')
    expect(Object.keys(patches).sort()).toEqual(['b', 'c'])
    expect(patches.c).toEqual(roleChange(doc, doc.edges.c, 'flow'))
    const after = laid(doc, patches)
    expect(['a', 'b', 'c'].map((id) => role(after, id))).toEqual(['flow', 'flow', 'flow'])
    expect(lookOf(after.edges.b.style)).toEqual(roleLook('flow'))
    expect(lookOf(after.edges.c.style)).toEqual(roleLook('flow'))
    // No role is stored on a connector nobody chose one for: it still follows the drawing.
    expect(after.edges.b.factory).toBeUndefined()
    expect(patches.b.factory).toBeUndefined()
    expect(after.edges.c.factory).toEqual({ role: 'flow' })
  })

  it('and back: made a call again, the other connector is a call again with a call\'s look', () => {
    const doc = line()
    const there = laid(doc, roleChanges(doc, ['c'], 'flow'))
    const back = laid(there, roleChanges(there, ['c'], 'call'))
    expect(['a', 'b', 'c'].map((id) => role(back, id))).toEqual(['flow', 'call', 'call'])
    expect(lookOf(back.edges.b.style)).toEqual(roleLook('call'))
    expect(lookOf(back.edges.c.style)).toEqual(roleLook('call'))
  })

  it('leaves a connector whose look a person changed, and names nothing where nothing reads otherwise', () => {
    const doc = line()
    const styled: ArchDocument = { ...doc, edges: { ...doc.edges, b: { ...doc.edges.b, style: { ...doc.edges.b.style, width: 6 } } } }
    const patches = roleChanges(styled, ['c'], 'flow')
    expect(Object.keys(patches)).toEqual(['c'])
    expect(laid(styled, patches).edges.b.style.width).toBe(6)
    // The role the drawing already said: stored, and nothing else reads otherwise.
    expect(roleChanges(doc, ['c'], 'call')).toEqual({ c: { factory: { role: 'call' } } })
    expect(relookOthers(doc, {})).toEqual({})
  })

  it('reads every connector as it was before any of them changed, and skips one the diagram does not have', () => {
    const doc = line()
    const patches = roleChanges(doc, ['b', 'c', 'gone'], 'link')
    expect(Object.keys(patches).sort()).toEqual(['b', 'c'])
    expect(patches.b).toEqual(roleChange(doc, doc.edges.b, 'link'))
    expect(patches.c).toEqual(roleChange(doc, doc.edges.c, 'link'))
  })

  it('relookOthers answers for any patches of connectors: a stored role taken away again', () => {
    const doc = line()
    const there = laid(doc, roleChanges(doc, ['c'], 'flow'))
    // "Use the usual" for the role: nothing stored, the drawing says a call again, and so says the connector before it.
    const usual: Record<string, EdgePatch> = { c: { ...roleChange(there, there.edges.c, 'call'), factory: { role: undefined } } }
    const others = relookOthers(there, usual)
    expect(Object.keys(others)).toEqual(['b'])
    const back = laid(there, { ...usual, ...others })
    expect(back.edges.c.factory).toBeUndefined()
    expect(lookOf(back.edges.b.style)).toEqual(roleLook('call'))
  })

  it('changes neither the diagram nor the connectors it is given', () => {
    const doc = line()
    const before = JSON.stringify(doc)
    roleChanges(doc, ['c'], 'flow')
    relookOthers(doc, { c: { factory: { role: 'flow' } } })
    expect(JSON.stringify(doc)).toBe(before)
  })
})

describe('onChange', () => {
  it('stores the outcome, and labels a connector that had no label with its word', () => {
    const doc = drawing({ way: { to: 'ci' } })
    expect(onChange(doc.edges.way, 'failed')).toEqual({ factory: { on: 'failed' }, label: 'failed' })
    expect(onChange(doc.edges.way, 'gaveUp')).toEqual({ factory: { on: 'gaveUp' }, label: 'gave up' })
    expect(onChange(doc.edges.way, '  timedOut ')).toEqual({ factory: { on: 'timedOut' }, label: 'timed out' })
  })

  it('changes a label that was still the word of the outcome it had', () => {
    const doc = drawing({ way: { to: 'ci', factory: { on: 'failed' }, label: 'failed' }, loud: { to: 'ci', factory: { on: 'gaveUp' }, label: ' Gave  Up ' } })
    // "changed" is said "sent back with changes" (the core's 2.4): the label says what every list says.
    expect(onChange(doc.edges.way, 'changed')).toEqual({ factory: { on: 'changed' }, label: 'sent back with changes' })
    expect(onChange(doc.edges.loud, 'rejected')).toEqual({ factory: { on: 'rejected' }, label: 'rejected' })
  })

  it("leaves a label of the person's own alone", () => {
    const doc = drawing({ way: { to: 'ci', factory: { on: 'failed' }, label: 'red build' } })
    expect(onChange(doc.edges.way, 'changed')).toEqual({ factory: { on: 'changed' } })
    expect(onChange(doc.edges.way, '')).toEqual({ factory: { on: undefined } })
  })

  it('back to any way: nothing stored, and the word of the outcome goes from the label', () => {
    const doc = drawing({ way: { to: 'ci', factory: { role: 'flow', on: 'failed' }, label: 'failed' }, plain: { to: 'ci' } })
    const patch = onChange(doc.edges.way, '')
    expect(patch).toEqual({ factory: { on: undefined }, label: '' })
    const next = patched(doc.edges.way, patch)
    expect(next.factory).toEqual({ role: 'flow' })
    expect(next.label).toBe('')
    // Nothing to change on a connector with no label.
    expect(onChange(doc.edges.plain, '')).toEqual({ factory: { on: undefined } })
  })

  it('refuses a name an outcome cannot have', () => {
    const doc = drawing({ way: { to: 'ci' } })
    expect(onChange(doc.edges.way, 'needs-changes')).toEqual({})
    expect(onChange(doc.edges.way, '9 lives')).toEqual({})
    expect(onChange(doc.edges.way, 'x'.repeat(25))).toEqual({})
    expect(onChange(doc.edges.way, 'constructor')).toEqual({})
    expect(onChange(doc.edges.way, undefined as unknown as string)).toEqual({ factory: { on: undefined } })
  })
})

describe('isStoreCall and readWriteChange', () => {
  const doc = drawing({
    remember: { to: 'memory' },
    record: { to: 'traces' },
    ask: { to: 'model' },
    work: { to: 'computer' },
    handed: { to: 'memory', factory: { role: 'flow' } },
    scenery: { to: 'zone' },
  })
  const graph = readFactory(doc)

  it('is true for a call into a store, a record included, and for nothing else', () => {
    expect(isStoreCall(linkIn(graph, 'remember'), graph)).toBe(true)
    expect(isStoreCall(linkIn(graph, 'record'), graph)).toBe(true)
    expect(isStoreCall(linkIn(graph, 'ask'), graph)).toBe(false)
    expect(isStoreCall(linkIn(graph, 'work'), graph)).toBe(false)
    expect(isStoreCall(linkIn(graph, 'handed'), graph)).toBe(false)
    expect(isStoreCall(linkIn(graph, 'scenery'), graph)).toBe(false)
    expect(isStoreCall(linkIn(graph, 'start'), graph)).toBe(false)
  })

  it('is true for the stores of the lens (2.7) and for a record, a registry, a database, a table, a cache and storage; not for a model or a tool', () => {
    const other = createDocument('Stores and records')
    const layerId = other.layers[0].id
    const shapes: Array<[string, string]> = [
      ['trigger', 'chat-message'],
      ['coder', 'ephemeral-agent'],
      ['session', 'agent-session'],
      ['secret', 'secret'],
      ['checkpoint', 'checkpoint'],
      ['audit', 'audit-log'],
      ['database', 'database'],
      ['table', 'table'],
      ['cache', 'cache'],
      ['storage', 'storage'],
      ['skills', 'skill-registry'],
      ['artifacts', 'artifact-registry'],
      ['model', 'bedrock'],
      ['tool', 'tool-call'],
    ]
    shapes.forEach(([id, concept], column) => {
      other.nodes[id] = createNode({ id, concept, layerId, x: column * 240, z: 0 })
    })
    other.edges.start = createEdge({ id: 'start', source: 'trigger', target: 'coder' })
    for (const [id] of shapes.slice(2)) {
      const edge = createEdge({ id, source: 'coder', target: id })
      edge.factory = { role: 'call' }
      other.edges[id] = edge
    }
    const read = readFactory(other)
    const answers = Object.fromEntries(shapes.slice(2).map(([id]) => [id, isStoreCall(linkIn(read, id), read)]))
    // A session, a secret and a checkpoint are stores to the lens. An audit log, a database, a table, a cache, storage and
    // the two registries are none to it, and "Reads" and "Writes" are offered for a call into one all the same,
    // as the first wave built it. A model and a tool are asked, not read or written.
    expect(answers).toEqual({
      session: true,
      secret: true,
      checkpoint: true,
      audit: true,
      database: true,
      table: true,
      cache: true,
      storage: true,
      skills: true,
      artifacts: true,
      model: false,
      tool: false,
    })
  })

  it('"Writes" carries a memory write, "Reads" a context read', () => {
    expect(readWriteChange(true)).toEqual({ factory: { carries: 'memory' } })
    expect(readWriteChange(false)).toEqual({ factory: { carries: 'context' } })
  })

  it('a record is written with a trace', () => {
    expect(readWriteChange(true, true)).toEqual({ factory: { carries: 'trace' } })
    expect(readWriteChange(false, true)).toEqual({ factory: { carries: 'context' } })
  })

  it('what it sets is what the graph then reads as a write or a read', () => {
    const written = drawing({ remember: { to: 'memory' } })
    written.edges.remember = patched(written.edges.remember, readWriteChange(true))
    expect(linkIn(readFactory(written), 'remember').carries).toBe('memory')
    written.edges.remember = patched(written.edges.remember, readWriteChange(false))
    expect(linkIn(readFactory(written), 'remember').carries).toBe('context')
  })
})

describe('roleChange of a connector with an end somebody chose', () => {
  const chosen = (style: Partial<EdgeStyle>, headsSaid: HeadsSaid): ArchDocument => {
    const doc = drawing({ way: { to: 'ci', style } })
    doc.edges.way.headsSaid = headsSaid
    return doc
  }

  it('lays the whole look of the new role, its ends too, and gives the choice back: the connector follows again', () => {
    // An end that differs from the hand-off's own, the hand-off's own end chosen, and both ends chosen.
    for (const doc of [chosen({ arrowEnd: 'dot' }, 'end'), chosen({ arrowEnd: 'arrow' }, 'end'), chosen({ arrowStart: 'dot', arrowEnd: 'bar' }, 'both')]) {
      expect(resolveEdgeFactory(doc, doc.edges.way).role).toBe('flow')
      const patch = roleChange(doc, doc.edges.way, 'uses')
      expect(lookOf(patched(doc.edges.way, patch).style)).toEqual(roleLook('uses'))
      expect('headsSaid' in patch).toBe(true)
      expect(patch.headsSaid).toBeUndefined()
      expect('headsSaid' in withPatch(doc.edges.way, patch)).toBe(false)
    }
  })

  it('leaves a look whose dashes or width a person changed alone, and the choice with it', () => {
    for (const doc of [chosen({ dash: 'dotted', arrowEnd: 'dot' }, 'end'), chosen({ width: 6 }, 'start')]) {
      const patch = roleChange(doc, doc.edges.way, 'uses')
      expect(patch.style).toBeUndefined()
      expect('headsSaid' in patch).toBe(false)
    }
  })

  it('leaves the choice where the role chosen is the one the connector has', () => {
    const doc = chosen({ arrowEnd: 'dot' }, 'end')
    expect(roleChange(doc, doc.edges.way, 'flow')).toEqual({ factory: { role: 'flow' } })
    expect('headsSaid' in roleChange(doc, doc.edges.way, 'flow')).toBe(false)
  })

  it('names no choice in the patch of a connector that has none', () => {
    const doc = drawing({ way: { to: 'ci' } })
    expect('headsSaid' in roleChange(doc, doc.edges.way, 'call')).toBe(false)
  })
})
