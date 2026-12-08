import { describe, expect, it } from 'vitest'
import { getRoutes } from '../../../geometry/routing'
import type { ArchDocument, EdgeItem, ID, Vec2, Vec3 } from '../../../model/types'
import { loadSample } from '../../../samples'
import { routeWith } from '../handling/loops'
import { bendsKeptRightAngled, turnsBack } from './kindOfLine'

/**
 * A change to right-angled gives back the bend points that would make the line run back on itself, however
 * narrow the turn. The measure here is the brief's own sentence, asked of a route's corners as the router gives
 * them and written out apart from the app's question: no leg runs against the one before it, and no two legs
 * run against each other 28 units apart or less.
 */

interface P {
  x: number
  z: number
}

/** The corners of a route on the plan: no point twice, none in the middle of a straight run. */
function corners(points: readonly P[]): P[] {
  const pts: P[] = []
  for (const p of points) {
    const last = pts[pts.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 1e-6) pts.push({ x: p.x, z: p.z })
  }
  const out = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    const a = out[out.length - 1]
    const b = pts[i]
    const c = pts[i + 1]
    if (c) {
      const ux = b.x - a.x
      const uz = b.z - a.z
      const vx = c.x - b.x
      const vz = c.z - b.z
      if (Math.abs(ux * vz - uz * vx) <= 1e-6 * (Math.hypot(ux, uz) * Math.hypot(vx, vz) + 1) && ux * vx + uz * vz > 0) continue
    }
    out.push(b)
  }
  return out
}

/** How many times a route runs back on itself, by the brief's sentence. */
function runsBack(points: readonly P[]): number {
  const c = corners(points)
  const against = (i: number, j: number): boolean => {
    const ux = c[i + 1].x - c[i].x
    const uz = c[i + 1].z - c[i].z
    const vx = c[j + 1].x - c[j].x
    const vz = c[j + 1].z - c[j].z
    return Math.abs(ux * vz - uz * vx) <= 1e-6 * (Math.hypot(ux, uz) * Math.hypot(vx, vz) + 1) && ux * vx + uz * vz < 0
  }
  let count = 0
  for (let i = 0; i + 2 < c.length; i++) {
    if (against(i, i + 1)) count++
    else if (i + 3 < c.length && against(i, i + 2) && Math.hypot(c[i + 2].x - c[i + 1].x, c[i + 2].z - c[i + 1].z) <= 28) count++
  }
  return count
}

/** The example with one connector of another kind, holding these bend points (none: an empty list). */
function withEdge(doc: ArchDocument, id: ID, routing: EdgeItem['routing'], waypoints: readonly Vec2[]): ArchDocument {
  const edge: EdgeItem = { ...doc.edges[id], routing }
  if (waypoints.length > 0) edge.waypoints = waypoints.map((w) => ({ ...w }))
  else delete edge.waypoints
  return { ...doc, edges: { ...doc.edges, [id]: edge } }
}

const example = (id: string): ArchDocument => loadSample(id) as ArchDocument

/** The line out to a bend point at (-760, -280) and back `gap` units beside itself, as the router drew it on "Dev workflow". */
const hairpin = (gap: number): Vec3[] => [
  { x: -897.5, y: 0, z: -320 },
  { x: -760, y: 0, z: -320 },
  { x: -760, y: 0, z: -280 },
  { x: -760 + gap, y: 0, z: -280 },
  { x: -760 + gap, y: 0, z: -320 },
  { x: -727.5, y: 0, z: -320 },
]

/** A straight connector pulled once, the bend point on the corner the far end's stub turns at anyway (the second check's cases). */
const SPURS: Array<[sample: string, edge: ID, bend: Vec2]> = [
  ['dev-workflow', 'e_decide_on_call_to_on_call_person', { x: -760, z: -280 }],
  ['alarm-at-night', 'e_listener_to_agent', { x: -320, z: -60 }],
  ['ticket-to-pull-request', 'e_ci_to_reviewer_agent', { x: 160, z: 40 }],
  ['review-bottleneck', 'e_fan_out_to_security', { x: 520, z: 300 }],
  ['ai-software-factory', 'e_webhook_to_always_on', { x: -920, z: -360 }],
]

/** Every connector that kept such a spur at the second check, by example. */
const KEPT_A_SPUR: Record<string, ID[]> = {
  'ticket-to-pull-request': ['e_ci_to_reviewer_agent'],
  'ai-software-factory': [
    'e_claude_code_to_sandbox',
    'e_webhook_to_always_on',
    'e_orchestrator_to_dreaming',
    'e_long_term_to_self_learning',
    'e_cd_pipeline_to_dev',
    'e_staging_to_production',
  ],
  'dev-workflow': [
    'e_decide_on_call_to_on_call_person',
    'e_decide_triage_to_triage_by_people',
    'e_decide_coding_to_person_writing_code',
    'e_decide_review_to_dev_code_review',
  ],
  'review-bottleneck': ['e_fan_out_to_security'],
  'alarm-at-night': ['e_listener_to_agent'],
}

describe('where a route turns back on itself, told apart to a thousandth of a unit', () => {
  it('sees a line that runs out and back however near itself, up to the stub apart', () => {
    for (const gap of [0.01, 0.06, 0.5, 0.99, 1, 3, 17, 28]) {
      const places = turnsBack(hairpin(gap))
      expect([gap, places.length]).toEqual([gap, 1])
      // The place is the middle of the short leg at the far end of the spur.
      expect(places[0].x).toBeCloseTo(-760 + gap / 2, 6)
      expect(places[0].z).toBeCloseTo(-280, 6)
    }
    expect(turnsBack(hairpin(28.5))).toEqual([])
    // Straight back along itself: the corner where it turns.
    expect(turnsBack([{ x: 0, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }, { x: 60, y: 0, z: 0 }])).toEqual([{ x: 100, z: 0 }])
  })

  it('counts nothing on a line that only steps aside, rises between two layers or goes round a corner', () => {
    // A step of 0.06 to the side and on the same way.
    expect(turnsBack([{ x: -897.5, y: 0, z: -320 }, { x: -760, y: 0, z: -320 }, { x: -760, y: 0, z: -319.94 }, { x: -727.5, y: 0, z: -319.94 }])).toEqual([])
    // The foot and the head of a rise stand on one place of the plan, in the middle of a straight run.
    expect(turnsBack([{ x: 0, y: 0, z: 0 }, { x: 50, y: 0, z: 0 }, { x: 50, y: 120, z: 0 }, { x: 100, y: 120, z: 0 }])).toEqual([])
    expect(turnsBack([{ x: 0, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }, { x: 100, y: 0, z: 80 }, { x: 240, y: 0, z: 80 }])).toEqual([])
    expect(turnsBack([])).toEqual([])
  })
})

describe('the bend points a connector keeps when it becomes right-angled', () => {
  it('gives back a bend point that stands on the corner the far end turns at anyway: no spur is left', () => {
    for (const [sample, id, bend] of SPURS) {
      const asRight = withEdge(example(sample), id, 'orthogonal', [bend])
      // Left where it is, the line runs out to the bend point and back less than a unit beside itself.
      expect([id, runsBack(getRoutes(asRight).get(id)!.points)]).toEqual([id, 1])
      const kept = bendsKeptRightAngled(asRight, id)
      expect([id, kept]).toEqual([id, []])
      expect([id, runsBack(routeWith(asRight, id, kept)!.points)]).toEqual([id, 0])
      expect([id, turnsBack(routeWith(asRight, id, kept)!.points)]).toEqual([id, []])
    }
  })

  it('leaves no line running back on itself wherever a straight connector was pulled once, on the grid', () => {
    let tried = 0
    const still: string[] = []
    for (const [sample, ids] of Object.entries(KEPT_A_SPUR)) {
      const base = example(sample)
      const grid = Math.max(1, base.settings.gridSize)
      for (const id of ids) {
        const straight = getRoutes(withEdge(base, id, 'straight', [])).get(id)!
        const seen = new Set<string>()
        for (const t of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
          for (const off of [20, -20, 40, -40, 60, -60]) {
            const p = straight.pointAt(t)
            const tan = straight.tangentAt(t)
            const bend = { x: Math.round((p.x - tan.z * off) / grid) * grid, z: Math.round((p.z + tan.x * off) / grid) * grid }
            const key = `${bend.x},${bend.z}`
            if (seen.has(key)) continue
            seen.add(key)
            tried++
            const asRight = withEdge(base, id, 'orthogonal', [bend])
            const kept = bendsKeptRightAngled(asRight, id)
            if (runsBack(routeWith(asRight, id, kept)!.points) > 0) still.push(`${sample} ${id} (${key})`)
          }
        }
      }
    }
    expect(tried).toBeGreaterThan(500)
    expect(still).toEqual([])
  })

  it('keeps every bend point of a line that turns back nowhere, and all of a connector that is not right-angled', () => {
    // As it ships: a way round by two bend points above the two shapes.
    const shipped = example('ai-software-factory')
    const round = shipped.edges.e_developer_to_chat_message
    expect(round.routing).toBe('orthogonal')
    expect(round.waypoints).toHaveLength(2)
    expect(runsBack(getRoutes(shipped).get(round.id)!.points)).toBe(0)
    expect(bendsKeptRightAngled(shipped, round.id)).toEqual(round.waypoints)
    // A straight line holds its one bend point whatever a right-angled line through it would do.
    const [sample, id, bend] = SPURS[0]
    expect(bendsKeptRightAngled(withEdge(example(sample), id, 'straight', [bend]), id)).toEqual([bend])
    expect(bendsKeptRightAngled(withEdge(example(sample), id, 'curved', [bend]), id)).toEqual([bend])
    // A connector with no bend point, and one that is not there.
    expect(bendsKeptRightAngled(withEdge(example(sample), id, 'orthogonal', []), id)).toEqual([])
    expect(bendsKeptRightAngled(example(sample), 'gone')).toEqual([])
  })
})
