import { afterEach, describe, expect, it, vi } from 'vitest'
import { labelOf } from '../../drawio/label'
import { IMPORT_LIMITS } from '../limits'
import { GLIFFY_LIMITS } from './limits'
import { box, file, line, opened, refused, rowsOf, text } from './testing/file'

vi.mock('../../drawio/label', async (original) => {
  const real = await original<typeof import('../../drawio/label')>()
  return { ...real, labelOf: vi.fn(real.labelOf) }
})

const cleaned = vi.mocked(labelOf)

afterEach(() => cleaned.mockClear())

/** The longest text that the cleaner of labels was handed. */
const longest = (): number => Math.max(0, ...cleaned.mock.calls.map(([value]) => value.length))

describe('the labels of a Gliffy file', () => {
  it('are cut before they are cleaned: of a label of 2 MB the cleaner is handed 65,536 characters, and the cut is counted', async () => {
    const { nodes, leftOut } = await opened(file([box(1, 0, 0, `<b>${'word '.repeat(400_000)}</b>`)]))
    expect(longest()).toBe(GLIFFY_LIMITS.labelRead)
    expect(nodes[0].label.length).toBeLessThanOrEqual(IMPORT_LIMITS.labelCharacters)
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('are cleaned as HTML, and a label that is no text is no label', async () => {
    const { nodes } = await opened(file([box(1, 0, 0, 'a &amp; b'), { ...box(2, 300, 0), children: [{ graphic: { type: 'Text', Text: { html: ['<b>list</b>'] } } }] }]))
    expect(nodes.map((node) => node.label)).toEqual(['a & b', ''])
    expect(cleaned.mock.calls.every(([, html]) => html)).toBe(true)
  })

  it('are not cleaned once a box of rows has the characters that a diagram keeps: 4,000 rows ask the cleaner a few hundred times', async () => {
    await opened(file([rowsOf(1, 0, 0, Array.from({ length: 4_000 }, () => 'a row of forty characters, more or less..'))]))
    expect(cleaned.mock.calls.length).toBeLessThan(400)
  })

  it('are not cleaned past the most shapes that are opened: a file of 5,000 shapes is refused with its count after 1,000 labels', async () => {
    const boxes = Array.from({ length: 5_000 }, (_, at) => box(at + 1, 0, 0, 'Step'))
    expect(await refused(file(boxes))).toEqual({ kind: 'tooMany', shapes: 5_000, connectors: 0, most: IMPORT_LIMITS.ofEach })
    expect(cleaned.mock.calls.length).toBeLessThanOrEqual(IMPORT_LIMITS.ofEach)
  })

  it('are not cleaned past the most lines that are opened: a file of 5,000 lines is refused with its count after 1,000 labels', async () => {
    const lines = Array.from({ length: 5_000 }, (_, at) => line(at + 10, 1, 2, { children: [text('then')] }))
    expect(await refused(file([box(1, 0, 0), box(2, 300, 0), ...lines]))).toEqual({ kind: 'tooMany', shapes: 2, connectors: 5_000, most: IMPORT_LIMITS.ofEach })
    expect(cleaned.mock.calls.length).toBeLessThanOrEqual(IMPORT_LIMITS.ofEach)
  })
})
