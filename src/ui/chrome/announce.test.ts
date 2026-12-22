import { describe, expect, it } from 'vitest'
import { announcement, captionWords, settle, withWait } from './announce'
import type { StageFacts } from './announce'

function facts(patch: Partial<StageFacts> = {}): StageFacts {
  return {
    documentId: 'doc1',
    documentName: 'Delivery workflow in layers',
    depth: 0,
    inside: null,
    viewMode: '2d',
    layer: { id: 'l1', name: 'Workflow', visible: true, locked: false },
    selectedNodes: 0,
    selectedEdges: 0,
    selectionKey: '',
    shape: null,
    connector: null,
    showing: null,
    playing: false,
    appMode: 'basic',
    factoryView: 'build',
    running: false,
    keeping: null,
    ...patch,
  }
}

const one = { selectedNodes: 1, selectionKey: 'n1', shape: { name: 'Decision model', kind: 'diamond', layer: 'Workflow' } }
/** A stop at a breakpoint as the region is handed it: its sentence, and which stop it is. */
const stop = { sentence: 'Paused at Review agent: pull request 10.', nth: 1 }

describe('announcement: what a screen reader hears about the stage', () => {
  it('says nothing when nothing that matters changed', () => {
    expect(announcement(facts(), facts())).toBeNull()
    expect(announcement(facts(one), facts(one))).toBeNull()
  })

  it('names the shape that was selected: its text, what it is and the layer it is on', () => {
    expect(announcement(facts(), facts(one))).toBe('Decision model, diamond, layer Workflow, selected')
  })

  it('does not say what the shape is twice when its text is still the name of its kind', () => {
    const fresh = { selectedNodes: 1, selectionKey: 'n9', shape: { name: 'PRODUCTION ISSUE', kind: 'production issue', layer: 'Workflow' } }
    expect(announcement(facts(), facts(fresh))).toBe('PRODUCTION ISSUE, layer Workflow, selected')
  })

  it('names a connector by the shapes it joins, with its label when it has one', () => {
    const edge = { selectedEdges: 1, selectionKey: 'e1', connector: { from: 'Planner', to: 'Decision model', label: '' } }
    expect(announcement(facts(), facts(edge))).toBe('Connector from Planner to Decision model, selected')
    const labelled = { ...edge, connector: { from: 'Planner', to: 'Decision model', label: 'asks' } }
    expect(announcement(facts(), facts(labelled))).toBe('Connector from Planner to Decision model, asks, selected')
  })

  it('counts a selection of several, and says when it is gone', () => {
    expect(announcement(facts(one), facts({ selectedNodes: 3, selectionKey: 'n1 n2 n3' }))).toBe('3 shapes selected')
    expect(announcement(facts(), facts({ selectedEdges: 2, selectionKey: 'e1 e2' }))).toBe('2 connectors selected')
    expect(announcement(facts(), facts({ selectedNodes: 2, selectedEdges: 1, selectionKey: 'n1 n2 e1' }))).toBe(
      '2 shapes and 1 connector selected',
    )
    expect(announcement(facts(one), facts())).toBe('Nothing selected')
  })

  it('tells one selected shape from the next even though the count is the same', () => {
    const next = { selectedNodes: 1, selectionKey: 'n2', shape: { name: 'Planner', kind: 'agent', layer: 'Agents' } }
    expect(announcement(facts(one), facts(next))).toBe('Planner, agent, layer Agents, selected')
  })

  it('says a breakpoint on what is selected after the selection’s sentence, and says it anew when one is set there: the mark is in the canvas; one that is cleared is not said here', () => {
    const marked = { ...one, breakpoints: 1 }
    expect(announcement(facts(), facts(marked))).toBe('Decision model, diamond, layer Workflow, selected, breakpoint set')
    expect(announcement(facts({ ...one, breakpoints: 0 }), facts(marked))).toBe('Decision model, diamond, layer Workflow, selected, breakpoint set')
    expect(announcement(facts(one), facts(marked))).toBe('Decision model, diamond, layer Workflow, selected, breakpoint set')
    expect(announcement(facts(marked), facts(marked))).toBeNull()
    expect(announcement(facts(marked), facts({ ...one, breakpoints: 0 }))).toBeNull()
    // Of several shapes: on how many.
    const three = { selectedNodes: 3, selectionKey: 'n1 n2 n3' }
    expect(announcement(facts({ ...three, breakpoints: 1 }), facts({ ...three, breakpoints: 3 }))).toBe('3 shapes selected, 3 breakpoints set')
    expect(announcement(facts(), facts({ ...three, breakpoints: 1 }))).toBe('3 shapes selected, 1 breakpoint set')
    expect(announcement(facts(), facts({ ...three, breakpoints: 0 }))).toBe('3 shapes selected')
  })

  it('says which view the stage is in', () => {
    expect(announcement(facts(), facts({ viewMode: '3d' }))).toBe('3D view')
    expect(announcement(facts({ viewMode: '3d' }), facts())).toBe('2D view')
  })

  it('says which layer is active, and why drawing on it may not work', () => {
    const people = { id: 'l2', name: 'People', visible: true, locked: false }
    expect(announcement(facts(), facts({ layer: people }))).toBe('Layer People')
    expect(announcement(facts(), facts({ layer: { ...people, visible: false } }))).toBe('Layer People, hidden')
    expect(announcement(facts(), facts({ layer: { ...people, locked: true } }))).toBe('Layer People, locked')
    expect(announcement(facts(), facts({ layer: { ...people, name: ' ' } }))).toBe('Unnamed layer')
  })

  it('names the shape, not just its layer, when the selection moves to another layer', () => {
    // The active layer follows the selection (Tab onto the next layer, a click on a shape of another layer).
    const agents = { id: 'l2', name: 'Agents', visible: true, locked: false }
    const agent = { selectedNodes: 1, selectionKey: 'n7', shape: { name: 'AGENT', kind: 'always-on agent', layer: 'Agents' }, layer: agents }
    expect(announcement(facts(one), facts(agent))).toBe('AGENT, always-on agent, layer Agents, selected')
    expect(announcement(facts(), facts(agent))).toBe('AGENT, always-on agent, layer Agents, selected')
    // Several at once, or a connector, are news too; the layer is where they took the active layer along.
    expect(announcement(facts(one), facts({ selectedNodes: 2, selectionKey: 'n7 n8', layer: agents }))).toBe('2 shapes selected')
    // Changing the layer with nothing selected, or letting go of the selection on the way, is about the layer.
    expect(announcement(facts(one), facts({ layer: agents }))).toBe('Layer Agents')
    // The same shape still selected while the active layer changes under it: the layer is what changed.
    expect(announcement(facts(one), facts({ ...one, layer: agents }))).toBe('Layer Agents')
  })

  it('does not say "layer" twice over for a layer whose name already says it', () => {
    const fresh = { id: 'l4', name: 'Layer 4', visible: true, locked: false }
    expect(announcement(facts(), facts({ layer: fresh }))).toBe('Layer 4')
    expect(announcement(facts(), facts({ layer: { ...fresh, locked: true } }))).toBe('Layer 4, locked')
    expect(announcement(facts({ layer: fresh }), facts({ layer: { ...fresh, visible: false } }))).toBe('Layer 4 hidden')
    expect(announcement(facts({ layer: fresh }), facts({ layer: { ...fresh, locked: true } }))).toBe('Layer 4 locked')
    expect(announcement(facts({ layer: fresh }), facts({ layer: { ...fresh, name: 'Data layer', visible: false } }))).toBe('Data layer hidden')
    const box = { selectedNodes: 1, selectionKey: 'n3', shape: { name: 'Box', kind: 'rounded box', layer: 'Layer 1' } }
    expect(announcement(facts(), facts(box))).toBe('Box, rounded box, Layer 1, selected')
    // A name that merely contains the letters is still introduced.
    expect(announcement(facts(), facts({ layer: { ...fresh, name: 'Players' } }))).toBe('Layer Players')
  })

  it('says when the active layer is hidden, shown, locked or unlocked', () => {
    const layer = { id: 'l1', name: 'Workflow', visible: true, locked: false }
    expect(announcement(facts(), facts({ layer: { ...layer, visible: false } }))).toBe('Layer Workflow hidden')
    expect(announcement(facts({ layer: { ...layer, visible: false } }), facts())).toBe('Layer Workflow shown')
    expect(announcement(facts(), facts({ layer: { ...layer, locked: true } }))).toBe('Layer Workflow locked')
    expect(announcement(facts({ layer: { ...layer, locked: true } }), facts())).toBe('Layer Workflow unlocked')
  })

  it('announces the diagram inside a shape being opened and left (finding exploding-15)', () => {
    const inside = facts({ depth: 1, inside: 'Inside CI', layer: { id: 'x1', name: 'Layer 1', visible: true, locked: false } })
    expect(announcement(facts(one), inside)).toBe('Opened Inside CI')
    expect(announcement(inside, facts())).toBe('Back in Delivery workflow in layers')
    // One level up from a diagram two deep is another inner diagram, named for what it is.
    const deeper = facts({ depth: 2, inside: 'Inside the runner' })
    expect(announcement(inside, deeper)).toBe('Opened Inside the runner')
    expect(announcement(deeper, inside)).toBe('Back in Inside CI')
    // Renaming the open diagram is not a move.
    expect(announcement(inside, { ...inside, inside: 'Continuous integration' })).toBeNull()
  })

  it('announces another document coming onto the stage, ahead of everything that changes with it', () => {
    const other = facts({ documentId: 'doc2', documentName: 'Checkout', viewMode: '3d', layer: null, playing: true })
    expect(announcement(facts(one), other)).toBe('Opened Checkout')
  })

  it('says when only some shapes are shown, and when everything is again', () => {
    const some = facts({ showing: { shown: 12, total: 41 } })
    expect(announcement(facts(), some)).toBe('Showing only 12 of 41 shapes')
    expect(announcement(some, facts({ showing: { shown: 3, total: 41 } }))).toBe('Showing only 3 of 41 shapes')
    expect(announcement(some, facts())).toBe('Showing everything')
    // Show only lets go of what is no longer shown; the reason is said, not the consequence.
    expect(announcement(facts(one), some)).toBe('Showing only 12 of 41 shapes')
  })

  it('says when the data flow starts and pauses', () => {
    expect(announcement(facts(), facts({ playing: true }))).toBe('Data flow playing')
    expect(announcement(facts({ playing: true }), facts())).toBe('Data flow paused')
  })

  it('says when the scenario starts and pauses, in the AI factory interface', () => {
    const factory = facts({ appMode: 'factory' })
    expect(announcement(factory, { ...factory, running: true })).toBe('Scenario playing')
    expect(announcement({ ...factory, running: true }, factory)).toBe('Scenario paused')
    // A shape that was selected in the same breath is the news, as with the data flow.
    expect(announcement(factory, { ...factory, ...one, running: true })).toBe('Decision model, diamond, layer Workflow, selected')
  })

  it('says that the scenario is at the end when a run has played out, and that it is paused at a pause', () => {
    const factory = facts({ appMode: 'factory' })
    const playing = { ...factory, running: true }
    expect(announcement(playing, { ...factory, atEnd: true })).toBe('Scenario at the end')
    expect(announcement(playing, { ...factory, atEnd: false })).toBe('Scenario paused')
    // A playhead that a person moves to the end of a paused run is no news, and Play from the end is.
    expect(announcement(factory, { ...factory, atEnd: true })).toBeNull()
    expect(announcement({ ...factory, atEnd: true }, { ...playing, atEnd: true })).toBe('Scenario playing')
    // A stop at a breakpoint says its own sentence, at the end of a run too.
    expect(announcement(playing, { ...factory, atEnd: true, stop })).toBe(stop.sentence)
  })

  it('says where a run stopped at a breakpoint in the place of “Scenario paused”, and where the data flow did in the place of “Data flow paused”', () => {
    const factory = facts({ appMode: 'factory' })
    expect(announcement({ ...factory, running: true }, { ...factory, stop })).toBe(stop.sentence)
    const flow = { sentence: 'Paused at Analytics: a packet arrived.', nth: 1 }
    expect(announcement(facts({ playing: true }), facts({ stop: flow }))).toBe(flow.sentence)
  })

  it('says the next stop with nothing else turned, also one that reads like the stop before it; a stop that stands is said once', () => {
    const at = facts({ appMode: 'factory', stop })
    expect(announcement(at, { ...at, stop: { sentence: 'Paused at Review agent: pull request 11.', nth: 2 } })).toBe('Paused at Review agent: pull request 11.')
    expect(announcement(at, { ...at, stop: { ...stop, nth: 2 } })).toBe(stop.sentence)
    expect(announcement(at, { ...at, stop: { ...stop } })).toBeNull()
  })

  it('says nothing for a stop that ended, and “Scenario playing” as the run goes on from one', () => {
    const at = facts({ appMode: 'factory', stop })
    expect(announcement(at, { ...at, stop: null })).toBeNull()
    expect(announcement(at, { ...at, stop: null, running: true })).toBe('Scenario playing')
    expect(announcement(facts({ stop }), facts({ playing: true }))).toBe('Data flow playing')
  })

  it('says a selection that turns in the same change as a stop, and a diagram that opens in it, ahead of the stop', () => {
    const playing = facts({ appMode: 'factory', running: true })
    expect(announcement(playing, { ...playing, ...one, running: false, stop })).toBe('Decision model, diamond, layer Workflow, selected')
    expect(announcement(playing, { ...playing, depth: 1, inside: 'Review', running: false, stop })).toBe('Opened Review')
  })

  it('says which interface is in use when it changes, and the view that is open in AI factory', () => {
    const basic = facts()
    expect(announcement(basic, facts({ appMode: 'factory', factoryView: 'simulate' }))).toBe('AI factory interface, Simulate view')
    expect(announcement(facts({ appMode: 'factory', factoryView: 'simulate' }), basic)).toBe('Basic interface')
    // What stops with the interface that is left is explained by the change, and is not said for itself.
    expect(announcement(facts({ appMode: 'factory', running: true }), basic)).toBe('Basic interface')
    expect(announcement(facts({ playing: true }), facts({ appMode: 'factory' }))).toBe('AI factory interface, Build view')
  })

  it('names the AI factory view that was opened, and says nothing of a view while Basic is in use', () => {
    const build = facts({ appMode: 'factory', factoryView: 'build' })
    expect(announcement(build, { ...build, factoryView: 'story' })).toBe('Story view')
    expect(announcement({ ...build, factoryView: 'story' }, { ...build, factoryView: 'observe' })).toBe('Observe view')
    expect(announcement(facts({ factoryView: 'build' }), facts({ factoryView: 'story' }))).toBeNull()
    // Going from flat to 3D is still said in the words it always was.
    expect(announcement(build, { ...build, viewMode: '3d' })).toBe('3D view')
  })

  it('names the fifth view by the word on its tab', () => {
    const build = facts({ appMode: 'factory', factoryView: 'build' })
    expect(announcement(build, { ...build, factoryView: 'bottleneck' })).toBe('Bottleneck view')
    expect(announcement(facts(), facts({ appMode: 'factory', factoryView: 'bottleneck' }))).toBe('AI factory interface, Bottleneck view')
  })

  it('says when the signs of what work waits for are turned off and on, in AI factory alone', () => {
    const on = facts({ appMode: 'factory', waits: true })
    expect(announcement(on, { ...on, waits: false })).toBe('The signs for waiting work: hidden')
    expect(announcement({ ...on, waits: false }, on)).toBe('The signs for waiting work: shown')
    expect(announcement(on, on)).toBeNull()
    // Basic draws no run: nothing is said of the switch there, nor where the fact is not given.
    expect(announcement(facts({ waits: true }), facts({ waits: false }))).toBeNull()
    expect(announcement(facts({ appMode: 'factory' }), facts({ appMode: 'factory', waits: false }))).toBeNull()
    // A selection that changed at the same moment is what explains more: it comes first, as for the playback.
    expect(announcement(on, { ...on, ...one, waits: false })).toBe('Decision model, diamond, layer Workflow, selected')
  })

  it('still says that work is at risk when the edit that caused it had something else to say', () => {
    // The first edit in an example opened from a link: a shape is dropped (and selected), and nothing is kept.
    const risk = 'Not kept: save to a file'
    const first = settle(facts(), facts({ ...one, keeping: risk }))
    expect(first.sentence).toBe('Decision model, diamond, layer Workflow, selected')
    expect(first.owed).toBe(true)
    // Esc lets go of the selection: still not the turn of the warning, and still owed.
    const second = settle(first.facts, facts({ keeping: risk }))
    expect(second.sentence).toBe('Nothing selected')
    expect(second.owed).toBe(true)
    // Nothing else to say: now it is said, once.
    const third = settle(second.facts, facts({ keeping: risk }))
    expect(third).toMatchObject({ sentence: risk, owed: false })
    expect(settle(third.facts, facts({ keeping: risk }))).toMatchObject({ sentence: null, owed: false })
  })

  it('still says a stop that lost its turn: it stays owed, waits while the sentence said in its place is read, and is said once at the next turn; one that ended meanwhile is owed no more', () => {
    // The stop is in a diagram that is not open: the stage goes there in the same change, and "Opened" explains more.
    const playing = facts({ appMode: 'factory', running: true })
    const there = { ...playing, depth: 1, inside: 'Review', running: false, stop }
    const first = settle(playing, there)
    expect(first).toMatchObject({ sentence: 'Opened Review', owed: true })
    expect(settle(first.facts, there, true)).toMatchObject({ sentence: null, owed: true })
    const second = settle(first.facts, there)
    expect(second).toMatchObject({ sentence: stop.sentence, owed: false })
    expect(settle(second.facts, there)).toMatchObject({ sentence: null, owed: false })
    expect(settle(first.facts, { ...there, stop: null, running: true })).toMatchObject({ sentence: 'Scenario playing', owed: false })
    // Where the diagram is kept is owed beside it: the stop first, then that.
    const risk = 'Not kept: save to a file'
    const both = settle(playing, { ...there, keeping: risk })
    const next = settle(both.facts, { ...there, keeping: risk })
    expect(next).toMatchObject({ sentence: stop.sentence, owed: true })
    expect(settle(next.facts, { ...there, keeping: risk })).toMatchObject({ sentence: risk, owed: false })
  })

  it('holds the warning back while the sentence it made way for is still being read', () => {
    const risk = 'Not kept: save to a file'
    const first = settle(facts(), facts({ ...one, keeping: risk }))
    // A change with nothing of its own to say, a moment later (the name of the new shape being typed).
    const held = settle(first.facts, facts({ ...one, keeping: risk }), true)
    expect(held).toMatchObject({ sentence: null, owed: true })
    // Something else is said whether or not the news is held.
    expect(settle(held.facts, facts({ keeping: risk }), true)).toMatchObject({ sentence: 'Nothing selected', owed: true })
    // Its time has come.
    expect(settle(held.facts, facts({ ...one, keeping: risk }))).toMatchObject({ sentence: risk, owed: false })
  })

  it('owes nothing when the kept state was what was said, or when it stopped being news', () => {
    const risk = 'Not kept: save to a file'
    // An edit that leaves the selection alone (a nudge) says the warning straight away.
    expect(settle(facts(one), facts({ ...one, keeping: risk }))).toMatchObject({ sentence: risk, owed: false })
    // Going quiet again is not news, whatever else is said.
    const quiet = settle(facts({ keeping: risk }), facts(one))
    expect(quiet).toMatchObject({ sentence: 'Decision model, diamond, layer Workflow, selected', owed: false })
    expect(quiet.facts.keeping).toBeNull()
    // News that changed while it waited is said as it stands now.
    const waiting = settle(facts(), facts({ ...one, keeping: risk }))
    expect(settle(waiting.facts, facts({ ...one, keeping: 'Saved to a file' }))).toMatchObject({ sentence: 'Saved to a file', owed: false })
  })

  it('says where the diagram is kept when that became worth saying, and not when it stopped being', () => {
    expect(announcement(facts(), facts({ keeping: 'Not kept: save to a file' }))).toBe('Not kept: save to a file')
    expect(announcement(facts({ keeping: 'Not kept: save to a file' }), facts({ keeping: 'Saved to a file' }))).toBe('Saved to a file')
    expect(announcement(facts({ keeping: 'Saved to a file' }), facts())).toBeNull()
  })
})

describe('withWait: the stage’s sentence and the sentence of a wait as one message', () => {
  const WAIT = 'Reviewers holds up 403: closed until Mon 09:00.'

  it('says the stage’s sentence first, as a sentence, then the wait’s', () => {
    expect(withWait('Reviewers, agent, layer People, selected', WAIT)).toBe('Reviewers, agent, layer People, selected. Reviewers holds up 403: closed until Mon 09:00.')
    expect(withWait('Opened Checkout.', WAIT)).toBe('Opened Checkout. Reviewers holds up 403: closed until Mon 09:00.')
  })

  it('is either alone when the other is not there, and nothing when neither is', () => {
    expect(withWait(null, WAIT)).toBe(WAIT)
    expect(withWait('3D view', null)).toBe('3D view')
    expect(withWait('3D view', '')).toBe('3D view')
    expect(withWait(null, null)).toBeNull()
    expect(withWait('', '')).toBeNull()
  })
})

describe('announcement: the point of a picked loop in hand', () => {
  const none = { loopPoints: { inHand: null, of: 3 } }
  const second = { loopPoints: { inHand: 2, of: 3 } }

  it('says each point that comes in hand by its place along the line and of how many, however it came there', () => {
    expect(announcement(facts(none), facts(second))).toBe('Point 2 of 3 of the loop, in hand')
    expect(announcement(facts(second), facts({ loopPoints: { inHand: 3, of: 3 } }))).toBe('Point 3 of 3 of the loop, in hand')
    // The point that Delete leaves in hand, and a point that is added: the place may be the same, the count is another.
    expect(announcement(facts(second), facts({ loopPoints: { inHand: 2, of: 2 } }))).toBe('Point 2 of 2 of the loop, in hand')
    expect(announcement(facts(second), facts({ loopPoints: { inHand: 2, of: 4 } }))).toBe('Point 2 of 4 of the loop, in hand')
    // A loop that is picked with its point taken in the same moment.
    expect(announcement(facts(), facts(second))).toBe('Point 2 of 3 of the loop, in hand')
  })

  it('says once that no point is in hand when the point is let go and the loop stays picked, and nothing while the same point stays in hand', () => {
    expect(announcement(facts(second), facts(none))).toBe('No point in hand')
    expect(announcement(facts(second), facts(second))).toBeNull()
    expect(announcement(facts(none), facts({ loopPoints: { inHand: null, of: 2 } }))).toBeNull()
  })

  it('says nothing of a point when a loop is picked with none in hand or let go, and what explains more is said in its place', () => {
    expect(announcement(facts(), facts(none))).toBeNull()
    expect(announcement(facts(second), facts())).toBeNull()
    expect(announcement(facts(second), facts({ loopPoints: null }))).toBeNull()
    expect(announcement(facts(second), facts(one))).toBe('Decision model, diamond, layer Workflow, selected')
    expect(announcement(facts(second), facts({ viewMode: '3d', loopPoints: { inHand: null, of: 0 } }))).toBe('3D view')
  })
})

describe('captionWords: the caption on the stage, as a screen reader hears it', () => {
  it('says the title, then the text', () => {
    expect(captionWords({ title: 'Step 4 of 12', text: 'The reviewer sends it back with changes.' })).toBe('Step 4 of 12. The reviewer sends it back with changes.')
  })

  it('does not end a title twice, and says a caption that has only one of the two', () => {
    expect(captionWords({ title: 'What now?', text: 'It waits.' })).toBe('What now? It waits.')
    expect(captionWords({ title: 'Review:', text: 'two days' })).toBe('Review: two days')
    expect(captionWords({ text: 'It waits.' })).toBe('It waits.')
    expect(captionWords({ title: 'The end', text: '' })).toBe('The end.')
  })

  it('puts each on one line', () => {
    expect(captionWords({ title: ' Step\n 4 ', text: 'It  waits\nhere. ' })).toBe('Step 4. It waits here.')
  })

  it('is nothing for no caption and for an empty one', () => {
    expect(captionWords(null)).toBeNull()
    expect(captionWords(undefined)).toBeNull()
    expect(captionWords({ text: '   ' })).toBeNull()
    expect(captionWords({ title: ' ', text: '' })).toBeNull()
  })
})


describe('a picked band, bar or Sankey, read out', () => {
  const SAID = '“Budget”: takes in $100, sends on $80. $20 goes no further.'
  const bar = { selectedNodes: 1, selectionKey: 'Budget', shape: { name: 'Budget', kind: 'box', layer: 'Workflow' }, sankey: SAID, sankeyAmounts: '100 80' }

  it('says the words of the status line when it is picked, in the place of the sentence of a shape', () => {
    expect(announcement(facts(), facts(bar))).toBe(SAID)
    expect(announcement(facts(one), facts(bar))).toBe(SAID)
  })

  it('says them once a pick: not again while the pick and its amounts stand', () => {
    expect(announcement(facts(bar), facts(bar))).toBeNull()
  })

  it('says them again, once, when an amount of the pick changed: the new sentence, and nothing while the new amounts stand', () => {
    const evened = { ...bar, sankey: '“Budget”: takes in $100, sends on $100.', sankeyAmounts: '100 100' }
    expect(announcement(facts(bar), facts(evened))).toBe('“Budget”: takes in $100, sends on $100.')
    expect(announcement(facts(evened), facts(evened))).toBeNull()
  })

  it.each([
    ['the dot of a band that came in sight', `${SAID} Drag its dot to bend it.`],
    ['a key that was bound anew', `${SAID} Another key changes the amount.`],
    ['a place by hand', `${SAID} By hand: 90 along, 70 across.`],
    ['a bend', `${SAID} Bend 40.`],
  ])('says nothing where the sentence differs by %s and the amounts stand', (_, sankey) => {
    expect(announcement(facts(bar), facts({ ...bar, sankey }))).toBeNull()
  })

  it('says the sentence alone after a changed amount of a bar that has a breakpoint: the breakpoint was said when it was set', () => {
    expect(announcement(facts({ ...bar, breakpoints: 1 }), facts({ ...bar, breakpoints: 1, sankeyAmounts: '100 90' }))).toBe(SAID)
  })

  it('says a breakpoint on a picked bar as a sentence after them', () => {
    expect(announcement(facts(), facts({ ...bar, breakpoints: 1 }))).toBe(`${SAID} Breakpoint set.`)
  })

  it('leaves a plain shape what it says today', () => {
    expect(announcement(facts(), facts({ ...one, sankey: null }))).toBe('Decision model, diamond, layer Workflow, selected')
  })
})
