import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import * as fillRun from '../model/fillRun'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { shapesNamed } from './testing/large'
import { refusal } from './testing/refusal'

// The two doors of the canvas, counted: each hands on to the real one.
vi.mock('../model/fillRun', async (original) => {
  const real = await original<typeof import('../model/fillRun')>()
  return { ...real, withCanvasRun: vi.fn(real.withCanvasRun), withoutCanvasRun: vi.fn(real.withoutCanvasRun) }
})

/**
 * How often `setSettings` goes through the writer and the remover of the canvas (../model/fillRun.ts): once for
 * what it lays, turns or takes off, and never for anything else.
 */

const writer = vi.mocked(fillRun.withCanvasRun)
const remover = vi.mocked(fillRun.withoutCanvasRun)
const calls = (): [writer: number, remover: number] => [writer.mock.calls.length, remover.mock.calls.length]

const BOTH = { op: 'setSettings', backgroundFrom: '#405060', backgroundTo: '#8090a0' }
const plain = (): ArchDocument => createDocument('Canvas')
const running = (): ArchDocument => applyOps(plain(), [BOTH]).doc

beforeEach(() => {
  writer.mockClear()
  remover.mockClear()
})

describe('the two doors of the canvas, by a count of their calls', () => {
  it('an operation that lays a gradient is one call of the writer and none of the remover', () => {
    applyOps(plain(), [{ ...BOTH, backgroundDirection: 'left' }])
    expect(calls()).toEqual([1, 0])
  })

  it('an operation that turns a gradient is one call of the writer and none of the remover', () => {
    const doc = running()
    writer.mockClear()
    applyOps(doc, [{ op: 'setSettings', backgroundDirection: 'up' }])
    expect(calls()).toEqual([1, 0])
  })

  it('a taking off is one call of the remover and none of the writer, also where no word stands', () => {
    const doc = running()
    writer.mockClear()
    applyOps(doc, [{ op: 'setSettings', backgroundTo: null }])
    expect(calls()).toEqual([0, 1])
    applyOps(plain(), [{ op: 'setSettings', backgroundTo: null }])
    expect(calls()).toEqual([0, 2])
  })

  it('an operation that names none of the three words is no call', () => {
    applyOps(running(), [{ op: 'setSettings', background: 'paper', showGrid: false, palette: 'dark' }, { op: 'setSettings', palette: 'none' }, { op: 'addShape', label: 'Box' }])
    expect(calls()).toEqual([1, 0])
  })

  it('a refusal is no call', () => {
    const doc = plain()
    for (const op of [{ backgroundFrom: '#405060' }, { backgroundDirection: 'sideways' }, { backgroundTo: 7, backgroundFrom: '#fff' }, { backgroundTo: null, backgroundDirection: 'up' }, { ...BOTH, background: '#fff' }]) {
      expect(refusal(doc, { ...op, op: 'setSettings' })).not.toBe('not refused')
    }
    expect(calls()).toEqual([0, 0])
  })

  it('a batch of 500 operations of the gradient on a drawing of 2,000 shapes is 500 calls, and no shape and no connector moves', { timeout: 120_000 }, () => {
    const doc = shapesNamed(2_000, 'Box')
    const shapes = JSON.stringify(doc.nodes)
    const ops = Array.from({ length: 500 }, (_, at) =>
      at % 5 === 4 ? { op: 'setSettings', backgroundTo: null } : { op: 'setSettings', backgroundFrom: `#${(0x100000 + at).toString(16)}`, backgroundTo: '#8090a0', backgroundDirection: (['down', 'right', 'up', 'left'] as const)[at % 4] },
    )
    const after = applyOps(doc, ops).doc
    expect(calls()).toEqual([400, 100])
    expect(JSON.stringify(after.nodes)).toBe(shapes)
    expect(JSON.stringify(after.edges)).toBe(JSON.stringify(doc.edges))
  })
})
