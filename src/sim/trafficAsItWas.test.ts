import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { loadSample } from '../samples'
import { FlowEngine } from './engine'
import { buildTopology } from './topology'

/*
 * BASIC'S TRAFFIC, TO THE PACKET: ten seconds of the data flow on three examples leave the same packets at the
 * same places as when these figures were written down. Whoever changes the engine for something that is not
 * Basic's traffic (a wave that plays alone in AI factory) reads here that the traffic did not move.
 */

/** FNV-1a over a text: one number for where every packet is. */
function digest(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  return (hash >>> 0).toString(16)
}

/** Ten seconds at sixty frames a second, from scratch: what is sent, what arrived, and where each packet is. */
function afterTenSeconds(sample: string): string {
  const doc = loadSample(sample)!
  const engine = new FlowEngine()
  engine.restart(buildTopology(doc, getRoutes(doc)))
  for (let frame = 0; frame < 600; frame++) engine.step(1 / 60)
  const { emitted, delivered, inFlight } = engine.stats
  const places = engine.packets.map((p) => `${p.id}:${p.edgeId}@${p.t.toFixed(6)}`).join(' ')
  return `${emitted} sent, ${delivered} arrived, ${inFlight} alive, ${engine.packets.length} on connectors, ${digest(places)}`
}

describe('the traffic of Basic after ten seconds', () => {
  it.each([
    ['layered-system', '18 sent, 10 arrived, 10 alive, 10 on connectors, 192c4e88'],
    ['event-pipeline', '21 sent, 39 arrived, 22 alive, 21 on connectors, b2644685'],
    ['household-budget', '401 sent, 192 arrived, 209 alive, 209 on connectors, 92dce123'],
  ])('%s', (sample, written) => {
    expect(afterTenSeconds(sample)).toBe(written)
  })
})
