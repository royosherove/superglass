import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The store reads routes through the real router; the tests stand in straight ones so they only test the flow.
vi.mock('../geometry/routing', async () => {
  const { straightRoutes } = await import('./testkit')
  return {
    // A diagram called "Unroutable" stands in for one the router chokes on.
    getRoutes: (doc: ArchDocument) => {
      if (doc.name === 'Unroutable') throw new Error('router bug')
      return straightRoutes(doc)
    },
  }
})

import { contentOf } from '../model/diagrams'
import type { ArchDocument } from '../model/types'

import { edgeArrival, noteDocumentChange, resetLiveChanges } from '../scene/liveChanges'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { flowReadout } from './bar/readout'
import { flowIsAnimating, nodePulse, somethingPlays } from './pulse'
import {
  advanceFlow,
  emitFlowEvent,
  FLOW_SPEEDS,
  flowEngine,
  prerollFlow,
  reportUnseenPackets,
  restoreFlow,
  setFlowSpeed,
  snapshotFlow,
  stepFlowSpeed,
  useSim,
} from './simStore'
import { docOf, snapshot } from './testkit'

const FRAME = 1 / 60

/** Client → Route → Database, 240 units (one second at the default speed) per connector. */
function flowDoc() {
  return docOf(
    [
      { id: 'a', x: 0, label: 'Client', sim: { rate: 4 } },
      { id: 'b', x: 240, label: 'Route', sim: { delay: 0.1 } },
      { id: 'c', x: 480, label: 'Database' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
    ],
  )
}

function frames(seconds: number, exact = false): void {
  const n = Math.round(seconds / FRAME)
  for (let i = 0; i < n; i++) advanceFlow(FRAME, exact)
}

function toasts(): string[] {
  return useUI.getState().toasts.map((t) => t.message)
}

beforeEach(() => {
  vi.useFakeTimers()
  // The data flow belongs to the Basic interface (what becomes of it while AI factory is up: interface.test.ts).
  useUI.setState({ appMode: 'basic' })
  useDoc.getState().setDocument(flowDoc())
  useSim.getState().stop()
  useSim.getState().setLiveFeedOpen(false)
  useUI.setState({ toasts: [] })
  // Leave the frame driver in its idle state, as after a frame in which nothing moved.
  advanceFlow(FRAME)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('play', () => {
  it('explains itself and does not start when nothing is connected', () => {
    useDoc.getState().setDocument(docOf([{ id: 'a' }, { id: 'b' }]))
    useSim.getState().play()
    expect(useSim.getState().playing).toBe(false)
    expect(toasts()).toEqual(['Nothing to play yet: connect two shapes, or add a loop.'])
    expect(flowIsAnimating()).toBe(false)
  })

  describe('on two shapes with one loop and no connector', () => {
    beforeEach(() => {
      useUI.setState({ viewMode: '2d', shownNodeIds: null })
      useDoc.getState().setDocument(docOf([{ id: 'a' }, { id: 'b', x: 240 }]))
      useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
    })

    afterEach(() => {
      vi.unstubAllGlobals()
      useUI.setState({ viewMode: '2d' })
    })

    it('plays: it says nothing, sends nothing, and keeps the stage drawing until it is paused', () => {
      useSim.getState().play()
      expect(useSim.getState().playing).toBe(true)
      expect(somethingPlays()).toBe(true)
      expect(flowIsAnimating()).toBe(true)
      frames(2)
      expect(toasts()).toEqual([])
      expect(flowEngine.packets).toHaveLength(0)
      expect(useSim.getState().stats.emitted).toBe(0)
      expect(useSim.getState().playing).toBe(true)

      useSim.getState().pause()
      expect(somethingPlays()).toBe(false)
      expect(flowIsAnimating()).toBe(false)
    })

    it('plays again after a pause and ends at Stop', () => {
      useSim.getState().toggle()
      useSim.getState().toggle()
      expect(useSim.getState().playing).toBe(false)
      useSim.getState().toggle()
      expect(somethingPlays()).toBe(true)
      useSim.getState().stop()
      expect(somethingPlays()).toBe(false)
      expect(toasts()).toEqual([])
    })

    it('adds no step of Undo by playing, pausing and stopping', () => {
      const steps = useDoc.getState().past.length
      useSim.getState().play()
      useSim.getState().pause()
      useSim.getState().stop()
      expect(useDoc.getState().past).toHaveLength(steps)
    })

    it('plays the loops in the 3D view too, and through a turn of the view, and says nothing', () => {
      useUI.setState({ viewMode: '3d' })
      useSim.getState().play()
      expect([useSim.getState().playing, toasts()]).toEqual([true, []])
      useUI.getState().setViewMode('2d')
      useUI.getState().setViewMode('3d')
      expect([useSim.getState().playing, useSim.getState().stats.emitted, toasts()]).toEqual([true, 0, []])
    })

    it('says that motion is reduced where the system asks for less motion', () => {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
      useSim.getState().play()
      expect(useSim.getState().playing).toBe(false)
      expect(toasts()).toEqual(['Motion is reduced on this computer, so nothing travels round a loop.'])
    })

    it('sends a burst nowhere and says so as before', () => {
      useSim.getState().burst()
      expect(toasts()).toEqual(['Connect some shapes first: data flows along connectors.'])
    })
  })

  it('says so when connectors exist but none can carry data', () => {
    const doc = flowDoc()
    doc.edges.ab.flow = { enabled: false }
    doc.edges.bc.flow = { enabled: false }
    useDoc.getState().setDocument(doc)
    useSim.getState().play()
    expect(useSim.getState().playing).toBe(false)
    expect(toasts()).toEqual(['No connector can carry data right now. Show its layer, or turn data flow on for it.'])
  })

  it('says so when no shape sends anything', () => {
    const doc = flowDoc()
    doc.nodes.a.sim = { role: 'process' }
    useDoc.getState().setDocument(doc)
    useSim.getState().toggle()
    expect(useSim.getState().playing).toBe(false)
    expect(toasts()[0]).toMatch(/^Nothing is sending data\./)
  })

  it('starts the flow, which then advances only through advanceFlow', () => {
    useSim.getState().play()
    expect(useSim.getState().playing).toBe(true)
    expect(flowIsAnimating()).toBe(true)
    expect(toasts()).toEqual([])
    expect(flowEngine.packets).toHaveLength(0)
    vi.advanceTimersByTime(5000)
    expect(flowEngine.stats.time).toBe(0)
    frames(1.5)
    expect(flowEngine.packets.length).toBeGreaterThan(3)
    expect(flowEngine.stats.time).toBeCloseTo(1.5, 1)
  })

  it('refreshes the published stats about four times a second, not every frame', () => {
    useSim.getState().play()
    const seen = new Set([useSim.getState().stats])
    frames(2)
    const unsubscribe = useSim.subscribe((s) => seen.add(s.stats))
    seen.clear()
    frames(2)
    unsubscribe()
    expect(seen.size).toBeGreaterThanOrEqual(7)
    expect(seen.size).toBeLessThanOrEqual(9)
    const { stats } = useSim.getState()
    expect(stats.emitted).toBeGreaterThan(10)
    expect(stats.moving).toBe(stats.inFlight)
    expect(Object.keys(stats.perNode)).toContain('a')
  })

  it('replays the same run after a stop', () => {
    const record = () => {
      useSim.getState().play()
      const seen: unknown[] = []
      for (let i = 0; i < 240; i++) {
        advanceFlow(FRAME, true)
        seen.push(snapshot(flowEngine.packets))
      }
      return seen
    }
    const first = record()
    // Edits made while stopped must not leak into the next run.
    useSim.getState().stop()
    useDoc.getState().updateNode('c', { label: 'Store' })
    useDoc.getState().updateNode('a', { sim: { rate: 9 } })
    useDoc.getState().updateNode('a', { sim: { rate: 4 } })
    expect(record()).toEqual(first)
  })
})

describe('the frame delta', () => {
  it('is capped at a tenth of a second', () => {
    useSim.getState().play()
    advanceFlow(FRAME)
    const before = flowEngine.stats.time
    advanceFlow(30)
    expect(flowEngine.stats.time - before).toBeCloseTo(0.1, 9)
  })

  it('counts the first frame after an idle spell as one ordinary frame', () => {
    useSim.getState().play()
    advanceFlow(4.2)
    expect(flowEngine.stats.time).toBeCloseTo(FRAME, 9)
  })

  it('is taken as it is from an exporter', () => {
    useSim.getState().play()
    advanceFlow(1 / 30, true)
    advanceFlow(1 / 30, true)
    expect(flowEngine.stats.time).toBeCloseTo(2 / 30, 9)
    advanceFlow(0, true)
    advanceFlow(-5, true)
    advanceFlow(Number.NaN, true)
    expect(flowEngine.stats.time).toBeCloseTo(2 / 30, 9)
  })

  it('follows the speed setting of the document', () => {
    setFlowSpeed(4)
    useSim.getState().play()
    frames(1, true)
    expect(flowEngine.stats.time).toBeCloseTo(4, 6)
  })
})

describe('pause and stop', () => {
  it('pause freezes every packet where it is and lets the scene go idle', () => {
    useSim.getState().play()
    frames(1.2)
    useSim.getState().pause()
    const frozen = snapshot(flowEngine.packets)
    expect(frozen.length).toBeGreaterThan(2)
    expect(useSim.getState().playing).toBe(false)
    expect(useSim.getState().stats.moving).toBe(0)
    expect(useSim.getState().stats.inFlight).toBe(flowEngine.inFlight)
    frames(1)
    expect(snapshot(flowEngine.packets)).toEqual(frozen)
    // Pulses have faded by now, so nothing asks for another frame.
    expect(flowIsAnimating()).toBe(false)
    useSim.getState().toggle()
    frames(0.5)
    expect(snapshot(flowEngine.packets)).not.toEqual(frozen)
  })

  it('stop removes every packet and zeroes the counters', () => {
    useSim.getState().play()
    frames(2)
    expect(flowEngine.stats.emitted).toBeGreaterThan(5)
    useSim.getState().stop()
    expect(useSim.getState().playing).toBe(false)
    expect(flowEngine.packets).toHaveLength(0)
    expect(useSim.getState().stats).toMatchObject({ time: 0, emitted: 0, delivered: 0, inFlight: 0, moving: 0, throughput: 0 })
    expect(nodePulse('b')).toBe(0)
    expect(flowIsAnimating()).toBe(false)
  })
})

describe('burst', () => {
  it('sends one packet from each source, and it travels without the simulation playing', () => {
    useSim.getState().burst()
    expect(useSim.getState().playing).toBe(false)
    expect(flowEngine.packets.map((p) => p.edgeId)).toEqual(['ab'])
    expect(useSim.getState().stats).toMatchObject({ emitted: 1, inFlight: 1, moving: 1 })
    expect(flowIsAnimating()).toBe(true)
    frames(1.5)
    expect(flowEngine.packets.map((p) => p.edgeId)).toEqual(['bc'])
    expect(nodePulse('b')).toBeGreaterThanOrEqual(0)
    frames(1.5)
    expect(flowEngine.packets).toHaveLength(0)
    expect(useSim.getState().stats).toMatchObject({ delivered: 1, inFlight: 0, moving: 0 })
    expect(flowIsAnimating()).toBe(false)
    // No source emitted on its own in the meantime.
    expect(flowEngine.stats.emitted).toBe(1)
  })

  it('sends from the given shapes instead', () => {
    useSim.getState().burst(['b'])
    expect(flowEngine.packets.map((p) => p.edgeId)).toEqual(['bc'])
    useSim.getState().burst([])
    expect(flowEngine.packets.map((p) => p.edgeId)).toEqual(['bc', 'ab'])
  })

  it('falls back to every source when the chosen shapes have nowhere to send', () => {
    useSim.getState().burst(['c'])
    expect(flowEngine.packets.map((p) => p.edgeId)).toEqual(['ab'])
    // The dead end that was asked still shows it was poked.
    expect(nodePulse('c')).toBeGreaterThan(0)
    expect(toasts()).toEqual([])
    useSim.getState().burst(['nobody'])
    expect(flowEngine.packets.map((p) => p.edgeId)).toEqual(['ab', 'ab'])
  })

  it('explains itself when nothing can send at all', () => {
    const doc = flowDoc()
    doc.nodes.a.sim = { role: 'sink' }
    doc.nodes.b.sim = { role: 'sink' }
    useDoc.getState().setDocument(doc)
    useSim.getState().burst(['c'])
    expect(flowEngine.packets).toHaveLength(0)
    expect(toasts()[0]).toMatch(/^Nothing is sending data\./)
  })

  it('names the packet limit when that is what holds a burst back, playing or paused', () => {
    useDoc.getState().apply((d) => {
      d.settings.sim.maxPackets = 3
    })
    useSim.getState().play()
    frames(3)
    expect(flowEngine.inFlight).toBe(3)
    const { emitted } = flowEngine.stats
    useSim.getState().burst()
    useSim.getState().burst(['a'])
    expect(flowEngine.stats.emitted).toBe(emitted)
    // A source is sending, so the advice about roles would be wrong; and the same words are said once.
    expect(toasts()).toEqual(['The diagram is at its packet limit (3). Raise it under Diagram, Packet limit.'])

    useSim.getState().pause()
    useUI.setState({ toasts: [] })
    useSim.getState().burst()
    expect(toasts()).toEqual(['The diagram is at its packet limit (3). Raise it under Diagram, Packet limit.'])

    // With room again a burst goes out and nothing is said.
    useUI.setState({ toasts: [] })
    useDoc.getState().apply((d) => {
      d.settings.sim.maxPackets = 400
    })
    useSim.getState().burst()
    expect(flowEngine.stats.emitted).toBe(emitted + 1)
    expect(toasts()).toEqual([])
  })

  it('explains itself when nothing is connected', () => {
    useDoc.getState().setDocument(docOf([{ id: 'a' }]))
    useSim.getState().burst()
    expect(toasts()).toEqual(['Connect some shapes first: data flows along connectors.'])
  })

  it('a pause holds a burst in place like everything else', () => {
    useSim.getState().play()
    useSim.getState().burst()
    frames(0.5)
    useSim.getState().pause()
    const frozen = snapshot(flowEngine.packets)
    frames(1)
    expect(snapshot(flowEngine.packets)).toEqual(frozen)
  })
})

describe('the packet limit in the readout', () => {
  /** One packet a second on a trip of 2.1 seconds: a little more than a limit of two packets has room for. */
  function slowDoc() {
    const doc = flowDoc()
    doc.nodes.a.sim = { rate: 1 }
    doc.settings.sim.maxPackets = 2
    return doc
  }

  /** Plays on, and returns what every refresh of the stats said: how many packets were alive, and the remark. */
  function watch(seconds: number): { inFlight: number; atLimit: boolean }[] {
    const seen: { inFlight: number; atLimit: boolean }[] = []
    let last = useSim.getState().stats
    const n = Math.round(seconds / FRAME)
    for (let i = 0; i < n; i++) {
      advanceFlow(FRAME)
      const { stats } = useSim.getState()
      if (stats !== last) seen.push({ inFlight: stats.inFlight, atLimit: stats.atLimit })
      last = stats
    }
    return seen
  }

  it('holds steady while the limit keeps holding traffic back, though every delivery makes room for a moment', () => {
    useDoc.getState().setDocument(slowDoc())
    useSim.getState().play()
    const seen = watch(40)
    const first = seen.findIndex((s) => s.atLimit)
    expect(first).toBeGreaterThanOrEqual(0)
    const since = seen.slice(first)
    // What made the remark blink: between a delivery and the next packet sent there is room, again and again.
    expect(since.filter((s) => s.inFlight < 2).length).toBeGreaterThan(10)
    expect(flowEngine.stats.refused).toBeGreaterThan(10)
    // And it does not blink.
    expect(since.every((s) => s.atLimit)).toBe(true)
  })

  it('is not said before the diagram is full, in a first run or in the next', () => {
    useDoc.getState().setDocument(slowDoc())
    useSim.getState().play()
    const start = watch(0.9)
    expect(start.map((s) => s.inFlight)).toContain(1)
    expect(start.every((s) => s.atLimit === s.inFlight >= 2)).toBe(true)
    watch(10)
    expect(useSim.getState().stats.atLimit).toBe(true)

    // Nothing of that carries over to a new run: it says so again only once it is full itself.
    useSim.getState().stop()
    expect(useSim.getState().stats.atLimit).toBe(false)
    useSim.getState().play()
    const again = watch(0.9)
    expect(again.map((s) => s.inFlight)).toContain(1)
    expect(again.every((s) => s.atLimit === s.inFlight >= 2)).toBe(true)
  })

  it('goes at once when the limit is raised', () => {
    useDoc.getState().setDocument(slowDoc())
    useSim.getState().play()
    watch(10)
    expect(useSim.getState().stats.atLimit).toBe(true)
    useDoc.getState().apply((d) => {
      d.settings.sim.maxPackets = 400
    })
    expect(watch(5).some((s) => s.atLimit)).toBe(false)
  })

  it('goes a few seconds after the limit last held anything back', () => {
    useDoc.getState().setDocument(slowDoc())
    useSim.getState().play()
    watch(10)
    expect(useSim.getState().stats.atLimit).toBe(true)
    // The source falls silent: what is on the connectors arrives, and nothing is held back any more.
    useDoc.getState().updateNode('a', { sim: { rate: 0 } })
    const seen = watch(8)
    expect(seen[seen.length - 1]).toEqual({ inFlight: 0, atLimit: false })
    // It stayed for a moment after the diagram stopped being full, and then left for good.
    const lastFull = seen.findLastIndex((s) => s.inFlight >= 2)
    const gone = seen.findIndex((s) => !s.atLimit)
    expect(gone).toBeGreaterThan(lastFull + 4)
    expect(seen.slice(gone).some((s) => s.atLimit)).toBe(false)
  })

  it('holds steady for live events that keep a paused diagram at its limit', () => {
    const doc = flowDoc()
    doc.settings.sim.maxPackets = 4
    useDoc.getState().setDocument(doc)
    // Not playing: three packets every fifth of a second along a connector that takes a second.
    const seen: { inFlight: number; atLimit: boolean }[] = []
    for (let i = 0; i < 50; i++) {
      emitFlowEvent({ from: 'Client', to: 'Route', count: 3 })
      seen.push(...watch(0.2))
    }
    expect(useSim.getState().playing).toBe(false)
    expect(flowEngine.stats.refused).toBeGreaterThan(50)
    const since = seen.slice(seen.findIndex((s) => s.atLimit))
    // Room opens up between one event and the next, and the remark stays all the same.
    expect(since.filter((s) => s.inFlight < 4).length).toBeGreaterThan(5)
    expect(since.every((s) => s.atLimit)).toBe(true)
  })

  it('says only what is true right now while paused with nothing on its way', () => {
    useDoc.getState().setDocument(slowDoc())
    useSim.getState().play()
    watch(10)
    // Play on to a moment with room on the connectors: the remark is still up, as it should be.
    for (let i = 0; i < 600 && flowEngine.inFlight >= 2; i++) advanceFlow(FRAME)
    expect(flowEngine.inFlight).toBe(1)
    expect(useSim.getState().stats.atLimit).toBe(true)
    useSim.getState().pause()
    expect(useSim.getState().stats.atLimit).toBe(false)
    // Playing again picks it up where it was.
    useSim.getState().play()
    expect(useSim.getState().stats.atLimit).toBe(true)
  })
})

describe('packets out of view in the readout', () => {
  /** Client → Route → Database, where Route keeps every packet for five seconds. */
  function slowRoute() {
    const doc = flowDoc()
    doc.nodes.b.sim = { delay: 5 }
    return doc
  }

  afterEach(() => {
    reportUnseenPackets(0)
  })

  it('counts the packets dwelling in shapes too: as many as are alive, not only those on connectors', () => {
    useDoc.getState().setDocument(slowRoute())
    useSim.getState().play()
    frames(2.5)
    useSim.getState().pause()
    const alive = flowEngine.inFlight
    const inShapes = [...flowEngine.dwelling().values()].reduce((sum, n) => sum + n, 0)
    expect(inShapes).toBeGreaterThan(2)
    expect(alive).toBe(flowEngine.packets.length + inShapes)

    // The scene found every one of them where it draws no flow: the ones on connectors and the ones in Route.
    reportUnseenPackets(alive)
    expect(useSim.getState().stats.unseen).toBe(alive)
    expect(flowReadout(false, useSim.getState().stats)).toBe(`Paused with ${alive} on the way, all on layers out of view, 0 delivered`)
    // Only the ones in Route: still counted, though none of them is on a connector.
    reportUnseenPackets(inShapes)
    expect(flowReadout(false, useSim.getState().stats)).toBe(
      `Paused with ${alive} on the way, ${inShapes} of them on layers out of view, 0 delivered`,
    )
  })

  it('never says more than are alive: the scene counted at its last frame, and packets may have gone since', () => {
    useDoc.getState().setDocument(slowRoute())
    useSim.getState().play()
    frames(2.5)
    useSim.getState().pause()
    reportUnseenPackets(flowEngine.inFlight + 7)
    expect(useSim.getState().stats.unseen).toBe(flowEngine.inFlight)
    useSim.getState().stop()
    expect(useSim.getState().stats.unseen).toBe(0)
  })
})

describe('prerollFlow', () => {
  it('fast-forwards in steps of a thirtieth of a second, without frames', () => {
    useSim.getState().play()
    prerollFlow(2.5)
    expect(flowEngine.stats.time).toBeCloseTo(2.5, 6)
    expect(flowEngine.packets.length).toBeGreaterThan(5)
    expect(useSim.getState().stats.time).toBeCloseTo(2.5, 6)
    expect(useSim.getState().stats.delivered).toBeGreaterThan(0)
  })

  it('ignores nonsense and gives the same result every time', () => {
    prerollFlow(0)
    prerollFlow(-3)
    prerollFlow(Number.NaN)
    expect(flowEngine.stats.time).toBe(0)
    useSim.getState().play()
    prerollFlow(3)
    const first = snapshot(flowEngine.packets)
    useSim.getState().stop()
    useSim.getState().play()
    prerollFlow(3)
    expect(snapshot(flowEngine.packets)).toEqual(first)
  })
})

describe('following the document', () => {
  it('drops the packets of a connector that is deleted, even while paused', () => {
    useSim.getState().play()
    frames(2)
    useSim.getState().pause()
    expect(flowEngine.packets.some((p) => p.edgeId === 'bc')).toBe(true)
    const before = useSim.getState().stats.inFlight
    useDoc.getState().removeEdges(['bc'])
    expect(flowEngine.packets.every((p) => p.edgeId === 'ab')).toBe(true)
    expect(useSim.getState().stats.inFlight).toBeLessThan(before)
    useDoc.getState().undo()
    expect(flowEngine.topology.edges.has('bc')).toBe(true)
  })

  it('picks up edits lazily while nothing is running', () => {
    useDoc.getState().removeEdges(['bc'])
    expect(flowEngine.topology.edges.has('bc')).toBe(true)
    useSim.getState().burst()
    expect(flowEngine.topology.edges.has('bc')).toBe(false)
  })

  it('hides packets with their layer', () => {
    useSim.getState().play()
    frames(1)
    expect(flowEngine.packets.length).toBeGreaterThan(0)
    const layerId = useDoc.getState().doc.layers[0].id
    useDoc.getState().updateLayer(layerId, { visible: false })
    expect(flowEngine.packets).toHaveLength(0)
  })

  it('does not rebuild the flow for edits that cannot change it', () => {
    useSim.getState().play()
    frames(0.5)
    const topology = flowEngine.topology
    useDoc.getState().renameDocument('Renamed')
    frames(0.1)
    expect(flowEngine.topology).toBe(topology)
    useDoc.getState().updateNode('a', { label: 'Browser' })
    frames(0.1)
    expect(flowEngine.topology).not.toBe(topology)
  })

  it('switches the flow off, without taking anything else down, when the connectors cannot be routed', () => {
    const complain = vi.spyOn(console, 'error').mockImplementation(() => {})
    useSim.getState().play()
    frames(1)
    expect(flowEngine.packets.length).toBeGreaterThan(0)
    useDoc.getState().renameDocument('Unroutable')
    useDoc.getState().updateNode('a', { label: 'Browser' })
    expect(() => frames(0.5)).not.toThrow()
    expect(flowEngine.packets).toHaveLength(0)
    expect(flowEngine.topology.edges.size).toBe(0)
    expect(complain).toHaveBeenCalledTimes(1)
    // And it comes back with the next version of the diagram that can be routed.
    useDoc.getState().renameDocument('Fine again')
    useDoc.getState().updateNode('a', { label: 'Client' })
    frames(1)
    expect(flowEngine.packets.length).toBeGreaterThan(0)
    complain.mockRestore()
  })

  it('starts over when another diagram is opened', () => {
    useSim.getState().play()
    frames(1)
    useDoc.getState().setDocument(flowDoc())
    expect(useSim.getState().playing).toBe(false)
    expect(flowEngine.packets).toHaveLength(0)
    expect(useSim.getState().stats.emitted).toBe(0)
  })
})

describe('a shape exploding into its own diagram', () => {
  /**
   * The diagram inside "Route": Parse → Match → Reply, plus Parse → Log. It reuses the ids of the diagram it sits
   * in ('a', 'b', 'ab') for other things, as hand-written and generated documents do.
   */
  function insideRoute() {
    return docOf(
      [
        { id: 'a', x: 0, label: 'Parse', sim: { rate: 6, routing: 'all' } },
        { id: 'b', x: 120, label: 'Match', sim: { delay: 0.05 } },
        { id: 'r', x: 360, label: 'Reply' },
        { id: 'log', x: 0, z: 240, label: 'Log' },
      ],
      [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'br', source: 'b', target: 'r' },
        { id: 'alog', source: 'a', target: 'log' },
      ],
    )
  }

  /** The flow diagram, with "Route" (b) linked to the diagram above. */
  function nestedDoc() {
    const doc = flowDoc()
    doc.diagrams = { inside: { ...contentOf(insideRoute()), id: 'inside', name: 'Inside Route' } }
    doc.nodes.b.explodesTo = 'inside'
    return doc
  }

  const OUTER = ['ab', 'bc']
  const INNER = ['ab', 'br', 'alog']
  const edgeIds = () => [...flowEngine.topology.edges.keys()]
  const cleanSlate = {
    time: 0,
    emitted: 0,
    delivered: 0,
    inFlight: 0,
    moving: 0,
    free: 0,
    throughput: 0,
    dropped: 0,
    looped: 0,
    refused: 0,
    unseen: 0,
    atLimit: false,
    perNode: {},
  }

  function record(seconds: number): unknown[] {
    const seen: unknown[] = []
    const n = Math.round(seconds / FRAME)
    for (let i = 0; i < n; i++) {
      advanceFlow(FRAME, true)
      seen.push(snapshot(flowEngine.packets))
    }
    return seen
  }

  beforeEach(() => {
    useDoc.getState().setDocument(nestedDoc())
    advanceFlow(FRAME)
  })

  it('sets the run of the diagram that left aside and carries on playing in the one that arrived', () => {
    useSim.getState().play()
    frames(2.5)
    expect(flowEngine.packets.some((p) => p.edgeId === 'bc')).toBe(true)
    expect(useSim.getState().stats.perNode.c).toBeGreaterThan(0)
    expect(nodePulse('b')).toBeGreaterThan(0)

    expect(useDoc.getState().enterDiagram('b')).toBe(true)
    // At once, before any frame: nothing of the outer diagram is left to draw, count or pulse.
    expect(useSim.getState().playing).toBe(true)
    expect(flowEngine.packets).toHaveLength(0)
    expect(useSim.getState().stats).toEqual(cleanSlate)
    for (const id of ['a', 'b', 'c']) expect(nodePulse(id)).toBe(0)
    expect(edgeIds()).toEqual(INNER)
    expect(flowIsAnimating()).toBe(true)

    expect(() => frames(2.5)).not.toThrow()
    expect(flowEngine.packets.length).toBeGreaterThan(4)
    expect(flowEngine.packets.every((p) => INNER.includes(p.edgeId))).toBe(true)
    expect(flowEngine.packets.some((p) => p.edgeId === 'alog')).toBe(true)
    expect(flowEngine.stats.dropped).toBe(0)
    // The clock and the counts belong to the inner diagram alone.
    expect(flowEngine.stats.time).toBeCloseTo(2.5, 1)
    expect(Object.keys(useSim.getState().stats.perNode).sort()).toEqual(['a', 'b', 'log', 'r'])
    expect(toasts()).toEqual([])
  })

  it('does the same on the way back out', () => {
    useSim.getState().play()
    useDoc.getState().enterDiagram('b')
    frames(2)
    expect(flowEngine.packets.length).toBeGreaterThan(4)

    expect(useDoc.getState().exitDiagram()).toBe('b')
    expect(useSim.getState().playing).toBe(true)
    expect(flowEngine.packets).toHaveLength(0)
    expect(useSim.getState().stats).toEqual(cleanSlate)
    for (const id of ['a', 'b', 'r', 'log']) expect(nodePulse(id)).toBe(0)
    expect(edgeIds()).toEqual(OUTER)

    expect(() => frames(2.5)).not.toThrow()
    expect(flowEngine.packets.length).toBeGreaterThan(3)
    expect(flowEngine.packets.every((p) => OUTER.includes(p.edgeId))).toBe(true)
    expect(Object.keys(useSim.getState().stats.perNode).sort()).toEqual(['a', 'b', 'c'])
  })

  it('picks the outer run up exactly where it was left: the same packets, counts, and what happens next', () => {
    useSim.getState().play()
    frames(1.7)
    const uninterrupted = record(2)

    // The same again, with a visit to the inner diagram in the middle.
    useDoc.getState().setDocument(nestedDoc())
    advanceFlow(FRAME)
    useSim.getState().play()
    frames(1.7)
    const left = snapshot(flowEngine.packets)
    const counts = flowEngine.stats
    expect(left.length).toBeGreaterThan(3)
    useDoc.getState().enterDiagram('b')
    frames(1.3)
    expect(flowEngine.packets.every((p) => INNER.includes(p.edgeId))).toBe(true)

    expect(useDoc.getState().exitDiagram()).toBe('b')
    // At once, before any frame: the packets are back on their connectors and the counts on their shapes.
    expect(useSim.getState().playing).toBe(true)
    expect(edgeIds()).toEqual(OUTER)
    expect(snapshot(flowEngine.packets)).toEqual(left)
    expect(flowEngine.stats).toEqual(counts)
    expect(useSim.getState().stats.perNode).toEqual(counts.perNode)
    expect(record(2)).toEqual(uninterrupted)
  })

  it('keeps the inner run for the next visit too', () => {
    useSim.getState().play()
    useDoc.getState().enterDiagram('b')
    frames(2)
    const left = snapshot(flowEngine.packets)
    const counts = flowEngine.stats
    useDoc.getState().exitDiagram()
    frames(0.9)
    useDoc.getState().enterDiagram('b')
    expect(snapshot(flowEngine.packets)).toEqual(left)
    expect(flowEngine.stats).toEqual(counts)
  })

  it('sets a paused run aside without starting to play, and brings it back still paused', () => {
    useSim.getState().play()
    frames(1.5)
    useSim.getState().pause()
    const paused = snapshot(flowEngine.packets)
    const stats = useSim.getState().stats
    expect(paused.length).toBeGreaterThan(2)
    expect(stats.inFlight).toBeGreaterThan(2)

    useDoc.getState().enterDiagram('b')
    expect(useSim.getState().playing).toBe(false)
    expect(flowEngine.packets).toHaveLength(0)
    expect(useSim.getState().stats).toEqual(cleanSlate)
    expect(flowIsAnimating()).toBe(false)
    frames(1)
    expect(flowEngine.packets).toHaveLength(0)
    expect(flowEngine.stats.emitted).toBe(0)

    useDoc.getState().exitDiagram()
    expect(useSim.getState().playing).toBe(false)
    expect(snapshot(flowEngine.packets)).toEqual(paused)
    expect(useSim.getState().stats).toEqual(stats)
    // Still paused: nothing moves until Play.
    frames(1)
    expect(snapshot(flowEngine.packets)).toEqual(paused)
  })

  it('forgets the runs it set aside on Stop and when another document is opened', () => {
    useSim.getState().play()
    frames(1.5)
    useDoc.getState().enterDiagram('b')
    frames(0.5)
    useSim.getState().stop()
    useDoc.getState().exitDiagram()
    expect(flowEngine.packets).toHaveLength(0)
    expect(useSim.getState().stats).toEqual(cleanSlate)

    useSim.getState().play()
    frames(1.5)
    useDoc.getState().enterDiagram('b')
    const other = nestedDoc()
    useDoc.getState().setDocument(other)
    useDoc.getState().enterDiagram('b')
    useDoc.getState().exitDiagram()
    expect(flowEngine.packets).toHaveLength(0)
    expect(flowEngine.stats.emitted).toBe(0)
  })

  it('clears what a finished run left behind: the counts and the readout', () => {
    useSim.getState().burst()
    frames(3)
    expect(flowEngine.packets).toHaveLength(0)
    expect(useSim.getState().stats).toMatchObject({ delivered: 1, perNode: { a: 1, b: 1, c: 1 } })

    useDoc.getState().enterDiagram('b')
    // 'a' and 'b' are other shapes in here: they must not inherit the counts.
    expect(useSim.getState().stats).toEqual(cleanSlate)
    // Back outside the counts are where they were.
    useDoc.getState().exitDiagram()
    expect(useSim.getState().stats).toMatchObject({ delivered: 1, perNode: { a: 1, b: 1, c: 1 } })
  })

  it('drops live packets, queued ones and pulses with the diagram they were on', () => {
    useSim.getState().burst()
    flowEngine.inject('a', 5)
    frames(0.2)
    expect(flowEngine.packets.length).toBeGreaterThan(1)
    expect(flowIsAnimating()).toBe(true)

    useDoc.getState().enterDiagram('b')
    expect(flowEngine.packets).toHaveLength(0)
    expect(flowIsAnimating()).toBe(false)
    for (const id of ['a', 'b']) expect(nodePulse(id)).toBe(0)
    frames(1)
    // The rest of the train was due to leave from 'a', which is another shape in here.
    expect(flowEngine.packets).toHaveLength(0)
    expect(flowEngine.stats.emitted).toBe(0)
  })

  it('keeps playing in a brand-new, empty diagram and picks up what is drawn there', () => {
    useDoc.getState().setDocument(flowDoc())
    useSim.getState().play()
    frames(1.5)
    expect(useDoc.getState().createSubDiagram('b')).not.toBeNull()
    // Linking a diagram is an ordinary edit: the run goes on.
    expect(flowEngine.packets.length).toBeGreaterThan(2)

    expect(useDoc.getState().enterDiagram('b')).toBe(true)
    expect(useSim.getState().playing).toBe(true)
    expect(flowEngine.packets).toHaveLength(0)
    expect(edgeIds()).toEqual([])
    expect(() => frames(1)).not.toThrow()
    expect(flowEngine.packets).toHaveLength(0)
    expect(toasts()).toEqual([])

    const layerId = useDoc.getState().doc.layers[0].id
    const from = useDoc.getState().addNode({ layerId, x: 0, sim: { rate: 5 } })
    const to = useDoc.getState().addNode({ layerId, x: 240 })
    const edgeId = useDoc.getState().addEdge({ source: from, target: to })
    frames(1)
    expect(flowEngine.packets.length).toBeGreaterThan(2)
    expect(flowEngine.packets.every((p) => p.edgeId === edgeId)).toBe(true)

    // Back out: the outer run is where it was left, and what was drawn inside is kept in the document.
    useDoc.getState().exitDiagram()
    expect(flowEngine.packets.length).toBeGreaterThan(2)
    expect(flowEngine.packets.every((p) => OUTER.includes(p.edgeId))).toBe(true)
    expect(edgeIds()).toEqual(OUTER)
    frames(1.5)
    expect(flowEngine.packets.every((p) => OUTER.includes(p.edgeId))).toBe(true)
    expect(flowEngine.packets.length).toBeGreaterThan(2)
  })

  it('follows undo across the way in', () => {
    useSim.getState().play()
    useDoc.getState().enterDiagram('b')
    useDoc.getState().updateNode('a', { label: 'Read' })
    frames(1)
    expect(flowEngine.packets.length).toBeGreaterThan(2)
    // Undoing the edit stays inside; the flow treats it as an edit and keeps its packets.
    useDoc.getState().undo()
    expect(useDoc.getState().doc.openDiagramId).toBe('inside')
    expect(flowEngine.packets.length).toBeGreaterThan(2)
    expect(edgeIds()).toEqual(INNER)
  })
})

describe('snapshotFlow and restoreFlow', () => {
  it('leave a paused run exactly as it was found after it has been played on, twice over', () => {
    useSim.getState().play()
    frames(2.2)
    useSim.getState().pause()
    const found = snapshotFlow()
    const packets = snapshot(flowEngine.packets)
    const stats = useSim.getState().stats
    const pulse = nodePulse('b')

    const clip = (): unknown[] => {
      const seen: unknown[] = []
      useSim.getState().play()
      for (let i = 0; i < 90; i++) {
        advanceFlow(FRAME, true)
        seen.push(snapshot(flowEngine.packets))
      }
      useSim.getState().pause()
      restoreFlow(found)
      return seen
    }
    const first = clip()
    expect(useSim.getState().playing).toBe(false)
    expect(snapshot(flowEngine.packets)).toEqual(packets)
    expect(useSim.getState().stats).toEqual(stats)
    expect(nodePulse('b')).toBe(pulse)
    // A second clip from the same paused state comes out the same.
    expect(clip()).toEqual(first)
    expect(useSim.getState().stats).toEqual(stats)
  })

  it('drops what was on a connector that was deleted since the snapshot', () => {
    useSim.getState().play()
    frames(2.5)
    useSim.getState().pause()
    const found = snapshotFlow()
    expect(flowEngine.packets.some((p) => p.edgeId === 'bc')).toBe(true)
    useDoc.getState().removeEdges(['bc'])
    restoreFlow(found)
    expect(flowEngine.packets.length).toBeGreaterThan(0)
    expect(flowEngine.packets.every((p) => p.edgeId === 'ab')).toBe(true)
  })
})

describe('show only', () => {
  it('carries no data on a connector that is off the stage, and none of it reaches a shape that is', () => {
    useSim.getState().play()
    frames(2.5)
    expect(flowEngine.packets.some((p) => p.edgeId === 'bc')).toBe(true)
    expect(nodePulse('c')).toBeGreaterThan(0)
    const handled = flowEngine.stats.perNode.c

    // Only Client and Route are on the stage: Route → Database is not, and Database neither.
    useUI.getState().showOnly(['a', 'b'])
    // At once, before any frame.
    expect([...flowEngine.topology.edges.keys()]).toEqual(['ab'])
    expect(flowEngine.packets.every((p) => p.edgeId === 'ab')).toBe(true)
    expect(nodePulse('c')).toBe(0)
    expect(useSim.getState().stats.inFlight).toBe(flowEngine.inFlight)
    frames(3)
    expect(flowEngine.packets.length).toBeGreaterThan(0)
    expect(flowEngine.packets.every((p) => p.edgeId === 'ab')).toBe(true)
    expect(nodePulse('c')).toBe(0)
    expect(flowEngine.stats.perNode.c).toBe(handled)
    // Route is where the data ends now, so it is delivered there and counted.
    expect(flowEngine.stats.delivered).toBeGreaterThan(8)

    // Showing everything again puts the connector back into the flow.
    useUI.getState().showOnly(null)
    frames(2.5)
    expect(flowEngine.packets.some((p) => p.edgeId === 'bc')).toBe(true)
    expect(flowEngine.stats.perNode.c).toBeGreaterThan(handled)
  })

  it('explains itself when nothing on the stage can carry data', () => {
    useUI.getState().showOnly(['a'])
    useSim.getState().play()
    expect(useSim.getState().playing).toBe(false)
    expect(toasts()).toEqual(['No connector on the stage can carry data. Show everything, or show the shapes at both ends of one.'])
    useUI.getState().showOnly(null)
  })

  it('picks the change up lazily while nothing is running', () => {
    useUI.getState().showOnly(['b', 'c'])
    useSim.getState().burst()
    frames(0.5)
    expect(flowEngine.packets.every((p) => p.edgeId === 'bc')).toBe(true)
    expect(flowEngine.packets.length).toBeGreaterThan(0)
    useUI.getState().showOnly(null)
  })
})

describe('things arriving and leaving', () => {
  afterEach(() => {
    resetLiveChanges()
    vi.restoreAllMocks()
  })

  it('carries no data on a connector that is still drawing itself, and starts as soon as it is drawn', () => {
    useSim.getState().play()
    frames(1)
    const now = vi.spyOn(performance, 'now').mockReturnValue(50_000)
    const before = useDoc.getState().doc
    const layerId = before.layers[0].id
    const d = useDoc.getState().addNode({ layerId, x: 720, label: 'Cache' })
    const cd = useDoc.getState().addEdge({ source: 'c', target: d })!
    // What the app does for a change that did not come from a drag: the shape and the connector arrive.
    noteDocumentChange(before, useDoc.getState().doc, { now: 50_000, animate: true })
    expect(edgeArrival(cd)).toBeLessThan(1)

    frames(3)
    expect(flowEngine.topology.edges.has(cd)).toBe(false)
    expect(flowEngine.packets.some((p) => p.edgeId === cd)).toBe(false)
    expect(flowEngine.stats.perNode[d] ?? 0).toBe(0)
    // The rest of the diagram carries on meanwhile.
    expect(flowEngine.packets.some((p) => p.edgeId === 'bc')).toBe(true)

    // The connector has finished drawing itself: no edit, no click, just time.
    now.mockReturnValue(50_000 + 5_000)
    frames(3)
    expect(flowEngine.topology.edges.has(cd)).toBe(true)
    expect(flowEngine.packets.some((p) => p.edgeId === cd)).toBe(true)
    expect(flowEngine.stats.perNode[d]).toBeGreaterThan(0)
  })

  it('stops a shape that is leaving from receiving: no packet on its way to it, no flash, no count', () => {
    useSim.getState().play()
    frames(2.5)
    expect(flowEngine.packets.some((p) => p.edgeId === 'bc')).toBe(true)
    expect(nodePulse('c')).toBeGreaterThan(0)
    const before = useDoc.getState().doc
    useDoc.getState().removeNodes(['c'])
    noteDocumentChange(before, useDoc.getState().doc, { now: performance.now(), animate: true })
    // The shape is still drawn for a moment while it fades. At once: nothing is on its way to it and it is dark.
    expect(flowEngine.packets.some((p) => p.edgeId === 'bc')).toBe(false)
    expect(nodePulse('c')).toBe(0)
    frames(1)
    expect(nodePulse('c')).toBe(0)
    expect(flowEngine.packets.every((p) => p.edgeId === 'ab')).toBe(true)
  })
})

describe('toasts', () => {
  it('says the same thing once, however often it is asked', () => {
    useDoc.getState().setDocument(docOf([{ id: 'a' }, { id: 'b' }]))
    useSim.getState().play()
    useSim.getState().play()
    expect(toasts()).toEqual(['Nothing to play yet: connect two shapes, or add a loop.'])
    useSim.getState().burst()
    useSim.getState().burst()
    expect(toasts()).toEqual(['Nothing to play yet: connect two shapes, or add a loop.', 'Connect some shapes first: data flows along connectors.'])
    // Once it has gone it can be said again.
    useUI.setState({ toasts: [] })
    useSim.getState().play()
    expect(toasts()).toHaveLength(1)
  })
})

describe('speed', () => {
  it('steps through the offered speeds and stops at the ends', () => {
    expect(FLOW_SPEEDS).toEqual([0.25, 0.5, 1, 2, 4])
    expect(stepFlowSpeed(1)).toBe(2)
    expect(stepFlowSpeed(1)).toBe(4)
    expect(stepFlowSpeed(1)).toBe(4)
    expect(useDoc.getState().doc.settings.sim.speed).toBe(4)
    for (const expected of [2, 1, 0.5, 0.25, 0.25]) expect(stepFlowSpeed(-1)).toBe(expected)
  })

  it('snaps an in-between speed to the next offered one', () => {
    setFlowSpeed(1.5)
    expect(stepFlowSpeed(1)).toBe(2)
    setFlowSpeed(1.5)
    expect(stepFlowSpeed(-1)).toBe(1)
  })

  it('is not an undo step and ignores nonsense', () => {
    const past = useDoc.getState().past.length
    setFlowSpeed(2)
    setFlowSpeed(0)
    setFlowSpeed(Number.NaN)
    expect(useDoc.getState().doc.settings.sim.speed).toBe(2)
    expect(useDoc.getState().past.length).toBe(past)
  })
})

describe('pulses and the live feed popover', () => {
  it('nodePulse follows arrivals', () => {
    useSim.getState().burst()
    frames(0.95)
    expect(nodePulse('b')).toBe(0)
    frames(0.1)
    expect(nodePulse('b')).toBeGreaterThan(0.5)
    frames(0.6)
    expect(nodePulse('b')).toBe(0)
  })

  it('opens and closes the live feed popover', () => {
    expect(useSim.getState().liveFeedOpen).toBe(false)
    useSim.getState().toggleLiveFeed()
    expect(useSim.getState().liveFeedOpen).toBe(true)
    useSim.getState().setLiveFeedOpen(false)
    expect(useSim.getState().liveFeedOpen).toBe(false)
  })
})
