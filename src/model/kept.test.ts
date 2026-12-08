import { describe, expect, it } from 'vitest'
import { isShapeId } from '../packs/shape'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, CONCEPTS, createDocument, createNode } from './defaults'
import { DEFAULT_NODE_FACTORY, resolveNodeFactory } from './factory'
import type { NodeFactory } from './types'

/**
 * The id of every shape the app ships, in the order the catalogue holds them, kept as a file: the shapes of the
 * Library, then the services of AWS, then their parts. A saved drawing names a shape by its id, and the Library,
 * the list after "/" and an agent's catalogue show the shapes in this order, so neither may change because a
 * shape is read from a file of a pack and no longer written in the code.
 *
 * A change that adds a shape changes the list on purpose, by the one command `RENEW` names.
 */
const RENEW = 'npx vitest run src/model/kept.test.ts -u'
const CHANGED = `The shapes' ids or their order changed. If a shape was added on purpose, write the kept list anew with "${RENEW}" and read the difference before you commit it.`

const shapes = [...CONCEPTS, ...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS]
const ids = shapes.map((concept) => concept.id)

describe("the kept list of every shape's id", () => {
  it('holds each id at its place in the catalogue', async () => {
    await expect(`${ids.join('\n')}\n`, CHANGED).toMatchFileSnapshot('./kept/shape-ids.txt')
  })

  it('has no id twice', () => {
    expect(ids.filter((id, at) => ids.indexOf(id) !== at)).toEqual([])
  })

  it("has only ids that can be the name of a shape's file", () => {
    expect(ids.filter((id) => !isShapeId(id))).toEqual([])
  })
})

/**
 * How every shape the app ships runs before a person sets anything on it, kept as a file beside the ids. A run
 * reads these values from the model's tables and from the shapes' own files, so a row that moves from a table
 * into a file, or a file that is read in a new way, cannot change one of them unseen.
 *
 * The first line is the run of a shape that says nothing of its own. Each line after it is a shape's id and the
 * values in which a new shape of that id differs from the first line.
 */
const RUNS_CHANGED = `How a shape runs changed. If that was meant, write the kept answers anew with "${RENEW}" and read the difference before you commit it.`

const said = (value: unknown): string => JSON.stringify(value)

function differing(run: NodeFactory): Partial<NodeFactory> {
  return Object.fromEntries(Object.entries(run).filter(([field, value]) => said(value) !== said(DEFAULT_NODE_FACTORY[field as keyof NodeFactory])))
}

describe('the kept answer of how every shape runs', () => {
  it('holds what a new shape of each id does in a run', async () => {
    const doc = createDocument()
    const runs = ids.map((id) => `${id} ${said(differing(resolveNodeFactory(doc, createNode({ concept: id, layerId: 'layer' }))))}`)
    await expect(`${said(DEFAULT_NODE_FACTORY)}\n${runs.join('\n')}\n`, RUNS_CHANGED).toMatchFileSnapshot('./kept/shape-runs.txt')
  })
})

/**
 * Every field of every shape the app ships, kept as a file beside the ids: one line a shape, its id and a short
 * mark of its whole row. The mark is made of the row's fields by their names, whatever order they were written
 * in, so a shape that moves from the code into a file of a pack keeps its line exactly when it keeps every field.
 */
const ROWS_CHANGED = `A shape's own fields changed. If that was meant, write the kept marks anew with "${RENEW}" and read the difference before you commit it.`

/** A value with the properties of every object in it in the order of their names. */
function byName(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(byName)
  if (typeof value !== 'object' || value === null) return value
  const fields = value as Record<string, unknown>
  return Object.fromEntries(Object.keys(fields).sort().map((name) => [name, byName(fields[name])]))
}

/** A short mark of a text, the same on every machine: two sums of its characters, sixteen hexadecimal digits. */
function markOf(text: string): string {
  let one = 0x811c9dc5
  let two = 0x9e3779b9
  for (let at = 0; at < text.length; at += 1) {
    one = Math.imul(one ^ text.charCodeAt(at), 0x01000193)
    two = Math.imul(two ^ text.charCodeAt(at), 0x85ebca6b)
  }
  return [one, two].map((sum) => (sum >>> 0).toString(16).padStart(8, '0')).join('')
}

describe("the kept mark of every shape's fields", () => {
  it('holds each shape with every field it had', async () => {
    const rows = shapes.map((shape) => `${shape.id} ${markOf(said(byName(shape)))}`)
    await expect(`${rows.join('\n')}\n`, ROWS_CHANGED).toMatchFileSnapshot('./kept/shape-rows.txt')
  })
})
