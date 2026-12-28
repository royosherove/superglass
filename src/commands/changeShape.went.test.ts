// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { accountZoneConcepts } from '../model/accountId'
import { createNode } from '../model/defaults'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import { JPEG, PNG } from '../model/testing/pictures'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { changedToast } from '../ui/turnInto/words'
import { changeShapes } from './changeShape'
import { registerAllCommands } from './defs'
import { node, resetApp, sampleDocument, select, toasts } from './defs/testkit'
import { pressPhase } from './phaseShownTestkit'
import { shortcutLabel } from './registry'

const ID = '123456789012'

/** The commands' small document with an account zone "Ledger" that says an id and a sticky note "Memo" that is a document. */
function withZoneAndNote(doc: ArchDocument = sampleDocument()): ArchDocument {
  const layerId = doc.layers[0].id
  doc.nodes.ledger = { ...createNode({ concept: accountZoneConcepts()[0], layerId }), id: 'ledger', label: 'Ledger', accountId: ID }
  doc.nodes.memo = { ...createNode({ kind: 'note', layerId }), id: 'memo', label: 'Memo', labelAs: 'markdown' }
  return doc
}

beforeAll(() => registerAllCommands())
beforeEach(() => void resetApp(withZoneAndNote()))

describe('a shape that is changed into another kind by hand', () => {
  it.each(['list', 'command'] as const)('loses the account id that only an account zone has, the message of the %s says so, and one Undo brings it back', (door) => {
    select(['ledger'])
    const before = useDoc.getState().past.length
    changeShapes({ kind: 'box' }, 'Box', door)
    expect([node('ledger').kind, 'accountId' in node('ledger')]).toEqual(['box', false])
    expect(toasts()).toEqual([changedToast(['Ledger'], 'Box', shortcutLabel('edit.undo'), { how: 'everyPhase' }, { accountIds: [ID], documents: 0, pictures: 0 })])
    expect(toasts()[0]).toContain(`The account id ${ID} is not kept: only an account zone has one.`)
    expect(useDoc.getState().past.length).toBe(before + 1)
    useDoc.getState().undo()
    expect(node('ledger')).toMatchObject({ kind: 'zone', accountId: ID })
  })

  it('loses the word that makes a sticky note a document, with the zone in one act and one message, and one Undo brings both back', () => {
    select(['ledger', 'memo'])
    changeShapes({ kind: 'box' }, 'Box', 'list')
    expect(['accountId' in node('ledger'), 'labelAs' in node('memo')]).toEqual([false, false])
    expect(toasts()).toEqual([changedToast(['Ledger', 'Memo'], 'Box', shortcutLabel('edit.undo'), { how: 'everyPhase' }, { accountIds: [ID], documents: 1, pictures: 0 })])
    useDoc.getState().undo()
    expect([node('ledger').accountId, node('memo').labelAs]).toEqual([ID, 'markdown'])
  })

  it.each(['list', 'command'] as const)('loses the pictures of a sticky note with its word at once, the message of the %s counts those that were there, and one Undo brings them back', (door) => {
    useDoc.getState().updateNode('memo', { pictures: [PNG, '', JPEG] })
    select(['memo'])
    const before = useDoc.getState().past.length
    changeShapes({ kind: 'box' }, 'Box', door)
    expect([node('memo').kind, 'labelAs' in node('memo'), 'pictures' in node('memo')]).toEqual(['box', false, false])
    expect(toasts()).toEqual([changedToast(['Memo'], 'Box', shortcutLabel('edit.undo'), { how: 'everyPhase' }, { accountIds: [], documents: 1, pictures: 2 })])
    expect(toasts()[0]).toContain('Its words are plain text now, and its 2 pictures are gone.')
    expect(useDoc.getState().past.length).toBe(before + 1)
    useDoc.getState().undo()
    expect(node('memo')).toMatchObject({ kind: 'note', labelAs: 'markdown', pictures: [PNG, '', JPEG] })
  })

  it('keeps its id where it becomes the other account zone, and a command run by itself then says nothing', () => {
    select(['ledger'])
    changeShapes({ concept: accountZoneConcepts()[1] }, 'AWS account', 'command')
    expect([node('ledger').accountId, toasts()]).toEqual([ID, []])
  })

  it('asks the shape of the file: a note that a later phase alone draws as a box stays a document, and a zone, which is one in every phase, loses its id', () => {
    resetApp(withZoneAndNote(phasesFixture()))
    useDoc.getState().setPhaseForNew(FIXTURE_PHASES.pilot)
    select(['memo'])
    changeShapes({ kind: 'box' }, 'Box', 'list')
    expect(node('memo')).toMatchObject({ kind: 'note', labelAs: 'markdown', later: [{ from: FIXTURE_PHASES.pilot, kind: 'box' }] })
    expect(toasts()[0]).not.toContain('plain text')
    select(['ledger'])
    changeShapes({ kind: 'box' }, 'Box', 'list')
    expect([node('ledger').kind, 'accountId' in node('ledger'), 'later' in node('ledger')]).toEqual(['box', false, false])
    expect(toasts()[1]).toContain(`The account id ${ID} is not kept: only an account zone has one.`)
    useDoc.getState().setPhaseForNew(null)
  })

  it.each(['list', 'command'] as const)('says what the name is where the phase in hand gave one with the old kind, and one Undo brings it back: the %s', (door) => {
    const doc = phasesFixture()
    const gave = { from: FIXTURE_PHASES.pilot, concept: 'queue', label: 'Inner two', size: { width: 333 } }
    const [first, second] = Object.values(doc.nodes).filter((shape) => shape.phase === undefined && shape.kind !== 'zone')
    first.later = [gave]
    second.later = [{ ...gave, label: 'Other' }]
    resetApp(doc)
    pressPhase(FIXTURE_PHASES.pilot)
    const key = shortcutLabel('edit.undo')
    select([first.id])
    changeShapes({ concept: 'database' }, 'Database', door)
    expect(toasts()).toEqual([changedToast(['Inner two'], 'Database', key, { how: 'fromPhaseOn', phase: 'Pilot' }, undefined, { now: first.label, names: 1, sizes: 1 })])
    expect(toasts()[0]).toContain(` It is called ${first.label} now, and the size this phase gave it is gone. `)
    useDoc.getState().undo()
    expect(node(first.id).later).toEqual([gave])
    select([first.id, second.id])
    changeShapes({ concept: 'database' }, 'Database', door)
    expect(toasts()[1]).toContain(' The 2 names and 2 sizes this phase gave them are gone. ')
    pressPhase(null)
  })
})
