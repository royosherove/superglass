import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, packArtwork, registerShapeTheme } from '../../art'
import { registerPackPictures, shapeThemes } from '../../art/registry'
import ROBOT from '../../art/testing/robot.svg?raw'
import { matchQuery } from '../../commands/fuzzy'
import { CONCEPT_GROUPS, conceptById, CONCEPTS, KINDS, layCopiedConcepts } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { MAKER_SHAPES } from '../../testing/makerPacks'
import { NAMED_AGENTS } from '../../testing/namedAgents'
import { NAMED_SERVICES } from '../../testing/namedServices'
import { awsForLibrary, searchWithAws } from './aws'
import {
  beginsAWord,
  everydayWords,
  gridColumn,
  gridRowStep,
  groupedEntries,
  groupsOf,
  hasArtwork,
  laidLast,
  libraryEntries,
  litByKey,
  RECENT_SECTION,
  recentEntries,
  searchLibrary,
  sectionAt,
  sectionIndex,
  sectionInView,
  sections,
  sectionStart,
  stepIndex,
  withInstalled,
  withLast,
} from './library'
import type { KeyWalk, LibraryEntry } from './library'
import { packGroups } from './packGroups'

/**
 * How the search behaves is tested on a small catalogue of its own, so that adding concepts to the real
 * one never breaks a test here. What must hold for ANY catalogue is checked on the real one further down.
 */
const FIXTURE: ConceptSpec[] = [
  { id: 'step', name: 'Step', group: 'Flow', kind: 'roundedBox', label: 'Step', hint: 'A step in a flow', style: { fill: '#ffffff' } },
  { id: 'human-step', name: 'Human step', group: 'Flow', kind: 'roundedBox', label: 'Person does', hint: 'Work done by a person' },
  { id: 'system-step', name: 'System step', group: 'Flow', kind: 'roundedBox', label: 'System', hint: 'An artefact or system of record' },
  { id: 'automation', name: 'Automation', group: 'Flow', kind: 'roundedBox', label: 'Pipeline', hint: 'An automated stage such as CI or a deploy pipeline' },
  { id: 'agent', name: 'AI agent', group: 'Flow', kind: 'cloud', label: 'Agent', hint: 'An AI agent doing the work' },
  { id: 'person', name: 'Person', group: 'Flow', kind: 'person', label: 'person', hint: 'A person involved in a step' },
  { id: 'user', name: 'User', group: 'Architecture', kind: 'actor', label: 'User', hint: 'Someone using the system' },
  { id: 'gateway', name: 'API gateway', group: 'Architecture', kind: 'hexagon', label: 'API gateway', hint: 'The front door for requests' },
  { id: 'service', name: 'Service', group: 'Architecture', kind: 'roundedBox', label: 'Service', hint: 'A deployable service' },
  { id: 'function', name: 'Function', group: 'Architecture', kind: 'roundedBox', label: 'Function', hint: 'A small serverless function' },
  { id: 'database', name: 'Database', group: 'Architecture', kind: 'cylinder', label: 'Database', hint: 'A database', style: { fill: '#3d6dff' } },
  { id: 'cache', name: 'Cache', group: 'Architecture', kind: 'cylinder', label: 'Cache', hint: 'An in-memory cache' },
  { id: 'queue', name: 'Queue', group: 'Architecture', kind: 'pipe', label: 'Queue', hint: 'A queue, topic or event stream' },
  { id: 'storage', name: 'Storage', group: 'Architecture', kind: 'box', label: 'Storage', hint: 'Object or file storage' },
  { id: 'model', name: 'AI model', group: 'Architecture', kind: 'cloud', label: 'Model', hint: 'A hosted AI model' },
  { id: 'external', name: 'External system', group: 'Architecture', kind: 'cloud', label: 'External system', hint: 'Something outside your control' },
  { id: 'boundary', name: 'Boundary', group: 'Architecture', kind: 'zone', label: 'Boundary', hint: 'A network, account, team or bounded context' },
]

const fixture = libraryEntries(FIXTURE)

function names(query: string): string[] {
  return searchLibrary(fixture, query).entries.map((e) => e.name)
}

function bestName(query: string): string | undefined {
  const result = searchLibrary(fixture, query)
  return result.entries[result.best]?.name
}

describe('libraryEntries', () => {
  it('lists every concept once, each group together and in catalogue order', () => {
    expect(fixture.map((e) => e.id)).toEqual(FIXTURE.map((c) => c.id))
  })

  it('puts the groups in library order whatever order the catalogue has them in', () => {
    const shuffled = [...FIXTURE].reverse()
    const groups = libraryEntries(shuffled).map((e) => e.group)
    expect([...new Set(groups)]).toEqual(['Flow', 'Architecture'])
    const order = CONCEPT_GROUPS as readonly string[]
    expect(groups).toEqual([...groups].sort((a, b) => order.indexOf(a) - order.indexOf(b)))
  })

  it('resolves the colour a dropped shape will have', () => {
    const byId = Object.fromEntries(fixture.map((e) => [e.id, e]))
    expect(byId.database.fill).toBe('#3d6dff')
    // no fill of its own: falls back to the shape kind's default
    expect(byId.person.fill).toBe(KINDS.person.style.fill)
    expect(byId.boundary.fill).toBe(KINDS.zone.style.fill)
  })

  it('still shows concepts from a group it does not know, after the known ones', () => {
    const extra = { ...FIXTURE[0], id: 'x', name: 'Extra', group: 'Other' } as unknown as ConceptSpec
    const list = libraryEntries([extra, ...FIXTURE])
    expect(list).toHaveLength(FIXTURE.length + 1)
    expect(list[list.length - 1].id).toBe('x')
    expect(groupsOf(list)).toEqual(['Flow', 'Architecture', 'Other'])
  })
})

describe('a term that begins a word of a text', () => {
  /** The words of a text, cut at whatever is no letter from a to z and no digit. */
  const cut = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  const ACCENT = String.fromCodePoint(0xe9)
  const MARK_OVER_A_LETTER = String.fromCodePoint(0x301)
  /** Its small form is two characters long, so every place after it moves by one. */
  const GROWS = String.fromCodePoint(0x130)
  const STRANGE = ['', ' - ', '--a1//b2..C3', `caf${ACCENT}bar ${ACCENT}clair`, `re${MARK_OVER_A_LETTER}sume${MARK_OVER_A_LETTER}s`, `${GROWS}zmir${GROWS}n ${GROWS}${GROWS}stanbul`, 'banana ananas nana']

  it('is found as in the words that the text is cut into, for every beginning and every inside of the words of every name, alias and hint of the Library', () => {
    const said = [...libraryEntries(), ...awsForLibrary()].flatMap((entry) => [entry.name, entry.aliases, entry.hint])
    const faults: string[] = []
    const asked = { begins: 0, inside: 0 }
    for (const text of new Set([...said, ...STRANGE])) {
      const words = cut(text)
      const terms = new Set(words.flatMap((word) => Array.from(word, (_letter, at) => [word.slice(0, at + 1), word.slice(at)]).flat()))
      for (const term of terms) {
        const begins = words.some((word) => word.startsWith(term))
        asked[begins ? 'begins' : 'inside'] += 1
        if (beginsAWord(text, term) !== begins) faults.push(`${term} in ${JSON.stringify(text)}`)
      }
    }
    expect(faults).toEqual([])
    expect(asked.begins).toBeGreaterThan(10_000)
    expect(asked.inside).toBeGreaterThan(10_000)
  })
})

describe('groups', () => {
  it('lists the groups that have entries, in order', () => {
    expect(groupsOf(fixture)).toEqual(['Flow', 'Architecture'])
    expect(groupsOf(searchLibrary(fixture, 'kafka').entries)).toEqual(['Architecture'])
    expect(groupsOf([])).toEqual([])
  })

})

describe('searchLibrary', () => {
  it('returns everything for an empty query and highlights the first row', () => {
    expect(searchLibrary(fixture, '').entries).toHaveLength(fixture.length)
    expect(searchLibrary(fixture, '   ').entries).toHaveLength(fixture.length)
    expect(searchLibrary(fixture, '').best).toBe(0)
  })

  it('reports no best row for an empty library', () => {
    expect(searchLibrary([], '')).toEqual({ entries: [], best: -1 })
  })

  it('finds a concept by the start of its name, whatever the case', () => {
    expect(names('data')).toEqual(['Database'])
    expect(names('DATA')).toEqual(['Database'])
    expect(names('que')).toEqual(['Queue'])
  })

  it('finds a concept by a later word of its name', () => {
    expect(names('gateway')).toEqual(['API gateway'])
    expect(names('model')).toEqual(['AI model'])
  })

  it('finds a concept by the words people use for it', () => {
    expect(names('db')).toEqual(['Database'])
    expect(names('kafka')).toEqual(['Queue'])
    expect(names('lambda')).toEqual(['Function'])
    expect(names('redis')).toEqual(['Cache'])
    expect(names('s3')).toEqual(['Storage'])
    expect(names('vpc')).toEqual(['Boundary'])
  })

  it('finds a concept by its shape and by its starting label', () => {
    expect(names('cloud')).toEqual(['AI agent', 'AI model', 'External system'])
    expect(names('cylinder')).toEqual(['Database', 'Cache'])
    expect(names('pipeline')).toEqual(['Automation'])
  })

  it('finds a concept by a word of its hint', () => {
    expect(names('outside')).toEqual(['External system'])
  })

  it('finds a whole section by its name', () => {
    expect(names('flow')).toEqual(['Step', 'Human step', 'System step', 'Automation', 'AI agent', 'Person'])
    expect(names('architecture').length).toBe(11)
    // every word still has to fit: the section narrows what the other word finds
    expect(names('architecture cloud')).toEqual(['AI model', 'External system'])
  })

  it('ranks a section match behind a match on the concept itself', () => {
    const list = libraryEntries([
      { ...FIXTURE[0], id: 'a', name: 'Alpha', group: 'Tests' as never, label: 'Alpha', hint: 'First' },
      { ...FIXTURE[0], id: 'b', name: 'Beta', group: 'Tests' as never, label: 'Beta', hint: 'Runs the tests' },
      { ...FIXTURE[0], id: 'c', name: 'Tests of everything', group: 'Tests' as never, label: 'Gamma', hint: 'Third' },
    ])
    const result = searchLibrary(list, 'tests')
    expect(result.entries.map((e) => e.id)).toEqual(['a', 'b', 'c'])
    expect(result.entries[result.best].id).toBe('c')
  })

  it('matches the start of words only, so short queries stay meaningful', () => {
    // "at" is inside "Database" and "Automation", "tabase" inside "Database": mid-word hits would be noise
    expect(names('at')).toEqual([])
    expect(names('tabase')).toEqual([])
  })

  it('needs every word of the query to fit', () => {
    expect(names('ai model')).toEqual(['AI model'])
    expect(names('ai zebra')).toEqual([])
  })

  it('says so when nothing fits', () => {
    expect(searchLibrary(fixture, 'zzz')).toEqual({ entries: [], best: -1 })
  })

  it('keeps catalogue order, so rows only disappear while typing', () => {
    const order = fixture.map((e) => e.name)
    for (const query of ['s', 'st', 'a', 'ai', 'p', 'c']) {
      const found = names(query)
      expect(found, query).toEqual(order.filter((n) => found.includes(n)))
    }
  })

  it('never brings a row back as the query grows', () => {
    for (const typed of ['step', 'system', 'database', 'queue', 'ai model', 'external system', 'api gateway', 'store']) {
      for (let length = 2; length <= typed.length; length++) {
        const shorter = names(typed.slice(0, length - 1))
        const longer = names(typed.slice(0, length))
        expect(longer.every((n) => shorter.includes(n)), `"${typed.slice(0, length)}"`).toBe(true)
      }
    }
  })

  it('highlights the closest match rather than merely the first row', () => {
    // "Human step" (Flow) comes earlier in the list, but "Service" starts with the query
    expect(names('ser')).toContain('Function')
    expect(bestName('ser')).toBe('Service')
    expect(bestName('store')).toBe('Database')
    expect(bestName('user')).toBe('User')
    expect(bestName('s')).toBe('Step')
  })

  it('puts a name typed out in full ahead of longer names that start with it', () => {
    const list = libraryEntries([
      { ...FIXTURE[0], id: 'step-function', name: 'Step function' },
      { ...FIXTURE[0], id: 'step', name: 'Step' },
    ])
    const result = searchLibrary(list, 'step')
    expect(result.entries.map((e) => e.id)).toEqual(['step-function', 'step'])
    expect(result.entries[result.best].id).toBe('step')
  })

  describe('when a shape and a region are named for what was typed', () => {
    const region = { ...FIXTURE[0], id: 'agent-runtime', name: 'Agent runtime', label: 'Agent runtime', kind: 'zone' } as ConceptSpec
    const shape = { ...FIXTURE[0], id: 'agent-loop', name: 'Agent loop', label: 'Agent loop' } as ConceptSpec
    const later = { ...FIXTURE[0], id: 'worker', name: 'Worker agent', label: 'Worker' } as ConceptSpec
    const bestOf = (list: ConceptSpec[], query: string) => {
      const result = searchLibrary(libraryEntries(list, ['Flow']), query)
      return result.entries[result.best]?.id
    }

    it('highlights the shape, though the region stands first: Enter should not drop a boundary', () => {
      expect(bestOf([region, shape], 'agent')).toBe('agent-loop')
      expect(bestOf([region, shape], 'ag')).toBe('agent-loop')
      // The list itself keeps its order: only the highlight moves.
      expect(searchLibrary(libraryEntries([region, shape], ['Flow']), 'agent').entries.map((e) => e.id)).toEqual([
        'agent-runtime',
        'agent-loop',
      ])
    })

    it('still highlights the region when nothing else is named for it as well', () => {
      expect(bestOf([region, shape], 'runtime')).toBe('agent-runtime')
      expect(bestOf([region, shape], 'agent runtime')).toBe('agent-runtime')
      // A name that only has the word further on fits less well than a region that starts with it.
      expect(bestOf([region, later], 'agent')).toBe('agent-runtime')
      expect(bestOf([region], 'agent')).toBe('agent-runtime')
    })

    it('leaves a region found by another of its words where it stands', () => {
      // Both are found by the shape's name ("zone", "rounded box"), by an everyday word or by the hint: list order.
      const sandbox = { ...FIXTURE[0], id: 'sandbox', name: 'Sandbox', label: 'Sandbox', kind: 'zone', hint: 'Where code runs' } as ConceptSpec
      const computer = { ...FIXTURE[0], id: 'computer', name: 'Cloud computer', label: 'Computer', hint: 'Where code runs too' } as ConceptSpec
      expect(bestOf([sandbox, computer], 'vm')).toBe('sandbox')
      expect(bestOf([sandbox, computer], 'runs')).toBe('sandbox')
      expect(bestOf([sandbox, computer], 'flow')).toBe('sandbox')
    })
  })
})

// A named service, a service of a cloud maker and a named agent: each stands in a category before the general shape.
const PRODUCTS = ['datadog', 'cloudflare-workers', 'hermes-agent']
const product = (id: string, name: string, hint: string, group: ConceptSpec['group'] = 'Agents'): ConceptSpec => ({ ...FIXTURE[0], id, name, label: name, group, hint })
const general = (id: string, name: string, hint: string, group: ConceptSpec['group'] = 'Workflows'): ConceptSpec => ({ ...FIXTURE[0], id, name, label: name, group, hint })
const foundAmong = (list: ConceptSpec[], query: string, groups = ['Agents', 'Workflows']) => searchLibrary(libraryEntries(list, groups), query)
const litAmong = (list: ConceptSpec[], query: string, groups?: string[]) => {
  const result = foundAmong(list, query, groups)
  return result.entries[result.best]?.id
}

describe('searchLibrary, when a name of one word is typed with a space in it', () => {
  const entries = libraryEntries()
  const search = (typed: string) => {
    const found = searchLibrary(entries, typed)
    return { ids: found.entries.map((entry) => entry.id), best: found.entries[found.best]?.id }
  }
  /** Each name of one word of the Library, cut in two at each place that leaves two letters on either side. */
  const APART = entries.flatMap(({ id, name }) => (/^[A-Za-z]{5,}$/.test(name) ? Array.from({ length: name.length - 3 }, (_, at) => ({ id, name, typed: `${name.slice(0, at + 2)} ${name.slice(at + 2)}`.toLowerCase() })) : []))

  it.each([
    ['sales force', 'business-apps-salesforce'],
    ['Hub Spot', 'business-apps-hubspot'],
    ['hub sp', 'business-apps-hubspot'],
  ])('finds the shape and lights it: %s', (typed, id) => {
    expect(search(typed).best).toBe(id)
  })

  it('finds each such name, as the list of commands does', () => {
    expect(APART.length).toBeGreaterThan(100)
    expect(APART.filter(({ typed, name }) => matchQuery(typed, [{ text: name, weight: 1 }]) === null)).toEqual([])
    expect(APART.filter(({ typed, id }) => !search(typed).ids.includes(id))).toEqual([])
  })

  it('gives way to every other match, and finds no name by its words in another order', () => {
    const list = [{ id: 'plain-workflow', name: 'Workflow', group: 'Architecture', kind: 'box', label: 'Order', hint: 'Steps in order' } satisfies ConceptSpec]
    const found = searchLibrary(libraryEntries(list), 'work flow')
    expect(found.entries.map((entry) => entry.id)).toEqual(['plain-workflow'])
    const both = searchLibrary(libraryEntries([...list, { id: 'plain-board', name: 'Board', group: 'Architecture', kind: 'box', label: 'Board', hint: 'The flow of the work' }]), 'work flow')
    expect(both.entries.map((entry) => entry.id)).toEqual(['plain-workflow', 'plain-board'])
    expect(both.entries[both.best].id).toBe('plain-board')
    expect(search('force sales').ids).not.toContain('business-apps-salesforce')
  })
})

describe('searchLibrary, when a name of several words is typed as one', () => {
  const entries = libraryEntries()
  const search = (typed: string) => {
    const found = searchLibrary(entries, typed)
    return { ids: found.entries.map((entry) => entry.id), best: found.entries[found.best]?.id }
  }
  const mill = { id: 'plain-mill', name: 'Flour mill', group: 'Architecture', kind: 'box', label: 'Mill', hint: 'Grinds grain' } satisfies ConceptSpec

  it('finds the shape by its name, whole and begun, from four letters on', () => {
    const list = libraryEntries([mill])
    const finds = (typed: string) => searchLibrary(list, typed).entries.length === 1
    expect(['flourmill', 'flourm', 'grinds flourmill', 'FlourMill'].filter((typed) => !finds(typed))).toEqual([])
    expect(['lourmill', 'flourill', 'flourmillgrinds', 'grindsgrain', 'flourmill zebra'].filter(finds)).toEqual([])
  })

  it('finds each name of two words so, and each label of two words that a shape starts with', () => {
    const said = entries.flatMap(({ id, name }) => [name, conceptById(id)?.label ?? ''].map((text) => ({ id, text }))).filter(({ text }) => /^[a-z]{2,} [a-z]{2,}$/i.test(text))
    expect(said.length).toBeGreaterThan(300)
    expect(said.filter(({ id, text }) => !search(text.replace(' ', '')).ids.includes(id)).map(({ text }) => text)).toEqual([])
    expect(search('agentteam').best).toBe('abstract-agent-team')
    // The whole name leads over a longer one that begins with it.
    expect(search('loadbalancer').best).toBe(entries.find(({ name }) => name === 'Load balancer')?.id)
  })

  it('is lit where it is typed to its end and the others are only called so, and not while it is only begun', () => {
    expect(conceptById('kill-switch')?.name).toBe('Kill switch')
    expect(search('killswitch').best).toBe('kill-switch')
    expect(search('killswitch').ids.length).toBeGreaterThan(1)
    const begun = searchLibrary(entries, 'killswitc')
    expect(begun.entries[begun.best].id).not.toBe('kill-switch')
    expect(begun.bestBy).toBe('also called')
  })

  it('gives way to a match that says the word itself', () => {
    const list = libraryEntries([mill, { id: 'plain-bakery', name: 'Bakery', group: 'Architecture', kind: 'box', label: 'Bakery', hint: 'Beside the flourmill' }])
    const both = searchLibrary(list, 'flourmill')
    expect(both.entries.map((entry) => entry.id)).toEqual(['plain-mill', 'plain-bakery'])
    expect(both.entries[both.best].id).toBe('plain-bakery')
  })
})

describe('searchLibrary, when a shape that names a product is found by a word of its hint', () => {
  const hermes = product('hermes-agent', 'Hermes Agent', 'An agent that takes tasks from a chat')
  const queue = general('a-queue', 'Work queue', 'Where tasks wait')
  const found = foundAmong
  const bestOf = litAmong

  it.each(PRODUCTS)('lights the general shape that its own hint finds, though the product stands in an earlier category (%s)', (id) => {
    const list = [product(id, 'Made product', 'Takes tasks all day'), queue]
    for (const typed of ['t', 'task', 'tasks']) expect(bestOf(list, typed), typed).toBe('a-queue')
    // The product is still found by that word, in its place: only the lit row moves.
    expect(found(list, 'tasks').entries.map((entry) => entry.id)).toEqual([id, 'a-queue'])
  })

  it.each(PRODUCTS)('lights the product for its name, begun or whole, and for a later word of its name (%s)', (id) => {
    const list = [general('a-maker', 'Maker of things', 'Made by hand', 'Agents'), product(id, 'Made product', 'Takes tasks all day', 'Workflows')]
    for (const typed of ['made p', 'made product', 'prod', 'product']) expect(bestOf(list, typed), typed).toBe(id)
  })

  it('lights the product where no other shape is found by its hint', () => {
    expect(bestOf([hermes, general('a-note', 'Note', 'Words on a drawing')], 'chat')).toBe('hermes-agent')
  })

  it('lights the product before a shape that only the name of its section found', () => {
    expect(bestOf([general('a-note', 'Note', 'Words on a drawing', 'Decisions'), product('hermes-agent', 'Hermes Agent', 'Takes decisions', 'Workflows')], 'decisions', ['Decisions', 'Workflows'])).toBe('hermes-agent')
  })

  it('lights the product before a shape that only the name of its pack found, in a list by pack', () => {
    const [note, agent] = libraryEntries([general('a-note', 'Note', 'Words on a drawing'), product('hermes-agent', 'Hermes Agent', 'Takes tasks', 'Workflows')], ['Workflows'])
    const byPack = [{ ...note, under: 'Tasks pack', rank: 0 }, { ...agent, under: 'Other pack', rank: 1 }]
    const result = searchLibrary(byPack, 'tasks')
    expect(result.entries[result.best]?.id).toBe('hermes-agent')
  })

  it('keeps the order of the list among products that their hints find', () => {
    expect(bestOf([hermes, product('nanoclaw', 'NanoClaw', 'Runs tasks on a small computer', 'Workflows')], 'tasks')).toBe('hermes-agent')
  })

  it('gives way for a typing of several words where one of them is only in the product’s hint', () => {
    const openClaw = product('openclaw', 'OpenClaw', 'Works from a chat')
    const openCode = general('a-harness', 'OpenCode', 'A harness for the terminal')
    expect(bestOf([openClaw, openCode], 'open f')).toBe('a-harness')
    // Every word begins both names: the shape that names no product leads.
    expect(bestOf([openClaw, openCode], 'open')).toBe('a-harness')
  })
})

describe('searchLibrary, when a shape that names a product and a shape that names none are both found', () => {
  const openCode = general('a-harness', 'OpenCode', 'A harness for the terminal')

  it.each(PRODUCTS)('lights the general shape for every beginning that both names share, though the product stands in an earlier category (%s)', (id) => {
    const list = [product(id, 'OpenClaw', 'An assistant'), openCode]
    for (const typed of ['o', 'op', 'open', 'openc']) expect(litAmong(list, typed), typed).toBe('a-harness')
    // The product is still found, in its place: only the lit row moves.
    expect(foundAmong(list, 'open').entries.map((entry) => entry.id)).toEqual([id, 'a-harness'])
  })

  it.each(PRODUCTS)('lights the product from the first letter that only its name has (%s)', (id) => {
    const list = [product(id, 'OpenClaw', 'An assistant'), openCode]
    for (const typed of ['opencl', 'opencla']) expect(litAmong(list, typed), typed).toBe(id)
  })

  it.each(PRODUCTS)('lights the product for its whole name, though the name of the general shape begins with it (%s)', (id) => {
    expect(litAmong([product(id, 'Open', 'An assistant'), openCode], 'open')).toBe(id)
  })

  it('lights the general shape for a typing of two words that each begin both names', () => {
    expect(litAmong([product('datadog', 'Data dog', 'Metrics'), general('a-desk', 'Data desk', 'Where data is read')], 'da d')).toBe('a-desk')
  })

  it('lights the general shape that a later word of its name, a label or its hint finds, though the typed letters begin the product’s name', () => {
    const hermes = product('hermes-agent', 'Hermes Agent', 'An agent that remembers')
    expect(litAmong([hermes, general('a-kiro', 'Kiro headless', 'Runs with no window')], 'he')).toBe('a-kiro')
    expect(litAmong([hermes, { ...general('a-relay', 'Relay', 'Passes work on'), label: 'Helper' }], 'he')).toBe('a-relay')
    expect(litAmong([hermes, general('a-gate', 'Approval gate', 'A person approves here')], 'her')).toBe('a-gate')
  })

  it('lights the general shape that a label finds, though a later word of the product’s name begins so', () => {
    const balancing = product('cloudflare-load-balancing', 'Cloudflare Load Balancing', 'Spreads requests across servers')
    const gateway = { ...general('a-gateway', 'API gateway', 'The front door of a service'), label: 'Load balancer' }
    for (const typed of ['load', 'bal', 'load bal']) expect(litAmong([balancing, gateway], typed), typed).toBe('a-gateway')
  })

  it.each([
    ['cloudflare-workers', 'Cloudflare Workers', 'worker', 'workers'],
    ['hermes-agent', 'Hermes Agent', 'herme', 'hermes'],
  ])('lights the product for the word that is its own, typed whole, and the general shape on the way to it (%s)', (id, name, onTheWay, own) => {
    const list = [product(id, name, 'Runs code'), general('a-runtime', 'Agent runtime', 'Starts workers such as Hermes')]
    expect(litAmong(list, onTheWay)).toBe('a-runtime')
    expect(litAmong(list, own)).toBe(id)
  })

  it('lights the product before a shape that only the name of its section found, by its name and by a label too', () => {
    const note = general('a-note', 'Note', 'Words on a drawing', 'Decisions')
    const groups = ['Decisions', 'Workflows']
    expect(litAmong([note, product('hermes-agent', 'Decisions agent', 'Remembers', 'Workflows')], 'decisions', groups)).toBe('hermes-agent')
    expect(litAmong([note, { ...product('hermes-agent', 'Hermes Agent', 'Remembers', 'Workflows'), label: 'Decisions' }], 'decisions', groups)).toBe('hermes-agent')
  })

  it('keeps the order that products have among themselves: a begun name, then a later word of a name, a label, a hint', () => {
    const byHint = product('openclaw', 'OpenClaw', 'Keeps a claim')
    const byLabel = { ...product('nanoclaw', 'NanoClaw', 'Small', 'Workflows'), label: 'Claim' }
    const byALaterWord = product('hermes-agent', 'Hermes claim', 'Remembers', 'Workflows')
    const byItsName = product('instinct', 'Claim desk', 'Texts you', 'Workflows')
    expect(litAmong([byHint, byLabel, byALaterWord, byItsName], 'claim')).toBe('instinct')
    expect(litAmong([byHint, byLabel, byALaterWord], 'claim')).toBe('hermes-agent')
    expect(litAmong([byHint, byLabel], 'claim')).toBe('nanoclaw')
  })

  it('lights the earlier of two products whose names begin alike', () => {
    expect(litAmong([product('openclaw', 'OpenClaw', 'An assistant'), product('nanoclaw', 'OpenClue', 'Another', 'Workflows')], 'opencl')).toBe('openclaw')
  })

  it('lights in a list by pack the row that the list by category lights', () => {
    const [claw, code] = libraryEntries([product('openclaw', 'OpenClaw', 'An assistant'), openCode], ['Agents', 'Workflows'])
    const byPack = [{ ...code, under: 'Harnesses pack', rank: 1 }, { ...claw, under: 'Agents pack', rank: 0 }]
    const lit = (typed: string) => {
      const result = searchLibrary(byPack, typed)
      return result.entries[result.best]?.id
    }
    expect(['open', 'opencl'].map(lit)).toEqual(['a-harness', 'openclaw'])
  })
})

describe('searchLibrary, when a typed word stands whole in a name and elsewhere only in what is said about a shape', () => {
  const real = libraryEntries()
  const litId = (query: string): string | undefined => {
    const result = searchWithAws(real, awsForLibrary(), query)
    return result.entries[result.best]?.id
  }

  it('lights the shape that is named so, also one that leads only where it is named', () => {
    expect(litId('ads')).toBe('business-apps-ads-account')
    expect(litId('payments')).toBe('abstract-payments-billing')
    expect(litId('gpu')).toBe('abstract-gpu-capacity')
    // Another shape of the catalogue held the word in its hint, and a service of AWS begins with it.
    expect(litId('document')).toBe('abstract-document-parsing')
    // Sandbox only says the word in its hint.
    expect(litId('workspace')).toBe('abstract-agent-workspace')
  })

  it('lights it for several words that its name has', () => {
    expect(litId('payments and billing')).toBe('abstract-payments-billing')
    expect(litId('sensitive data')).toBe('abstract-sensitive-data')
  })

  it('lights the first of several such shapes by category, in a list by pack too', () => {
    const byPack = groupedEntries(packGroups())
    for (const typed of ['ads', 'payments', 'stop', 'read']) {
      const result = searchWithAws(byPack, awsForLibrary(), typed)
      expect(result.entries[result.best]?.id, typed).toBe(litId(typed))
    }
  })

  it('leaves the lead where it was for a word that is only begun', () => {
    expect(litId('quer')).toBe('azure-sql-database')
    expect(litId('payment')).toBe('everyday-card-terminal')
  })

  it('leaves the lead with a shape that is called so, by its label or by an everyday word', () => {
    expect(litId('actor')).toBe('user')
    expect(litId('browser')).toBe('client')
    // The plural of the last word of a name: a Tool call is called so.
    expect(litId('calls')).toBe('tool-call')
  })

  it('leaves the lead where the name is that of a product, of a service of AWS or of a resource icon', () => {
    expect(litId('tasks')).toBe('work-queue')
    expect(litId('servers')).toBe('net-load-balancer')
    expect(litId('tables')).toBe('gcp-bigquery')
  })

  it('leaves the lead where no name has each typed word', () => {
    expect(litId('support tickets')).toBe('abstract-intake-customer-voice')
  })
})

describe('sections', () => {
  it('groups rows and numbers them in flat order', () => {
    const result = sections(fixture)
    expect(result.map((s) => s.group)).toEqual(['Flow', 'Architecture'])
    expect(result.flatMap((s) => s.rows.map((r) => r.index))).toEqual(fixture.map((_, i) => i))
    expect(result[1].rows[0].index).toBe(result[0].rows.length)
  })

  it('drops groups that have no matches', () => {
    expect(sections(searchLibrary(fixture, 'kafka').entries).map((s) => s.group)).toEqual(['Architecture'])
    expect(sections([])).toEqual([])
  })
})

describe('recently used', () => {
  it('lists the entries behind the remembered ids, latest first, skipping what is gone', () => {
    expect(recentEntries(fixture, ['queue', 'gone', 'step']).map((e) => e.id)).toEqual(['queue', 'step'])
    expect(recentEntries(fixture, [])).toEqual([])
  })

  it('puts them in a section of their own at the top and numbers every row in list order', () => {
    const recent = recentEntries(fixture, ['queue', 'step'])
    const result = sections(fixture, recent)
    expect(result.map((s) => s.group)).toEqual([RECENT_SECTION, 'Flow', 'Architecture'])
    expect(result[0].rows.map((r) => r.entry.id)).toEqual(['queue', 'step'])
    expect(result.flatMap((s) => s.rows.map((r) => r.index))).toEqual([...Array(fixture.length + 2).keys()])
    // the catalogue follows in full: a recent entry is in the list twice
    expect(result.slice(1).flatMap((s) => s.rows.map((r) => r.entry.id))).toEqual(fixture.map((e) => e.id))
  })

  it('has no such section when nothing was picked yet', () => {
    expect(sections(fixture, []).map((s) => s.group)).toEqual(['Flow', 'Architecture'])
  })

  it('keeps a recent entry out of the group that follows it', () => {
    // "step" is the last recent entry and the first of Flow: two sections, not one run
    const result = sections(fixture, recentEntries(fixture, ['step']))
    expect(result.map((s) => [s.group, s.rows.length])).toEqual([
      [RECENT_SECTION, 1],
      ['Flow', 6],
      ['Architecture', 11],
    ])
  })
})

describe('finding sections', () => {
  const list = sections(fixture, recentEntries(fixture, ['queue', 'step']))

  it('says which section a row is in', () => {
    expect(sectionAt(list, 0)).toBe(RECENT_SECTION)
    expect(sectionAt(list, 1)).toBe(RECENT_SECTION)
    expect(sectionAt(list, 2)).toBe('Flow')
    expect(sectionAt(list, 7)).toBe('Flow')
    expect(sectionAt(list, 8)).toBe('Architecture')
    expect(sectionAt(list, 18)).toBe('Architecture')
    expect(sectionAt(list, 19)).toBeNull()
    expect(sectionAt(list, -1)).toBeNull()
    expect(sectionAt([], 0)).toBeNull()
  })

  it('says where a section starts', () => {
    expect(sectionStart(list, RECENT_SECTION)).toBe(0)
    expect(sectionStart(list, 'Flow')).toBe(2)
    expect(sectionStart(list, 'Architecture')).toBe(8)
    expect(sectionStart(list, 'Nope')).toBe(-1)
  })

  it('agrees with itself: a section starts in that section', () => {
    for (const section of list) expect(sectionAt(list, sectionStart(list, section.group))).toBe(section.group)
  })
})

describe('sectionIndex', () => {
  const groups = groupsOf(fixture)

  it('lists every section in list order with its number of rows', () => {
    const recent = recentEntries(fixture, ['queue'])
    expect(sectionIndex(groups, sections(fixture, recent), true)).toEqual([
      { group: RECENT_SECTION, count: 1 },
      { group: 'Flow', count: 6 },
      { group: 'Architecture', count: 11 },
    ])
  })

  it('leaves the recent section out when nothing was picked yet', () => {
    expect(sectionIndex(groups, sections(fixture), false).map((e) => e.group)).toEqual(['Flow', 'Architecture'])
  })

  it('keeps a section a search left empty, with nothing to count', () => {
    const shown = sections(searchLibrary(fixture, 'kafka').entries)
    expect(sectionIndex(groups, shown, true)).toEqual([
      { group: RECENT_SECTION, count: 0 },
      { group: 'Flow', count: 0 },
      { group: 'Architecture', count: 1 },
    ])
  })
})

describe('sectionInView', () => {
  it('is the first section at the top of the list', () => {
    expect(sectionInView([0, 300, 900])).toBe(0)
  })

  it('is the last section whose top edge has reached the top', () => {
    expect(sectionInView([-120, 180, 780])).toBe(0)
    expect(sectionInView([-300, 0, 600])).toBe(1)
    expect(sectionInView([-300.4, 0.6, 600])).toBe(1)
    expect(sectionInView([-900, -600, -10])).toBe(2)
  })

  it('is the last section at the end of the list, even when it never reached the top', () => {
    expect(sectionInView([-900, -600, 140], true)).toBe(2)
  })

  it('has nothing to say about an empty list', () => {
    expect(sectionInView([])).toBe(-1)
    expect(sectionInView([], true)).toBe(-1)
  })
})

describe('stepIndex', () => {
  it('moves and wraps', () => {
    expect(stepIndex(5, 0, 1)).toBe(1)
    expect(stepIndex(5, 4, 1)).toBe(0)
    expect(stepIndex(5, 0, -1)).toBe(4)
    expect(stepIndex(5, 2, -1)).toBe(1)
  })

  it('enters an unhighlighted list at the nearer end', () => {
    expect(stepIndex(5, -1, 1)).toBe(0)
    expect(stepIndex(5, -1, -1)).toBe(4)
  })

  it('has nowhere to go in an empty list', () => {
    expect(stepIndex(0, 0, 1)).toBe(-1)
  })
})

describe('in a shape theme', () => {
  // A theme that has drawn two of the concepts; the rest keep their basic shapes.
  registerShapeTheme({ id: 'library-toys', name: 'Toys', description: '' }, { database: ROBOT, agent: ROBOT })
  const themed = libraryEntries(FIXTURE, CONCEPT_GROUPS, 'library-toys')
  const byId = Object.fromEntries(themed.map((e) => [e.id, e]))

  it('shows a concept the way the theme draws it: its artwork, in the artwork\'s own colour', () => {
    expect(byId.database).toMatchObject({ kind: 'art', art: 'library-toys/database' })
    expect(byId.database.fill).toBe(packArtwork('library-toys/database')?.bodyFill)
    expect(byId.agent.art).toBe('library-toys/agent')
  })

  it('keeps the basic shape of a concept the theme has not drawn', () => {
    const plain = Object.fromEntries(fixture.map((e) => [e.id, e]))
    for (const entry of themed) {
      // "External system" is the one of these that has a glyph: the next test.
      if (entry.id === 'database' || entry.id === 'agent' || entry.id === 'external') continue
      expect(entry, entry.id).toEqual(plain[entry.id])
      expect('art' in entry, entry.id).toBe(false)
    }
  })

  it('draws a concept that has a glyph with the picture of the Icon tiles, under the theme\'s own id (the specification, 7.2)', () => {
    expect(byId.external).toMatchObject({ kind: 'art', art: 'library-toys/external' })
    expect(packArtwork('library-toys/external')).toEqual(packArtwork('tiles/external'))
    expect(byId.external.fill).toBe(packArtwork('tiles/external')?.bodyFill)
  })

  it('is the classic basic shapes unless a theme is asked for', () => {
    expect(libraryEntries(FIXTURE)).toEqual(libraryEntries(FIXTURE, CONCEPT_GROUPS, CLASSIC_THEME))
    expect(fixture.every((e) => e.art === undefined)).toBe(true)
    // a theme nobody registered draws nothing of its own either
    expect(libraryEntries(FIXTURE, CONCEPT_GROUPS, 'no-such-theme')).toEqual(fixture)
  })

  it('knows whether there are pictures to lay out as a grid', () => {
    expect(hasArtwork(themed)).toBe(true)
    expect(hasArtwork(fixture)).toBe(false)
    expect(hasArtwork([])).toBe(false)
  })

  it('lays out no grid for a picture that a pack draws of its own shape: Classic shapes stays a list with such a shape in it', () => {
    const takeBack = registerPackPictures('made-up', new Map([['service', '<svg viewBox="0 0 120 80"><rect x="2" y="2" width="116" height="76" fill="#825cf6" data-role="body"/></svg>']]))
    try {
      const classic = libraryEntries(CONCEPTS, CONCEPT_GROUPS, CLASSIC_THEME)
      expect(classic.filter((entry) => entry.art !== undefined).map((entry) => [entry.id, entry.art])).toContainEqual(['service', 'made-up/service'])
      expect(hasArtwork(classic)).toBe(false)
      expect(hasArtwork(libraryEntries(CONCEPTS, CONCEPT_GROUPS, shapeThemes()[0].id))).toBe(true)
    } finally {
      takeBack()
    }
  })

  it('changes the pictures and nothing else: the same concepts, names, order and search results', () => {
    const text = (list: typeof themed) => list.map(({ id, name, hint, group, aliases }) => ({ id, name, hint, group, aliases }))
    expect(text(themed)).toEqual(text(fixture))
    for (const query of ['cylinder', 'db', 'cloud', 'agent', 'flow', 'architecture cloud']) {
      const found = searchLibrary(themed, query)
      const plain = searchLibrary(fixture, query)
      expect(found.entries.map((e) => e.id), query).toEqual(plain.entries.map((e) => e.id))
      expect(found.best, query).toBe(plain.best)
    }
  })
})

describe('walking the grid', () => {
  // Recent picks (2 tiles), then Flow (6 tiles) and Architecture (11 tiles), four to a row:
  //
  //    0  1                 Recently used
  //    2  3  4  5           Flow
  //    6  7
  //    8  9 10 11           Architecture
  //   12 13 14 15
  //   16 17 18
  const list = sections(fixture, recentEntries(fixture, ['queue', 'step']))
  const COLS = 4
  const up = (from: number, column?: number) => gridRowStep(list, COLS, from, -1, { column })
  const down = (from: number, column?: number) => gridRowStep(list, COLS, from, 1, { column })

  it('is laid out as the picture above says', () => {
    expect(list.map((s) => s.rows.map((r) => r.index))).toEqual([
      [0, 1],
      [2, 3, 4, 5, 6, 7],
      [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18],
    ])
  })

  it('says which column a tile is in', () => {
    expect([0, 1, 2, 5, 6, 7, 8, 11, 16, 18].map((i) => gridColumn(list, COLS, i))).toEqual([0, 1, 0, 3, 0, 1, 0, 3, 0, 2])
    expect(gridColumn(list, COLS, -1)).toBe(-1)
    expect(gridColumn(list, COLS, 99)).toBe(-1)
  })

  it('moves straight down and up within a section', () => {
    expect(down(8)).toBe(12)
    expect(down(13)).toBe(17)
    expect(up(17)).toBe(13)
    expect(up(15)).toBe(11)
  })

  it('crosses into the next section when its own has no more rows', () => {
    expect(down(0)).toBe(2)
    expect(down(6)).toBe(8)
    expect(up(9)).toBe(7)
    expect(up(3)).toBe(1)
  })

  it('takes the last tile of a row that is too short to have the column', () => {
    expect(down(5)).toBe(7)
    expect(up(4)).toBe(1)
    expect(down(15)).toBe(18)
  })

  it('keeps to the column it started in through a short row, when told which that was', () => {
    // down the fourth column: 5, then the short row (7), then back in the fourth column (11), not the second (9)
    expect(down(7)).toBe(9)
    expect(down(7, 3)).toBe(11)
    expect(up(7, 3)).toBe(5)
    // from the top: recent row is short too
    expect(up(5, 3)).toBe(1)
    expect(up(1, 3)).toBe(18)
  })

  it('wraps from the last row to the first and back, in the same column', () => {
    expect(down(17)).toBe(1)
    expect(down(16)).toBe(0)
    expect(up(0)).toBe(16)
    expect(up(1)).toBe(17)
  })

  it('moves a page of rows and stops at the ends when asked not to wrap', () => {
    expect(gridRowStep(list, COLS, 2, 3, { wrap: false })).toBe(12)
    expect(gridRowStep(list, COLS, 12, 3, { wrap: false })).toBe(16)
    expect(gridRowStep(list, COLS, 9, -3, { wrap: false })).toBe(1)
    expect(gridRowStep(list, COLS, 3, -3, { wrap: false })).toBe(1)
    expect(gridRowStep(list, COLS, 0, -3, { wrap: false })).toBe(0)
  })

  it('enters an unhighlighted grid at the nearer end', () => {
    expect(down(-1)).toBe(0)
    expect(up(-1)).toBe(18)
  })

  it('has nowhere to go in an empty grid', () => {
    expect(gridRowStep([], COLS, 0, 1)).toBe(-1)
    expect(gridRowStep([], COLS, -1, -1)).toBe(-1)
  })

  it('always lands on a tile, and comes back up the way it went down', () => {
    for (const columns of [1, 2, 3, 4, 5, 7]) {
      for (let i = 0; i <= 18; i++) {
        const column = gridColumn(list, columns, i)
        const below = gridRowStep(list, columns, i, 1, { column })
        expect(below, `${columns} columns, down from ${i}`).toBeGreaterThanOrEqual(0)
        expect(below).toBeLessThanOrEqual(18)
        expect(gridRowStep(list, columns, below, -1, { column }), `${columns} columns, back up to ${i}`).toBe(i)
      }
    }
  })

  it('is a plain list when there is one column', () => {
    for (let i = 0; i <= 18; i++) expect(gridRowStep(list, 1, i, 1)).toBe(stepIndex(19, i, 1))
    for (let i = 0; i <= 18; i++) expect(gridRowStep(list, 1, i, -1)).toBe(stepIndex(19, i, -1))
  })

  describe('by the key that was pressed', () => {
    // The 19 tiles of the picture above; a page is three rows of tiles, or eight lines.
    const PAGE = { rows: 3, lines: 8 }
    /** What the key lights from the tile `active`, with the column that the walk keeps; a `page` of null hands none. */
    const amongTiles = (key: string, active: number, column: number | null = null, page: KeyWalk['page'] | null = PAGE) =>
      litByKey(key, { sections: list, count: 19, grid: true, columns: COLS, active, column, ...(page && { page }) })
    /** What the key lights from the line `active` of a list of `count` lines. */
    const inList = (key: string, active: number, count = 19, page: KeyWalk['page'] | null = PAGE) =>
      litByKey(key, { sections: count > 0 ? list : [], count, grid: false, columns: COLS, active, column: 2, ...(page && { page }) })
    /** What the key lights where the tiles have no row. */
    const noTiles = (key: string) => litByKey(key, { sections: [], count: 0, grid: true, columns: COLS, active: -1, column: null, page: PAGE })

    it('lights the tile above or below for an arrow up or down, goes round at the ends, and hands back the column of the lit tile', () => {
      expect(amongTiles('ArrowDown', 9)).toEqual({ next: 13, column: 1 })
      expect(amongTiles('ArrowUp', 13)).toEqual({ next: 9, column: 1 })
      expect(amongTiles('ArrowDown', 17)).toEqual({ next: 1, column: 1 })
      expect(amongTiles('ArrowUp', 0)).toEqual({ next: 16, column: 0 })
    })

    it('keeps the column of a walk over a row too short to have it, and hands it back', () => {
      expect(amongTiles('ArrowDown', 5)).toEqual({ next: 7, column: 3 })
      expect(amongTiles('ArrowDown', 7, 3)).toEqual({ next: 11, column: 3 })
      // Without the kept column the walk goes on in the column of the short row's tile.
      expect(amongTiles('ArrowDown', 7)).toEqual({ next: 9, column: 1 })
    })

    it('heads for a kept column and not for the column of the lit tile', () => {
      expect(amongTiles('ArrowUp', 13, 0)).toEqual({ next: 8, column: 0 })
      expect(amongTiles('PageDown', 7, 3)).toEqual({ next: 18, column: 3 })
    })

    it('goes a page of rows of tiles for a page key, in the same column, and stops at the last and at the first row where an arrow goes round', () => {
      expect(amongTiles('PageDown', 3)).toEqual({ next: 13, column: 1 })
      expect(amongTiles('PageUp', 13)).toEqual({ next: 3, column: 1 })
      expect(amongTiles('PageDown', 13)).toEqual({ next: 17, column: 1 })
      expect(amongTiles('PageDown', 17)).toEqual({ next: 17, column: 1 })
      expect(amongTiles('ArrowDown', 17)).toEqual({ next: 1, column: 1 })
      expect(amongTiles('PageUp', 3)).toEqual({ next: 1, column: 1 })
      expect(amongTiles('PageUp', 1)).toEqual({ next: 1, column: 1 })
      expect(amongTiles('ArrowUp', 1)).toEqual({ next: 17, column: 1 })
      // The rows of a page are the ones handed.
      expect(amongTiles('PageDown', 3, null, { rows: 2, lines: 8 })).toEqual({ next: 9, column: 1 })
    })

    it('steps to the tile on either side for left and right, on into the next row and round at the ends, and keeps no column', () => {
      expect(amongTiles('ArrowRight', 5)).toEqual({ next: 6, column: null })
      expect(amongTiles('ArrowLeft', 6, 3)).toEqual({ next: 5, column: null })
      expect(amongTiles('ArrowRight', 18)).toEqual({ next: 0, column: null })
      expect(amongTiles('ArrowLeft', 0)).toEqual({ next: 18, column: null })
    })

    it('enters among tiles where none is lit as the steps of the grid do, and hands back the column of no tile', () => {
      expect(amongTiles('ArrowDown', -1)).toEqual({ next: 0, column: -1 })
      expect(amongTiles('ArrowUp', -1)).toEqual({ next: 18, column: -1 })
      expect(amongTiles('PageDown', -1)).toEqual({ next: 0, column: -1 })
      expect(amongTiles('PageUp', -1)).toEqual({ next: 18, column: -1 })
      expect(amongTiles('ArrowRight', -1)).toEqual({ next: 0, column: null })
      expect(amongTiles('ArrowLeft', -1)).toEqual({ next: 18, column: null })
      // The column of no tile is no column to head for: the next key walks in the column of the lit tile.
      expect(amongTiles('ArrowDown', 9, -1)).toEqual({ next: 13, column: -1 })
    })

    it('steps through the lines of a list for an arrow up or down, round at the ends, and keeps no column', () => {
      expect(inList('ArrowDown', 4)).toEqual({ next: 5, column: null })
      expect(inList('ArrowUp', 4)).toEqual({ next: 3, column: null })
      expect(inList('ArrowDown', 18)).toEqual({ next: 0, column: null })
      expect(inList('ArrowUp', 0)).toEqual({ next: 18, column: null })
      expect(inList('ArrowDown', -1)).toEqual({ next: 0, column: null })
      expect(inList('ArrowUp', -1)).toEqual({ next: 18, column: null })
    })

    it('goes a page of lines in a list for a page key, held to the last and to the first line, and counts no lit line as the first', () => {
      expect(inList('PageDown', 0)).toEqual({ next: 8, column: null })
      expect(inList('PageDown', 8)).toEqual({ next: 16, column: null })
      expect(inList('PageDown', 16)).toEqual({ next: 18, column: null })
      expect(inList('PageDown', 18)).toEqual({ next: 18, column: null })
      expect(inList('PageUp', 18)).toEqual({ next: 10, column: null })
      expect(inList('PageUp', 2)).toEqual({ next: 0, column: null })
      expect(inList('PageUp', 0)).toEqual({ next: 0, column: null })
      expect(inList('PageDown', -1)).toEqual({ next: 8, column: null })
      expect(inList('PageUp', -1)).toEqual({ next: 0, column: null })
      // The lines of a page are the ones handed.
      expect(inList('PageDown', 0, 19, { rows: 3, lines: 5 })).toEqual({ next: 5, column: null })
    })

    it('answers an arrow up or down in an empty list with no line, and a page key there with nothing', () => {
      expect(inList('ArrowDown', -1, 0)).toEqual({ next: -1, column: null })
      expect(inList('ArrowUp', -1, 0)).toEqual({ next: -1, column: null })
      expect(inList('PageDown', -1, 0)).toBeNull()
      expect(inList('PageUp', -1, 0)).toBeNull()
    })

    it('takes tiles with no row as an empty list', () => {
      expect(noTiles('ArrowDown')).toEqual({ next: -1, column: null })
      expect(noTiles('ArrowUp')).toEqual({ next: -1, column: null })
      expect(noTiles('PageDown')).toBeNull()
      expect(noTiles('PageUp')).toBeNull()
      expect(noTiles('ArrowRight')).toBeNull()
      expect(noTiles('ArrowLeft')).toBeNull()
    })

    it('answers nothing for left and right in a list', () => {
      expect(inList('ArrowRight', 4)).toBeNull()
      expect(inList('ArrowLeft', 4)).toBeNull()
      expect(inList('ArrowRight', -1, 0)).toBeNull()
    })

    it('answers nothing for a key that walks no rows', () => {
      for (const key of ['Enter', 'Escape', 'Home', 'End', 'Tab', ' ', 'a', 'Shift']) {
        expect(amongTiles(key, 9), key).toBeNull()
        expect(inList(key, 4), key).toBeNull()
      }
    })

    it('answers nothing for a page key where no page is handed, and the arrows as ever', () => {
      for (const key of ['PageDown', 'PageUp']) {
        expect(amongTiles(key, 9, null, null), key).toBeNull()
        expect(inList(key, 4, 19, null), key).toBeNull()
      }
      expect(amongTiles('ArrowDown', 9, null, null)).toEqual({ next: 13, column: 1 })
      expect(amongTiles('ArrowRight', 9, null, null)).toEqual({ next: 10, column: null })
      expect(inList('ArrowDown', 4, 19, null)).toEqual({ next: 5, column: null })
    })
  })
})

describe('the real catalogue', () => {
  const entries = libraryEntries()

  it('is listed in full, once each', () => {
    expect(entries.map((e) => e.id).toSorted()).toEqual(CONCEPTS.map((c) => c.id).toSorted())
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length)
  })

  it('finds a shape by the everyday words its own file gives', () => {
    const queue = conceptById('queue')!
    const usual = everydayWords('queue')
    expect(usual).not.toBe('')
    queue.words = 'conveyor'
    try {
      expect(everydayWords('queue')).toBe('conveyor')
      expect(searchLibrary(libraryEntries(), 'conveyor').entries.map((e) => e.id)).toEqual(['queue'])
    } finally {
      queue.words = usual
    }
    expect(everydayWords('queue')).toBe(usual)
  })

  it("knows no everyday word of a shape but the ones the shape's own file gives", () => {
    expect(CONCEPTS.filter((concept) => concept.words !== undefined).length).toBeGreaterThan(100)
    for (const concept of CONCEPTS) expect(everydayWords(concept.id), concept.id).toBe(concept.words ?? '')
  })

  it('keeps every group together, the known groups first and in library order', () => {
    const groups = groupsOf(entries)
    // each group appears as one run
    expect(sections(entries).map((s) => s.group)).toEqual(groups)
    const order = CONCEPT_GROUPS as readonly string[]
    const known = groups.filter((g) => order.includes(g))
    expect(known).toEqual(order.filter((g) => groups.includes(g)))
    expect(groups.slice(0, known.length)).toEqual(known)
    for (const group of groups) {
      const listed = entries.filter((e) => e.group === group).map((e) => e.id)
      expect(listed).toEqual(CONCEPTS.filter((c) => c.group === group).map((c) => c.id))
    }
  })

  it('has every section of the catalogue, and none that could be taken for the recent picks', () => {
    expect(groupsOf(entries)).toEqual([...CONCEPT_GROUPS])
    expect(groupsOf(entries)).not.toContain(RECENT_SECTION)
  })

  it('finds every concept of a section by the name of that section', () => {
    for (const group of groupsOf(entries)) {
      const found = searchLibrary(entries, group).entries.map((e) => e.id)
      for (const e of entries.filter((x) => x.group === group)) expect(found, `${group}: ${e.name}`).toContain(e.id)
    }
  })

  it('gives every entry a colour, a name and a hint to show', () => {
    for (const e of entries) {
      expect(e.fill, e.id).toMatch(/^#[0-9a-f]{6}$/i)
      expect(e.name.trim(), e.id).not.toBe('')
      expect(e.hint.trim(), e.id).not.toBe('')
    }
  })

  it('finds every concept by its own name, and Enter would pick it', () => {
    for (const e of entries) {
      const result = searchLibrary(entries, e.name)
      expect(result.entries[result.best]?.id, e.name).toBe(e.id)
    }
  })

  it('finds every concept by the first word of its name', () => {
    for (const e of entries) {
      const first = e.name.toLowerCase().split(/[^a-z0-9]+/).find(Boolean)
      expect(searchLibrary(entries, first ?? '').entries.map((x) => x.id), e.name).toContain(e.id)
    }
  })

  it('finds every concept by every word of its name and of its hint', () => {
    const wordsOf = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    for (const e of entries) {
      for (const word of new Set([...wordsOf(e.name), ...wordsOf(e.hint)])) {
        expect(searchLibrary(entries, word).entries.map((x) => x.id), `${e.name}: "${word}"`).toContain(e.id)
      }
    }
  })

  it('finds a concept by its whole hint, typed out', () => {
    for (const e of entries) {
      expect(searchLibrary(entries, e.hint).entries.map((x) => x.id), e.name).toContain(e.id)
    }
  })

  it('says what a concept is for in few enough words for the two lines under the tiles', () => {
    // The line under a flyout's tiles and the library's own are the only place the keyboard can read what
    // a highlighted tile is for. They hold the name and, running on from it, the hint: two lines of about
    // 60 letters. Measured in the app (walk every tile with the arrow keys in a theme with pictures: the
    // line must never end in an ellipsis), the longest pair of the catalogue fits. A longer one may not:
    // measure it there before raising this.
    const ROOM = 117
    const longest = entries.reduce((a, b) => (a.name.length + a.hint.length >= b.name.length + b.hint.length ? a : b))
    expect(longest.name.length + 1 + longest.hint.length, `${longest.name}: ${longest.hint}`).toBeLessThanOrEqual(ROOM)
  })

  it('shows every concept the same in every search: a longer query only ever drops rows', () => {
    for (const typed of ['inbox', 'budget', 'merge queue', 'kill switch', 'shared filesystem', 'durable workflow']) {
      for (let length = 2; length <= typed.length; length++) {
        const shorter = searchLibrary(entries, typed.slice(0, length - 1)).entries.map((x) => x.id)
        const longer = searchLibrary(entries, typed.slice(0, length)).entries.map((x) => x.id)
        expect(longer.every((id) => shorter.includes(id)), `"${typed.slice(0, length)}"`).toBe(true)
      }
    }
  })
})

describe('the parts of an AI factory (the core, section 6)', () => {
  const entries = libraryEntries()
  const found = (query: string) => searchLibrary(entries, query).entries.map((e) => e.id)
  const best = (query: string) => {
    const result = searchLibrary(entries, query)
    return result.entries[result.best]?.id
  }

  /** The fifty-one concepts the AI factory added, family by family. */
  const NEW: Record<string, string[]> = {
    People: ['domain-owner', 'factory-engineer'],
    Agents: ['agent-runtime', 'swarm', 'reviewer-agent', 'triage-agent', 'ci-fixer-agent', 'verifier-agent', 'watchdog'],
    'Agent processes': ['agent-session', 'post-message', 'ask-person'],
    Channels: ['conversation', 'inbox', 'review-app', 'app', 'app-container', 'agent-console'],
    Triggers: ['event-stream', 'listener', 'monitor'],
    Workflows: ['durable-workflow', 'code-step', 'agent-step', 'wait', 'batch', 'join'],
    Decisions: ['filter', 'risk-router'],
    Context: ['memory-index', 'context-graph', 'shared-filesystem', 'folder'],
    Extensions: ['tool-gateway', 'skill-registry'],
    'Work and code': ['task-board', 'merge-queue'],
    Tests: ['holdout-scenarios', 'service-twin'],
    Environments: ['computer', 'checkpoint', 'warm-pool', 'local-computer'],
    'Access and safety': ['access-policy', 'secret', 'credential-vault', 'egress-gateway', 'audit-log', 'budget', 'kill-switch'],
    Architecture: ['tenant'],
  }

  it('are all in the library, each in the family the design gives it', () => {
    expect(Object.values(NEW).flat()).toHaveLength(51)
    for (const [group, ids] of Object.entries(NEW)) {
      for (const id of ids) expect(entries.find((e) => e.id === id)?.group, id).toBe(group)
    }
  })

  it('are found by their names: Enter picks the one that was typed', () => {
    expect(best('inbox')).toBe('inbox')
    expect(best('budget')).toBe('budget')
    expect(best('merge')).toBe('merge-queue')
    for (const id of Object.values(NEW).flat()) {
      const entry = entries.find((e) => e.id === id)
      expect(best(entry?.name ?? ''), id).toBe(id)
    }
  })

  it('are found by what they are for', () => {
    // Words of the hints, none of them in the name.
    expect(found('approvals')).toContain('inbox')
    expect(found('spend')).toContain('budget')
    expect(found('land')).toContain('merge-queue')
    expect(found('crashes')).toContain('durable-workflow')
    expect(found('passwords')).toContain('secret')
    expect(found('duplicates')).toContain('triage-agent')
    expect(found('stalled')).toContain('watchdog')
    expect(found('websocket')).toContain('event-stream')
  })

  it('are found by the words people use for them', () => {
    expect(best('snapshot')).toBe('checkpoint')
    expect(best('permissions')).toBe('access-policy')
    expect(best('kanban')).toBe('task-board')
    expect(best('laptop')).toBe('local-computer')
    expect(best('temporal')).toBe('durable-workflow')
    expect(found('firewall')).toContain('egress-gateway')
    expect(best('mock')).toBe('service-twin')
    expect(best('transcript')).toBe('agent-session')
    expect(found('vm')).toContain('computer')
    expect(found('sleep')).toContain('wait')
  })

  it('leave the everyday words of the older concepts leading where they led', () => {
    // A name typed in full still picks its concept, with the new ones listed around it.
    expect(best('pull request')).toBe('pull-request')
    expect(best('database')).toBe('database')
    expect(best('queue')).toBe('queue')
    expect(best('sandbox')).toBe('sandbox')
    // Words the older concepts are known by are not taken over by a new concept that stands earlier in the list.
    const led: Record<string, string> = {
      dashboard: 'dashboard',
      store: 'database',
      history: 'long-term-memory',
      hitl: 'human-in-the-loop',
      actor: 'user',
      activity: 'step',
      condition: 'decision',
      timer: 'programs-timer',
      ui: 'client',
      proxy: 'llm-gateway',
      backlog: 'work-queue',
      vm: 'sandbox',
      tickets: 'work-queue',
      fan: 'spawn-sub-agents',
      bundle: 'plugin',
      quota: 'llm-gateway',
    }
    for (const [word, id] of Object.entries(led)) expect(best(word), word).toBe(id)
    // The new ones are still found by the same words, further down the list.
    expect(found('timer')).toContain('wait')
    expect(found('dashboard')).toContain('monitoring')
    expect(found('timer')).toContain('schedule')
    expect(found('vm')).toContain('computer')
    expect(found('backlog')).toContain('task-board')
    expect(found('proxy')).toContain('tool-gateway')
  })

  it('leave them leading while such a word is still being typed, letter by letter', () => {
    const wordsOf = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    // The shapes of the packs of abstract bindings and of the Open Factory Spec, the zones of the pack "Cloud" and the shapes that name a product came after these: they are new here too, and their everyday words take no lead either.
    const cloud = packGroups().find((pack) => pack.pack === 'cloud')?.concepts.map((zone) => zone.id) ?? []
    const products = [...NAMED_SERVICES, ...MAKER_SHAPES, ...NAMED_AGENTS].map((shape) => shape.id)
    // And the shapes of the pack "Data platforms", the last that came.
    const dataPlatforms = packGroups().find((pack) => pack.pack === 'data-platforms')?.concepts.map((shape) => shape.id) ?? []
    // And the shapes of the pack "Incident response": "evidence", the name of one, is an everyday word of a shape of the abstract bindings.
    const incidentResponse = packGroups().find((pack) => pack.pack === 'incident')?.concepts.map((shape) => shape.id) ?? []
    // And the shapes of the pack "Data parts": "pointer", the name of one, is an everyday word of a Memory index.
    const dataParts = packGroups().find((pack) => pack.pack === 'data-parts')?.concepts.map((shape) => shape.id) ?? []
    // And the shapes of the pack "Identity parts": "permissions" and "role" are everyday words of an Access policy and of a User.
    const identityParts = packGroups().find((pack) => pack.pack === 'identity-parts')?.concepts.map((shape) => shape.id) ?? []
    // And the shapes of the pack "Text blocks": "snippet" begins with the letters that begin "snapshot", an everyday word of a Checkpoint.
    const textBlocks = packGroups().find((pack) => pack.pack === 'text-blocks')?.concepts.map((shape) => shape.id) ?? []
    // And the shapes of the pack "Everyday things": "proof", an everyday word of a Receipt, is one of a Verifier agent too.
    const everydayThings = packGroups().find((pack) => pack.pack === 'everyday')?.concepts.map((shape) => shape.id) ?? []
    // And the shapes of the pack "Business apps": "deals", an everyday word of a CRM, begins with the letters that begin "deadline", a word of an approval.
    const businessApps = packGroups().find((pack) => pack.pack === 'business-apps')?.concepts.map((shape) => shape.id) ?? []
    const added = new Set([...Object.values(NEW).flat(), ...everydayThings, ...businessApps, ...cloud, ...products, ...dataPlatforms, ...incidentResponse, ...dataParts, ...identityParts, ...textBlocks, ...CONCEPTS.filter((c) => c.id.startsWith('abstract-') || c.id.startsWith('open-factory-')).map((c) => c.id)])
    const conceptOf = (id: string) => {
      const concept = CONCEPTS.find((c) => c.id === id)
      if (!concept) throw new Error(`no concept ${id}`)
      return concept
    }
    // The library as it would be had the new concepts no everyday words: found by name, label, shape and hint.
    const without = entries.map((e) =>
      added.has(e.id) ? { ...e, aliases: [conceptOf(e.id).label, KINDS[conceptOf(e.id).kind].name].join(' ') } : e,
    )
    // What an older concept is known by: its name, its starting label and its everyday words.
    const known = new Set<string>()
    for (const e of entries) {
      if (added.has(e.id)) continue
      for (const word of wordsOf([e.name, conceptOf(e.id).label, everydayWords(e.id)].join(' '))) known.add(word)
    }
    expect(known.size).toBeGreaterThan(300)
    const typed = new Set<string>()
    for (const word of known) for (let length = 1; length <= word.length; length++) typed.add(word.slice(0, length))
    const lead = (list: readonly LibraryEntry[], query: string) => {
      const result = searchLibrary(list, query)
      return result.entries[result.best]?.id
    }
    const moved = [...typed].filter((query) => lead(entries, query) !== lead(without, query))
    expect(moved.map((query) => `"${query}": ${lead(without, query)} -> ${lead(entries, query)}`)).toEqual([])
  })

  it('give way to a shape of the same name: "agent" and Enter is not a zone 460 wide', () => {
    // Agent runtime, a zone, is the first concept whose name starts with the word; Agent loop is the next.
    expect(found('agent').indexOf('agent-runtime')).toBeLessThan(found('agent').indexOf('agent-loop'))
    for (const typed of ['ag', 'age', 'agen', 'agent']) expect(best(typed), typed).toBe('agent-loop')
    expect(best('agent runtime')).toBe('agent-runtime')
    expect(best('runtime')).toBe('agent-runtime')
    // The six zones are still what their own names find.
    for (const id of ['agent-runtime', 'app-container', 'durable-workflow', 'shared-filesystem', 'warm-pool', 'tenant']) {
      expect(best(entries.find((e) => e.id === id)?.name ?? ''), id).toBe(id)
    }
    expect(best('durable')).toBe('durable-workflow')
    expect(best('warm')).toBe('warm-pool')
    expect(best('tenant')).toBe('tenant')
  })

  it('do not give way where what was typed is the region’s own whole label: "stage" is Factory stage, though the shape "Blueprint stage" holds the word too', () => {
    expect(found('stage')).toEqual(expect.arrayContaining(['factory-stage', 'open-factory-stage']))
    expect(best('stage')).toBe('factory-stage')
    // The shape's own whole name still finds the shape.
    expect(best('blueprint stage')).toBe('open-factory-stage')
  })

  it('give way as ever where the region is of a pack that a person copied in: such a zone labelled "Stage" takes no row from Factory stage', () => {
    const copied = { id: 'x-acme.stage', name: 'Area stage', label: 'Stage', group: CONCEPT_GROUPS[0], kind: 'zone', hint: 'A zone of a copied pack' } as ConceptSpec
    layCopiedConcepts([copied])
    try {
      const result = searchLibrary([...libraryEntries([copied], CONCEPT_GROUPS), ...entries], 'stage')
      expect(result.entries[result.best]?.id).toBe('factory-stage')
    } finally {
      layCopiedConcepts([])
    }
  })

  it('show as their basic shapes in the classic theme, and in a theme that is not there', () => {
    for (const theme of [CLASSIC_THEME, 'no-such-theme']) {
      const themed = libraryEntries(CONCEPTS, CONCEPT_GROUPS, theme)
      for (const id of Object.values(NEW).flat()) {
        const concept = CONCEPTS.find((c) => c.id === id)
        const entry = themed.find((e) => e.id === id)
        expect(entry?.kind, `${theme}: ${id}`).toBe(concept?.kind)
        expect(entry?.art, `${theme}: ${id}`).toBeUndefined()
        expect(entry?.fill, `${theme}: ${id}`).toMatch(/^#[0-9a-f]{6}$/i)
      }
    }
  })

  it('are never bare shapes in a theme with pictures: where it has drawn none, the picture of the Icon tiles stands in, and a zone stays a region (the specification, 7.2)', () => {
    // library-toys has drawn a database and an agent, and none of these.
    const themed = libraryEntries(CONCEPTS, CONCEPT_GROUPS, 'library-toys')
    for (const id of Object.values(NEW).flat()) {
      const concept = CONCEPTS.find((c) => c.id === id)
      const entry = themed.find((e) => e.id === id)
      if (concept?.kind === 'zone') {
        expect(concept.glyph, id).toBeUndefined()
        expect(entry?.kind, id).toBe('zone')
        expect(entry?.art, id).toBeUndefined()
        continue
      }
      expect(concept?.glyph, id).toBeTruthy()
      expect(entry?.kind, id).toBe('art')
      // The shape names its picture in its own theme, whoever drew it.
      expect(entry?.art, id).toBe(`library-toys/${id}`)
      expect(packArtwork(entry?.art), id).toEqual(packArtwork(`tiles/${id}`))
      expect(entry?.fill, id).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  it('never offer a picture the theme does not have, whatever the theme', () => {
    for (const theme of ['pictograms', 'tiles', 'silhouettes', 'factory-floor', 'library-toys']) {
      for (const entry of libraryEntries(CONCEPTS, CONCEPT_GROUPS, theme)) {
        if (entry.art !== undefined) {
          expect(packArtwork(entry.art), entry.art).toBeTruthy()
          expect(entry.kind, entry.art).toBe('art')
        } else {
          expect(entry.kind, `${theme}: ${entry.id}`).not.toBe('art')
        }
      }
    }
  })
})

describe('a shape of a pack that came later, in the real catalogue', () => {
  const best = (typed: string) => {
    const found = searchLibrary(libraryEntries(), typed)
    return found.entries[found.best]?.id
  }

  it.each([
    ['log', 'audit-log'],
    ['environment', 'dev-environment'],
  ])('does not take "%s" from the older shape whose name says the word whole too', (typed, older) => {
    expect(best(typed)).toBe(older)
  })

  it.each([
    ['log file', 'programs-log-file'],
    ['environment variable', 'programs-environment-variable'],
    ['container', 'c4-container'],
  ])('leads for "%s", its whole name or its whole label', (typed, later) => {
    expect(best(typed)).toBe(later)
  })

  it('leaves the order of the shapes that came together: "agent" is Agent loop, though Ephemeral agent says the word too', () => {
    expect(best('agent')).toBe('agent-loop')
  })

  it.each([
    ['cat', 'context-graph'],
    ['catalo', 'context-graph'],
    ['warehous', 'gcp-bigquery'],
    ['dash', 'monitoring'],
    ['topi', 'queue'],
  ])('of the pack “Data platforms” does not take the half-typed "%s" from the shape that led before the pack came', (typed, older) => {
    expect(best(typed)).toBe(older)
  })

  it.each([
    ['catalog', 'data-catalog'],
    ['data warehouse', 'data-warehouse'],
    ['job', 'ingestion-job'],
    ['topic', 'topic'],
    ['hive', 'data-catalog'],
    ['unity', 'data-catalog'],
  ])('of the pack “Data platforms” leads for "%s", a whole word of its name or one of its search words', (typed, later) => {
    expect(best(typed)).toBe(later)
  })

  it('of the pack “Data platforms” does not take a whole word of its hint from an older shape: "tables" is BigQuery', () => {
    expect(best('tables')).toBe('gcp-bigquery')
  })

  it('of the pack “Data platforms” leads for a half-typed word that finds no older shape: "parq" is Parquet files', () => {
    expect(best('parq')).toBe('parquet-files')
  })

  it('of a pack that came before “Data platforms” keeps the half-typed words that it took: "conf" is Config file', () => {
    expect(best('conf')).toBe('programs-config-file')
  })

  it.each([
    ['actor', 'user', 'threat-actor'],
    ['entity', 'table', 'threat-external-entity'],
  ])('of the pack “Threat modelling” leaves "%s" with the older shape that has it among its everyday words, and is still found by it', (typed, older, later) => {
    expect(everydayWords(older).split(' ')).toContain(typed)
    expect(best(typed)).toBe(older)
    expect(searchLibrary(libraryEntries(), typed).entries.map((entry) => entry.id)).toContain(later)
  })

  it('of the pack “Threat modelling” leads for "mark", a whole word of its name that no older shape has among its everyday words: File context only begins "markdown" so', () => {
    expect(everydayWords('file-context').split(' ')).not.toContain('mark')
    expect(best('mark')).toBe('threat-asset')
  })

  it.each([
    ['threat actor mark', 'threat-actor'],
    ['external entity', 'threat-external-entity'],
    ['attacker', 'threat-actor'],
  ])('of the pack “Threat modelling” leads for "%s", its whole name or an everyday word of its own', (typed, later) => {
    expect(best(typed)).toBe(later)
  })

  it('of a pack that came before “Threat modelling” keeps a word of its name that an older shape has among its everyday words: "account" is Cloud account', () => {
    expect(everydayWords('aws-context').split(' ')).toContain('account')
    expect(best('account')).toBe('cloud-account')
  })
})

describe('the library by pack', () => {
  const byCategory = libraryEntries()
  const byPack = groupedEntries(packGroups())
  const found = (entries: readonly LibraryEntry[], typed: string) => searchLibrary(entries, typed).entries.map((entry) => entry.id)
  const lit = (entries: readonly LibraryEntry[], typed: string) => {
    const search = searchLibrary(entries, typed)
    return search.entries[search.best]?.id ?? null
  }
  const row = (id: string, name: string, more: Partial<LibraryEntry> = {}): LibraryEntry => ({ id, name, hint: '', group: 'Flow', kind: 'box', aliases: '', ...more })

  it('holds the shapes of the list by category, each as it is there, a pack as one run of rows under its name', () => {
    const there = new Map(byCategory.map((entry) => [entry.id, entry]))
    expect(byPack).toHaveLength(byCategory.length)
    for (const entry of byPack) expect(entry, entry.id).toMatchObject(there.get(entry.id) ?? {})
    expect(groupsOf(byPack)).toEqual(packGroups().map((pack) => pack.group))
    expect(sections(byPack).map((section) => [section.group, section.rows.length])).toEqual(packGroups().map((pack) => [pack.group, pack.concepts.length]))
    // A shape of Kiro stands under Kiro and keeps its category.
    expect(byPack.find((entry) => entry.id === 'kiro-ide')).toMatchObject({ group: 'Harnesses', under: 'Kiro' })
  })

  it('leaves the list by category as it was: no row of it has a title of its own or a place', () => {
    for (const entry of byCategory) expect([entry.id, entry.under, entry.rank]).toEqual([entry.id, undefined, undefined])
  })

  it('lights, for every beginning of every word of every shape and of every pack’s name, the row that the list by category lights', () => {
    const beginnings = new Set<string>()
    for (const entry of byPack) {
      const said = [entry.name, entry.aliases, entry.hint, entry.group, entry.under ?? ''].join(' ').toLowerCase()
      for (const word of said.split(/[^a-z0-9]+/).filter(Boolean)) for (let end = 1; end <= word.length; end++) beginnings.add(word.slice(0, end))
    }
    expect(beginnings.size).toBeGreaterThan(3000)
    // “everyday” is a word of a pack's name alone: the list by category finds nothing for it, and the list by pack the shapes of that pack.
    const ofAPacksNameAlone = ['everyd', 'everyda', 'everyday']
    expect(ofAPacksNameAlone.map((typed) => [lit(byCategory, typed), lit(byPack, typed)])).toEqual(ofAPacksNameAlone.map(() => [null, 'everyday-shop']))
    expect([...beginnings].filter((typed) => lit(byPack, typed) !== lit(byCategory, typed))).toEqual(ofAPacksNameAlone)
  })

  it('finds by the name of a category what the list by category finds: “harnesses” its 24', () => {
    expect(found(byCategory, 'harnesses')).toHaveLength(24)
    expect(found(byPack, 'harnesses').sort()).toEqual(found(byCategory, 'harnesses').sort())
  })

  it('finds every shape of a pack by the pack’s name typed whole, also where the list by category finds none', () => {
    for (const pack of packGroups()) {
      const ids = found(byPack, pack.group)
      for (const concept of pack.concepts) expect(ids, `${pack.group}: ${concept.id}`).toContain(concept.id)
    }
    expect(found(byCategory, 'c4 model')).toEqual([])
    expect(found(byPack, 'c4 model')).toEqual(packGroups().find((pack) => pack.group === 'C4 model')?.concepts.map((concept) => concept.id))
    expect(lit(byPack, 'c4 model')).toBe('c4-person')
  })

  it('holds a row found by its pack’s name behind every row found without it, however well the rest of it fits', () => {
    // “zed q”: the first row fits “zed” by its title alone and “q” by its name; the second fits both by its hint.
    const rows = [row('by-title', 'Queue', { under: 'Zed', rank: 1 }), row('by-hint', 'Thing', { hint: 'zed q', under: 'Other', rank: 0 })]
    expect(searchLibrary(rows, 'zed q')).toMatchObject({ entries: rows, best: 1 })
    expect(searchLibrary(rows, 'zed')).toMatchObject({ entries: rows, best: 1 })
    expect(searchLibrary([rows[0]], 'zed q')).toMatchObject({ entries: [rows[0]], best: 0 })
  })

  it('lights, of rows that fit alike, the one that stands first by category; with no such place the first in the list, as before', () => {
    expect(searchLibrary([row('later', 'Gate one', { rank: 5 }), row('earlier', 'Gate two', { rank: 2 })], 'gate').best).toBe(1)
    expect(searchLibrary([row('first', 'Gate one'), row('second', 'Gate two')], 'gate').best).toBe(0)
  })
})

describe('a list with some packs laid last', () => {
  const packs = [
    { group: 'Second maker', concepts: [{ id: 'queue' }, { id: 'no-such-shape' }] },
    { group: 'First maker', concepts: [{ id: 'gateway' }, { id: 'agent' }] },
  ]
  const apart = ['queue', 'gateway', 'agent']
  const laid = laidLast(fixture, packs)

  it('takes the shapes of those packs from their places and lays them last: pack after pack in the order given, each under its pack’s name, in the pack’s own order', () => {
    const others = fixture.filter((entry) => !apart.includes(entry.id))
    expect(others.length).toBeGreaterThan(0)
    expect(laid.map((entry) => entry.id)).toEqual([...others.map((entry) => entry.id), ...apart])
    expect(laid.slice(others.length).map((entry) => entry.under)).toEqual(['Second maker', 'First maker', 'First maker'])
    expect(groupsOf(laid).slice(-2)).toEqual(['Second maker', 'First maker'])
    expect(laid.slice(0, others.length).map((entry) => [entry.under, entry.group])).toEqual(others.map((entry) => [undefined, entry.group]))
  })

  it('lets every row know its place in the list it came from, and keeps a place that a row knew already', () => {
    expect(laid.map((entry) => entry.rank)).toEqual(laid.map((entry) => fixture.findIndex((one) => one.id === entry.id)))
    const ranked = fixture.map((entry) => ({ ...entry, rank: 100 }))
    expect(laidLast(ranked, packs).every((entry) => entry.rank === 100)).toBe(true)
  })

  it('lights for a typed word the row that the list lit before the packs were laid last', () => {
    for (const typed of ['agent', 'queue', 'a', 'api', 'architecture', 'stream']) {
      const before = searchLibrary(fixture, typed)
      const after = searchLibrary(laid, typed)
      expect(after.entries[after.best]?.id, typed).toBe(before.entries[before.best]?.id)
      expect(after.entries.map((entry) => entry.id).sort(), typed).toEqual(before.entries.map((entry) => entry.id).sort())
    }
  })

  it('finds the rows of such a pack by a word of its name too, behind every row found without it', () => {
    const found = searchLibrary(laid, 'first')
    expect(found.entries.map((entry) => entry.id)).toEqual(['gateway', 'agent'])
    expect(searchLibrary(fixture, 'first').entries).toEqual([])
  })
})

describe('a search’s matches with those of some titles last', () => {
  const laid = laidLast(fixture, [{ group: 'First maker', concepts: [{ id: 'agent' }] }])
  const after: LibraryEntry = { ...fixture[0], id: 'after', name: 'After', group: 'Door' }

  it('stand in the order they had, those under the titles after all the others, with the same closest match', () => {
    const found = { entries: [...laid, after], best: laid.length - 1, more: 3 }
    const ordered = withLast(found, ['First maker'])
    expect(ordered.entries.map((entry) => entry.id)).toEqual([...laid.slice(0, -1).map((entry) => entry.id), 'after', 'agent'])
    expect([ordered.entries[ordered.best].id, ordered.more]).toEqual(['agent', 3])
    expect(withLast({ entries: [...laid, after], best: 0 }, ['First maker']).best).toBe(0)
  })

  it('say that nothing is closest where nothing was', () => {
    expect(withLast({ entries: [], best: -1 }, ['First maker'])).toEqual({ entries: [], best: -1 })
  })
})

describe('the sections of installed packs, each told by its folder', () => {
  const shape = (id: string, name: string): ConceptSpec => ({ id, name, group: 'Tools', kind: 'box', label: name, hint: 'A shape of a pack' })
  /** The rows of installed packs: each pack by its folder and its name, its shapes by their names. */
  const installed = (...packs: Array<[folder: string, name: string, ...shapes: string[]]>): LibraryEntry[] =>
    groupedEntries(packs.map(([folder, name, ...shapes]) => ({ group: name, section: `packs/${folder}`, concepts: shapes.map((own) => shape(`x-${folder}.${own.toLowerCase()}`, own)) })))
  const app = groupedEntries(packGroups())

  it('gives a pack named as a section of the app or as “Recently used” a section of its own, after the app’s and with its own rows alone; the sections of the app are as they were', () => {
    const recent = recentEntries(app, ['agent'])
    for (const name of ['AWS', RECENT_SECTION, 'Agents', 'Kiro', 'Azure services']) {
      const list = sections([...app, ...installed(['mine', name, 'One', 'Two'])], recent)
      const last = list[list.length - 1]
      expect([last.group, last.title, last.rows.map((row) => row.entry.id)], name).toEqual(['packs/mine', name, ['x-mine.one', 'x-mine.two']])
      expect(list.slice(0, -1), name).toEqual(sections(app, recent))
      expect([sectionStart(list, 'packs/mine'), sectionAt(list, last.rows[1].index)], name).toEqual([last.rows[0].index, 'packs/mine'])
      expect(sectionIndex(['packs/mine'], list, false), name).toEqual([{ group: 'packs/mine', count: 2 }])
    }
  })

  it('keeps two packs of one name two sections, in the list and among the groups', () => {
    const twins = installed(['a', 'Twin', 'One'], ['b', 'Twin', 'One'])
    expect(sections(twins).map((section) => [section.group, section.title, section.rows.length])).toEqual([
      ['packs/a', 'Twin', 1],
      ['packs/b', 'Twin', 1],
    ])
    expect(groupsOf(twins)).toEqual(['packs/a', 'packs/b'])
  })

  it('lays a pack named as a cloud maker’s pack nowhere among the cloud makers', () => {
    const mine = installed(['mine', 'Azure services', 'Blob'])
    expect(withLast({ entries: [...mine, ...app], best: 0 }, ['Azure services']).entries[0].id).toBe('x-mine.blob')
  })

  it('lights for a typed word the row that the word lights with no pack installed, though a shape of a pack is named by that very word; the rows of the packs follow the rows of the app', () => {
    for (const word of ['agent', 'stage', 'open', 'tasks', 'queue']) {
      const alone = searchLibrary(app, word)
      const both = withInstalled(alone, searchLibrary(installed(['mine', 'Mine', word]), word))
      expect(both.entries[both.best].id, word).toBe(alone.entries[alone.best].id)
      expect(both.entries.slice(0, alone.entries.length), word).toEqual(alone.entries)
      expect(both.entries.slice(alone.entries.length).map((entry) => entry.id), word).toEqual([`x-mine.${word}`])
    }
  })

  it('lights a shape of an installed pack before a name of the app whose words are typed as one', () => {
    const alone = searchLibrary(app, 'agentteam')
    const both = withInstalled(alone, searchLibrary(installed(['mine', 'Mine', 'Agentteam']), 'agentteam'))
    expect(alone.entries[alone.best].id).toBe('abstract-agent-team')
    expect(both.entries[both.best].id).toBe('x-mine.agentteam')
  })

  it('lights a shape of an installed pack only where the word finds no shape of the app', () => {
    const none = searchLibrary(app, 'zzgizmo')
    expect(none.best).toBe(-1)
    const found = withInstalled(none, searchLibrary(installed(['mine', 'Mine', 'Other', 'Zzgizmo']), 'zzgizmo'))
    expect(found.entries[found.best].id).toBe('x-mine.zzgizmo')
    expect(withInstalled(none, searchLibrary(installed(['mine', 'Mine', 'Other']), 'zzgizmo'))).toEqual({ entries: [], best: -1 })
  })
})
