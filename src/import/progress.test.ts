import { describe, expect, it } from 'vitest'
import { IMPORT_LIMITS } from './limits'
import { soFar, stepOf, teller } from './progress'
import type { ImportListener, ImportProgress } from './result'

const NONE = soFar(0, 0)

/** What a listener is told of a reading that walks `of` bytes, `step` at a time, and then says that the diagram stands. */
async function walked(of: number, step: number, listener?: ImportListener): Promise<ImportProgress[]> {
  const reports: ImportProgress[] = []
  const tell = teller(listener ?? ((at) => void reports.push(at)), of)
  await tell(0, NONE)
  for (let read = Math.min(step, of); read > 0 && read <= of; read += step) await tell(read, soFar(read, 0))
  await tell(of, soFar(of, 0), true)
  return reports
}

describe('the teller of how far the reading of a file is', () => {
  it.each([
    ['a part at a time', 64_000, 3_200],
    ['a few bytes at a time', 64_000, 7],
    ['the steps that it names itself', 5_000_000, stepOf(5_000_000)],
  ])('tells before the first byte, once a part and once at the end, walking %s', async (_how, of, step) => {
    const reports = await walked(of, step)
    expect(reports).toHaveLength(IMPORT_LIMITS.parts + 1)
    expect(reports[0]).toEqual({ read: 0, of, shapes: 0, connectors: 0 })
    expect(reports.at(-1)).toMatchObject({ read: of, of })
    const read = reports.map((at) => at.read)
    expect(read).toEqual([...read].sort((a, b) => a - b))
    expect(reports.filter((at) => at.read === of)).toHaveLength(1)
  })

  it('tells twice of a file of no bytes: before it and at the end', async () => {
    expect(await walked(0, 1)).toEqual([
      { read: 0, of: 0, shapes: 0, connectors: 0 },
      { read: 0, of: 0, shapes: 0, connectors: 0 },
    ])
  })

  it.each([
    ['throws', (): void => { throw new Error('no') }],
    ['rejects', (): Promise<void> => Promise.reject(new Error('no'))],
  ])('tells a listener that %s no more, and the reading goes on', async (_what, fails) => {
    let calls = 0
    const reports = await walked(64_000, 3_200, (at) => {
      calls += 1
      if (calls === 3) return fails()
      expect(at.of).toBe(64_000)
    })
    expect(calls).toBe(3)
    expect(reports).toEqual([])
  })

  it('names steps of one part of the bytes, of one byte at the least and of one slice at the most', () => {
    expect(stepOf(0)).toBe(1)
    expect(stepOf(IMPORT_LIMITS.parts)).toBe(1)
    expect(stepOf(IMPORT_LIMITS.parts * 100 + 1)).toBe(101)
    expect(stepOf(IMPORT_LIMITS.slice * IMPORT_LIMITS.parts * 3)).toBe(IMPORT_LIMITS.slice)
  })

  it('reports counts that are never above the most of each that is opened', () => {
    expect(soFar(3, 5)).toEqual({ shapes: 3, connectors: 5 })
    expect(soFar(IMPORT_LIMITS.ofEach + 1, 7)).toEqual({ shapes: IMPORT_LIMITS.ofEach, connectors: 7 })
    expect(soFar(50, 70, 60)).toEqual({ shapes: 50, connectors: 60 })
  })
})
