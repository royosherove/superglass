import { describe, expect, it } from 'vitest'
import { homeLoopsCopied, loopsOfCopies } from './copy'
import { createDocument, createNode } from './defaults'
import { withManyHomeLoops } from './testing/homeLoops'

/**
 * What the loops of a duplicated layer cost, by a count and not by the clock: the layer's shapes are copied by
 * its own walk, then their loops are laid between the copies by the rule of copied loops.
 */

describe('what the loops of copies that stand already cost, by a count', () => {
  /** The record with a counter: `told` each time its loops are listed, which whoever walks or copies them does first. */
  const counted = <T extends object>(record: T, told: () => void): T => new Proxy(record, { ownKeys: (target) => (told(), Reflect.ownKeys(target)) })

  /** How often the loops of the diagram and the loops that are copied are listed where `shapes` shapes with `loops` loops among them have their copies. */
  function listings(shapes: number, loops: number): { diagram: number; copied: number; laid: number } {
    const doc = withManyHomeLoops(createDocument('Loft'), loops)
    for (let at = Object.keys(doc.nodes).length; at < shapes; at++) doc.nodes[`t${at}`] = createNode({ id: `t${at}`, layerId: doc.layers[0].id, x: at * 10, z: 900, label: `t${at}` })
    const seen = { diagram: 0, copied: 0 }
    doc.loops = counted(doc.loops!, () => seen.diagram++)
    const nodes = Object.values(doc.nodes)
    const homeLoops = counted(homeLoopsCopied(doc, nodes)!, () => seen.copied++)
    const copyOf = new Map(nodes.map((node) => [node.id, `c_${node.id}`]))
    for (const node of nodes) doc.nodes[`c_${node.id}`] = { ...node, id: `c_${node.id}` }
    let made = 0
    const laid = loopsOfCopies(doc, doc, { nodes, homeLoops }, copyOf, () => `hx${made++}`)
    return { ...seen, laid: laid.homeLoopIds?.length ?? 0 }
  }

  it('lists the loops of the diagram five times and the copied loops once, for 2 loops and for 1,000 among 500 shapes', () => {
    expect(listings(500, 1000)).toEqual({ diagram: 5, copied: 1, laid: 1000 })
    expect(listings(500, 2)).toEqual({ diagram: 5, copied: 1, laid: 2 })
  })
})
