import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { adviseFactory } from '../../factory/advice/advice'
import { SAY_PLACES, whatItSees } from '../../factory/advice/described'
import type { DescribedRule } from '../../factory/advice/described'
import { rulesInForce } from '../../factory/advice/rulebook'
import { LEVELS, RULES, TITLES } from '../../factory/advice/rules'
import { gapsDoc } from '../../factory/advice/testkit'
import { readFactory } from '../../factory/engine'
import { loadSample } from '../../samples'
import { checkExtension, forgetExtensions } from '../client'
import { registerKind } from '../kinds'
import { EXTENSION_SHAPE_FIELDS, WITHHELD_SHAPE_FIELDS } from '../shapes/fields'
import { forgetTaking } from '../taking'
import { holdKind, isOneSentence } from '../testkit'
import { checkRuleContent } from './check'
import { RULE_CANNOT_YET, ruleContractText } from './contract'
import { takeRulesHere } from './here'
import { ruleKind, ruleWork } from './kind'
import { foundSaid, says, whyNothing } from './text'
import type { RuleContent } from './types'
import { RULE_LEVELS } from './vocabulary'

/*
 * The kind "rule": its row, its check at the door with every sentence it refuses in, the shipped example and
 * the hostile files, what is said of a rule in words, its contract's text, and the mechanism's own test kit
 * over all of it. What a described rule flags is held by src/factory/advice/described.test.ts.
 */

const here = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url))
const file = (relative: string): { content: Record<string, unknown> } => JSON.parse(readFileSync(here(relative), 'utf8'))
const EXAMPLE = file('./examples/gate-before-production.superglass-ext.json')
const HOSTILE = readdirSync(here('./examples/hostile'))
  .filter((name) => name.endsWith('.superglass-ext.json'))
  .sort()
  .map((name) => ({ name: name.replace('.superglass-ext.json', ''), extension: file(`./examples/hostile/${name}`) }))

/** A text made from the numbers of its marks. */
const marks = (...units: number[]): string => String.fromCharCode(...units)

let takeBack: () => void = () => {}
beforeAll(() => {
  takeBack = registerKind(ruleKind, ruleWork)
  takeRulesHere()
})
afterAll(async () => {
  await forgetExtensions()
  forgetTaking()
  takeBack()
})

/** Every fault the check says of the example with some of its content changed. */
function faultsOf(change: (content: Record<string, unknown>) => void): string[] {
  const content: Record<string, unknown> = structuredClone(EXAMPLE.content)
  change(content)
  const problems: string[] = []
  checkRuleContent(content, problems)
  return problems
}

/** The example's content as the check reads it. */
function read(): RuleContent {
  const content = checkRuleContent(EXAMPLE.content, [])
  if (!content) throw new Error('The example does not pass the check.')
  return content
}

describe('the row of the kind', () => {
  it('names the kind and what a person would say for one', () => {
    expect(ruleKind).toMatchObject({ id: 'rule', name: 'Rule', plural: 'Rules', contract: 1, keeps: 10, ask: 'flag every ... that ...', about: 'A check of your own: each shape that breaks it is marked on the drawing and listed in Build under “To fix”.' })
  })

  it('lists the six rules the app ships as built in, by code and short name, in the order of the list', () => {
    expect(ruleKind.builtIn()).toEqual(RULES.map((rule) => ({ id: rule.code, name: TITLES[rule.code] })))
  })
})

describe('the check of a rule\'s content', () => {
  it('reads the example into fresh objects, the filters as the app\'s reader reads them', () => {
    expect(read()).toStrictEqual({
      level: 'warning',
      shapes: { does: ['agent'], not: { family: ['Agent processes'] } },
      reaches: { concept: ['production', 'deploy', 'release'] },
      without: { concept: ['approval-gate'] },
      say: '{name} can write to {to} with no gate before it.',
    })
  })

  it('reads its own answer as itself', () => {
    expect(checkRuleContent(JSON.parse(JSON.stringify(read())), [])).toStrictEqual(read())
  })

  it.each<[string, (content: Record<string, unknown>) => void, string]>([
    ['no level', (c) => delete c.level, 'The rule has no "level": say "warning" (listed under Worth fixing) or "hint" (listed under Ideas).'],
    ['the level of what will not run', (c) => (c.level = 'error'), 'The level "error" is not a rule\'s: only the engine knows that a drawing will not run. Levels: warning, hint.'],
    ['a level that is none', (c) => (c.level = 'loud'), 'The level "loud" is not one. Levels: warning, hint.'],
    ['no shapes', (c) => delete c.shapes, 'The rule has no "shapes": say which shapes it looks at, like { "does": "agent" }.'],
    ['shapes that name no field', (c) => (c.shapes = {}), '"shapes" names no field: such a rule would flag every shape. Fields: concept, kind, family, does, layer, label, in, connected, hasSubDiagram, not.'],
    ['a regular expression', (c) => (c.shapes = { labelMatches: '^a' }), '"content.shapes.labelMatches" is not for an extension: use "label" with * (it is read at every change of a drawing).'],
    ['a label of five wildcards', (c) => (c.reaches = { label: '*a*a*a*a*b' }), '"content.reaches.label" has 5 wildcards (* and ?); an extension\'s label holds 3 at the most.'],
    ['what a way must not pass, with no way said', (c) => delete c.reaches, '"without" says what a way must not pass: it needs "reaches".'],
    ['no sentence', (c) => delete c.say, 'The rule has no "say": one sentence, with {name} where the shape\'s name goes.'],
    ['a sentence with no place for the name', (c) => (c.say = 'An agent can write to {to}.'), 'The sentence has no {name}: every row would read the same.'],
    ['a place that is none', (c) => (c.say = '{name} costs {price}.'), 'The place {price} is not one. Places: {name}, {to}.'],
    ['the shape reached, with no "reaches"', (c) => (delete c.reaches, delete c.without), 'The sentence has {to} and the rule has no "reaches".'],
    ['a sentence that is too long', (c) => (c.say = `{name} ${'a'.repeat(223)}.`), 'The sentence is 231 characters long; 200 is the most.'],
    ['markup in the sentence', (c) => (c.say = '{name} <img src=x onerror=alert(1)> is flagged.'), 'The sentence has "<" or ">" in it: a rule\'s sentence is plain words.'],
    ['a sentence of two lines', (c) => (c.say = '{name} is\nflagged.'), 'The sentence has a line break or a control character: a rule says one line of plain words.'],
    ['a sentence that a line separator breaks', (c) => (c.say = '{name} is\u2028flagged.'), 'The sentence has a line break or a control character: a rule says one line of plain words.'],
    ['a sentence with an escape sequence for a terminal', (c) => (c.say = '{name} \u001b[31mis flagged\u001b[0m.'), 'The sentence has a line break or a control character: a rule says one line of plain words.'],
    ['a sentence that a mark turns to read from right to left', (c) => (c.say = '{name} is \u202edeggalf.'), 'The sentence has a line break or a control character: a rule says one line of plain words.'],
    ['a sentence with a next-line character', (c) => (c.say = '{name} is flagged.\u0085Next.'), 'The sentence has a line break or a control character: a rule says one line of plain words.'],
    ['a sentence with a space that is not seen', (c) => (c.say = '{name}\u200b is flagged.'), 'The sentence has a line break or a control character: a rule says one line of plain words.'],
    ['a sentence with a byte-order mark in it', (c) => (c.say = '{name} \ufeffis flagged.'), 'The sentence has a line break or a control character: a rule says one line of plain words.'],
    ['a sentence with a space in front of it', (c) => (c.say = ' {name} is flagged.'), 'The sentence begins or ends with a space: it starts at its first word and stops at its last mark.'],
    ['a sentence that does not end', (c) => (c.say = '{name} is flagged'), 'The sentence does not end as a sentence ends: with ".", "!" or "?", and nothing after it.'],
    ['a property a rule does not have', (c) => (c.script = 'alert(1)'), 'The rule\'s content has a property "script" that a rule does not have.'],
  ])('refuses %s, in its sentence', (_what, change, sentence) => {
    expect(faultsOf(change)).toContain(sentence)
  })

  it.each<[string, string, string]>([
    ['a line break', `price${marks(10)}ops[0] done.`, 'price\\nops[0] done.'],
    ['an escape and a colour', `a${marks(27)}[31mb`, 'a\\u001b[31mb'],
    ['a mark of direction', `a${marks(0x202e)}b`, 'a\\u202eb'],
    ['a separator of lines', `a${marks(0x2028)}b`, 'a\\u2028b'],
    ['a next-line character', `a${marks(0x85)}b`, 'a\\u0085b'],
    ['a space that is not seen', `a${marks(0x200b)}b`, 'a\\u200bb'],
    ['half of a pair', `a${marks(0xd800)}b`, 'a\\ud800b'],
    ['a quotation mark', 'a"b', 'a\\"b'],
    ['a hundred letters', 'k'.repeat(100), `${'k'.repeat(60)}${marks(0x2026)}`],
  ])('says a place that is none on one line, sixty of it at the most, its marks written out: %s', (_what, place, said) => {
    expect(faultsOf((c) => (c.say = `{name} costs {${place}}.`))).toContain(`The place {${said}} is not one. Places: {name}, {to}.`)
  })

  it('says of a sentence of 5,000 letters how long it is, and names none of its places', () => {
    const say = `{name} costs {${'k'.repeat(5000)}}.`
    expect(faultsOf((c) => (c.say = say))).toEqual([`The sentence is ${say.length} characters long; 200 is the most.`])
  })

  it('takes a sentence whose words are written with a joiner: Persian, Hindi and many emoji are', () => {
    expect(faultsOf((c) => (c.say = '{name} \u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645.'))).toEqual([])
  })

  it('says of a sentence with a space in front of it that fault alone: it ends as a sentence ends', () => {
    expect(faultsOf((c) => (c.say = ' {name} is flagged.'))).toHaveLength(1)
  })

  // The reader's sentence for a concept names the field alone: two of them did not say which filter each stands in.
  it('says which filter a concept that is not in the catalogue stands in', () => {
    const faults = faultsOf((c) => Object.assign(c, { reaches: { concept: 'aws-s3' }, without: { concept: 'aws-sqs' } }))
    expect(faults.map((fault) => fault.split(' is not in the catalogue')[0])).toEqual(['"content.reaches": "concept" "aws-s3"', '"content.without": "concept" "aws-sqs"'])
  })

  it('says every fault at once', () => {
    expect(faultsOf((c) => Object.assign(c, { level: 'error', shapes: { labelMatches: '^a', family: 'Robots' }, say: 'No name', script: 1 }))).toHaveLength(6)
  })

  it('refuses what is no object', () => {
    const problems: string[] = []
    expect([checkRuleContent('flag every agent', problems), problems]).toEqual([null, ['The rule\'s content must be an object with "level", "shapes", "reaches", "without", "say", not "flag every agent".']])
  })
})

describe('the hostile files', () => {
  const REFUSED_IN: Readonly<Record<string, string>> = {
    'every-shape': '"shapes" names no field',
    'five-hundred-concepts': 'lists 500 values',
    'label-matches': 'is not for an extension',
    'level-error': 'The level "error" is not a rule\'s',
    markup: 'The sentence has "<" or ">" in it',
    'no-name': 'The sentence has no {name}',
    'no-such-family': '"Robots" is not one of',
    proto: '"content.shapes.__proto__" is not a field of a filter of shapes',
    'six-stars': 'has 6 wildcards',
    'thirty-deep': 'nests too deep',
    'unknown-field': 'has a property "script" that a rule does not have',
    'without-alone': 'it needs "reaches"',
  }

  it('are twelve, each named with the sentence it is refused in', () => {
    expect(HOSTILE.map((hostile) => hostile.name)).toEqual(Object.keys(REFUSED_IN).sort())
  })

  it.each(HOSTILE)('$name is refused at the door in its sentence', async ({ name, extension }) => {
    const parsed = await checkExtension(extension)
    expect(parsed).toMatchObject({ ok: false, problems: expect.arrayContaining([expect.stringContaining(REFUSED_IN[name])]) })
  })
})

describe('what is said of a rule', () => {
  const rule = (more: Partial<DescribedRule> = {}): DescribedRule => ({ ...read(), code: 'x-gate', title: 'Gate before production', shapes: { does: ['agent'] }, reaches: { concept: ['production'] }, without: undefined, ...more })
  const seen = (more: Partial<DescribedRule> = {}) => whatItSees(rule(more), gapsDoc(), readFactory(gapsDoc()))
  /** What a rule found in the document with gaps, as the line a person reads. */
  const found = (more: Partial<DescribedRule> = {}): string => foundSaid(rule(more), seen(more))
  /** Why a rule flags nothing there, after a sentence that named it. */
  const why = (more: Partial<DescribedRule> = {}): string => whyNothing(rule(more), seen(more))

  it.each(RULE_LEVELS)('for the card that asks is one sentence that names where its rows will stand: %s', (level) => {
    const sentence = says({ ...read(), level })
    expect([isOneSentence(sentence), sentence]).toEqual([true, `It adds a rule to Build's list "To fix", under "${level === 'warning' ? 'Worth fixing' : 'Ideas'}". It reads your drawing and changes nothing in it.`])
  })

  it('is where its rows are, when it flags a shape of the open drawing', () => {
    expect(found()).toBe('Gate before production flags 1 shape here: Build\'s list "To fix" has it under "Worth fixing".')
  })

  it('counts the shapes where it flags several, and names the heading of an idea', () => {
    expect(found({ title: 'Connected', level: 'hint', shapes: { concept: ['production', 'chat-message'] }, reaches: undefined })).toBe('Connected flags 2 shapes here: Build\'s list "To fix" has them under "Ideas".')
  })

  it.each<[string, Partial<DescribedRule>, string]>([
    ['no shape is one it looks at', { shapes: { concept: ['approval-gate'] } }, 'It flags nothing in this drawing: no shape here is one it looks at.'],
    ['the drawing has none of the concepts a way would have to reach', { reaches: { concept: ['approval-gate', 'release'] } }, 'It flags nothing in this drawing: it looks at 1 shape, and this drawing has no Approval gate or Release for it to reach.'],
    ['the drawing has no shape of the name a way would have to reach', { shapes: { concept: ['production', 'chat-message'] }, reaches: { label: '*vault*' } }, 'It flags nothing in this drawing: it looks at 2 shapes, and this drawing has no shape named "*vault*" for them to reach.'],
    ['the drawing has nothing of what a way would have to reach, which is said in more than a few words', { reaches: { family: ['Models'], connected: true } }, 'It flags nothing in this drawing: it looks at 1 shape, and this drawing has no shape for it to reach.'],
    [
      'no way leads there',
      { shapes: { concept: ['production', 'cd-pipeline'] }, reaches: { concept: ['chat-message'] } },
      'It flags nothing in this drawing: it looks at 2 shapes, and no way leads from any of them to Chat message (a way goes along hand-offs; its last step may be a call).',
    ],
    ['every way is barred', { without: { concept: ['evals'] } }, 'It flags nothing in this drawing: every way from the 1 shape it looks at to Production passes a shape the rule asks for on the way.'],
  ])('is why it flags nothing, where %s', (_what, more, sentence) => {
    expect(why(more)).toBe(sentence)
  })

  it.each([
    [1, 'It flags nothing in this drawing: the 1 shape it would flag is marked as intended.'],
    [2, 'It flags nothing in this drawing: the 2 shapes it would flag are marked as intended.'],
  ])('is why it flags nothing, where what it would flag is marked as intended: %i', (marked, sentence) => {
    expect(whyNothing(rule(), { ...seen(), flagged: [], marked })).toBe(sentence)
  })

  // A person read "this drawing has no shape named "*production*"" with a shape "Production data" on the stage.
  it.each([
    [['Customer data'], 'It flags nothing in this drawing: it looks at 1 shape, and Customer data takes no part in a run, so no way reaches it.'],
    [['Customer data', 'Order data'], 'It flags nothing in this drawing: it looks at 1 shape, and Customer data and Order data take no part in a run, so no way reaches them.'],
  ])('is why it flags nothing, where what a way would have to reach is there and takes no part in a run: %j', (names, sentence) => {
    const doc = applyOps(gapsDoc(), names.map((label) => ({ op: 'addShape' as const, label, concept: 'shared-filesystem' }))).doc
    const toData = rule({ reaches: { label: '*data' } })
    expect(whyNothing(toData, whatItSees(toData, doc, readFactory(doc)))).toBe(sentence)
  })

  // "AI software factory" has a Production, and another inside "Deploy pipeline", behind the approval there.
  it('says a name once where two shapes a way would have to reach share it, one of them inside a shape', () => {
    const doc = loadSample('ai-software-factory')
    if (!doc) throw new Error('The sample "AI software factory" is not there.')
    const gated = rule({ shapes: { label: 'Coding agent' }, without: { concept: ['approval-gate'] } })
    expect(whyNothing(gated, whatItSees(gated, doc, readFactory(doc)))).toBe('It flags nothing in this drawing: every way from the 1 shape it looks at to Production passes a shape the rule asks for on the way.')
  })

  // The example reads "production" as a production, a deploy or a release: there the deploy to staging stands
  // before the approval inside "Deploy pipeline", and Production behind it.
  it('is, for the shipped example on "AI software factory", a row for each agent that reaches the deploy with no gate before it, and none for Production', () => {
    const doc = loadSample('ai-software-factory')
    if (!doc) throw new Error('The sample "AI software factory" is not there.')
    const shipped: DescribedRule = { ...read(), code: 'x-gate-before-prod', title: 'Gate before production' }
    const reached = whatItSees(shipped, doc, readFactory(doc)).flagged.map((flag) => flag.reach?.stations.at(-1)?.label)
    expect([reached.length, [...new Set(reached)]]).toEqual([6, ['Deploy to staging']])
  })

  it('names the rule in place of "It" where no sentence before it did', () => {
    expect(found({ shapes: { concept: ['approval-gate'] } })).toBe('Gate before production flags nothing in this drawing: no shape here is one it looks at.')
  })
})

describe('the contract\'s text', () => {
  const text = ruleContractText()

  it.each([...Object.keys(EXTENSION_SHAPE_FIELDS), ...Object.keys(WITHHELD_SHAPE_FIELDS)])('names the field "%s" of a filter', (field) => {
    expect(text).toContain(`- "${field}": `)
  })

  it('names every level, every place of a sentence and everything a rule cannot be yet', () => {
    const named = [...RULE_LEVELS.map((level) => `"${level}"`), ...SAY_PLACES.map((place) => `{${place}}`), ...RULE_CANNOT_YET]
    expect(named.filter((words) => !text.includes(words))).toEqual([])
  })

  it('says how long an id may be for its rows to be marked as intended', () => {
    expect(text).toContain('Keep the id to 31 characters')
  })

  it('ends with the one example the kind ships, as its file has it', () => {
    expect(text.endsWith(`### An example: Gate before production\n\n\`\`\`json\n${JSON.stringify(EXAMPLE, null, 2)}\n\`\`\``)).toBe(true)
  })
})

describe('the mechanism\'s test kit over the kind', () => {
  it('holds the six rules the app ships, the example and the hostile files: taken in, changed, put back, switched and taken out with nothing left behind', async () => {
    await holdKind('rule', {
      // Each of the six is held to the contract of a ROW: it is in force in the order of RULES, and what it
      // finds carries its own code under the tables' level and short name. WHAT each finds is rules.test.ts's.
      builtIn: () => {
        const shipped = RULES.map((rule) => rule.code)
        const inForce = rulesInForce().map((row) => row.code)
        if (inForce.slice(0, shipped.length).join() !== shipped.join()) throw new Error(`The rules in force begin ${inForce.join(', ')}, not with the six in the order of RULES.`)
        const doc = gapsDoc()
        for (const row of adviseFactory(doc, readFactory(doc))) {
          const rule = RULES.find((one) => one.code === row.code)
          if (rule && (row.level !== LEVELS[rule.code] || row.title !== TITLES[rule.code])) throw new Error(`The row "${row.id}" is listed as ${row.level}, "${row.title}", not as the tables have its rule.`)
        }
      },
      examples: [{ name: 'gate-before-production', extension: EXAMPLE }],
      hostile: HOSTILE,
      lists: () => rulesInForce().map((row) => row.code),
    })
  })
})
