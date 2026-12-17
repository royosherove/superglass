import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { applyOps } from './ops'

// Every label that a batch makes plain, to hold it against another, is watched; the plain form itself is the real one.
const plain = vi.hoisted(() => ({ made: 0 }))
vi.mock('../model/shapeFilter', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/shapeFilter')>()
  const nameKey: typeof real.nameKey = (text) => {
    plain.made++
    return real.nameKey(text)
  }
  return { ...real, nameKey }
})

const at = (place: number) => ({ x: (place % 64) * 220, z: Math.floor(place / 64) * 140 })
const adds = (count: number, from = 0): Array<Record<string, unknown>> => Array.from({ length: count }, (_, place) => ({ op: 'addShape', id: `s${from + place}`, label: `Step ${from + place}`, position: at(from + place) }))

/** Of each warning of a shape of the same label: the shape that had the label, and the two ids that the warning tells to use. */
const twins = (warnings: string[]): string[][] => warnings.map((warning) => /already exists \(([\w.:-]+)\).*\(([\w.:-]+), ([\w.:-]+)\)\.$/.exec(warning)?.slice(1) ?? [warning])

describe('how a run of addShape looks for a shape of the same label', () => {
  beforeEach(() => {
    plain.made = 0
  })

  it('1,000 addShape in a row make each new label plain once, and ten more on that drawing each label that stands once', () => {
    const { doc, warnings } = applyOps(createDocument('Empty'), adds(1_000))
    expect(plain.made).toBe(1_000)
    expect(warnings).toEqual([])
    plain.made = 0
    applyOps(doc, adds(10, 1_000))
    expect(plain.made).toBe(1_010)
  })

  it('a new shape is held against the first shape of its label, written in any case and with any spaces, in its own diagram alone', () => {
    const { warnings } = applyOps(createDocument('Twins'), [
      { op: 'addShape', id: 'a1', label: 'Alpha' },
      { op: 'addShape', id: 'a2', label: '  ALPHA ' },
      { op: 'addShape', id: 'a3', label: 'al  pha' },
      { op: 'addShape', id: 'a4', label: 'alpha' },
      { op: 'addShape', id: 'holder', label: 'Holder' },
      { op: 'createSubDiagram', shape: 'holder', name: 'Inside' },
      { op: 'addShape', id: 'i1', label: 'Alpha', diagram: 'Inside' },
      { op: 'addShape', id: 'b1', label: 'Beta' },
      { op: 'addShape', id: 'i2', label: 'alpha', diagram: 'Inside' },
      { op: 'addShape', id: 'b2', label: 'beta' },
    ])
    expect(twins(warnings)).toEqual([
      ['a1', 'a1', 'a2'],
      ['a1', 'a1', 'a4'],
      ['i1', 'i1', 'i2'],
      ['b1', 'b1', 'b2'],
    ])
  })

  it('a label that another operation changed or took since is held against no more, and the label it became is', () => {
    const first = { op: 'addShape', id: 'a', label: 'A' }
    expect(applyOps(createDocument('Changed'), [first, { op: 'updateShape', shape: 'a', label: 'B' }, { op: 'addShape', id: 'a2', label: 'A' }]).warnings).toEqual([])
    expect(applyOps(createDocument('Taken'), [first, { op: 'removeShape', shape: 'a' }, { op: 'addShape', id: 'a2', label: 'A' }]).warnings).toEqual([])
    expect(twins(applyOps(createDocument('Became'), [first, { op: 'updateShape', shape: 'a', label: 'B' }, { op: 'addShape', id: 'b', label: 'b' }]).warnings)).toEqual([['a', 'a', 'b']])
  })

  it('shapes with no label, or with spaces alone, are held against nothing', () => {
    const { warnings } = applyOps(createDocument('Bare'), [{ op: 'addShape', label: '' }, { op: 'addShape', label: '   ' }, { op: 'addShape', label: '' }, { op: 'addShape', label: '   ' }])
    expect(warnings.filter((warning) => warning.includes('already exists'))).toEqual([])
  })
})
