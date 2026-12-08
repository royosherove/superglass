import { afterEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { useDoc } from '../../store/docStore'
import { lineNow } from './read'
import { takenWords } from './taken'
import { aRelation, between, onStage } from './testing/lines'

/**
 * When a connector is taken, in the words of the signs the stage draws on it: on the examples, with the shape
 * it leaves named; nothing where it wears no sign, and nothing where no work can travel it.
 */

const taken = (id: string): string => takenWords(lineNow(id)!)

afterEach(() => useDoc.setState({ doc: createDocument() }))

describe('when a connector is taken', () => {
  it('“failed” names the shape it leaves: “Taken when CI pipeline ends as failed.”', () => {
    onStage(ticketToPullRequest())

    expect(taken(between('CI pipeline', 'Coding agent').id)).toBe('Taken when CI pipeline ends as failed.')
  })

  it('nothing for a connector that wears no sign', () => {
    onStage(ticketToPullRequest())

    expect(taken(between('New ticket', 'Coding agent').id)).toBe('')
  })

  it('nothing for a relation', () => {
    onStage(agentPlatform())

    expect(taken(aRelation().id)).toBe('')
  })

  it('nothing in Basic, where a connector wears no sign', () => {
    onStage(ticketToPullRequest(), true)

    expect(taken(between('CI pipeline', 'Coding agent').id)).toBe('')
  })
})
