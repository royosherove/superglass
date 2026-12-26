import { describe, expect, it, vi } from 'vitest'
import { PACK_LIMITS } from '../extend/packs/manifest'
import { INKS_DRAWN } from '../look/labelInks'
import { LABEL_MODES } from '../model/choices'
import { PROMPT_IS } from '../model/prompt'
import { PROMPTS_PARTLY_UNSEEN, PROMPTS_SEEN, PROMPTS_UNSEEN } from '../model/testing/promptsUnseen'
import { isShapeId, readShape, shapeOfSaid } from './shape'
import type { ShapeLists } from './shape'

const LISTS: ShapeLists<'box' | 'roundedBox', 'Agents' | 'Tools'> = { kinds: ['box', 'roundedBox'], groups: ['Agents', 'Tools'], hasGlyph: (name) => name === 'bot' }
const ROUTER = { name: 'Router', hint: 'Sends each request to the agent that can answer it', group: 'Agents', kind: 'roundedBox' }
const LOOKS_LIKE = 'It looks like { "name": "Router", "hint": "Sends each request to the agent that can answer it", "group": "Agents", "kind": "box" }.'

/** A file's text: what a test hands as an object is written as JSON. */
const textOf = (file: unknown): string => (typeof file === 'string' ? file : JSON.stringify(file))

function taken(file: unknown, id = 'router', lists = LISTS) {
  const read = readShape(id, textOf(file), lists)
  if (!read.ok) throw new Error(`The file was refused: ${read.faults.join(' ')}`)
  return read
}

function faultsOf(file: unknown, id = 'router', lists = LISTS): string[] {
  const read = readShape(id, textOf(file), lists)
  return read.ok ? [] : read.faults
}

describe("reading a shape's file", () => {
  it("reads a shape whole, under the id its file's name gives", () => {
    const look = { label: 'Route', style: { fill: '#8e47ff', stroke: '#e5383b', dash: 'dotted', opacity: 0.5, strokeWidth: 2, fontSize: 13, bold: false }, size: { width: 150, depth: 84, height: 30 }, glyph: 'bot' }
    const more = { words: 'dispatcher switchboard', sim: { role: 'source', delay: 0.4 }, run: { by: 'code', takes: 0.1, workers: 2, joins: true, as: 'Tools' } }
    expect(taken({ ...ROUTER, ...look, ...more, order: 730 })).toEqual({
      ok: true,
      shape: { id: 'router', name: 'Router', hint: ROUTER.hint, group: 'Agents', kind: 'roundedBox', ...look, ...more },
      order: 730,
      left: [],
    })
  })

  it('gives a shape with no more than its file says: its name stands under a new shape, and it has no place of its own', () => {
    expect(taken(ROUTER)).toEqual({ ok: true, shape: { id: 'router', ...ROUTER, label: 'Router' }, order: undefined, left: [] })
  })

  it('reads a file saved with a byte order mark as the same file', () => {
    expect(taken(`\ufeff${JSON.stringify(ROUTER)}`).shape.name).toBe('Router')
  })

  it('keeps each word as one line, cut to its bound', () => {
    const { shape } = taken({ ...ROUTER, name: `Router\nof\trequests ${'x'.repeat(60)}`, hint: 'y'.repeat(200) })
    expect(shape.name).toBe(`Router of requests ${'x'.repeat(21)}`)
    expect(shape.name).toHaveLength(PACK_LIMITS.name)
    expect(shape.hint).toHaveLength(120)
  })
})

describe("a shape's file with a fault gives no shape and says why", () => {
  it.each([
    ['a file that is not JSON', '{ "name": ', `The file is not JSON, so no shape was read. ${LOOKS_LIKE}`],
    ['a file that is a list', [ROUTER], `A shape's file must be one JSON object; it is a list. ${LOOKS_LIKE}`],
    ['a family the Library does not have', { ...ROUTER, group: 'Robots' }, '"group" must be one of the families of the Library (Agents, Tools); it is "Robots".'],
    ['an outline nobody draws', { ...ROUTER, kind: 'blob' }, '"kind" must be one of the outlines (box, roundedBox); it is "blob".'],
    ['no name', { ...ROUTER, name: undefined }, '"name" must say what the shape is called; it is not there.'],
    ['a name of spaces alone', { ...ROUTER, name: '  ' }, '"name" must say what the shape is called; it is empty.'],
    ['a hint that is no text', { ...ROUTER, hint: 5 }, '"hint" must be a text; it is 5.'],
    ['a label that is no text', { ...ROUTER, label: ['Route'] }, '"label" must be a text; it is a list.'],
    ['a colour that is none', { ...ROUTER, style: { fill: 'red' } }, '"style.fill" must be a colour like "#8e47ff"; it is "red".'],
    ['a line colour that is none', { ...ROUTER, style: { stroke: 'auto' } }, '"style.stroke" must be a colour like "#8e47ff"; it is "auto".'],
    ['dashes of a sort that no outline has', { ...ROUTER, style: { dash: 'solid' } }, '"style.dash" must be "dashed" or "dotted"; it is "solid".'],
    ['dashes that are no word', { ...ROUTER, style: { dash: [4, 2] } }, '"style.dash" must be "dashed" or "dotted"; it is a list.'],
    ['an opacity above 1', { ...ROUTER, style: { opacity: 2 } }, '"style.opacity" must be a number from 0 to 1; it is 2.'],
    ['a line wider than any shape has', { ...ROUTER, style: { strokeWidth: 101 } }, '"style.strokeWidth" must be a number from 0 to 100; it is 101.'],
    ['letters of no size', { ...ROUTER, style: { fontSize: 0 } }, '"style.fontSize" must be a number from 1 to 1000; it is 0.'],
    ['a bold that is a word', { ...ROUTER, style: { bold: 'yes' } }, '"style.bold" must be true or false; it is "yes".'],
    ['a style that is no object', { ...ROUTER, style: '#8e47ff' }, '"style" must be an object like { "fill": "#8e47ff" }; it is "#8e47ff".'],
    ['a side of no length', { ...ROUTER, size: { width: 0 } }, '"size.width" must be a number greater than 0; it is 0.'],
    ['a side past every number', `{ "name": "Router", "hint": "h", "group": "Agents", "kind": "box", "size": { "depth": 1e999 } }`, '"size.depth" must be a number greater than 0; it is Infinity.'],
    ['a size that is no object', { ...ROUTER, size: 150 }, '"size" must be an object like { "width": 150, "depth": 84 }; it is 150.'],
    ['a glyph that is no name', { ...ROUTER, glyph: 7 }, '"glyph" must be the name of a glyph; it is 7.'],
    ['a place that is no number', { ...ROUTER, order: 'first' }, '"order" must be a number, 0 or more; it is "first".'],
  ])('%s', (_what, file, sentence) => {
    expect(faultsOf(file)).toEqual([sentence])
  })

  it('says every fault of a file, not the first alone', () => {
    expect(faultsOf({ hint: 'h', group: 'Robots', kind: 'box' })).toEqual([
      '"name" must say what the shape is called; it is not there.',
      '"group" must be one of the families of the Library (Agents, Tools); it is "Robots".',
    ])
  })

  it.each([
    ['a name of 81 characters', 'a'.repeat(81), `This one is "${'a'.repeat(40)}…", of 81 characters.`],
    ['a name with a capital letter and a space', 'Kiro IDE', 'This one is "Kiro IDE".'],
    ['a name that is a path', '../kiro-ide', 'This one is "../kiro-ide".'],
  ])("refuses a file whose name is no id: %s", (_what, id, ending) => {
    expect(faultsOf(ROUTER, id)).toEqual([`The name of a shape's file is the shape's id: lower-case letters, digits and hyphens, 80 at the most. ${ending}`])
  })
})

describe("what a shape's file says that the app does not know is left, said, and the shape taken", () => {
  it('a property the app does not know', () => {
    const read = taken({ ...ROUTER, icon: 'router.svg', style: { fill: '#8e47ff', shadow: '#000000' }, size: { width: 150, radius: 4 } })
    expect(read.left).toEqual(['Ignored the unknown property "icon".', 'Ignored the unknown property "style.shadow".', 'Ignored the unknown property "size.radius".'])
    expect(read.shape).toEqual({ id: 'router', ...ROUTER, label: 'Router', style: { fill: '#8e47ff' }, size: { width: 150 } })
  })

  it('a property named __proto__, which reaches no object of the app', () => {
    const read = taken('{ "name": "Router", "hint": "h", "group": "Agents", "kind": "box", "__proto__": { "polluted": true, "glyph": "bot" } }')
    expect(read.left).toEqual(['Ignored the unknown property "__proto__".'])
    expect(read.shape).toEqual({ id: 'router', name: 'Router', label: 'Router', hint: 'h', group: 'Agents', kind: 'box' })
    expect(Object.getPrototypeOf(read.shape)).toBe(Object.prototype)
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined()
  })

  it('a glyph nobody has: the shape stands without a sign', () => {
    const read = taken({ ...ROUTER, glyph: 'rocket' })
    expect(read.left).toEqual(['Superglass has no glyph named "rocket": the shape was taken without a sign.'])
    expect(read.shape.glyph).toBeUndefined()
  })
})

describe("what a shape's file says of how the shape runs", () => {
  const CAN_SAY = 'It can say: role, by, workers, takes, varies, hours, holds, patience, gathers, joins, outcomes, sends, laps, makes, every, cost, costPerHour, tokens, fails, resumes, flaws, catches, budget, call, as.'
  const KINDS_OF_WORK = 'request, event, signal, task, spec, change, pull-request, release, incident, result, lesson, approval, question, message, model-call, tool-call, context, memory, trace, file'
  const A_NAME = 'a name is 1 to 24 letters, digits or spaces, the first a letter, and no word every object has, such as "constructor"'

  it.each([
    ['a run that is no object', 'fast', '"run" must be an object like { "takes": 0.1 }; it is "fast".'],
    ['a field no run has', { speed: 3 }, `"run.speed" is nothing a shape's file can say of its run. ${CAN_SAY}`],
    ['a field no file can say yet', { facts: { repository: 'superglass' } }, `"run.facts" is nothing a shape's file can say of its run. ${CAN_SAY}`],
    ['a time below 0', { takes: -1 }, '"run.takes" must be a number from 0 to 31622400; it is -1.'],
    ['a share above 1', { flaws: 1.5 }, '"run.flaws" must be a number from 0 to 1; it is 1.5.'],
    ['a number that is a text', { cost: '0.9' }, '"run.cost" must be a number from 0 to 1000000000; it is "0.9".'],
    ['a count that is not whole', { workers: 1.5 }, '"run.workers" must be a whole number from 0 to 100000; it is 1.5.'],
    ['a word that is not of its list', { by: 'robot' }, '"run.by" must be one of agent, code, person, system; it is "robot".'],
    ['a yes or no that is a word', { joins: 'yes' }, '"run.joins" must be true or false; it is "yes".'],
    ['a family the Library does not have', { as: 'Robots' }, '"run.as" must be one of the families of the Library (Agents, Tools); it is "Robots".'],
    ['work of a kind the app does not come with', { makes: 'parcel' }, `"run.makes" must be one of ${KINDS_OF_WORK}; it is "parcel".`],
    ['a call that carries no kind of work', { call: 7 }, `"run.call" must be one of ${KINDS_OF_WORK}; it is 7.`],
    ['outcomes that are no object', { outcomes: 'passed' }, '"run.outcomes" must be an object like { "passed": 0.8, "failed": 0.2 }; it is "passed".'],
    ['more outcomes than a shape has', { outcomes: Object.fromEntries([...'abcdefghi'].map((name) => [name, 0.1])) }, '"run.outcomes" names 9 outcomes; a shape has 8 at the most.'],
    ['an outcome whose name starts with a digit', { outcomes: { passed: 0.5, '9 lives': 0.5 } }, `"run.outcomes" names "9 lives", which cannot name an outcome: ${A_NAME}.`],
    ['an outcome named by a word every object has', { outcomes: { constructor: 1 } }, `"run.outcomes" names "constructor", which cannot name an outcome: ${A_NAME}.`],
    ['an outcome with a share above 1', { outcomes: { passed: 1.5 } }, '"run.outcomes.passed" must be a number from 0 to 1; it is 1.5.'],
  ])('refuses %s', (_what, run, sentence) => {
    expect(faultsOf({ ...ROUTER, run })).toEqual([sentence])
  })

  it('refuses a number past every number', () => {
    expect(faultsOf('{ "name": "Router", "hint": "h", "group": "Agents", "kind": "box", "run": { "takes": 1e999 } }')).toEqual(['"run.takes" must be a number from 0 to 31622400; it is Infinity.'])
  })

  it('refuses a field named __proto__, which reaches no object of the app', () => {
    const faults = faultsOf('{ "name": "Router", "hint": "h", "group": "Agents", "kind": "box", "run": { "__proto__": { "takes": 5 } } }')
    expect(faults).toEqual([`"run.__proto__" is nothing a shape's file can say of its run. ${CAN_SAY}`])
    expect(({} as { takes?: number }).takes).toBeUndefined()
  })

  it('takes each bound itself, and a run that says nothing', () => {
    expect(taken({ ...ROUTER, run: { takes: 0, varies: 1, laps: 1000, resumes: false, hours: 'office' } }).shape.run).toEqual({ takes: 0, varies: 1, laps: 1000, resumes: false, hours: 'office' })
    expect(taken({ ...ROUTER, run: {} }).shape.run).toEqual({})
  })

  it('takes the work a shape makes, the work a call into it carries, and how its work ends', () => {
    const run = { makes: 'task', call: 'trace', outcomes: { passed: 0.8, 'sent back': 0.2 } }
    expect(taken({ ...ROUTER, run }).shape.run).toEqual(run)
  })

  it('takes a shape whose work ends one way: its outcomes are an empty object', () => {
    expect(taken({ ...ROUTER, run: { outcomes: {} } }).shape.run).toEqual({ outcomes: {} })
  })
})

describe("the everyday words a shape's file says it is also found by", () => {
  it('are one line: a line break between two words is a space', () => {
    expect(taken({ ...ROUTER, words: ' dispatcher\nswitchboard\toperator ' })).toMatchObject({ shape: { words: 'dispatcher switchboard operator' }, left: [] })
  })

  it('are kept up to their bound, at the end of a word, and what was left is said', () => {
    const read = taken({ ...ROUTER, words: Array(12).fill('dispatcher').join(' ') })
    expect(read.shape.words).toBe(Array(11).fill('dispatcher').join(' '))
    expect(read.shape.words).toHaveLength(120)
    expect(read.left).toEqual(['"words" is one line of 120 characters at the most: the words past them were left.'])
  })

  it('are a text, or the file gives no shape', () => {
    expect(faultsOf({ ...ROUTER, words: ['dispatcher'] })).toEqual(['"words" must be a text; it is a list.'])
  })

  it('are not there for a shape whose file says none', () => {
    expect(taken(ROUTER).shape).not.toHaveProperty('words')
  })
})

describe("a shape's id", () => {
  it('is lower-case letters, digits and hyphens, as long as the name of a file of a pack may be', () => {
    expect(['kiro-ide', 's3', '2fa-key', 'a'.repeat(PACK_LIMITS.fileName)].filter((id) => !isShapeId(id))).toEqual([])
    expect(['', 'Kiro', 'kiro_ide', 'kiro.ide', '-kiro', 'kiro ide', 'a'.repeat(PACK_LIMITS.fileName + 1)].filter(isShapeId)).toEqual([])
  })
})

describe("what a shape's file says of the shape's data flow", () => {
  const CAN_SAY = 'It can say: role, rate, delay, routing.'

  it.each([
    ['a flow that is no object', 'fast', '"sim" must be an object like { "delay": 0.4 }; it is "fast".'],
    ['a setting no flow has', { speed: 3 }, `"sim.speed" is nothing a shape's file can say of its data flow. ${CAN_SAY}`],
    ['a delay past its bound', { delay: 3601 }, '"sim.delay" must be a number from 0 to 3600; it is 3601.'],
    ['a rate below 0', { rate: -1 }, '"sim.rate" must be a number from 0 to 1000; it is -1.'],
    ['a number that is a text', { rate: '2' }, '"sim.rate" must be a number from 0 to 1000; it is "2".'],
    ['a role that is not of its list', { role: 'start' }, '"sim.role" must be one of auto, source, process, sink; it is "start".'],
    ['a routing that is not of its list', { routing: 'first' }, '"sim.routing" must be one of random, all, roundRobin; it is "first".'],
  ])('refuses %s', (_what, sim, sentence) => {
    expect(faultsOf({ ...ROUTER, sim })).toEqual([sentence])
  })

  it('refuses a setting named __proto__, which reaches no object of the app', () => {
    const faults = faultsOf('{ "name": "Router", "hint": "h", "group": "Agents", "kind": "box", "sim": { "__proto__": { "delay": 5 } } }')
    expect(faults).toEqual([`"sim.__proto__" is nothing a shape's file can say of its data flow. ${CAN_SAY}`])
    expect(({} as { delay?: number }).delay).toBeUndefined()
  })

  it('takes each bound itself, and a flow that says nothing', () => {
    expect(taken({ ...ROUTER, sim: { role: 'sink', rate: 1000, delay: 0, routing: 'all' } }).shape.sim).toEqual({ role: 'sink', rate: 1000, delay: 0, routing: 'all' })
    expect(taken({ ...ROUTER, sim: {} }).shape.sim).toEqual({})
  })

  it('is not there for a shape whose file says none', () => {
    expect(taken(ROUTER).shape).not.toHaveProperty('sim')
  })
})

describe('a shape whose file says it is like a shape that comes with the app', () => {
  const QUEUE = { kind: 'box', group: 'Tools', size: { width: 190, depth: 64 }, sim: { delay: 0.2 } } as const
  const SHIPPED: typeof LISTS = { ...LISTS, shipped: (id) => (id === 'queue' ? QUEUE : id === 'fast-queue' ? { ...QUEUE, like: 'queue' } : undefined) }
  const SAYS = { name: 'Router', hint: ROUTER.hint }

  it('takes that shape\'s outline, family, size and data flow where its own file leaves them out, and runs as it', () => {
    expect(taken({ ...SAYS, like: 'queue' }, 'router', SHIPPED).shape).toEqual({ id: 'router', ...SAYS, label: 'Router', ...QUEUE, like: 'queue' })
  })

  it('keeps what its own file says', () => {
    const own = { ...ROUTER, size: { height: 40 }, sim: { role: 'source' } }
    expect(taken({ ...own, like: 'queue' }, 'router', SHIPPED).shape).toEqual({ id: 'router', ...own, label: 'Router', like: 'queue' })
  })

  it('runs as what the shape it names runs as, where that one is itself like another', () => {
    expect(taken({ ...SAYS, like: 'fast-queue' }, 'router', SHIPPED).shape.like).toBe('queue')
  })

  it.each([
    ['an id no such shape has', 'router-9', '"router-9"'],
    ['what is no text', 7, '7'],
  ])('refuses %s, in one sentence', (_what, like, said) => {
    expect(faultsOf({ ...SAYS, like }, 'router', SHIPPED)).toEqual([`"like" must be the id of a shape that comes with Superglass; it is ${said}.`])
  })

  it('refuses it where its reader was handed no shape that comes with the app', () => {
    expect(faultsOf({ ...ROUTER, like: 'queue' })).toEqual(['"like" must be the id of a shape that comes with Superglass; it is "queue".'])
  })

  it('says nothing of a likeness for a shape whose file names none', () => {
    expect(taken(ROUTER, 'router', SHIPPED).shape).not.toHaveProperty('like')
  })
})

describe("a shape whose file says it is one of AWS's", () => {
  const SHELVED: typeof LISTS = { ...LISTS, awsCategories: ['Storage', 'Compute'] }
  const CATEGORIES = "AWS's categories (Storage, Compute)"

  it('is shelved where its file says, under the short word it gives, where its reader was handed the categories', () => {
    expect(taken({ ...ROUTER, aws: { category: 'Storage', short: ' S3\n' } }, 'router', SHELVED).shape.aws).toEqual({ category: 'Storage', short: 'S3' })
    expect(taken({ ...ROUTER, aws: { category: 'Compute' } }, 'router', SHELVED).shape.aws).toEqual({ category: 'Compute' })
  })

  it.each([
    ['a shelf that is no object', 's3', '"aws" must be an object like { "category": "Storage", "short": "S3" }; it is "s3".'],
    ['a category AWS does not have', { category: 'Robots' }, `"aws.category" must be one of ${CATEGORIES}; it is "Robots".`],
    ['no category', { short: 'S3' }, `"aws.category" must be one of ${CATEGORIES}; it is not there.`],
    ['a short word that is no text', { category: 'Storage', short: 3 }, '"aws.short" must be a text; it is 3.'],
  ])('refuses %s', (_what, aws, sentence) => {
    expect(faultsOf({ ...ROUTER, aws }, 'router', SHELVED)).toEqual([sentence])
  })

  it('leaves what else the file says of the shelf, and says so', () => {
    const read = taken({ ...ROUTER, aws: { category: 'Storage', like: 'queue' } }, 'router', SHELVED)
    expect(read.left).toEqual(['Ignored the unknown property "aws.like".'])
    expect(read.shape.aws).toEqual({ category: 'Storage' })
  })

  it('is a property nobody knows where its reader was handed no categories: a pack a person copied cannot say it', () => {
    const read = taken({ ...ROUTER, aws: { category: 'Storage' } })
    expect(read.left).toEqual(['Ignored the unknown property "aws".'])
    expect(read.shape).not.toHaveProperty('aws')
  })
})

describe('a shape whose file says it stays plain', () => {
  const MAY_SAY: typeof LISTS = { ...LISTS, plain: true }

  it('stays plain where its file says true, where its reader was told that a file may say so', () => {
    expect(taken({ ...ROUTER, plain: true }, 'router', MAY_SAY)).toMatchObject({ shape: { plain: true }, left: [] })
    expect(taken({ ...ROUTER, plain: false, glyph: 'bot' }, 'router', MAY_SAY)).toMatchObject({ shape: { glyph: 'bot' }, left: [] })
    expect(taken({ ...ROUTER, plain: false }, 'router', MAY_SAY).shape).not.toHaveProperty('plain')
    expect(taken(ROUTER, 'router', MAY_SAY).shape).not.toHaveProperty('plain')
  })

  it.each([
    ['what is neither true nor false', { plain: 'yes' }, '"plain" must be true or false; it is "yes".'],
    ['a glyph beside it', { plain: true, glyph: 'bot' }, 'A file says "plain" or "glyph", not both: a glyph is the sign on a shape\'s picture, and a shape that stays plain has no picture.'],
  ])('refuses %s', (_what, said, sentence) => {
    expect(faultsOf({ ...ROUTER, ...said }, 'router', MAY_SAY)).toEqual([sentence])
  })

  it('is a property nobody knows where its reader was not told so: a pack a person copied cannot say it', () => {
    const read = taken({ ...ROUTER, plain: true })
    expect(read.left).toEqual(['Ignored the unknown property "plain".'])
    expect(read.shape).not.toHaveProperty('plain')
  })
})

describe('a file that says too much, or what nobody sees', () => {
  const many = (count: number, letter: string): Record<string, number> => Object.fromEntries(Array.from({ length: count }, (_, index) => [`${letter}${index}`, 1]))

  it('gets thirteen sentences at the most for the properties that no shape has, however many it holds', () => {
    expect(taken({ ...ROUTER, ...many(1_000, 'p') }).left).toHaveLength(13)
  })

  it('is read no further once what it says of a run, or of a data flow, held thirteen faults', () => {
    expect(faultsOf({ ...ROUTER, run: many(1_000, 'f') })).toHaveLength(13)
    expect(faultsOf({ ...ROUTER, sim: many(1_000, 'f') })).toHaveLength(13)
  })

  it('loses the letters nobody sees in its name, label, hint and words: a line separator, a soft hyphen, a zero-width space', () => {
    const unseen = '\u0085\u00ad\u200b\u200c\u2028\u2029\u2060\ufeff'
    const read = taken({ ...ROUTER, name: `Rou${unseen}ter`, label: `Rou${unseen}te`, hint: `Sends${unseen} each request`, words: `dis${unseen}patcher` })
    expect(read.shape).toMatchObject({ name: 'Router', label: 'Route', hint: 'Sends each request', words: 'dispatcher' })
  })

  it('keeps the joiner that makes one sign of several', () => {
    expect(taken({ ...ROUTER, name: 'Team \u{1f469}\u200d\u{1f4bb}' }).shape.name).toBe('Team \u{1f469}\u200d\u{1f4bb}')
  })

  it('is left, with the reason, where its name holds nothing that is seen', () => {
    expect(faultsOf({ ...ROUTER, name: '\u200b\u2060' })[0]).toMatch(/^"name" must say .*; it is empty\.$/)
  })
})

describe('the font that a shape\'s file says under its style', () => {
  const OUTLINES: ShapeLists<'text' | 'note' | 'box', 'Agents' | 'Tools'> = {
    kinds: ['text', 'note', 'box'],
    groups: ['Agents', 'Tools'],
    hasGlyph: () => false,
    shipped: (id) => (id === 'caption' ? { kind: 'text', group: 'Tools' } : undefined),
  }
  const LEDGER = { name: 'Ledger line', hint: 'One row of figures, column under column', group: 'Tools' }
  const mustBe = (value: string): string => `"style.font" must be "mono"; it is ${value}.`
  const read = (file: unknown) => readShape('ledger-line', textOf(file), OUTLINES)

  it.each(['text', 'note'] as const)('is read whole on a %s, and nothing is left', (kind) => {
    expect(read({ ...LEDGER, kind, style: { font: 'mono' } })).toEqual({
      ok: true,
      shape: { id: 'ledger-line', ...LEDGER, kind, label: 'Ledger line', style: { font: 'mono' } },
      order: undefined,
      left: [],
    })
  })

  it('is taken by a file with no outline of its own that is like a text of the app', () => {
    expect(read({ name: LEDGER.name, hint: LEDGER.hint, like: 'caption', style: { font: 'mono' } })).toMatchObject({ ok: true, shape: { kind: 'text', style: { font: 'mono' } }, left: [] })
  })

  it('is left on an outline that draws no font: the shape is taken without the word, and one sentence says so', () => {
    expect(read({ ...LEDGER, kind: 'box', style: { font: 'mono', bold: true } })).toEqual({
      ok: true,
      shape: { id: 'ledger-line', ...LEDGER, kind: 'box', label: 'Ledger line', style: { bold: true } },
      order: undefined,
      left: ['"style.font" is drawn on a text shape and a note: the shape was taken without it.'],
    })
  })

  it.each<[string, unknown, string]>([
    ['another word', 'slab', '"slab"'],
    ['the word with a capital', 'Mono', '"Mono"'],
    ['a space before the word', ' mono', '" mono"'],
    ['a space after the word', 'mono ', '"mono "'],
    ['the empty text', '', '""'],
    ['a number', 7, '7'],
    ['true', true, 'true'],
    ['a list that holds the word', ['mono'], 'a list'],
    ['an object', { mono: true }, 'an object'],
    ['null', null, 'empty (null)'],
    ['a word that every object has: constructor', 'constructor', '"constructor"'],
    ['a word that every object has: toString', 'toString', '"toString"'],
    ['a word that every object has: hasOwnProperty', 'hasOwnProperty', '"hasOwnProperty"'],
    ['a word that every object has: __proto__', '__proto__', '"__proto__"'],
  ])('gives no shape for %s, on an outline that draws a font and on one that draws none', (_what, font, value) => {
    for (const kind of OUTLINES.kinds) expect(read({ ...LEDGER, kind, style: { font } }), kind).toEqual({ ok: false, faults: [mustBe(value)] })
  })

  it('says 40 letters at the most of a value of 100,000', () => {
    const answer = read({ ...LEDGER, kind: 'text', style: { font: 'q'.repeat(100_000) } })
    const faults = answer.ok ? [] : answer.faults
    expect(faults).toHaveLength(1)
    expect(faults[0].split('q').length - 1).toBe(40)
    expect(faults[0].length).toBeLessThan(100)
  })

  it('is a property nobody knows where it stands beside the style and not under it', () => {
    expect(read({ ...LEDGER, kind: 'text', font: 'mono' })).toEqual({
      ok: true,
      shape: { id: 'ledger-line', ...LEDGER, kind: 'text', label: 'Ledger line' },
      order: undefined,
      left: ['Ignored the unknown property "font".'],
    })
  })
})

describe('how the name of a shape is shown, as its file says under its style', () => {
  const mustBe = (value: string): string => `"style.labelMode" must be "flat" or "billboard"; it is ${value}.`

  it.each([...LABEL_MODES])('is read as %s on every outline, and nothing is left', (labelMode) => {
    for (const kind of LISTS.kinds) {
      expect(readShape('router', textOf({ ...ROUTER, kind, style: { labelMode, bold: true } }), LISTS), kind).toEqual({
        ok: true,
        shape: { id: 'router', ...ROUTER, kind, label: 'Router', style: { labelMode, bold: true } },
        order: undefined,
        left: [],
      })
    }
  })

  it('is no word of a shape whose file says none', () => {
    expect(taken({ ...ROUTER, style: { bold: true } }).shape.style).toEqual({ bold: true })
  })

  it('names in its refusal the words that a drawing can say, each once and in their order', () => {
    expect(faultsOf({ ...ROUTER, style: { labelMode: 'upright' } })).toEqual([`"style.labelMode" must be ${LABEL_MODES.map((mode) => `"${mode}"`).join(' or ')}; it is "upright".`])
  })

  it.each<[string, unknown, string]>([
    ['another word', 'upright', '"upright"'],
    ['the word with a capital', 'Billboard', '"Billboard"'],
    ['a space after the word', 'flat ', '"flat "'],
    ['the empty text', '', '""'],
    ['a number', 7, '7'],
    ['true', true, 'true'],
    ['a list that holds the word', ['billboard'], 'a list'],
    ['an object', { billboard: true }, 'an object'],
    ['null', null, 'empty (null)'],
    ['a word that every object has: constructor', 'constructor', '"constructor"'],
    ['a word that every object has: __proto__', '__proto__', '"__proto__"'],
  ])('gives no shape for %s', (_what, labelMode, value) => {
    expect(faultsOf({ ...ROUTER, style: { labelMode } })).toEqual([mustBe(value)])
  })

  it('says 40 letters at the most of a value of 100,000', () => {
    const faults = faultsOf({ ...ROUTER, style: { labelMode: 'q'.repeat(100_000) } })
    expect(faults).toHaveLength(1)
    expect(faults[0].split('q').length - 1).toBe(40)
    expect(faults[0].length).toBeLessThan(120)
  })

  it('is a property nobody knows where it stands beside the style and not under it', () => {
    expect(taken({ ...ROUTER, labelMode: 'billboard' })).toMatchObject({ shape: { id: 'router' }, left: ['Ignored the unknown property "labelMode".'] })
    expect(taken({ ...ROUTER, labelMode: 'billboard' }).shape.style).toBeUndefined()
  })
})

describe('the prompt that the label of a shape keeps, as its file says under its style', () => {
  /** A character by its number: none that a person does not see is typed into this file. */
  const mark = (code: number): string => String.fromCodePoint(code)
  const mustBe = (value: string): string => `"style.prompt" must be ${PROMPT_IS}; it is ${value}.`

  it.each(['$', '>', 'quay ~ $', 'x'.repeat(12), mark(0x25b6)])('is read as %j on every outline, and nothing is left', (prompt) => {
    for (const kind of LISTS.kinds) {
      expect(readShape('router', textOf({ ...ROUTER, kind, style: { prompt, bold: true } }), LISTS), kind).toEqual({
        ok: true,
        shape: { id: 'router', ...ROUTER, kind, label: 'Router', style: { prompt, bold: true } },
        order: undefined,
        left: [],
      })
    }
  })

  it('lays no sign into the label that the file says, nor into the name where it says none', () => {
    expect(taken({ ...ROUTER, style: { prompt: '$' } }).shape.label).toBe('Router')
    expect(taken({ ...ROUTER, label: 'route --all', style: { prompt: '$' } }).shape.label).toBe('route --all')
  })

  it.each<[string, unknown, string]>([
    ['no character', '', '""'],
    ['13 characters', 'x'.repeat(13), '"xxxxxxxxxxxxx"'],
    ['a letter that the font does not draw', mark(0x4e2d), `"${mark(0x4e2d)}"`],
    ['a number', 7, '7'],
    ['true', true, 'true'],
    ['a list that holds a prompt', ['$'], 'a list'],
    ['an object', { sign: '$' }, 'an object'],
    ['null', null, 'empty (null)'],
  ])('gives no shape for a value with %s', (_what, prompt, value) => {
    expect(faultsOf({ ...ROUTER, style: { prompt } })).toEqual([mustBe(value)])
  })

  it.each<[string, string]>([
    ['two lines', `$${mark(10)}>`],
    ['a tab', `$${mark(9)}`],
    ['an escape', `${mark(27)}[31m$`],
    ['a direction override', `${mark(0x202e)}$`],
    ['a right-to-left mark', `${mark(0x200f)}$`],
    ['a space of no width', `$${mark(0x200b)}`],
  ])('gives no shape for a value with %s, and its one sentence carries none of the marks', (_what, prompt) => {
    const faults = faultsOf({ ...ROUTER, style: { prompt } })
    expect(faults).toHaveLength(1)
    expect(faults[0].startsWith(`"style.prompt" must be ${PROMPT_IS}; it is `)).toBe(true)
    for (const code of [10, 9, 27, 0x202e, 0x200f, 0x200b]) expect(faults[0]).not.toContain(mark(code))
  })

  it.each([...PROMPTS_UNSEEN, ...PROMPTS_PARTLY_UNSEEN])('gives no shape for a value that nobody sees whole, %s, with the one sentence', (_what, prompt) => {
    const faults = faultsOf({ ...ROUTER, style: { prompt } })
    expect(faults).toHaveLength(1)
    expect(faults[0].startsWith(`"style.prompt" must be ${PROMPT_IS}; it is `)).toBe(true)
  })

  it.each([...PROMPTS_SEEN])('still reads %j, and nothing is left', (prompt) => {
    expect(taken({ ...ROUTER, style: { prompt } })).toMatchObject({ shape: { style: { prompt } }, left: [] })
  })

  it('says 40 letters at the most of a value of 100,000', () => {
    const faults = faultsOf({ ...ROUTER, style: { prompt: 'q'.repeat(100_000) } })
    expect(faults).toHaveLength(1)
    expect(faults[0].split('q').length - 1).toBe(40)
    expect(faults[0].length).toBeLessThan(160)
  })

  it('is a property nobody knows where it stands beside the style and not under it', () => {
    expect(taken({ ...ROUTER, prompt: '$' })).toMatchObject({ shape: { id: 'router' }, left: ['Ignored the unknown property "prompt".'] })
    expect(taken({ ...ROUTER, prompt: '$' }).shape.style).toBeUndefined()
  })
})

describe('the inks of the label of a shape, as its file says under its style', () => {
  const mustBe = (value: string): string => `"style.inks" must be ${INKS_DRAWN.map((word) => `"${word}"`).join(' or ')}; it is ${value}.`

  it.each([...INKS_DRAWN])('is read as %j on every outline, and nothing is left', (inks) => {
    for (const kind of LISTS.kinds) {
      expect(readShape('router', textOf({ ...ROUTER, kind, style: { inks, bold: true } }), LISTS), kind).toEqual({
        ok: true,
        shape: { id: 'router', ...ROUTER, kind, label: 'Router', style: { inks, bold: true } },
        order: undefined,
        left: [],
      })
    }
  })

  it('says the words that this build draws', () => {
    expect(mustBe('7')).toBe('"style.inks" must be "shell" or "code"; it is 7.')
  })

  it.each<[string, unknown, string]>([
    ['a word that no build draws', 'rainbow', '"rainbow"'],
    ['the word in capital letters', 'SHELL', '"SHELL"'],
    ['the word that an operation takes inks off by', 'none', '"none"'],
    ['no character', '', '""'],
    ['a number', 7, '7'],
    ['true', true, 'true'],
    ['a list that holds the word', ['shell'], 'a list'],
    ['an object', { word: 'shell' }, 'an object'],
    ['null', null, 'empty (null)'],
  ])('gives no shape for %s', (_what, inks, value) => {
    expect(faultsOf({ ...ROUTER, style: { inks } })).toEqual([mustBe(value)])
  })

  it('says 40 letters at the most of a value of 100,000', () => {
    const faults = faultsOf({ ...ROUTER, style: { inks: 'q'.repeat(100_000) } })
    expect(faults).toHaveLength(1)
    expect(faults[0].split('q').length - 1).toBe(40)
    expect(faults[0].length).toBeLessThan(160)
  })

  it('is a property nobody knows where it stands beside the style and not under it', () => {
    expect(taken({ ...ROUTER, inks: 'shell' })).toMatchObject({ shape: { id: 'router' }, left: ['Ignored the unknown property "inks".'] })
    expect(taken({ ...ROUTER, inks: 'shell' }).shape.style).toBeUndefined()
  })
})

describe('what a file says, handed as an object that is parsed already', () => {
  const SAID: unknown[] = [ROUTER, { ...ROUTER, label: 'Route', size: { width: 150 }, order: 3 }, { ...ROUTER, kind: 'star' }, { name: 'Router' }, ['Router'], 'Router', null, 7]

  it('is the shape, or the sentences, that the text of the same file gives', () => {
    for (const said of SAID) expect(shapeOfSaid('router', said, LISTS)).toEqual(readShape('router', JSON.stringify(said), LISTS))
  })

  it('says a name that is no id as the name of a file is said', () => {
    for (const id of ['Router', 'toString', '', 'r'.repeat(PACK_LIMITS.fileName + 1)]) {
      const read = shapeOfSaid(id, ROUTER, LISTS)
      expect(read).toEqual(readShape(id, JSON.stringify(ROUTER), LISTS))
      expect(read.ok).toBe(false)
    }
  })

  it('parses no text', () => {
    const parse = vi.spyOn(JSON, 'parse')
    try {
      expect(shapeOfSaid('router', ROUTER, LISTS).ok).toBe(true)
      expect(parse).toHaveBeenCalledTimes(0)
    } finally {
      parse.mockRestore()
    }
  })

  it('reads the words that every object has as no property of what was said', () => {
    expect(shapeOfSaid('constructor', ROUTER, LISTS)).toMatchObject({ ok: true, shape: { id: 'constructor', name: 'Router' } })
    expect(shapeOfSaid('router', Object.create(ROUTER), LISTS)).toMatchObject({ ok: false })
  })
})

describe("the leaves that only the reader of a pack's table of rows hands", () => {
  const ROW: ShapeLists<'box' | 'roundedBox', 'Agents' | 'Tools'> = { ...LISTS, awsCategories: ['Storage'], hintMayBeEmpty: true, nameMost: 80 }
  const FILE: ShapeLists<'box' | 'roundedBox', 'Agents' | 'Tools'> = { ...LISTS, awsCategories: ['Storage'] }
  const letters = (count: number): string => 'n'.repeat(count)
  const named = (count: number) => ({ ...ROUTER, name: letters(count), label: letters(count), aws: { category: 'Storage', short: letters(count) } })

  it('take a hint that is empty or not there', () => {
    const { hint: _hint, ...noHint } = ROUTER
    expect(shapeOfSaid('router', { ...ROUTER, hint: '' }, ROW)).toMatchObject({ ok: true, shape: { hint: '' } })
    expect(shapeOfSaid('router', noHint, ROW)).toMatchObject({ ok: true, shape: { hint: '' } })
  })

  it('still refuse a hint that is no text', () => {
    expect(shapeOfSaid('router', { ...ROUTER, hint: 7 }, ROW)).toEqual({ ok: false, faults: ['"hint" must be a text; it is 7.'] })
  })

  it.each([41, 80])('take a name, a label and a short word of %i letters whole', (count) => {
    expect(shapeOfSaid('router', named(count), ROW)).toMatchObject({ ok: true, shape: { name: letters(count), label: letters(count), aws: { short: letters(count) } } })
  })

  it('cut a name, a label and a short word past their bound at the bound', () => {
    expect(shapeOfSaid('router', named(81), ROW)).toMatchObject({ ok: true, shape: { name: letters(80), label: letters(80), aws: { short: letters(80) } } })
  })

  it('reach no file: without them an empty hint is refused and a name of 41 letters is cut at 40', () => {
    const { hint: _hint, ...noHint } = ROUTER
    expect(faultsOf({ ...ROUTER, hint: '' }, 'router', FILE)).toEqual(['"hint" must say what the shape is for, in one sentence; it is empty.'])
    expect(faultsOf(noHint, 'router', FILE)).toEqual(['"hint" must say what the shape is for, in one sentence; it is not there.'])
    expect(taken(named(41), 'router', FILE).shape).toMatchObject({ name: letters(40), label: letters(40), aws: { short: letters(40) } })
  })
})
