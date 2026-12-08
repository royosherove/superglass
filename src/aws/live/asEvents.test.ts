import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadSample } from '../../samples'
import { boundMap, route } from '../route'
import { recordedEvents } from './asEvents'
import { readAws } from './said'

/** Where the recorded request stands as events, as a file of a checkout, from the repository's root. */
const EVENTS_PATH = 'docs/live-aws/recorded-events.json'

describe('the recorded request as events', () => {
  it('is the file of the checkout, to the letter: the list on ONE line, which `superglass live` reads as one message', () => {
    expect(readFileSync(new URL(`../../../${EVENTS_PATH}`, import.meta.url), 'utf8')).toBe(`${JSON.stringify(recordedEvents())}\n`)
  })

  it('begins with a frame that says no account is behind it, then the nine spans in the order they ended: a tool before the call to the agent', () => {
    const [frame, ...spans] = recordedEvents().map(readAws)
    expect(frame).toEqual({ source: { state: 'recorded', account: '3333', region: 'eu-west-1', sources: 1, behind: 0 } })
    expect(spans).toHaveLength(9)
    const names = spans.map((said) => ('seen' in said ? said.seen.name : 'not read'))
    expect(names.slice(0, 5)).toEqual(['GET /orders/{id}', 'tools/call', 'tools/call', 'POST /mcp', 'AgentCore.Runtime.Invoke'])
  })

  it('is routed by the example\'s bindings alone: eight hops, and the tool that is not drawn on its gateway', () => {
    const doc = loadSample('agentcore-on-aws')!
    const map = boundMap(doc)
    const routed = recordedEvents()
      .map(readAws)
      .flatMap((said) => ('seen' in said ? [route(said.seen, map)] : []))
    expect(routed.filter((to) => to.to === 'hop')).toHaveLength(8)
    expect(routed.filter((to) => to.to === 'shape')).toEqual([{ to: 'shape', shape: 'n_gateway', how: 'part' }])
  })
})
