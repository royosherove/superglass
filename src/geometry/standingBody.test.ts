import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { standingBody } from './standingBody'

const wide = ({ outline }: { outline: readonly { x: number }[] }): number => Math.max(...outline.map(({ x }) => x)) - Math.min(...outline.map(({ x }) => x))
const deep = ({ outline }: { outline: readonly { z: number }[] }): number => Math.max(...outline.map(({ z }) => z)) - Math.min(...outline.map(({ z }) => z))
const box = (over: Partial<NodeItem> = {}): NodeItem => ({ ...createNode({ id: 'oven', kind: 'box', layerId: 'l', x: 100, z: 50, size: { width: 160, depth: 90, height: 40 } }), ...over })

describe('what of a shape stands before the eye', () => {
  it('is its outline where it stands, from its base to its top', () => {
    const body = standingBody(box(), 200, undefined)!
    expect([wide(body), deep(body), body.base, body.top]).toEqual([160, 90, 200, 240])
    expect(Math.min(...body.outline.map(({ x }) => x))).toBe(20)
  })

  it('is the figure alone for a shape of parts, which stands in the middle of a deeper base', () => {
    const post = box({ kind: 'art', size: { width: 40, depth: 160, height: 160 }, parts: { shape: 'shape/1', parts: [{ is: 'box', at: [0, 80, 0], size: [40, 160, 20] }] } })
    const body = standingBody(post, 0, undefined)!
    expect(wide(body)).toBeCloseTo(40, 6)
    expect(deep(body)).toBeCloseTo(20, 6)
    expect(body.top).toBeCloseTo(160, 6)
    const turned = standingBody({ ...post, rotation: 90 }, 0, undefined)!
    expect(wide(turned)).toBeCloseTo(20, 6)
  })

  it('is nothing for what is flat or seen through', () => {
    expect(standingBody(box({ kind: 'zone' }), 0, undefined)).toBeNull()
    expect(standingBody(box({ kind: 'text' }), 0, undefined)).toBeNull()
    const glass = box()
    expect(standingBody({ ...glass, style: { ...glass.style, opacity: 0.4 } }, 0, undefined)).toBeNull()
  })
})
