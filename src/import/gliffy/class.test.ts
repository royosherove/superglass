import { describe, expect, it } from 'vitest'
import { IMPORT_LIMITS } from '../limits'
import { file, opened, rowsOf } from './testing/file'

/** The rows of one part of a class as a file writes them: one text, a paragraph for each row. */
const part = (...rows: string[]): string => rows.map((row) => `<p style="text-align:center;">${row}</p>`).join('')

/** A tag, made from the code points of its brackets. */
const tag = (inside: string): string => `${String.fromCodePoint(60)}${inside}${String.fromCodePoint(62)}`

describe('a class of a Gliffy file', () => {
  it('is ONE box of its name, its three fields and its two methods, a line each', async () => {
    const order = rowsOf(1, 100, 100, [part('<b>Order</b>'), part('id:int', 'placed:date', 'total:money'), part('pay():void', 'cancel():void')])
    const { nodes, leftOut } = await opened(file([order]))
    expect(nodes.map(({ kind, label }) => [kind, label])).toEqual([['box', 'Order\nid:int\nplaced:date\ntotal:money\npay():void\ncancel():void']])
    expect(leftOut).toEqual([])
  })

  it('with no rows is one box of its name', async () => {
    const { nodes } = await opened(file([rowsOf(1, 0, 0, [part('<b>Order</b>')])]))
    expect(nodes.map(({ kind, label }) => [kind, label])).toEqual([['box', 'Order']])
  })

  it('that is an interface keeps its mark on a line over its name', async () => {
    const { nodes } = await opened(file([rowsOf(1, 0, 0, [part('&lt;&lt;interface&gt;&gt;', '<b>Payable</b>'), part('pay():void')])]))
    expect(nodes[0].label).toBe('<<interface>>\nPayable\npay():void')
  })

  it('has its rows cleaned of tags as every label is', async () => {
    const fields = part(`${tag('img src=x onerror=x')}id:int`, `${tag('b onclick=x')}total${tag('/b')}:money`)
    const { nodes } = await opened(file([rowsOf(1, 0, 0, [part('Order'), fields])]))
    expect(nodes[0].label).toBe('Order\nid:int\ntotal:money')
  })

  it('keeps a row of 5,000 letters whole: it is under what a diagram keeps of a label', async () => {
    const { nodes, leftOut } = await opened(file([rowsOf(1, 0, 0, [part('Order'), part('x'.repeat(5_000))])]))
    expect(nodes[0].label).toBe(`Order\n${'x'.repeat(5_000)}`)
    expect(leftOut).toEqual([])
  })

  it('has three rows of 5,000 letters cut at what a diagram keeps of a label, and the cut is counted', async () => {
    const long = 'x'.repeat(5_000)
    const { nodes, leftOut } = await opened(file([rowsOf(1, 0, 0, [part('Order'), part(long, long, long)])]))
    expect(nodes[0].label).toHaveLength(IMPORT_LIMITS.labelCharacters)
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })
})
