import { describe, expect, it } from 'vitest'
import { parseFeedMessage, readColor, resolveFlowEvent, shapesNamed } from './flowEvents'
import { docOf, straightRoutes } from './testkit'
import { buildTopology } from './topology'

function diagram() {
  const doc = docOf(
    [
      { id: 'n_web', x: 0, label: 'Web app' },
      { id: 'n_api', x: 300, label: 'API\ngateway' },
      { id: 'n_agent1', x: 600, z: -200, label: 'Agent' },
      { id: 'n_agent2', x: 600, z: 200, label: 'Agent' },
      { id: 'n_db', x: 900, label: 'Database' },
      { id: 'n_note', x: 0, z: 400, label: 'Reminder' },
    ],
    [
      { id: 'e_web_api', source: 'n_web', target: 'n_api' },
      { id: 'e_api_agent2', source: 'n_api', target: 'n_agent2' },
      { id: 'e_agent2_db', source: 'n_agent2', target: 'n_db' },
      { id: 'e_off', source: 'n_api', target: 'n_agent1', flow: { enabled: false } },
    ],
  )
  return { doc, topology: buildTopology(doc, straightRoutes(doc)) }
}

describe('shapesNamed', () => {
  it('finds a shape by id, else by label, whatever the capitalisation and spacing', () => {
    const { doc } = diagram()
    expect(shapesNamed(doc, 'n_web')).toEqual(['n_web'])
    expect(shapesNamed(doc, 'web APP')).toEqual(['n_web'])
    expect(shapesNamed(doc, '  api   gateway ')).toEqual(['n_api'])
    expect(shapesNamed(doc, 'Agent')).toEqual(['n_agent1', 'n_agent2'])
    expect(shapesNamed(doc, 'Nobody')).toEqual([])
    expect(shapesNamed(doc, '')).toEqual([])
  })

  it('is not fooled by names that are properties of every object', () => {
    const { doc } = diagram()
    expect(shapesNamed(doc, 'constructor')).toEqual([])
    expect(shapesNamed(doc, '__proto__')).toEqual([])
    expect(shapesNamed(doc, 'toString')).toEqual([])
  })
})

describe('resolveFlowEvent', () => {
  it('from / to picks the connector between the two shapes', () => {
    const { doc, topology } = diagram()
    expect(resolveFlowEvent(doc, topology, { from: 'web app', to: 'API gateway' })).toEqual({
      ok: true,
      action: { kind: 'edge', edgeId: 'e_web_api', reverse: false, count: 1, color: undefined },
    })
    expect(resolveFlowEvent(doc, topology, { from: 'n_web', to: 'n_api', count: 3, color: '#F00' })).toEqual({
      ok: true,
      action: { kind: 'edge', edgeId: 'e_web_api', reverse: false, count: 3, color: '#ff0000' },
    })
  })

  it('picks, among shapes that share a label, the one that has the connector', () => {
    const { doc, topology } = diagram()
    const result = resolveFlowEvent(doc, topology, { from: 'API gateway', to: 'Agent' })
    expect(result).toMatchObject({ ok: true, action: { kind: 'edge', edgeId: 'e_api_agent2', reverse: false } })
    const onward = resolveFlowEvent(doc, topology, { from: 'agent', to: 'database' })
    expect(onward).toMatchObject({ ok: true, action: { edgeId: 'e_agent2_db' } })
  })

  it('rides the connector backwards when it only runs the other way', () => {
    const { doc, topology } = diagram()
    expect(resolveFlowEvent(doc, topology, { from: 'API gateway', to: 'Web app' })).toMatchObject({
      ok: true,
      action: { kind: 'edge', edgeId: 'e_web_api', reverse: true },
    })
  })

  it('says why an event cannot be shown', () => {
    const { doc, topology } = diagram()
    const problem = (event: unknown) => {
      const result = resolveFlowEvent(doc, topology, event)
      return result.ok ? null : result.problem
    }
    expect(problem({ from: 'Web app', to: 'Nowhere' })).toBe('No shape is called "Nowhere".')
    expect(problem({ from: 'Ghost', to: 'Web app' })).toBe('No shape is called "Ghost".')
    expect(problem({ from: 'Web app', to: 'Database' })).toBe(
      'No visible connector carries data between "Web app" and "Database".',
    )
    expect(problem({ node: 'Reminder' })).toBe('"Reminder" has no visible connector that carries data.')
    expect(problem({ node: 'Ghost' })).toBe('No shape is called "Ghost".')
    expect(problem({ from: 'Web app' })).toBe('An event needs "from" and "to", or "node".')
    expect(problem({})).toBe('An event needs "from" and "to", or "node".')
    for (const junk of [null, 'hello', 42, ['a', 'b'], undefined]) {
      expect(problem(junk)).toBe('An event must be an object such as { "from": "A", "to": "B" }.')
    }
  })

  it('does not use a connector with data flow turned off', () => {
    const { doc, topology } = diagram()
    // "Agent" could mean n_agent1 (flow off) or n_agent2 (flow on): only the latter can be used.
    doc.nodes.n_agent2.label = 'Other'
    const fresh = buildTopology(doc, straightRoutes(doc))
    expect(topology.edges.has('e_off')).toBe(false)
    expect(resolveFlowEvent({ ...doc, nodes: { ...doc.nodes } }, fresh, { from: 'API gateway', to: 'Agent' }).ok).toBe(false)
  })

  it('node makes a shape emit, preferring a namesake that has somewhere to send', () => {
    const { doc, topology } = diagram()
    expect(resolveFlowEvent(doc, topology, { node: 'Agent', count: 2 })).toEqual({
      ok: true,
      action: { kind: 'node', nodeId: 'n_agent2', count: 2, color: undefined },
    })
    // A dead end is still a shape the flow knows: it will pulse.
    expect(resolveFlowEvent(doc, topology, { node: 'database' })).toMatchObject({
      ok: true,
      action: { kind: 'node', nodeId: 'n_db' },
    })
  })

  it('bounds the count and ignores nonsense in it', () => {
    const { doc, topology } = diagram()
    const count = (value: unknown) => {
      const result = resolveFlowEvent(doc, topology, { node: 'Web app', count: value })
      return result.ok ? result.action.count : null
    }
    expect(count(undefined)).toBe(1)
    expect(count(5.9)).toBe(5)
    expect(count(0)).toBe(1)
    expect(count(-3)).toBe(1)
    expect(count(1e12)).toBe(200)
    expect(count('7')).toBe(1)
    expect(count(Number.NaN)).toBe(1)
  })

  it('accepts a number as a name and shortens long names in messages', () => {
    const { doc, topology } = diagram()
    doc.nodes.n_note.label = '42'
    const renamed = { ...doc, nodes: { ...doc.nodes } }
    const result = resolveFlowEvent(renamed, topology, { node: 42 })
    expect(result.ok ? null : result.problem).toBe('"42" has no visible connector that carries data.')
    const long = resolveFlowEvent(doc, topology, { node: 'x'.repeat(500) })
    expect(long.ok ? '' : long.problem).toHaveLength('No shape is called "".'.length + 40)
  })
})

describe('readColor', () => {
  it('reads hex colours and palette names, and nothing else', () => {
    expect(readColor('#12A89B')).toBe('#12a89b')
    expect(readColor(' #abc ')).toBe('#aabbcc')
    expect(readColor('red')).toBe('#e5383b')
    expect(readColor('Sky')).toBe('#45b6ff')
    expect(readColor('javascript:alert(1)')).toBeUndefined()
    expect(readColor('rgb(1,2,3)')).toBeUndefined()
    expect(readColor(123)).toBeUndefined()
    expect(readColor(undefined)).toBeUndefined()
  })
})

describe('parseFeedMessage', () => {
  it('reads one event or an array of them', () => {
    expect(parseFeedMessage('{"from":"a","to":"b"}')).toEqual([{ from: 'a', to: 'b' }])
    expect(parseFeedMessage('[{"node":"a"},{"node":"b"}]')).toEqual([{ node: 'a' }, { node: 'b' }])
    expect(parseFeedMessage('[]')).toEqual([])
    expect(parseFeedMessage('7')).toEqual([7])
  })

  it('returns null for text that is not JSON', () => {
    expect(parseFeedMessage('hello')).toBeNull()
    expect(parseFeedMessage('')).toBeNull()
    expect(parseFeedMessage('{"from":')).toBeNull()
  })
})
