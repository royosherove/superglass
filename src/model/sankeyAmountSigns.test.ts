import { describe, expect, it } from 'vitest'
import { LABEL_SIGNS } from '../import/labelSigns'
import { cleanText } from './line'
import { readAmount, readSankeyTable, writeSankeyTable } from './sankeyTable'
import type { AmountRead, SankeyTableRead } from './sankeyTable'

type Spelling = readonly [text: string, number: number]

/** Made spellings of an amount, each with how many of its units its sign, its money sign and its number take. */
const SPELLINGS: readonly Spelling[] = [
  ['1e3', 3],
  ['2E6', 3],
  ['4e+2', 4],
  ['3e-2', 4],
  ['5k', 1],
  ['5M', 1],
  ['2B', 1],
  ['1.5k', 3],
  ['2.5M', 3],
  ['0.5B', 3],
  ['40 TWh', 2],
  ['40TWh', 2],
  ['7.5 kg', 3],
  ['$45', 3],
  ['0x10', 1],
  ['0b101', 1],
  ['0o17', 1],
  ['12pm', 2],
  ['5th', 1],
  ['1e', 1],
  ['-5', 2],
]

const NO_NUMBER: AmountRead = { ok: false, fault: 'number' }
const TAB = '\t'

const codesOf = (runs: ReadonlyArray<readonly [first: number, last: number]>): number[] => runs.flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, at) => first + at))
const signsOf = (codes: readonly number[]): string[] => codes.map((code) => String.fromCodePoint(code))
const withSign = (text: string, sign: string, place: number): string => `${text.slice(0, place)}${sign}${text.slice(place)}`
const same = (one: unknown, other: unknown): boolean => JSON.stringify(one) === JSON.stringify(other)

const FIRST_HALF = 0xd800
const SECOND_HALF = 0xdc00
const A_TAG_LETTER = 0xe0041

/** Every sign of the lists that a label never or seldom keeps, and half of a pair alone. */
const SIGNS = signsOf([...codesOf(LABEL_SIGNS.gone), ...codesOf(LABEL_SIGNS.breaks), ...codesOf(LABEL_SIGNS.joiners), FIRST_HALF, SECOND_HALF])

/** Every unit that the cleaning of a text takes out, and one tag letter. */
const TAKEN_BY_THE_CLEANING = [...signsOf(Array.from({ length: 0x10000 }, (_, code) => code)).filter((unit) => cleanText(unit, 'label') === ''), String.fromCodePoint(A_TAG_LETTER)]

/**
 * What a cell reads with a sign that shows nothing at a place: no amount where the sign parts the number, and
 * the plain amount where it stands before the number, behind it or in the words behind it.
 */
function readWith([text, number]: Spelling, _sign: string, place: number): AmountRead {
  return place > 0 && place < number ? NO_NUMBER : readAmount(text)
}

/** How every reading of every spelling with every sign at every place went. */
function readings<Read>(signs: readonly string[], read: (cell: string) => Read, wanted: (spelling: Spelling, sign: string, place: number) => Read, valueOf: (read: Read) => number | undefined) {
  const counts = { readings: 0, noNumber: 0, anotherNumber: 0, otherwise: 0 }
  for (const spelling of SPELLINGS) {
    const plain = readAmount(spelling[0])
    for (const sign of signs) {
      for (let place = 0; place <= spelling[0].length; place += 1) {
        const got = read(withSign(spelling[0], sign, place))
        counts.readings += 1
        if (same(got, NO_NUMBER)) counts.noNumber += 1
        const value = valueOf(got)
        if (value !== undefined && !(plain.ok && plain.value === value)) counts.anotherNumber += 1
        else if (!same(got, wanted(spelling, sign, place))) counts.otherwise += 1
      }
    }
  }
  return counts
}

const valueRead = (read: AmountRead): number | undefined => (read.ok ? read.value : undefined)

const tableOf = (cell: string): string => ['sankey', 'Pond,Reed,7', `Reed,Marsh,${cell}`, 'Marsh,Heron,3'].join('\n')
const tableRead = (cell: string): SankeyTableRead => readSankeyTable(tableOf(cell))
const valueInTheTable = (read: SankeyTableRead): number | undefined => (read.ok ? read.rows.find((row) => row.from === 'Reed')?.value : undefined)

describe('an amount with a sign that shows nothing', () => {
  it('reads the made spellings plainly as a person reads them', () => {
    const plain = SPELLINGS.map(([text]) => readAmount(text)).map((read) => (read.ok ? read.value : read.fault))
    expect(plain).toEqual([1000, 2e6, 400, 0.03, 5000, 5e6, 2e9, 1500, 2.5e6, 5e8, 40, 40, 7.5, 45, 'number', 'number', 'number', 'number', 'number', 'number', 'below'])
  })

  it('reads the plain amount or none, never another number, for every sign of the list at every place', () => {
    expect(SIGNS).toHaveLength(33)
    expect(readings(SIGNS, readAmount, readWith, valueRead)).toEqual({ readings: 3201, noNumber: 1683, anotherNumber: 0, otherwise: 0 })
  })

  it('reads the same for every sign that the cleaning of a text takes out', () => {
    const counts = readings(TAKEN_BY_THE_CLEANING, readAmount, readWith, valueRead)
    expect({ anotherNumber: counts.anotherNumber, otherwise: counts.otherwise }).toEqual({ anotherNumber: 0, otherwise: 0 })
    expect(counts.readings).toBe(TAKEN_BY_THE_CLEANING.length * 97)
  })

  it('reads the plain row in a table, where the cleaning goes before the rows', () => {
    const counts = readings(TAKEN_BY_THE_CLEANING, tableRead, ([text]) => tableRead(text), valueInTheTable)
    expect({ anotherNumber: counts.anotherNumber, otherwise: counts.otherwise }).toEqual({ anotherNumber: 0, otherwise: 0 })
  })

  it('reads a separator of lines as the blank that a tab is', () => {
    const separators = signsOf(codesOf(LABEL_SIGNS.lineEnds))
    const counts = readings(separators, readAmount, ([text], _sign, place) => readAmount(withSign(text, TAB, place)), valueRead)
    expect(counts).toMatchObject({ readings: 194, otherwise: 0 })
  })

  it('takes no word for a unit that holds an end of a line', () => {
    const [carriageReturn, nextLine] = signsOf([0x0d, 0x85])
    expect(readAmount(`5 kW${carriageReturn}h`)).toEqual(NO_NUMBER)
    expect(readAmount(`5 kW${nextLine}h`)).toEqual(NO_NUMBER)
    expect(readAmount(`5 kWh${nextLine}`)).toEqual(NO_NUMBER)
  })

  it('keeps the joiner and the break that the script of a unit needs, and takes them out of a Latin unit', () => {
    const [nonJoiner, joiner, breakOfNoWidth] = signsOf([0x200c, 0x200d, 0x200b])
    const kilowattHours = `${String.fromCodePoint(0x6a9, 0x6cc, 0x644, 0x648, 0x648, 0x627, 0x62a)}${nonJoiner}${String.fromCodePoint(0x633, 0x627, 0x639, 0x62a)}`
    const kilowatts = `${String.fromCodePoint(0xe01, 0xe34, 0xe42, 0xe25)}${breakOfNoWidth}${String.fromCodePoint(0xe27, 0xe31, 0xe15, 0xe15, 0xe4c)}`
    expect(readAmount(`12 ${kilowattHours}`)).toEqual({ ok: true, value: 12, unit: kilowattHours })
    expect(readAmount(`12 ${kilowatts}`)).toEqual({ ok: true, value: 12, unit: kilowatts })
    for (const sign of [nonJoiner, joiner, breakOfNoWidth]) expect(readAmount(`12 kW${sign}h`)).toEqual({ ok: true, value: 12, unit: 'kWh' })
  })

  it('writes the unit that reads back, and plain numbers where the unit holds a sign that would not', () => {
    const [nonJoiner, breakOfNoWidth] = signsOf([0x200c, 0x200b])
    const kilowattHours = `${String.fromCodePoint(0x6a9, 0x6cc, 0x644, 0x648, 0x648, 0x627, 0x62a)}${nonJoiner}${String.fromCodePoint(0x633, 0x627, 0x639, 0x62a)}`
    const rows = [{ from: 'Pond', to: 'Reed', value: 12 }]
    expect(writeSankeyTable(rows, kilowattHours)).toBe(`Pond\tReed\t12 ${kilowattHours}`)
    expect(readSankeyTable(`sankey\n${writeSankeyTable(rows, kilowattHours)}`)).toMatchObject({ ok: true, unit: kilowattHours })
    for (const sign of [nonJoiner, breakOfNoWidth]) expect(writeSankeyTable(rows, `kW${sign}h`)).toBe('Pond\tReed\t12')
  })
})

describe('a table with a sign that shows nothing in an amount', () => {
  const [breakOfNoWidth, softHyphen, turn] = signsOf([0x200b, 0xad, 0x202e])

  it('leaves the row out where the sign parts the number, and draws the rows beside it', () => {
    for (const cell of [`1e${breakOfNoWidth}3`, `2${turn}E6`, `1${softHyphen}5`, `1.${breakOfNoWidth}5 kg`]) {
      const read = tableRead(cell)
      expect(read).toMatchObject({ ok: true, leftOut: [{ line: 3, fault: 'number' }] })
      expect(read.ok && read.rows.map((row) => row.value)).toEqual([7, 3])
    }
  })

  it('is no table without the line that says Sankey, and names the line', () => {
    const rows = ['Pond,Reed,7', `Reed,Marsh,1e${breakOfNoWidth}3`, 'Marsh,Heron,3'].join('\n')
    expect(readSankeyTable(rows)).toEqual({ ok: false, why: 'row', line: 2, fault: 'number' })
  })

  it('draws what the clean table draws where every amount without a unit has a sign before it or behind it', () => {
    const rowsWith = (before: string, behind: string): string => ['sankey', `Pond,Reed,${before}7${behind}`, `Reed,Marsh,${before}1e3${behind}`, `Marsh,Heron,${before}3${behind}`].join('\n')
    const clean = readSankeyTable(rowsWith('', ''))
    expect(clean.ok && clean.rows.map((row) => row.value)).toEqual([7, 1000, 3])
    for (const sign of [breakOfNoWidth, softHyphen, turn]) {
      expect(readSankeyTable(rowsWith('', sign))).toEqual(clean)
      expect(readSankeyTable(rowsWith(sign, ''))).toEqual(clean)
    }
  })

  it('draws what the clean table draws where every row has a sign in its unit, behind it or before it', () => {
    const rowsWith = (unit: string): string => ['sankey', `Pond,Reed,7 ${unit}`, `Reed,Marsh,5k ${unit}`, `Marsh,Heron,3${unit}`].join('\n')
    const clean = readSankeyTable(rowsWith('TWh'))
    expect(clean).toMatchObject({ ok: true, unit: 'TWh' })
    for (const sign of [breakOfNoWidth, softHyphen, turn]) {
      for (const unit of [`T${sign}Wh`, `TWh${sign}`, `${sign}TWh`]) expect(readSankeyTable(rowsWith(unit))).toEqual(clean)
    }
  })
})
