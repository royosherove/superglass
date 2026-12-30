import { beforeAll, describe, expect, it } from 'vitest'
import { KINDS } from './checks'
import { CARD_SHAPE, loadMap } from './map'
import type { DefinitionMap } from './map'
import { MADE_UP_MAP } from './testing'
import { ARITY, AXIS, BLOCK, BOUNDARY, CARD_FACT, CHECK, CHECK_FACT, FACT, FINDS_FILES, FORM, GATE_NEED, HEAD, INVARIANT, ITEM, KEPT_WORDS, MODE, MUST_SAY, ON_BREAK, OPEN, SCOPE, SLOT, asKey, blockOf, conditionFact, conditionOf, constraintFact, constraintOf, isCard, isCheck, isSlot, keyOf, needFact, needOf, partFact, partOf, scopeFact, scopeOf, slotIs, withFact, withOf } from './words'
import type { SlotShape } from './words'

describe('the words of a definition file, to the letter and in the file’s order', () => {
  it.each([
    ['the keys of the head', HEAD, ['definition', 'factory', 'name', 'map', 'revision', 'constraints', 'prefer', 'scopes', 'line', 'gates', 'platform', 'product', 'invariants']],
    ['the keys of an item of the line', ITEM, ['station', 'gate']],
    ['the keys of a slot', SLOT, ['is', 'kind', 'about', 'needs', 'prefer', 'arity', 'per', 'forms', 'parts', 'without', 'uses', 'holds']],
    ['the keys of a form', FORM, ['admit', 'about']],
    ['how many may fill a slot', ARITY, ['one', 'ladder', 'set', 'split']],
    ['the axes of a scope', AXIS, ['environment', 'lane', 'tenant', 'region']],
    ['the two needs of a gate that are asked by name', GATE_NEED, ['mode', 'exception-rule']],
    ['who decides at a gate', MODE, ['human-approves', 'human-on-exception', 'automated']],
    ['the ids for what the map does not name', OPEN, ['external-service', 'open-station']],
    ['the blocks of slots', BLOCK, ['line', 'gates', 'platform', 'product']],
    ['the facts of a slot’s shape', FACT, ['is', 'kind', 'about', 'arity', 'per', 'prefer', 'holds', 'without', 'admit', 'key']],
    ['the facts of the card', CARD_FACT, ['factory', 'map', 'revision', 'prefer', 'left-out']],
    ['the keys of a value of a scope', SCOPE, ['binds', 'change', 'level']],
    ['the keys of an invariant', INVARIANT, ['id', 'check', 'with', 'every', 'on-break', 'about']],
    ['the facts of a standing check’s shape', CHECK_FACT, ['id', 'check', 'every', 'on-break', 'about']],
    ['what happens when a standing check breaks', ON_BREAK, ['refuse', 'propose', 'propose-and-page', 'stop']],
    ['the boundaries that a standing check holds data inside', BOUNDARY, ['data-residency', 'sovereignty-level']],
    ['the checks that the form asks something of by name', CHECK, ['person-decides', 'tried-as', 'bound-inside']],
  ])('%s', (_, words, spelled) => {
    expect(Object.values(words)).toEqual(spelled)
  })
})

describe('the words of a standing check that the map says in its own way', () => {
  let map: DefinitionMap
  beforeAll(async () => {
    map = await loadMap()
  })

  it('names its two boundaries in its sentence for that kind of value', () => {
    for (const boundary of Object.values(BOUNDARY)) expect(map.form.kinds.boundary).toContain(boundary)
  })

  it('has each check that is asked by name, with every value that the check must say', () => {
    expect([...MUST_SAY.keys()]).toEqual(Object.values(CHECK))
    for (const [check, values] of MUST_SAY) expect(map.form.checks.find((each) => each.check === check)?.with.map((value) => value.key)).toEqual(expect.arrayContaining([...values]))
  })

  it('has a check that finds what a change can be turned down for, and a check that finds something else', () => {
    const finds = new Set(map.form.checks.map((check) => check.finds))
    expect(finds.has(FINDS_FILES)).toBe(true)
    expect(finds.size).toBeGreaterThan(1)
  })

  it('has a reader for every kind of value that a check takes', () => {
    expect(Object.keys(KINDS)).toEqual(expect.arrayContaining([...new Set(map.form.checks.flatMap((check) => check.with.map((value) => value.kind)))]))
  })

  it('names nothing by a word that a file may read as yes or no', () => {
    expect([...KEPT_WORDS]).toEqual(['on', 'off', 'yes', 'no'])
  })
})

describe('a text as a key', () => {
  it.each([
    ['Max object size', 'max-object-size'],
    ['egress-cost', 'egress-cost'],
    ['  Latency (p95) ', 'latency-p95'],
    ['-- --', ''],
  ])('"%s" is written `%s`', (text, key) => {
    expect(asKey(text)).toBe(key)
  })
})

describe('the dotted name of a fact', () => {
  it('a need stands under `needs.` and its key, and gives its key back', () => {
    expect(needFact('egress-cost')).toBe('needs.egress-cost')
    expect(needOf('needs.egress-cost')).toBe('egress-cost')
  })

  it.each(['needs', 'needs.', 'arity', 'needsmore.egress-cost', 'parts.primary.needs.egress-cost', 'constraints.egress-cost'])('`%s` is no need', (fact) => {
    expect(needOf(fact)).toBeUndefined()
  })

  it('a constraint of the card stands under `constraints.` and its key, and gives its key back', () => {
    expect(constraintFact('data-residency')).toBe('constraints.data-residency')
    expect(constraintOf('constraints.data-residency')).toBe('data-residency')
  })

  it.each(['constraints', 'constraints.', 'revision', 'needs.data-residency'])('`%s` is no constraint', (fact) => {
    expect(constraintOf(fact)).toBeUndefined()
  })

  it('a fact of a part stands under `parts.`, the part’s key and the fact’s own name, which may be dotted itself', () => {
    expect(partFact('inference', FACT.is)).toBe('parts.inference.is')
    expect(partFact('inference', needFact('spend-cap'))).toBe('parts.inference.needs.spend-cap')
    expect(partOf('parts.inference.is')).toEqual({ part: 'inference', fact: 'is' })
    expect(partOf('parts.inference.needs.spend-cap')).toEqual({ part: 'inference', fact: 'needs.spend-cap' })
  })

  it.each(['parts', 'parts.', 'parts.inference', 'parts.inference.', 'parts..is', 'needs.spend-cap'])('`%s` is no fact of a part', (fact) => {
    expect(partOf(fact)).toBeUndefined()
  })

  it('a value of a scope stands under `scopes.`, its axis and the value’s own name, and gives both back', () => {
    expect(scopeFact(AXIS.environment, 'dev')).toBe('scopes.environment.dev')
    expect(scopeOf('scopes.environment.dev')).toEqual({ axis: 'environment', value: 'dev' })
    expect(scopeOf('scopes.lane.customer-facing')).toEqual({ axis: 'lane', value: 'customer-facing' })
  })

  it.each(['scopes', 'scopes.', 'scopes.environment', 'scopes.environment.', 'scopes.planet.mars', 'needs.environment.dev'])('`%s` is no value of a scope', (fact) => {
    expect(scopeOf(fact)).toBeUndefined()
  })

  it('a condition of a gate’s rule stands under the need and its place in the list, from 1, and gives both back', () => {
    expect(conditionFact(GATE_NEED.exceptionRule, 2)).toBe('needs.exception-rule.2')
    expect(conditionOf('needs.exception-rule.2')).toEqual({ need: 'exception-rule', at: 2 })
    expect(conditionOf('needs.approval-rule.10')).toEqual({ need: 'approval-rule', at: 10 })
  })

  it.each(['needs.exception-rule', 'needs.exception-rule.', 'needs.exception-rule.0', 'needs.exception-rule.02', 'needs.exception-rule.two', 'needs..2', 'with.exception-rule.2'])(
    '`%s` is no condition of a gate’s rule',
    (fact) => {
      expect(conditionOf(fact)).toBeUndefined()
    },
  )

  it('a value of a standing check stands under `with.` and its key, and gives its key back', () => {
    expect(withFact('max-age')).toBe('with.max-age')
    expect(withOf('with.max-age')).toBe('max-age')
  })

  it.each(['with', 'with.', 'within.max-age', 'needs.max-age'])('`%s` is no value of a standing check', (fact) => {
    expect(withOf(fact)).toBeUndefined()
  })
})

/** A shape as the model keeps it, with what the case says of it. */
function shape({ facts, ...said }: Partial<Omit<SlotShape, 'factory'>> & { facts?: Record<string, string> } = {}): SlotShape {
  return { id: 'n1', label: 'Uploads', ...said, ...(facts ? { factory: { facts } } : {}) }
}

describe('the card: the shape that stands for the head of the file', () => {
  it.each([
    ['the pack’s shape for the head', shape({ concept: CARD_SHAPE }), true],
    ['another shape of the pack', shape({ concept: 'abstract-station-intake' }), false],
    ['a shape of the app', shape({ concept: 'database' }), false],
    ['a shape with no concept', shape(), false],
    ['the card of a drawing that was turned to a notation', shape({ concept: 'c4-container', was: CARD_SHAPE }), true],
    ['the card, turned with a colour of its own', shape({ concept: 'c4-container', was: { concept: CARD_SHAPE, set: ['fill'] } }), true],
    ['a plain box that was turned', shape({ concept: CARD_SHAPE, was: { kind: 'box' } }), false],
  ])('%s', (_, node, answer) => {
    expect(isCard(node)).toBe(answer)
  })
})

describe('a standing check: any shape that says which check it is', () => {
  it.each([
    ['a shape of the app that carries the fact `check`', shape({ concept: 'note', facts: { check: 'all-bound' } }), true],
    ['a shape of the pack that carries it', shape({ concept: 'abstract-slot', facts: { check: 'gate-not-looser', 'on-break': 'refuse' } }), true],
    ['a shape whose fact `check` is blank', shape({ concept: 'note', facts: { check: ' ' } }), false],
    ['a shape that says other things of a check', shape({ concept: 'note', facts: { every: '24 h', 'on-break': 'propose' } }), false],
  ])('%s', (_, node, answer) => {
    expect(isCheck(node)).toBe(answer)
  })
})

describe('a slot: a shape of the pack but the card, or any shape that says what it is', () => {
  it.each([
    ['a shape of the pack that says nothing', shape({ concept: 'abstract-station-intake' }), true],
    ['a shape of the pack that the map does not name: the plain slot', shape({ concept: 'abstract-slot' }), true],
    ['a shape of the app that carries the fact `is`', shape({ concept: 'database', facts: { is: 'relational-db' } }), true],
    ['a shape with no concept that carries the fact `is`', shape({ facts: { is: 'external-service', kind: 'maps' } }), true],
    ['the card', shape({ concept: CARD_SHAPE, facts: { factory: 'bike-share' } }), false],
    ['the card too, where it says what it is', shape({ concept: CARD_SHAPE, facts: { is: 'durable-store' } }), true],
    ['a shape of the app that says other things', shape({ concept: 'database', facts: { owner: 'Platform team' } }), false],
    ['a shape of the app whose fact `is` is blank', shape({ concept: 'database', facts: { is: '  ' } }), false],
    ['a shape with no concept and no fact', shape(), false],
    ['a standing check, though it is a shape of the pack', shape({ concept: 'abstract-slot', facts: { check: 'all-bound' } }), false],
    ['a standing check, though it says what it is', shape({ concept: 'note', facts: { check: 'all-bound', is: 'durable-store' } }), false],
  ])('%s', (_, node, answer) => {
    expect(isSlot(node)).toBe(answer)
  })
})

describe('what a slot is', () => {
  it.each([
    ['the fact `is`, as written', shape({ concept: 'database', facts: { is: 'relational-db' } }), 'relational-db'],
    ['the fact before the shape’s own: a station’s shape that says it is something else', shape({ concept: 'abstract-station-intake', facts: { is: 'open-station' } }), 'open-station'],
    ['with no fact, what the map says for the shape', shape({ concept: 'abstract-gate-merge' }), 'gate-merge'],
    ['with a blank fact, what the map says for the shape', shape({ concept: 'abstract-gate-merge', facts: { is: ' ' } }), 'gate-merge'],
    ['nothing for the plain slot that says nothing', shape({ concept: 'abstract-slot' }), undefined],
    ['nothing for a shape with no concept', shape(), undefined],
  ])('%s', (_, node, answer) => {
    expect(slotIs(node, MADE_UP_MAP)).toBe(answer)
  })
})

describe('the key of a slot in the file', () => {
  it.each([
    ['the label in small letters with hyphens', shape({ label: 'Rentals DB' }), BLOCK.product, 'rentals-db'],
    ['whatever is no letter or digit joins or ends nothing', shape({ label: '  Bike   map! ' }), BLOCK.product, 'bike-map'],
    ['a gate’s label without its last word', shape({ label: 'Merge gate' }), BLOCK.gates, 'merge'],
    ['a gate whose whole label is that word keeps it', shape({ label: 'Gate' }), BLOCK.gates, 'gate'],
    ['the word stays where the slot is no gate', shape({ label: 'Quality gate' }), BLOCK.line, 'quality-gate'],
    ['the fact `key` before the label', shape({ label: 'Rentals', facts: { key: 'rentals-db' } }), BLOCK.product, 'rentals-db'],
    ['the fact `key` as it stands, also under gates', shape({ label: 'Merge gate', facts: { key: 'quality-gate' } }), BLOCK.gates, 'quality-gate'],
    ['the fact `key` made a key where it is none', shape({ label: 'Rentals', facts: { key: 'Rentals DB' } }), BLOCK.product, 'rentals-db'],
    ['the label where the fact `key` gives no key', shape({ label: 'Rentals', facts: { key: '?!' } }), BLOCK.product, 'rentals'],
    ['`slot` for an empty label', shape({ label: '' }), BLOCK.product, 'slot'],
    ['`slot` for a label with no ASCII letter or digit', shape({ label: '数据库' }), BLOCK.product, 'slot'],
  ])('%s', (_, node, block, key) => {
    expect(keyOf(node, block)).toBe(key)
  })
})

describe('the block a slot is written under', () => {
  it.each([
    ['a station by the map, whatever its layer', shape({ concept: 'abstract-station-intake' }), 'Platform', BLOCK.line],
    ['a gate by the map, from the fact `is`, whatever its layer', shape({ concept: 'decision', facts: { is: 'gate-merge' } }), 'Platform', BLOCK.gates],
    ['a station that the map does not name', shape({ facts: { is: 'open-station', about: 'Translate the release notes' } }), 'Layer 1', BLOCK.line],
    ['an `is` that the map does not know: the first part of an id that begins as a block', shape({ id: 'gates.sign-off', facts: { is: 'gate-sign-off' } }), 'Platform', BLOCK.gates],
    ['the same for a slot that does not say what it is', shape({ id: 'platform.cache', concept: 'abstract-slot' }), 'Layer 1', BLOCK.platform],
    ['an `is` that the map does not know, on a layer named Platform', shape({ facts: { is: 'feature-flags' } }), 'Platform', BLOCK.platform],
    ['the layer’s name in any letter case', shape({ facts: { is: 'feature-flags' } }), ' platform ', BLOCK.platform],
    ['a part of the product drawn on the layer named Platform', shape({ facts: { is: 'durable-store' } }), 'Platform', BLOCK.platform],
    ['an id that begins as a block does not move an `is` that the map knows', shape({ id: 'product.workspace', facts: { is: 'agent-workspace' } }), 'Layer 1', BLOCK.platform],
    ['else what the map says: a part of the platform on any layer', shape({ facts: { is: 'agent-workspace' } }), 'Layer 1', BLOCK.platform],
    ['else what the map says: a part of the product', shape({ facts: { is: 'durable-store' } }), 'Product', BLOCK.product],
    ['else the product: an `is` that the map does not know', shape({ id: 'n7', facts: { is: 'feature-flags' } }), 'Layer 1', BLOCK.product],
    ['else the product: a form, for which the map says no block', shape({ facts: { is: 'intake-schedule' } }), 'Line', BLOCK.product],
    ['else the product: an id that only looks like a block’s', shape({ id: 'lines.intake', concept: 'abstract-slot' }), 'Layer 1', BLOCK.product],
  ])('%s', (_, node, layer, block) => {
    expect(blockOf(node, layer, MADE_UP_MAP)).toBe(block)
  })
})
