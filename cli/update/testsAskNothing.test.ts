import { expect, it } from 'vitest'
import { variableValue } from '../../src/api/variables.mjs'

it('a run of these tests has the check for a newer version switched off', () => {
  expect(variableValue(process.env, 'NO_UPDATE_CHECK')).toBe('1')
})
