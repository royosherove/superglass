import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/** Copy and paste keep a bar at a connector's end: what goes onto the clipboard comes back as it went. */

function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 0, label: 'Client' })
  doc.nodes.b = createNode({ id: 'b', layerId: 'base', x: 300, z: 0, label: 'Route' })
  doc.nodes.c = createNode({ id: 'c', layerId: 'base', x: 600, z: 0, label: 'Store' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', style: { arrowStart: 'bar', arrowEnd: 'bar', dash: 'dashed' } })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c', style: { arrowStart: 'dot', arrowEnd: 'bar' } })
  return doc
}

describe('a bar as an end, copied and pasted', () => {
  it('goes onto the clipboard and comes back from it, at either end', () => {
    const copied = buildFragment(sample(), ['a', 'b', 'c'], 'base')!
    expect(copied.edges.map((edge) => [edge.style.arrowStart, edge.style.arrowEnd])).toEqual([['bar', 'bar'], ['dot', 'bar']])
    const pasted = parseFragment(serializeFragment(copied))!
    expect(pasted.edges.map((edge) => [edge.style.arrowStart, edge.style.arrowEnd])).toEqual([['bar', 'bar'], ['dot', 'bar']])
    expect(pasted.edges[0].style.dash).toBe('dashed')
  })

  it('still gives an end that is no end of the app the end a new connector has', () => {
    const text = serializeFragment(buildFragment(sample(), ['a', 'b'], 'base')!)
    expect(text).toMatch(/"arrowStart":\s*"bar"/)
    const pasted = parseFragment(text.replace(/"arrowStart":\s*"bar"/, '"arrowStart": "tee"'))!
    expect(pasted.edges[0].style.arrowStart).toBe('none')
    expect(pasted.edges[0].style.arrowEnd).toBe('bar')
  })
})
