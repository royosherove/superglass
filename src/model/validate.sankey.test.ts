import { describe, expect, it } from 'vitest'
import { NAME } from '../name.mjs'
import { countingItems } from '../testing/countingItems'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { createDocument, createEdge, createNode } from './defaults'
import { newSubDiagram } from './diagrams'
import { SANKEY_LIMITS, sankeysMadeTrue, sankeysOf } from './sankey'
import { band, budget, sankeyRecord, withSankeyOf } from './testing/sankeys'
import type { Link } from './testing/sankeys'
import type { ArchDocument, DiagramContent, ID } from './types'
import { parseDocument, serializeDocument } from './validate'

type Raw = Record<string, unknown>

/** A file as a hand may change it: its shapes, its connectors and its Sankeys, each an object of anything. */
interface FileByHand {
  nodes: Record<string, Raw>
  edges: Record<string, Raw>
  sankeys: Record<string, Raw>
}

/** The file of a document, to change by hand. */
const fileOf = (doc: ArchDocument): FileByHand => JSON.parse(serializeDocument(doc)) as FileByHand

/** The file of the budget: one Sankey, `sk1`, nine shapes and eight bands. */
const budgetFile = (): FileByHand => fileOf(budget())

/** What every connector of a diagram says as a band, by its id. */
const said = (from: Pick<DiagramContent, 'edges'>) => Object.values(from.edges).map((edge) => [edge.id, edge.value, edge.sankey, edge.back])

/** The one Sankey of a diagram that has one. */
const only = (from: DiagramContent) => {
  const sankeys = sankeysOf(from)
  expect(sankeys).toHaveLength(1)
  return sankeys[0]
}

/** The budget with a ring: what is left of the rent goes back to the salary. */
function budgetWithARing(): ArchDocument {
  const doc = budget()
  doc.edges.back = { ...band('sk1', ['Rent', 'Salary', 5], 'back'), back: true }
  return doc
}

/** A document of so many Sankeys in its main diagram, each one band between two shapes of its own. */
function manySankeys(count: number, doc = createDocument('Many')): ArchDocument {
  for (let at = 1; at <= count; at++) withSankeyOf(doc, [[`from${at}`, `to${at}`, at]], `sk${at}`)
  return doc
}

const OLDER = `A Sankey of this drawing was saved without its settings, as an older ${NAME.display} saves it. It kept every amount; its unit, style, colours, fall, columns and frame are the usual ones again.`

describe('the record of a Sankey in a file', () => {
  it('gives back what is in memory: the record with all it says, and a band that goes back in its ring', () => {
    const doc = budgetWithARing()
    doc.sankeys = { sk1: { ...sankeyRecord(), at: { x: -12.5, z: 40 }, unit: '$', fall: 40, columns: { Rent: 2 } } }
    const text = serializeDocument(doc)
    const read = parseDocument(JSON.parse(text))
    expect(read.warnings).toEqual([])
    expect(sankeysOf(read.doc)).toEqual(sankeysOf(doc))
    expect(said(read.doc)).toEqual(said(doc))
    expect(said(read.doc)).toContainEqual(['back', 5, 'sk1', true])
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('writes the keys of a record in one order, however memory holds them', () => {
    const doc = budget()
    doc.sankeys = { sk1: { columns: { Rent: 2 }, fall: 0, theme: 'drawing', style: 'ribbons', unit: 'TWh', across: 400, along: 600, at: { z: 0, x: 0 }, id: 'sk1' } }
    const written = fileOf(doc).sankeys.sk1
    expect(Object.keys(written)).toEqual(['id', 'at', 'along', 'across', 'unit', 'style', 'theme', 'fall', 'columns'])
    expect(Object.keys(written.at as Raw)).toEqual(['x', 'z'])
  })

  it('writes no key where no Sankey has a band, and no record without one', () => {
    const doc = budget()
    doc.sankeys = { ...doc.sankeys, sk2: sankeyRecord('sk2') }
    expect(Object.keys(fileOf(doc).sankeys)).toEqual(['sk1'])
    expect(fileOf(createDocument('Bare'))).not.toHaveProperty('sankeys')
  })

  it('keeps a word of a style and of colours that this build does not know: the file is the same bytes again', () => {
    const doc = budget()
    doc.sankeys = { sk1: { ...sankeyRecord(), style: 'neon9', theme: 'Sunset' } }
    const text = serializeDocument(doc)
    const read = parseDocument(JSON.parse(text))
    expect(read.warnings).toEqual([])
    expect(only(read.doc)).toMatchObject({ style: 'neon9', theme: 'Sunset' })
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('reads a Sankey of a diagram inside a shape as that diagram own', () => {
    const doc = createDocument('Outside')
    doc.nodes.door = { ...createNode({ id: 'door', layerId: doc.layers[0].id }), explodesTo: 'g1' }
    const inner = budget()
    doc.diagrams = { g1: { ...newSubDiagram('Inside', 'g1'), layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: inner.nodes, edges: inner.edges, sankeys: inner.sankeys } }
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.warnings).toEqual([])
    expect(sankeysOf(read.doc)).toEqual([])
    expect(only(read.doc.diagrams!.g1)).toEqual(sankeyRecord())
  })
})

describe('a field of the record that cannot be used', () => {
  it.each<[string, unknown, string]>([
    ['style', 7, '"style" was 7, not a word of letters and digits; ignored.'],
    ['style', 'two words', '"style" was "two words", not a word of letters and digits; ignored.'],
    ['theme', ['pastel'], '"theme" was a list, not a word of letters and digits; ignored.'],
    ['unit', 'kilowatt-hours', `"unit" was "kilowatt-hours", not one line of 1 to ${SANKEY_LIMITS.unit} characters; ignored.`],
    ['unit', '', `"unit" was "", not one line of 1 to ${SANKEY_LIMITS.unit} characters; ignored.`],
    ['fall', 'steep', '"fall" was "steep", not a usable number; ignored.'],
  ])('%s as %j is left out with one sentence, and the record stays', (field, written, sentence) => {
    const file = budgetFile()
    file.sankeys.sk1[field] = written
    const read = parseDocument(file)
    expect(read.warnings).toEqual([`Sankey "sk1": ${sentence}`])
    expect(only(read.doc)).not.toHaveProperty(field)
    expect(parseDocument(JSON.parse(serializeDocument(read.doc))).warnings).toEqual([])
  })

  it('a unit with a mark that nobody sees is left out', () => {
    const file = budgetFile()
    file.sankeys.sk1.unit = `T${String.fromCodePoint(0x202e)}Wh`
    const read = parseDocument(file)
    expect(read.warnings).toHaveLength(1)
    expect(only(read.doc)).not.toHaveProperty('unit')
  })

  it('a fall past the steepest is the steepest', () => {
    const file = budgetFile()
    file.sankeys.sk1.fall = 900
    const read = parseDocument(file)
    expect(read.warnings).toEqual([`Sankey "sk1": "fall" was 900, limited to ${SANKEY_LIMITS.fall}.`])
    expect(only(read.doc).fall).toBe(SANKEY_LIMITS.fall)
  })

  it('a frame that says no number takes it from the box round its bars', () => {
    const file = budgetFile()
    file.nodes.Salary.position = { x: -200, z: -100 }
    file.nodes.Fun.position = { x: 300, z: 250 }
    file.sankeys.sk1.along = 'long'
    delete file.sankeys.sk1.at
    const read = parseDocument(file)
    // A new shape is 160 by 80, and its place is its middle.
    expect(read.warnings).toEqual(['Sankey "sk1": "along" was "long", not a usable number; used 660.', 'Sankey "sk1": filled in the missing "at".'])
    expect(only(read.doc)).toMatchObject({ at: { x: -280, z: -140 }, along: 660, across: 400 })
  })

  it('a frame past its bounds is held to them', () => {
    const file = budgetFile()
    Object.assign(file.sankeys.sk1, { at: { x: 1e9, z: -1e9 }, along: 3, across: 1e6 })
    const read = parseDocument(file)
    expect(read.warnings).toHaveLength(4)
    expect(only(read.doc)).toMatchObject({ at: { x: SANKEY_LIMITS.at, z: -SANKEY_LIMITS.at }, along: SANKEY_LIMITS.frameLeast, across: SANKEY_LIMITS.frameMost })
  })

  it('a property that this build does not know is left out and said', () => {
    const file = budgetFile()
    file.sankeys.sk1.direction = 'down'
    const read = parseDocument(file)
    expect(read.warnings).toEqual(['Ignored the unknown property "direction" on a Sankey.'])
    expect(only(read.doc)).toEqual(sankeyRecord())
  })

  it('a column past the last stands in the last, and what is no column of a shape is left out: one sentence each', () => {
    const file = budgetFile()
    file.sankeys.sk1.columns = { Rent: 64, Food: 900, Travel: 1.5, Savings: -1, Fun: '2', 'no id': 1, Spending: 2 }
    const read = parseDocument(file)
    expect(read.warnings).toEqual([
      'Sankey "sk1": 3 entries of "columns" did not give the id of a shape a whole number from 0; left out.',
      'Sankey "sk1": 2 entries of "columns" said a column past the last, 63; used the last.',
      'Sankey "sk1": 1 of its "columns" named a shape that is no bar of it; left out.',
    ])
    expect(only(read.doc).columns).toEqual({ Rent: 63, Food: 63, Spending: 2 })
  })

  it('lists the entries of "columns" for a count of no more of them than a drawing has shapes, and asks each Sankey its own shapes alone', () => {
    const file = fileOf(manySankeys(20))
    const counts = { listed: 0, asked: 0 }
    for (let at = 1; at <= 20; at++) {
      const written = { ...Object.fromEntries(Array.from({ length: 4_000 }, (_, entry) => [`s${entry}`, 1])), [`to${at}`]: 3 }
      file.sankeys[`sk${at}`].columns = new Proxy(written, {
        ownKeys(target) {
          counts.listed++
          return Reflect.ownKeys(target)
        },
        get(target, key, receiver) {
          counts.asked++
          return Reflect.get(target, key, receiver)
        },
      })
    }
    const read = parseDocument(file)
    expect(sankeysOf(read.doc).map((sankey) => sankey.columns)).toEqual(Array.from({ length: 20 }, (_, at) => ({ [`to${at + 1}`]: 3 })))
    // 20,000 entries are five of these records: the rest is asked for its two shapes and not listed.
    expect(counts).toEqual({ listed: 5, asked: 20 })
    expect(read.warnings).toHaveLength(6)
    expect(read.warnings).toContain('Sankey "sk5": 4,000 of its "columns" named a shape that is no bar of it; left out.')
    expect(read.warnings).toContain('The Sankeys of this drawing had more entries of "columns" than a drawing has shapes; past the first 20,000, those of shapes that are no bars were left out without a count.')
    expect(parseDocument(JSON.parse(serializeDocument(read.doc))).warnings).toEqual([])
  })

  it('columns that are no record of columns are left out', () => {
    const file = budgetFile()
    file.sankeys.sk1.columns = [1, 2]
    const read = parseDocument(file)
    expect(read.warnings).toEqual(['Sankey "sk1": "columns" was a list, not columns by the ids of shapes; ignored.'])
    expect(only(read.doc)).not.toHaveProperty('columns')
  })

  it('of more columns than its connectors join shapes, those of its bars are read, wherever they stand', () => {
    const file = budgetFile()
    file.sankeys.sk1.columns = Object.fromEntries(Array.from({ length: 4_005 }, (_, at) => [at === 4_004 ? 'Rent' : `s${at}`, 1]))
    const read = parseDocument(file)
    expect(read.warnings).toEqual(['Sankey "sk1": 4,004 of its "columns" named a shape that is no bar of it; left out.'])
    expect(only(read.doc).columns).toEqual({ Rent: 1 })
  })

  it('asks of "columns" no more entries than its connectors join shapes, however many are written', () => {
    const file = budgetFile()
    let asked = 0
    const written = { ...Object.fromEntries(Array.from({ length: 4_000 }, (_, at) => [`s${at}`, 1])), Rent: 2 }
    file.sankeys.sk1.columns = new Proxy(written, {
      get(target, key, receiver) {
        asked++
        return Reflect.get(target, key, receiver)
      },
    })
    expect(only(parseDocument(file).doc).columns).toEqual({ Rent: 2 })
    expect(asked).toBeLessThanOrEqual(Object.keys(file.nodes).length)
  })
})

describe('the bars of a Sankey that a file says by hand', () => {
  const WRONG = (entries: string) => `Sankey "sk1": ${entries} of "hand" did not say how far a shape stands from its place ("x", "z": within 40000 either way) or how high it is ("height": 2 to 100000); left out.`

  /** The budget whose file says this under "hand", read. */
  function readWith(hand: unknown) {
    const file = budgetFile()
    file.sankeys.sk1.hand = hand
    return parseDocument(file)
  }

  it('without one the file says no "hand", and with one it is the same bytes again', () => {
    expect(serializeDocument(budget())).not.toContain('"hand"')
    const doc = budget()
    doc.sankeys = { sk1: { ...sankeyRecord(), columns: { Rent: 2 }, hand: { Rent: { x: 90, z: -70.25 }, Food: { height: 60 }, Budget: { x: -0.01, z: 40_000, height: 2 } } } }
    const text = serializeDocument(doc)
    expect(JSON.stringify(fileOf(doc).sankeys.sk1.hand)).toBe('{"Rent":{"x":90,"z":-70.25},"Food":{"height":60},"Budget":{"x":-0.01,"z":40000,"height":2}}')
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(only(read.doc)).toEqual(only(doc))
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('writes the keys of a bar by hand in one order, however memory holds them', () => {
    const doc = budget()
    doc.sankeys = { sk1: { ...sankeyRecord(), hand: { Rent: { height: 60, z: 7, x: 9 } } } }
    expect(JSON.stringify(fileOf(doc).sankeys.sk1.hand)).toBe('{"Rent":{"x":9,"z":7,"height":60}}')
  })

  it('reads each number up to its bound', () => {
    const hand = { Rent: { x: 40_000, z: -40_000, height: 100_000 }, Food: { x: -40_000, z: 40_000, height: 2 } }
    const read = readWith(hand)
    expect(read.warnings).toEqual([])
    expect(only(read.doc).hand).toEqual(hand)
  })

  it.each<[string, unknown]>([
    ['x past the bound', { x: 40_000.01 }],
    ['z past the bound the other way', { z: -40_000.01 }],
    ['a height under the least', { height: 1.99 }],
    ['a height over the most', { height: 100_000.01 }],
    ['a height of nought', { height: 0 }],
    ['a text', { x: '90' }],
    ['what is no number', { z: Number.NaN }],
    ['a number without end', { x: Number.POSITIVE_INFINITY }],
    ['nothing in its place', null],
    ['a list', [90, 70]],
    ['a number alone', 90],
  ])('an entry with %s is left out whole, and never held to a bound', (_why, entry) => {
    const read = readWith({ Rent: entry, Food: { z: 7 } })
    expect(read.warnings).toEqual([WRONG('1 entry')])
    expect(only(read.doc).hand).toEqual({ Food: { z: 7 } })
  })

  it('says each kind once, however many entries it is said of, and leaves out without a word what says nothing', () => {
    const read = readWith({ Rent: { x: 0, z: 70, height: null }, Food: {}, Travel: { x: 0, z: 0 }, Savings: { x: 1e9 }, Fun: 'here', Spending: { x: 5, bow: 4, by: 'me' }, Salary: { height: 30, kept: true } })
    expect(read.warnings).toEqual(['Ignored the unknown property "bow" on a bar of a Sankey by hand.', 'Ignored the unknown property "by" on a bar of a Sankey by hand.', 'Ignored the unknown property "kept" on a bar of a Sankey by hand.', WRONG('2 entries')])
    expect(only(read.doc).hand).toEqual({ Rent: { z: 70 }, Spending: { x: 5 }, Salary: { height: 30 } })
    expect(parseDocument(serializeDocument(read.doc)).warnings).toEqual([])
  })

  describe('whether a bar follows its place', () => {
    const NOT_SAID = (entries: string) => `Sankey "sk1": ${entries} of "hand" said something other than true or false for "followed"; left that out and kept the rest.`
    const handWritten = (doc: ArchDocument) => JSON.stringify(fileOf(doc).sankeys.sk1.hand)

    it('is read beside a place, kept and written last of the keys with the same bytes', () => {
      const doc = budget()
      const hand = { Rent: { followed: true, x: 90 }, Food: { z: -70.25, followed: false }, Budget: { followed: true, z: 12, x: -0.5 }, Fun: { height: 30, followed: false, x: 4, z: 6 }, Travel: { z: 9 }, Savings: { height: 60 } }
      doc.sankeys = { sk1: { ...sankeyRecord(), hand } }
      const text = serializeDocument(doc)
      expect(handWritten(doc)).toBe(
        '{"Rent":{"x":90,"followed":true},"Food":{"z":-70.25,"followed":false},"Budget":{"x":-0.5,"z":12,"followed":true},"Fun":{"x":4,"z":6,"height":30,"followed":false},"Travel":{"z":9},"Savings":{"height":60}}',
      )
      const read = parseDocument(text)
      expect(read.warnings).toEqual([])
      expect(only(read.doc)).toEqual(only(doc))
      expect(serializeDocument(read.doc)).toBe(text)
    })

    it.each<[string, unknown]>([
      ['the text true', 'true'],
      ['the text false', 'false'],
      ['one', 1],
      ['nought', 0],
      ['a list', [true]],
      ['an object', { followed: true }],
    ])('written as %s is left out with one sentence, and the place is kept', (_why, followed) => {
      const read = readWith({ Rent: { x: 90, z: 70, height: 40, followed }, Food: { z: 7, followed: true } })
      expect(read.warnings).toEqual([NOT_SAID('1 entry')])
      expect(only(read.doc).hand).toEqual({ Rent: { x: 90, z: 70, height: 40 }, Food: { z: 7, followed: true } })
      expect(parseDocument(serializeDocument(read.doc)).warnings).toEqual([])
    })

    it('is said once for a Sankey, however many entries it is left out of', () => {
      const read = readWith({ Rent: { x: 90, followed: 'yes' }, Food: { z: 7, followed: 2 }, Travel: { x: 3, z: 3, followed: {} }, Fun: { x: 1, followed: false }, Savings: { x: 1e9, followed: 'no' } })
      expect(read.warnings).toEqual([NOT_SAID('3 entries'), WRONG('1 entry')])
      expect(only(read.doc).hand).toEqual({ Rent: { x: 90 }, Food: { z: 7 }, Travel: { x: 3, z: 3 }, Fun: { x: 1, followed: false } })
    })

    it('written as null is not there: nothing is said and the place is kept', () => {
      const read = readWith({ Rent: { x: 90, followed: null }, Food: { z: 7, height: 30, followed: null } })
      expect(read.warnings).toEqual([])
      expect(only(read.doc).hand).toEqual({ Rent: { x: 90 }, Food: { z: 7, height: 30 } })
    })

    it.each<[string, unknown]>([
      ['true', true],
      ['false', false],
      ['a text', 'yes'],
      ['a number', 7],
    ])('beside no place it is left out without a word, whatever it says: %s', (_why, followed) => {
      const read = readWith({ Rent: { height: 60, followed }, Food: { x: 0, z: 0, height: 30, followed }, Travel: { x: 0, followed }, Fun: { followed } })
      expect(read.warnings).toEqual([])
      expect(only(read.doc).hand).toEqual({ Rent: { height: 60 }, Food: { height: 30 } })
      expect(handWritten(read.doc)).toBe('{"Rent":{"height":60},"Food":{"height":30}}')
    })
  })

  it('a "hand" in which nothing can be used leaves no key', () => {
    const read = readWith({ Rent: { x: 0 }, Food: { z: 'far' } })
    expect(read.warnings).toEqual([WRONG('1 entry')])
    expect(only(read.doc)).not.toHaveProperty('hand')
  })

  it('what is no record of places is left out', () => {
    const read = readWith([{ x: 1 }])
    expect(read.warnings).toEqual(['Sankey "sk1": "hand" was a list, not places by the ids of shapes; ignored.'])
    expect(only(read.doc)).not.toHaveProperty('hand')
  })

  it('an entry of a shape that is no bar of the Sankey is left out: one sentence, beside the one of its columns', () => {
    const file = budgetFile()
    file.nodes.Aside = { ...file.nodes.Rent, id: 'Aside' }
    file.sankeys.sk1.columns = { Rent: 2, Aside: 1 }
    file.sankeys.sk1.hand = { Rent: { x: 9 }, Aside: { x: 9 }, Nowhere: { z: 3 } }
    const read = parseDocument(file)
    expect(read.warnings).toEqual(['Sankey "sk1": 1 of its "columns" named a shape that is no bar of it; left out.', 'Sankey "sk1": 2 of its "hand" named a shape that is no bar of it; left out.'])
    expect(only(read.doc)).toEqual({ ...sankeyRecord(), columns: { Rent: 2 }, hand: { Rent: { x: 9 } } })
    expect(parseDocument(serializeDocument(read.doc)).warnings).toEqual([])
  })

  it('an id that every object has is the id of no bar', () => {
    const text = JSON.stringify(budgetFile()).replace('"fall":0}', '"fall":0,"hand":{"__proto__":{"x":4321},"constructor":{"z":2},"Rent":{"x":3}}}')
    const read = parseDocument(text)
    expect(read.warnings).toEqual(['Sankey "sk1": 2 of its "hand" named a shape that is no bar of it; left out.'])
    expect(only(read.doc).hand).toEqual({ Rent: { x: 3 } })
    expect(({} as Raw).x).toBeUndefined()
    expect(Object.keys(Object.prototype)).toEqual([])
  })

  it('asks of "hand" no more entries than its connectors join shapes, however many are written', () => {
    const file = budgetFile()
    let asked = 0
    const written = { ...Object.fromEntries(Array.from({ length: 4_000 }, (_, at) => [`s${at}`, { x: 1 }])), Rent: { z: 2 } }
    file.sankeys.sk1.hand = new Proxy(written, {
      get(target, key, receiver) {
        asked++
        return Reflect.get(target, key, receiver)
      },
    })
    const read = parseDocument(file)
    expect(only(read.doc).hand).toEqual({ Rent: { z: 2 } })
    expect(read.warnings).toEqual(['Sankey "sk1": 4,000 of its "hand" named a shape that is no bar of it; left out.'])
    expect(asked).toBeLessThanOrEqual(Object.keys(file.nodes).length)
  })

  it('lists the entries of "hand" for a count of no more of them than a drawing has shapes, apart from those of "columns"', () => {
    const file = fileOf(manySankeys(20))
    let listed = 0
    for (let at = 1; at <= 20; at++) {
      const written = { ...Object.fromEntries(Array.from({ length: 4_000 }, (_, entry) => [`s${entry}`, { x: 1 }])), [`to${at}`]: { x: 3 } }
      file.sankeys[`sk${at}`].columns = { [`to${at}`]: 1, nowhere: 2 }
      file.sankeys[`sk${at}`].hand = new Proxy(written, {
        ownKeys(target) {
          listed++
          return Reflect.ownKeys(target)
        },
      })
    }
    const read = parseDocument(file)
    expect(sankeysOf(read.doc).map((sankey) => sankey.hand)).toEqual(Array.from({ length: 20 }, (_, at) => ({ [`to${at + 1}`]: { x: 3 } })))
    // 20,000 entries are five of these records; the columns of every Sankey are still counted.
    expect(listed).toBe(5)
    expect(read.warnings).toContain('Sankey "sk5": 4,000 of its "hand" named a shape that is no bar of it; left out.')
    expect(read.warnings).toContain('Sankey "sk20": 1 of its "columns" named a shape that is no bar of it; left out.')
    expect(read.warnings).toContain('The Sankeys of this drawing had more entries of "hand" than a drawing has shapes; past the first 20,000, those of shapes that are no bars were left out without a count.')
    expect(read.warnings).toHaveLength(5 + 20 + 1)
  })
})

describe('the repairs of a Sankey when a file is read', () => {
  it('1: a record with no band is removed', () => {
    const file = budgetFile()
    file.sankeys.sk9 = { ...sankeyRecord('sk9') }
    const read = parseDocument(file)
    expect(read.warnings).toEqual(['Sankey "sk9" had no band; removed it.'])
    expect(sankeysOf(read.doc).map((sankey) => sankey.id)).toEqual(['sk1'])
  })

  it.each<[string, (edge: Raw) => void]>([
    ['says none', (edge) => delete edge.value],
    ['says a text', (edge) => (edge.value = 'much')],
    ['says a number below nought', (edge) => (edge.value = -5)],
  ])('2: a connector that names a Sankey and %s stays a band of amount 0, and is named once', (_, change) => {
    const file = budgetFile()
    change(file.edges['e-Budget-Fun'])
    const read = parseDocument(file)
    expect(read.warnings).toEqual([`Connector "e-Budget-Fun" is a band of a Sankey and said no amount from 0 to ${SANKEY_LIMITS.amount}; its amount is 0.`])
    expect(said(read.doc)).toContainEqual(['e-Budget-Fun', 0, 'sk1', undefined])
  })

  it('3: a file with the collection cut out, as an older build writes it, keeps every amount and gets its record anew', () => {
    const doc = budget()
    // What an older build drops with the record: all that the sentence names.
    doc.sankeys = { sk1: { ...sankeyRecord(), at: { x: 5, z: 5 }, unit: 'TWh', style: 'neon9', theme: 'pastel', fall: 40, columns: { Rent: 2 } } }
    const file = fileOf(doc) as Partial<FileByHand> & FileByHand
    delete (file as Partial<FileByHand>).sankeys
    file.nodes.Salary.position = { x: -200, z: -100 }
    file.nodes.Fun.position = { x: 300, z: 250 }
    const read = parseDocument(file)
    expect(read.warnings).toEqual([OLDER])
    expect(said(read.doc)).toEqual(said(doc))
    expect(only(read.doc)).toEqual({ id: 'sk1', at: { x: -280, z: -140 }, along: 660, across: 430, style: 'ribbons', theme: 'drawing', fall: 70 })
    expect(parseDocument(JSON.parse(serializeDocument(read.doc))).warnings).toEqual([])
  })

  it('3: says it once, however many Sankeys of however many diagrams were made anew', () => {
    const doc = manySankeys(3)
    doc.nodes.door = { ...createNode({ id: 'door', layerId: doc.layers[0].id }), explodesTo: 'g1' }
    const inner = budget()
    doc.diagrams = { g1: { ...newSubDiagram('Inside', 'g1'), layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: inner.nodes, edges: inner.edges } }
    delete doc.sankeys
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.warnings).toEqual([OLDER])
    expect(sankeysOf(read.doc).map((sankey) => sankey.id)).toEqual(['sk1', 'sk2', 'sk3'])
    expect(only(read.doc.diagrams!.g1).id).toBe('sk1')
  })

  it('4: at a shape that bands of two Sankeys reach, the bands of the later Sankey become plain connectors', () => {
    const doc = budget()
    withSankeyOf(doc, [
      ['Rent', 'Landlord', 3],
      ['Landlord', 'Bank', 2],
    ] satisfies Link[], 'sk2')
    const read = parseDocument(fileOf(doc))
    expect(read.warnings).toEqual(['Sankey "sk2": 1 connector of it reached a bar of a Sankey made before it; made it a plain connector.'])
    expect(said(read.doc)).toContainEqual(['e-Rent-Landlord', 3, undefined, undefined])
    expect(said(read.doc)).toContainEqual(['e-Landlord-Bank', 2, 'sk2', undefined])
  })

  it('5: a band from a shape to itself is a plain connector, and its amount stays', () => {
    const file = budgetFile()
    const round = createEdge({ id: 'round', source: 'Budget', target: 'Budget' })
    file.edges.round = { ...JSON.parse(JSON.stringify(round)), value: 4, sankey: 'sk1', back: true }
    const read = parseDocument(file)
    expect(read.warnings).toEqual(['Connector "round" named a Sankey, and a band joins two different shapes; made it a plain connector.'])
    expect(said(read.doc)).toContainEqual(['round', 4, undefined, undefined])
  })

  it('5: the only connector that names a Sankey, from a shape to itself and without a record, is a plain connector for good', () => {
    const doc = createDocument('Lone')
    doc.nodes.Alone = createNode({ id: 'Alone', layerId: doc.layers[0].id })
    doc.edges.round = { ...createEdge({ id: 'round', source: 'Alone', target: 'Alone' }), value: 5, sankey: 'sk1' }
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.warnings).toEqual(['Connector "round" named a Sankey, and a band joins two different shapes; made it a plain connector.'])
    expect(said(read.doc)).toEqual([['round', 5, undefined, undefined]])
    expect(parseDocument(JSON.parse(serializeDocument(read.doc))).warnings).toEqual([])
  })

  it('5: the only band of a Sankey, turned to its own bar and written, is a plain connector for good', () => {
    const doc = withSankeyOf(createDocument('One'), [['Here', 'There', 5]])
    const turned = doc.edges['e-Here-There']
    doc.edges[turned.id] = { ...turned, target: { ...turned.target, nodeId: 'Here' } }
    // The writer leaves out a record that has no band: the connector alone still names the Sankey.
    const file = fileOf(doc) as Partial<FileByHand> & FileByHand
    expect(file).not.toHaveProperty('sankeys')
    expect(file.edges[turned.id].sankey).toBe('sk1')
    const read = parseDocument(file)
    expect(read.warnings).toEqual([`Connector "${turned.id}" named a Sankey, and a band joins two different shapes; made it a plain connector.`])
    expect(said(read.doc)).toEqual([[turned.id, 5, undefined, undefined]])
    expect(sankeysOf(read.doc)).toEqual([])
    expect(parseDocument(JSON.parse(serializeDocument(read.doc))).warnings).toEqual([])
  })

  it('6: a column of a shape that is no bar of the Sankey is left out', () => {
    const file = budgetFile()
    file.nodes.Aside = { ...file.nodes.Rent, id: 'Aside' }
    file.sankeys.sk1.columns = { Rent: 2, Aside: 1, Nowhere: 3 }
    const read = parseDocument(file)
    expect(read.warnings).toEqual(['Sankey "sk1": 2 of its "columns" named a shape that is no bar of it; left out.'])
    expect(only(read.doc).columns).toEqual({ Rent: 2 })
  })

  it('7: a band that says it goes back and closes no ring says so no more', () => {
    const file = fileOf(budgetWithARing())
    file.edges['e-Budget-Fun'].back = true
    const read = parseDocument(file)
    expect(read.warnings).toEqual(['Connector "e-Budget-Fun" said that it goes back and closes no ring of its Sankey; left "back" out.'])
    expect(said(read.doc)).toContainEqual(['e-Budget-Fun', 15, 'sk1', undefined])
    expect(said(read.doc)).toContainEqual(['back', 5, 'sk1', true])
  })

  it('reads a second time what it repaired without a word', () => {
    const file = budgetFile()
    file.sankeys.sk9 = { ...sankeyRecord('sk9') }
    delete file.edges['e-Budget-Fun'].value
    file.edges['e-Budget-Food'].back = true
    file.sankeys.sk1.columns = { Nowhere: 3 }
    const read = parseDocument(file)
    expect(read.warnings).toHaveLength(4)
    const again = parseDocument(JSON.parse(serializeDocument(read.doc)))
    expect(again.warnings).toEqual([])
    expect(again.doc.edges).toEqual(read.doc.edges)
    expect(sankeysOf(again.doc)).toEqual(sankeysOf(read.doc))
  })
})

describe('a record of a Sankey that no connector names', () => {
  /** So many records that no connector names. */
  const withoutABand = (count: number): Record<string, Raw> => Object.fromEntries(Array.from({ length: count }, (_, at) => [`idle${at + 1}`, { ...sankeyRecord(`idle${at + 1}`) }]))
  const IDLE = `${SANKEY_LIMITS.sankeys} Sankeys had no band; removed them.`

  it('takes no room of a diagram: the Sankey written after 200 of them stays', () => {
    const file = budgetFile()
    file.sankeys = { ...withoutABand(SANKEY_LIMITS.sankeys), sk1: file.sankeys.sk1 }
    const read = parseDocument(file)
    expect(read.warnings).toEqual([IDLE])
    expect(only(read.doc)).toEqual(sankeyRecord())
    expect(said(read.doc)).toEqual(said(budget()))
  })

  it('takes no room of a diagram: a Sankey that connectors name beside 200 of them is made anew', () => {
    const file = budgetFile()
    file.sankeys = withoutABand(SANKEY_LIMITS.sankeys)
    const read = parseDocument(file)
    expect(read.warnings).toEqual([IDLE, OLDER])
    expect(only(read.doc).id).toBe('sk1')
    expect(said(read.doc)).toEqual(said(budget()))
  })

  it('takes no room of a document: after 2,000 of them in ten diagrams the Sankey of the eleventh stays, and nothing says that some were cut', () => {
    const doc = createDocument('Outside')
    doc.diagrams = {}
    const inside = SANKEY_LIMITS.sankeysOfDocument / SANKEY_LIMITS.sankeys + 1
    for (let at = 1; at <= inside; at++) {
      const id: ID = `g${at}`
      doc.nodes[`door${at}`] = { ...createNode({ id: `door${at}`, layerId: doc.layers[0].id }), explodesTo: id }
      const inner = budget()
      doc.diagrams[id] = { ...newSubDiagram(id, id), layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: inner.nodes, edges: at === inside ? inner.edges : {}, sankeys: inner.sankeys }
    }
    const file = JSON.parse(serializeDocument(doc)) as { diagrams: Record<string, Partial<FileByHand>> }
    for (let at = 1; at < inside; at++) file.diagrams[`g${at}`].sankeys = withoutABand(SANKEY_LIMITS.sankeys)
    const read = parseDocument(file)
    expect(read.warnings).toEqual(Array.from({ length: inside - 1 }, (_, at) => `${SANKEY_LIMITS.sankeys} Sankeys in diagram "g${at + 1}" had no band; removed them.`))
    expect(only(read.doc.diagrams![`g${inside}`])).toEqual(sankeyRecord())
  })

  it('is named where it is the only one', () => {
    const file = budgetFile()
    file.sankeys.sk9 = { ...sankeyRecord('sk9') }
    expect(parseDocument(file).warnings).toEqual(['Sankey "sk9" had no band; removed it.'])
  })
})

describe('the bounds of the Sankeys of a file: of too many the first are kept, and no file is refused', () => {
  it('201 Sankeys in one diagram: the first 200 stay, and the connector of the last is a plain one', () => {
    // The writer writes the 200 that a diagram keeps: the record of the last is laid by hand.
    const file = fileOf(manySankeys(SANKEY_LIMITS.sankeys + 1))
    expect(Object.keys(file.sankeys)).toHaveLength(SANKEY_LIMITS.sankeys)
    file.sankeys.sk201 = { ...sankeyRecord('sk201') }
    const read = parseDocument(file)
    expect(read.warnings).toEqual([`There were 201 Sankeys, more than the 200 ${NAME.display} keeps in one diagram; kept the first 200.`, '1 connector named a Sankey that this drawing does not keep; made it a plain connector.'])
    expect(sankeysOf(read.doc)).toHaveLength(SANKEY_LIMITS.sankeys)
    expect(said(read.doc)).toContainEqual(['e-from201-to201', 201, undefined, undefined])
  })

  it('a Sankey that is named past the 200 of a diagram is not made anew', () => {
    const file = fileOf(manySankeys(SANKEY_LIMITS.sankeys + 3)) as Partial<FileByHand>
    delete file.sankeys
    const read = parseDocument(file)
    expect(read.warnings).toEqual([OLDER, '3 connectors named a Sankey that this drawing does not keep; made them plain connectors.'])
    expect(sankeysOf(read.doc)).toHaveLength(SANKEY_LIMITS.sankeys)
  })

  it('2,001 bands of one Sankey: the first 2,000 stay bands and the last is a plain connector, said once', () => {
    const links: Link[] = Array.from({ length: SANKEY_LIMITS.bands + 1 }, (_, at) => [`s${at}`, `s${at + 1}`, 1])
    const read = parseDocument(fileOf(withSankeyOf(createDocument('Long'), links)))
    expect(read.warnings).toEqual(['Sankey "sk1" had more than the 2,000 bands that a Sankey keeps; the first stay bands, and 1 connector became a plain connector.'])
    const bands = Object.values(read.doc.edges).filter((edge) => edge.sankey === 'sk1')
    expect(bands).toHaveLength(SANKEY_LIMITS.bands)
    expect(said(read.doc)).toContainEqual([`e-s${SANKEY_LIMITS.bands}-s${SANKEY_LIMITS.bands + 1}`, 1, undefined, undefined])
  })

  it('more than 2,000 Sankeys in a whole document: the first 2,000 stay, in the order of its diagrams', () => {
    const doc = manySankeys(SANKEY_LIMITS.sankeys)
    const inside = SANKEY_LIMITS.sankeysOfDocument / SANKEY_LIMITS.sankeys
    doc.diagrams = {}
    for (let at = 1; at <= inside; at++) {
      const id: ID = `g${at}`
      doc.nodes[`door${at}`] = { ...createNode({ id: `door${at}`, layerId: doc.layers[0].id }), explodesTo: id }
      const inner = manySankeys(SANKEY_LIMITS.sankeys)
      doc.diagrams[id] = { ...newSubDiagram(id, id), layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: inner.nodes, edges: inner.edges, sankeys: inner.sankeys }
    }
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.warnings).toEqual([
      `There were 2,200 Sankeys in this diagram, counting the diagrams inside its shapes, more than the 2,000 ${NAME.display} keeps in all; kept the first 2,000.`,
      `200 connectors in diagram "g${inside}" named a Sankey that this drawing does not keep; made them plain connectors.`,
    ])
    const kept = [read.doc, ...Object.values(read.doc.diagrams ?? {})].map((diagram) => sankeysOf(diagram).length)
    expect(kept).toEqual([...Array.from({ length: inside }, () => SANKEY_LIMITS.sankeys), 0])
  })
})

describe('an id of a file that every object has', () => {
  it('is no id of a Sankey: not as the key of a record, not as its id, not on a connector, not in its columns', () => {
    const file = budgetFile()
    const text = JSON.stringify(file)
      .replace('"fall":0}', '"fall":0,"columns":{"__proto__":1,"toString":2,"Rent":3}}')
      .replace('"sankeys":{', `"sankeys":{"__proto__":${JSON.stringify({ ...sankeyRecord('__proto__'), along: 4321 })},"constructor":${JSON.stringify(sankeyRecord('constructor'))},`)
      .replace('"sankey":"sk1"', '"sankey":"__proto__"')
    const read = parseDocument(text)
    expect(read.warnings).toEqual([
      'Connector "e-Salary-Budget": "sankey" was "__proto__", not the id of a Sankey; ignored.',
      'Ignored the unsafe key "__proto__" in "sankeys".',
      'Ignored the unsafe key "constructor" in "sankeys".',
      'Sankey "sk1": 2 of its "columns" named a shape that is no bar of it; left out.',
    ])
    expect(only(read.doc)).toEqual({ ...sankeyRecord(), columns: { Rent: 3 } })
    expect(({} as Raw).along).toBeUndefined()
    expect(Object.keys(Object.prototype)).toEqual([])
  })

  it('a record that says another id than its key keeps its key', () => {
    const file = budgetFile()
    file.sankeys.sk1.id = 'sk7'
    const read = parseDocument(file)
    expect(read.warnings).toEqual(['Sankey "sk1": its "id" said "sk7"; kept "sk1".'])
    expect(only(read.doc).id).toBe('sk1')
  })
})

describe('what the Sankeys of a file cost to read', () => {
  /** The most fields of one band that the rules read: 15 as they stand, with room for a rule more. */
  const READS_A_BAND = 20

  /** A document of so many Sankeys, each a ring of so many bands and as many shapes. */
  function rings(sankeys: number, bands: number): ArchDocument {
    const doc = createDocument('Rings')
    for (let at = 1; at <= sankeys; at++) {
      withSankeyOf(doc, Array.from({ length: bands }, (_, link): Link => [`s${at}-${link}`, `s${at}-${(link + 1) % bands}`, link + 1]), `sk${at}`)
    }
    return doc
  }

  /** How many times the rules of a Sankey read a field of a connector of such a document. */
  function readsOfConnectors(doc: ArchDocument): number {
    let reads = 0
    const made = sankeysMadeTrue({ nodes: doc.nodes, edges: countingItems(doc.edges, () => reads++), sankeys: doc.sankeys }, SANKEY_LIMITS.sankeysOfDocument)
    expect(made.repairs).toEqual([])
    return reads
  }

  it('200 Sankeys of 100 bands each, 20,000 connectors, are read without a word', { timeout: 120_000 }, () => {
    expect(parseDocument(serializeDocument(rings(200, 100))).warnings).toEqual([])
  })

  it('the rules read a connector the same few times, however many Sankeys and bands a diagram has', () => {
    const [few, twice, long] = [rings(50, 20), rings(100, 20), rings(50, 40)].map(readsOfConnectors)
    expect(twice).toBe(2 * few)
    expect(long).toBe(2 * few)
    expect(few / (50 * 20)).toBeLessThanOrEqual(READS_A_BAND)
  })

  /** A document of so many Sankeys, each of so many bands from one column of shapes to a second: the fewest shapes that so many bands join. */
  function columns(sankeys: number, bands: number): ArchDocument {
    const doc = createDocument('Columns')
    const side = Math.ceil(Math.sqrt(bands))
    for (let at = 1; at <= sankeys; at++) {
      withSankeyOf(doc, Array.from({ length: bands }, (_, link): Link => [`s${at}-from${link % side}`, `s${at}-to${Math.floor(link / side)}`, link + 1]), `sk${at}`)
    }
    return doc
  }

  /** The file of such a document with a bend on every band, none the same: `asked` is told each time one is read. */
  function bentFile(sankeys: number, bands: number, asked: () => void = () => {}): FileByHand {
    const file = fileOf(columns(sankeys, bands))
    Object.values(file.edges).forEach((edge, at) => {
      const bow = at % 2 === 0 ? at + 1 : -at
      Object.defineProperty(edge, 'bow', { enumerable: true, get: () => (asked(), bow) })
    })
    return file
  }

  it('40,000 connectors, each a band with a bend, are read without a word and keep every bend', { timeout: 120_000 }, () => {
    const read = parseDocument(bentFile(20, 2_000))
    expect(read.warnings).toEqual([])
    expect(Object.values(read.doc.edges).filter((edge) => edge.bow !== undefined)).toHaveLength(40_000)
  })

  it('the reader asks a connector its bend once, however many connectors a file has', () => {
    const askedOf = (sankeys: number, bands: number): number => {
      let asked = 0
      expect(parseDocument(bentFile(sankeys, bands, () => asked++)).warnings).toEqual([])
      return asked
    }
    expect([askedOf(5, 20), askedOf(10, 20), askedOf(5, 40)]).toEqual([100, 200, 200])
  })

  itByTheClock('40,000 connectors, each a band with a bend, are read in under forty times what a tenth of them take', { timeout: 120_000 }, () => {
    const timeOf = (file: FileByHand, runs: number): number => quickestOf(runs, () => parseDocument(file), steadyMs)
    const tenth = timeOf(bentFile(2, 2_000), 5)
    const ofMost = timeOf(bentFile(20, 2_000), 2)
    expect(ofMost).toBeLessThan(Math.max(tenth, 1) * 40)
  })
})
