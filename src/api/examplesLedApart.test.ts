import { describe, expect, it } from 'vitest'
import { docAsOf, phasesOf } from '../model/phases'
import type { ArchDocument } from '../model/types'
import { exampleDocument, examples } from '../samples/list'
import { checkReport } from './check'
import { checkSteps } from './checkBound'

/**
 * The connectors of every example that comes with the app are drawn as the check asks of any drawing: none comes onto
 * the line of another under its words, and none arrives where another leaves (./arrowsJoined.ts). In every diagram of
 * the example, with all its phases at once and as of each of them.
 */

/** The examples in which two connectors meet so with all phases at once, each with why they stay. As of each phase they are held as the others are. */
const LEFT: Readonly<Record<string, string>> = {
  'ticket-in-three-phases': 'Build to Review is gone from the second phase on and Review to Deploy pipeline comes in with the third: no phase has both.',
}

/** The notes that name two connectors which are taken for one, whatever the size of the drawing. */
const meetings = (doc: ArchDocument): string[] =>
  (checkReport(doc, {}, checkSteps(Infinity), { reading: checkSteps(Infinity) }).notes ?? []).filter(({ kind }) => kind === 'joined-in-words' || kind === 'joined-at-end').map(({ message }) => message)

describe('no two connectors of an example are taken for one', () => {
  it.each(examples())('$id', (example) => {
    const doc = exampleDocument(example)
    if (!(example.id in LEFT)) expect(meetings(doc)).toEqual([])
    for (const { id, name } of phasesOf(doc)) expect(meetings(docAsOf(doc, id)), `as of ${name}`).toEqual([])
  })

  it.each(Object.entries(LEFT))('%s is left as it is, and still needs to be: %s', (id) => {
    expect(meetings(exampleDocument(examples().find((example) => example.id === id)!))).not.toEqual([])
  })
})
