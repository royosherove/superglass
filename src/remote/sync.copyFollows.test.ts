// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps, createFromOps } from '../api/ops'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { aMoment, link, thingsSettle, workspace } from './testkit'

/** A tab on a drawing whose copy follows its original (server/copiesFollow.ts): the change comes as an agent's does. */

const bakery = (...more: unknown[]): ArchDocument => createFromOps('Bakery', [{ op: 'addShape', kind: 'box', id: 'oven', label: 'Oven' }, ...more]).doc
const originals = (doc: ArchDocument) => ({ originals: { itself: 'town', read: new Map([['bakery', { doc }]]), there: [] } })
const town = (): ArchDocument =>
  applyOps(createFromOps('Town', [{ op: 'addShape', kind: 'box', id: 'bread', label: 'Bread', position: { x: 0, z: 0 } }]).doc, [{ op: 'insertDiagram', from: 'bakery', shape: 'bread', live: true }], originals(bakery())).doc

/** The drawing as the tab opens it. */
let began: ArchDocument
const now = (): ArchDocument => useDoc.getState().doc
const inBread = ({ nodes, diagrams }: ArchDocument): string[] => Object.values(diagrams?.[nodes.bread.explodesTo!]?.nodes ?? {}).map(({ label }) => label).sort()
const toasts = (): string[] => useUI.getState().toasts.map(({ message }) => message)

/** The drawing once the bakery got a till and the copy followed. */
const followed = (doc: ArchDocument): ArchDocument => applyOps(doc, [{ op: 'updateFromOriginal' }], originals(bakery({ op: 'addShape', kind: 'box', id: 'till', label: 'Till' }))).doc

beforeEach(() => {
  began = town()
  vi.useFakeTimers()
  useUI.setState({ toasts: [] })
})

afterEach(() => {
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
  disconnectFromWorkspace()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a copy that follows its original, in a drawing that a tab shows', () => {
  it('says with what the drawing was updated, and one Undo takes it back', async () => {
    const server = workspace({ town: began })
    expect(await openWorkspaceDiagram('town')).toBe(true)
    server.change('town', followed(began), 'live')
    await aMoment()
    expect([inBread(now()), toasts()]).toEqual([['Oven', 'Till'], ['Updated with the original of a copy']])
    useDoc.getState().undo()
    await thingsSettle()
    expect([inBread(now()), inBread(server.holds('town')!), link()]).toEqual([['Oven'], ['Oven'], 'town saved'])
  })

  it('waits for a drag to end, and the drag stands with it, on the stage and in the file', async () => {
    const server = workspace({ town: began })
    expect(await openWorkspaceDiagram('town')).toBe(true)
    const store = useDoc.getState()
    store.begin()
    store.updateNode('bread', { position: { x: 300 } })
    server.change('town', followed(began), 'live')
    await aMoment()
    store.updateNode('bread', { position: { x: 600 } })
    expect([useDoc.getState().inGesture(), inBread(now())]).toEqual([true, ['Oven']])
    store.commit()
    await thingsSettle()
    for (const doc of [now(), server.holds('town')!]) expect([inBread(doc), doc.nodes.bread.position.x]).toEqual([['Oven', 'Till'], 600])
  })

  it('keeps a word that was typed and not saved yet', async () => {
    const server = workspace({ town: began })
    expect(await openWorkspaceDiagram('town')).toBe(true)
    useDoc.getState().updateNode('bread', { label: 'Rye bread' })
    server.change('town', followed(began), 'live')
    await thingsSettle()
    for (const doc of [now(), server.holds('town')!]) expect([inBread(doc), doc.nodes.bread.label]).toEqual([['Oven', 'Till'], 'Rye bread'])
  })
})
