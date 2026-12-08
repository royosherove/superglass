import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import { ticketToPr, toldTicketSteps } from '../factory/engine/testcases'
import { factoryDoc, scenario } from '../factory/engine/testkit'
import { leadCase } from '../factory/story/path'
import type { FactoryRun } from '../model/types'
import { pieceInHand } from './inHand'

/** The engine's told case "ticket to pull request", worked out for its lead alone or for everything it sends. */
function ticketRun(part: FactoryRun['part']): FactoryRun {
  const { shapes, connectors } = ticketToPr()
  return simulate(readFactory(factoryDoc(shapes, connectors)), scenario({ steps: [...toldTicketSteps] }), { part })
}

describe('the piece of work in hand', () => {
  it('is the piece a person follows, in a run of one piece and in a run of the load', () => {
    expect(pieceInHand(7, 'lead', ticketRun('lead'))).toBe(7)
    expect(pieceInHand(7, 'load', ticketRun('load'))).toBe(7)
  })

  it('is the followed piece when that is the first of the record, whose number is 0', () => {
    expect(pieceInHand(0, 'load', ticketRun('load'))).toBe(0)
  })

  it('is the followed piece while no run is on the stage yet', () => {
    expect(pieceInHand(3, 'load', null)).toBe(3)
  })

  it("is the scenario's own piece where the run is of one piece of work and none is followed", () => {
    const run = ticketRun('lead')
    expect(leadCase(run)).toBeGreaterThanOrEqual(0)
    expect(pieceInHand(null, 'lead', run)).toBe(leadCase(run))
  })

  it('is none in a run of the load with none followed', () => {
    expect(pieceInHand(null, 'load', ticketRun('load'))).toBeNull()
  })

  it('is none where no run is on the stage', () => {
    expect(pieceInHand(null, 'lead', null)).toBeNull()
  })

  it('is none where the run of one piece sent no work at all', () => {
    expect(pieceInHand(null, 'lead', { ...ticketRun('lead'), items: [] })).toBeNull()
  })
})
