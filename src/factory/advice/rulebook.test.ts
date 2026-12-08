import { produce } from 'immer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument, ID } from '../../model/types'
import { isFactName } from '../../model/validate'
import { loadSample } from '../../samples'
import { readFactory } from '../engine'
import type { ProblemCode } from '../engine/types'
import { adviseFactory, fixesFor, intendedWords } from './advice'
import { intendedFact } from './read'
import { onRulesChanged, rulesInForce, titleOfCode } from './rulebook'
import type { RuleRow } from './rulebook'
import { flagging, putInForce, takeBackAll } from './rulebook.testkit'
import { CODE_ORDER, LEVELS, RULES, TITLES } from './rules'
import type { Rule, Sighting } from './rules'
import { gapsDoc } from './testkit'
import type { Finding, Fix } from './types'

/**
 * The rulebook (rulebook.ts): the six rules the app ships are its first rows, a rule that is registered stands
 * beside them and is run by the list, and taking it back leaves the list as it was. What each of the six finds
 * is held by rules.test.ts and insideEnds.test.ts, and is not written again here.
 */

/** What a fix says, without what it does: a fix is a function, and no two are the same one. */
function fixWords(fix: Fix): unknown {
  return { id: fix.id, label: fix.label, say: fix.say, go: fix.go, choices: fix.choices?.map(fixWords) }
}

function listOf(doc: ArchDocument): Finding[] {
  return adviseFactory(doc, readFactory(doc))
}

/** The rows of the list of the document with gaps that stand at one shape: with nothing added, none at the coding agent. */
function rowsAt(node: ID): Finding[] {
  return listOf(gapsDoc()).filter((row) => 'node' in row.at && row.at.node === node)
}

/** What rows say, to hold two lists against each other: every field of every row, each fix by its words. */
function wordsOf(rows: readonly Finding[]): unknown {
  return rows.map((row) => ({ ...row, fixes: row.fixes.map(fixWords) }))
}

/** What the list says of a document. */
function told(doc: ArchDocument): unknown {
  return wordsOf(listOf(doc))
}

/** The reference drawing, "Agent platform 2027". */
function reference(): ArchDocument {
  const doc = loadSample('agent-platform-2027')
  if (!doc) throw new Error('The reference drawing is not among the samples.')
  return doc
}

const stops: Array<() => void> = []

/** Listens to the rulebook until the test ends. */
function listening(listener: () => void): void {
  stops.push(onRulesChanged(listener))
}

afterEach(() => {
  // The listeners first: none of a test hears the rules of that test being taken back after it.
  for (const stop of stops.splice(0)) stop()
  takeBackAll()
})

const SHIPPED_CODES = RULES.map((rule) => rule.code)

/** One thing of every row in force, by the row's code: held against the tables whatever the order of the rows. */
function byCode<T>(of: (row: RuleRow) => T): Record<string, T> {
  return Object.fromEntries(rulesInForce().map((row) => [row.code, of(row)]))
}

/** What the tables hold for each of the six, by its code. */
function ofTheTables<T>(of: (rule: Rule) => T): Record<string, T> {
  return Object.fromEntries(RULES.map((rule) => [rule.code, of(rule)]))
}

describe('the rulebook as the app ships it', () => {
  it('holds the six rules of the tables, in the order of RULES', () => {
    expect(rulesInForce().map((row) => row.code)).toEqual(SHIPPED_CODES)
  })

  it('gives each of the six the level the tables hold for it', () => {
    expect(byCode((row) => row.level)).toEqual(ofTheTables((rule) => LEVELS[rule.code]))
  })

  it('gives each of the six the short name the tables hold for it', () => {
    expect(byCode((row) => row.title)).toEqual(ofTheTables((rule) => TITLES[rule.code]))
  })

  it('runs each of the six by the function the table has for it', () => {
    expect(byCode((row) => row.find)).toEqual(ofTheTables((rule) => rule.find))
  })

  it('lists no rule under "Will not run": only the engine knows that a drawing will not run', () => {
    expect(rulesInForce().map((row) => row.level)).not.toContain('error')
  })
})

describe('a rule that is registered', () => {
  it('is run by the list: its row stands at the shape it flags, with its code, level, short name and sentence', () => {
    putInForce(flagging('x-gate', 'warning', 'Gate before production', ['coder']))
    const rows = listOf(gapsDoc()).filter((row) => row.code === 'x-gate')
    expect(rows.map((row) => [row.id, row.level, row.title, row.say, row.at])).toEqual([['x-gate:coder', 'warning', 'Gate before production', 'x-gate flags coder.', { node: 'coder' }]])
  })

  // The row is the one place for what a rule's findings are named by, where they are listed and their short
  // name: what its `find` writes of the three into a sighting is not read.
  it('is listed under the level its row says, whatever level its find writes', () => {
    putInForce({ ...flagging('x-gate', 'warning', 'Gate before production', ['coder']), level: 'hint' })
    expect(rowsAt('coder').map((row) => row.level)).toEqual(['hint'])
  })

  it('is named by the short name its row says, whatever name its find writes', () => {
    putInForce({ ...flagging('x-gate', 'hint', 'What find says', ['coder']), title: 'Gate before production' })
    expect(rowsAt('coder').map((row) => row.title)).toEqual(['Gate before production'])
  })

  it('has its rows under the code its row says, whatever code its find writes: never under a code of the tables', () => {
    putInForce({ ...flagging('badEndsHere', 'hint', 'Gate before production', ['coder']), code: 'x-gate' })
    expect(rowsAt('coder').map((row) => row.code)).toEqual(['x-gate'])
  })

  it('moves no row of the six and none of the engine: the list without its row is the list as it was', () => {
    const doc = gapsDoc()
    const before = told(doc)
    putInForce(flagging('x-gate', 'hint', 'Gate before production', ['coder']))
    expect(wordsOf(listOf(doc).filter((row) => row.code !== 'x-gate'))).toEqual(before)
  })

  it('that throws is left out, and the list stands with every other row and every fix', () => {
    const doc = gapsDoc()
    const before = told(doc)
    putInForce({
      code: 'x-broken',
      level: 'warning',
      title: 'Broken',
      find: () => {
        throw new Error('This rule cannot read the drawing.')
      },
    })
    expect(told(doc)).toEqual(before)
  })

  it('that answers what is no list is left out, and the list stands with every other row and every fix', () => {
    const doc = gapsDoc()
    const before = told(doc)
    putInForce({ code: 'x-broken', level: 'warning', title: 'Broken', find: () => undefined as unknown as Sighting[] })
    expect(told(doc)).toEqual(before)
  })

  it('stands after the six, among the added rules by its code: not by when it came, nor by its short name', () => {
    putInForce(flagging('x-b', 'hint', 'An earlier name', []))
    putInForce(flagging('x-a', 'hint', 'The later name', []))
    expect(rulesInForce().slice(SHIPPED_CODES.length).map((row) => row.code)).toEqual(['x-a', 'x-b'])
  })

  it('has its ideas listed after the ideas of the tables, rule by rule in the order of the codes, each rule in reading order', () => {
    const doc = gapsDoc()
    const ideas = (): string[] => listOf(doc).filter((row) => row.level === 'hint').map((row) => row.id)
    const shipped = ideas()
    // Chat message is read before Production: mixed by where their shapes stand, the two rules would alternate.
    putInForce(flagging('x-b', 'hint', 'An earlier name', ['prod', 'chat']))
    putInForce(flagging('x-a', 'hint', 'The later name', ['prod', 'chat']))
    expect(ideas()).toEqual([...shipped, 'x-a:chat', 'x-a:prod', 'x-b:chat', 'x-b:prod'])
  })

  it('has its ideas listed before the idea of a code that no rule has and no table knows', () => {
    const doc = gapsDoc()
    const graph = readFactory(doc)
    // A code the engine may gain, at Chat message, which is read before Production: by where the shapes stand it would come first.
    const gained = { ...graph, problems: [...graph.problems, { level: 'hint' as const, code: 'somethingNew' as ProblemCode, at: { node: 'chat' }, say: 'Something new.' }] }
    putInForce(flagging('x-gate', 'hint', 'Gate before production', ['prod']))
    const ideas = adviseFactory(doc, gained).filter((row) => row.level === 'hint').map((row) => row.id)
    expect(ideas.slice(-2)).toEqual(['x-gate:prod', 'somethingNew:chat'])
  })

  it('goes when it is taken back, and the list answers what it answered: on the document with gaps and on the reference', () => {
    const docs = [gapsDoc(), reference()]
    const before = docs.map(told)
    const takeBack = [putInForce(flagging('x-gate', 'warning', 'Gate before production', ['coder', 'n_reviewer'])), putInForce(flagging('x-idea', 'hint', 'An idea', ['prod', 'n_reviewer']))]
    expect(docs.map(told)).not.toEqual(before)
    for (const back of takeBack) back()
    expect(rulesInForce()).toHaveLength(SHIPPED_CODES.length)
    expect(docs.map(told)).toEqual(before)
  })

})

describe('a rule registered under a code that has a rule', () => {
  const first = flagging('x-gate', 'hint', 'The first', [])
  const second = flagging('x-gate', 'hint', 'The second', [])
  const under = (code: string): RuleRow[] => rulesInForce().filter((row) => row.code === code)

  it('stands in place of it', () => {
    putInForce(first)
    putInForce(second)
    expect(under('x-gate')).toEqual([second])
  })

  // A look at a rule that is in force: ending the look must not cost the person their rule.
  it('gives the place back to the row that stood there when it is taken back', () => {
    putInForce(first)
    const takeSecondBack = putInForce(second)
    takeSecondBack()
    expect(under('x-gate')).toEqual([first])
  })

  it('stays in force when the row it stands in place of is taken back', () => {
    const takeFirstBack = putInForce(first)
    putInForce(second)
    takeFirstBack()
    expect(under('x-gate')).toEqual([second])
  })

  it('leaves no rule under the code when both were taken back, the first of them first', () => {
    const takeFirstBack = putInForce(first)
    const takeSecondBack = putInForce(second)
    takeFirstBack()
    takeSecondBack()
    expect(under('x-gate')).toEqual([])
  })

  it('is taken back once by a take-back that is called twice: the row that has its place back stays', () => {
    putInForce(first)
    const takeSecondBack = putInForce(second)
    takeSecondBack()
    takeSecondBack()
    expect(under('x-gate')).toEqual([first])
  })

  it('is taken back by its own take-back alone, where one row was registered twice', () => {
    const takeFirstBack = putInForce(first)
    putInForce(second)
    putInForce(first)
    takeFirstBack()
    expect(under('x-gate')).toEqual([first])
  })

  it('tells whoever listens when the place is given back', () => {
    putInForce(first)
    const takeSecondBack = putInForce(second)
    const heard = vi.fn()
    listening(heard)
    takeSecondBack()
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('tells nobody when the row that waited for its place goes: the rule in force is the one it was', () => {
    const takeFirstBack = putInForce(first)
    putInForce(second)
    const heard = vi.fn()
    listening(heard)
    takeFirstBack()
    expect(heard).not.toHaveBeenCalled()
  })
})

describe('"That is intended" on the row of a registered rule', () => {
  /** The row of a rule that flags the coding agent of the document with gaps, in that document or in one made from it. */
  function rowOf(code: string, doc: ArchDocument = gapsDoc()): Finding | undefined {
    return listOf(doc).find((row) => row.code === code)
  }

  /** The document with gaps once the row's first fix was applied, as the store applies one. */
  function marked(code: string): ArchDocument {
    const doc = gapsDoc()
    return produce(doc, (draft) => void rowOf(code, doc)?.fixes[0].apply(draft))
  }

  it('is the one fix of the row, in the words every mark has', () => {
    putInForce(flagging('x-gate', 'warning', 'Gate before production', ['coder']))
    expect(rowOf('x-gate')?.fixes.map(fixWords)).toEqual([{ id: 'intended', label: 'That is intended', say: 'Marked as intended at Coding agent.' }])
  })

  it('writes one fact at the shape, named by the rule\'s code', () => {
    putInForce(flagging('x-gate', 'warning', 'Gate before production', ['coder']))
    expect(marked('x-gate').nodes.coder.factory?.facts).toMatchObject({ 'intended.x-gate': 'yes' })
  })

  it('takes the row out of the list', () => {
    putInForce(flagging('x-gate', 'warning', 'Gate before production', ['coder']))
    expect(rowOf('x-gate', marked('x-gate'))).toBeUndefined()
  })

  // A file keeps a fact's name of 40 characters at the most, and a mark is "intended." before the code.
  it('is offered for a code of 31 characters', () => {
    const code = `x-${'a'.repeat(29)}`
    putInForce(flagging(code, 'warning', 'A long code', ['coder']))
    expect(rowOf(code)?.fixes.map((fix) => fix.id)).toEqual(['intended'])
  })

  it('is not offered for a code of 32 characters: the mark would be lost with the next reload', () => {
    const code = `x-${'a'.repeat(30)}`
    putInForce(flagging(code, 'warning', 'A longer code', ['coder']))
    expect(rowOf(code)?.fixes).toEqual([])
  })

  it('has a name that a file keeps for every code of the tables', () => {
    expect(CODE_ORDER.filter((code) => !isFactName(intendedFact(code)))).toEqual([])
  })
})

describe('a code of the closed tables', () => {
  const refusal = (code: string): string => `"${code}" is a code of the app's own list: a rule that is added needs a code of its own.`

  it('of one of the six is refused to a rule that comes in, which does not stand under it', () => {
    expect(() => putInForce(flagging('softOutcomeLost', 'hint', 'Mine', []))).toThrow(refusal('softOutcomeLost'))
    expect(titleOfCode('softOutcomeLost')).not.toBe('Mine')
  })

  it('of the engine is refused to a rule that comes in, which does not stand under it', () => {
    expect(() => putInForce(flagging('badEndsHere', 'warning', 'Mine', []))).toThrow(refusal('badEndsHere'))
    expect(titleOfCode('badEndsHere')).not.toBe('Mine')
  })
})

describe('the short name of a code', () => {
  it('is its row\'s for a rule in force', () => {
    putInForce(flagging('x-gate', 'warning', 'Gate before production', []))
    expect(titleOfCode('x-gate')).toBe('Gate before production')
  })

  it('is the table\'s for a code of the engine, which has no row', () => {
    expect(titleOfCode('badEndsHere')).toBe(TITLES.badEndsHere)
  })

  it('is none for a code that neither a row nor the table knows, a name that every object has among them', () => {
    expect(['somethingNew', 'toString'].map(titleOfCode)).toEqual([undefined, undefined])
  })

  it('is what the chip of a mark says: "Intended: gate before production", and "Intended" alone once the rule is gone', () => {
    const takeBack = putInForce(flagging('x-gate', 'warning', 'Gate before production', []))
    expect(intendedWords('x-gate')).toBe('Intended: gate before production')
    takeBack()
    expect(intendedWords('x-gate')).toBe('Intended')
  })
})

describe('when a rule comes or goes', () => {
  it('whoever listens is told, each time, until they stop listening', () => {
    const heard = vi.fn()
    const stop = onRulesChanged(heard)
    const takeBack = putInForce(flagging('x-gate', 'hint', 'Gate before production', []))
    expect(heard).toHaveBeenCalledTimes(1)
    takeBack()
    expect(heard).toHaveBeenCalledTimes(2)
    stop()
    putInForce(flagging('x-gate', 'hint', 'Gate before production', []))
    expect(heard).toHaveBeenCalledTimes(2)
  })

  const fallsOver = (): void => {
    throw new Error('This listener fell over.')
  }

  it('a listener that throws does not cost whoever registered a rule what takes it back', () => {
    listening(fallsOver)
    const takeBack = putInForce(flagging('x-gate', 'hint', 'Gate before production', []))
    takeBack()
    expect(rulesInForce().some((row) => row.code === 'x-gate')).toBe(false)
  })

  it('a listener that throws does not cost the listeners after it their word', () => {
    const heard = vi.fn()
    listening(fallsOver)
    listening(heard)
    putInForce(flagging('x-gate', 'hint', 'Gate before production', []))
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('the list that the fixes of a run\'s row are read from is worked out again: what was remembered for a graph is forgotten', () => {
    const find = vi.fn((): Sighting[] => [])
    putInForce({ code: 'x-counted', level: 'hint', title: 'Counted', find })
    const doc = gapsDoc()
    const graph = readFactory(doc)
    const ask = (): Fix[] => fixesFor('badEndsHere', { node: 'unit' }, doc, graph)
    ask()
    ask()
    // Remembered for the graph: the rules were run once for the two questions.
    expect(find).toHaveBeenCalledTimes(1)
    putInForce(flagging('x-gate', 'hint', 'Gate before production', []))
    ask()
    expect(find).toHaveBeenCalledTimes(2)
  })
})
