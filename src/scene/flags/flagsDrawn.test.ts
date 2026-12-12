import { beforeEach, describe, expect, it } from 'vitest'
import { noted, withoutFlags } from '../../flags/flagRules'
import type { Flag, Run } from '../../flags/flagRules'
import { after, asRead, idOf, ticketLine } from '../../flags/testing'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { openAlong } from '../../remote/glide'
import { flagsIn } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { flagsDrawn } from './flagsDrawn'
import { MOST_FLAGS } from './flagStands'

/** Which shapes wear a flag in a drawing: the flags the page keeps, asked of the diagram that is open. */

const base = ticketLine()
const DRAWN = { exporting: false, diagramTransition: null } as const

/** The runs after somebody else changed the drawing from one version to the next. */
const outside = (before: ArchDocument, now: ArchDocument): readonly Run[] => noted([], before, now, 'mcp')
const names = (flags: readonly Flag[], doc: ArchDocument, ui: Parameters<typeof flagsDrawn>[2] = DRAWN): string[] => flagsDrawn(flags, doc, ui).map((node) => node.label)

beforeEach(() => {
  useUI.setState({ exporting: false, diagramTransition: null, shownNodeIds: null, focusLayerIds: [], ghostLayerIds: [] })
})

describe('the shapes that wear a flag', () => {
  it('are none while nobody else changed anything', () => {
    expect(flagsDrawn([], base, DRAWN)).toEqual([])
  })

  it('are the shapes that somebody else changed or added, in the order their changes came', () => {
    const now = after(base, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }, { op: 'addShape', kind: 'box', label: 'Deploy' }, { op: 'updateShape', shape: 'CI', position: { x: 900, z: 400 } }])
    const flags = flagsIn(outside(base, now))
    expect(names(flags, now)).toEqual(flags.map((flag) => flag.changed.name))
    expect(names(flags, now).sort()).toEqual(['CI', 'Deploy', 'Senior reviewer'])
  })

  it('are no connector, no layer, no step and nothing that was removed: those are counted and walked', () => {
    const now = after(base, [{ op: 'addShape', kind: 'box', label: 'Deploy' }, { op: 'connect', from: 'Merged', to: 'Deploy' }, { op: 'addLayer', name: 'People' }, { op: 'removeShape', shapes: ['Ticket'] }])
    const flags = flagsIn(outside(base, now))
    expect(flags.length).toBeGreaterThan(3)
    expect(names(flags, now)).toEqual(['Deploy'])
  })

  it('are only shapes that are drawn: none on a layer whose eye is shut, none that "show only" leaves out', () => {
    const now = after(base, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }, { op: 'updateShape', shape: 'CI', label: 'Checks' }])
    const flags = flagsIn(outside(base, now))
    expect(names(flags, { ...now, layers: now.layers.map((layer) => ({ ...layer, visible: false })) })).toEqual([])
    useUI.setState({ shownNodeIds: [idOf(now, 'Checks')] })
    expect(names(flags, now)).toEqual(['Checks'])
  })

  it('are none while a picture or a film is made, and none during the passage into or out of a diagram inside a shape', () => {
    const now = after(base, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }])
    const flags = flagsIn(outside(base, now))
    expect(names(flags, now, { exporting: true, diagramTransition: null })).toEqual([])
    for (const passage of ['entering', 'leaving'] as const) expect(names(flags, now, { exporting: false, diagramTransition: passage })).toEqual([])
    expect(names(flags, now)).toEqual(['Senior reviewer'])
  })

  it('include a shape of a diagram inside a shape once that diagram is open, and not before', () => {
    const wrapped = after(base, [{ op: 'createSubDiagram', shape: 'CI', name: 'Inside CI' }, { op: 'addShape', kind: 'box', label: 'Lint', diagram: 'g1' }])
    const now = after(wrapped, [{ op: 'updateShape', shape: 'Lint', diagram: 'g1', label: 'Linter' }])
    const flags = flagsIn(outside(wrapped, now))
    expect(names(flags, now)).toEqual([])
    expect(names(flags, openAlong(now, [idOf(now, 'CI')]))).toEqual(['Linter'])
  })

  it('are asked of the diagram that is open: a changed shape of another diagram wears none here, whatever its id', () => {
    const now = after(base, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }])
    const [flag] = flagsIn(outside(base, now))
    expect(names([{ ...flag, changed: { ...flag.changed, way: ['n_elsewhere'] } }], now)).toEqual([])
    expect(names([flag], now)).toEqual(['Senior reviewer'])
  })

  it('are the first sixty of seventy changed shapes, and the sixty-first once one of them is taken', () => {
    const before = createDocument('many')
    for (let at = 0; at < 70; at++) before.nodes[`n${at}`] = createNode({ id: `n${at}`, kind: 'box', label: `Shape ${at}`, x: at * 200, z: 0, layerId: before.layers[0].id })
    const now = asRead({ ...before, nodes: Object.fromEntries(Object.values(before.nodes).map((node) => [node.id, { ...node, label: `${node.label} again` }])) })
    const runs = outside(asRead(before), now)
    const flags = flagsIn(runs)
    expect(flags).toHaveLength(70)
    expect(flagsDrawn(flags, now, DRAWN).map((node) => node.id)).toEqual(flags.slice(0, MOST_FLAGS).map((flag) => flag.changed.id))
    const left = flagsIn(withoutFlags(runs, new Set([flags[0].key])))
    expect(flagsDrawn(left, now, DRAWN).map((node) => node.id)).toEqual(flags.slice(1, MOST_FLAGS + 1).map((flag) => flag.changed.id))
  })
})
