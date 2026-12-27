import { beforeAll, describe, expect, it } from 'vitest'
import { quoted } from '../api/labelSaid'
import { applyOps } from '../api/ops'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { createDocument } from '../model/defaults'
import type { Condition } from './kinds'
import { loadMap } from './map'
import type { DefinitionMap } from './map'
import { keysListed, ownCondition, ruleHeld } from './ruleByList'
import { MADE_UP_MAP } from './testing'
import { writeDefinition } from './write'
import type { Written } from './write'

/* The rule of a gate held against the list of the form: by the list alone, and as the writer of a file writes it and says what it left out. */

type Facts = Record<string, string>
const sign = (code: number): string => String.fromCodePoint(code)
const RULE = 'needs.exception-rule'
const HANDED = { say: quoted, inReadingOrder }
const text = (word: string) => ({ kind: 'text', text: word, quoted: false }) as const
const named = (when: string, ...keys: string[]): Condition => ({ when, values: keys.map((key) => [key, text('x')]) })
const names = (rows: readonly Condition[]): string[] => rows.map((row) => row.when)

/** The app's own copy of the map: its list holds the conditions of five gates. */
let map: DefinitionMap
beforeAll(async () => {
  map = await loadMap()
})

/**
 * The file of a made-up ropewalk: a station and behind it the gate "Tar gate", which is what `is` names and says
 * these facts. The facts are laid on the shapes, so that a rule and the name of a place may be longer than a door
 * lets one in. A card names the places where one is handed.
 */
function ropewalk(is: string, facts: Facts, { card, on = map, label = 'Tar gate', mode = true }: { card?: Facts; on?: DefinitionMap; label?: string; mode?: boolean } = {}): Written {
  let step = 0
  const shape = (id: string, concept: string, name: string, own: Facts = {}): object => ({ op: 'addShape', id, concept, label: name, position: { x: 300 * step++, z: 0 }, factory: { facts: own } })
  const ops = [shape('card', 'abstract-definition', 'Ropewalk'), shape('hackle', 'abstract-station-intake', 'Hackle'), shape('tar', 'abstract-slot', label, { is }), { op: 'connect', from: 'hackle', to: 'tar' }]
  const doc = applyOps(createDocument('Ropewalk'), card ? ops : ops.slice(1)).doc
  const laid = { is, ...(mode ? { 'needs.mode': 'human-on-exception' } : {}), ...facts }
  const nodes = { ...doc.nodes, tar: { ...doc.nodes.tar, factory: { facts: laid } }, ...(card ? { card: { ...doc.nodes.card, factory: { facts: card } } } : {}) }
  const out = writeDefinition({ ...doc, nodes }, on, HANDED)
  if ('refused' in out) throw new Error(out.refused)
  return out
}
/** The lines of the file that write the gate's block, without their indent. */
const gates = (file: Written): string[] => {
  const lines = file.text.split('\n')
  const from = lines.findIndex((line) => line.startsWith('gates:'))
  return lines.slice(from).map((line) => line.trim()).filter(Boolean)
}
const rule = (...conditions: string[]): Facts => ({ [RULE]: `[${conditions.join(', ')}]` })
const SAYS_OTHER = 'a file knows no such condition. Use "other" with a sentence under "about".'

describe('the list of the form', () => {
  it('names 18 conditions in the copy of the app (a condition that the form gains turns this count), and the one for a reason of one’s own', () => {
    expect(map.form.conditions).toHaveLength(18)
    expect(ownCondition(map)).toEqual({ when: 'other', key: 'about' })
    expect(ownCondition(MADE_UP_MAP)).toBeUndefined()
  })

  it('gives a condition its keys in the order of the form, and none to a name that it lacks', () => {
    expect([keysListed(map, 'change-risk'), keysListed(map, 'first-exposure'), keysListed(map, 'tide-turn')]).toEqual([['at-least'], [], []])
  })
})

describe('a rule held against the list', () => {
  it('keeps what the list names for that gate with its keys, in their order, and names the rest by why', () => {
    const rows = [named('tide-turn'), named('change-risk', 'at-least'), named('first-exposure'), named('touches', 'areas'), named('change-size'), named('service-tier', 'in')]
    const held = ruleHeld(rows, 'gate-merge', map)
    expect(names(held.kept)).toEqual(['change-risk', 'touches'])
    expect(held.left).toEqual({ name: ['tide-turn'], gate: ['first-exposure'], keys: ['change-size', 'service-tier'] })
  })

  it('asks the gate only where the slot is a gate of the map', () => {
    const rows = [named('attempts', 'above'), named('first-exposure')]
    expect(names(ruleHeld(rows, 'gate-deploy', map).kept)).toEqual(['first-exposure'])
    expect(names(ruleHeld(rows, 'gate-production-action', map).kept)).toEqual(['attempts'])
    for (const is of ['human-approval-gate', 'station-build', 'no-such-thing', undefined]) expect(names(ruleHeld(rows, is, map).kept), String(is)).toEqual(['attempts', 'first-exposure'])
  })

  it('takes a condition that names no gate at every gate', () => {
    for (const is of ['gate-spec', 'gate-merge', 'gate-deploy', 'gate-binding-change', 'gate-production-action']) expect(names(ruleHeld([named('other', 'about')], is, map).kept), is).toEqual(['other'])
  })

  it('holds the keys: each of the list once, and no other', () => {
    const left = (row: Condition): readonly string[] => ruleHeld([row], 'gate-merge', map).left.keys
    expect([left(named('change-risk', 'at-least')), left(named('change-risk')), left(named('change-risk', 'at-least', 'since')), left(named('change-risk', 'since')), left(named('change-risk', 'at-least', 'at-least'))]).toEqual([[], ['change-risk'], ['change-risk'], ['change-risk'], ['change-risk']])
  })

  it('finds no condition under a word that every object has, as a name or as a key', () => {
    const words = ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']
    expect(ruleHeld(words.map((word) => named(word)), 'gate-merge', map).left).toEqual({ name: words, gate: [], keys: [] })
    expect(ruleHeld(words.map((word) => named('change-risk', word)), 'gate-merge', map).left.keys).toHaveLength(words.length)
    expect(ruleHeld(words.map((word) => named('other', 'about', word)), 'gate-merge', map).kept).toEqual([])
    for (const word of words) expect(keysListed(map, word)).toEqual([])
  })

  it('makes its table of names once for a list, however many rules ask it', () => {
    let read = 0
    const conditions = MADE_UP_MAP.form.conditions.map((listed) => ({
      ...listed,
      get when() {
        read += 1
        return listed.when
      },
    }))
    const counted: DefinitionMap = { ...MADE_UP_MAP, form: { ...MADE_UP_MAP.form, conditions } }
    for (let asked = 0; asked < 500; asked++) ruleHeld([named('open-incident'), named('fog')], 'gate-merge', counted)
    expect(read).toBe(conditions.length)
  })
})

describe('the rule of a gate in the file', () => {
  it('leaves out a condition that the list does not name, and says to use the condition for a reason of one’s own', () => {
    const file = ropewalk('gate-merge', rule('{ when: change-risk, at-least: high }', '{ when: tide-turn, above: 3 }'))
    expect(gates(file)).toEqual(['gates:', 'tar:', 'is: gate-merge', 'needs: { mode: human-on-exception, exception-rule: [{ when: change-risk, at-least: high }] }'])
    expect(file.leftOut).toEqual([`"Tar gate": "exception-rule" leaves out "tide-turn": ${SAYS_OTHER}`])
  })

  it('leaves out a condition that the form reads at other gates: the count of tries at a deploy gate', () => {
    const file = ropewalk('gate-deploy', rule('{ when: first-exposure }', '{ when: attempts, above: 3 }'))
    expect(gates(file)).toEqual(['gates:', 'tar:', 'is: gate-deploy', 'needs: { mode: human-on-exception, exception-rule: [{ when: first-exposure }] }'])
    expect(file.leftOut).toEqual(['"Tar gate": "exception-rule" leaves out "attempts": a "Deploy gate" does not read it.'])
  })

  it.each([
    ['says a key that is none of its own', '{ when: change-risk, at-least: high, since: monday }', 'change-risk', 'the key "at-least" alone'],
    ['lacks its value', '{ when: change-size }', 'change-size', 'the key "above" alone'],
    ['says another key in the place of its own', '{ when: service-tier, in: [gold] }', 'service-tier', 'the key "any-of" alone'],
    ['takes no value and says one', '{ when: widens-agent-rights, by: night }', 'widens-agent-rights', 'no key beside its name'],
  ])('leaves out a condition that %s', (_, condition, name, takes) => {
    const file = ropewalk('gate-merge', rule(condition, '{ when: touches, areas: [hemp] }'))
    expect(gates(file).at(-1)).toBe('needs: { mode: human-on-exception, exception-rule: [{ when: touches, areas: [hemp] }] }')
    expect(file.leftOut).toEqual([`"Tar gate": "exception-rule" leaves out "${name}": it takes ${takes}.`])
  })

  const FIVE = ['{ when: tide-turn }', '{ when: change-risk, at-least: high }', '{ when: first-exposure }', '{ when: touches, areas: [hemp, tar] }', '{ when: change-size }']
  const FIVE_FILE = ['gates:', 'tar:', 'is: gate-merge', 'needs:', 'mode: human-on-exception', 'exception-rule: [{ when: change-risk, at-least: high }, { when: touches, areas: [hemp, tar] }]']
  const FIVE_SAID = [
    `"Tar gate": "exception-rule" leaves out "tide-turn": ${SAYS_OTHER}`,
    '"Tar gate": "exception-rule" leaves out "first-exposure": a "Merge gate" does not read it.',
    '"Tar gate": "exception-rule" leaves out "change-size": it takes the key "above" alone.',
  ]

  it('says one sentence a reason where a rule holds all three, keeps the two good conditions between them in their order, and lays each sentence under its gate', () => {
    const file = ropewalk('gate-merge', rule(...FIVE))
    expect(gates(file)).toEqual(FIVE_FILE)
    expect(file.leftOut).toEqual(FIVE_SAID)
    expect(file.leftOutAbout).toEqual(['tar', 'tar', 'tar'])
  })

  it('writes and says the same of a rule that stands a fact a condition, by number', () => {
    const file = ropewalk('gate-merge', Object.fromEntries(FIVE.map((condition, at) => [`${RULE}.${at + 1}`, condition])))
    expect([gates(file), file.leftOut, file.leftOutAbout]).toEqual([FIVE_FILE, FIVE_SAID, ['tar', 'tar', 'tar']])
  })

  it('names the first three of a reason and counts the rest, each name once', () => {
    const file = ropewalk('gate-merge', rule('{ when: ebb }', '{ when: ebb }', '{ when: flood }', '{ when: slack }', '{ when: neap }', '{ when: spring }', '{ when: change-size }', '{ when: change-risk }'))
    expect(file.leftOut).toEqual([
      `"Tar gate": "exception-rule" is left out with "ebb", "flood", "slack" and 2 more: ${SAYS_OTHER}`,
      '"Tar gate": "exception-rule" is left out with "change-size" and "change-risk": each takes the keys of its kind: the first takes the key "above" alone.',
    ])
  })

  it('writes no rule where no condition is left of one that said some: who decides stays, and each sentence says that the rule is left out', () => {
    const file = ropewalk('gate-merge', rule('{ when: tide-turn }', '{ when: first-exposure }'))
    expect(gates(file)).toEqual(['gates: { tar: { is: gate-merge, needs: { mode: human-on-exception } } }'])
    expect(file.leftOut).toEqual([`"Tar gate": "exception-rule" is left out with "tide-turn": ${SAYS_OTHER}`, '"Tar gate": "exception-rule" is left out with "first-exposure": a "Merge gate" does not read it.'])
  })

  it('writes as before a rule that says no condition, and one whose every condition the list names', () => {
    const none = ropewalk('gate-merge', { [RULE]: '[]' })
    expect([gates(none).at(-1), none.leftOut]).toEqual(['gates: { tar: { is: gate-merge, needs: { mode: human-on-exception, exception-rule: [] } } }', []])
    const twice = ropewalk('gate-merge', rule('{ when: touches, areas: [hemp] }', '{ when: touches, areas: [hemp] }'))
    expect([gates(twice).at(-1), twice.leftOut]).toEqual(['exception-rule: [{ when: touches, areas: [hemp] }, { when: touches, areas: [hemp] }]', []])
  })

  it('holds the rule of what differs in an environment and in a kind of change, by the gate that the slot is there', () => {
    const card = { 'scopes.environment.dev': '{}', 'scopes.environment.prod': '{}', 'scopes.lane.docs': '{ change: documentation }' }
    const file = ropewalk(
      'gate-merge',
      {
        per: '[environment, lane]',
        ...rule('{ when: change-risk, at-least: low }'),
        'scopes.environment.dev': '{ needs: { exception-rule: [{ when: tide-turn }, { when: touches, areas: [hemp] }] } }',
        'scopes.lane.docs': '{ needs: { exception-rule: [{ when: tide-turn }] } }',
        'scopes.environment.prod': '{ is: gate-deploy, needs: { mode: human-on-exception, exception-rule: [{ when: change-size, above: 40 lines }, { when: first-exposure }] } }',
      },
      { card },
    )
    const lines = file.text.split('\n').map((line) => line.trim())
    expect(lines.slice(lines.indexOf('scopes:'), lines.indexOf('line: [{ station: hackle, is: station-intake }, { gate: tar }]'))).toEqual([
      'scopes:',
      'environment:',
      'dev: { binds: { gates.tar: { needs: { exception-rule: [{ when: touches, areas: [hemp] }] } } } }',
      'prod:',
      'binds:',
      'gates.tar:',
      'is: gate-deploy',
      'needs: { mode: human-on-exception, exception-rule: [{ when: first-exposure }] }',
      'lane: { docs: { change: documentation, level: L3 } }',
    ])
    expect(gates(file)).toEqual(['gates:', 'tar:', 'is: gate-merge', 'needs: { mode: human-on-exception, exception-rule: [{ when: change-risk, at-least: low }] }', 'per: [environment, lane]'])
    expect(file.leftOut).toEqual([
      `"Tar gate" in "dev": "exception-rule" leaves out "tide-turn": ${SAYS_OTHER}`,
      `"Tar gate" in "docs": "exception-rule" is left out with "tide-turn": ${SAYS_OTHER}`,
      '"Tar gate" in "prod": "exception-rule" leaves out "change-size": a "Deploy gate" does not read it.',
    ])
    expect(file.leftOutAbout).toEqual(['tar', 'tar', 'tar'])
  })

  it('holds the names and the keys of the rule of an approval gate, and no gate; the word in the place of the list stays', () => {
    const file = ropewalk('human-approval-gate', { 'needs.approval-rule': '[{ when: attempts, above: 2 }, { when: tide-turn }, { when: change-risk }]' }, { mode: false })
    expect(file.text).toContain('  tar-gate: { is: human-approval-gate, needs: { approval-rule: [{ when: attempts, above: 2 }] } }\n')
    expect(file.leftOut).toEqual([`"Tar gate": "approval-rule" leaves out "tide-turn": ${SAYS_OTHER}`, '"Tar gate": "approval-rule" leaves out "change-risk": it takes the key "at-least" alone.'])
    const always = ropewalk('human-approval-gate', { 'needs.approval-rule': 'always' }, { mode: false })
    expect([always.text.includes('platform: { tar-gate: { is: human-approval-gate, needs: { approval-rule: always } } }\n'), always.leftOut]).toEqual([true, []])
  })

  it('holds a rule on the made-up map, whose list has no condition for a reason of one’s own: the sentence gives no such advice', () => {
    const file = ropewalk('gate-merge', rule('{ when: no-way-back }', '{ when: open-incident }', '{ when: fog }', '{ when: change-risk }'), { on: MADE_UP_MAP })
    expect(gates(file).at(-1)).toBe('needs: { mode: human-on-exception, exception-rule: [{ when: open-incident }] }')
    expect(file.leftOut).toEqual([
      '"Tar gate": "exception-rule" leaves out "fog": a file knows no such condition.',
      '"Tar gate": "exception-rule" leaves out "no-way-back": a "Merge gate" does not read it.',
      '"Tar gate": "exception-rule" leaves out "change-risk": it takes the key "at-least" alone.',
    ])
  })

  it('says a name that is a word of every object, a long one, one with a line break and one with a mark that nobody sees as any word of a stranger', () => {
    const every = ropewalk('gate-merge', rule('{ when: constructor }', '{ when: toString }', '{ when: __proto__ }', '{ when: touches, areas: [hemp] }'))
    expect(gates(every).at(-1)).toBe('needs: { mode: human-on-exception, exception-rule: [{ when: touches, areas: [hemp] }] }')
    expect(every.leftOut).toEqual([`"Tar gate": "exception-rule" leaves out "constructor", "toString" and "__proto__": ${SAYS_OTHER}`])
    const strange = ropewalk('gate-merge', rule(`{ when: "${'t'.repeat(81)}" }`, `{ when: "tide${sign(10)}turn" }`, `{ when: "tide${sign(8238)}turn" }`))
    expect(strange.leftOut).toEqual([`"Tar gate": "exception-rule" is left out with "${'t'.repeat(48)}…", "tide turn" and "tide\\u202eturn": ${SAYS_OTHER}`])
  })
})

describe('the room of the sentences', () => {
  /** A word of 48 plain letters, the most that a sentence says of a word of the drawing, each with its own first letter. */
  const word = (first: string): string => `${first}${'n'.repeat(47)}`
  const LONGEST = 400

  it('says no more sentences of a rule of 2,000 conditions outside the list than of one of four', () => {
    const outside = (count: number): Facts => rule(...Array.from({ length: count }, (_, at) => `{ when: knot-${at} }`))
    const [four, many] = [ropewalk('gate-merge', outside(4)), ropewalk('gate-merge', outside(2000))]
    expect([four.leftOut.length, many.leftOut.length]).toEqual([1, 1])
    expect(many.leftOut).toEqual([`"Tar gate": "exception-rule" is left out with "knot-0", "knot-1", "knot-2" and 1,997 more: ${SAYS_OTHER}`])
  }, 20_000)

  it('keeps every sentence within 400 letters where each word of the drawing is 48 plain letters, at the slot’s own place and where it differs', () => {
    const all = (count: number): string => `[${[...Array.from({ length: count }, (_, at) => `{ when: ${`k${at}`.padEnd(48, 'n')} }`), '{ when: first-exposure }', '{ when: change-size }', '{ when: change-risk }'].join(', ')}]`
    const place = word('p')
    const own = ropewalk('gate-merge', { [RULE]: all(2000) }, { label: word('L') })
    const there = ropewalk('gate-merge', { per: '[environment]', [`scopes.environment.${place}`]: `{ needs: { exception-rule: ${all(2000)} } }` }, { label: word('L'), card: { [`scopes.environment.${place}`]: '{}' } })
    expect([own.leftOut.length, there.leftOut.length]).toEqual([3, 3])
    expect(own.leftOut.map((sentence) => sentence.length)).toEqual([331, 136, 190])
    expect(there.leftOut.map((sentence) => sentence.length)).toEqual([385, 190, 244])
    for (const sentence of [...own.leftOut, ...there.leftOut]) expect(sentence.length).toBeLessThanOrEqual(LONGEST)
  }, 20_000)
})
