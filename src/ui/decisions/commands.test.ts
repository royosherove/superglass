import { beforeEach, describe, expect, it } from 'vitest'
import { addDecision } from '../../model/decisions'
import { about, drawing, fields } from '../../model/decisions.testkit'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { decidedAbout } from './card'
import { DECISIONS_ADD, DECISIONS_COPY, DECISIONS_OPEN, decisionCommands } from './commands'
import { useDecisionsAsked } from './store'

const command = (id: string) => decisionCommands().find((one) => one.id === id)!

describe('the commands of decisions', () => {
  beforeEach(() => {
    useDoc.getState().setDocument(drawing())
    useUI.getState().openDialog(null)
    useUI.getState().clearSelection()
  })

  it('are three, each with a plain title, no chord, and the words a person would type', () => {
    expect(decisionCommands().map((one) => [one.id, one.title, one.keys])).toEqual([
      [DECISIONS_ADD, 'Add a decision…', undefined],
      [DECISIONS_OPEN, 'Decisions…', undefined],
      [DECISIONS_COPY, 'Copy the decisions as text', undefined],
    ])
    for (const one of decisionCommands()) expect(one.keywords).toContain('ADR')
  })

  it('"Add a decision…" opens the dialog at a new record about the selected shapes and connectors', () => {
    useUI.getState().select({ nodeIds: ['a'], edgeIds: ['ab'] })
    void command(DECISIONS_ADD).run()
    expect(useUI.getState().dialog).toBe('decisions')
    expect(useDecisionsAsked.getState().asked).toEqual({ record: 'new', about: [{ node: 'a', name: 'Gateway' }, { edge: 'ab', name: 'calls' }] })
  })

  it('with nothing selected the new record is about the whole drawing', () => {
    void command(DECISIONS_ADD).run()
    expect(useDecisionsAsked.getState().asked).toEqual({ record: 'new', about: [] })
  })

  it('"Decisions…" opens the list', () => {
    void command(DECISIONS_OPEN).run()
    expect(useUI.getState().dialog).toBe('decisions')
    expect(useDecisionsAsked.getState().asked).toEqual({})
  })

  it('"Copy the decisions as text" waits for a decision, and says so', () => {
    expect(command(DECISIONS_COPY).enabled?.()).toBe(false)
    expect(command(DECISIONS_COPY).meta?.unavailable).toContain('no decision yet')
    useDoc.getState().apply((d) => void addDecision(d as ArchDocument, 'k1', fields('One')))
    expect(command(DECISIONS_COPY).enabled?.()).toBe(true)
  })
})

describe('the decisions a card says', () => {
  it('those that name the shape or the connector, the ones that stand first, then the replaced ones', () => {
    const doc = structuredClone(drawing())
    addDecision(doc, 'k1', fields('Old', { state: 'replaced', about: [about(doc, { node: 'a' })] }))
    addDecision(doc, 'k2', fields('New', { about: [about(doc, { node: 'a' }), about(doc, { edge: 'ab' })] }))
    addDecision(doc, 'k3', fields('Whole drawing'))
    expect(decidedAbout(doc, { node: 'a' }).map((record) => record.id)).toEqual(['k2', 'k1'])
    expect(decidedAbout(doc, { connector: 'ab' }).map((record) => record.id)).toEqual(['k2'])
    expect(decidedAbout(doc, { node: 'b' })).toEqual([])
    expect(decidedAbout(doc, { node: 'gone' })).toEqual([])
  })
})
