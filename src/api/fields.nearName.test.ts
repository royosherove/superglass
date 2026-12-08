import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { LIMITS } from '../model/validate'
import { closest, didYouMean, distance } from './fields'
import { applyOps, OP_NAMES } from './ops'

/**
 * A refusal offers the names nearest to what was written. Two texts are at least as far apart as their lengths
 * differ, so a name is measured only where its length is within reach of the text's: no near name is lost by
 * that, and a text of any length costs no measure where no name is that long. Held by the work that is done
 * (the pairs of units that the measure compares), not by the time it takes.
 */

/** A megabyte of honest letters: it holds the labels "add" and "Shape" many times. */
const MEGABYTE = 'addShape '.repeat(120_000).slice(0, 1_048_576)
/** Names as a refusal offers them: the operations' own, long ones, and one that is longer in lower case. */
const NAMES = [...OP_NAMES, 'ticket-to-production', 'Agent platform 2027 with observability', 'İSTANBUL ORDERS']

/** How many pairs of units the measure compared while `work` ran: it takes the least of three once for each pair. */
function pairsMeasured(work: () => void): number {
  const least = Math.min
  let pairs = 0
  Math.min = (...values: number[]) => {
    if (values.length === 3) pairs++
    return least(...values)
  }
  try {
    work()
  } finally {
    Math.min = least
  }
  return pairs
}

/** The rule with every name measured: those within a third of the text's length in edits (two at the least), nearest first. */
function nearByMeasuringAll(written: string, names: readonly string[]): string[] {
  const allowed = Math.max(2, Math.floor(written.length / 3))
  return names
    .map((name) => ({ name, d: distance(written, name) }))
    .filter((one) => one.d <= allowed)
    .sort((a, b) => a.d - b.d)
    .slice(0, 3)
    .map((one) => one.name)
}

/** A name with slips of one and of two letters at every place, cut short at every length, and made longer by up to its own length. */
function slipsOf(name: string): string[] {
  const one = Array.from({ length: name.length }, (_, at) => [`${name.slice(0, at)}${name.slice(at + 1)}`, `${name.slice(0, at)}x${name.slice(at + 1)}`, `${name.slice(0, at)}${name[at]}${name.slice(at)}`]).flat()
  const two = one.map((slip) => `q${slip.slice(1)}`)
  const shorter = Array.from({ length: name.length }, (_, length) => name.slice(0, length + 1))
  const longer = Array.from({ length: name.length + 3 }, (_, more) => `${name}${'z'.repeat(more + 1)}`)
  return [...one, ...two, ...shorter, ...longer]
}

describe('the near names that a refusal offers', () => {
  it('are those that measuring every name finds, for slips of one and two letters and for texts of every length up to twice a name', () => {
    const written = NAMES.flatMap(slipsOf)
    expect(written.length).toBeGreaterThan(3000)
    expect(written.filter((text) => closest(text, NAMES).length > 0).length).toBeGreaterThan(1500)
    expect(written.filter((text) => JSON.stringify(closest(text, NAMES)) !== JSON.stringify(nearByMeasuringAll(text, NAMES)))).toEqual([])
  })

  it('are offered for a slip of a name as before', () => {
    expect(didYouMean('adShape', NAMES)).toBe(' Did you mean "addShape"?')
    expect(didYouMean('istanbul order', NAMES)).toBe(' Did you mean "İSTANBUL ORDERS"?')
  })

  it('cost a measure only of the names whose length is within reach', () => {
    expect(pairsMeasured(() => distance('adShape', 'addShape'))).toBe(7 * 8)
    expect(pairsMeasured(() => closest('adShape', ['addShape', 'n'.repeat(40)]))).toBe(7 * 8)
  })

  it('cost no measure for a megabyte', () => {
    expect(pairsMeasured(() => expect(closest(MEGABYTE, NAMES)).toEqual([]))).toBe(0)
    expect(pairsMeasured(() => expect(didYouMean(MEGABYTE, NAMES)).toBe(''))).toBe(0)
  })
})

describe('a megabyte at a field of an operation', () => {
  const ground = applyOps(createDocument('Ground'), [
    { op: 'addShape', concept: 'service', label: 'add' },
    { op: 'addShape', concept: 'service', label: 'Shape' },
    { op: 'connect', from: 'n1', to: 'n2' },
  ]).doc

  /** What an operation is refused with; nothing where it is taken. */
  function refusal(op: Record<string, unknown>): string {
    try {
      applyOps(ground, [op])
      return ''
    } catch (error) {
      return (error as Error).message
    }
  }

  it('is measured against no name, whatever the operation and the field', () => {
    const measured: string[] = []
    let tried = 0
    for (const op of OP_NAMES) {
      // The fields of an operation, as the refusal of a field that it does not take lists them.
      for (const field of new Set(refusal({ op, noSuchField: 1 }).match(/[A-Za-z]+/g) ?? [])) {
        tried++
        const pairs = pairsMeasured(() => void refusal({ op, [field]: MEGABYTE }))
        if (pairs >= MEGABYTE.length) measured.push(`${op}.${field}: ${pairs} pairs`)
      }
    }
    expect(tried).toBeGreaterThan(300)
    expect(measured).toEqual([])
  }, 120_000)

  it('a shape named by a text that holds two labels is offered both, nearest first, while the text is as long as a label may be', () => {
    const from = (text: string): string => refusal({ op: 'connect', from: text, to: 'n2' })
    expect(from('an add Shape and more')).toMatch(/Did you mean .*Shape.* or .*add.*\?/)
    expect(pairsMeasured(() => void from(MEGABYTE.slice(0, LIMITS.label)))).toBeGreaterThan(LIMITS.label)
    expect(pairsMeasured(() => void from(MEGABYTE.slice(0, LIMITS.label + 1)))).toBe(0)
  })
})
