import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mcpSession } from './testing/mcpSession'
import type { McpSession } from './testing/mcpSession'

/**
 * What a tool answers to a batch of more than 200 operations: the counts by kind, the ids that the app gave as ranges, every
 * warning with the number of its operation, and the tool that reads the rest, in 24,000 letters at the most.
 * A batch of up to 200 has a line for each operation, as before.
 */

const MOST = 24_000

let session: McpSession
beforeAll(async () => {
  session = await mcpSession('large-batch-')
})
afterAll(() => session.close())

const label = (at: number): string => `Loaf ${at}`
const shapes = (count: number, more: (at: number) => object = () => ({})) => Array.from({ length: count }, (_, at) => ({ op: 'addShape', kind: 'box', label: label(at), position: { x: (at % 60) * 240, z: Math.floor(at / 60) * 200 }, ...more(at) }))
const line = (count: number, id: (at: number) => string = label) => Array.from({ length: count }, (_, at) => ({ op: 'connect', from: id(at), to: id((at + 1) % count) }))
const linesOf = (text: string): string[] => text.split('\n')
const kept = (name: string, text: string): Promise<void> => (process.env.TOLD_OUT ? writeFile(path.join(process.env.TOLD_OUT, `${name}.txt`), text) : Promise.resolve())

async function made(name: string, args: object = {}): Promise<string> {
  const answer = await session.call('create_diagram', { name, ...args })
  expect(answer.isError ?? false, answer.text.slice(0, 400)).toBe(false)
  await kept(name, answer.text)
  return answer.text
}

async function applied(tool: string, args: Record<string, unknown>): Promise<string> {
  const answer = await session.call(tool, args)
  expect(answer.isError ?? false, answer.text.slice(0, 400)).toBe(false)
  await kept(`${tool}-${String(args.id ?? args.ids)}`, answer.text)
  return answer.text
}

describe('the answer to a large batch', () => {
  it('has the counts and the ranges of the new ids for 6,000 operations of create_diagram, and names get_diagram', async () => {
    const text = await made('Bakery', { ops: [...shapes(3000), ...line(3000)] })
    expect(text.length).toBeLessThan(1500)
    expect(text).toContain('6,000 operations, told in short:')
    expect(linesOf(text)).toContain('- addShape (3,000): made n1 to n3000, in the order of the batch')
    expect(linesOf(text)).toContain('- connect (3,000): made e1 to e3000, in the order of the batch')
    expect(text).toContain('"bakery" is now at revision 1: ')
    expect(text).toContain('get_diagram')
  })

  it('says of ids that the caller gave that they were given, and the others as ranges', async () => {
    const given = await made('Given', { ops: [...shapes(150, (at) => ({ id: `loaf-${at}` })), ...line(150, (at) => `loaf-${at}`)] })
    expect(linesOf(given)).toContain('- addShape (150): each with the id you gave it')
    expect(linesOf(given)).toContain('- connect (150): made e1 to e150, in the order of the batch')
    const some = await made('Some', { ops: shapes(201, (at) => (at === 100 ? { id: 'crust' } : {})) })
    expect(linesOf(some)).toContain('- addShape (201): 1 with the id you gave it; made n1 to n200, in the order of the batch')
  })

  it('answers up to 200 operations with a line for each', async () => {
    const text = await made('Whole', { ops: shapes(200) })
    expect(linesOf(text).filter((one) => /^\d+\. added shape n\d+ at /.test(one))).toHaveLength(200)
    expect(text).not.toContain('told in short')
    expect(await applied('add_shapes', { id: 'whole', shapes: shapes(201).map(({ op: _op, ...shape }) => shape) })).toContain('- addShape (201): made n201 to n401, in the order of the batch')
    expect(await applied('connect_shapes', { id: 'whole', connections: Array.from({ length: 201 }, (_, at) => ({ from: `n${at + 1}`, to: `n${at + 2}` })) })).toContain('- connect (201): made e1 to e201, in the order of the batch')
  })

  it('keeps the line of an operation that is one of a few of its kind, by its number', async () => {
    const text = await made('Laid', { layers: ['Shop', 'Kitchen'], ops: [...shapes(250), { op: 'layout' }] })
    expect(linesOf(text).some((one) => /^251\. (arranged|left)/.test(one)), text).toBe(true)
  })

  it('says what went with removed shapes and layers, counted, with the ids as ranges', async () => {
    await made('Closed', { layers: ['Shop', 'Kitchen', 'Yard'], ops: [...shapes(300), ...line(300), { op: 'addShape', layer: 'Yard', kind: 'box', label: 'Oven', id: 'oven' }, { op: 'addShape', layer: 'Yard', kind: 'box', label: 'Bin', id: 'bin' }, { op: 'connect', from: 'oven', to: 'bin' }, { op: 'addLoop', home: 'bin', end: 'oven' }] })
    const remove = (from: number, count: number) => Array.from({ length: count }, (_, at) => ({ op: 'removeShape', shape: `n${from + at}` }))
    // The line of 300 is closed: 201 shapes beside one another end 202 connectors, e1 to e201 and the last.
    const tried = await applied('apply_ops', { id: 'closed', dryRun: true, ops: remove(1, 201) })
    expect(linesOf(tried)).toContain('- removeShape (201): with them went 202 connectors (e1 to e201, e300)')
    const text = await applied('apply_ops', { id: 'closed', ops: [...remove(1, 201), { op: 'removeLayer', layer: 'Yard' }] })
    expect(linesOf(text)).toContain('- removeShape (201): with them went 202 connectors (e1 to e201, e300)')
    expect(linesOf(text)).toContain('- removeLayer (1): with it went 101 shapes (bin, n202 to n300, oven), 99 connectors (e202 to e299, e301) and 1 loop (h1)')
  })

  it('says nothing of what went where nothing did, and cuts ranges that are many or long', async () => {
    await made('Alone', { ops: shapes(250) })
    const every = (step: number) => Array.from({ length: 250 }, (_, at) => at + 1).filter((at) => at % step !== 0)
    const alone = await applied('apply_ops', { id: 'alone', ops: every(6).map((at) => ({ op: 'removeShape', shape: `n${at}` })) })
    expect(linesOf(alone)).toContain('- removeShape (209)')
    await made('Apart', { ops: [...shapes(210), ...shapes(210, (at) => ({ id: `crumb-${at}` })), ...Array.from({ length: 210 }, (_, at) => ({ op: 'connect', from: `n${at + 1}`, to: `crumb-${at}`, id: `${'a'.repeat(30)}-${at}-to-crumb` }))] })
    const apart = await applied('apply_ops', { id: 'apart', ops: Array.from({ length: 210 }, (_, at) => ({ op: 'removeShape', shape: `n${at + 1}` })) })
    const said = linesOf(apart).find((one) => one.startsWith('- removeShape (210): with them went 210 connectors (')) ?? ''
    expect(said).toMatch(/-0-to-crumb, .* and \d+ more\)$/)
    expect(said.length).toBeLessThan(900)
  })

  it('says each warning with the number of its operation, and which operations the layers took', async () => {
    const text = await made('Alike', { layers: ['Shop', 'Counter', 'Kitchen'], ops: shapes(300, (at) => (at < 100 || at === 200 ? { factory: { facts: { explanation: 'Rises for an hour' } } } : {})) })
    const warned = linesOf(text).slice(linesOf(text).findIndex((one) => one.startsWith('Warnings, by operation')))
    expect(warned[0]).toBe('Warnings, by operation (ops[0] is the first; the first 3 make the layers of "layers"):')
    expect(warned[1]).toMatch(/^- ops\[3\] \(addShape\): .* The same goes for 100 more: ops\[4\], /)
  })

  it('holds 24,000 letters at the most where each operation has a warning of its own, and counts the others', async () => {
    await made('Twins', { ops: shapes(1000) })
    for (const text of [await applied('apply_ops', { id: 'twins', ops: shapes(1000) }), await applied('add_shapes', { id: 'twins', shapes: shapes(500).map(({ op: _op, ...shape }) => shape) })]) {
      expect(text.length).toBeLessThanOrEqual(MOST)
      expect(text.length).toBeGreaterThan(MOST - 1000)
      const shown = linesOf(text).filter((one) => /^- ops\[\d+\] \(addShape\): /.test(one)).length
      const left = Number(/^and ([\d,]+) more warnings\.$/m.exec(text)?.[1]?.replace(',', ''))
      expect([1000, 500]).toContain(shown + left)
      expect(text).toContain('"twins" is now at revision ')
    }
  })

  it('counts over several diagrams, whatever each of them was warned of', async () => {
    for (const name of ['North', 'South']) await made(name, { ops: shapes(1000) })
    const text = await applied('apply_ops', { ids: ['north', 'south'], ops: shapes(1000) })
    expect(text).toContain('Applied the batch to 2 of 2 diagrams')
    expect(text.length).toBeLessThanOrEqual(MOST)
  })

  it('tells a dry run in short, of a new diagram and of one that is there', async () => {
    const fresh = await applied('create_diagram', { name: 'Tried', dryRun: true, ops: shapes(400) })
    expect(fresh.startsWith('Dry run: nothing was made. ')).toBe(true)
    expect(linesOf(fresh)).toContain('- addShape (400): made n1 to n400, in the order of the batch')
    expect(fresh.length).toBeLessThan(1500)
    await made('There')
    const there = await applied('apply_ops', { id: 'there', dryRun: true, ops: shapes(400) })
    expect(there.startsWith('Dry run: nothing was changed. ')).toBe(true)
    expect(there.length).toBeLessThan(1500)
    expect(there).toContain('is still at revision 1.')
  })
})
