import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { conceptById } from './defaults'
import { linkOf } from './explanationRead'
import { MAKERS_PAGE, productFacts, productIds } from './productFacts'

/** The named products that the page of a pack says more of than a hint: two sentences and the address of the maker's own page. No row asks the network. */
const PRODUCTS = productIds().map((id) => ({ id, ...productFacts(id)! }))

describe('what the app says of a shape that is a named product', () => {
  it.each(PRODUCTS)('the address of the maker\'s page of $id begins https://, is one that an explanation may link to, and is written as the app reads it: its host alone, no name before it and no question after it', ({ page }) => {
    expect(page.startsWith('https://')).toBe(true)
    expect(linkOf(page)).toEqual({ href: page, host: /^https:\/\/([a-z0-9.-]+)\//.exec(page)?.[1] })
    expect(page).not.toMatch(/[@?#]/)
  })

  it.each(PRODUCTS)('what $id is, is said in two sentences on one line', ({ is }) => {
    expect(is).toMatch(/^[A-Z][^\n]*\.$/)
    expect(is.split(/\. (?=[A-Z])/)).toHaveLength(2)
  })

  it.each(PRODUCTS)('$id is a shape of the catalogue, and what is said of it begins with the name of that shape', ({ id, is }) => {
    expect(is.startsWith(`${conceptById(id)?.name} is `)).toBe(true)
  })

  it('names the link to a maker\'s page once: the page of the Agents pack prints those words before the address of OpenClaw', () => {
    const page = readFileSync(new URL('../../builtin/agents/README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')

    expect(MAKERS_PAGE).toBe('Its maker\'s page')
    expect(page).toContain(`${MAKERS_PAGE}: ${productFacts('openclaw')?.page}`)
  })

  it('says nothing of a shape that is no named product, nor of a word that every object knows', () => {
    expect(productFacts('always-on-agent')).toBeUndefined()
    expect(productFacts('constructor')).toBeUndefined()
  })
})
