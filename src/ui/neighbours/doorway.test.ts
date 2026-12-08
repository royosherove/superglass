import { describe, expect, it } from 'vitest'
import type { Joined } from '../../model/neighbours'
import { loadSample } from '../../samples'
import { drawnRim } from '../../scene/inside/rimSource'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { registerInsideGraph } from '../inside/graphDoor'
import { shapeName } from '../wrap/words'
import { fromOutsideNow } from './doorway'
import { idOf, onTheStageOfAiFactory } from './testing/stage'

/*
 * What leads to a shape from outside the open diagram, on "AI software factory": "CI pipeline" holds "Inside
 * CI", one connector goes in at it (from "Source control") and two come out, and NO end of them names a shape
 * inside. The stage hands the runtime's graph in while it is mounted; here the test does.
 */

const s = () => useDoc.getState()
const short = (found: readonly Joined[]) => found.map((one) => `${one.end} of ${shapeName(one.other)}`)

/** Opens the diagram inside "CI pipeline"; `said`: a shape inside that the connector from "Source control" names as its way in. */
function insideCi(said?: string): void {
  s().setDocument(loadSample('ai-software-factory')!)
  const ci = idOf('CI pipeline')
  if (said !== undefined) {
    const { doc } = s()
    const inside = Object.values(doc.diagrams![doc.nodes[ci].explodesTo!].nodes).find((node) => shapeName(node) === said)!.id
    const into = Object.values(doc.edges).find((edge) => edge.target.nodeId === ci)!
    useDoc.setState({ doc: { ...doc, edges: { ...doc.edges, [into.id]: { ...into, target: { ...into.target, inside } } } } })
  }
  s().enterDiagram(ci)
}

onTheStageOfAiFactory()

describe('what leads to a shape from outside the open diagram', () => {
  it('names the shape outside at the shape the app sends arriving work to, where the connector’s end names none', () => {
    insideCi()

    expect(short(fromOutsideNow(s().doc, idOf('PR event')))).toEqual(['target of Source control'])
  })

  it('names none at a shape the app sends nothing to; at a shape where work ends, the leaving hand-off that names no shape (the app’s choice)', () => {
    insideCi()

    expect(fromOutsideNow(s().doc, idOf('Lint'))).toEqual([])
    expect(short(fromOutsideNow(s().doc, idOf('Ready for review')))).toEqual(['source of Unit tests'])
  })

  it('goes by what the connector’s end names where it names a shape: the app chooses nothing then', () => {
    insideCi('Lint')

    expect(short(fromOutsideNow(s().doc, idOf('Lint')))).toEqual(['target of Source control'])
    expect(fromOutsideNow(s().doc, idOf('PR event'))).toEqual([])
  })

  it('answers in the rim’s order, the order a person sees the arrows in, whichever way the document keeps the connectors', () => {
    insideCi()
    const pr = idOf('PR event')
    const { doc } = s()
    const frame = doc.trail![0]
    const atTheDoor = Object.values(frame.edges).filter((edge) => edge.source.nodeId === frame.viaNodeId || edge.target.nodeId === frame.viaNodeId)
    // Every connector at the door says "PR event" at its end there.
    const said = atTheDoor.map((edge) => (edge.target.nodeId === frame.viaNodeId ? { ...edge, target: { ...edge.target, inside: pr } } : { ...edge, source: { ...edge.source, inside: pr } }))
    const others = Object.values(frame.edges).filter((edge) => !atTheDoor.includes(edge))

    const found = [said, [...said].reverse()].map((kept) => {
      useDoc.setState({ doc: { ...doc, trail: [{ ...frame, edges: Object.fromEntries([...kept, ...others].map((edge) => [edge.id, edge])) }] } })
      const rim = drawnRim(s().doc, true, useUI.getState().activeLayerId).map((arrow) => arrow.edgeId)
      return { rim, ways: fromOutsideNow(s().doc, pr).map((way) => way.connector.id) }
    })

    expect(said.length).toBeGreaterThan(1)
    for (const { rim, ways } of found) expect(ways).toEqual(rim)
    expect(found[1].ways).toEqual(found[0].ways)
  })

  it('names the shape the drawing’s own connectors choose where nobody hands the runtime’s graph in', () => {
    registerInsideGraph(null)
    insideCi()

    expect(short(fromOutsideNow(s().doc, idOf('PR event')))).toEqual(['target of Source control'])
  })

  it('names nothing at the root', () => {
    s().setDocument(loadSample('ai-software-factory')!)

    expect(fromOutsideNow(s().doc, idOf('CI pipeline'))).toEqual([])
  })
})
