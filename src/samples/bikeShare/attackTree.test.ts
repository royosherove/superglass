import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { footprintBounds } from '../../model/geometry'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, NodeItem } from '../../model/types'
import { readTrees, TREE_ALL, TREE_ANY, TREE_STEP } from '../../threats/tree'
import type { TreesRead } from '../../threats/tree'
import { captionCrossings, obstructedConnectors, overlappingShapes, plannedRoute, slantedConnectors } from '../quality'
import { themesUnderTest } from '../testThemes'
import { attackTree } from './attackTree'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => attackTree(theme)

/** The tree as it is read from the top: each node that has nodes under it, with their names from west to east. */
const UNDER = [
  ['Ride without paying', ['Unlock with no account', 'Bill another rider', 'Make the ride free']],
  ['Unlock with no account', ['Force the lock', 'Replay an old unlock code']],
  ['Bill another rider', ['Learn their sign-in', 'Read the code on their phone']],
  ['Make the ride free', ['Fake dock says the bike is back', 'Change the price in the request']],
  ['Learn their sign-in', ['A fake sign-in message', 'Password used elsewhere']],
]

const NOTE = 'Both are needed since sign-in asks for a second step.'

const named = (drawing: ArchDocument, label: string): NodeItem => Object.values(drawing.nodes).find((node) => node.label === label)!
const ofKind = (drawing: ArchDocument, concept: string): string[] => Object.values(drawing.nodes).filter((node) => node.concept === concept).map((node) => node.label)
/** The reading of the drawing's attack trees: it is never refused here. */
const read = (drawing: ArchDocument): TreesRead => readTrees(drawing) as TreesRead
/** What the reading says stands under each node that has something under it, by names, in the order of the drawing. */
const underByName = (drawing: ArchDocument): Array<[string, string[]]> =>
  [...read(drawing).under].filter(([, ids]) => ids.length > 0).map(([id, ids]) => [drawing.nodes[id].label, ids.map((child) => drawing.nodes[child].label)])
/** The rows of the drawing from north to south: the names of each row from west to east. */
function rows(drawing: ArchDocument): string[][] {
  const nodes = Object.values(drawing.nodes).filter((node) => node.kind !== 'note')
  const norths = [...new Set(nodes.map((node) => node.position.z))].sort((a, b) => a - b)
  return norths.map((z) => nodes.filter((node) => node.position.z === z).sort((a, b) => a.position.x - b.position.x).map((node) => node.label))
}

describe('ride without paying: an attack tree', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe('Ride without paying: an attack tree')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('stands on four layers with five gates of which one is an AND node, seven steps, a note and eleven branches', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Ways to learn a sign-in', 'What each way needs', 'Ways to reach it', 'The goal'])
    expect(ofKind(drawing, TREE_ALL)).toEqual(['Bill another rider'])
    expect(ofKind(drawing, TREE_ANY)).toEqual(['Ride without paying', 'Unlock with no account', 'Make the ride free', 'Learn their sign-in'])
    expect(ofKind(drawing, TREE_STEP)).toHaveLength(7)
    expect(Object.values(drawing.nodes).filter((node) => node.kind === 'note').map((node) => node.label)).toEqual([NOTE])
    expect([Object.keys(drawing.nodes).length, Object.keys(drawing.edges).length]).toEqual([13, 11])
  })

  it('is read as one tree whose goal is to ride without paying: the AND node needs all under it, the OR nodes any, and six ways lead to the goal', () => {
    const drawing = doc()
    const trees = read(drawing)
    expect(trees.trees.map((tree) => [drawing.nodes[tree.goal].label, tree.nodes.length, tree.ways])).toEqual([['Ride without paying', 12, 6]])
    expect(underByName(drawing)).toEqual(UNDER)
    const reads = (how: string) => [...trees.reads].filter(([, as]) => as === how).map(([id]) => drawing.nodes[id].label).sort()
    expect(reads('all')).toEqual(ofKind(drawing, TREE_ALL).sort())
    expect(reads('any')).toEqual(ofKind(drawing, TREE_ANY).sort())
    expect(reads('step')).toEqual(ofKind(drawing, TREE_STEP).sort())
    expect([trees.stopped.size, trees.open.size, trees.attacks.size]).toEqual([0, 12, 0])
  })

  it('lays the tree in four rows from the goal down: one node, three, six and two', () => {
    expect(rows(doc())).toEqual([
      ['Ride without paying'],
      ['Unlock with no account', 'Bill another rider', 'Make the ride free'],
      ['Force the lock', 'Replay an old unlock code', 'Learn their sign-in', 'Read the code on their phone', 'Fake dock says the bike is back', 'Change the price in the request'],
      ['A fake sign-in message', 'Password used elsewhere'],
    ])
  })

  it('lays each row of the tree on a layer of its own, the goal on the highest and the note with the node it explains, so every branch goes down one layer', () => {
    const drawing = doc()
    const level = (node: NodeItem): number => drawing.layers.findIndex((layer) => layer.id === node.layerId)
    const fromTheTop = [...drawing.layers].reverse().map((layer) =>
      Object.values(drawing.nodes)
        .filter((node) => node.layerId === layer.id && node.kind !== 'note')
        .sort((a, b) => a.position.x - b.position.x)
        .map((node) => node.label),
    )
    expect(fromTheTop).toEqual(rows(drawing))
    expect(level(named(drawing, NOTE))).toBe(level(named(drawing, 'Bill another rider')))
    for (const branch of Object.values(drawing.edges)) expect(level(drawing.nodes[branch.target.nodeId])).toBe(level(drawing.nodes[branch.source.nodeId]) - 1)
  })

  it('keeps a view from the south and a little above, "Standing", for the 3D view: the layers stand one over the other', () => {
    const drawing = doc()
    expect(drawing.views.map((view) => view.name)).toEqual(['Standing'])
    const { position, target } = drawing.views[0].pose
    expect(position[1]).toBeGreaterThan(target[1])
    expect(position[2]).toBeGreaterThan(target[2])
  })

  it('stands each parent over the middle of its children, one row above them, and draws every node at one size', () => {
    const drawing = doc()
    for (const [parent, children] of UNDER) {
      const [over, under] = [named(drawing, parent as string), (children as string[]).map((child) => named(drawing, child))]
      const xs = under.map((node) => node.position.x)
      expect(over.position.x, parent as string).toBe((Math.min(...xs) + Math.max(...xs)) / 2)
      expect(new Set(under.map((node) => node.position.z - over.position.z)).size, parent as string).toBe(1)
      expect(under[0].position.z).toBeGreaterThan(over.position.z)
    }
    const sizes = Object.values(drawing.nodes).filter((node) => node.kind !== 'note').map((node) => `${node.size.width} by ${node.size.depth}`)
    expect([...new Set(sizes)]).toEqual(['150 by 90'])
  })

  it('draws each branch from the south side of the parent to the north side of the child', () => {
    const drawing = doc()
    const sides = Object.values(drawing.edges).map((edge) => `${edge.source.side} to ${edge.target.side}`)
    expect([...new Set(sides)]).toEqual(['s to n'])
  })

  it('stands the note beside the AND node, in its row and east of it', () => {
    const drawing = doc()
    const [note, and] = [named(drawing, NOTE), named(drawing, 'Bill another rider')]
    expect(note.position.z).toBe(and.position.z)
    expect(footprintBounds(note).minX).toBeGreaterThan(footprintBounds(and).maxX)
    expect(footprintBounds(note).maxX).toBeLessThan(footprintBounds(named(drawing, 'Make the ride free')).minX)
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('ride without paying: an attack tree, in the %s theme', (theme) => {
  it('leaves the check of a drawing nothing to say: nothing overlaps and no line runs through a shape', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('runs no branch through a node, through the note or through a name, and bends each branch at right angles', () => {
    const drawing = doc(theme)
    expect(Object.values(drawing.edges).every((edge) => plannedRoute(drawing, edge) !== null)).toBe(true)
    expect(obstructedConnectors(drawing)).toEqual([])
    expect(captionCrossings(drawing)).toEqual([])
    expect(slantedConnectors(drawing)).toEqual([])
    expect(overlappingShapes(drawing, { clearance: 40 })).toEqual([])
  })

  it('gives the branches of one parent one trunk and one bar: each leaves the middle of the south side and turns at one height', () => {
    const drawing = doc(theme)
    for (const [parent] of UNDER) {
      const over = named(drawing, parent as string)
      const routes = Object.values(drawing.edges).filter((edge) => edge.source.nodeId === over.id).map((edge) => plannedRoute(drawing, edge)!)
      expect(new Set(routes.map((route) => `${route[0].x} ${route[0].z}`)).size, parent as string).toBe(1)
      expect(new Set(routes.filter((route) => route.length > 2).map((route) => route[1].z)).size, parent as string).toBe(1)
    }
  })
})
