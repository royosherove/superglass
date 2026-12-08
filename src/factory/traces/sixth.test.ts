import { describe, expect, it } from 'vitest'
import { readFactory } from '../engine'
import { agentSays, otlpOf, toolSays } from './fixtures'
import type { MadeSpan } from './fixtures'
import { foldName, namesToKeep, placeTrace, recordOf, reportOf, sayNotKept, TRACE_NAMES_FACT } from './index'
import { drawing, fileOf } from './testkit'
import type { DrawingOptions } from './testkit'
import { isRefusal } from './types'
import type { NamesToKeep, Placing } from './types'

// A person's "No shape" for a name that a shape KEEPS, held here. One place answers
// what a person's words do to the names shapes keep: `namesToKeep`, handed the words of the table. The name
// leaves the fact that holds it, so that the diagram does not put it back on the old shape for whoever opens it
// next; but never where another name of the same trace that reads as it stands on that shape by that fact, and
// never for a "No shape" that a browser only remembers. Every file is MADE UP.

/** A shape that keeps the name "lookup", one that keeps none, and a third. */
const PLACES: DrawingOptions = {
  without: ['bedrock', 'search', 'send'],
  more: [['old', 'Old place', 'mcp-server'], ['new', 'New place', 'mcp-server'], ['third', 'Third place', 'mcp-server']],
  facts: { old: { [TRACE_NAMES_FACT]: 'lookup' } },
}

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

/** The names the door remembers in the browser: every row with no shape, a step only where the person said so. */
const remembered = (placing: Placing, choices: ReadonlyMap<string, string | null>): string[] =>
  placing.rows.filter((one) => one.shape === null && one.more === undefined && (one.what !== 'step' || choices.get(one.key) === null)).map((one) => one.name)

/**
 * A file placed with a person's words, what is answered of them (the words handed in, as the door hands them)
 * written into the drawing, and the file placed again as the NEXT trace is: `elsewhere`, by whoever opens the
 * diagram in another browser (no word of the person's), and `here`, in the browser that remembers the names they
 * left with no shape. `leftOut`: names that browser remembered before, of which nothing is said in this table.
 */
function saidAndAgain(spans: readonly MadeSpan[], opts: DrawingOptions, choices: ReadonlyMap<string, string | null>, leftOut: readonly string[] = []) {
  const graph = readFactory(drawing(opts))
  // A service that no shape is called as: a step that no fact finds asks, and is not guessed onto the agent by its service.
  const file = fileOf(otlpOf(spans, { service: 'svc' }), 'word.otlp.json')
  const first = placeTrace(file, graph, { choices, leftOut })
  const keep = namesToKeep(first, graph, { choices })
  const after = readFactory(drawing(written(opts, keep)))
  const elsewhere = placeTrace(file, after)
  const here = placeTrace(file, after, { leftOut: [...leftOut, ...remembered(first, choices)] })
  return { graph, file, first, keep, elsewhere, here }
}
const row = (placing: Placing, name: string) => placing.rows.find((one) => one.name === name)
const where = (placing: Placing) => placing.rows.map((one) => [one.what, one.name, one.shape, one.how])

const AGENT: MadeSpan = { name: 'invoke_agent Support agent', from: 0, to: 20_000, says: agentSays('Support agent') }
const tool = (name: string, from = 1000): MadeSpan => ({ name: `execute_tool ${name}`, from, to: from + 400, parent: 0, says: toolSays(name) })
const step = (name: string, from = 6000): MadeSpan => ({ name, from, to: from + 400, parent: 0 })
const NOTHING: NamesToKeep = { facts: [], notKept: [] }

describe('a person\'s "No shape" for a name that a shape keeps', () => {
  it('the name leaves that shape\'s fact: whoever opens the diagram next is asked, and this browser remembers the word', () => {
    const got = saidAndAgain([AGENT, tool('LOOKUP')], PLACES, new Map([['tool\nLOOKUP', null]]))
    expect(row(got.first, 'LOOKUP')).toMatchObject({ shape: null, how: 'you' })
    // No name is left in the fact: the door takes the fact away. Nothing "cannot be kept": no word is said of it.
    expect(got.keep).toEqual({ facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }], notKept: [] })
    expect(row(got.elsewhere, 'LOOKUP')).toMatchObject({ shape: null, how: 'none' })
    expect(row(got.here, 'LOOKUP')).toMatchObject({ shape: null, how: 'you' })
  })

  it('every spelling that reads as it goes, and the other names of the fact stay; a word said by the row\'s name is a word too', () => {
    const opts: DrawingOptions = { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: 'fetch, lookup, Lookup, find' } } }
    const answer: NamesToKeep = { facts: [{ shape: 'old', value: 'fetch, find', added: [], removed: ['lookup', 'Lookup'] }], notKept: [] }
    expect(saidAndAgain([AGENT, tool('LOOKUP')], opts, new Map([['tool\nLOOKUP', null]])).keep).toEqual(answer)
    expect(saidAndAgain([AGENT, tool('LOOKUP')], opts, new Map([['LOOKUP', null]])).keep).toEqual(answer)
    // The row's key is looked up before its name, as placing looks a word up: the key's word is the one that counts.
    const graph = readFactory(drawing(opts))
    const file = fileOf(otlpOf([AGENT, tool('LOOKUP')], { service: 'svc' }), 'word.otlp.json')
    const placing = placeTrace(file, graph, { choices: new Map([['tool\nLOOKUP', null]]) })
    expect(namesToKeep(placing, graph, { choices: new Map<string, string | null>([['tool\nLOOKUP', null], ['LOOKUP', 'new']]) })).toEqual(answer)
  })

  it('only a word that is handed in: with nothing handed in no "No shape" is answered, and what a browser only remembers takes nothing out', () => {
    const graph = readFactory(drawing(PLACES))
    const file = fileOf(otlpOf([AGENT, tool('LOOKUP'), step('lookup')], { service: 'svc' }), 'word.otlp.json')
    const choices = new Map<string, string | null>([['tool\nLOOKUP', null], ['step\nlookup', null]])
    const placing = placeTrace(file, graph, { choices })
    // The answer as it was before this rule, for a seat that hands in nothing: its own step is not done twice.
    expect(namesToKeep(placing, graph)).toEqual(NOTHING)
    expect(namesToKeep(placing, graph, {})).toEqual(NOTHING)
    expect(namesToKeep(placing, graph, { choices })).toEqual({ facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }], notKept: [] })
    // One of the two words handed in: the other row is "by you" with no shape as well, and is no word said now.
    expect(namesToKeep(placing, graph, { choices: new Map([['tool\nLOOKUP', null]]) })).toEqual({ facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }], notKept: [] })
    // A name the browser remembers as left out (rule 1 says "by you" of it), with nothing said in this table: the
    // fact written into the diagram since then stands. What one browser remembers does not edit the diagram.
    const before = saidAndAgain([AGENT, tool('LOOKUP')], PLACES, new Map(), ['LOOKUP'])
    expect(row(before.first, 'LOOKUP')).toMatchObject({ shape: null, how: 'you' })
    expect(before.keep).toEqual(NOTHING)
    expect(row(before.elsewhere, 'LOOKUP')).toMatchObject({ shape: 'old', how: 'kept' })
    expect(row(before.here, 'LOOKUP')).toMatchObject({ shape: null, how: 'you' })
    // A word for a row that stands on a shape in the placing that is handed in is no "No shape" of that placing.
    const asked = placeTrace(file, graph)
    expect(row(asked, 'LOOKUP')).toMatchObject({ shape: 'old', how: 'kept' })
    expect(namesToKeep(asked, graph, { choices })).toEqual(NOTHING)
  })

  it('another name of the trace that reads as it stands on the shape that keeps it: nothing is taken out, and the name is answered with that shape', () => {
    // The lead's finding: the tool "LOOKUP" and the step "lookup" read alike; Old place keeps "lookup"; the person says "No shape" of the tool alone.
    const got = saidAndAgain([AGENT, tool('LOOKUP'), step('lookup')], PLACES, new Map([['tool\nLOOKUP', null]]))
    expect(where(got.first)).toEqual([['agent', 'Support agent', 'agent', 'name'], ['tool', 'LOOKUP', null, 'you'], ['step', 'lookup', 'old', 'kept']])
    expect(got.keep).toEqual({ facts: [], notKept: [{ name: 'LOOKUP', why: 'alike', stays: 'old', noShape: true }] })
    // The step, of which the person said nothing, stands where the table showed it.
    expect(row(got.elsewhere, 'lookup')).toMatchObject({ shape: 'old', how: 'kept' })
    expect(row(got.here, 'lookup')).toMatchObject({ shape: 'old', how: 'kept' })
    // The tool: with no shape in the browser that remembers the word; on Old place again for whoever else opens the diagram, as the entry says.
    expect(row(got.here, 'LOOKUP')).toMatchObject({ shape: null, how: 'you' })
    expect(row(got.elsewhere, 'LOOKUP')).toMatchObject({ shape: 'old', how: 'kept' })
    // What a seat counts for the sentence's second form.
    const stays = got.keep.notKept.filter((one) => one.stays !== undefined).length
    expect(sayNotKept(got.keep.notKept.length, stays)).toBe('1 name cannot be kept with the diagram: the next trace puts it back where the diagram keeps it.')
  })

  it('the same where the person put the other name on the shape that keeps it themselves, and where two names are left with no shape beside it', () => {
    const own = saidAndAgain([AGENT, tool('LOOKUP'), step('lookup')], PLACES, new Map([['tool\nLOOKUP', null], ['step\nlookup', 'old']]))
    expect(own.keep).toEqual({ facts: [], notKept: [{ name: 'LOOKUP', why: 'alike', stays: 'old', noShape: true }] })
    expect(row(own.elsewhere, 'lookup')).toMatchObject({ shape: 'old', how: 'kept' })
    const two = saidAndAgain([AGENT, tool('LOOKUP'), tool('Lookup!', 2000), step('lookup')], PLACES, new Map([['tool\nLOOKUP', null], ['tool\nLookup!', null]]))
    expect(two.keep).toEqual({ facts: [], notKept: [{ name: 'LOOKUP', why: 'alike', stays: 'old', noShape: true }, { name: 'Lookup!', why: 'alike', stays: 'old', noShape: true }] })
    expect(where(two.elsewhere)).toEqual([['agent', 'Support agent', 'agent', 'name'], ['tool', 'LOOKUP', 'old', 'kept'], ['tool', 'Lookup!', 'old', 'kept'], ['step', 'lookup', 'old', 'kept']])
  })

  it('every name that reads so is off the shape that keeps it: the name is taken out, and whoever opens the diagram next is asked for each', () => {
    // The step is moved to another shape: its word cannot be kept there (the two read alike), and both words take the name out.
    const moved = saidAndAgain([AGENT, tool('LOOKUP'), step('lookup')], PLACES, new Map([['tool\nLOOKUP', null], ['step\nlookup', 'third']]))
    expect(moved.keep).toEqual({ facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }], notKept: [{ name: 'lookup', why: 'alike' }] })
    expect(where(moved.elsewhere)).toEqual([['agent', 'Support agent', 'agent', 'name'], ['tool', 'LOOKUP', null, 'none'], ['step', 'lookup', null, 'none']])
    // Both are left with no shape: they stand in one place, and nothing of the trace stands on the shape that keeps the name.
    const both = saidAndAgain([AGENT, tool('LOOKUP'), step('lookup')], PLACES, new Map([['tool\nLOOKUP', null], ['step\nlookup', null]]))
    expect(both.keep).toEqual({ facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }], notKept: [] })
    expect(where(both.elsewhere)).toEqual(where(moved.elsewhere))
    expect(where(both.here)).toEqual([['agent', 'Support agent', 'agent', 'name'], ['tool', 'LOOKUP', null, 'you'], ['step', 'lookup', null, 'you']])
  })

  it('two shapes keep the name: it leaves both where no other name of the trace reads as it; where one does, nothing is taken out', () => {
    const opts: DrawingOptions = { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: 'lookup' }, third: { [TRACE_NAMES_FACT]: 'Lookup, probe' } } }
    // No rule reads a name that two shapes keep: the tool asks, and the person says "No shape".
    const alone = saidAndAgain([AGENT, tool('LOOKUP')], opts, new Map([['tool\nLOOKUP', null]]))
    expect(alone.keep).toEqual({
      facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }, { shape: 'third', value: 'probe', added: [], removed: ['Lookup'] }],
      notKept: [],
    })
    expect(row(alone.elsewhere, 'LOOKUP')).toMatchObject({ shape: null, how: 'none' })
    // The step that reads as it asks: one of the two taken out would make the other the one that is found, and put the step there.
    const beside = saidAndAgain([AGENT, tool('LOOKUP'), step('lookup')], opts, new Map([['tool\nLOOKUP', null]]))
    expect(where(beside.first)).toEqual([['agent', 'Support agent', 'agent', 'name'], ['tool', 'LOOKUP', null, 'you'], ['step', 'lookup', null, 'none']])
    expect(beside.keep).toEqual(NOTHING)
    expect(where(beside.elsewhere)).toEqual([['agent', 'Support agent', 'agent', 'name'], ['tool', 'LOOKUP', null, 'none'], ['step', 'lookup', null, 'none']])
  })

  it('a name that is not plain leaves the fact as any other; one with no letter and no digit is found by no fact', () => {
    const bare = saidAndAgain([AGENT, tool('<lookup>')], PLACES, new Map([['tool\n<lookup>', null]]))
    expect(bare.keep).toEqual({ facts: [{ shape: 'old', value: '', added: [], removed: ['lookup'] }], notKept: [] })
    expect(row(bare.elsewhere, '<lookup>')).toMatchObject({ shape: null, how: 'none' })
    const beside = saidAndAgain([AGENT, tool('<lookup>'), step('lookup')], PLACES, new Map([['tool\n<lookup>', null]]))
    expect(beside.keep).toEqual({ facts: [], notKept: [{ name: '<lookup>', why: 'alike', stays: 'old', noShape: true }] })
    expect(row(beside.elsewhere, 'lookup')).toMatchObject({ shape: 'old', how: 'kept' })
    const signs = saidAndAgain([AGENT, tool('--')], { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: '--, lookup' } } }, new Map([['tool\n--', null]]))
    expect(signs.keep).toEqual(NOTHING)
  })

  it('answers nothing where no shape keeps the name, for a row that asks, and for the row that stands for the names past the limit', () => {
    expect(saidAndAgain([AGENT, tool('probe')], PLACES, new Map([['tool\nprobe', null]])).keep).toEqual(NOTHING)
    // A row that asks is no word of the person's: the fact of a shape that keeps a name that reads otherwise is left alone.
    expect(saidAndAgain([AGENT, tool('probe')], PLACES, new Map()).keep).toEqual(NOTHING)
    const graph = readFactory(drawing(PLACES))
    const file = fileOf(otlpOf([AGENT, tool('probe'), tool('other', 2000), tool('third_tool', 3000)], { service: 'svc' }), 'word.otlp.json')
    const choices = new Map<string, string | null>([['tool\nprobe', null], ['\nrest', null], ['', null]])
    const placing = placeTrace(file, graph, { limits: { names: 1 }, choices })
    expect(placing.rows.at(-1)).toMatchObject({ name: '', more: 1, shape: null })
    expect(namesToKeep(placing, graph, { choices })).toEqual(NOTHING)
  })

  it('a shape that takes no part in a run keeps the name: its fact is read by no rule, and is left alone', () => {
    const doc = drawing(PLACES)
    doc.nodes.old.factory = { role: 'none', facts: { [TRACE_NAMES_FACT]: 'lookup' } }
    const graph = readFactory(doc)
    expect(graph.stations.get('old')?.role).toBe('none')
    const file = fileOf(otlpOf([AGENT, tool('LOOKUP')], { service: 'svc' }), 'word.otlp.json')
    expect(row(placeTrace(file, graph), 'LOOKUP')).toMatchObject({ shape: null, how: 'none' })
    const choices = new Map([['tool\nLOOKUP', null]])
    expect(namesToKeep(placeTrace(file, graph, { choices }), graph, { choices })).toEqual(NOTHING)
  })

  it('the name that left a fact makes room there for a name put on that shape in the same table, whatever the order of the rows', () => {
    // 198 of the 200 characters a fact may have: "probe" fits only once "lookup" is out.
    const twelve = Array.from({ length: 12 }, (_, k) => `name_number_${String(k).padStart(2, '0')}`)
    const opts: DrawingOptions = { ...PLACES, facts: { old: { [TRACE_NAMES_FACT]: [...twelve, 'lookup'].join(', ') } } }
    expect([...twelve, 'lookup'].join(', ')).toHaveLength(198)
    const answer: NamesToKeep = { facts: [{ shape: 'old', value: [...twelve, 'probe'].join(', '), added: ['probe'], removed: ['lookup'] }], notKept: [] }
    const choices = new Map<string, string | null>([['tool\nLOOKUP', null], ['tool\nprobe', 'old']])
    expect(saidAndAgain([AGENT, tool('LOOKUP', 1000), tool('probe', 2000)], opts, choices).keep).toEqual(answer)
    expect(saidAndAgain([AGENT, tool('probe', 1000), tool('LOOKUP', 2000)], opts, choices).keep).toEqual(answer)
  })

  it('the rows of a saved recorded run, handed in with no `folds`, are answered by the same rule', () => {
    for (const spans of [[AGENT, tool('LOOKUP')], [AGENT, tool('LOOKUP'), step('lookup')]]) {
      const doc = drawing(PLACES)
      const graph = readFactory(doc)
      const file = fileOf(otlpOf(spans, { service: 'svc' }), 'word.otlp.json')
      const choices = new Map([['tool\nLOOKUP', null]])
      const placing = placeTrace(file, graph, { choices })
      const reading = recordOf(file, placing, graph, doc)
      if (isRefusal(reading)) throw new Error(reading.say)
      // What a record says of its table once it is saved and opened again: the rows, and nothing of the file.
      const rows = reportOf(reading.run).rows
      expect(rows.find((one) => one.name === 'LOOKUP')).toMatchObject({ shape: null, how: 'you' })
      const answer = namesToKeep(placing, graph, { choices })
      expect(answer).not.toEqual(NOTHING)
      expect(namesToKeep({ rows, of: new Int32Array(0), hash: '' }, graph, { choices })).toEqual(answer)
      // A saved record has no table: nothing is handed in, and nothing is answered of its "No shape".
      expect(namesToKeep({ rows, of: new Int32Array(0), hash: '' }, graph)).toEqual(NOTHING)
    }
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

describe('for made traces: a person\'s "No shape" moves no name they did not place', () => {
  it('600 made traces of names that read alike, on drawings that keep some of them, with a person who often says "No shape"', () => {
    const NAMES = ['lookup', 'LOOKUP', 'Lookup!', '<lookup>', 'send_reply', 'send-reply', 'Send Reply', 'search_orders', 'probe', '--']
    const KEPT = ['lookup', 'Lookup', 'send reply', 'send_reply', 'probe', 'search-orders']
    const SHAPES: Array<[string, string, string]> = [['x1', 'Old place', 'mcp-server'], ['x2', 'New place', 'mcp-server'], ['x3', 'Third place', 'mcp-server'], ['x4', 'Side', 'mcp-server']]
    const faults: unknown[] = []
    const seen = { noShape: 0, stays: 0, takenOut: 0, keptByTwo: 0, unmoved: 0, onAKeepingShape: 0 }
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
      // The drawing: no shape is called as a name of the trace is; some keep names, one name on two shapes too.
      const more = SHAPES.filter(() => r() < 0.8)
      const ids = more.map(([id]) => id)
      const facts: Record<string, Record<string, string>> = {}
      for (const id of ids) if (r() < 0.6) facts[id] = { [TRACE_NAMES_FACT]: [pick(KEPT), ...(r() < 0.4 ? [pick(KEPT)] : [])].join(', ') }
      const opts: DrawingOptions = { without: ['bedrock', 'search', 'send'], more, facts }
      const graph = readFactory(drawing(opts))
      const file = fileOf(otlpOf(spans, { service: 'svc' }), 'made.otlp.json')
      // The person's words: for half the rows, and for half of those "No shape".
      const asked = placeTrace(file, graph)
      const choices = new Map<string, string | null>()
      for (const one of asked.rows) if (ids.length > 0 && r() < 0.5) choices.set(one.key, r() < 0.5 ? null : pick(ids))
      const first = placeTrace(file, graph, { choices })
      const keep = namesToKeep(first, graph, { choices })
      // With nothing handed in, the answer never takes a name out for a "No shape": what it removes, a word for a shape removed.
      const silent = namesToKeep(first, graph)
      if (silent.notKept.some((one) => one.noShape === true)) faults.push([seed, 'a "No shape" answered though none was handed in', silent.notKept])
      const after = readFactory(drawing(written(opts, keep)))
      // The next trace: for whoever opens the diagram in another browser, and in the one that remembers what was left with no shape.
      const elsewhere = placeTrace(file, after)
      const here = placeTrace(file, after, { leftOut: remembered(first, choices) })
      const keepers = new Map<string, number>()
      for (const [, station] of graph.stations) for (const fold of new Set((station.facts?.[TRACE_NAMES_FACT] ?? '').split(',').map(foldName))) if (fold !== '') keepers.set(fold, (keepers.get(fold) ?? 0) + 1)
      const takenOut = new Set(keep.facts.flatMap((fact) => (fact.removed ?? []).map(foldName)))
      first.rows.forEach((was, at) => {
        const next = elsewhere.rows.find((one) => one.key === was.key)
        const fold = first.folds?.[at] ?? foldName(was.name)
        if (was.how !== 'you') {
          // A name the person did not place stands where it stood, whatever their words took out of a fact.
          if (was.how === 'kept') seen.onAKeepingShape++
          if (next?.shape !== was.shape) faults.push([seed, 'a name the person did not place moved', was.what, was.name, was.shape, was.how, next?.shape, next?.how, keep, opts.facts])
          else seen.unmoved++
        } else if (was.shape === null) {
          seen.noShape++
          const one = keep.notKept.find((entry) => entry.noShape === true && entry.name === was.name)
          if ((keepers.get(fold) ?? 0) > 1) seen.keptByTwo++
          if (one) {
            // Answered with the shape that goes on keeping it: that is where whoever opens the diagram next finds it.
            seen.stays++
            if (one.stays === undefined || next?.shape !== one.stays || next.how !== 'kept') faults.push([seed, 'said to stay, and does not', was.name, one, next?.shape, next?.how])
          } else {
            // Not answered: no fact puts it on a shape.
            if (takenOut.has(fold)) seen.takenOut++
            if (next?.how === 'kept') faults.push([seed, 'left with no shape, and a fact places it', was.name, next.shape, opts.facts, keep.facts])
          }
          // In the browser that remembers the word it has no shape, whatever the diagram keeps.
          const mine = here.rows.find((entry) => entry.key === was.key)
          if (mine?.shape !== null || mine.how !== 'you') faults.push([seed, 'left with no shape, and placed in the browser that remembers it', was.name, mine?.shape, mine?.how])
        }
      })
      // An entry is of a "No shape" exactly where it says so, and such an entry always names the shape.
      for (const one of keep.notKept) if (one.noShape === true && (one.stays === undefined || one.why !== 'alike')) faults.push([seed, 'an entry of a "No shape" with no shape that keeps it', one])
      for (const fact of keep.facts) if (fact.value.length > 200) faults.push([seed, 'a fact over its limit', fact])
      if (new Set(keep.facts.map((fact) => fact.shape)).size !== keep.facts.length) faults.push([seed, 'a shape answered twice'])
    }
    expect(faults.slice(0, 3)).toEqual([])
    // The trial means something: names were left with no shape on drawings that keep them, some stayed, some were taken out.
    expect(seen).toEqual({ noShape: expect.any(Number), stays: expect.any(Number), takenOut: expect.any(Number), keptByTwo: expect.any(Number), unmoved: expect.any(Number), onAKeepingShape: expect.any(Number) })
    expect(seen.noShape).toBeGreaterThan(300)
    expect(seen.stays).toBeGreaterThan(20)
    expect(seen.takenOut).toBeGreaterThan(40)
    expect(seen.keptByTwo).toBeGreaterThan(20)
    expect(seen.onAKeepingShape).toBeGreaterThan(100)
    expect(seen.unmoved).toBeGreaterThan(800)
  })
})
