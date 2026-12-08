import { describe, expect, it } from 'vitest'
import { factoryReport } from '../../../api/factory'
import { ARROW_CYCLE, nextArrows } from '../../../commands/styleOps'
import { LINK_ROLE_STYLE, resolveEdgeFactory } from '../../../model/factory'
import type { ArchDocument, EdgeItem, ID } from '../../../model/types'
import { loadSample } from '../../../samples'
import { ARROW_HEADS } from '../../inspector/options'
import { followsRole, lookOfRole } from './follows'

/**
 * A bar as an end, in AI factory: it is the look of no role, so a connector never gets one by itself; a person
 * who gives a connector one has given it a look of its own, as with any other end; and a run is what it was.
 */

const example = (): ArchDocument => loadSample('ticket-to-pull-request') as ArchDocument
const HAND_OFF = 'e_new_ticket_to_agent'

function withEdge(doc: ArchDocument, id: ID, change: (edge: EdgeItem) => EdgeItem): ArchDocument {
  return { ...doc, edges: { ...doc.edges, [id]: change(doc.edges[id]) } }
}

describe('a bar as an end, in AI factory', () => {
  it('is the look of no role: no connector gets one by what it is in a run', () => {
    for (const [role, look] of Object.entries(LINK_ROLE_STYLE)) {
      expect([look.arrowStart, look.arrowEnd], role).not.toContain('bar')
    }
    for (const id of ['ticket-to-pull-request', 'agent-platform-2027']) {
      const doc = loadSample(id) as ArchDocument
      expect(Object.values(doc.edges).filter((edge) => edge.style.arrowStart === 'bar' || edge.style.arrowEnd === 'bar')).toEqual([])
    }
  })

  it('is offered where an end is chosen, after the three that were there', () => {
    expect(ARROW_HEADS.map((choice) => choice.value)).toEqual(['none', 'arrow', 'dot', 'bar'])
    expect(ARROW_HEADS.map((choice) => choice.label)).toEqual(['None', 'Arrow', 'Dot', 'Bar'])
  })

  it('is not in the round of "Next arrowheads": from a bar the round begins anew, as it does from a dot', () => {
    expect(ARROW_CYCLE.flat()).not.toContain('bar')
    expect(ARROW_CYCLE).toHaveLength(4)
    expect(nextArrows({ arrowStart: 'bar', arrowEnd: 'bar' })).toEqual(ARROW_CYCLE[0])
    expect(nextArrows({ arrowStart: 'none', arrowEnd: 'bar' })).toEqual(ARROW_CYCLE[0])
    expect(nextArrows({ arrowStart: 'dot', arrowEnd: 'dot' })).toEqual(ARROW_CYCLE[0])
  })

  it('is a look a person gave: the connector keeps it and follows its role no longer; the role is what it was', () => {
    const doc = example()
    const role = resolveEdgeFactory(doc, doc.edges[HAND_OFF]).role
    for (const end of ['arrowStart', 'arrowEnd'] as const) {
      const barred = withEdge(doc, HAND_OFF, (edge) => ({ ...edge, style: { ...edge.style, [end]: 'bar' } }))
      expect(followsRole(doc, doc.edges[HAND_OFF])).toBe(true)
      expect(followsRole(barred, barred.edges[HAND_OFF]), end).toBe(false)
      expect(resolveEdgeFactory(barred, barred.edges[HAND_OFF]).role, end).toBe(role)
      // "Look of its role" gives the ends of the role back, and the connector follows again.
      const back = lookOfRole(barred, barred.edges[HAND_OFF])
      expect(back.style, end).toEqual(doc.edges[HAND_OFF].style)
      const again = withEdge(barred, HAND_OFF, (edge) => ({ ...edge, ...back }))
      expect(followsRole(again, again.edges[HAND_OFF]), end).toBe(true)
    }
  })

  it('changes nothing of a run: with a bar at every end of every connector the report is what it was', () => {
    for (const id of ['ticket-to-pull-request', 'agent-platform-2027']) {
      const doc = loadSample(id) as ArchDocument
      const barred: ArchDocument = {
        ...doc,
        edges: Object.fromEntries(
          Object.entries(doc.edges).map(([edgeId, edge]) => [edgeId, { ...edge, style: { ...edge.style, arrowStart: 'bar' as const, arrowEnd: 'bar' as const } }]),
        ),
      }
      expect(factoryReport(barred), id).toEqual(factoryReport(doc))
    }
  })
})
