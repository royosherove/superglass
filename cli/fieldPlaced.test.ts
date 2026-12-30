import { describe, expect, it } from 'vitest'
import { applyOps } from '../src/api'
import { OPS } from './vocabulary'
import { drawingFor, WORKSPACE } from './vocabularyTestkit'

/** What a batch of one operation is refused with; '' where it is taken. */
function refusalOf(operation: Record<string, unknown> & { op: string }): string {
  try {
    applyOps(drawingFor(operation.op as (typeof OPS)[number]['op']), [operation], WORKSPACE)
    return ''
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** The fields that a refusal lists. */
const listed = (message: string): string[] => [...(/Fields here: (.*)\.$/.exec(message)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((match) => match[1])

/** Every object that an operation takes, with the fields that it reads there: as the operation itself says them. */
const OBJECTS = OPS.flatMap((doc) =>
  doc.fields.flatMap((key) => {
    const said = refusalOf({ ...doc.example, op: doc.op, [key]: { zzProbe: 1 } })
    return said.includes(`unknown field "${key}.zzProbe"`) ? [{ doc, key, fields: listed(said) }] : []
  }),
)

describe('a field that stands beside the object that takes it', () => {
  it('walks the objects of the operations', () => {
    expect(OBJECTS.map(({ doc, key }) => `${doc.op}.${key}`)).toEqual(expect.arrayContaining(['addShape.style', 'addShape.factory', 'addShape.flow', 'addShape.size', 'connect.style', 'setFactory.office', 'layout.spacing', 'setScenario.clock', 'setSettings.sim', 'updateWhere.set']))
  })

  it.each(OBJECTS.map((entry) => [`${entry.doc.op}: ${entry.key}`, entry] as const))('%s: each of its fields at the top is told its place first', (_name, { doc, fields }) => {
    const missed = fields.filter((field) => {
      if (doc.fields.includes(field) || field === 'op' || field === 'diagram') return false
      const said = refusalOf({ ...doc.example, op: doc.op, [field]: 1 })
      // A word that has a sentence of its own says that one. Where a neighbour has such a field too and takes the 1, that one is named.
      return !said.includes(`unknown field "${field}". Did you mean "`) ? !/unknown field "[^"]+"\. (?!Did|Fields)/.test(said) : !new RegExp(`Did you mean "[^?]*\\.${field}"`).test(said)
    })
    expect(missed).toEqual([])
  })
})
