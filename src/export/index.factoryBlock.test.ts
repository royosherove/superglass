import { beforeEach, describe, expect, it } from 'vitest'
import { describeFactory } from '../api/factoryText'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { exportDiagram, exportText } from './index'

/*
 * The export "The factory" with its real writer, on a drawing whose words hold signs that a reader of Markdown
 * reads as more than letters: the file is one fenced block of plain text around what `describeFactory` says.
 * index.test.ts has the routing with the writer stood in for.
 */

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const ticks = (count: number): string => sign(96).repeat(count)
const LESS = sign(60)
const MORE = sign(62)

/** Words of a drawing that a reader of Markdown would read as markup, a link, a picture, an entity and a fence. */
const READ_AS_MORE = {
  element: `${LESS}img src=x onerror=mill()${MORE}`,
  link: '[the kiln book](https://example.com/kiln)',
  picture: '![a glaze chart](https://example.com/glaze.png)',
  entity: `${sign(38)}lt;b${sign(38)}gt;`,
  three: `${ticks(3)}text`,
  five: `a ${ticks(5)} b`,
}

/** A pottery whose labels, facts and kind of work hold those words. */
const POTTERY: unknown[] = [
  { op: 'setWorkKind', id: 'glazed-pot', name: `pot ${READ_AS_MORE.link}` },
  { op: 'addShape', concept: 'new-ticket', label: `Order ${READ_AS_MORE.element}` },
  { op: 'addShape', concept: 'reviewer', label: `Kiln ${READ_AS_MORE.five}`, factory: { facts: { glaze: READ_AS_MORE.picture, fence: READ_AS_MORE.three } } },
  { op: 'addShape', concept: 'pull-request', label: `Shelf ${READ_AS_MORE.entity}` },
  { op: 'connect', from: 'n1', to: 'n2', label: READ_AS_MORE.link, factory: { on: 'approved' } },
  { op: 'connect', from: 'n2', to: 'n3' },
]

describe('exportDiagram and exportText, the factory as a Markdown file', () => {
  let said: string

  beforeEach(() => {
    useUI.getState().setAppMode('factory')
    useUI.getState().setFactoryView('build')
    useDoc.getState().setDocument(applyOps(createDocument('Pottery'), POTTERY).doc)
    said = describeFactory(useDoc.getState().doc)
  })

  it('holds the words of the drawing as the factory as text says them', () => {
    for (const words of Object.values(READ_AS_MORE)) expect(said, words).toContain(words)
    expect(said.endsWith('\n')).toBe(true)
  })

  it('writes one block fenced by six backticks around the factory as text, to the letter', async () => {
    const file = `${ticks(6)}text\n${said}${ticks(6)}\n`
    expect(exportText('factory')).toBe(file)
    const { blob, filename } = await exportDiagram('md', { what: 'factory' })
    expect(await blob.text()).toBe(file)
    expect({ filename, type: blob.type }).toEqual({ filename: 'Pottery.md', type: 'text/markdown;charset=utf-8' })
  })

  it('writes the same file in the Basic interface', async () => {
    useUI.getState().setAppMode('basic')
    try {
      expect(await (await exportDiagram('md', { what: 'factory' })).blob.text()).toBe(`${ticks(6)}text\n${said}${ticks(6)}\n`)
    } finally {
      useUI.getState().setAppMode('factory')
    }
  })
})
