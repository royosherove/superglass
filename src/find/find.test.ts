import { describe, expect, it } from 'vitest'
import { asTyped, BY_A_SLIP, everyItem, findElsewhere, findItems, isNamedWithASlip, nameRung } from './find'
import type { Found } from './find'
import { indexItems } from './items'
import { drawingOf, explain, indexOf, SAID, withInside } from './testkit'

/** What a typing finds among the items of a drawing, and how well: each way of matching and each rung by name. */

const ALL = { limit: 100, away: () => false }

const SHAPES = indexOf([
  { id: 'pay', concept: 'function', label: 'Payment service' },
  { id: 'files', concept: 'storage', label: 'Client files' },
  { id: 'reviewer', concept: 'agent', label: 'Reviewer' },
  { id: 'logs', concept: 'aws-simple-storage-service', label: 'Logs' },
  { id: 'ledger', concept: 'database', label: 'Ledger' },
  { id: 'close', concept: 'durable-workflow', label: 'Month-end close' },
  { id: 'bare', concept: 'queue', label: '' },
])

const find = (typed: string, options = ALL): Found[] => findItems(SHAPES, typed, options).rows
const ids = (typed: string): string[] => find(typed).map((row) => row.item.id)
const rungOf = (typed: string, id: string): number | undefined => find(typed).find((row) => row.item.id === id)?.rung

describe('how a typing finds an item', () => {
  it('by a part of the name, from its head or its middle, whatever the capitals', () => {
    expect(ids('pay')).toEqual(['pay'])
    expect(ids('ment')).toEqual(['pay'])
    expect(ids('PAY')).toEqual(['pay'])
    expect(ids('edg')).toEqual(['ledger'])
  })

  it('never by letters scattered through the name', () => {
    expect(ids('rvwr')).toEqual([])
    expect(ids('tile')).toEqual([])
  })

  it('by what the shape is: its concept, an everyday word, AWS’s short word, the outline, the family', () => {
    expect(ids('workflow')).toEqual(['close'])
    expect(ids('db')).toEqual(['ledger'])
    expect(ids('s3')).toEqual(['logs'])
    expect(ids('cylinder')).toEqual(['ledger'])
    expect(ids('architecture')).toEqual(expect.arrayContaining(['pay', 'files', 'ledger']))
  })

  it('by what a service of AWS runs like: an S3 bucket is "storage" and a "bucket"', () => {
    expect(ids('bucket')).toEqual(['files', 'logs'])
  })

  it('only where a word of what it is BEGINS with the typing', () => {
    expect(ids('orkflow')).toEqual([])
  })

  it('where EVERY word is found, in the name or in what it is: a word of the name with a word of the kind', () => {
    expect(ids('s3 logs')).toEqual(['logs'])
    expect(ids('reviewer agent')).toEqual(['reviewer'])
    expect(ids('reviewer queue')).toEqual([])
  })

  it('leaves "the", "a" or "an" at the head out where something follows it', () => {
    expect(asTyped('The  Ledger')).toBe('ledger')
    expect(asTyped('a')).toBe('a')
    expect(ids('the ledger')).toEqual(['ledger'])
  })

  it('finds a shape with no name by what it is', () => {
    expect(ids('queue')).toEqual(['bare'])
  })
})

describe('the ladder', () => {
  it('1: the name is the typing', () => {
    expect(rungOf('ledger', 'ledger')).toBe(1)
    expect(nameRung('ledger', 'ledger')).toBe(1)
  })

  it('2: the name begins with the typing', () => {
    expect(rungOf('payment s', 'pay')).toBe(2)
    expect(nameRung('payment service', 'pay')).toBe(2)
  })

  it('3: every word begins a word of the name', () => {
    expect(rungOf('service pay', 'pay')).toBe(3)
    expect(rungOf('end', 'close')).toBe(3)
    expect(nameRung('open a recorded run', 'reco')).toBe(3)
  })

  it('4: a word stands inside a word of the name: the weakest word decides', () => {
    expect(rungOf('service ment', 'pay')).toBe(4)
    expect(nameRung('payment service', 'ment')).toBe(4)
  })

  it('5: a word is found only by what the shape is', () => {
    expect(rungOf('reviewer agent', 'reviewer')).toBe(5)
    expect(rungOf('queue', 'bare')).toBe(5)
  })

  it('gives a name that does not hold a word no rung', () => {
    expect(nameRung('aws partner central', 'partner x')).toBeNull()
  })

  it('lists the better rung first, and among equals the one read first', () => {
    const index = indexOf([
      { id: 'inside', concept: 'queue', label: 'Unreviewed' },
      { id: 'word', concept: 'queue', label: 'Code review' },
      { id: 'kind', concept: 'code-review', label: 'Gate' },
      { id: 'begins', concept: 'queue', label: 'Review app' },
      { id: 'begins2', concept: 'queue', label: 'Reviewer' },
      { id: 'is', concept: 'queue', label: 'Review' },
    ])
    expect(findItems(index, 'review', ALL).rows.map((row) => `${row.item.id} ${row.rung}`)).toEqual(['is 1', 'begins 2', 'begins2 2', 'word 3', 'inside 4', 'kind 5'])
  })

  it('among those found by what they are, the nearer word first: the concept before its family', () => {
    const index = indexOf([
      { id: 'family', concept: 'reviewer', label: 'Ann' },
      { id: 'concept', concept: 'person', label: 'Bob' },
    ])
    expect(findItems(index, 'pe', ALL).rows.map((row) => row.item.id)).toEqual(['concept', 'family'])
  })
})

describe('what is answered', () => {
  it('marks the typed parts of the name where they stand, joined where they touch', () => {
    expect(find('pay')[0].runs).toEqual([[0, 3]])
    expect(find('service ment')[0].runs).toEqual([[3, 7], [8, 15]])
    expect(find('pay ayment')[0].runs).toEqual([[0, 7]])
  })

  it('says what found a shape whose name does not hold the typing', () => {
    expect(find('workflow')[0].also).toBe('Durable workflow')
    expect(find('db')[0].also).toBe('db')
    expect(find('s3 logs')[0]).toMatchObject({ also: 'S3', runs: [[0, 4]] })
    expect(find('pay')[0].also).toBeUndefined()
  })

  it('lists what cannot be gone to last, BEFORE the cut: rows that cannot be gone to never hide one that can', () => {
    const away = (id: string) => id !== 'ledger'
    const { rows, total } = findItems(SHAPES, 'e', { limit: 2, away })
    expect(total).toBe(5)
    expect(rows.map((row) => [row.item.id, row.away])).toEqual([['ledger', false], ['close', true]])
  })

  it('finds words of a name that are typed as one, marks them, and lists them under everything that is found without them', () => {
    expect(find('paymentserv')).toMatchObject([{ item: { id: 'pay' }, rung: 7, runs: [[0, 7], [8, 12]] }])
    expect(ids('monthend')).toEqual(['close'])
    // Beside another word each is found its own way.
    expect(ids('close monthend')).toEqual(['close'])
    expect(ids('paymentsrvice')).toEqual([])
    const index = indexOf([
      { id: 'as-one', concept: 'queue', label: 'Code review' },
      { id: 'inside', concept: 'queue', label: 'Oldcodereview' },
    ])
    const { rows, total, named } = findItems(index, 'codereview', ALL)
    expect([rows.map((row) => row.item.id), total, named]).toEqual([['inside', 'as-one'], 2, 1])
  })

  it('lists every item, in the order a person reads them, before anything is typed', () => {
    const { rows, total } = everyItem(SHAPES, { limit: 3, away: (id) => id === 'pay' })
    expect(total).toBe(7)
    expect(rows.map((row) => row.item.id)).toEqual(['files', 'reviewer', 'logs'])
  })
})

describe('a name that was typed with one slip', () => {
  const MILLS = indexOf([
    { id: 'west', concept: 'queue', label: 'West flour roastery' },
    { id: 'whole', concept: 'queue', label: 'Flour roastery' },
    { id: 'coasts', concept: 'queue', label: 'Coasters' },
    { id: 'coast', concept: 'database', label: 'Toaster' },
  ])
  const found = (typed: string, asTypedOnly = false) => findItems(MILLS, typed, { ...ALL, asTypedOnly })
  const names = (typed: string) => found(typed).rows.map((row) => row.item.id)

  it('is found with a letter left out, typed twice, for another or in the place of its neighbour: the name that is nearest to the typing first', () => {
    for (const typed of ['flour rostery', 'flour roasstery', 'flour roasrery', 'flour raostery', 'flour-rostery', 'the flour rostery']) expect(names(typed), typed).toEqual(['whole', 'west'])
  })

  it('stands on the last rung, with the word of the name marked, and is not counted among those that a name was typed for', () => {
    const { rows, total, named } = found('rostery west')
    expect(rows.map(({ rung, runs, also }) => ({ rung, runs, also }))).toEqual([{ rung: BY_A_SLIP, runs: [[0, 4], [11, 19]], also: undefined }])
    expect([total, named]).toEqual([1, 0])
  })

  it('is one word of the typing and no more; the others are found as ever, by what the shape is too', () => {
    expect(names('flouur rostery')).toEqual([])
    expect(names('db toastr')).toEqual(['coast'])
    expect(names('rostery bicycle')).toEqual([])
  })

  it('is looked for only where nothing is found as it was typed, and not at all where the caller wants that alone', () => {
    expect(names('toaster')).toEqual(['coast'])
    expect(names('coaster')).toEqual(['coasts'])
    expect(found('rostery', true)).toEqual({ rows: [], total: 0, named: 0 })
  })

  it('is looked for in a name alone: what a shape is and what its explanation says are found as they are typed', () => {
    const drawing = drawingOf([{ id: 'mill', concept: 'database', label: 'Mill' }])
    explain(drawing, 'mill', 'Grinds the barley.')
    for (const typed of ['databse', 'barly', 'braley']) expect(findItems(indexItems(drawing, SAID), typed, ALL).total, typed).toBe(0)
  })

  it('is found in the other drawings of the document, and by the name a shape starts with', () => {
    const inside = withInside(drawingOf([{ id: 'shop', concept: 'queue', label: 'Shop' }]), 'shop', 'Inside the shop', [{ id: 'till', label: 'Counter' }])
    expect(findElsewhere(indexItems(inside, SAID), 'couner', 10).rows.map((row) => [row.item.id, row.rung])).toEqual([['till', BY_A_SLIP]])
    expect(findElsewhere(indexItems(inside, SAID), 'couner', 10, true).total).toBe(0)
    const file = drawingOf([{ id: 'shop', concept: 'queue', label: 'Bicycle shop' }])
    const drawn = { ...file, nodes: { shop: { ...file.nodes.shop, label: 'Closed' } } }
    expect(findItems(indexItems(file, SAID, drawn), 'bicylce shop', ALL).rows.map(({ rung, runs, also }) => ({ rung, runs, also }))).toEqual([{ rung: BY_A_SLIP, runs: [], also: 'Bicycle shop' }])
  })

  it('is read of a title alike: every typed word is in it, one of them with a slip', () => {
    for (const typed of ['flour roastry', 'flour-roastry', 'raostery']) expect(isNamedWithASlip('flour roastery', typed), typed).toBe(true)
    for (const typed of ['flour roastery', 'flour', 'fluor roastry', 'bakery']) expect(isNamedWithASlip('flour roastery', typed), typed).toBe(false)
  })
})

describe('how a typing finds an item by the explanation it shows', () => {
  const EXPLAINED = indexItems(
    explain(
      explain(
        drawingOf([
          { id: 'product', concept: 'agent', label: 'Product' },
          { id: 'quokka', concept: 'queue', label: 'Quokka queue' },
          { id: 'ledger', concept: 'database', label: 'Ledger' },
          { id: 'far', concept: 'function', label: 'Far' },
        ]),
        'product',
        'Holds the quokka ledger of every order',
      ),
      'far',
      'Each night it reconciles what the partners sent against the bank’s own statement, and tells the quokka desk and the database team what differs.',
    ),
    SAID,
  )
  const found = (typed: string): Found[] => findItems(EXPLAINED, typed, ALL).rows
  const hits = (typed: string): Array<[string, number]> => found(typed).map((row) => [row.item.id, row.rung])

  it('by a word that begins a word of it, on a rung of its own: after every hit by a name or by what a shape is', () => {
    expect(hits('quokka')).toEqual([['quokka', 2], ['product', 6], ['far', 6]])
    expect(hits('ledger')).toEqual([['ledger', 1], ['product', 6]])
    expect(hits('database')).toEqual([['ledger', 5], ['far', 6]])
  })

  it('counts those a name or what the shape is found, before the cut: the others were found by an explanation alone', () => {
    expect(findItems(EXPLAINED, 'quokka', { ...ALL, limit: 0 })).toEqual({ rows: [], total: 3, named: 1 })
    expect(findItems(EXPLAINED, 'database', ALL)).toMatchObject({ total: 2, named: 1 })
    expect(everyItem(EXPLAINED, ALL).named).toBe(everyItem(EXPLAINED, ALL).total)
  })

  it('never by letters inside a word of it', () => {
    expect(hits('okka')).toEqual([['quokka', 4]])
    expect(hits('edger')).toEqual([['ledger', 4]])
  })

  it('word by word: each in the name, in what the shape is or in the explanation, and nothing where a word is in none', () => {
    expect(found('product quokka')).toMatchObject([{ item: { id: 'product' }, rung: 6, runs: [[0, 7]] }])
    expect(hits('order ledger')).toEqual([['product', 6]])
    expect(hits('quokka zebra')).toEqual([])
  })

  it('says the run of words round the first typed word found there alone, with its typed part: 32 letters at the most, whole words, up to 10 of them before it', () => {
    expect(found('quokka')[1].explained).toEqual({ said: 'Holds the quokka ledger of every…', runs: [[10, 16]] })
    expect(found('order')[0].explained).toEqual({ said: '…of every order', runs: [[10, 15]] })
    expect(found('quokka')[2].explained).toEqual({ said: '…tells the quokka desk and the…', runs: [[11, 17]] })
  })

  it('says no such run of an item its name or what it is found, nor of one listed before anything is typed', () => {
    expect('explained' in found('quokka')[0]).toBe(false)
    expect(everyItem(EXPLAINED, ALL).rows.some((row) => 'explained' in row)).toBe(false)
  })
})

describe('what a typing finds in the document’s other drawings', () => {
  const DOCUMENT = indexItems(
    withInside(drawingOf([{ id: 'agent', concept: 'agent', label: 'Always-on agent' }, { id: 'policy', concept: 'queue', label: 'Guardrail policy' }]), 'agent', 'Inside an agent', [
      { id: 'tools', concept: 'queue', label: 'Tools' },
      { id: 'guarded', concept: 'queue', label: 'Unguarded' },
      { id: 'guardrail', concept: 'agent', label: 'Guardrail' },
      { id: 'guard', concept: 'database', label: 'Guard' },
      { id: 'dog', concept: 'queue', label: 'Guard dog' },
    ]),
    SAID,
  )
  const elsewhere = (typed: string, limit = 10): Array<[string, number]> => findElsewhere(DOCUMENT, typed, limit).rows.map((row) => [row.item.id, row.rung])

  it('by the same ladder as on the open drawing, the best first; never a shape of the open drawing', () => {
    expect(elsewhere('guard')).toEqual([['guard', 1], ['guardrail', 2], ['dog', 2], ['guarded', 4]])
    expect(elsewhere('db')).toEqual([['guard', 5]])
    expect(elsewhere('always')).toEqual([])
    expect(findItems(DOCUMENT, 'guard', ALL).rows.map((row) => row.item.id)).toEqual(['policy'])
  })

  it('lists no more than asked and counts all; none of them is said to be out of hand before its drawing is open', () => {
    const { rows, total } = findElsewhere(DOCUMENT, 'guard', 3)
    expect([rows.map((row) => row.item.id), total]).toEqual([['guard', 'guardrail', 'dog'], 4])
    expect(rows.every((row) => !row.away)).toBe(true)
  })
})
