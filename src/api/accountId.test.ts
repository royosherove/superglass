import { describe, expect, it } from 'vitest'
import { ACCOUNT_ID_MAX_LENGTH } from '../model/accountId'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, readAccountId, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

const made = (...codes: number[]): string => String.fromCodePoint(...codes)

/** The id of the account of the plain zone `at`: ten digits and its number. */
const idOf = (at: number): string => `1234567890${String(at).padStart(2, '0')}`
const PLAIN_ZONES = Array.from({ length: 12 }, (_, at) => `z${at + 1}`)

/** Twelve plain zones that stand for accounts, two account zones (the plain one and AWS's), and a service; none has an id. */
function start(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return applyOps(doc, [
    ...PLAIN_ZONES.map((id, at) => ({ op: 'addShape', id, kind: 'zone', label: `Account ${at + 1}`, position: { x: at * 2000, z: 0 } })),
    { op: 'addShape', id: 'cloud', concept: 'cloud-account', label: 'Sandbox', position: { x: 0, z: 2000 } },
    { op: 'addShape', id: 'aws', concept: 'aws-account', label: 'Payments', position: { x: 2000, z: 2000 } },
    { op: 'addShape', id: 'api', concept: 'service', label: 'API', position: { x: 4000, z: 2000 } },
  ]).doc
}

const refusal = (doc: ArchDocument, ops: unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'applied'
}

const ids = (doc: ArchDocument): Record<string, string> => Object.fromEntries(Object.values(doc.nodes).flatMap((node) => (node.accountId === undefined ? [] : [[node.id, node.accountId]])))
const lineOf = (doc: ArchDocument, id: string): string => describeDocument(doc).split('\n').find((line) => line.trim().startsWith(`${id} `))!
const changes = (from: ArchDocument, ops: unknown[]): string[] => describeChanges(from, applyOps(from, ops).doc)

const BY_CONCEPT = '"concept": "cloud-account" or "aws-account"'

describe('a drawing in which no operation sets an account id', () => {
  it('holds no id, says none in its outline, and its file has no key for one', () => {
    const doc = start()
    expect(ids(doc)).toEqual({})
    expect(describeDocument(doc)).not.toContain('account id')
    expect(serializeDocument(doc)).not.toContain('accountId')
  })
})

describe('the account id of an account zone, set by an operation', () => {
  it('twelve plain zones become account zones with their ids in one batch', () => {
    const before = start()
    const { doc, warnings } = applyOps(before, PLAIN_ZONES.map((shape, at) => ({ op: 'updateShape', shape, concept: 'aws-account', accountId: idOf(at + 1) })))
    expect(warnings.filter((line) => line.includes('accountId'))).toEqual([])
    expect(PLAIN_ZONES.map((id) => doc.nodes[id].accountId)).toEqual(PLAIN_ZONES.map((_, at) => idOf(at + 1)))
    for (const id of PLAIN_ZONES) expect(doc.nodes[id]).toMatchObject({ kind: 'zone', concept: 'aws-account' })
    expect(lineOf(doc, 'z12')).toContain(`account id "${idOf(12)}"`)
    expect(describeChanges(before, doc)).toContain('set the account id of 12 shapes')
  })

  it('twelve account zones get their ids in one batch of twelve, or by one operation each rule', () => {
    const zones = applyOps(start(), [{ op: 'updateShape', shapes: PLAIN_ZONES, concept: 'cloud-account' }]).doc
    const set = applyOps(zones, PLAIN_ZONES.map((shape, at) => ({ op: 'updateShape', shape, accountId: idOf(at + 1) }))).doc
    expect(Object.keys(ids(set))).toEqual(PLAIN_ZONES)
    const same = applyOps(zones, [{ op: 'updateWhere', shapes: { concept: 'cloud-account' }, set: { accountId: 'shared' } }]).doc
    expect(ids(same)).toEqual(Object.fromEntries([...PLAIN_ZONES, 'cloud'].map((id) => [id, 'shared'])))
  })

  it('addShape lays the id on a new account zone, and a zone that is sent none or null has none', () => {
    const { doc } = applyOps(start(), [
      { op: 'addShape', id: 'x', concept: 'aws-account', label: 'Production', accountId: 'acct-prod-01' },
      { op: 'addShape', id: 'y', concept: 'cloud-account', label: 'Project', accountId: 'my-project-42' },
      { op: 'addShape', id: 'n', concept: 'aws-account', label: 'Staging' },
      { op: 'addShape', id: 'o', concept: 'aws-account', label: 'Audit', accountId: null },
    ])
    expect(ids(doc)).toEqual({ x: 'acct-prod-01', y: 'my-project-42' })
    expect('accountId' in doc.nodes.n).toBe(false)
    expect('accountId' in doc.nodes.o).toBe(false)
  })

  it('an id is text: digits that begin with 0 stay as they were sent', () => {
    expect(applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: '001234' }]).doc.nodes.aws.accountId).toBe('001234')
  })

  it('updateShape sets it on one zone or on many, changes it, and null takes it off', () => {
    const one = applyOps(start(), [{ op: 'updateShape', shape: 'Payments', accountId: 'acct-prod-01' }]).doc
    expect(ids(one)).toEqual({ aws: 'acct-prod-01' })
    const many = applyOps(one, [{ op: 'updateShape', shapes: ['aws', 'cloud'], accountId: 'acct-prod-02' }]).doc
    expect(ids(many)).toEqual({ aws: 'acct-prod-02', cloud: 'acct-prod-02' })
    const off = applyOps(many, [{ op: 'updateShape', shape: 'aws', accountId: null }]).doc
    expect(ids(off)).toEqual({ cloud: 'acct-prod-02' })
    expect('accountId' in off.nodes.aws).toBe(false)
  })

  it('the same id again, or null on a shape that has none, changes nothing and is no fault', () => {
    const doc = applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: 'acct-prod-01' }]).doc
    const again = applyOps(doc, [{ op: 'updateShape', shape: 'aws', accountId: 'acct-prod-01' }, { op: 'updateShape', shape: 'api', accountId: null }, { op: 'updateWhere', shapes: { kind: 'zone' }, set: { accountId: null } }, { op: 'updateShape', shape: 'aws', accountId: 'acct-prod-01' }])
    expect(again.doc.nodes).toEqual(doc.nodes)
  })

  it('the "set" of updateWhere lays it on every zone that matches, with the concept in the same operation too, and null takes it off', () => {
    const laid = applyOps(start(), [{ op: 'updateWhere', shapes: { label: 'Account 1*' }, set: { concept: 'aws-account', accountId: 'acct-prod-01' } }]).doc
    expect(ids(laid)).toEqual({ z1: 'acct-prod-01', z10: 'acct-prod-01', z11: 'acct-prod-01', z12: 'acct-prod-01' })
    const off = applyOps(laid, [{ op: 'updateWhere', shapes: { label: 'Account 10' }, set: { accountId: null } }]).doc
    expect(Object.keys(ids(off))).toEqual(['z1', 'z11', 'z12'])
  })
})

describe('an account id on a shape that is no account zone', () => {
  it('updateShape refuses it and says how the shape becomes one', () => {
    expect(refusal(start(), [{ op: 'updateShape', shape: 'api', accountId: 'acct-prod-01' }])).toBe(
      `ops[0] (updateShape): "accountId" is the id of an account zone, and "API" (api) is none: make it one with ${BY_CONCEPT}, in this operation or an earlier one.`,
    )
    expect(refusal(start(), [{ op: 'updateShape', shape: 'z1', accountId: 'acct-prod-01' }])).toContain('"Account 1" (z1) is none: make it one with')
  })

  it('counts the other shapes of the operation that are none', () => {
    expect(refusal(start(), [{ op: 'updateShape', shapes: ['aws', 'api', 'z1', 'z2'], accountId: 'acct-prod-01' }])).toBe(
      `ops[0] (updateShape): "accountId" is the id of an account zone, and "API" (api) and 2 more of these shapes are none: make them account zones with ${BY_CONCEPT}, in this operation or an earlier one.`,
    )
    expect(refusal(start(), [{ op: 'updateShape', shapes: ['api', 'z1'], accountId: 'acct-prod-01' }])).toContain('"API" (api) and 1 more of these shapes are none')
  })

  it('updateWhere refuses it by the path of its field, and nothing of the batch is kept', () => {
    const doc = start()
    expect(refusal(doc, [{ op: 'updateShape', shape: 'aws', accountId: 'acct-prod-01' }, { op: 'updateWhere', shapes: { concept: 'service' }, set: { accountId: 'acct-prod-01' } }])).toBe(
      `ops[1] (updateWhere): "set.accountId" is the id of an account zone, and "API" (api) is none: make it one with "set.concept": "cloud-account" or "aws-account", in this operation or an earlier one.`,
    )
    expect(ids(doc)).toEqual({})
  })

  it('addShape refuses it on a shape of another concept, of none, and of a kind alone', () => {
    const why = `ops[0] (addShape): "accountId" is the id of an account zone: give ${BY_CONCEPT} with it, or leave "accountId" out.`
    expect(refusal(start(), [{ op: 'addShape', label: 'Scan', accountId: 'acct-prod-01' }])).toBe(why)
    expect(refusal(start(), [{ op: 'addShape', concept: 'service', label: 'Scan', accountId: 'acct-prod-01' }])).toBe(why)
    expect(refusal(start(), [{ op: 'addShape', kind: 'zone', label: 'Scan', accountId: 'acct-prod-01' }])).toBe(why)
  })

  it('an operation that turns the zone into something else and sets an id is refused', () => {
    expect(refusal(start(), [{ op: 'updateShape', shape: 'aws', concept: 'service', accountId: 'acct-prod-01' }])).toContain('"Payments" (aws) is none')
    expect(refusal(start(), [{ op: 'updateShape', shape: 'aws', concept: null, accountId: 'acct-prod-01' }])).toContain('"Payments" (aws) is none')
  })

  const notKept = (warnings: readonly string[]): string[] => warnings.filter((line) => line.includes('not kept') || line.includes('old kind'))

  it.each([{ concept: 'service' }, { concept: null }])('a zone with an id that is turned into something else by %o does not keep the id, and the answer says so in one clause', (turn) => {
    const zone = applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: 'acct-prod-01' }]).doc
    const turned = applyOps(zone, [{ op: 'updateShape', shape: 'aws', ...turn }])
    expect('accountId' in turned.doc.nodes.aws).toBe(false)
    expect(notKept(turned.warnings)).toEqual(['ops[0] (updateShape): The account id "acct-prod-01" of "Payments" (aws) is not kept: only an account zone has one.'])
    expect(lineOf(turned.doc, 'aws')).not.toContain('account id')
    expect(parseDocument(JSON.parse(serializeDocument(turned.doc))).doc.nodes.aws.accountId).toBeUndefined()
    expect('accountId' in applyOps(turned.doc, [{ op: 'updateShape', shape: 'aws', concept: 'aws-account' }]).doc.nodes.aws).toBe(false)
  })

  it('a zone that becomes the other account zone keeps its id, and so does one whose operation takes the id off or changes something else: nothing is said', () => {
    const zone = applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: 'acct-prod-01' }]).doc
    const other = applyOps(zone, [{ op: 'updateShape', shape: 'aws', concept: 'cloud-account' }])
    expect([other.doc.nodes.aws.accountId, notKept(other.warnings)]).toEqual(['acct-prod-01', []])
    const takenOff = applyOps(zone, [{ op: 'updateShape', shape: 'aws', concept: 'service', accountId: null }])
    expect(['accountId' in takenOff.doc.nodes.aws, notKept(takenOff.warnings)]).toEqual([false, []])
    const moved = applyOps(zone, [{ op: 'updateShape', shape: 'aws', lift: 2 }])
    expect([moved.doc.nodes.aws.accountId, notKept(moved.warnings)]).toEqual(['acct-prod-01', []])
  })

  it('the id of a shape that is no account zone, as a file may hold one, is said in no outline and goes when the shape is turned', () => {
    const held = structuredClone(start())
    held.nodes.api.accountId = 'acct-prod-01'
    expect(lineOf(held, 'api')).not.toContain('account id')
    const turned = applyOps(held, [{ op: 'updateShape', shape: 'api', concept: 'database' }])
    expect(['accountId' in turned.doc.nodes.api, notKept(turned.warnings)]).toEqual([false, ['ops[0] (updateShape): The account id "acct-prod-01" of "API" (api) is not kept: only an account zone has one.']])
  })

  it('a rule that turns many zones says the first three and counts the rest in one line', () => {
    const zones = applyOps(
      start(),
      PLAIN_ZONES.slice(0, 5).map((shape, at) => ({ op: 'updateShape', shape, concept: 'aws-account', accountId: idOf(at + 1) })),
    ).doc
    const turned = applyOps(zones, [{ op: 'updateWhere', shapes: { concept: 'aws-account' }, set: { concept: 'service' } }])
    expect(ids(turned.doc)).toEqual({})
    expect(notKept(turned.warnings)).toEqual([
      ...[1, 2, 3].map((at) => `ops[0] (updateWhere): The account id "${idOf(at)}" of "Account ${at}" (z${at}) is not kept: only an account zone has one.`),
      'ops[0] (updateWhere): and 2 more shapes lost what only their old kind has the same way.',
    ])
  })
})

describe('what the three operations take as an account id', () => {
  const three = (value: unknown): string[] => [
    refusal(start(), [{ op: 'addShape', concept: 'aws-account', label: 'Scan', accountId: value }]),
    refusal(start(), [{ op: 'updateShape', shape: 'aws', accountId: value }]),
    refusal(start(), [{ op: 'updateWhere', shapes: { concept: 'aws-account' }, set: { accountId: value } }]),
  ]
  const paths = ['ops[0] (addShape): "accountId"', 'ops[0] (updateShape): "accountId"', 'ops[0] (updateWhere): "set.accountId"']

  it.each([
    ['a text of 41 characters', '7'.repeat(ACCOUNT_ID_MAX_LENGTH + 1), 'is too long (41 characters; the limit is 40).'],
    ['a text of a megabyte', '7'.repeat(1_048_576), 'is too long (1048576 characters; the limit is 40).'],
    ['a number', 1234, 'must be text in quotes, as in "123456789012": a number loses a zero at its start.'],
    ['true', true, 'must be text, not true.'],
    ['a list', ['1'], 'must be text, not a list.'],
    ['an object', { id: '1' }, 'must be text, not an object.'],
  ])('%s is refused by the three operations, each naming the field by its path', (_what, value, why) => {
    expect(three(value)).toEqual(paths.map((path) => `${path} ${why}`))
  })

  it.each([
    ['an empty text', ''],
    ['a text of blanks', '   '],
    ['a text that is only a line break', made(0x0a)],
    ['a no-width space alone', made(0x200b)],
    ['a mark of direction alone', made(0x202e)],
    ['a control alone', made(0x1b)],
  ])('%s is refused in a sentence that says how to go on', (_what, value) => {
    const empty = 'must not be empty: give the id of the account, such as "123456789012", or'
    expect(three(value)).toEqual([`${paths[0]} ${empty} leave "accountId" out.`, `${paths[1]} ${empty} null to take the id off.`, `${paths[2]} ${empty} null to take the id off.`])
  })

  it('an id of 40 characters is taken, and the blanks around a shorter one go with no word', () => {
    const id = '7'.repeat(ACCOUNT_ID_MAX_LENGTH)
    expect(applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: id }]).doc.nodes.aws.accountId).toBe(id)
    expect(applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: ' 1234 ' }])).toMatchObject({ doc: { nodes: { aws: { accountId: '1234' } } }, warnings: [] })
  })

  it('an id with a line break, a control or a mark of direction is kept as one line, and one warning says the id kept', () => {
    const why = 'an account id is one line of text, so a line break or a tab in it becomes a blank and a control character or a mark of direction is taken out.'
    const added = applyOps(start(), [{ op: 'addShape', id: 'n', concept: 'aws-account', label: 'Scan', accountId: `1234${made(0x0a)}5678` }])
    expect(added.doc.nodes.n.accountId).toBe('1234 5678')
    expect(added.warnings.filter((line) => line.includes('accountId'))).toEqual([`ops[0] (addShape): "accountId" is kept as "1234 5678": ${why}`])
    const updated = applyOps(start(), [{ op: 'updateShape', shapes: ['aws', 'cloud'], accountId: `${made(0x1b)}[31m1234${made(0x202e)}5678` }])
    expect(ids(updated.doc)).toEqual({ cloud: '[31m12345678', aws: '[31m12345678' })
    expect(updated.warnings).toEqual([`ops[0] (updateShape): "accountId" is kept as "[31m12345678": ${why}`])
    const set = applyOps(start(), [{ op: 'updateWhere', shapes: { concept: 'aws-account' }, set: { accountId: `12${made(0x09)}34` } }])
    expect(set.warnings).toEqual([`ops[0] (updateWhere): "set.accountId" is kept as "12 34": ${why}`])
  })

  it('half of a pair is kept as it stands, and the file brings it back', () => {
    const half = `1234${made(0xd83d)}`
    const { doc } = applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: half }])
    expect(doc.nodes.aws.accountId).toBe(half)
    expect(parseDocument(JSON.parse(serializeDocument(doc))).doc.nodes.aws.accountId).toBe(half)
  })

  it('a text is kept as the same id whether an operation sends it or a file holds it', () => {
    const [line, paragraph, tab, feed] = [made(0x2028), made(0x2029), made(0x09), made(0x0a)]
    for (const sent of [`x${line}"${line}${feed}y`, `12${tab}${paragraph}34`, `12${paragraph}${made(0x0d)}${feed}${line}34`, `12${line}${line}34`, `1234${made(0x202e)}${feed}${line}5678`]) {
      const byOperation = applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: sent }]).doc.nodes.aws.accountId
      expect(byOperation).not.toContain('  ')
      expect(readAccountId(sent)).toBe(byOperation)
    }
  })

  it('what the operations keep is what the file keeps: read again, the drawing is the same and nothing is said', () => {
    const { doc } = applyOps(start(), [
      { op: 'updateShape', shape: 'aws', accountId: `  12${made(0x0d, 0x0a)}34${made(0x202e)}  ` },
      { op: 'updateShape', shape: 'cloud', accountId: '001234' },
      { op: 'addShape', id: 'n', concept: 'cloud-account', label: 'Scan', accountId: 'x'.repeat(ACCOUNT_ID_MAX_LENGTH) },
    ])
    const file = serializeDocument(doc)
    const again = parseDocument(JSON.parse(file))
    expect(again.warnings).toEqual([])
    expect(ids(again.doc)).toEqual(ids(doc))
    expect(serializeDocument(again.doc)).toBe(file)
  })
})

describe('the account id in the outline', () => {
  it('stands on the line of the zone after its state, only where the zone has one', () => {
    const doc = applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: 'acct-prod-01', state: 'planned', locked: true }]).doc
    expect(lineOf(doc, 'aws')).toMatch(/, locked, state "planned", account id "acct-prod-01"$/)
    expect(describeDocument(doc).match(/account id "/g)).toHaveLength(1)
  })

  it('is quoted as every text of a drawing is: an id that looks like a part of the line stays inside the quotation marks', () => {
    const said = 'a", locked, in group u1'
    const doc = applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: said }]).doc
    expect(lineOf(doc, 'aws')).toMatch(new RegExp(`, account id ${JSON.stringify(said).replace(/[\\"]/g, '\\$&')}$`))
  })
})

describe('the account id in the list of changes', () => {
  const zone = (): ArchDocument => applyOps(start(), [{ op: 'updateShape', shape: 'aws', accountId: 'acct-prod-01' }]).doc

  it('is set, changed and taken off, each in a line that names the zone', () => {
    expect(changes(start(), [{ op: 'updateShape', shape: 'aws', accountId: 'acct-prod-01' }])).toEqual(['set the account id of aws "Payments" to "acct-prod-01"'])
    expect(changes(zone(), [{ op: 'updateShape', shape: 'aws', accountId: 'acct-prod-02' }])).toEqual(['changed the account id of aws "Payments" from "acct-prod-01" to "acct-prod-02"'])
    expect(changes(zone(), [{ op: 'updateShape', shape: 'aws', accountId: null }])).toEqual(['took the account id off aws "Payments"'])
    expect(changes(zone(), [{ op: 'updateShape', shape: 'aws', accountId: 'acct-prod-01' }])).toEqual([])
  })

  it('counts the zones where more than three changed: set, taken off, or changed where both happened', () => {
    const zones = applyOps(start(), [{ op: 'updateShape', shapes: PLAIN_ZONES, concept: 'cloud-account' }]).doc
    const all = { op: 'updateWhere', shapes: { concept: 'cloud-account' }, set: { accountId: 'acct-prod-01' } }
    expect(changes(zones, [all])).toEqual(['set the account id of 13 shapes'])
    const set = applyOps(zones, [all]).doc
    expect(changes(set, [{ ...all, set: { accountId: null } }])).toEqual(['took the account id off 13 shapes'])
    expect(changes(set, [{ ...all, set: { accountId: 'acct-prod-02' } }])).toEqual(['changed the account id of 13 shapes'])
  })
})
