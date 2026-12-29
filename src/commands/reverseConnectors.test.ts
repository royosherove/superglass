// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { getRoutes } from '../geometry/routing'
import { createEdge, createLayer, createNode } from '../model/defaults'
import { flattenToRoot } from '../model/diagrams'
import { looksAsMade } from '../model/factory'
import { reversedEdge } from '../model/reverse'
import type { ArchDocument, ArrowHead, EdgeItem, Vec2, Vec3 } from '../model/types'
import { loadSample } from '../samples'
import { BENDS, BENT, bentFixture, PILOT, showPhase, TODAY } from '../scene/handles/bentTestkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { registerAllCommands } from './defs/index'
import { doc, edge, press, resetApp, sampleDocument, select, toasts } from './defs/testkit'
import { commandUnavailable } from './meta'
import { drawnAsFile, showLaterNames, wearNames } from './phaseShownTestkit'
import { getCommand, setSingleKeysEnabled, shortcutLabel } from './registry'
import { connectorsToTurn, reverseConnectors, reversedSays } from './reverseConnectors'
import type { Turned } from './reverseConnectors'

/**
 * The test kit's drawing with everything a turn carries: "ab" has a text with a place of its own, bend points
 * and a pinned spot; "bc" goes in at Lint, a shape of the diagram inside Store; "am" leads up to the next layer.
 * Inside Store, "lu" leads from Lint to Unit tests.
 */
function drawing(): ArchDocument {
  const drawn = sampleDocument()
  Object.assign(drawn.edges.ab, { label: 'sends', labelAlong: 0.25, waypoints: [{ x: 60, z: -120 }, { x: 180, z: -120 }] })
  drawn.edges.ab.source = { nodeId: 'a', side: 'n', offset: 0.5 }
  drawn.nodes.c.explodesTo = 'g'
  drawn.edges.bc.target.inside = 'lint'
  drawn.edges.am = createEdge({ id: 'am', source: 'a', target: 'm', sourceSide: 'up', targetSide: 'down' })
  drawn.diagrams = {
    g: {
      id: 'g',
      name: 'Inside Store',
      layers: [createLayer('Layer 1', 0, 'gl')],
      groundLayerId: 'gl',
      nodes: { lint: createNode({ id: 'lint', layerId: 'gl', label: 'Lint' }), unit: createNode({ id: 'unit', layerId: 'gl', x: 240, label: 'Unit tests' }) },
      edges: { lu: createEdge({ id: 'lu', source: 'lint', target: 'unit' }) },
      views: [],
    },
  }
  return drawn
}

const undoKey = () => shortcutLabel('edit.undo')
const steps = () => useDoc.getState().past.length
const edges = () => structuredClone(doc().edges)

beforeEach(() => {
  resetApp(drawing())
})
afterEach(drawnAsFile)

describe('"Reverse connector direction": the act', () => {
  it('turns every selected connector, whatever else is selected, in one undo step that gives each back', () => {
    const before = edges()
    select(['c'], ['ab', 'bc', 'am'])
    reverseConnectors()
    expect(Object.values(doc().edges).map((one) => `${one.source.nodeId} to ${one.target.nodeId}`)).toEqual(['b to a', 'c to b', 'm to a'])
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(edges()).toEqual(before)
  })

  it('moves no shape and changes nothing of a connector that is not selected', () => {
    const { nodes, edges: was } = structuredClone(doc())
    select(['a', 'b'], ['ab'])
    reverseConnectors()
    expect(doc().nodes).toEqual(nodes)
    expect(doc().edges.bc).toEqual(was.bc)
    expect(doc().edges.am).toEqual(was.am)
  })

  it('turned twice gives the document it was (in Basic, where a turn lays nothing of a run; in AI factory, further down)', () => {
    useUI.setState({ appMode: 'basic' })
    const before = edges()
    select([], ['ab', 'bc', 'am'])
    reverseConnectors()
    reverseConnectors()
    expect(edges()).toEqual(before)
  })

  it('turns a connector of the diagram that is open inside a shape, and nothing of the diagram around it', () => {
    const around = edges()
    expect(useDoc.getState().enterDiagram('c')).toBe(true)
    select([], ['lu'])
    reverseConnectors()
    expect(edge('lu')).toMatchObject({ source: { nodeId: 'unit' }, target: { nodeId: 'lint' } })
    expect(toasts()).toEqual([`Reversed: it now goes from Unit tests to Lint. ${undoKey() ?? 'Undo'} turns it back.`])
    expect(flattenToRoot(doc()).edges).toEqual(around)
    useDoc.getState().undo()
    expect(edge('lu')).toMatchObject({ source: { nodeId: 'lint' }, target: { nodeId: 'unit' } })
  })

  it.each([[[]], [['a']], [['a', 'c']]])('does nothing and says nothing with no connector selected and no connector between the selected shapes (%j)', (shapes) => {
    const before = edges()
    select(shapes)
    expect(connectorsToTurn().edges).toEqual([])
    reverseConnectors()
    expect(edges()).toEqual(before)
    expect(steps()).toBe(0)
    expect(toasts()).toEqual([])
  })

  it.each(['factory', 'basic'] as const)('writes what a script’s "reverse" writes, connector for connector, in %s', (appMode) => {
    useUI.setState({ appMode })
    const ids = ['ab', 'bc', 'am']
    const byScript = applyOps(doc(), ids.map((connector) => ({ op: 'updateConnector', connector, reverse: true })), { interface: appMode }).doc
    select([], ids)
    reverseConnectors()
    for (const id of ids) expect(edge(id), id).toEqual(byScript.edges[id])
  })
})

describe('"Reverse connector direction" with shapes alone selected: the connectors between them', () => {
  const back = () => `${undoKey() ?? 'Undo'} turns`

  // In Basic, and with no end that names a shape inside: the turn's own message is all that is said.
  beforeEach(() => {
    const plain = drawing()
    delete plain.edges.bc.target.inside
    resetApp(plain)
    useUI.setState({ appMode: 'basic' })
  })

  it('turns the one connector between two selected shapes, in one undo step, and says which it took', () => {
    select(['a', 'b'])
    reverseConnectors()
    expect(edge('ab')).toMatchObject({ source: { nodeId: 'b' }, target: { nodeId: 'a' } })
    expect(edge('bc')).toMatchObject({ source: { nodeId: 'b' }, target: { nodeId: 'c' } })
    expect(steps()).toBe(1)
    expect(toasts()).toEqual([`Reversed the connector between the selected shapes: it now goes from Route to Client. ${back()} it back.`])
  })

  it('names two or three connectors between the selected shapes, each by where it goes now', () => {
    select(['a', 'b', 'c'])
    reverseConnectors()
    expect(toasts()).toEqual([`Reversed the 2 connectors between the selected shapes: Route to Client and Store to Route. ${back()} them back.`])
    useDoc.getState().undo()
    select(['a', 'b', 'c', 'm'])
    reverseConnectors()
    expect(toasts()).toEqual([`Reversed the 3 connectors between the selected shapes: Route to Client, Store to Route and Cache to Client. ${back()} them back.`])
  })

  it('counts more than three', () => {
    useDoc.getState().apply((draft) => void (draft.edges.cm = createEdge({ id: 'cm', source: 'c', target: 'm' })))
    select(['a', 'b', 'c', 'm'])
    reverseConnectors()
    expect(toasts()).toEqual([`Reversed the 4 connectors between the selected shapes. ${back()} them back.`])
  })

  it('takes the selected connectors alone where a connector is selected too', () => {
    select(['a', 'b', 'c'], ['bc'])
    reverseConnectors()
    expect(edge('ab')).toMatchObject({ source: { nodeId: 'a' }, target: { nodeId: 'b' } })
    expect(toasts()).toEqual([`Reversed: it now goes from Store to Route. ${back()} it back.`])
  })
})

describe('"Reverse connector direction" asked for by its key where nothing can be turned', () => {
  beforeAll(() => {
    registerAllCommands()
  })

  it('says on the stage why nothing turned, once a press: shapes that no connector joins, or nothing selected', () => {
    resetApp(sampleDocument())
    const [first] = Object.keys(doc().nodes)
    select([first], [])
    const before = edges()
    press('Shift+X')
    expect(toasts()).toEqual([`${commandUnavailable('style.reverse')}.`])
    // Held down, the key says it once; pressed again, the sentence takes the place of itself.
    press('Shift+X', document.body, { repeat: true })
    press('Shift+X')
    expect(toasts()).toEqual(['Select a connector, or two shapes that a connector joins.'])
    expect(edges()).toEqual(before)
  })

  it('says nothing in a field that is typed in, and nothing in Basic, where no key says why', () => {
    resetApp(sampleDocument())
    const field = document.createElement('input')
    document.body.append(field)
    try {
      press('Shift+X', field)
      expect(toasts()).toEqual([])
    } finally {
      field.remove()
    }
    useUI.setState({ appMode: 'basic' })
    press('Shift+X')
    expect(toasts()).toEqual([])
  })

  it('says nothing while single-character shortcuts are switched off: the key is no shortcut then', () => {
    resetApp(sampleDocument())
    setSingleKeysEnabled(false)
    try {
      press('Shift+X')
      expect(toasts()).toEqual([])
    } finally {
      setSingleKeysEnabled(true)
    }
    press('Shift+X')
    expect(toasts()).toEqual([`${commandUnavailable('style.reverse')}.`])
  })
})

describe('"Reverse connector direction" in AI factory: what the turn did to a run', () => {
  /** A connector of “Ticket to merged pull request”, by the names of its two shapes or by its own text. */
  function inTheExample(find: { from: string; to: string } | { text: string }): string {
    resetApp(loadSample('ticket-to-pull-request')!)
    const name = (id: string) => doc().nodes[id].label.replace(/\s+/g, ' ')
    return Object.values(doc().edges).find((one) => ('text' in find ? one.label === find.text : name(one.source.nodeId) === find.from && name(one.target.nodeId) === find.to))!.id
  }
  const READ_CALL = { from: 'Coding agent', to: 'LLM gateway' }
  const NEVER_ENDS = 'The connector to CI pipeline waits for passed, but Reviewer agent never ends that way. 2 stories have steps that cannot happen now.'

  it('says in a second message that a call read from the drawing is a hand-off now, and gives it a hand-off\u2019s look in the same undo step', () => {
    const id = inTheExample(READ_CALL)
    const before = structuredClone(doc())
    select([], [id])
    reverseConnectors()
    expect(toasts()).toEqual([`Reversed: it now goes from LLM gateway to Coding agent. ${undoKey() ?? 'Undo'} turns it back.`, 'It is now a hand-off: it was a call. 2 stories have steps that cannot happen now.'])
    expect(useUI.getState().toasts.map((said) => said.tone)).toEqual(['success', 'info'])
    expect(looksAsMade(before.edges[id], 'call')).toBe(true)
    expect(looksAsMade(edge(id), 'flow')).toBe(true)
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
    expect(toasts()).toEqual([])
  })

  it('names a shape in its second message as the stage draws it', () => {
    const id = inTheExample({ text: 'passed' })
    const named = (label: string) => Object.values(doc().nodes).find((node) => node.label.replace(/\s+/g, ' ') === label)!.id
    showLaterNames({ [named('CI pipeline')]: 'Night checks', [named('Reviewer agent')]: 'Second look' })
    select([], [id])
    reverseConnectors()
    expect(toasts().at(-1)).toBe(NEVER_ENDS.replace('CI pipeline', 'Night checks').replace('Reviewer agent', 'Second look'))
  })

  it('leaves a "When" as it is set and says the row "To fix" gains; a second press gives the document it was and takes the sentence down', () => {
    const id = inTheExample({ text: 'passed' })
    const before = structuredClone(doc())
    select([], [id])
    reverseConnectors()
    expect(toasts()[1]).toBe(NEVER_ENDS)
    expect(edge(id).factory).toEqual(before.edges[id].factory)
    reverseConnectors()
    expect(doc()).toEqual(before)
    expect(toasts()).toEqual([`Reversed: it now goes from CI pipeline to Reviewer agent. ${undoKey() ?? 'Undo'} turns it back.`])
  })

  it('says a name of its second message on one line and cut as the app cuts a name where room is short: a label of 300 letters is said in sixteen', () => {
    const id = inTheExample({ text: 'passed' })
    useDoc.getState().updateNode(edge(id).source.nodeId, { label: `CI pipeline\n${'x'.repeat(288)}` })
    select([], [id])
    reverseConnectors()
    expect(toasts()[1]).toBe('The connector to CI pipeline xxx… waits for passed, but Reviewer agent never ends that way. 2 stories have steps that cannot happen now.')
  })

  it.each([READ_CALL, { text: 'clones' }, { from: 'Coding agent', to: 'Cloud computers' }, { text: 'failed' }])('turned twice gives the document it was, the looks laid each time (%j)', (find) => {
    const id = inTheExample(find)
    const before = structuredClone(doc())
    select([], [id])
    reverseConnectors()
    expect(toasts()).toHaveLength(2)
    reverseConnectors()
    expect(doc()).toEqual(before)
  })

  it('turned twice gives the document it was for all sixteen at once', () => {
    inTheExample(READ_CALL)
    const before = structuredClone(doc())
    select([], Object.keys(doc().edges))
    reverseConnectors()
    expect(toasts()[0]).toMatch(/^Reversed 16 connectors\. /)
    reverseConnectors()
    expect(doc()).toEqual(before)
  })

  it.each([READ_CALL, { text: 'clones' }, { from: 'Coding agent', to: 'Cloud computers' }, { text: 'passed' }])('writes what a script\u2019s "reverse" writes for a person in AI factory, the looks with it, and says what the script is answered (%j)', (find) => {
    const id = inTheExample(find)
    const byScript = applyOps(doc(), [{ op: 'updateConnector', connector: id, reverse: true }], { interface: 'factory' })
    select([], [id])
    reverseConnectors()
    expect(doc().edges).toEqual(byScript.doc.edges)
    expect(byScript.results[0].say).toMatch(/^Updated \S+ \(.+ to .+\)\. /)
    // An operation's answer says a shape's label in quotation marks; the page's message says it bare. The sentence is the same.
    const bare = (said: string | undefined): string => (said ?? '').replaceAll('"', '')
    expect(bare(byScript.results[0].say).endsWith(bare(toasts()[1]))).toBe(true)
  })

  it('says nothing of a run in Basic, and lays no look there', () => {
    const id = inTheExample(READ_CALL)
    useUI.setState({ appMode: 'basic' })
    const before = structuredClone(edge(id))
    select([], [id])
    reverseConnectors()
    expect(toasts()).toEqual([`Reversed: it now goes from LLM gateway to Coding agent. ${undoKey() ?? 'Undo'} turns it back.`])
    expect(edge(id)).toEqual({ ...before, ...reversedEdge(before) })
  })
})

describe('"Reverse connector direction": what it says', () => {
  it('says where one connector goes now and the way back, as a success', () => {
    select([], ['am'])
    reverseConnectors()
    expect(toasts()).toEqual([`Reversed: it now goes from Cache to Client. ${undoKey() ?? 'Undo'} turns it back.`])
    expect(useUI.getState().toasts[0].tone).toBe('success')
  })

  it('names the two shapes as the stage draws them, by the phase that is shown and by the step that is told; a shape inside keeps its own name', () => {
    showLaterNames({ b: 'Second look' })
    select([], ['ab'])
    reverseConnectors()
    expect(toasts().join(' ')).toContain('it now goes from Second look to Client.')
    wearNames({ b: 'Look at noon' })
    select([], ['bc'])
    reverseConnectors()
    expect(toasts().join(' ')).toContain('it now goes from Store to Look at noon.')
    expect(toasts().join(' ')).toContain('It now comes out of Lint.')
    drawnAsFile()
    reverseConnectors()
    expect(toasts().join(' ')).toContain('it now goes from Route to Store.')
  })

  it('says of a second turn where the connector goes now, in the place of what the first turn said', () => {
    select([], ['am'])
    reverseConnectors()
    reverseConnectors()
    expect(toasts()).toEqual([`Reversed: it now goes from Client to Cache. ${undoKey() ?? 'Undo'} turns it back.`])
  })

  it('takes its message down when Undo takes the turn back: where the connector “now goes” is no longer so', () => {
    select([], ['am'])
    reverseConnectors()
    useDoc.getState().undo()
    expect(toasts()).toEqual([])
  })

  it('leaves its message up through another change of the drawing: the turn stands', () => {
    select([], ['am'])
    reverseConnectors()
    useDoc.getState().apply((draft) => void (draft.nodes.c.label = 'Shop'))
    expect(toasts()).toEqual([`Reversed: it now goes from Cache to Client. ${undoKey() ?? 'Undo'} turns it back.`])
  })

  it('says how many of several it turned, in one message', () => {
    select(['c'], ['ab', 'am'])
    reverseConnectors()
    expect(toasts()).toEqual([`Reversed 2 connectors. ${undoKey() ?? 'Undo'} turns them back.`])
  })

  it('names a shape whose name stands on two lines on one line, and cuts a name of more than sixteen characters as the second message does', () => {
    const named = drawing()
    named.nodes.a.label = 'Wait for\ndocuments'
    named.nodes.m.label = 'Long-term\n memory'
    resetApp(named)
    select([], ['am'])
    reverseConnectors()
    expect(toasts()).toEqual([`Reversed: it now goes from Long-term memory to Wait for docume…. ${undoKey() ?? 'Undo'} turns it back.`])
  })

  it('says every name of the first message cut, by whole letters: a label of 10,000 letters, one whose fifteenth letter is a pair of characters, and a shape inside', () => {
    const named = drawing()
    named.nodes.a.label = 'x'.repeat(10000)
    named.nodes.m.label = `${'y'.repeat(14)}\u{1f600} and on`
    resetApp(named)
    select([], ['am'])
    reverseConnectors()
    expect(toasts()).toEqual([`Reversed: it now goes from ${'y'.repeat(14)}\u{1f600}… to ${'x'.repeat(15)}…. ${undoKey() ?? 'Undo'} turns it back.`])
    const inside = drawing()
    Object.values(inside.diagrams ?? {})[0].nodes.lint.label = 'z'.repeat(300)
    resetApp(inside)
    select([], ['bc'])
    reverseConnectors()
    expect(toasts()[0]).toBe(`Reversed: it now goes from Store to Route. It now comes out of ${'z'.repeat(15)}…. ${undoKey() ?? 'Undo'} turns it back.`)
  })

  it('names the shape inside that the connector now comes out of', () => {
    select([], ['bc'])
    reverseConnectors()
    expect(toasts()[0]).toBe(`Reversed: it now goes from Store to Route. It now comes out of Lint. ${undoKey() ?? 'Undo'} turns it back.`)
  })

  it('says of a connector from a shape to itself on which shape the loop was turned', () => {
    const id = useDoc.getState().addEdge({ source: 'm', target: 'm', sourceSide: 'e' })!
    select([], [id])
    reverseConnectors()
    expect(edge(id)).toMatchObject({ source: { nodeId: 'm', side: 'auto' }, target: { nodeId: 'm', side: 'e' } })
    expect(toasts()[0]).toBe(`Reversed the connector from Cache to itself. ${undoKey() ?? 'Undo'} turns it back.`)
  })
})

describe('reversedSays', () => {
  const plain: Turned = { from: 'Bedrock', to: 'LLM gateway', loop: false, heads: 'plain', comesOutOf: undefined, goesInAt: undefined, lineMoved: false, sideWrittenAt: [] }
  const says = (...turned: Turned[]) => reversedSays(turned, 'Ctrl+Z')

  it('says of a connector from a shape to itself that it was turned, never that it now goes "from" a shape "to" the same', () => {
    const loop: Turned = { ...plain, from: 'Tests', to: 'Tests', loop: true }
    expect(says(loop)).toBe('Reversed the connector from Tests to itself. Ctrl+Z turns it back.')
    expect(says({ ...loop, heads: 'none' })).toBe('Reversed the connector from Tests to itself. It has no arrowhead: nothing shows which way it goes. Ctrl+Z turns it back.')
    expect(reversedSays([loop], 'Ctrl+Z', true)).toBe('Reversed the connector from Tests to itself. Ctrl+Z turns it back.')
    expect(reversedSays([plain, loop], 'Ctrl+Z', true)).toBe('Reversed the 2 connectors between the selected shapes: Bedrock to LLM gateway and the connector from Tests to itself. Ctrl+Z turns them back.')
  })

  it('names Undo by its word where it has no key', () => {
    expect(reversedSays([plain], undefined)).toBe('Reversed: it now goes from Bedrock to LLM gateway. Undo turns it back.')
    expect(reversedSays([plain, plain], undefined)).toBe('Reversed 2 connectors. Undo turns them back.')
  })

  it('says of one connector what its arrowheads do not show', () => {
    expect(says({ ...plain, heads: 'none' })).toBe('Reversed: it now goes from Bedrock to LLM gateway. It has no arrowhead: nothing shows which way it goes. Ctrl+Z turns it back.')
    expect(says({ ...plain, heads: 'same' })).toBe(
      'Reversed: it now goes from Bedrock to LLM gateway. It has the same arrowhead at both ends: nothing shows which way it goes. Ctrl+Z turns it back.',
    )
    expect(says({ ...plain, heads: 'startOnly' })).toBe(
      'Reversed: it now goes from Bedrock to LLM gateway. Its only arrowhead is at its start: it points against the way it goes. Ctrl+Z turns it back.',
    )
  })

  it('says of one connector the shapes inside that its ends name now, after its arrowheads', () => {
    expect(says({ ...plain, goesInAt: 'Lint' })).toBe('Reversed: it now goes from Bedrock to LLM gateway. It now goes in at Lint. Ctrl+Z turns it back.')
    expect(says({ ...plain, heads: 'none', comesOutOf: 'Build', goesInAt: 'Lint' })).toBe(
      'Reversed: it now goes from Bedrock to LLM gateway. It has no arrowhead: nothing shows which way it goes. It now comes out of Build and goes in at Lint. Ctrl+Z turns it back.',
    )
  })

  it('counts, among several, those whose arrowheads show nothing and those that name a shape inside', () => {
    const unseen: Turned = { ...plain, heads: 'same' }
    const inside: Turned = { ...plain, comesOutOf: 'Lint' }
    expect(says(plain, unseen, { ...plain, heads: 'none' }, { ...plain, heads: 'startOnly' })).toBe(
      'Reversed 4 connectors. 2 of them have no arrowhead or the same at both ends: nothing shows which way they go. Ctrl+Z turns them back.',
    )
    expect(says(inside, { ...plain, goesInAt: 'Build' }, plain)).toBe('Reversed 3 connectors. 2 of them now go in or come out at a shape inside. Ctrl+Z turns them back.')
  })

  it('says first of a line that could not stay where it was, and counts such lines among several', () => {
    const moved: Turned = { ...plain, lineMoved: true }
    expect(says({ ...moved, heads: 'none' })).toBe(
      'Reversed: it now goes from Bedrock to LLM gateway. Its line could not stay where it was. It has no arrowhead: nothing shows which way it goes. Ctrl+Z turns it back.',
    )
    expect(says(moved, plain)).toBe('Reversed 2 connectors. 1 of them could not keep its line where it was. Ctrl+Z turns them back.')
    expect(says(moved, moved, plain)).toBe('Reversed 3 connectors. 2 of them could not keep their lines where they were. Ctrl+Z turns them back.')
  })

  it('says of an end that the turn wrote on a side that it no longer attaches automatically, with the way back by the name of its command, and counts such connectors among several', () => {
    registerAllCommands()
    const wayBack = `“${getCommand('edge.endsAuto')!.title}” gives that back.`
    const oneEnd: Turned = { ...plain, sideWrittenAt: ['Bedrock'] }
    const bothEnds: Turned = { ...plain, sideWrittenAt: ['Bedrock', 'LLM gateway'] }
    expect(wayBack).toBe('“Attach ends automatically” gives that back.')
    expect(says(oneEnd)).toBe(`Reversed: it now goes from Bedrock to LLM gateway. Its end at Bedrock no longer attaches automatically, so that its line stays: ${wayBack} Ctrl+Z turns it back.`)
    expect(says(bothEnds)).toBe(`Reversed: it now goes from Bedrock to LLM gateway. Its ends no longer attach automatically, so that its line stays: ${wayBack} Ctrl+Z turns it back.`)
    expect(says(oneEnd, plain)).toBe(`Reversed 2 connectors. 1 of them has an end that no longer attaches automatically, so that its line stays: ${wayBack} Ctrl+Z turns them back.`)
    expect(says(oneEnd, bothEnds, plain)).toBe(`Reversed 3 connectors. 2 of them have ends that no longer attach automatically, so that their lines stay: ${wayBack} Ctrl+Z turns them back.`)
  })

  it('says a count of one in the singular', () => {
    expect(says(plain, { ...plain, heads: 'none', goesInAt: 'Lint' })).toBe(
      'Reversed 2 connectors. 1 of them has no arrowhead or the same at both ends: nothing shows which way it goes. 1 of them now goes in or comes out at a shape inside. Ctrl+Z turns them back.',
    )
  })
})

describe('"Reverse connector direction": the arrowheads it reads from the drawing', () => {
  /** What is said when "ab" is turned wearing these two heads. */
  const saidWith = (arrowStart: ArrowHead, arrowEnd: ArrowHead): string => {
    useDoc.getState().updateEdges(['ab'], { style: { arrowStart, arrowEnd } })
    useUI.setState({ toasts: [] })
    select([], ['ab'])
    reverseConnectors()
    return toasts()[0]
  }
  const NO_MORE = /^Reversed: it now goes from \w+ to \w+\. \S+ turns it back\.$/

  it('says no more where a head at the end, or two heads that differ, show the way', () => {
    expect(saidWith('none', 'arrow')).toMatch(NO_MORE)
    expect(saidWith('dot', 'arrow')).toMatch(NO_MORE)
  })

  it('says that nothing shows the way where there is no head, or the same at both ends', () => {
    expect(saidWith('none', 'none')).toContain(' It has no arrowhead: nothing shows which way it goes. ')
    expect(saidWith('arrow', 'arrow')).toContain(' It has the same arrowhead at both ends: nothing shows which way it goes. ')
    expect(saidWith('bar', 'bar')).toContain(' It has the same arrowhead at both ends: nothing shows which way it goes. ')
  })

  it('says that a lone head at the start points against the way', () => {
    expect(saidWith('arrow', 'none')).toContain(' Its only arrowhead is at its start: it points against the way it goes. ')
  })
})

describe('"Reverse connector direction": the line a person sees', () => {
  /** A drawn line and where its text stands, to a tenth of a unit. */
  const drawn = (id: string) => {
    const route = getRoutes(doc()).get(id)!
    const at = ({ x, y, z }: Vec3) => [x, y, z].map((n) => Math.round(n * 10) / 10).join(' ')
    return { line: route.points.map(at), text: route.labelAt && at(route.labelAt) }
  }

  it('draws each connector of “Ticket to merged pull request” as the same line the other way round, its text where it stood', () => {
    resetApp(loadSample('ticket-to-pull-request')!)
    for (const id of Object.keys(doc().edges)) {
      const before = drawn(id)
      select([], [id])
      reverseConnectors()
      expect(drawn(id), id).toEqual({ line: before.line.toReversed(), text: before.text })
      useDoc.getState().undo()
    }
  })

  it.each(['ticket-to-pull-request', 'ai-software-factory'])('writes the plain turn, and no bend point more, for every connector of “%s”: the walk from the other end draws the same line', (sample) => {
    resetApp(loadSample(sample)!)
    // In Basic, where the turn is all that is written (in AI factory a look may follow a kind).
    useUI.setState({ appMode: 'basic' })
    for (const id of Object.keys(doc().edges)) {
      const before = edge(id)
      select([], [id])
      reverseConnectors()
      expect(edge(id), id).toEqual({ ...before, ...reversedEdge(before) })
      useDoc.getState().undo()
    }
  })

  it('holds “changed” with its end let go over the middle of Coding agent, a line that no bend points hold: the end is written on the side it is drawn on, and the message says so once, with the way back', () => {
    const sample = loadSample('ticket-to-pull-request')!
    const changed = sample.edges.e_reviewer_to_agent
    changed.target = { nodeId: changed.target.nodeId, side: 'auto' }
    resetApp(sample)
    useUI.setState({ appMode: 'basic' })
    const before = drawn(changed.id)
    const drawnOn = getRoutes(doc()).get(changed.id)!.targetSide
    select([], [changed.id])
    reverseConnectors()
    expect(drawn(changed.id)).toEqual({ line: before.line.toReversed(), text: before.text })
    expect(edge(changed.id).source).toEqual({ nodeId: changed.target.nodeId, side: drawnOn })
    expect(toasts()).toEqual([
      `Reversed: it now goes from Coding agent to Reviewer. Its end at Coding agent no longer attaches automatically, so that its line stays: “Attach ends automatically” gives that back. ${shortcutLabel('edit.undo') ?? 'Undo'} turns it back.`,
    ])
  })

  it('holds “New ticket to Coding agent” with its end let go and a bend point dragged by its corners: the end still attaches automatically, and nothing is said of it', () => {
    const sample = loadSample('ticket-to-pull-request')!
    const bent = sample.edges.e_new_ticket_to_agent
    bent.target = { nodeId: bent.target.nodeId, side: 'auto' }
    bent.waypoints = [{ x: -643.3319062362579, z: -80 }]
    resetApp(sample)
    useUI.setState({ appMode: 'basic' })
    const before = drawn(bent.id)
    select([], [bent.id])
    reverseConnectors()
    expect(drawn(bent.id)).toEqual({ line: before.line.toReversed(), text: before.text })
    expect(edge(bent.id).source).toEqual({ nodeId: bent.target.nodeId, side: 'auto' })
    expect(toasts()).toEqual([`Reversed: it now goes from Coding agent to New ticket. ${shortcutLabel('edit.undo') ?? 'Undo'} turns it back.`])
  })

  it('says so where a line could not stay: a connector between two layers of “layered-system” with its bend point dragged', () => {
    const sample = loadSample('layered-system')!
    sample.edges.e_web_app_to_api_gateway.waypoints = [{ x: -240, z: -540 }]
    resetApp(sample)
    useUI.setState({ appMode: 'basic' })
    const before = drawn('e_web_app_to_api_gateway')
    select([], ['e_web_app_to_api_gateway'])
    reverseConnectors()
    expect(drawn('e_web_app_to_api_gateway').line).not.toEqual(before.line.toReversed())
    expect(toasts()).toEqual([`Reversed: it now goes from API gateway to Web app. Its line could not stay where it was. ${shortcutLabel('edit.undo') ?? 'Undo'} turns it back.`])
  })

  /** “changed”, Reviewer to Coding agent, of the example, bent by hand as `bend` says; answers its id. */
  function bent(bend: (edge: EdgeItem, from: Vec2, to: Vec2) => void): string {
    const sample = loadSample('ticket-to-pull-request')!
    const name = (id: string) => sample.nodes[id].label.split('\n')[0]
    const changed = Object.values(sample.edges).find((e) => name(e.source.nodeId) === 'Reviewer' && name(e.target.nodeId) === 'Coding agent')!
    bend(changed, sample.nodes[changed.source.nodeId].position, sample.nodes[changed.target.nodeId].position)
    resetApp(sample)
    return changed.id
  }
  const threeOffTheirLegs = (edge: EdgeItem, from: Vec2, to: Vec2) =>
    Object.assign(edge, { routing: 'orthogonal', labelAlong: 0.27135, waypoints: [{ x: from.x + 40, z: from.z + 150 }, { x: (from.x + to.x) / 2 + 60, z: from.z + 190 }, { x: to.x + 170, z: to.z + 60 }] })
  const BENT: Array<[string, (edge: EdgeItem, from: Vec2, to: Vec2) => void]> = [
    [
      'three bend points off their legs, a placed text and both ends pinned',
      (edge, from, to) => {
        threeOffTheirLegs(edge, from, to)
        edge.source = { nodeId: edge.source.nodeId, side: 's', offset: 0.4 }
        edge.target = { nodeId: edge.target.nodeId, side: 'e', offset: -0.5 }
      },
    ],
    ['the same three bend points, its ends left to the app', threeOffTheirLegs],
    ['one bend point dragged off both its lines', (edge, from, to) => Object.assign(edge, { routing: 'orthogonal', labelAlong: 0.5, waypoints: [{ x: (from.x + to.x) / 2 + 37, z: (from.z + to.z) / 2 + 90 }] })],
    ['one bend point dragged off its lines and no place set for its text', (edge, from, to) => Object.assign(edge, { routing: 'orthogonal', waypoints: [{ x: (from.x + to.x) / 2 - 80, z: (from.z + to.z) / 2 + 60 }] })],
    // The line then leaves Reviewer along its outline, as no walk arrives at a shape: its corners alone do not hold it.
    ['its first bend point dragged close beside the shape it leaves', (edge, from) => Object.assign(edge.waypoints![0], { x: from.x - 60, z: from.z - 20 })],
  ]

  it.each(BENT)('keeps a right-angled connector with %s on the line it is drawn along, its text where it stood, and so again at a second press', (_, bend) => {
    const id = bent(bend)
    const before = drawn(id)
    select([], [id])
    reverseConnectors()
    expect(drawn(id)).toEqual({ line: before.line.toReversed(), text: before.text })
    reverseConnectors()
    expect(drawn(id)).toEqual(before)
  })

  it('keeps a line with a bend point in the room another shape keeps round itself: the bend point stays, between the corners', () => {
    // Round that shape the router leads a stretch between two corners anew; it leaves a stretch that ends in its room.
    const sample = loadSample('ai-software-factory')!
    const id = 'e_self_learning_to_planning'
    const held = { x: 120, z: -100 }
    Object.assign(sample.edges[id].waypoints![0], held)
    resetApp(sample)
    const before = drawn(id)
    select([], [id])
    reverseConnectors()
    expect(drawn(id)).toEqual({ line: before.line.toReversed(), text: before.text })
    expect(edge(id).waypoints).toContainEqual(held)
  })

  it('keeps a text that the app placed where it stood, between two shapes side by side and not quite level: the app would put it on the other of two equally long legs', () => {
    const made = sampleDocument()
    made.nodes.b.position.z = 30
    made.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: 'passed' })
    resetApp(made)
    const before = drawn('ab')
    /** How far the text stands from where it stood: its place is stored at five decimals of the line's length. */
    const textMoved = () => {
      const [was, is] = [before.text!, drawn('ab').text!].map((at) => at.split(' ').map(Number))
      return Math.hypot(is[0] - was[0], is[1] - was[1], is[2] - was[2])
    }
    const byScript = applyOps(doc(), [{ op: 'updateConnector', connector: 'ab', reverse: true }], { interface: 'basic' })
    select([], ['ab'])
    reverseConnectors()
    expect(drawn('ab').line).toEqual(before.line.toReversed())
    expect(textMoved()).toBeLessThan(0.2)
    // Its place is one that was chosen from then on, for a script as for the app, and the script is told it.
    expect(edge('ab').labelAlong).toBeGreaterThan(0.5)
    expect(byScript.doc.edges.ab).toEqual(edge('ab'))
    expect(byScript.results[0]).toMatchObject({ labelAlong: edge('ab').labelAlong })
    reverseConnectors()
    expect(drawn('ab').line).toEqual(before.line)
    expect(textMoved()).toBeLessThan(0.2)
  })

  it('writes for such a connector what a script\u2019s "reverse" writes: the line stands for a script too', () => {
    const id = bent(BENT[2][1])
    const byScript = applyOps(doc(), [{ op: 'updateConnector', connector: id, reverse: true }], { interface: 'factory' }).doc
    select([], [id])
    reverseConnectors()
    expect(edge(id).waypoints?.length).toBeGreaterThan(1)
    expect(edge(id)).toEqual(byScript.edges[id])
  })

  it('gives such a connector back as it was, bend point for bend point, by one Undo', () => {
    const id = bent(BENT[2][1])
    const before = structuredClone(edge(id))
    select([], [id])
    reverseConnectors()
    expect(edge(id).waypoints?.length).toBeGreaterThan(1)
    useDoc.getState().undo()
    expect(edge(id)).toEqual(before)
  })
})

describe('"Reverse connector direction" while the phase shown draws the connector without its bend points', () => {
  const planOf = (id: string): Vec2[] => getRoutes(doc()).get(id)!.points.map(({ x, z }) => ({ x, z }))

  afterEach(() => showPhase(null))

  it('turns the connector in every phase and loses no bend point: Today draws it along the line it had, turned', () => {
    resetApp(bentFixture())
    useUI.setState({ appMode: 'factory', factoryView: 'phases' })
    const before = planOf(BENT)
    select([], [BENT])
    showPhase(PILOT)
    expect(useUI.getState().phaseHolds?.phase).toBe(PILOT)
    reverseConnectors()
    expect(doc().edges[BENT]).toMatchObject({ source: { nodeId: 'n_manual_deploy' }, target: { nodeId: 'n_review' } })
    for (const bend of BENDS) expect(doc().edges[BENT].waypoints).toContainEqual(bend)
    expect(steps()).toBe(1)
    showPhase(TODAY)
    expect(planOf(BENT)).toEqual(before.reverse())
  })
})
