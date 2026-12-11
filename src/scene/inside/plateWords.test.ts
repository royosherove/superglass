import { beforeEach, describe, expect, it } from 'vitest'
import { trailOf } from '../../model/diagrams'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { useDoc } from '../../store/docStore'
import { nameOf } from '../../ui/inside/ends'
import { boxOfRim, unitsAPixel } from './rimBox'
import { rimArrows } from './rimLayout'
import type { RimArrow } from './rimLayout'

const s = () => useDoc.getState()
const shape = (doc: ArchDocument, label: string): NodeItem => Object.values(doc.nodes).find((node) => nameOf(node) === label)!
function connector(doc: ArchDocument, from: string, to: string): EdgeItem {
  const a = shape(doc, from).id
  const b = shape(doc, to).id
  return Object.values(doc.edges).find((edge) => edge.source.nodeId === a && edge.target.nodeId === b)!
}

/** The plates of "CI pipeline" in the example "AI software factory", after `write` has changed the words round it. */
function platesAfter(write: (doc: ArchDocument) => void): RimArrow[] {
  const doc = loadSample('ai-software-factory')!
  const through = shape(doc, 'CI pipeline').id
  write(doc)
  s().setDocument(doc)
  s().enterDiagram(through)
  return rimArrows(s().doc, { factory: false })
}

describe('the words of a plate beside an open diagram', () => {
  it('draws the first line of the far shape’s words and of the connector’s; what is said of it is the whole, on one line', () => {
    const [plate] = platesAfter((doc) => {
      connector(doc, 'Source control', 'CI pipeline').label = 'Sends each change\n[Webhook]'
      shape(doc, 'Source control').label = 'Source control\n[Software system]'
    })
    expect(plate).toMatchObject({
      drawn: 'from Source control · Sends each change',
      link: 'Source control',
      words: 'from Source control [Software system] · Sends each change [Webhook]',
      outside: { name: 'Source control [Software system]' },
    })
  })

  it('where it draws less than the whole, resting the pointer on its words says the whole first, on a line of its own', () => {
    const [plate, plain] = platesAfter((doc) => {
      shape(doc, 'Source control').label = 'Source control\n[Software system]'
    })
    expect(plate.hint).toBe('from Source control [Software system]\nGo to Source control [Software system], outside this diagram. Drag onto a shape to say where this goes in.')
    expect(plain.hint).toBe('Go to Coding agent, outside this diagram. Drag onto a shape to say where this comes out.')
  })

  it('a text that begins with empty lines is drawn by its first line that holds words; a shape with no words by what it is', () => {
    const [blank, , bare] = platesAfter((doc) => {
      shape(doc, 'Source control').label = '\n  \nSource control\n[Software system]'
      shape(doc, 'Unit tests').label = ''
    })
    expect(blank.drawn).toBe('from Source control')
    expect(bare.drawn).toMatch(/^to \S/)
    expect(bare.drawn).toBe(bare.words)
  })

  it('two plates that would draw the same words for different whole words each draw the whole, with the whole name underlined', () => {
    const [, agent, tests] = platesAfter((doc) => {
      shape(doc, 'Coding agent').label = 'Agent\n[Writes code]'
      shape(doc, 'Unit tests').label = 'Agent\n[Runs tests]'
      connector(doc, 'CI pipeline', 'Agent [Writes code]').label = 'next'
      connector(doc, 'CI pipeline', 'Agent [Runs tests]').label = 'next'
    })
    expect([agent.drawn, agent.link]).toEqual(['to Agent [Writes code] · next', 'Agent [Writes code]'])
    expect([tests.drawn, tests.link]).toEqual(['to Agent [Runs tests] · next', 'Agent [Runs tests]'])
    expect(agent.hint).not.toContain('\n')
  })

  it('the room a fit keeps for a plate is measured from what the plate draws', () => {
    const plates = platesAfter((doc) => {
      shape(doc, 'Source control').label = 'Source control\n[Software system]'
    })
    const measured: string[] = []
    const widthOf = (words: string): number => {
      measured.push(words)
      return 100
    }
    boxOfRim(s().doc, plates, 1, widthOf)
    unitsAPixel({ min: { x: 0, y: 0, z: 0 }, max: { x: 100, y: 0, z: 100 } }, plates, { width: 1280, height: 800 }, widthOf)
    expect(new Set(measured)).toEqual(new Set(plates.map((plate) => plate.drawn)))
    expect(measured).not.toContain(plates[0].words)
  })
})

describe('the plates of the examples’ diagrams inside', () => {
  const oneLine = (text: string): boolean => text.trim().split('\n').length === 1
  /** Every plate of every diagram inside the open one, however deep, each with whether the words it is made of are one line each. */
  function platesInside(): { plate: RimArrow; plain: boolean }[] {
    const found: { plate: RimArrow; plain: boolean }[] = []
    for (const node of Object.values(s().doc.nodes)) {
      if (!node.explodesTo || !s().enterDiagram(node.id)) continue
      const trail = trailOf(s().doc)
      const above = trail[trail.length - 1]
      const labelOf = (id: string): string => (above.nodes[id] ?? above.edges[id]).label
      for (const plate of rimArrows(s().doc, { factory: false })) found.push({ plate, plain: oneLine(labelOf(plate.edgeId)) && (plate.outside === null || oneLine(labelOf(plate.outside.id))) })
      found.push(...platesInside())
      s().exitDiagram()
    }
    return found
  }

  beforeEach(() => s().setDocument(loadSample('tiny')!))

  it('a plate whose words are one line each draws them whole and says on pointing what it said: every example', () => {
    let plain = 0
    for (const { id } of SAMPLES) {
      s().setDocument(loadSample(id)!)
      for (const { plate, plain: whole } of platesInside()) {
        if (!whole) continue
        plain += 1
        expect([id, plate.drawn, plate.link, plate.hint.includes('\n')]).toEqual([id, plate.words, plate.outside?.name ?? null, false])
      }
    }
    expect(plain).toBeGreaterThan(20)
  })
})
