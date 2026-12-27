import { describe, expect, it, vi } from 'vitest'

/** What the door of the packs hands the model of the pack of AWS: set by each row before it loads the model. */
const handed = vi.hoisted(() => ({ table: true, types: true }))

// The model reads the table of rows and the list of resource types through the door of the packs: here a row
// takes either of them away, and everything else of the packs is as it is.
vi.mock('../packs/shipped', async (original) => {
  const real = await original<typeof import('../packs/shipped')>()
  return {
    ...real,
    shippedTable: (folder: string) => (folder === 'aws' && !handed.table ? undefined : real.shippedTable(folder)),
    shippedResourceTypes: (folder: string) => (folder === 'aws' && !handed.types ? undefined : real.shippedResourceTypes(folder)),
  }
})

/** The rule as it loads in a copy that holds, or does not hold, each of the two lists; asked as the catalogue asks it. */
async function loaded(has: { table: boolean; types: boolean }) {
  Object.assign(handed, has)
  vi.resetModules()
  const { conceptById } = await import('./defaults')
  const { isOfAwsPackAway } = await import('./awsPackAway')
  const lists = { ...(await import('./awsRowsRead')), ...(await import('./cfn')) }
  return { ...lists, isOfAwsPackAway, away: (id: unknown) => isOfAwsPackAway(id, (asked) => conceptById(asked) !== undefined) }
}

const NEITHER = { table: false, types: false }
const BOTH = { table: true, types: true }

/** The most letters of an id and of a name, as the two forms bound them. */
const LONGEST = 80
const ROW_ID = 'aws-made-loom'
const TYPE_NAME = 'Mill::Loom::Heddle'
const LONGEST_ROW_ID = `aws-${'a'.repeat(LONGEST - 4)}`
const LONGEST_TYPE_NAME = `Mill::Loom::${'H'.repeat(LONGEST - 12)}`

/** What is of neither form, in a copy with the pack and in one without it. */
const NEVER: Array<[what: string, asked: unknown]> = [
  ['an id of one letter more than the most', `${LONGEST_ROW_ID}a`],
  ['the four letters that every id begins with, alone', 'aws-'],
  ['an id with a capital', 'aws-Made-loom'],
  ['an id with a space', 'aws-made loom'],
  ['an id with a hidden character', `aws-made${String.fromCodePoint(0x200b)}loom`],
  ['a name of one letter more than the most', `${LONGEST_TYPE_NAME}H`],
  ['a name of two words', 'Mill::Loom'],
  ['a name of four words', 'Mill::Loom::Heddle::Eye'],
  ['an id that begins like the pack and is a shape of this copy', 'aws-context'],
  ['the id of a shape of a copied pack', 'x-hello.router'],
  ['the id of a shape of this copy', 'service'],
  ['a number', 7],
  ['nothing', undefined],
]

describe('whether an id is of the pack of AWS while that pack is not in this copy', () => {
  it('is so for an id of the form of the table and for a name of the form of a resource type, each up to its most letters', async () => {
    const { away } = await loaded(NEITHER)
    expect([ROW_ID, LONGEST_ROW_ID, TYPE_NAME, LONGEST_TYPE_NAME].filter((id) => !away(id))).toEqual([])
  })

  it('is not so for anything else', async () => {
    const { away } = await loaded(NEITHER)
    expect(NEVER.filter(([, asked]) => away(asked)).map(([what]) => what)).toEqual([])
  })

  it('is not so for an id that whoever asks holds', async () => {
    const { isOfAwsPackAway } = await loaded(NEITHER)
    expect(isOfAwsPackAway(ROW_ID, () => true)).toBe(false)
  })

  it('is so for no text at all where the pack is in this copy', async () => {
    const { away } = await loaded(BOTH)
    const asked = [ROW_ID, LONGEST_ROW_ID, TYPE_NAME, LONGEST_TYPE_NAME, ...NEVER.map(([, text]) => text)]
    expect(asked.filter(away)).toEqual([])
  })

  it('asks the table of rows for the one form and the list of resource types for the other', async () => {
    const noTable = await loaded({ table: false, types: true })
    expect([ROW_ID, TYPE_NAME].map(noTable.away)).toEqual([true, false])
    const noTypes = await loaded({ table: true, types: false })
    expect([ROW_ID, TYPE_NAME].map(noTypes.away)).toEqual([false, true])
  })

  it('covers the pack: every id of its table and every name of its list is of a form', async () => {
    const pack = await loaded(BOTH)
    const ids = [...pack.AWS_SERVICE_ROWS, ...pack.AWS_PART_ROWS].map(([id]) => id)
    const names = pack.cfnTypes().map(({ type }) => type)
    expect([ids.length, names.length].every((listed) => listed > 0)).toBe(true)
    const { isOfAwsPackAway } = await loaded(NEITHER)
    expect([...ids, ...names].filter((id) => !isOfAwsPackAway(id, () => false))).toEqual([])
  })
})
