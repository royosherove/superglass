import { describe, expect, it } from 'vitest'
import { bakery } from './testing/bakeryOfParts'
import { applyOps } from './ops'

/** A field sent beside the object that takes it, or inside a neighbour of its place: the refusal names the place first. */
const refusal = (operation: { op: string } & Record<string, unknown>): string => {
  try {
    applyOps(bakery(), [operation])
    return 'NOT REFUSED'
  } catch (error) {
    return (error as Error).message
  }
}

describe('a field at another place than its own', () => {
  it.each([
    ['facts', [{ name: 'Baker', value: 'Ada' }]],
    ['takes', '10 min'],
    ['by', 'person'],
  ])('addShape with "%s" beside its label is told that it stands in "factory"', (field, value) => {
    const said = refusal({ op: 'addShape', label: 'Oven', [field]: value })
    expect(said).toContain(`unknown field "${field}". Did you mean "factory.${field}"?`)
    expect(said).not.toContain('Did you mean "parts"')
  })

  it('names of two objects that have such a field the one that takes what was sent', () => {
    expect(refusal({ op: 'addShape', label: 'Oven', role: 'work' })).toContain('unknown field "role". Did you mean "factory.role"?')
    expect(refusal({ op: 'updateShape', shape: 'oven', fill: '#aa3300' })).toContain('Did you mean "style.fill"?')
  })

  it('says of a field of the operation that was sent inside an object where it stands', () => {
    expect(refusal({ op: 'addShape', style: { fill: '#aa3300', label: 'Oven' } })).toContain('unknown field "style.label". Did you mean "label" beside "style"')
  })

  it('shows what to write, and with it written so the operation is taken', () => {
    expect(refusal({ op: 'addShape', label: 'Oven', takes: 600 })).toContain('Write "factory": { "takes": … }')
    expect(refusal({ op: 'addShape', label: 'Oven', factory: { takes: 600 } })).toBe('NOT REFUSED')
  })

  it('reads an object that is refused a few times and no more', () => {
    let read = 0
    const factory = {
      get dash() {
        read++
        return 'work'
      },
    }
    expect(refusal({ op: 'updateWhere', connectors: {}, set: { factory } })).toContain('unknown field "set.factory.dash"')
    expect(read).toBeLessThan(20)
  })

  it('still guesses at a name that no object has', () => {
    expect(refusal({ op: 'addShape', labl: 'Oven' })).toContain('Did you mean "label"?')
  })
})
