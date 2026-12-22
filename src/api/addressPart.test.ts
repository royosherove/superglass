import { describe, expect, it } from 'vitest'
import blueprintGrammar from '../extend/icons/examples/blueprint-grammar.superglass-ext.json'
import costs from '../extend/view/examples/costs.superglass-ext.json'
import { SAMPLES } from '../samples'
import { partOfAddress } from './addressPart'

describe('a name as a part of an address', () => {
  it('is coded so that it stays one part', () => {
    expect(partOfAddress('checkout-flow')).toBe('checkout-flow')
    expect(partOfAddress('a/b c')).toBe('a%2Fb%20c')
    expect(partOfAddress('%2e')).toBe('%252e')
    expect(partOfAddress('. ')).toBe('.%20')
    expect(partOfAddress('.env')).toBe('.env')
  })

  it('every id of the examples that come with the app, of the example extensions and of the ids that the app makes is its own part', () => {
    const ids = [...SAMPLES.map((sample) => sample.id), costs.id, blueprintGrammar.id, 'checkout-flow', 'diagram-2', 'a', '7', 'v1.2-notes', 'x-costs', 'a_b']
    expect(ids.length).toBeGreaterThan(50)
    for (const id of ids) expect(partOfAddress(id), id).toBe(id)
  })

  it.each([[''], ['.'], ['..'], ['...'], ['.'.repeat(40)]])('%j is no part', (name) => {
    expect(partOfAddress(name)).toBeUndefined()
  })

  it('a part that it makes is read back as the same part by a parser of addresses', () => {
    for (const name of ['a', '.a', 'a.', '. ', ' .', '%2e', '%2E%2e', '.%2e', '…', '\\', '/', '?', '#']) {
      const part = partOfAddress(name)
      expect(new URL(`http://localhost/api/diagrams/${part}/ops`).pathname, name).toBe(`/api/diagrams/${part}/ops`)
    }
  })
})
