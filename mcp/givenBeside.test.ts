import { describe, expect, it } from 'vitest'
import { givenBeside } from './viewTools'

/*
 * Which argument of a call was given beside those that may stand together: made-up records, no server.
 * The tool set_view asks it in each of its arms where an argument goes alone (./windowByTool.test.ts walks them).
 */

describe('what was given beside the arguments that stand together', () => {
  it('is nothing where nothing was given', () => {
    expect(givenBeside({}, ['berth'])).toBeUndefined()
    expect(givenBeside({}, [])).toBeUndefined()
  })

  it('is nothing where only arguments that stand together were given, one of them or all', () => {
    expect(givenBeside({ berth: 4 }, ['berth', 'tide'])).toBeUndefined()
    expect(givenBeside({ tide: 'high', berth: 4 }, ['berth', 'tide'])).toBeUndefined()
  })

  it('passes over an argument that is undefined', () => {
    expect(givenBeside({ berth: 4, crane: undefined }, ['berth'])).toBeUndefined()
    expect(givenBeside({ crane: undefined, pilot: 'Ada', berth: 4 }, ['berth'])).toBe('pilot')
  })

  it.each([[false], [0], [''], [[]], [null]])('counts %j as given', (value) => {
    expect(givenBeside({ berth: 4, crane: value }, ['berth'])).toBe('crane')
  })

  it('is the first of two in the order of the record, whatever the order of those that stand together', () => {
    expect(givenBeside({ berth: 4, crane: 'east', pilot: 'Ada' }, ['berth'])).toBe('crane')
    expect(givenBeside({ pilot: 'Ada', berth: 4, crane: 'east' }, ['tide', 'berth'])).toBe('pilot')
  })
})
