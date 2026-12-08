import { describe, expect, it } from 'vitest'
import { RULES } from './rules'
import { SHIPPED_RULE_TITLES } from './shipped'

describe('the rules the app ships, by code and short name', () => {
  it('are the rules of RULES, in its order', () => {
    expect(Object.keys(SHIPPED_RULE_TITLES)).toEqual(RULES.map((rule) => rule.code))
  })
})
