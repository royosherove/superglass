import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { findConcept } from '../api/conceptNamed'
import { isShapeId } from '../packs/shape'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, CONCEPTS, createDocument, createNode, SHIPPED_PACKS } from './defaults'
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

/**
 * The name of every shape and of every service of AWS, kept as a file beside the ids: one line a name, the name,
 * a tab and the shape's id. A script or an agent may write a shape's name in an operation, so a name that ships
 * keeps finding its shape. The kept lines are read first and each is held against the operations' own reader;
 * only then are the names that have no line yet added after them. So the command `RENEW` names adds lines and
 * changes none: a line that no longer holds stays red until the shape is put right, or the line goes by hand.
 *
 * AWS's parts have no line: a part is named by its service and its part, and one of them, read without its
 * colon, is a service ("AWS EC2: Auto Scaling").
 */
const NEW_NAMES = `New names: add their lines with "${RENEW}" and read the difference.`
const MAY_BE_WRITTEN = 'A script or an agent may have written that name'
const BY_HAND = "A line of src/model/kept/shape-names.txt is never changed: one is removed by hand only, and the commit message says why."

const named = [...CONCEPTS, ...AWS_CONCEPTS]

class Refused extends Error {}

/** The id of the shape that an operation takes a written id or name for; nothing where it refuses what was written. */
function found(written: string): string | undefined {
  try {
    return findConcept((message) => {
      throw new Refused(message)
    }, written).id
  } catch (refusal) {
    if (refusal instanceof Refused) return undefined
    throw refusal
  }
}

/** A name with the word of its shape's pack first, as a pack of one product or notation names a shape ("C4 database"). */
function withPackWord(id: string, name: string): string {
  const folder = SHIPPED_PACKS.find((pack) => pack.shapes.some((shape) => shape.id === id))?.id ?? 'AWS'
  const word = `${folder.charAt(0).toUpperCase()}${folder.slice(1)}`.replaceAll('-', ' ')
  return `${word} ${/^[A-Z][a-z]/.test(name) ? `${name.charAt(0).toLowerCase()}${name.slice(1)}` : name}`
}

/** The way out for a name that two shapes would have: the newer one says its pack. */
function packFirst(newer: string, name: string): string {
  return `give the newer shape its pack's word first ("${withPackWord(newer, name)}") and say the plain word as its "label"`
}

/**
 * Why a line does not hold, in one sentence with its way out: the name, written as it is, in small letters or in
 * capitals, does not find the line's shape. Nothing where it holds. A line is kept, or it is a name of today
 * that has no line yet.
 */
function nameFault(line: string, kept: boolean): string[] {
  const [name, id] = line.split('\t')
  for (const written of [name, name.toLowerCase(), name.toUpperCase()]) {
    const now = found(written)
    if (now === id) continue
    // What was written is itself an id: an operation reads an id before a name.
    if (now === written && kept) return [`"${written}" finds the new shape ${now}, and it was the name of ${id}: begin the new id with its pack's folder.`]
    if (now === written) return [`"${written}" is the id of an older shape, so "${name}" and "${written}" would find two shapes: put the pack's word first in the new name ("${withPackWord(id, name)}").`]
    if (!kept) return [`"${name}" finds ${now}, so it cannot be the name of the new shape ${id}. ${MAY_BE_WRITTEN}: ${packFirst(id, name)}.`]
    if (now === undefined) return [`"${name}" found ${id} and now finds no shape. ${MAY_BE_WRITTEN}: give the shape its name back. ${BY_HAND}`]
    return [`"${name}" found ${id} and now finds ${now}. ${MAY_BE_WRITTEN}: ${packFirst(now, name)}. ${BY_HAND}`]
  }
  return []
}

describe('what a kept name or id finds in an operation', () => {
  it('is the shape of its kept line for every name, as written, in small letters and in capitals; a new name adds a line and changes none', async () => {
    const kept = readFileSync(new URL('./kept/shape-names.txt', import.meta.url), 'utf8')
      .split('\n')
      .filter((line) => line !== '')
    const added = named.map((shape) => `${shape.name}\t${shape.id}`).filter((line) => !kept.includes(line))
    const faults = [...kept.flatMap((line) => nameFault(line, true)), ...added.flatMap((line) => nameFault(line, false))]
    if (faults.length > 0) expect.fail(faults.join('\n'))
    await expect(`${[...kept, ...added].join('\n')}\n`, NEW_NAMES).toMatchFileSnapshot('./kept/shape-names.txt')
  })

  it('is its own shape for every id', () => {
    expect(ids.filter((id) => found(id) !== id)).toEqual([])
  })
})
