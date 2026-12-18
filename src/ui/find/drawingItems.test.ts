// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { doc, resetApp } from '../../commands/defs/testkit'
import { findItems } from '../../find/find'
import { indexItems } from '../../find/items'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { FIRST_RUN_SAMPLE, loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { countingList } from '../../testing/countingList'
import { everydayWords } from '../rail/library'
import { choiceList, ITEMS_IN_DIALOG } from '../connectTo/choices'
import { BY_NAME_EXAMPLES, BY_NAME_SEARCH } from '../connectTo/words'
import { asRead } from '../wrap/words'
import { awayBy, itemsOf, reachOf, saysOf } from './drawingItems'
import type { Reach } from './drawingItems'
import { itemsFound } from './useItemsFound'

/**
 * The finder on the window's side: the reference drawing “Agent platform 2027” by the library's own everyday
 * words and the order a person reads; what a hand reaches; and the bound of time on a thousand shapes.
 */

const ALL = { limit: 100, away: () => false }

function platform(): ArchDocument {
  resetApp(loadSample('agent-platform-2027')!)
  return doc()
}

const names = (typed: string): string[] => findItems(itemsOf(platform()), typed, ALL).rows.map((row) => row.item.name)

describe('the examples the dialog’s field gives', () => {
  it.each([FIRST_RUN_SAMPLE, 'ai-software-factory'])('each finds a shape on “%s”: the drawing the app opens with, and its other example', (sample) => {
    resetApp(loadSample(sample)!)
    const items = itemsOf(doc())
    expect(BY_NAME_EXAMPLES.map((word) => `${word}: ${findItems(items, word, ALL).total > 0}`)).toEqual(BY_NAME_EXAMPLES.map((word) => `${word}: true`))
  })

  it('are said in the field as they are listed', () => {
    expect(BY_NAME_SEARCH).toBe('Type a name, or a kind of shape: agent, trigger, channel')
  })
})

describe('the finder on “Agent platform 2027”', () => {
  it('lists its 51 shapes', () => {
    expect(itemsOf(platform()).items).toHaveLength(51)
  })

  it('finds a shape by a part of its name, from the head or the middle, whatever the capitals', () => {
    expect(names('reco')).toEqual(['Reconcile'])
    expect(names('RECO')).toEqual(['Reconcile'])
    expect(names('conc')).toEqual(['Reconcile'])
    expect(names('rev')).toEqual(['Reviewer', 'Review app', 'Reviewer approves'])
  })

  it('finds by the kind of shape, none of them with the word in its name: three "Step in code", two "Agent step"', () => {
    const rows = findItems(itemsOf(platform()), 'step', ALL).rows
    expect(rows.map((row) => row.also).sort()).toEqual(['Agent step', 'Agent step', 'Step in code', 'Step in code', 'Step in code'])
    expect(rows.every((row) => !row.item.key.includes('step'))).toBe(true)
  })

  it('finds nothing by letters scattered through a name: "tile" is not "Client files"', () => {
    expect(names('tile')).toEqual([])
    expect(names('rvwr')).toEqual([])
  })

  it('is gathered once for a document and again for the next', () => {
    const first = platform()
    expect(itemsOf(first)).toBe(itemsOf(first))
    useDoc.getState().renameDocument('Another name')
    expect(itemsOf(doc())).not.toBe(itemsOf(first))
  })
})

describe('what a hand reaches of the open diagram', () => {
  it('says why on the row of a shape on a locked layer, which is on the stage, and lists a shape on a hidden layer as one that cannot be gone to', () => {
    const before = platform()
    const [workflows, agents] = ['Workflows', 'Agents'].map((name) => before.layers.find((layer) => layer.name === name)!)
    useDoc.getState().updateLayer(workflows.id, { locked: true })
    useDoc.getState().updateLayer(agents.id, { visible: false })
    const reach = reachOf(doc())
    const [reconcile] = findItems(itemsOf(doc()), 'reconcile', { limit: 5, away: awayBy(reach) }).rows
    expect(reconcile.away).toBe(false)
    expect(saysOf(doc(), reconcile, reach).about).toBe('Step in code · Workflows · On a locked layer')
    const [lead] = findItems(itemsOf(doc()), 'lead agent', { limit: 5, away: awayBy(reach) }).rows
    expect(lead.away).toBe(true)
    expect(saysOf(doc(), lead, reach).about).toMatch(/ · Agents · On a hidden layer$/)
  })

  it('counts a shape of a dimmed layer as on the stage', () => {
    const before = platform()
    const workflows = before.layers.find((layer) => layer.name === 'Workflows')!
    useUI.getState().setFocusLayers([before.layers.find((layer) => layer.name === 'Agents')!.id])
    const reach = reachOf(doc())
    const reconcile = Object.values(doc().nodes).find((node) => node.label === 'Reconcile')!
    expect(reconcile.layerId).toBe(workflows.id)
    expect(reach(reconcile.id)).toBe('dimmed')
    expect(awayBy(reach)(reconcile.id)).toBe(false)
  })

  it('lets a shape that the phase in hand leaves out be gone to, and keeps one that a person’s “Show only” left out away', () => {
    platform()
    const reconcile = Object.values(doc().nodes).find((node) => node.label === 'Reconcile')!
    const others = Object.keys(doc().nodes).filter((id) => id !== reconcile.id)
    useUI.setState({ shownNodeIds: others, shownBy: 'person' })
    expect(reachOf(doc())(reconcile.id)).toBe('away')
    expect(awayBy(reachOf(doc()))(reconcile.id)).toBe(true)
    useUI.setState({ shownNodeIds: others, shownBy: 'phase' })
    expect(awayBy(reachOf(doc()))(reconcile.id)).toBe(false)
    const [row] = findItems(itemsOf(doc()), 'reconcile', { limit: 5, away: awayBy(reachOf(doc())) }).rows
    expect(row.away).toBe(false)
    useUI.setState({ presenting: true })
    expect(awayBy(reachOf(doc()))(reconcile.id), 'in front of a room').toBe(true)
    useUI.setState({ presenting: false, shownNodeIds: null, shownBy: null })
  })
})

/** A drawing of many shapes on five layers, with 300 named connectors: names of two words, a tenth of them payments. */
function drawingOf(shapes: number): ArchDocument {
  const made = createDocument('Many shapes')
  made.layers = Array.from({ length: 5 }, (_, at) => createLayer(`Layer ${at + 1}`, at, `l${at}`))
  const concepts = ['queue', 'database', 'agent', 'reviewer', 'function', 'storage', 'step', 'ci-pipeline', 'aws-lambda', 'aws-dynamodb']
  const words = ['Payment', 'Ledger', 'Review', 'Intake', 'Parser', 'Packer', 'Router', 'Mailer', 'Planner', 'Auditor']
  for (let n = 0; n < shapes; n++) {
    const node = createNode({ id: `n${n}`, concept: concepts[n % concepts.length], layerId: `l${n % 5}`, x: (n % 40) * 200, z: Math.floor(n / 40) * 160, label: `${words[n % words.length]} service ${n}` })
    made.nodes[node.id] = node
  }
  for (let n = 0; n < 300; n++) {
    const edge = createEdge({ id: `e${n}`, source: `n${n}`, target: `n${n + 1}`, label: `hands over ${n}` })
    made.edges[edge.id] = edge
  }
  return made
}

describe('a thousand shapes', () => {
  const SAID = { words: everydayWords, order: asRead }
  const big = drawingOf(1000)
  const index = indexItems(big, SAID)

  it('are gathered by asking for the everyday words of each kind of shape, not of each shape, and for the order twice at the most', () => {
    expect(index.items).toHaveLength(1000)
    const asked = { words: 0, order: 0 }
    indexItems(big, {
      words: (...handed: Parameters<typeof everydayWords>) => {
        asked.words++
        return everydayWords(...handed)
      },
      order: (...handed: Parameters<typeof asRead>) => {
        asked.order++
        return asRead(...handed)
      },
    })
    // Ten kinds of shape: each is asked for once, and once more by what it runs like where it is a service of AWS.
    const kinds = new Set(Object.values(big.nodes).map((node) => node.concept)).size
    expect(asked.words).toBeLessThanOrEqual(2 * kinds)
    expect(asked.order).toBeLessThanOrEqual(2)
  })

  it.each(['p', 'pa', 'pay', 'queue', 'payment service 12'])('are asked for “%s” with one read of each shape, and five rows are answered', (typed) => {
    let reads = 0
    const counted = { ...index, items: countingList(index.items, () => void reads++) }
    const { rows } = findItems(counted, typed, { limit: 5, away: () => false })
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.length).toBeLessThanOrEqual(5)
    expect(reads).toBe(index.items.length)
  })
})

describe('twenty thousand shapes', () => {
  const SAID = { words: everydayWords, order: asRead }
  const big = drawingOf(20_000)
  const index = indexItems(big, SAID)
  const shapes = Object.keys(big.nodes)

  it('are gathered with the layer of each shape read once for each asking of the order and once for its row', () => {
    let layersRead = 0
    let orders = 0
    const counted = Object.fromEntries(
      Object.entries(big.nodes).map(([id, node]) => [
        id,
        new Proxy(node, {
          get(target, key, receiver) {
            if (key === 'layerId') layersRead++
            return Reflect.get(target, key, receiver)
          },
        }),
      ]),
    )
    const gathered = indexItems(
      { ...big, nodes: counted },
      {
        words: everydayWords,
        order: (...handed: Parameters<typeof asRead>) => {
          orders++
          return asRead(...handed)
        },
      },
    )
    expect(gathered.items.map((item) => item.id)).toEqual(index.items.map((item) => item.id))
    expect(orders).toBeLessThanOrEqual(2)
    expect(layersRead).toBe((orders + 1) * shapes.length)
  })

  it.each(['', 's', 'service', 'payment service 12'])('are listed in “Go to” for “%s” with one read of each shape, and no more rows than the dialog draws', (typed) => {
    let reads = 0
    const listing = { index: { items: countingList(index.items, () => void reads++) }, barred: new Map(), reasons: new Map() }
    const list = choiceList(listing, typed)
    expect(list.rows.length).toBeGreaterThan(0)
    expect(list.rows.length).toBeLessThanOrEqual(ITEMS_IN_DIALOG)
    expect(reads).toBe(shapes.length)
  })

  it('are found by the list of commands, under a phase that leaves a hundred of them out, with one read of the list of the shapes that show', () => {
    const leftOut = new Set(shapes.filter((_, at) => at % 200 === 7))
    const reach: Reach = (id) => (leftOut.has(id) ? 'away' : null)
    const shown = shapes.filter((id) => !leftOut.has(id))
    let reads = 0
    useUI.setState({ shownNodeIds: countingList(shown, () => void reads++), shownBy: 'phase' })
    // Counted from here: what the store itself reads of the list as it is laid is not the finder's.
    reads = 0
    const found = itemsFound(big, reach, 'service')
    const again = itemsFound(big, reach, 'servic')
    const readByTheFinder = reads
    useUI.setState({ shownNodeIds: null, shownBy: null })
    expect(found.total).toBe(shapes.length)
    expect(again.total).toBe(shapes.length)
    expect(found.rows.every((row) => !row.found.away)).toBe(true)
    expect(readByTheFinder).toBe(shown.length)
  })
})
