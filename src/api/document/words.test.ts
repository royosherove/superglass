import { describe, expect, it } from 'vitest'
import { createEdge, createNode } from '../../model/defaults'
import { bare, inQuotes } from './namesApart'
import { connectorSays, dayWords, othersLine } from './words'

describe('the small words of the document', () => {
  it('says the day of a moment as it is written, whatever the clock\'s zone', () => {
    expect(dayWords('2026-11-27T23:59:00.000Z')).toBe('27 November 2026')
    expect(dayWords('2026-01-05')).toBe('5 January 2026')
  })

  it('says a moment it cannot read as it was handed in', () => {
    expect(dayWords('today')).toBe('today')
  })

  it('says a connector by the two shapes it joins, and by its own words where it has some', () => {
    const a = createNode({ layerId: 'l', label: 'New ticket' })
    const b = createNode({ layerId: 'l', label: 'Coding\nagent' })
    const nodes = { [a.id]: a, [b.id]: b }
    const joined = connectorSays({ nodes }, createEdge({ source: a.id, target: b.id }))
    expect(bare(joined)).toBe('From New ticket to Coding agent')
    expect(inQuotes(joined)).toBe('From "New ticket" to "Coding agent"')
    expect(inQuotes(connectorSays({ nodes }, createEdge({ source: a.id, target: 'gone', label: 'on failed' })))).toBe('From "New ticket" to a shape ("on failed")')
  })

  it('says the shapes with nothing more to say in one line', () => {
    expect(othersLine({ block: 'others', lead: 'Also on this layer', names: ['Slack', 'Teams'] })).toBe('Also on this layer: Slack, Teams.')
  })
})
