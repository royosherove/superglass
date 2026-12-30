import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { MOST_ORIGINALS, MOST_THINGS_OF_ORIGINALS, namesOriginals, noSuchOriginal, originalId, readOriginals } from './originals'
import type { OriginalsReader } from './originals'

const into = (from: unknown, shape = 'Bread'): object => ({ op: 'insertDiagram', from, shape })

/** A workspace with these diagrams, and what was asked of it. */
function workspace(...ids: string[]): OriginalsReader & { asked: string[] } {
  const asked: string[] = []
  const has = new Map<string, ArchDocument>(ids.map((id) => [id, createDocument(id)]))
  return {
    asked,
    read: async (id) => {
      asked.push(id)
      const doc = has.get(id)
      return doc ? { doc } : null
    },
    list: async () => {
      asked.push('the list')
      return ids.map((id) => ({ id, name: `The ${id}` }))
    },
  }
}

describe('the originals of a batch', () => {
  it('are read once each, however many operations name them and by whichever name', async () => {
    const here = workspace('bakery', 'dairy')
    const ops = Array.from({ length: 25 }, (_, at) => into(['bakery', 'dairy', './bakery.superglass.json'][at % 3]))
    const originals = await readOriginals(ops, 'street', here)
    expect(here.asked).toEqual(['bakery', 'dairy'])
    expect([...originals!.read.keys()]).toEqual(['bakery', 'dairy'])
    expect(originals!.there).toEqual([])
  })

  it('are read by a number too, which means the diagram with that id', async () => {
    const here = workspace('2026')
    const originals = await readOriginals([into(2026), into(7)], 'street', here)
    expect(here.asked).toEqual(['2026', '7', 'the list'])
    const put = (from: unknown): ReturnType<typeof applyOps> => applyOps(createDocument('Street'), [{ op: 'addShape', kind: 'box', label: 'Bread' }, into(from)], { originals })
    expect(put(2026).results[1].say).toContain('Put a copy of "2026" (2026) inside "Bread" (n1) as g1')
    expect(() => put(7)).toThrow('"from" "7": the workspace has no diagram of that id. Its diagrams: "2026".')
    const update = workspace('2026')
    await readOriginals([{ op: 'updateFromOriginal', from: 2026 }], 'street', update)
    expect(update.asked).toEqual(['2026'])
  })

  it('ask nothing of the workspace where no operation names one', async () => {
    const here = workspace('bakery')
    for (const ops of [[], [{ op: 'addShape', from: 'bakery' }], [{ op: 'insertDiagram', document: {}, shape: 'Bread' }], 'none', [null, 3], [into('../bakery')], [into({ id: 7 })]]) expect(await readOriginals(ops, null, here), JSON.stringify(ops)).toBeUndefined()
    expect(here.asked).toEqual([])
    expect(namesOriginals([{ op: 'addShape' }])).toBe(false)
    expect(namesOriginals([{ op: 'addShape' }, into('bakery')])).toBe(true)
  })

  it('are listed only where one is not there; the drawing itself is never read', async () => {
    const here = workspace('bakery')
    await readOriginals([into('street')], 'street', here)
    expect(here.asked).toEqual([])
    const originals = await readOriginals([into('bakry'), into('bakery'), into('.hidden')], 'street', here)
    expect(here.asked).toEqual(['bakry', 'bakery', 'the list'])
    expect(noSuchOriginal('bakry', 'bakry', originals!)).toContain('Did you mean "bakery"?')
  })

  it('are so many different ones at the most, and past that nothing is read', async () => {
    const here = workspace()
    const ops = Array.from({ length: MOST_ORIGINALS + 1 }, (_, at) => into(`d${at}`))
    await expect(readOriginals(ops, null, here)).rejects.toThrow(`ops[${MOST_ORIGINALS}] (insertDiagram): one batch puts in copies of 1,000 different diagrams at the most.`)
    expect(here.asked).toEqual([])
  })

  it('hold so many shapes and connectors together at the most, one alone excepted, and past that the next is not read', async () => {
    const asked: string[] = []
    const shapes = Object.fromEntries(Array.from({ length: MOST_THINGS_OF_ORIGINALS / 2 }, (_, at) => [`n${at}`, {}]))
    const doc = { ...createDocument('Crowded'), nodes: shapes, diagrams: { g1: { ...createDocument('Inside'), nodes: { more: {} } } } } as unknown as ArchDocument
    const crowded: OriginalsReader = {
      read: async (id) => {
        asked.push(id)
        return { doc }
      },
      list: async () => [],
    }
    await expect(readOriginals([{ op: 'rename', name: 'Street' }, into('a'), into('b'), into('c')], null, crowded)).rejects.toThrow('ops[2] (insertDiagram): the diagrams that this batch puts in hold more than 250,000 shapes and connectors together. Send the operations from this one on as a batch of their own.')
    expect(asked).toEqual(['a', 'b'])
    const alone = { ...doc, nodes: { ...shapes, ...Object.fromEntries(Object.keys(shapes).map((id) => [`${id}b`, {}])) } } as unknown as ArchDocument
    expect((await readOriginals([into('a')], null, { ...crowded, read: async () => ({ doc: alone }) }))!.read.size).toBe(1)
  })

  it('are meant by an id or by a file of the folder, never by an address or by a path', () => {
    for (const from of ['bakery', 'bakery.superglass.json', './bakery.superglass.json', ' bakery ']) expect(originalId(from), from).toBe('bakery')
    for (const from of ['../bakery', '/srv/bakery', '~/bakery', 'https://example.com/a', 'HTTP://example.com/a', 'file:///srv/a', '', 'a'.repeat(400)]) expect(originalId(from), from).toBeNull()
  })
})
