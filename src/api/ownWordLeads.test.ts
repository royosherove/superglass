import { describe, expect, it, vi } from 'vitest'
import { arrivalOf } from '../model/arrivals'
import { conceptById, SHIPPED_PACKS } from '../model/defaults'
import { roomFor } from '../testing/time'
import { findConcepts, listConcepts, wordFound } from './catalogue'
import type { FoundBy } from './catalogue'
import { wordsOf } from './searchWords'

/** The rule as the rows switch it, and what the search read of the list of the packs of the app. */
const rule = vi.hoisted(() => ({ on: true, since: (_arrival: number): boolean => false, packsRead: 0 }))

// The search as it stood is the search with the rule switched off: the one function that says since which pack the letters count least, stood in.
vi.mock('../model/arrivals', async (original) => {
  const actual = await original<typeof import('../model/arrivals')>()
  rule.since = actual.packLettersCountLeast
  return { ...actual, packLettersCountLeast: (arrival: number): boolean => rule.on && actual.packLettersCountLeast(arrival) }
})

// Every read of a pack in the list of the packs of the app is counted: the list itself, behind a counter and otherwise as it is.
vi.mock('../model/defaults', async (original) => {
  const actual = await original<typeof import('../model/defaults')>()
  const { countingList } = await import('../testing/countingList')
  return { ...actual, SHIPPED_PACKS: countingList(actual.SHIPPED_PACKS, () => rule.packsRead++) }
})

const TITLE = 'text-blocks-title'
/** The shapes that came into the pack after Title: the name of the first says “block” itself. */
const CODE_BLOCK = 'text-blocks-code-block'
const TERMINAL = 'text-blocks-terminal'
const firstThree = (typed: string): string[] =>
  findConcepts(typed)
    .slice(0, 3)
    .map((concept) => concept.id)

/**
 * The typings of one word that Title holds only in the letters of the id of its pack, each with the first three answers: the shapes that bear the
 * word themselves lead, the Code block of the same pack among them where its name or the rest of its id holds the letters, and Title stands
 * under them.
 */
const OWN_WORD_LEADS: readonly (readonly [typed: string, ...answers: string[]])[] = [
  ['blo', CODE_BLOCK, 'azure-blob-storage', 'human-in-the-loop'],
  ['bloc', CODE_BLOCK, 'human-in-the-loop', TITLE],
  ['block', CODE_BLOCK, 'aws-elastic-block-store', 'human-in-the-loop'],
  ['blocks', 'human-in-the-loop', TITLE, CODE_BLOCK],
  ['lock', CODE_BLOCK, 'human-in-the-loop', 'everyday-door-key'],
  ['locks', 'human-in-the-loop', TITLE, CODE_BLOCK],
  ['ocks', 'human-in-the-loop', TITLE, CODE_BLOCK],
  ['-bl', CODE_BLOCK, 'azure-blob-storage', TITLE],
  ['-blo', CODE_BLOCK, 'azure-blob-storage', TITLE],
  ['-bloc', CODE_BLOCK, TITLE, TERMINAL],
  ['-block', CODE_BLOCK, TITLE, TERMINAL],
]

/** The same for the shapes of the pack “Everyday things”: letters that they hold in the id of their pack alone, which older shapes hold in a hint. */
const EVERYDAY_STANDS_UNDER: readonly (readonly [typed: string, ...answers: string[]])[] = [
  ['ever', 'agent-session', 'on-call', 'inbox'],
  ['every', 'agent-session', 'inbox', 'agent-console'],
  ['very', 'agent-session', 'inbox', 'agent-console'],
]

/** Typings that Title answers by a word of its own, by the id of its pack typed whole or not at all: their first answer stays, and the two shapes that came into the pack after it stand under it for the name and the id of the pack. */
const STAYS: readonly (readonly [typed: string, ...answers: string[]])[] = [
  // Under it stands the shape that holds these letters inside a word of its name.
  ['title', TITLE, 'abstract-plan-entitlement'],
  ['heading', TITLE],
  ['text blocks', TITLE, CODE_BLOCK, TERMINAL],
  ['text-blocks', TITLE, CODE_BLOCK, TERMINAL],
  ['text-blocks-title', TITLE, 'aws-bedrock-titan-text-embeddings', 'aws-textract'],
  ['text', 'sms', 'aws-bedrock-titan-text-embeddings', 'context-compaction'],
  ['large', 'data-warehouse', TITLE, 'gcp-bigquery'],
  ['part', 'data-parts-record', 'data-parts-key', 'data-parts-pointer'],
]

describe('who answers a search for a word that a shape holds only in the letters of the id of its pack', () => {
  it.each(OWN_WORD_LEADS)('lists for “%s” the shapes that bear the word themselves first and Title under them', (typed, ...answers) => {
    expect(firstThree(typed)).toEqual(answers)
  })

  it.each(EVERYDAY_STANDS_UNDER)('lists for “%s” the older shapes before those of the pack “Everyday things”', (typed, ...answers) => {
    expect(firstThree(typed)).toEqual(answers)
  })

  it.each(STAYS)('lists for “%s” what it listed before', (typed, ...answers) => {
    expect(firstThree(typed)).toEqual(answers)
  })
})

describe('how one typed word counts for a shape', () => {
  /** A made-up shape of a made-up pack whose letters count least. */
  const WINCH: FoundBy = { title: 'harbour-cranes-winch winch winch', rest: 'docks a drum that hauls a rope box', everyday: ['capstan', 'hoist'], pack: 'harbour-cranes' }
  const count = (word: string, by: FoundBy): number => wordFound(word, by).count

  it('counts 1 a word that the title holds only inside the letters of the id of the pack, and takes it as written', () => {
    expect(['crane', 'cranes', 'arbo', 'harbour', 'r-c', 'harbour-crane'].map((word) => wordFound(word, WINCH))).toEqual(Array.from({ length: 6 }, () => ({ count: 1, written: true })))
  })

  it('counts 2 the same word where the hint holds it or an everyday word begins with it', () => {
    expect(count('crane', { ...WINCH, rest: 'docks a drum on a crane box' })).toBe(2)
    expect(count('crane', { ...WINCH, everyday: ['cranes'] })).toBe(2)
    expect(wordFound('cap', WINCH)).toEqual({ count: 2, written: false })
  })

  it('counts 4 a word that the rest of the id, the name or the label holds, the id of the pack whole, and a word that reaches past its letters', () => {
    expect(['winch', 'n', 'harbour-cranes', 'cranes-winch', 's-w', 'harbour-cranes-winch', '-'].map((word) => count(word, WINCH))).toEqual([4, 4, 4, 4, 4, 4, 4])
    expect(count('crane', { ...WINCH, title: 'harbour-cranes-winch crane winch' })).toBe(4)
  })

  it('counts 4 as before for a shape of a pack that keeps its typings and for a shape of no pack', () => {
    const noPack: FoundBy = { ...WINCH, pack: undefined }
    expect(['crane', 'arbo', 'winch', 'harbour-cranes'].map((word) => count(word, noPack))).toEqual([4, 4, 4, 4])
    expect(count('block', { title: 'x-text-blocks.title title title', rest: 'a line of words', everyday: [] })).toBe(4)
  })

  it('counts the word that a typed word stands for alike: 1 inside the letters of the pack alone, 3 elsewhere in the title', () => {
    const easel: FoundBy = { title: 'notebook-stands-easel easel easel', rest: 'holds a canvas box', everyday: [], pack: 'notebook-stands' }
    expect(wordFound('jupyter', easel)).toEqual({ count: 1, written: true })
    expect(count('jupyter', { ...easel, pack: undefined })).toBe(3)
    expect(count('jupyter', { ...easel, title: 'notebook-stands-notebook-rack rack rack' })).toBe(3)
  })

  it('counts nothing for a word that no text holds: two hyphens, and the words that every object answers to', () => {
    expect(['--', '__proto__', 'constructor', 'tostring', 'hasownproperty'].map((word) => wordFound(word, WINCH))).toEqual(Array.from({ length: 5 }, () => ({ count: 0, written: false })))
  })

  it('counts a word of 200 letters inside the letters of a pack as any other', () => {
    const long = 'q'.repeat(220)
    expect(count('q'.repeat(200), { title: `${long}-yard yard yard`, rest: '', everyday: [], pack: long })).toBe(1)
  })
})

describe('what the rule moves in the whole catalogue', () => {
  const ids = (typed: string): string[] => findConcepts(typed).map((concept) => concept.id)
  const asItStood = (typed: string): string[] => {
    rule.on = false
    try {
      return ids(typed)
    } finally {
      rule.on = true
    }
  }
  const parts = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word !== '')
  const beginnings = (text: string): string[] => Array.from({ length: text.length }, (_, to) => text.slice(0, to + 1))
  const runsOf = (text: string): string[] => beginnings(text).flatMap((_, from) => beginnings(text.slice(from)))
  /** A chooser that gives the same numbers at every run. */
  const seeded = (seed: number): ((below: number) => number) => {
    let state = seed
    return (below) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return Math.floor((state / 2 ** 32) * below)
    }
  }
  const MOVED = [...OWN_WORD_LEADS, ...EVERYDAY_STANDS_UNDER].map(([typed]) => typed)
  /** Typings that were asked when Title came, each with every beginning of it, and the words that every object answers to. */
  const ASKED = ['titles', 'heading', 'headline', 'header', 'banner', 'caption', 'text blocks', 'monospace', 'note', 'label', 'name', 'words', 'one', 'large', 'line', 'the', 'font', 'of', 'drawing', 'or', 'part', 'it', 'far', 'reads']
  const WHOLE = ['Title', 'TITLE', 'text blocks title', 'title text', 'big text', 'large text', 'heading text', 'code', 'code block', 'terminal', '__proto__', 'constructor', 'toString', '-', '--']
  /** Sixty words that each lie inside the letters of the id of the pack. */
  const SIXTY = Array.from({ length: 60 }, (_, at) => ['te', 'ex', 'xt', 'bl', 'lo', 'oc', 'ck', 'ks'][at % 8]).join(' ')

  function walk(): string[] {
    const all = listConcepts()
    const words = new Set(all.flatMap((concept) => parts(`${concept.id} ${concept.name} ${concept.label} ${conceptById(concept.id)?.words ?? ''} ${concept.hint} ${concept.group} ${concept.kind}`)))
    for (const pack of SHIPPED_PACKS) for (const word of parts(`${pack.id} ${pack.name}`)) words.add(word)
    const others = ['s', ...[...words].sort()]
    const pick = seeded(2955)
    const beside = MOVED.flatMap((moved) => ['s', ...Array.from({ length: 24 }, () => others[pick(others.length)])].flatMap((other) => [`${moved} ${other}`, `${other} ${moved}`]))
    const runs = runsOf('text-blocks').filter((run) => !MOVED.includes(run) && /[a-z]/.test(run))
    const twoRuns = Array.from({ length: 240 }, () => `${runs[pick(runs.length)]} ${runs[pick(runs.length)]}`)
    return [
      ...new Set([
        ...[...words].flatMap(beginnings),
        ...all.map((concept) => concept.id),
        ...SHIPPED_PACKS.map((pack) => pack.id),
        ...runsOf(TITLE),
        ...ASKED.flatMap(beginnings),
        ...WHOLE,
        ...MOVED,
        ...beside,
        ...twoRuns,
        SIXTY,
      ]),
    ]
  }

  // Each typing is searched twice. By measure about 20 seconds alone, and up to three times that beside the other files of a whole check.
  it('finds the same shapes for every typing, and moves a first answer only where a shape that holds a word in the letters of its pack alone led', () => {
    const underRule = new Set(SHIPPED_PACKS.flatMap((pack) => pack.shapes.map((shape) => shape.id)).filter((shape) => rule.since(arrivalOf(shape) ?? 0)))
    const others = (list: readonly string[], but?: string): string => list.filter((id) => !underRule.has(id) && id !== but).join(' ')
    const typings = walk()
    const oneWord = new Set(typings.filter((typed) => wordsOf(typed).length === 1))
    const faults: string[] = []
    const moved: string[] = []
    for (const typed of typings) {
      const now = ids(typed)
      const stood = asItStood(typed)
      if ([...now].sort().join(' ') !== [...stood].sort().join(' ')) faults.push(`${typed}: finds other shapes`)
      if (now[0] === stood[0]) {
        if (others(now) !== others(stood)) faults.push(`${typed}: lists the other shapes in another order`)
        continue
      }
      moved.push(typed)
      if (!underRule.has(stood[0])) faults.push(`${typed}: ${stood[0]} led and ${now[0]} leads`)
      if (others(now, now[0]) !== others(stood, now[0])) faults.push(`${typed}: lists the shapes under ${now[0]} in another order`)
    }
    expect(faults).toEqual([])
    expect(moved.filter((typed) => oneWord.has(typed)).sort()).toEqual([...MOVED].sort())
    expect(oneWord.size).toBeGreaterThan(5000)
    expect(typings.length - oneWord.size).toBeGreaterThan(600)
  }, roomFor(60))

  it('reads the list of the packs of the app for the first search and for none of the hundred after it', () => {
    findConcepts('block')
    const read = rule.packsRead
    for (let n = 0; n < 100; n++) findConcepts(['block', 'title', 'text blocks', 'crane'][n % 4])
    expect(read).toBeGreaterThan(0)
    expect(rule.packsRead).toBe(read)
  })
})
