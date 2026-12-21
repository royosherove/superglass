import { describe, expect, it } from 'vitest'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import { d2, drawing, labels } from './testing/d2'

describe('the rows of a table and the fields of a class of a D2 text, as lines of their box', () => {
  it('writes the rows in the order in which the file first names them, a row with no words as its name alone', async () => {
    const drawn = await drawing(d2('stock: { shape: sql_table; sku: text; bin; qty: int }', 'stock.aisle: int', 'stock.bin: ""'))
    expect(labels(drawn)).toEqual(['stock\nsku: text\nbin\nqty: int\naisle: int'])
    expect(drawn.leftOut).toEqual({})
  })

  it('writes one line for a row that is named twice in two letter cases, with its first spelling', async () => {
    expect(labels(await drawing(d2('stock: { shape: sql_table; Sku: text; qty: int; SKU: varchar }')))).toEqual(['stock\nSku: varchar\nqty: int'])
  })

  it('writes no line for a row that the file takes away', async () => {
    const drawn = await drawing(d2('stock: { shape: sql_table; sku: text; shelf: int }', 'stock.shelf: null'))
    expect(labels(drawn)).toEqual(['stock\nsku: text'])
    expect(drawn.leftOut).toEqual({ removed: 1 })
  })

  it('writes the key `label` of a row over the words after its colon, and a quoted name as it is written', async () => {
    expect(labels(await drawing(d2('stock: { shape: sql_table; sku: text { label: Stock code }; "unit price": money }')))).toEqual(['stock\nsku: Stock code\nunit price: money'])
  })

  it('writes the fields and the methods of a class with the marks that they begin with, and a dot after the colon as it stands', async () => {
    const drawn = await drawing(d2('Cart: {', '  shape: class', '  +items: list', '  -total: Money', '  \\#audit(): void', '  +add(item: shop.Item): void', '}'))
    expect(labels(drawn)).toEqual(['Cart\n+items: list\n-total: Money\n#audit(): void\n+add(item: shop.Item): void'])
    expect(drawn.leftOut).toEqual({})
  })

  it('writes the rows of a table under both spellings of its shape word, also where the word comes after the rows', async () => {
    expect(labels(await drawing(d2('a: { shape: sql_table; x: int }', 'b: { y: int; shape: sql-table }', 'c: { z: int }', 'c.shape: SQL_TABLE')))).toEqual(['a\nx: int', 'b\ny: int', 'c\nz: int'])
  })

  it('writes the rows of a table that stands in a container', async () => {
    const drawn = await drawing(d2('depot: { stock: { shape: sql_table; sku: text }; desk }'))
    expect(drawn.zones).toEqual([{ label: 'depot' }])
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'stock\nsku: text', zone: 0 }, { kind: 'box', label: 'desk', zone: 0 }])
  })

  it('writes a row that only a connection names as its name alone, and ends the connector on the table', async () => {
    const drawn = await drawing(d2('stock: { shape: sql_table; sku: text }', 'desk -> stock.bin'))
    expect(labels(drawn)).toEqual(['stock\nsku: text\nbin', 'desk'])
    expect(drawn.connectors).toMatchObject([{ from: { shape: 1 }, to: { shape: 0 } }])
  })

  it('writes no line for a key that holds keys of its own: it and the keys under it are counted as rows', async () => {
    const drawn = await drawing(d2('Loader: { shape: class; +open(fs.path): void; +close(): void; cache: { size: int } }'))
    expect(labels(drawn)).toEqual(['Loader\n+close(): void'])
    expect(drawn.leftOut).toEqual({ rows: 4 })
  })

  it('keeps a row whose map holds reserved words alone as a line', async () => {
    expect(labels(await drawing(d2('stock: { shape: sql_table; sku: text { constraint: primary_key; style.bold: true } }')))).toEqual(['stock\nsku: text'])
  })

  it('counts the rows past the last line that a box keeps, and nothing of a box that keeps them all', async () => {
    const most = PLANTUML_LIMITS.memberLines
    const rows = (count: number): string[] => Array.from({ length: count }, (_, nth) => `f${nth}: int`)
    const drawn = await drawing(d2(`full: { shape: class; ${rows(most).join('; ')} }`, `over: { shape: class; ${rows(most + 5).join('; ')} }`))
    expect(labels(drawn)).toEqual([['full', ...rows(most)].join('\n'), ['over', ...rows(most)].join('\n')])
    expect(drawn.leftOut).toEqual({ rows: 5 })
  })
})
