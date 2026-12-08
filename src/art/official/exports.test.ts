import { beforeEach, describe, expect, it } from 'vitest'
import { exportDiagram } from '../../export'
import { createDocument, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { officialArtReady, packArtwork } from '../registry'
import { OFFICIAL_ART_FAILED, setOfficialRestLoader } from './loader'
import { REST } from './rest'

/**
 * No export is made with a square that lacks its sign: a way out waits for the pictures that were asked for, and
 * stops with one sentence when they do not come. Here the chunk of the rest is a loader the test holds.
 */

function held() {
  const calls: { resolve: (texts: Readonly<Record<string, string>>) => void; reject: (error: Error) => void }[] = []
  const loader = () =>
    new Promise<Readonly<Record<string, string>>>((resolve, reject) => {
      calls.push({ resolve, reject })
    })
  return { calls, loader }
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

/** A diagram with one shape of the rest (AWS Braket) and one of the first set (AWS Bedrock). */
function open(): void {
  const doc = createDocument('Official')
  const layerId = doc.layers[0].id
  const braket = { ...createNode({ id: 'braket', layerId, kind: 'art' }), art: 'tiles/aws-braket', size: { width: 100, depth: 100, height: 20 } }
  const bedrock = createNode({ id: 'bedrock', layerId, concept: 'bedrock', theme: 'tiles' })
  useDoc.getState().setDocument({ ...doc, nodes: { braket, bedrock: { ...bedrock, position: { x: 200, z: 0 }, style: { ...bedrock.style, fill: '#ff9900' } } } })
}

const svgText = async () => (await exportDiagram('svg', { embedFont: false })).blob.text()

beforeEach(() => {
  open()
})

describe('an export while the pictures of the rest are on their way', () => {
  it('waits for them: the drawing has the sign, and AWS\'s colours whatever fill the shape was saved with', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    // The stage asks for the picture and is answered with the square.
    expect(packArtwork('tiles/aws-braket')!.elements).toHaveLength(1)
    let done = false
    const exported = svgText().then((text) => {
      done = true
      return text
    })
    await settle()
    expect(done).toBe(false)
    calls[0].resolve(REST)
    const svg = await exported
    // Both squares in AWS's colours, both signs in white; the orange a Bedrock was saved with is nowhere.
    expect(svg).toContain('fill="#ed7100"')
    expect(svg).toContain('fill="#01a88d"')
    expect(svg.match(/<path [^>]*fill="#ffffff"/g)?.length).toBeGreaterThanOrEqual(2)
    expect(svg).not.toContain('#ff9900')
  })

  it('a shape with a mark colour is exported in its two colours; the one beside it, saved with a fill alone, in AWS\'s', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    useDoc.getState().updateNodes(['braket'], { style: { fill: '#2563eb', markColor: '#141b2d' } })
    const exported = svgText()
    await settle()
    calls[0].resolve(REST)
    const svg = await exported
    // AWS Braket: a blue square with a navy sign. AWS Bedrock: AWS's teal and white, not the orange it was saved with.
    expect(svg).toContain('fill="#2563eb"')
    expect(svg.match(/<path [^>]*fill="#141b2d"/g)?.length).toBeGreaterThanOrEqual(1)
    expect(svg).toContain('fill="#01a88d"')
    expect(svg.match(/<path [^>]*fill="#ffffff"/g)?.length).toBeGreaterThanOrEqual(1)
    expect(svg).not.toContain('#ff9900')
    expect(svg).not.toContain('#ed7100')
  })

  it('waits for a picture nobody has asked for yet: a shape the stage has not drawn is drawn by the export all the same', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    // Nothing has looked the picture up: the diagram was opened this moment, or the shape is in a diagram inside
    // a shape that is not open, which the stage never draws and a deck does.
    let done = false
    const exported = svgText().then((text) => {
      done = true
      return text
    })
    await settle()
    expect(calls).toHaveLength(1)
    expect(done).toBe(false)
    calls[0].resolve(REST)
    const svg = await exported
    expect(svg).toContain('fill="#ed7100"')
    expect(svg.match(/<path [^>]*fill="#ffffff"/g)?.length).toBeGreaterThanOrEqual(2)
  })

  it('asks for the pictures of every diagram of the document, open or not, and for none where no shape names a picture that comes later', async () => {
    const first = held()
    setOfficialRestLoader(first.loader)
    const doc = useDoc.getState().doc
    const { braket, bedrock } = doc.nodes
    // AWS Bedrock (of the first set), the same concept in Classic (a plain shape), and a picture a person
    // brought in that happens to carry the name: nothing is fetched for any of them.
    const plain = createNode({ id: 'plain', layerId: doc.layers[0].id, concept: 'bedrock', theme: 'classic' })
    const brought = { ...braket, id: 'brought', artSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#123456"/></svg>' }
    const none = { ...doc, nodes: { bedrock, plain, brought } }
    await officialArtReady(none)
    await officialArtReady()
    expect(first.calls).toHaveLength(0)

    // AWS Braket in a diagram inside a shape that is not open: the stage never draws it, a deck does.
    const inside = { ...none, diagrams: { g1: { id: 'g1', name: 'Inside', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: { braket }, edges: {}, views: [] } } }
    let ready = false
    const waiting = officialArtReady(inside).then(() => {
      ready = true
    })
    await settle()
    expect(first.calls).toHaveLength(1)
    expect(ready).toBe(false)
    first.calls[0].resolve(REST)
    await waiting
    expect(packArtwork('tiles/aws-braket')!.elements).toHaveLength(2)

    // And in a diagram underneath the open one, while a diagram inside a shape is open.
    const second = held()
    setOfficialRestLoader(second.loader)
    const under = { ...none, openDiagramId: 'g1', trail: [{ diagramId: null, viaNodeId: 'bedrock', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: { braket }, edges: {}, views: [] }] }
    const again = officialArtReady(under)
    await settle()
    expect(second.calls).toHaveLength(1)
    second.calls[0].resolve(REST)
    await again
  })

  it('stops with one sentence when they do not come, and works the next time', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    packArtwork('tiles/aws-braket')
    const exported = svgText()
    exported.catch(() => undefined)
    calls[0].reject(new Error('offline'))
    await settle()
    calls[1].reject(new Error('offline'))
    await expect(exported).rejects.toThrow(OFFICIAL_ART_FAILED)

    const again = svgText()
    await settle()
    expect(calls).toHaveLength(3)
    calls[2].resolve(REST)
    expect(await again).toContain('fill="#ed7100"')
  })

  it('does not hold up a diagram saved as JSON: that draws nothing', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    packArtwork('tiles/aws-braket')
    const saved = JSON.parse(await (await exportDiagram('json')).blob.text()) as { nodes: Record<string, { art?: string }> }
    expect(saved.nodes.braket.art).toBe('tiles/aws-braket')
    expect(calls).toHaveLength(1)
  })
})
