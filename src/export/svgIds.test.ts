import { describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { renderSvg } from './svg'

/**
 * The ids of an exported SVG: a group's name, and for a name that is taken the first of name-2, name-3 … that is
 * free. Connectors between the same two shapes share a name, and so do the signs of their loops' logic.
 */

const BASIC = { interface: 'basic' } as const

/** Loops and connectors of one name, with texts that are the numbered names of others. */
function crafted(): ArchDocument {
  return applyOps(
    createDocument('Ids'),
    [
      { op: 'addShape', kind: 'roundedBox', label: 'Tests', id: 'tests', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Merge', id: 'merge', position: { x: 400, z: 0 } },
      { op: 'connect', from: 'tests', to: 'tests', id: 'e1', label: 'again', logic: 'while' },
      { op: 'connect', from: 'tests', to: 'tests', id: 'e2', label: 'again 2', logic: 'recursive' },
      { op: 'connect', from: 'tests', to: 'tests', id: 'e3', label: 'again', logic: 'while' },
      { op: 'connect', from: 'tests', to: 'merge', id: 'e4', label: 'again' },
      { op: 'connect', from: 'tests', to: 'tests', id: 'e5', label: 'again', logic: 'recursive' },
      { op: 'connect', from: 'merge', to: 'tests', id: 'e6', label: 'again 3' },
      { op: 'connect', from: 'tests', to: 'tests', id: 'e7' },
      { op: 'connect', from: 'tests', to: 'tests', id: 'e8', logic: 'while' },
    ],
    BASIC,
  ).doc
}

/** One shape with that many loops, each saying "while": every connector and every sign has the same name. */
function loops(count: number): ArchDocument {
  return applyOps(
    createDocument('Many'),
    [{ op: 'addShape', kind: 'roundedBox', label: 'Tests', id: 'tests', position: { x: 0, z: 0 } }, ...Array.from({ length: count }, (_, at) => ({ op: 'connect', from: 'tests', to: 'tests', id: `w${at}`, logic: 'while' }))],
    BASIC,
  ).doc
}

const idsOf = (svg: string): string[] => [...svg.matchAll(/ id="([^"]+)"/g)].map((match) => match[1])

describe('the ids of an exported SVG', () => {
  it('are a name, then name-2, name-3 … in the order the groups are written, and a text that is such a numbered name takes the next free one', () => {
    expect(idsOf(renderSvg(crafted()).svg)).toEqual([
      'layer-1-layer-1',
      'connector-tests-to-tests',
      'connector-tests-to-tests-2',
      'connector-tests-to-tests-3',
      'connector-tests-to-merge',
      'connector-tests-to-tests-4',
      'connector-merge-to-tests',
      'connector-tests-to-tests-5',
      'connector-tests-to-tests-6',
      'shape-tests',
      'shape-merge',
      'sign-tests-to-tests',
      'sign-tests-to-tests-2',
      'sign-tests-to-tests-3',
      'sign-tests-to-tests-4',
      'sign-tests-to-tests-5',
      'label-again',
      'label-again-2',
      'label-again-3',
      'label-again-4',
      'label-again-5',
      'label-again-3-2',
    ])
  })

  it('are numbered without trying every earlier number again: the names asked for grow with the loops of one name, not with their square', () => {
    for (const count of [200, 400]) {
      const doc = loops(count)
      const asked = vi.spyOn(Set.prototype, 'has')
      const ids = idsOf(renderSvg(doc).svg)
      const times = asked.mock.calls.length
      asked.mockRestore()
      expect(ids.filter((id) => id.startsWith('connector-')), String(count)).toEqual(Array.from({ length: count }, (_, at) => (at === 0 ? 'connector-tests-to-tests' : `connector-tests-to-tests-${at + 1}`)))
      expect(ids.filter((id) => id.startsWith('sign-')), String(count)).toEqual(Array.from({ length: count }, (_, at) => (at === 0 ? 'sign-tests-to-tests' : `sign-tests-to-tests-${at + 1}`)))
      // Two names for each loop (its connector, its sign), each asked for once or twice; the rest of the export asks none by the loop.
      expect(times, String(count)).toBeLessThan(10 * count)
    }
  })
})
