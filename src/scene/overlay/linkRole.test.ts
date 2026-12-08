import { beforeEach, describe, expect, it } from 'vitest'
import { roleChange, roleChanges, ROLE_ORDER } from '../../factory/build/connect'
import { roleWords } from '../../factory/build/words'
import { createDocument, createEdge, createNode, DEFAULT_EDGE_STYLE } from '../../model/defaults'
import { connectDefaults, edgeLookForRole, resolveEdgeFactory } from '../../model/factory'
import type { ArchDocument, EdgeFactory, EdgeFlow, EdgePatch, EdgeStyle, LinkRole } from '../../model/types'
import { useDoc } from '../../store/docStore'
import * as linkRole from './linkRole'
import { connectorsOf, LINK_ROLES, roleInForce, writeRole } from './linkRole'

/**
 * What a connector is in a run, as the stage's context menu reads it, and as it writes it in the views where
 * the Build view's command cannot run. One function says what choosing a role changes, Build's `roleChanges`
 * (docs/design/ai-factory-spec.md, 8.10; `roleChange` for each connector, and the look of the others that read
 * otherwise for it): the overlay has no rule of its own, and the last group holds what is written here to what
 * that view's own action writes.
 */

type Spec = { to: string; factory?: Partial<EdgeFactory>; style?: Partial<EdgeStyle>; label?: string; flow?: Partial<EdgeFlow> }

/** A trigger, a coding agent, a pipeline, a model, a computer and a plain box; a connector from the agent to each asked for. */
function drawing(connectors: Record<string, Spec> = {}): ArchDocument {
  const doc = createDocument('Connectors')
  const layerId = doc.layers[0].id
  const shapes: Array<[string, string | undefined]> = [
    ['trigger', 'chat-message'],
    ['coder', 'ephemeral-agent'],
    ['ci', 'ci-pipeline'],
    ['model', 'bedrock'],
    ['computer', 'computer'],
    ['box', undefined],
  ]
  shapes.forEach(([id, concept], column) => {
    doc.nodes[id] = createNode({ id, concept, layerId, x: column * 240, z: 0 })
  })
  doc.edges.start = createEdge({ id: 'start', source: 'trigger', target: 'coder' })
  for (const [id, spec] of Object.entries(connectors)) {
    const edge = createEdge({ id, source: 'coder', target: spec.to, ...(spec.style ? { style: spec.style } : {}) })
    if (spec.factory) edge.factory = { ...spec.factory }
    if (spec.label !== undefined) edge.label = spec.label
    if (spec.flow) edge.flow = { ...spec.flow }
    doc.edges[id] = edge
  }
  return doc
}

const ROLES: readonly LinkRole[] = ['flow', 'call', 'uses', 'link']
const lookOf = (role: LinkRole): Partial<EdgeStyle> => ({ ...DEFAULT_EDGE_STYLE, ...edgeLookForRole(role) })

describe('the four things a connector can be', () => {
  it('are Hand-off, Call, Uses and Relation, in the order Build has them', () => {
    expect(LINK_ROLES.map((one) => one.label)).toEqual(['Hand-off', 'Call', 'Uses', 'Relation'])
    expect(LINK_ROLES.map((one) => one.role)).toEqual(['flow', 'call', 'uses', 'link'])
    expect(LINK_ROLES.map((one) => one.role)).toEqual([...ROLE_ORDER])
  })

  it('are worded by the function the Design tab words "This is" with', () => {
    expect(LINK_ROLES.map((one) => one.label)).toEqual(LINK_ROLES.map((one) => roleWords(one.role)))
  })

  it('read as the choices of "This is" in the Design tab do', async () => {
    // The tab's rows, asked for here so that a Build file that is mid-edit fails this test and not the file.
    const { runFields } = await import('../../factory/build/fields')
    const { readFactory } = await import('../../factory/engine')
    const doc = drawing({ way: { to: 'ci' } })
    const graph = readFactory(doc)
    const link = [...graph.links.values()].find((one) => one.edgeId === 'way')!
    const { first, more } = runFields(link, graph, doc)
    const thisIs = [...first, ...more].find((field) => field.label === 'This is')
    expect(thisIs?.options?.map((option) => option.label)).toEqual(LINK_ROLES.map((one) => one.label))
    expect(thisIs?.options?.map((option) => option.value)).toEqual(LINK_ROLES.map((one) => one.role))
  })

  it('leave the rule to Build: the overlay has no patch of its own', () => {
    expect(Object.keys(linkRole).sort()).toEqual(['LINK_ROLES', 'connectorsOf', 'roleInForce', 'writeRole'])
  })
})

describe('roleInForce', () => {
  const doc = drawing({ toCi: { to: 'ci' }, toModel: { to: 'model' }, toComputer: { to: 'computer' } })

  it('reads the drawing while nothing was chosen', () => {
    expect(roleInForce(doc, ['toCi'])).toBe('flow')
    expect(roleInForce(doc, ['toModel'])).toBe('call')
    expect(roleInForce(doc, ['toComputer'])).toBe('uses')
    // The same as the app's own reading of each.
    for (const id of ['start', 'toCi', 'toModel', 'toComputer']) expect(roleInForce(doc, [id])).toBe(resolveEdgeFactory(doc, doc.edges[id]).role)
  })

  it('is what was chosen once something was', () => {
    const chosen = drawing({ toCi: { to: 'ci', factory: { role: 'link' } }, toModel: { to: 'model', factory: { role: 'flow' } } })
    expect(roleInForce(chosen, ['toCi'])).toBe('link')
    expect(roleInForce(chosen, ['toModel'])).toBe('flow')
  })

  it('is one role for several connectors only when they all are that', () => {
    expect(roleInForce(doc, ['start', 'toCi'])).toBe('flow')
    expect(roleInForce(doc, ['toCi', 'toModel'])).toBeNull()
  })

  it('is nothing for no connectors, and leaves out what is not in the diagram', () => {
    expect(roleInForce(doc, [])).toBeNull()
    expect(roleInForce(doc, ['gone'])).toBeNull()
    expect(roleInForce(doc, ['gone', 'toModel'])).toBe('call')
    expect(connectorsOf(doc, ['gone', 'toModel', 'constructor'])).toEqual(['toModel'])
  })
})

describe('writeRole', () => {
  beforeEach(() => {
    useDoc.getState().setDocument(drawing({ way: { to: 'ci', factory: { on: 'failed', share: 0.25 } }, ask: { to: 'model' } }))
  })
  const doc = () => useDoc.getState().doc

  it('writes the role of each connector, with its look, in one undo step', () => {
    const steps = useDoc.getState().past.length
    writeRole(['way', 'ask'], 'uses')
    expect(doc().edges.way.factory).toEqual({ role: 'uses' })
    expect(doc().edges.ask.factory).toEqual({ role: 'uses' })
    expect(doc().edges.way.style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot', arrowStart: 'none' })
    expect(doc().edges.ask.style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot', arrowStart: 'none' })
    expect(useDoc.getState().past.length).toBe(steps + 1)
    useDoc.getState().undo()
    expect(doc().edges.way.factory).toEqual({ on: 'failed', share: 0.25 })
    expect(doc().edges.ask.factory).toBeUndefined()
    expect(doc().edges.way.style).toEqual(DEFAULT_EDGE_STYLE)
  })

  it('goes through updateEdge, once for each connector', () => {
    const calls: Array<[string, unknown]> = []
    const original = useDoc.getState().updateEdge
    useDoc.setState({ updateEdge: (id, patch) => (calls.push([id, patch]), original(id, patch)) })
    try {
      writeRole(['way', 'ask'], 'call')
    } finally {
      useDoc.setState({ updateEdge: original })
    }
    expect(calls.map(([id]) => id)).toEqual(['way', 'ask'])
    expect(calls[0][1]).toMatchObject({ factory: { role: 'call' } })
    expect(calls[1][1]).toEqual({ factory: { role: 'call' } })
    expect(doc().edges.way.factory).toEqual({ role: 'call' })
    expect(doc().edges.ask.factory).toEqual({ role: 'call' })
  })

  it('does nothing, and leaves no undo step, for connectors that are not there', () => {
    const steps = useDoc.getState().past.length
    const before = doc()
    writeRole([], 'call')
    writeRole(['gone'], 'call')
    expect(doc()).toBe(before)
    expect(useDoc.getState().past.length).toBe(steps)
    expect(useDoc.getState().inGesture()).toBe(false)
  })

  it('leaves a connector alone that has the role stored already: choosing it again is no undo step', () => {
    writeRole(['way'], 'call')
    const steps = useDoc.getState().past.length
    const before = doc()
    writeRole(['way'], 'call')
    expect(doc()).toBe(before)
    expect(useDoc.getState().past.length).toBe(steps)
    expect(useDoc.getState().inGesture()).toBe(false)
    // Of several, the others are written, in one step; a role the drawing only implies is stored.
    writeRole(['way', 'ask'], 'call')
    expect(doc().edges.way).toBe(before.edges.way)
    expect(doc().edges.ask.factory).toEqual({ role: 'call' })
    expect(useDoc.getState().past.length).toBe(steps + 1)
  })

  it('joins an undo step that is already open instead of closing it', () => {
    const steps = useDoc.getState().past.length
    useDoc.getState().begin()
    writeRole(['ask'], 'link')
    expect(useDoc.getState().inGesture()).toBe(true)
    useDoc.getState().commit()
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(doc().edges.ask.factory).toEqual({ role: 'link' })
  })

  it('also gives the connectors that read otherwise after it the look of their new role, in the same undo step, as Build does', async () => {
    // A ticket, an agent, a gateway and a model, each connector with the look it is made with: the ticket is
    // handed to the agent ('a'), the agent calls the gateway ('b'), the gateway calls the model ('c').
    const line = createDocument('A line')
    const layerId = line.layers[0].id
    const shapes = [['ticket', 'new-ticket'], ['agent', 'ephemeral-agent'], ['gateway', 'llm-gateway'], ['model', 'bedrock']]
    shapes.forEach(([id, concept], column) => {
      line.nodes[id] = createNode({ id, concept, layerId, x: column * 240, z: 0 })
    })
    for (const [id, source, target] of [['a', 'ticket', 'agent'], ['b', 'agent', 'gateway'], ['c', 'gateway', 'model']]) {
      const edge = createEdge({ id, source, target })
      line.edges[id] = edge
      line.edges[id] = { ...edge, ...connectDefaults(line, edge) }
    }
    const reads = (id: string): LinkRole => resolveEdgeFactory(doc(), doc().edges[id]).role
    useDoc.getState().setDocument(structuredClone(line))
    expect(['a', 'b', 'c'].map(reads)).toEqual(['flow', 'call', 'call'])
    expect(doc().edges.b.style).toEqual(lookOf('call'))
    const steps = useDoc.getState().past.length

    // "Hand-off" chosen in the stage's menu for the call into the model: the gateway hands work on now, so the
    // call into the gateway is a hand-off too, and is drawn as one.
    writeRole(['c'], 'flow')
    expect(['a', 'b', 'c'].map(reads)).toEqual(['flow', 'flow', 'flow'])
    expect(doc().edges.b.style).toEqual(lookOf('flow'))
    expect(doc().edges.c.style).toEqual(lookOf('flow'))
    // Nothing is stored on the connector that was not chosen: it goes on following the drawing.
    expect(doc().edges.b.factory).toBeUndefined()
    expect(doc().edges.c.factory).toEqual({ role: 'flow' })
    expect(useDoc.getState().past.length).toBe(steps + 1)
    const left = doc().edges

    // One undo takes both back.
    useDoc.getState().undo()
    expect(doc().edges).toEqual(line.edges)

    // Build's "This is" leaves every connector of the drawing the same.
    const { setRole } = await import('../../ui/factory/build/actions')
    useDoc.getState().setDocument(structuredClone(line))
    setRole(['c'], 'flow')
    expect(doc().edges).toEqual(left)
  })
})

describe('what is written here and what the Build view writes', () => {
  // Every role the drawing can imply, a role that was chosen, fields of a hand-off and of a call, the look each
  // role is made with, the look every connector starts from, and looks a person changed.
  const cases: Record<string, Spec> = {
    plain: { to: 'ci' },
    branch: { to: 'ci', factory: { on: 'failed', share: 0.25, carries: 'task' } },
    ask: { to: 'model' },
    askMany: { to: 'model', factory: { times: 8, parks: true, share: 0.5 }, style: lookOf('call') },
    held: { to: 'computer' },
    heldLook: { to: 'computer', style: lookOf('uses') },
    relation: { to: 'box', factory: { role: 'link' }, style: lookOf('link') },
    chosenFlow: { to: 'model', factory: { role: 'flow', on: 'passed' } },
    chosenCall: { to: 'ci', factory: { role: 'call', times: 3 }, style: lookOf('call') },
    ownLook: { to: 'ci', style: { dash: 'dashed', width: 6, arrowStart: 'arrow' } },
    ownColour: { to: 'model', style: { color: '#ff0000', opacity: 0.4 } },
    thin: { to: 'ci', style: { width: 1.75 } },
    // Labels: the word of the outcome it is taken for (as it is said, as it is named, spaced, blank), a label
    // of the person's, a word with no outcome behind it, and the same on a call.
    labelWord: { to: 'ci', factory: { on: 'failed', share: 0.25 }, label: 'failed' },
    labelWords: { to: 'ci', factory: { on: 'timedOut' }, label: ' Timed  out ' },
    labelName: { to: 'ci', factory: { on: 'needs_changes' }, label: 'NEEDS_CHANGES' },
    labelBlank: { to: 'ci', factory: { on: 'failed' }, label: '  ' },
    labelOwn: { to: 'ci', factory: { on: 'failed' }, label: 'try again' },
    labelNoOutcome: { to: 'ci', label: 'failed' },
    labelChosenFlow: { to: 'model', factory: { role: 'flow', on: 'passed' }, label: 'Passed' },
    labelOnCall: { to: 'model', factory: { on: 'failed' }, label: 'failed' },
    labelOwnLook: { to: 'ci', factory: { on: 'failed' }, label: 'failed', style: { dash: 'dashed', width: 6 } },
    // "Takes only" (8.4): what a hand-off is taken by, which goes with the hand-off.
    takesOnly: { to: 'ci', factory: { on: 'failed', share: 0.25, only: 'task' } },
    takesOnlyChosen: { to: 'model', factory: { role: 'flow', only: 'pull-request' } },
    // A use and a relation as they are made: no data flows along them in Basic.
    usesNoData: { to: 'computer', factory: { role: 'uses' }, style: lookOf('uses'), flow: { enabled: false } },
    relationNoData: { to: 'box', factory: { role: 'link' }, style: lookOf('link'), flow: { enabled: false } },
  }
  const doc = drawing(cases)
  const ids = ['start', ...Object.keys(cases)]

  /** What `writeRole` hands to `updateEdge` for one connector: nothing when it leaves the connector alone. */
  function written(id: string, role: LinkRole): EdgePatch | undefined {
    useDoc.getState().setDocument(structuredClone(doc))
    const patches: Record<string, EdgePatch[]> = {}
    const original = useDoc.getState().updateEdge
    useDoc.setState({ updateEdge: (edge, patch) => ((patches[edge] ??= []).push(patch), original(edge, patch)) })
    try {
      writeRole([id], role)
    } finally {
      useDoc.setState({ updateEdge: original })
    }
    // Every connector Build's one function names is handed its patch, once, and no other connector is handed anything.
    const named = doc.edges[id].factory?.role === role ? {} : roleChanges(doc, [id], role)
    expect(patches, `${id} to ${role}`).toEqual(Object.fromEntries(Object.entries(named).map(([edge, patch]) => [edge, [patch]])))
    return patches[id]?.[0]
  }

  for (const id of ids) {
    it(`"${id}" is handed the patch of roleChange and nothing else, whichever of the four is chosen`, () => {
      for (const role of ROLES) {
        // A role that is stored already is left alone, as the Build view's command leaves it.
        const expected = doc.edges[id].factory?.role === role ? undefined : roleChange(doc, doc.edges[id], role)
        expect(written(id, role), `${id} to ${role}`).toEqual(expected)
      }
    })
  }

  it('so a hand-off that stops being one loses the word of its outcome, and a label of the person’s stays', () => {
    // Build's rule, seen through the write: the overlay adds nothing to it and takes nothing from it.
    expect(written('labelWord', 'call')).toEqual({
      factory: { role: 'call', on: undefined, share: undefined, only: undefined },
      label: '',
      style: { width: 1.75 },
    })
    expect(written('labelOwn', 'call')).not.toHaveProperty('label')
    expect(written('ownLook', 'uses')).toEqual({ factory: { role: 'uses', on: undefined, share: undefined, only: undefined } })
  })

  it('and loses what it took only ("Takes only"), with the outcome and the share it was taken for', () => {
    // `toEqual` passes over a field that is `undefined`: the patch is asked whether it names the field at all,
    // and then what is left in the document is read, where a field that was dropped is not there.
    for (const role of ['call', 'uses', 'link'] as const) {
      for (const id of ['takesOnly', 'takesOnlyChosen']) {
        const patch = written(id, role)
        const dropped = patch?.factory ?? {}
        for (const field of ['on', 'share', 'only'] as const) {
          expect(Object.hasOwn(dropped, field), `${id} to ${role}: the patch names "${field}"`).toBe(true)
          expect(dropped[field], `${id} to ${role}: "${field}" is dropped`).toBeUndefined()
        }
        // `written` has just made the write, through the store: this is the connector it left.
        expect(useDoc.getState().doc.edges[id].factory, `${id} to ${role}`).toStrictEqual({ role })
      }
    }
    // It stays a hand-off: nothing of it goes.
    expect(written('takesOnly', 'flow')).toEqual({ factory: { role: 'flow' } })
    expect(useDoc.getState().doc.edges.takesOnly.factory).toStrictEqual({ role: 'flow', on: 'failed', share: 0.25, only: 'task' })
  })

  it('hands on the data flow roleChange gives with a role, and it is stored', () => {
    for (const id of ['usesNoData', 'relationNoData']) {
      for (const role of ROLES) {
        if (doc.edges[id].factory?.role === role) continue
        const expected = roleChange(doc, doc.edges[id], role)
        expect(written(id, role)?.flow, `${id} to ${role}`).toEqual(expected.flow)
        // `written` has just made the write, through the store: this is the connector it left.
        if (expected.flow) expect(useDoc.getState().doc.edges[id].flow, `${id} to ${role}`).toMatchObject(expected.flow)
        else expect(useDoc.getState().doc.edges[id].flow, `${id} to ${role}`).toEqual(doc.edges[id].flow)
      }
    }
    // As ruled: a use made a hand-off carries data in Basic again; a hand-off made a use keeps its data flow.
    expect(written('usesNoData', 'flow')?.flow).toEqual({ enabled: true })
    expect(written('plain', 'uses')).not.toHaveProperty('flow')
  })

  it('leave the same connector and the same number of undo steps, through the store', async () => {
    // The Build view's own action, as its commands run it. Asked for here, so that the tests above do not hang on it.
    const { setRole } = await import('../../ui/factory/build/actions')
    const left = (write: (ids: readonly string[], role: LinkRole) => void, id: string, role: LinkRole) => {
      useDoc.getState().setDocument(structuredClone(doc))
      const before = useDoc.getState().past.length
      write([id], role)
      return { edge: useDoc.getState().doc.edges[id], steps: useDoc.getState().past.length - before }
    }
    for (const id of ids) {
      for (const role of ROLES) expect(left(writeRole, id, role), `${id} to ${role}`).toEqual(left(setRole, id, role))
    }
  })
})
