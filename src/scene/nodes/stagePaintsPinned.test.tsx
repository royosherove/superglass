// @vitest-environment jsdom
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * What the stage asks of its painters of words for every example, pinned: how often the text renderer and the
 * painter with the fonts of the system are asked while the shapes of the diagram that opens are put on the
 * stage, and the sum of the sizes that they are asked with; in the flat view and in 3D, as the example stands and
 * under the set that draws by hand, where a name that the pen writes counts for the renderer: the pen is asked in
 * its place, once and at the same size, and never while the example stands. The real shape components on the real stores, on the stage of the rings' tests.
 */

/** How often a painter was asked, and the sum of the sizes that it was asked with. */
interface Asked {
  times: number
  sizes: number
}

const painters = vi.hoisted(() => ({ renderer: { times: 0, sizes: 0 }, system: { times: 0, sizes: 0 }, pen: { times: 0, sizes: 0 } }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => {
  const { drei } = await import('./ringLooks.testkit')
  type TextAsked = Parameters<typeof drei.Text>[0] & { fontSize?: number }
  const Text = (asked: TextAsked) => {
    painters.renderer.times++
    painters.renderer.sizes += asked.fontSize ?? 0
    return createElement(drei.Text, asked)
  }
  return { ...drei, Text }
})
vi.mock('./systemText', async (original) => {
  const real = await original<typeof import('./systemText')>()
  const SystemText = (asked: Parameters<typeof real.SystemText>[0]) => {
    painters.system.times++
    painters.system.sizes += asked.fontSize
    return createElement(real.SystemText, asked)
  }
  return { ...real, SystemText }
})
vi.mock('./penText', async (original) => {
  const real = await original<typeof import('./penText')>()
  const PenText = (asked: Parameters<typeof real.PenText>[0]) => {
    painters.pen.times++
    painters.pen.sizes += asked.fontSize
    return createElement(real.PenText, asked)
  }
  return { ...real, PenText }
})

import { freehandSet } from '../../freehand/on'
import { loadSample, SAMPLES } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closeStage, mount, openStage, show } from './ringStage.testkit'

/** Renderer: times, sizes; system: times, sizes. The sizes in thousandths. */
type Counts = readonly [number, number, number, number]

const counts = ({ renderer, system, pen }: Record<'renderer' | 'system' | 'pen', Asked>): Counts => [renderer.times + pen.times, Math.round((renderer.sizes + pen.sizes) * 1000), system.times, Math.round(system.sizes * 1000)]

/** What the painters are asked while every shape of the diagram on the stores is put on an empty stage. */
function asked(): Counts {
  show(null)
  painters.renderer = { times: 0, sizes: 0 }
  painters.system = { times: 0, sizes: 0 }
  painters.pen = { times: 0, sizes: 0 }
  mount(Object.keys(useDoc.getState().doc.nodes))
  return counts(painters)
}

/** The counts of one example in one view: as it stands, then under the set that draws by hand. */
type InView = readonly [stands: Counts, byHand: Counts]

/** What the painters are asked for an example in a view. */
function askedIn(id: string, viewMode: '2d' | '3d'): InView {
  act(() => {
    useUI.setState({ viewMode })
    useDoc.getState().setDocument(loadSample(id)!)
  })
  const stands = asked()
  expect(painters.pen.times).toBe(0)
  act(() => useDoc.getState().setShapeTheme(freehandSet()!))
  const byHand = asked()
  // The bars of a Sankey draw no name of their own, so an example of bars alone asks no painter here.
  expect(painters.pen.times > 0).toBe(stands[0] > 0)
  return [stands, byHand]
}

/** What the painters are asked for an example: in the flat view, then in 3D. */
const askedFor = (id: string): { flat: InView; in3d: InView } => ({ flat: askedIn(id, '2d'), in3d: askedIn(id, '3d') })

/** The counts of every example, read by a run of this file. */
const PINNED: Readonly<Record<string, { flat: InView; in3d: InView }>> = {
  'agent-platform-2027': { flat: [[51, 851000, 0, 0], [51, 851000, 0, 0]], in3d: [[51, 851000, 0, 0], [51, 851000, 0, 0]] },
  'ticket-to-pull-request': { flat: [[13, 221000, 0, 0], [13, 221000, 0, 0]], in3d: [[13, 221000, 0, 0], [13, 221000, 0, 0]] },
  'review-bottleneck': { flat: [[13, 221000, 0, 0], [13, 221000, 0, 0]], in3d: [[13, 221000, 0, 0], [13, 221000, 0, 0]] },
  'emails-filtered': { flat: [[12, 204000, 0, 0], [12, 204000, 0, 0]], in3d: [[12, 204000, 0, 0], [12, 204000, 0, 0]] },
  'alarm-at-night': { flat: [[14, 236000, 0, 0], [14, 236000, 0, 0]], in3d: [[14, 236000, 0, 0], [14, 236000, 0, 0]] },
  'agentcore-on-aws': { flat: [[5, 85000, 0, 0], [5, 85000, 0, 0]], in3d: [[5, 85000, 0, 0], [5, 85000, 0, 0]] },
  'ticket-in-three-phases': { flat: [[7, 119000, 0, 0], [7, 119000, 0, 0]], in3d: [[7, 119000, 0, 0], [7, 119000, 0, 0]] },
  'built-the-old-way': { flat: [[12, 204000, 0, 0], [12, 204000, 0, 0]], in3d: [[12, 204000, 0, 0], [12, 204000, 0, 0]] },
  'built-the-fast-lane': { flat: [[11, 187000, 0, 0], [11, 187000, 0, 0]], in3d: [[11, 187000, 0, 0], [11, 187000, 0, 0]] },
  'workflow-3d': { flat: [[20, 510000, 0, 0], [20, 510000, 0, 0]], in3d: [[20, 510000, 0, 0], [20, 510000, 0, 0]] },
  'dev-workflow': { flat: [[20, 510000, 0, 0], [20, 510000, 0, 0]], in3d: [[20, 510000, 0, 0], [20, 510000, 0, 0]] },
  'factory-pack': { flat: [[273, 5016000, 0, 0], [273, 5016000, 0, 0]], in3d: [[273, 5016000, 0, 0], [273, 5016000, 0, 0]] },
  'ai-software-factory': { flat: [[42, 710000, 0, 0], [42, 710000, 0, 0]], in3d: [[42, 710000, 0, 0], [42, 710000, 0, 0]] },
  'abstract-one-station': { flat: [[14, 234000, 0, 0], [14, 234000, 0, 0]], in3d: [[14, 234000, 0, 0], [14, 234000, 0, 0]] },
  'abstract-factory': { flat: [[54, 892000, 0, 0], [54, 892000, 0, 0]], in3d: [[54, 892000, 0, 0], [54, 892000, 0, 0]] },
  'open-factory-ticket-line': { flat: [[17, 289000, 0, 0], [17, 289000, 0, 0]], in3d: [[17, 289000, 0, 0], [17, 289000, 0, 0]] },
  'open-factory-page-line': { flat: [[22, 374000, 0, 0], [22, 374000, 0, 0]], in3d: [[22, 374000, 0, 0], [22, 374000, 0, 0]] },
  'whiteboard-workflow': { flat: [[25, 520000, 0, 0], [25, 520000, 0, 0]], in3d: [[25, 520000, 0, 0], [25, 520000, 0, 0]] },
  'layered-system': { flat: [[18, 302000, 0, 0], [18, 302000, 0, 0]], in3d: [[18, 302000, 0, 0], [18, 302000, 0, 0]] },
  'bike-share-at-night': { flat: [[11, 190000, 0, 0], [11, 190000, 0, 0]], in3d: [[11, 190000, 0, 0], [11, 190000, 0, 0]] },
  'event-pipeline': { flat: [[10, 170000, 0, 0], [10, 170000, 0, 0]], in3d: [[10, 170000, 0, 0], [10, 170000, 0, 0]] },
  'when-an-event-fails': { flat: [[13, 221000, 0, 0], [13, 221000, 0, 0]], in3d: [[13, 221000, 0, 0], [13, 221000, 0, 0]] },
  'recordings-to-tables': { flat: [[17, 281000, 0, 0], [17, 281000, 0, 0]], in3d: [[17, 281000, 0, 0], [17, 281000, 0, 0]] },
  'apps-to-warehouse': { flat: [[7, 119000, 0, 0], [7, 119000, 0, 0]], in3d: [[7, 119000, 0, 0], [7, 119000, 0, 0]] },
  'release-in-steps': { flat: [[12, 204000, 0, 0], [12, 204000, 0, 0]], in3d: [[12, 204000, 0, 0], [12, 204000, 0, 0]] },
  'watched-service-in-layers': { flat: [[7, 119000, 0, 0], [7, 119000, 0, 0]], in3d: [[7, 119000, 0, 0], [7, 119000, 0, 0]] },
  'threats-and-fixes': { flat: [[16, 268000, 0, 0], [16, 268000, 0, 0]], in3d: [[16, 268000, 0, 0], [16, 268000, 0, 0]] },
  'threats-in-layers': { flat: [[16, 268000, 0, 0], [16, 268000, 0, 0]], in3d: [[16, 268000, 0, 0], [16, 268000, 0, 0]] },
  'threats-by-trust': { flat: [[13, 215000, 0, 0], [13, 215000, 0, 0]], in3d: [[13, 215000, 0, 0], [13, 215000, 0, 0]] },
  'attack-tree': { flat: [[13, 195000, 0, 0], [13, 195000, 0, 0]], in3d: [[13, 195000, 0, 0], [13, 195000, 0, 0]] },
  'data-flows': { flat: [[55, 880000, 0, 0], [55, 880000, 0, 0]], in3d: [[55, 880000, 0, 0], [55, 880000, 0, 0]] },
  'ride-request': { flat: [[10, 158000, 0, 0], [10, 158000, 0, 0]], in3d: [[10, 158000, 0, 0], [10, 158000, 0, 0]] },
  'stolen-access-key': { flat: [[27, 447000, 0, 0], [27, 447000, 0, 0]], in3d: [[27, 447000, 0, 0], [27, 447000, 0, 0]] },
  'ransomware-in-a-cloud-account': { flat: [[25, 413000, 0, 0], [25, 413000, 0, 0]], in3d: [[25, 413000, 0, 0], [25, 413000, 0, 0]] },
  'data-leaves-through-a-staff-account': { flat: [[26, 430000, 0, 0], [26, 430000, 0, 0]], in3d: [[26, 430000, 0, 0], [26, 430000, 0, 0]] },
  'six-threats-and-responses': { flat: [[20, 309000, 0, 0], [20, 309000, 0, 0]], in3d: [[20, 309000, 0, 0], [20, 309000, 0, 0]] },
  'c4-three-levels': { flat: [[5, 71000, 0, 0], [5, 71000, 0, 0]], in3d: [[5, 71000, 0, 0], [5, 71000, 0, 0]] },
  'c4-deployment': { flat: [[16, 240000, 0, 0], [16, 240000, 0, 0]], in3d: [[16, 240000, 0, 0], [16, 240000, 0, 0]] },
  'c4-in-layers': { flat: [[28, 416000, 0, 0], [28, 416000, 0, 0]], in3d: [[28, 416000, 0, 0], [28, 416000, 0, 0]] },
  'one-server-to-two-regions': { flat: [[19, 305000, 0, 0], [19, 305000, 0, 0]], in3d: [[19, 305000, 0, 0], [19, 305000, 0, 0]] },
  'moving-to-the-cloud': { flat: [[10, 166000, 0, 0], [10, 166000, 0, 0]], in3d: [[10, 166000, 0, 0], [10, 166000, 0, 0]] },
  'booking-site-in-layers': { flat: [[9, 147000, 0, 0], [9, 147000, 0, 0]], in3d: [[9, 147000, 0, 0], [9, 147000, 0, 0]] },
  'stations-on-the-network': { flat: [[19, 315000, 0, 0], [19, 315000, 0, 0]], in3d: [[19, 315000, 0, 0], [19, 315000, 0, 0]] },
  'office-network-in-layers': { flat: [[11, 181000, 0, 0], [11, 181000, 0, 0]], in3d: [[11, 181000, 0, 0], [11, 181000, 0, 0]] },
  'five-loops': { flat: [[10, 196000, 0, 0], [10, 196000, 0, 0]], in3d: [[10, 196000, 0, 0], [10, 196000, 0, 0]] },
  'inner-loop': { flat: [[12, 228000, 0, 0], [12, 228000, 0, 0]], in3d: [[12, 228000, 0, 0], [12, 228000, 0, 0]] },
  'failed-run': { flat: [[11, 213000, 0, 0], [11, 213000, 0, 0]], in3d: [[11, 213000, 0, 0], [11, 213000, 0, 0]] },
  'review-by-risk': { flat: [[9, 179000, 0, 0], [9, 179000, 0, 0]], in3d: [[9, 179000, 0, 0], [9, 179000, 0, 0]] },
  'from-production': { flat: [[12, 230000, 0, 0], [12, 230000, 0, 0]], in3d: [[12, 230000, 0, 0], [12, 230000, 0, 0]] },
  'household-budget': { flat: [[0, 0, 0, 0], [0, 0, 0, 0]], in3d: [[0, 0, 0, 0], [0, 0, 0, 0]] },
  'energy-balance': { flat: [[0, 0, 0, 0], [0, 0, 0, 0]], in3d: [[0, 0, 0, 0], [0, 0, 0, 0]] },
  'shop-funnel': { flat: [[1, 17000, 0, 0], [1, 17000, 0, 0]], in3d: [[1, 17000, 0, 0], [1, 17000, 0, 0]] },
  'agent-run-tokens': { flat: [[0, 0, 0, 0], [0, 0, 0, 0]], in3d: [[0, 0, 0, 0], [0, 0, 0, 0]] },
  'line-to-finish': { flat: [[11, 187000, 0, 0], [11, 187000, 0, 0]], in3d: [[11, 187000, 0, 0], [11, 187000, 0, 0]] },
  'tiny': { flat: [[3, 45000, 0, 0], [3, 45000, 0, 0]], in3d: [[3, 45000, 0, 0], [3, 45000, 0, 0]] },
  'kitchen': { flat: [[17, 256000, 0, 0], [17, 256000, 0, 0]], in3d: [[17, 256000, 0, 0], [17, 256000, 0, 0]] },
  'art-test': { flat: [[7, 117000, 0, 0], [7, 117000, 0, 0]], in3d: [[7, 117000, 0, 0], [7, 117000, 0, 0]] },
  'loops': { flat: [[4, 60000, 0, 0], [4, 60000, 0, 0]], in3d: [[4, 60000, 0, 0], [4, 60000, 0, 0]] },
  'loops-nested': { flat: [[6, 102000, 0, 0], [6, 102000, 0, 0]], in3d: [[6, 102000, 0, 0], [6, 102000, 0, 0]] },
  'loops-play': { flat: [[6, 102000, 0, 0], [6, 102000, 0, 0]], in3d: [[6, 102000, 0, 0], [6, 102000, 0, 0]] },
  'loops-two-flows': { flat: [[6, 90000, 0, 0], [6, 90000, 0, 0]], in3d: [[6, 90000, 0, 0], [6, 90000, 0, 0]] },
  'loops-through': { flat: [[12, 182000, 0, 0], [12, 182000, 0, 0]], in3d: [[12, 182000, 0, 0], [12, 182000, 0, 0]] },
}

beforeEach(openStage)
afterEach(closeStage)

describe('what the stage asks of its painters of words', () => {
  it('every example has its counts', () => {
    expect(SAMPLES.map(({ id }) => id).sort()).toEqual(Object.keys(PINNED).sort())
  })

  it.each(SAMPLES.map(({ id }) => id))(
    'for the example %s the painters are asked as often and with the same sizes as they were',
    (id) => {
      expect(askedFor(id)).toEqual(PINNED[id])
    },
    240_000,
  )
})
