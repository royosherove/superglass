import { describe, expect, it } from 'vitest'
import { MAKER_SHAPES as MAKER_SHAPES_NAMED } from '../testing/makerPacks'
import { NAMED_AGENTS as NAMED_AGENTS_NAMED } from '../testing/namedAgents'
import { NAMED_SERVICES as NAMED_SERVICES_NAMED } from '../testing/namedServices'
import { conceptById, CONCEPTS } from './defaults'
import { aProductGivesWay, aWholeLabelLeads, MAKER_SHAPES, NAMED_AGENTS, NAMED_SERVICES } from './productShapes'

const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
const PRODUCTS = [...NAMED_SERVICES, ...MAKER_SHAPES, ...NAMED_AGENTS].map(([shape]) => shape)

describe('a shape that names a product gives way until a word of its own is typed whole', () => {
  it('gives way for a word that is not its own, and for the beginning of its own word', () => {
    expect(aProductGivesWay('cloudflare-workers', 'cloudflare')).toBe(true)
    expect(aProductGivesWay('cloudflare-workers', 'worker')).toBe(true)
    expect(aProductGivesWay('hermes-agent', 'agent')).toBe(true)
    expect(aProductGivesWay('github-issues', 'github')).toBe(true)
  })

  it('does not give way for its own word typed whole', () => {
    expect(aProductGivesWay('cloudflare-workers', 'workers')).toBe(false)
    expect(aProductGivesWay('hermes-agent', 'hermes')).toBe(false)
    expect(aProductGivesWay('github-issues', 'issues')).toBe(false)
  })

  it('gives way for every word where it has no word of its own', () => {
    for (const word of ['cloudflare', 'kv', 'cloudflare-kv']) expect(aProductGivesWay('cloudflare-kv', word), word).toBe(true)
  })

  it('a shape that names no product never gives way, whatever word of its own name is typed', () => {
    const products = new Set(PRODUCTS)
    for (const concept of CONCEPTS.filter((each) => !products.has(each.id))) {
      for (const word of [...wordsOf(`${concept.id} ${concept.name} ${concept.label}`), 'workers', 'issues']) expect(aProductGivesWay(concept.id, word), `${concept.id}: ${word}`).toBe(false)
    }
  })
})

describe('a product whose whole label of several words was typed leads before the product that has one of those words as its own', () => {
  const labelOf = (shape: string): string | undefined => conceptById(shape)?.label

  it.each(['cloud cdn', 'CLOUD CDN', 'Cloud  CDN', ' cloud\tcdn '])('says yes for Google Cloud CDN with “%s” typed: “cdn” is Cloudflare CDN’s own word', (typed) => {
    expect(labelOf('gcp-cloud-cdn')).toBe('Cloud CDN')
    expect(aWholeLabelLeads(typed, labelOf)('gcp-cloud-cdn')).toBe(true)
  })

  it.each(['cloud cd', 'cloud cdn x', 'google cloud cdn', 'cdn', 'cloud'])('says no for a typing on the way to the label, or with a word more or a word less: “%s”', (typed) => {
    expect(aWholeLabelLeads(typed, labelOf)('gcp-cloud-cdn')).toBe(false)
  })

  it('says no for a label of one word, though it is typed whole', () => {
    expect(labelOf('cloudflare-cdn')).toBe('CDN')
    expect(aWholeLabelLeads('cdn', labelOf)('cloudflare-cdn')).toBe(false)
    expect(aWholeLabelLeads('cdn', () => 'cdn')('gcp-cloud-cdn')).toBe(false)
  })

  it('says no for a label that holds no word that is another product’s own', () => {
    expect(labelOf('gcp-cloud-dns')).toBe('Cloud DNS')
    expect(aWholeLabelLeads('cloud dns', labelOf)('gcp-cloud-dns')).toBe(false)
  })

  it('says no for a product whose label holds a word of its own and none of another product', () => {
    expect(labelOf('github-issues')).toBe('GitHub Issues')
    expect(aWholeLabelLeads('github issues', labelOf)('github-issues')).toBe(false)
  })

  it('says no for a shape that names no product, whatever its label', () => {
    expect(aWholeLabelLeads('cloud cdn', () => 'Cloud CDN')('a-shape-of-a-copied-pack')).toBe(false)
    expect(aWholeLabelLeads('cloud cdn', () => 'Cloud CDN')('cloud-session')).toBe(false)
  })

  it('over the whole catalogue, says yes for its own label typed whole for Cloudflare Workers AI, Google Cloud CDN and Google Cloud Gemini platform alone', () => {
    expect(CONCEPTS.filter((concept) => aWholeLabelLeads(concept.label, labelOf)(concept.id)).map((concept) => concept.id)).toEqual(['cloudflare-workers-ai', 'gcp-cloud-cdn', 'gcp-vertex-ai'])
  })
})

describe('the tables of the shapes that name a product and the tables that the rows about them read cannot part', () => {
  it.each([
    ['the named services', NAMED_SERVICES, NAMED_SERVICES_NAMED],
    ['the shapes of a cloud maker\'s services', MAKER_SHAPES, MAKER_SHAPES_NAMED],
    ['the named agents', NAMED_AGENTS, NAMED_AGENTS_NAMED],
  ] as const)('%s are the same shapes in both, in the same order', (_which, table, named) => {
    expect(table.map(([shape]) => shape)).toEqual(named.map((shape) => shape.id))
  })

  it('each shape stands in the tables once and is a shape of the catalogue', () => {
    expect(PRODUCTS.filter((shape, at) => PRODUCTS.indexOf(shape) !== at)).toEqual([])
    expect(PRODUCTS.filter((shape) => conceptById(shape) === undefined)).toEqual([])
  })
})
