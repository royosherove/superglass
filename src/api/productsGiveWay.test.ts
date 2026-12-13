import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAKER_SHAPES } from '../testing/makerPacks'
import { NAMED_AGENTS } from '../testing/namedAgents'
import { NAMED_SERVICES } from '../testing/namedServices'
import { findConcepts } from './catalogue'

const found = (words: string): string[] => findConcepts(words).map((concept) => concept.id)
/** Whether a search lists `first` before `second`: both must be listed. */
const before = (words: string, first: string, second: string): boolean => {
  const ids = found(words)
  return ids.includes(first) && ids.includes(second) && ids.indexOf(first) < ids.indexOf(second)
}

describe('a search lists a general shape before a shape that names a product where both match the words equally well', () => {
  it('"tasks": the task board leads, and the work queue stands before GitHub Issues', () => {
    expect(found('tasks')[0]).toBe('task-board')
    expect(before('tasks', 'work-queue', 'github-issues')).toBe(true)
  })

  it('"openc": OpenCode, then OpenClaw', () => {
    expect(found('openc').slice(0, 2)).toEqual(['opencode', 'openclaw'])
  })

  it('"da": Database stands before Datadog', () => {
    expect(before('da', 'database', 'datadog')).toBe(true)
  })

  it('a product that matches better than a general shape stays before it', () => {
    expect(before('github issues', 'github-issues', 'task-item')).toBe(true)
  })

  it('two products that both give way keep the order of the catalogue', () => {
    expect(before('cloudflare', 'cloudflare-workers', 'cloudflare-pages')).toBe(true)
  })
})

describe('a word of its own, typed whole, keeps a product where it stood', () => {
  it.each([
    ['openclaw', 'openclaw'],
    ['hermes', 'hermes-agent'],
    ['workers', 'cloudflare-workers'],
    ['issues', 'github-issues'],
    ['platform', 'claude-platform'],
  ])('"%s" lists %s first', (word, product) => {
    expect(found(word)[0]).toBe(product)
  })

  it('a product whose own word was typed stands before one that gives way', () => {
    expect(before('cdn dns', 'cloudflare-cdn', 'cloudflare-dns')).toBe(true)
  })

  it('"cloud cdn", the whole label of Google Cloud CDN, lists it first and Cloudflare CDN second, though "cdn" is Cloudflare CDN\'s own word', () => {
    for (const typed of ['cloud cdn', 'Cloud CDN', ' CLOUD  cdn ']) expect(found(typed).slice(0, 2), typed).toEqual(['gcp-cloud-cdn', 'cloudflare-cdn'])
    expect(found('cdn').slice(0, 2)).toEqual(['cloudflare-cdn', 'gcp-cloud-cdn'])
    expect(found('cloud cd').slice(0, 2)).toEqual(['cloudflare-cdn', 'gcp-cloud-cdn'])
  })

  it.each([...NAMED_SERVICES, ...MAKER_SHAPES, ...NAMED_AGENTS])('the whole name of $name and its id list it first', ({ id, name }) => {
    expect(found(name)[0]).toBe(id)
    expect(found(id)[0]).toBe(id)
  })
})

describe('a product that comes to the catalogue later takes no word from the shapes that are there', () => {
  /** A made-up product at the head of the catalogue: its name begins with the own word of Hermes Agent and holds a word of Claude Code. It has no word of its own. */
  const MADE_UP = 'hermes-claude-bridge'

  afterEach(() => {
    vi.doUnmock('../model/defaults')
    vi.doUnmock('../model/productShapes')
    vi.resetModules()
  })

  it('"hermes" still lists Hermes Agent first and "claude" Claude Code, with the new product behind them', async () => {
    vi.resetModules()
    vi.doMock('../model/defaults', async (importOriginal) => {
      const real = await importOriginal<typeof import('../model/defaults')>()
      return { ...real, CONCEPTS: [{ ...real.conceptById('always-on-agent')!, id: MADE_UP, name: 'Hermes Claude Bridge', label: 'Hermes Claude Bridge' }, ...real.CONCEPTS] }
    })
    vi.doMock('../model/productShapes', async (importOriginal) => {
      const real = await importOriginal<typeof import('../model/productShapes')>()
      return { ...real, aProductGivesWay: (shape: string, word: string) => shape === MADE_UP || real.aProductGivesWay(shape, word) }
    })
    const withIt = await import('./catalogue')
    const listed = (words: string): string[] => withIt.findConcepts(words).map((concept) => concept.id)
    expect(listed('hermes').slice(0, 2)).toEqual(['hermes-agent', MADE_UP])
    expect(listed('claude').slice(0, 3)).toEqual(['claude-code', 'claude-desktop', MADE_UP])
  })

  it('a product whose whole label is the one word "cdn" takes nothing from Cloudflare CDN, and "cloud cdn" still lists Google Cloud CDN first', async () => {
    const ONE_WORD = 'edge-cdn'
    vi.resetModules()
    vi.doMock('../model/defaults', async (importOriginal) => {
      const real = await importOriginal<typeof import('../model/defaults')>()
      return { ...real, CONCEPTS: [{ ...real.conceptById('cloudflare-cdn')!, id: ONE_WORD, name: 'Edge CDN', label: 'CDN' }, ...real.CONCEPTS] }
    })
    vi.doMock('../model/productShapes', async (importOriginal) => {
      const real = await importOriginal<typeof import('../model/productShapes')>()
      return { ...real, aProductGivesWay: (shape: string, word: string) => shape === ONE_WORD || real.aProductGivesWay(shape, word) }
    })
    const withIt = await import('./catalogue')
    const listed = (words: string): string[] => withIt.findConcepts(words).map((concept) => concept.id)
    expect(listed('cdn').slice(0, 2)).toEqual(['cloudflare-cdn', ONE_WORD])
    expect(listed('cloud cdn').slice(0, 2)).toEqual(['gcp-cloud-cdn', 'cloudflare-cdn'])
  })
})
