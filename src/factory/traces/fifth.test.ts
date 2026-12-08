import { describe, expect, it } from 'vitest'
import { readFactory } from '../engine'
import { agentSays, modelSays, otlpOf, toolSays } from './fixtures'
import type { MadeSpan } from './fixtures'
import { foldName, namesToKeep, placeTrace, sayNotKept, TRACE_NAMES_FACT } from './index'
import { drawing, fileOf } from './testkit'
import type { DrawingOptions } from './testkit'
import type { NamesToKeep, Placing } from './types'

// What the third independent look at this folder's second sitting found, held here: a person's word that cannot
// be kept, for a name that ANOTHER shape keeps. They are told "the next trace asks for it again", and it did not:
// the name stood on the old shape again, with nothing asked. Every file is MADE UP.

/** A shape that keeps the name "lookup", one that keeps none, and a third. */
const PLACES: DrawingOptions = {
  without: ['bedrock', 'search', 'send'],
  more: [['old', 'Old place', 'mcp-server'], ['new', 'New place', 'mcp-server'], ['third', 'Third place', 'mcp-server']],
  facts: { old: { [TRACE_NAMES_FACT]: 'lookup' } },
}
/** A fact with no room for one name more: 199 of the 200 characters a fact may have. */
const FULL = [...Array.from({ length: 12 }, (_, k) => `name_number_${String(k).padStart(2, '0')}`), 'abcdefg'].join(', ')

/** The facts of a drawing with what `namesToKeep` answers written into them as the door writes it: a fact with no name left is taken away. */
function written(opts: DrawingOptions, keep: NamesToKeep): DrawingOptions {
  const facts: Record<string, Record<string, string>> = { ...opts.facts }
  for (const fact of keep.facts) {
    const next = { ...facts[fact.shape] }
    if (fact.value === '') delete next[TRACE_NAMES_FACT]
    else next[TRACE_NAMES_FACT] = fact.value
    facts[fact.shape] = next
  }
  return { ...opts, facts }
}

/** A file placed with a person's words, what is answered written into the drawing, and the file placed again as the NEXT trace is: with no word of theirs. */
function keptAndAgain(spans: readonly MadeSpan[], opts: DrawingOptions, choices: ReadonlyMap<string, string | null>) {
  const graph = readFactory(drawing(opts))
  // A service that no shape is called as: a step that no fact finds asks, and is not guessed onto the agent by its service.
  const file = fileOf(otlpOf(spans, { service: 'svc' }), 'word.otlp.json')
  const first = placeTrace(file, graph, { choices })
  const keep = namesToKeep(first, graph)
  const second = placeTrace(file, readFactory(drawing(written(opts, keep))))
  const say = sayNotKept(keep.notKept.length, keep.notKept.filter((one) => one.stays !== undefined).length)
  return { first, keep, second, say }
}
const row = (placing: Placing, name: string) => placing.rows.find((one) => one.name === name)
const where = (placing: Placing) => placing.rows.map((one) => [one.what, one.name, one.shape, one.how])

const AGENT: MadeSpan = { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') }
const tool = (name: string, from = 1000): MadeSpan => ({ name: `execute_tool ${name}`, from, to: from + 400, parent: 0, says: toolSays(name) })
const step = (name: string, from = 6000): MadeSpan => ({ name, from, to: from + 400, parent: 0 })

describe('a person\'s word that cannot be kept, for a name that another shape keeps', () => {
  it('no room on the new shape: the name leaves the old shape\'s fact, and the next trace asks, as the sentence says', () => {
    const opts: DrawingOptions = { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: 'LOOKUP' }, new: { [TRACE_NAMES_FACT]: FULL } } }
    expect(FULL).toHaveLength(199)
    const got = keptAndAgain([AGENT, tool('LOOKUP')], opts, new Map([['LOOKUP', 'new']]))
    expect(row(got.first, 'LOOKUP')).toMatchObject({ shape: 'new', how: 'you' })
    expect(got.keep).toEqual({ facts: [{ shape: 'old', value: '', added: [], removed: ['LOOKUP'] }], notKept: [{ name: 'LOOKUP', why: 'room' }] })
    expect(got.say).toBe('1 name cannot be kept with the diagram: the next trace asks for it again.')
    expect(row(got.second, 'LOOKUP')).toMatchObject({ shape: null, how: 'none' })
  })

  it('not plain, or longer than 60 characters: the same, and the other names of the old shape\'s fact stay', () => {
    const long = `lookup ${'z'.repeat(60)}`
    const opts: DrawingOptions = { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: `fetch, lookup, Lookup, ${long}, find` } } }
    const got = keptAndAgain([AGENT, tool('<lookup>'), tool(long, 2000)], opts, new Map([['<lookup>', 'new'], [long, 'third']]))
    expect(got.keep).toEqual({
      facts: [{ shape: 'old', value: 'fetch, find', added: [], removed: ['lookup', 'Lookup', long] }],
      notKept: [{ name: '<lookup>', why: 'plain' }, { name: long, why: 'plain' }],
    })
    expect(got.say).toBe('2 names cannot be kept with the diagram: the next trace asks for them again.')
    expect(row(got.second, '<lookup>')).toMatchObject({ shape: null, how: 'none' })
    expect(row(got.second, long)).toMatchObject({ shape: null, how: 'none' })
  })

  it('alike, and the other name stands on the shape that keeps it: nothing is taken out, the name is answered with that shape, and the sentence says where it goes', () => {
    // The tool "LOOKUP" and the step "lookup" read alike; Old place keeps "lookup", and the person moves the tool alone.
    const got = keptAndAgain([AGENT, tool('LOOKUP'), step('lookup')], PLACES, new Map([['tool\nLOOKUP', 'new']]))
    expect(where(got.first)).toEqual([['agent', 'Support agent', 'agent', 'name'], ['tool', 'LOOKUP', 'new', 'you'], ['step', 'lookup', 'old', 'kept']])
    expect(got.keep).toEqual({ facts: [], notKept: [{ name: 'LOOKUP', why: 'alike', stays: 'old' }] })
    expect(got.say).toBe('1 name cannot be kept with the diagram: the next trace puts it back where the diagram keeps it.')
    // What the sentence says is what the next trace does: the tool is on Old place again by the fact, and the step never moved.
    expect(row(got.second, 'LOOKUP')).toMatchObject({ shape: 'old', how: 'kept' })
    expect(row(got.second, 'lookup')).toMatchObject({ shape: 'old', how: 'kept' })
  })

  it('alike, and the person put the other name on the shape that keeps it themselves: the same', () => {
    const got = keptAndAgain([AGENT, tool('LOOKUP'), step('lookup')], PLACES, new Map([['tool\nLOOKUP', 'new'], ['step\nlookup', 'old']]))
    expect(got.keep).toEqual({ facts: [], notKept: [{ name: 'LOOKUP', why: 'alike', stays: 'old' }] })
    expect(row(got.second, 'LOOKUP')).toMatchObject({ shape: 'old', how: 'kept' })
  })

  it('alike, and the person moved every name that reads so off the shape that keeps it: the name is taken out, and the next trace asks for both', () => {
    const got = keptAndAgain([AGENT, tool('LOOKUP'), step('lookup')], PLACES, new Map([['tool\nLOOKUP', 'new'], ['step\nlookup', 'third']]))
    expect(got.keep).toEqual({
      facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }],
      notKept: [{ name: 'LOOKUP', why: 'alike' }, { name: 'lookup', why: 'alike' }],
    })
    expect(got.say).toBe('2 names cannot be kept with the diagram: the next trace asks for them again.')
    expect(row(got.second, 'LOOKUP')).toMatchObject({ shape: null, how: 'none' })
    expect(row(got.second, 'lookup')).toMatchObject({ shape: null, how: 'none' })
    // One of the two left with no shape: the other one's word still takes the name out.
    const left = keptAndAgain([AGENT, tool('LOOKUP'), step('lookup')], PLACES, new Map([['tool\nLOOKUP', 'new'], ['step\nlookup', null]]))
    expect(left.keep).toEqual({ facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }], notKept: [{ name: 'LOOKUP', why: 'alike' }] })
  })

  it('alike, and two shapes keep the name: no rule reads either, so nothing is taken out and the next trace asks', () => {
    // One of two taken out would make the other the one that is found, and put every name that reads so there.
    const opts: DrawingOptions = { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: 'lookup' }, third: { [TRACE_NAMES_FACT]: 'Lookup' } } }
    const got = keptAndAgain([AGENT, tool('LOOKUP'), step('lookup')], opts, new Map([['tool\nLOOKUP', 'new']]))
    expect(where(got.first)).toEqual([['agent', 'Support agent', 'agent', 'name'], ['tool', 'LOOKUP', 'new', 'you'], ['step', 'lookup', null, 'none']])
    expect(got.keep).toEqual({ facts: [], notKept: [{ name: 'LOOKUP', why: 'alike' }] })
    expect(where(got.second)).toEqual([['agent', 'Support agent', 'agent', 'name'], ['tool', 'LOOKUP', null, 'none'], ['step', 'lookup', null, 'none']])
    // The shape the person chose keeps it too, beside another: the same.
    const both: DrawingOptions = { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: 'lookup' }, new: { [TRACE_NAMES_FACT]: 'Lookup' } } }
    const here = keptAndAgain([AGENT, tool('LOOKUP'), step('lookup')], both, new Map([['tool\nLOOKUP', 'new']]))
    expect(here.keep).toEqual({ facts: [], notKept: [{ name: 'LOOKUP', why: 'alike' }] })
    expect(where(here.second)).toEqual(where(got.second))
  })

  it('a guess that is not plain is said, and takes nothing out', () => {
    // The model lands on Bedrock by who serves it; its name is not plain, and no other shape keeps it.
    const got = keptAndAgain([AGENT, { name: 'chat', from: 1000, to: 2000, parent: 0, says: modelSays('model<1>') }], { without: ['search', 'send'], more: [['old', 'Old place', 'mcp-server']], facts: { old: { [TRACE_NAMES_FACT]: 'lookup' } } }, new Map())
    expect(row(got.first, 'model<1>')).toMatchObject({ shape: 'bedrock', how: 'provider', guess: true })
    expect(got.keep).toEqual({ facts: [], notKept: [{ name: 'model<1>', why: 'plain' }] })
  })
})

describe('the sentence of the names that cannot be kept', () => {
  it('says what the next trace does with them: asks, or puts them back where the diagram keeps them', () => {
    expect(sayNotKept(0)).toBe('')
    expect(sayNotKept(0, 3)).toBe('')
    expect(sayNotKept(1)).toBe('1 name cannot be kept with the diagram: the next trace asks for it again.')
    expect(sayNotKept(2)).toBe('2 names cannot be kept with the diagram: the next trace asks for them again.')
    expect(sayNotKept(2, 0)).toBe(sayNotKept(2))
    expect(sayNotKept(1, 1)).toBe('1 name cannot be kept with the diagram: the next trace puts it back where the diagram keeps it.')
    expect(sayNotKept(2, 2)).toBe('2 names cannot be kept with the diagram: the next trace puts them back where the diagram keeps them.')
    expect(sayNotKept(3, 1)).toBe('3 names cannot be kept with the diagram: the next trace asks for 2 of them again and puts 1 back where the diagram keeps it.')
    expect(sayNotKept(3, 2)).toBe('3 names cannot be kept with the diagram: the next trace asks for 1 of them again and puts 2 back where the diagram keeps them.')
    expect(sayNotKept(1200, 1)).toBe('1,200 names cannot be kept with the diagram: the next trace asks for 1,199 of them again and puts 1 back where the diagram keeps it.')
  })

  it('never says of more names than there are that they stay, and reads a count that is no count as none', () => {
    expect(sayNotKept(2, 5)).toBe(sayNotKept(2, 2))
    expect(sayNotKept(2, -1)).toBe(sayNotKept(2))
    expect(sayNotKept(2, Number.NaN)).toBe(sayNotKept(2))
  })
})

/** A small generator of numbers that is the same every time (mulberry32). */
function numbers(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('for made traces: what a person is told of a name that cannot be kept is what the next trace does', () => {
  it('600 made traces of names that read alike, on drawings that keep some of them and have full facts, with a person\'s words', () => {
    const NAMES = ['lookup', 'LOOKUP', 'Lookup!', '<lookup>', 'send_reply', 'send-reply', 'Send Reply', 'search_orders', `lookup ${'z'.repeat(60)}`, 'probe', '--']
    const KEPT = ['lookup', 'Lookup', 'send reply', 'send_reply', 'probe', 'search-orders']
    const SHAPES: Array<[string, string, string]> = [['x1', 'Old place', 'mcp-server'], ['x2', 'New place', 'mcp-server'], ['x3', 'Third place', 'mcp-server'], ['x4', 'Side', 'mcp-server']]
    const faults: unknown[] = []
    const seen = { stays: 0, asks: 0, takenOutUnkept: 0, room: 0, plain: 0, alike: 0, kept: 0 }
    for (let seed = 1; seed <= 600; seed++) {
      const r = numbers(seed)
      const pick = <V>(list: readonly V[]): V => list[Math.floor(r() * list.length)]
      const spans: MadeSpan[] = [AGENT]
      const count = 2 + Math.floor(r() * 5)
      for (let k = 0; k < count; k++) {
        const from = 1000 + k * 500
        if (r() < 0.6) spans.push({ name: 'execute_tool', from, to: from + 300, parent: 0, says: toolSays(pick(NAMES)) })
        else spans.push({ name: pick(NAMES), from, to: from + 300, parent: 0 })
      }
      // The drawing: no shape is called as a name of the trace is, some keep names (one name on two shapes too), some facts are full.
      const more = SHAPES.filter(() => r() < 0.8)
      const ids = more.map(([id]) => id)
      const facts: Record<string, Record<string, string>> = {}
      for (const id of ids) {
        const dice = r()
        if (dice < 0.45) facts[id] = { [TRACE_NAMES_FACT]: [pick(KEPT), ...(r() < 0.4 ? [pick(KEPT)] : [])].join(', ') }
        else if (dice < 0.65) facts[id] = { [TRACE_NAMES_FACT]: FULL }
      }
      const opts: DrawingOptions = { without: ['bedrock', 'search', 'send'], more, facts }
      const graph = readFactory(drawing(opts))
      const file = fileOf(otlpOf(spans, { service: pick(['support-agent', 'svc']) }), 'made.otlp.json')
      const asked = placeTrace(file, graph)
      const choices = new Map<string, string | null>()
      for (const one of asked.rows) if (ids.length > 0 && r() < 0.45) choices.set(one.key, r() < 0.15 ? null : pick(ids))
      const first = placeTrace(file, graph, { choices })
      const keep = namesToKeep(first, graph)
      // The next trace, in a browser that remembers what the person left with no shape and nothing else of theirs.
      const leftOut = new Map<string, string | null>()
      for (const one of first.rows) if (one.how === 'you' && one.shape === null) leftOut.set(one.key, null)
      const second = placeTrace(file, readFactory(drawing(written(opts, keep))), { choices: leftOut })
      const now = (key: string) => second.rows.find((one) => one.key === key)
      const unkept = new Map(keep.notKept.map((one) => [one.name, one]))
      const takenOut = new Set(keep.facts.flatMap((fact) => (fact.removed ?? []).map(foldName)))
      seen.kept += keep.facts.reduce((sum, fact) => sum + fact.added.length, 0)
      first.rows.forEach((was, at) => {
        const next = now(was.key)
        const fold = first.folds?.[at] ?? foldName(was.name)
        const one = was.how === 'you' && was.shape !== null ? unkept.get(was.name) : undefined
        if (one) {
          seen[one.why]++
          if (one.stays !== undefined) {
            // Told "the next trace puts it back where the diagram keeps it": it does.
            seen.stays++
            if (next?.shape !== one.stays || next.how !== 'kept') faults.push([seed, 'said to stay, and does not', was.name, one, next?.shape, next?.how])
          } else {
            // Told "the next trace asks for it again": no fact puts it on another shape than the person chose.
            seen.asks++
            if (takenOut.has(fold)) seen.takenOutUnkept++
            if (next?.how === 'kept' && next.shape !== was.shape) faults.push([seed, 'said to ask, and a fact places it', was.name, one, next.shape, opts.facts, keep.facts])
          }
        } else if (was.how !== 'you' && takenOut.has(fold) && next?.shape !== was.shape) {
          // A name that was taken out of a fact moves no name the person did not place.
          faults.push([seed, 'a name that was taken out moved another', was.what, was.name, was.shape, was.how, next?.shape, next?.how, keep])
        }
      })
      for (const fact of keep.facts) if (fact.value.length > 200) faults.push([seed, 'a fact over its limit', fact])
    }
    expect(faults.slice(0, 3)).toEqual([])
    // The trial means something: each way a word cannot be kept was met, names stayed, and names were taken out for a word that was not kept.
    expect(seen.stays).toBeGreaterThan(10)
    expect(seen.asks).toBeGreaterThan(100)
    expect(seen.takenOutUnkept).toBeGreaterThan(20)
    expect(seen.room).toBeGreaterThan(20)
    expect(seen.plain).toBeGreaterThan(20)
    expect(seen.alike).toBeGreaterThan(20)
    expect(seen.kept).toBeGreaterThan(100)
  })
})
