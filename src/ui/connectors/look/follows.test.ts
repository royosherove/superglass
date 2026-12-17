import { describe, expect, it } from 'vitest'
import { createEdge, DEFAULT_EDGE_STYLE } from '../../../model/defaults'
import { connectDefaults, edgeLookForRole, relookDefaults, resolveEdgeFactory } from '../../../model/factory'
import { HEAD_FIELDS, headFieldsSaid } from '../../../model/headsSaid'
import type { HeadsSaid } from '../../../model/headsSaid'
import { readFactory } from '../../../factory/engine/graph'
import type { ArchDocument, EdgeItem, EdgeStyle, ID } from '../../../model/types'
import { loadSample } from '../../../samples'
import { followingOf, followsRole, lookOfRole } from './follows'
import type { Following } from './follows'

/**
 * "This connector still follows its role" is the model's rule (`looksAsMadeButSaidHeads`, which `relookDefaults` asks), and
 * follows.ts asks the model for it. It is held to what the rule is for here, on "Ticket to pull request": whatever
 * `followsRole` calls following is given another look when its role changes, and whatever it calls kept is not.
 */

const example = (): ArchDocument => loadSample('ticket-to-pull-request') as ArchDocument

/** The example with one connector changed. */
function withEdge(doc: ArchDocument, id: ID, change: (edge: EdgeItem) => EdgeItem): ArchDocument {
  return { ...doc, edges: { ...doc.edges, [id]: change(doc.edges[id]) } }
}

/** A hand-off from Bedrock on to the pull request: the calls into the gateway and into Bedrock then read as hand-offs. */
function withWayOn(doc: ArchDocument): ArchDocument {
  const drawn = createEdge({ id: 'e_drawn', source: 'n_bedrock', target: 'n_pull_request' })
  return { ...doc, edges: { ...doc.edges, e_drawn: drawn } }
}

const HAND_OFF = 'e_new_ticket_to_agent'
const CALL = 'e_agent_to_llm_gateway'
const STORED_CALL = 'e_agent_to_checkpoint'

describe('a look that follows a role', () => {
  it('holds for every connector of the examples as they ship', () => {
    for (const id of ['ticket-to-pull-request', 'agent-platform-2027']) {
      const doc = loadSample(id) as ArchDocument
      expect(Object.values(doc.edges).filter((edge) => !followsRole(doc, edge)).map((edge) => edge.id)).toEqual([])
    }
  })

  it('a hand-off as made follows; made 6 wide, dashed or given another end it does not', () => {
    const doc = example()
    expect(resolveEdgeFactory(doc, doc.edges[HAND_OFF]).role).toBe('flow')
    expect(followsRole(doc, doc.edges[HAND_OFF])).toBe(true)

    const wide = withEdge(doc, HAND_OFF, (edge) => ({ ...edge, style: { ...edge.style, width: 6 } }))
    expect(followsRole(wide, wide.edges[HAND_OFF])).toBe(false)
    // The trap: a hand-off's look names no width, so the role's look laid over the style it HAS is what it has.
    expect(connectDefaults(wide, wide.edges[HAND_OFF]).style).toEqual(wide.edges[HAND_OFF].style)

    const dashed = withEdge(doc, HAND_OFF, (edge) => ({ ...edge, style: { ...edge.style, dash: 'dashed' } }))
    expect(followsRole(dashed, dashed.edges[HAND_OFF])).toBe(false)
    const dot = withEdge(doc, HAND_OFF, (edge) => ({ ...edge, style: { ...edge.style, arrowEnd: 'dot' } }))
    expect(followsRole(dot, dot.edges[HAND_OFF])).toBe(false)
    const both = withEdge(doc, HAND_OFF, (edge) => ({ ...edge, style: { ...edge.style, arrowStart: 'arrow' } }))
    expect(followsRole(both, both.edges[HAND_OFF])).toBe(false)
  })

  it('does not follow with its data flow off, whether its role is stored or read from the drawing', () => {
    const doc = example()
    const off = withEdge(doc, HAND_OFF, (edge) => ({ ...edge, flow: { ...edge.flow, enabled: false } }))
    expect(followsRole(off, off.edges[HAND_OFF])).toBe(false)
    // A call that stores its role stays a call with its data flow off, and that alone ends the following.
    expect(doc.edges[STORED_CALL].factory?.role).toBe('call')
    const callOff = withEdge(doc, STORED_CALL, (edge) => ({ ...edge, flow: { ...edge.flow, enabled: false } }))
    expect(resolveEdgeFactory(callOff, callOff.edges[STORED_CALL]).role).toBe('call')
    expect(followsRole(callOff, callOff.edges[STORED_CALL])).toBe(false)
  })

  it('goes on following through a change of colour, of strength, of kind of line, of text and of bend points', () => {
    const doc = example()
    const changes: Array<(edge: EdgeItem) => EdgeItem> = [
      (edge) => ({ ...edge, style: { ...edge.style, color: '#ff6b63' } }),
      (edge) => ({ ...edge, style: { ...edge.style, opacity: 0.4 } }),
      (edge) => ({ ...edge, routing: 'curved' }),
      (edge) => ({ ...edge, routing: 'straight' }),
      (edge) => ({ ...edge, label: 'checks' }),
      (edge) => ({ ...edge, waypoints: [{ x: 0, z: 40 }] }),
    ]
    for (const change of changes) {
      for (const id of [HAND_OFF, CALL]) {
        const changed = withEdge(doc, id, change)
        expect(followsRole(changed, changed.edges[id])).toBe(true)
        // And the role is what it was: a look never changes what a connector is in a run.
        expect(resolveEdgeFactory(changed, changed.edges[id]).role).toBe(resolveEdgeFactory(doc, doc.edges[id]).role)
      }
    }
  })

  it('is the rule relookDefaults goes by: what follows is relooked when its role changes, what is kept is not', () => {
    const variants: Array<[string, (edge: EdgeItem) => EdgeItem]> = [
      ['as made', (edge) => edge],
      ['6 wide', (edge) => ({ ...edge, style: { ...edge.style, width: 6 } })],
      ['a new connector’s width', (edge) => ({ ...edge, style: { ...edge.style, width: DEFAULT_EDGE_STYLE.width } })],
      ['dotted', (edge) => ({ ...edge, style: { ...edge.style, dash: 'dotted' } })],
      ['no end', (edge) => ({ ...edge, style: { ...edge.style, arrowEnd: 'none' } })],
      ['another colour', (edge) => ({ ...edge, style: { ...edge.style, color: '#4f8cff' } })],
      ['curved', (edge) => ({ ...edge, routing: 'curved' })],
      ['data flow off, role stored', (edge) => ({ ...edge, factory: { ...edge.factory, role: 'call' }, flow: { enabled: false } })],
    ]
    let relooked = 0
    let left = 0
    for (const [name, change] of variants) {
      // Both calls on the way to Bedrock, changed alike, then the connector that makes hand-offs of them.
      let before = example()
      for (const id of [CALL, 'e_llm_gateway_to_bedrock']) before = withEdge(before, id, change)
      const after = withWayOn(before)
      const looks = relookDefaults(before, after)
      for (const edge of Object.values(before.edges)) {
        const had = resolveEdgeFactory(before, edge).role
        const is = resolveEdgeFactory(after, after.edges[edge.id]).role
        if (had === is) continue
        expect([name, edge.id, Object.hasOwn(looks, edge.id)]).toEqual([name, edge.id, followsRole(before, edge)])
        if (Object.hasOwn(looks, edge.id)) relooked++
        else left++
      }
    }
    // Both sides of the rule were met: connectors that were relooked and connectors that kept their look.
    expect(relooked).toBeGreaterThan(0)
    expect(left).toBeGreaterThan(0)
  })

  it('is that rule for the data flow too: a stored call made a hand-off is relooked unless its data flow was off', () => {
    const asHandOff = (doc: ArchDocument): ArchDocument =>
      withEdge(doc, STORED_CALL, (edge) => ({ ...edge, factory: { ...edge.factory, role: 'flow' } }))
    const on = example()
    expect(followsRole(on, on.edges[STORED_CALL])).toBe(true)
    expect(Object.keys(relookDefaults(on, asHandOff(on)))).toContain(STORED_CALL)
    const off = withEdge(on, STORED_CALL, (edge) => ({ ...edge, flow: { enabled: false } }))
    expect(followsRole(off, off.edges[STORED_CALL])).toBe(false)
    expect(Object.keys(relookDefaults(off, asHandOff(off)))).not.toContain(STORED_CALL)
  })
})

describe('a look and a run', () => {
  it('a changed look never changes what a connector is in a run, nor anything a run depends on', () => {
    const doc = example()
    const basis = readFactory(doc).basis
    const looks: Array<Partial<EdgeStyle>> = [
      { dash: 'dashed' },
      { dash: 'dotted' },
      { width: 6 },
      { width: 0.5 },
      { arrowEnd: 'dot' },
      { arrowEnd: 'none' },
      { arrowStart: 'arrow' },
      { dash: 'dashed', width: 6, arrowStart: 'dot', arrowEnd: 'none', color: '#ff6b63' },
    ]
    for (const id of Object.keys(doc.edges)) {
      const role = resolveEdgeFactory(doc, doc.edges[id]).role
      for (const look of looks) {
        const styled = withEdge(doc, id, (edge) => ({ ...edge, style: { ...edge.style, ...look } }))
        expect([id, resolveEdgeFactory(styled, styled.edges[id]).role]).toEqual([id, role])
        expect(readFactory(styled).basis).toBe(basis)
        // And the way back is a look too: the run is the same after "Look of its role".
        const again = withEdge(styled, id, (edge) => ({ ...edge, ...lookOfRole(styled, edge) }))
        expect(readFactory(again).basis).toBe(basis)
        expect(again.edges[id].style).toEqual({ ...doc.edges[id].style, color: again.edges[id].style.color })
      }
    }
  })
})

describe('the look of its role', () => {
  it('makes a hand-off that was made 6 wide follow again: solid, 2.5 wide, an arrow at its far end, none at its near one', () => {
    const doc = example()
    const styled = withEdge(doc, HAND_OFF, (edge) => ({
      ...edge,
      style: { ...edge.style, width: 6, dash: 'dashed', arrowStart: 'dot', color: '#ff6b63', opacity: 0.5 },
    }))
    const look = lookOfRole(styled, styled.edges[HAND_OFF])
    expect(look.style).toEqual({ color: '#ff6b63', opacity: 0.5, width: 2.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow' })
    // Nothing is said of a data flow that was never set.
    expect('flow' in look).toBe(false)
    const again = withEdge(styled, HAND_OFF, (edge) => ({ ...edge, ...look }))
    expect(followsRole(again, again.edges[HAND_OFF])).toBe(true)
    expect(again.edges[HAND_OFF].style).toEqual({ ...doc.edges[HAND_OFF].style, color: '#ff6b63', opacity: 0.5 })
  })

  it('turns the data flow of a call on again where it was off, and keeps the rest of the data flow', () => {
    const doc = example()
    const off = withEdge(doc, STORED_CALL, (edge) => ({ ...edge, flow: { enabled: false, speed: 260 } }))
    const look = lookOfRole(off, off.edges[STORED_CALL])
    expect(look.flow).toEqual({ enabled: true, speed: 260 })
    expect(look.style).toEqual(doc.edges[STORED_CALL].style)
    const again = withEdge(off, STORED_CALL, (edge) => ({ ...edge, ...look }))
    expect(followsRole(again, again.edges[STORED_CALL])).toBe(true)
    expect(resolveEdgeFactory(again, again.edges[STORED_CALL]).role).toBe('call')
  })

  it('never turns a data flow off: a use made solid goes back to dashes and a dot, its data flow as it was', () => {
    const doc = example()
    const use = 'e_agent_to_computers'
    expect(resolveEdgeFactory(doc, doc.edges[use]).role).toBe('uses')
    const styled = withEdge(doc, use, (edge) => ({ ...edge, style: { ...edge.style, dash: 'solid', arrowEnd: 'arrow' } }))
    expect(followsRole(styled, styled.edges[use])).toBe(false)
    const look = lookOfRole(styled, styled.edges[use])
    expect(look.style).toEqual(doc.edges[use].style)
    expect(look.flow).toEqual(doc.edges[use].flow)
  })

  it('takes the look of a new role when a later connector changes how it reads', () => {
    // A call made 6 wide, then given the look of its role: it follows again, so the edit that makes a hand-off of
    // it gives it a hand-off's look, as it does to one nobody touched.
    const doc = example()
    const wide = withEdge(doc, CALL, (edge) => ({ ...edge, style: { ...edge.style, width: 6 } }))
    expect(Object.keys(relookDefaults(wide, withWayOn(wide)))).not.toContain(CALL)
    const again = withEdge(wide, CALL, (edge) => ({ ...edge, ...lookOfRole(wide, wide.edges[CALL]) }))
    expect(again.edges[CALL].style.width).toBe(1.75)
    const looks = relookDefaults(again, withWayOn(again))
    expect(looks[CALL].style).toMatchObject({ width: 2.5, dash: 'solid', arrowEnd: 'arrow', arrowStart: 'none' })
  })
})

describe('a connector with an end somebody chose', () => {
  const chosen = (headsSaid: HeadsSaid, style: Partial<EdgeStyle> = {}) => (edge: EdgeItem): EdgeItem => ({ ...edge, headsSaid, style: { ...edge.style, ...style } })
  const byHand = (style: Partial<EdgeStyle>) => (edge: EdgeItem): EdgeItem => ({ ...edge, style: { ...edge.style, ...style } })
  /** Each state a connector can be in, and how much of its look follows its role then. */
  const STATES: ReadonlyArray<[string, (edge: EdgeItem) => EdgeItem, Following]> = [
    ['as made', (edge) => edge, 'all'],
    ['its far end chosen, as the role has it', chosen('end'), 'butEnd'],
    ['its far end chosen, a dot', chosen('end', { arrowEnd: 'dot' }), 'butEnd'],
    ['its near end chosen, an arrow', chosen('start', { arrowStart: 'arrow' }), 'butEnd'],
    ['both ends chosen, as the role has them', chosen('both'), 'butEnds'],
    ['both ends chosen, a dot and a bar', chosen('both', { arrowStart: 'dot', arrowEnd: 'bar' }), 'butEnds'],
    ['dashes changed by hand', byHand({ dash: 'dashed' }), 'none'],
    ['6 wide by hand and its far end chosen', chosen('end', { width: 6, arrowEnd: 'dot' }), 'none'],
    ['a dot at its far end that nobody is known to have chosen', byHand({ arrowEnd: 'dot' }), 'none'],
  ]
  const CALLS = [CALL, 'e_llm_gateway_to_bedrock']

  it('says how much of its look follows: all of it, all but the chosen end or ends, or none of it', () => {
    for (const [name, change, following] of STATES) {
      const doc = withEdge(example(), HAND_OFF, change)
      expect([name, followingOf(doc, doc.edges[HAND_OFF])]).toEqual([name, following])
      expect([name, followsRole(doc, doc.edges[HAND_OFF])]).toEqual([name, following === 'all'])
    }
  })

  it('says what relookDefaults does when its role changes: what follows is laid anew, a chosen end stays, a kept look is left', () => {
    for (const [name, change, following] of STATES) {
      let before = example()
      for (const id of CALLS) before = withEdge(before, id, change)
      const after = withWayOn(before)
      const looks = relookDefaults(before, after)
      for (const id of CALLS) {
        const edge = before.edges[id]
        const is = resolveEdgeFactory(after, after.edges[id]).role
        expect([name, id, resolveEdgeFactory(before, edge).role === is]).toEqual([name, id, false])
        expect([name, id, followingOf(before, edge)]).toEqual([name, id, following])
        expect([name, id, Object.hasOwn(looks, id)]).toEqual([name, id, following !== 'none'])
        if (following === 'none') continue
        const role = { ...DEFAULT_EDGE_STYLE, ...edgeLookForRole(is) }
        const laid = looks[id].style
        expect([name, id, laid.dash, laid.width]).toEqual([name, id, role.dash, role.width])
        const said: readonly string[] = headFieldsSaid(edge)
        for (const end of HEAD_FIELDS) expect([name, id, end, laid[end]]).toEqual([name, id, end, said.includes(end) ? edge.style[end] : role[end]])
      }
    }
  })

  it('follows whole again with the look of its role: the ends are the role’s', () => {
    for (const [name, change, following] of STATES) {
      const doc = withEdge(example(), HAND_OFF, change)
      const back = withEdge(doc, HAND_OFF, (edge) => {
        const { headsSaid: _given, ...rest } = edge
        return { ...rest, ...lookOfRole(doc, edge) }
      })
      expect([name, following, followingOf(back, back.edges[HAND_OFF])]).toEqual([name, following, 'all'])
    }
  })
})
