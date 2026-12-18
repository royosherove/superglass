import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEdge, createNode } from '../../model/defaults'
import { ABC_WITH_MARKS_THAT_GO, markOf, TEXT_THAT_STAYS } from '../../model/testing/unseenMarks'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { cleanLabel, commitLabel, currentLabel, justCreatedText, keepLabel, takeBackCreation, wouldRemove } from './labelCommit'

const s = () => useDoc.getState()
let layer = ''

beforeEach(() => {
  s().newDocument('Test')
  layer = s().doc.layers[0].id
})

/** A shape that was there before: made, and then one other step, so that it is not what the latest step made. */
function shapeFromBefore(label: string): string {
  const id = s().addNode({ layerId: layer, label })
  s().updateNode(id, { rotation: 15 })
  return id
}

describe('cleanLabel', () => {
  it('keeps line breaks inside the text and drops the space around it', () => {
    expect(cleanLabel('  Order  \r\n service \n\n')).toBe('Order\n service')
    expect(cleanLabel('one\rtwo')).toBe('one\ntwo')
    expect(cleanLabel(' \n ')).toBe('')
  })

  it('drops the marks that nobody sees, as a file does when it is read', () => {
    expect(cleanLabel(ABC_WITH_MARKS_THAT_GO)).toBe('abc')
    expect(cleanLabel(`Order ${markOf(0x00)}\nservice`)).toBe('Order\nservice')
  })

  it('reads a form feed between two words as a blank', () => {
    expect(cleanLabel(`a${markOf(0x0c)}b`)).toBe('a b')
  })

  it('keeps a text that a person wrote letter for letter', () => {
    expect(cleanLabel(TEXT_THAT_STAYS)).toBe(TEXT_THAT_STAYS)
  })
  it('trims the blanks at the end of every line as the plain pattern does: every text of up to six units of a blank, a tab, a letter and a line break', () => {
    const units = [' ', '\t', 'a', '\n']
    let texts = ['']
    let differ = 0
    let seen = 0
    for (let length = 0; length <= 6; length++) {
      for (const text of texts) {
        seen += 1
        const plain = text.replace(/[ \t]+$/gm, '').trim()
        if (cleanLabel(text) !== plain) differ += 1
      }
      texts = texts.flatMap((text) => units.map((unit) => text + unit))
    }
    expect({ seen, differ }).toEqual({ seen: 5461, differ: 0 })
  })
})

describe('commitLabel', () => {
  it('writes a changed label of a shape that was there before as one undo step', () => {
    const id = shapeFromBefore('Before')
    const steps = s().past.length
    expect(commitLabel({ type: 'node', id }, 'After ')).toBe('changed')
    expect(s().doc.nodes[id].label).toBe('After')
    expect(s().past.length).toBe(steps + 1)
    s().undo()
    expect(s().doc.nodes[id].label).toBe('Before')
  })

  it('writes a label without the marks that nobody sees', () => {
    const id = shapeFromBefore('Before')
    expect(commitLabel({ type: 'node', id }, ABC_WITH_MARKS_THAT_GO)).toBe('changed')
    expect(s().doc.nodes[id].label).toBe('abc')
  })

  it('adds no undo step when nothing changed', () => {
    const id = s().addNode({ layerId: layer, label: 'Same' })
    const steps = s().past.length
    expect(commitLabel({ type: 'node', id }, 'Same')).toBe('unchanged')
    expect(commitLabel({ type: 'node', id }, '  Same\n')).toBe('unchanged')
    expect(s().past.length).toBe(steps)
  })

  it('does not rewrite an untouched label just because it was stored untidily', () => {
    const id = s().addNode({ layerId: layer, label: 'Padded  ' })
    const steps = s().past.length
    expect(commitLabel({ type: 'node', id }, 'Padded  ')).toBe('unchanged')
    expect(s().doc.nodes[id].label).toBe('Padded  ')
    expect(s().past.length).toBe(steps)
  })

  it('lets an ordinary shape have no label', () => {
    const id = s().addNode({ layerId: layer, label: 'Box' })
    expect(commitLabel({ type: 'node', id }, '')).toBe('changed')
    expect(s().doc.nodes[id].label).toBe('')
  })

  it('removes a free-text shape that was emptied, undoably', () => {
    const id = s().addNode({ layerId: layer, kind: 'text', label: 'Text' })
    expect(commitLabel({ type: 'node', id }, '   ')).toBe('removed')
    expect(s().doc.nodes[id]).toBeUndefined()
    s().undo()
    expect(s().doc.nodes[id].label).toBe('Text')
  })

  it('removes a free-text shape whose text is only marks that nobody sees', () => {
    const id = s().addNode({ layerId: layer, kind: 'text', label: 'Text' })
    expect(wouldRemove({ type: 'node', id }, markOf(0x2060))).toBe(true)
    expect(commitLabel({ type: 'node', id }, markOf(0x2060))).toBe('removed')
    expect(s().doc.nodes[id]).toBeUndefined()
  })

  it('keeps a locked free-text shape even when emptied', () => {
    const id = s().addNode({ layerId: layer, kind: 'text', label: 'Text' })
    s().updateNode(id, { locked: true })
    expect(commitLabel({ type: 'node', id }, '')).toBe('changed')
    expect(s().doc.nodes[id].label).toBe('')
  })

  it('writes connector labels', () => {
    const a = s().addNode({ layerId: layer })
    const b = s().addNode({ layerId: layer, x: 300 })
    const id = s().addEdge({ source: a, target: b })!
    const steps = s().past.length
    expect(commitLabel({ type: 'edge', id }, 'calls')).toBe('changed')
    expect(s().doc.edges[id].label).toBe('calls')
    expect(commitLabel({ type: 'edge', id }, 'calls')).toBe('unchanged')
    expect(s().past.length).toBe(steps + 1)
  })

  it('reports items that no longer exist', () => {
    expect(commitLabel({ type: 'node', id: 'gone' }, 'x')).toBe('missing')
    expect(commitLabel({ type: 'edge', id: 'gone' }, 'x')).toBe('missing')
    expect(currentLabel({ type: 'node', id: 'gone' })).toBeNull()
  })
})

describe.each(['factory', 'basic'] as const)('a new shape and its first name (the interface: %s)', (appMode) => {
  beforeEach(() => useUI.setState({ appMode }))
  afterEach(() => useUI.setState({ appMode: 'factory' }))

  const name = (id: string, text: string) => commitLabel({ type: 'node', id }, text)

  it('are one undo step: Undo takes the shape with its name, Redo brings both', () => {
    const before = s().doc
    const id = s().addNode({ layerId: layer, concept: 'queue' })
    const steps = s().past.length
    expect(name(id, 'Deploy')).toBe('changed')
    expect(s().doc.nodes[id].label).toBe('Deploy')
    expect(s().past.length).toBe(steps)
    s().undo()
    expect(s().doc).toBe(before)
    s().redo()
    expect(s().doc.nodes[id].label).toBe('Deploy')
  })

  it('are one step with the connector the shape came joined by: one Undo takes all three, one Redo brings them', () => {
    const from = s().addNode({ layerId: layer, label: 'Triage agent' })
    const joined = createNode({ layerId: layer, concept: 'queue', x: 300 })
    const connector = createEdge({ source: from, target: joined.id })
    s().apply((draft) => {
      draft.nodes[joined.id] = joined
      draft.edges[connector.id] = connector
    })
    const steps = s().past.length
    expect(name(joined.id, 'Deploy')).toBe('changed')
    expect(s().past.length).toBe(steps)
    s().undo()
    expect(s().doc.nodes[joined.id]).toBeUndefined()
    expect(s().doc.edges[connector.id]).toBeUndefined()
    expect(s().doc.nodes[from].label).toBe('Triage agent')
    s().redo()
    expect(s().doc.nodes[joined.id].label).toBe('Deploy')
    expect(s().doc.edges[connector.id]).toBeDefined()
  })

  it('make a second name a step of its own, also at once with nothing done between', () => {
    const id = s().addNode({ layerId: layer, concept: 'queue' })
    name(id, 'Deploy')
    const steps = s().past.length
    expect(name(id, 'Deploy queue')).toBe('changed')
    expect(s().past.length).toBe(steps + 1)
    s().undo()
    expect(s().doc.nodes[id].label).toBe('Deploy')
  })

  it('make a second name a step of its own after Undo and Redo too', () => {
    const id = s().addNode({ layerId: layer, concept: 'queue' })
    name(id, 'Deploy')
    s().undo()
    s().redo()
    const steps = s().past.length
    name(id, 'Deploy queue')
    expect(s().past.length).toBe(steps + 1)
    s().undo()
    expect(s().doc.nodes[id].label).toBe('Deploy')
  })

  it('leave a name written after another step a step of its own', () => {
    const id = s().addNode({ layerId: layer, concept: 'queue' })
    s().updateNode(id, { position: { x: 200, z: 0 } })
    const steps = s().past.length
    name(id, 'Deploy')
    expect(s().past.length).toBe(steps + 1)
  })

  it('take the first name typed later, when the given name was kept and nothing was done between', () => {
    const before = s().doc
    const id = s().addNode({ layerId: layer, concept: 'queue' })
    const given = s().doc.nodes[id].label
    expect(name(id, given)).toBe('unchanged')
    name(id, 'Deploy')
    s().undo()
    expect(s().doc).toBe(before)
  })

  it('take a name that was kept in the document along the way', () => {
    const before = s().doc
    const id = s().addNode({ layerId: layer, concept: 'queue' })
    const given = s().doc.nodes[id].label
    const steps = s().past.length
    keepLabel({ type: 'node', id }, 'Dep')
    expect(commitLabel({ type: 'node', id }, 'Deploy', { from: given })).toBe('changed')
    expect(s().past.length).toBe(steps)
    s().undo()
    expect(s().doc).toBe(before)
  })

  it('hold for each shape of a step that made several: a second name of any of them is a step of its own', () => {
    const first = createNode({ layerId: layer, concept: 'queue' })
    const second = createNode({ layerId: layer, concept: 'queue', x: 300 })
    s().apply((draft) => {
      draft.nodes[first.id] = first
      draft.nodes[second.id] = second
    })
    const steps = s().past.length
    name(first.id, 'Build')
    name(second.id, 'Deploy')
    expect(s().past.length).toBe(steps)
    name(first.id, 'Build queue')
    expect(s().past.length).toBe(steps + 1)
  })

  it('leave a free text as it always was: its words are a step of their own', () => {
    const text = s().addNode({ layerId: layer, kind: 'text' })
    const given = s().doc.nodes[text].label
    const steps = s().past.length
    name(text, 'Ask the customer first')
    expect(s().past.length).toBe(steps + 1)
    s().undo()
    expect(s().doc.nodes[text].label).toBe(given)
  })
})

describe('keepLabel', () => {
  it('writes the text typed so far without the marks that nobody sees', () => {
    const id = s().addNode({ layerId: layer, label: 'Before' })
    expect(keepLabel({ type: 'node', id }, ABC_WITH_MARKS_THAT_GO)).toBe(true)
    expect(s().doc.nodes[id].label).toBe('abc')
  })

  it('writes the text typed so far without an undo step', () => {
    const id = s().addNode({ layerId: layer, label: 'Before' })
    const steps = s().past.length
    expect(keepLabel({ type: 'node', id }, 'Before and af')).toBe(true)
    expect(s().doc.nodes[id].label).toBe('Before and af')
    expect(s().past.length).toBe(steps)
    expect(s().dirty).toBe(true)
    // Nothing new to keep.
    expect(keepLabel({ type: 'node', id }, 'Before and af ')).toBe(false)
  })

  it('lets the edit of a shape that was there before still be one undo step, back to where it began', () => {
    const id = shapeFromBefore('Before')
    const steps = s().past.length
    keepLabel({ type: 'node', id }, 'Half')
    expect(commitLabel({ type: 'node', id }, 'After', { from: 'Before' })).toBe('changed')
    expect(s().past.length).toBe(steps + 1)
    s().undo()
    expect(s().doc.nodes[id].label).toBe('Before')
    // Back to what it began with: no step at all.
    keepLabel({ type: 'node', id }, 'Half')
    expect(commitLabel({ type: 'node', id }, 'Before', { from: 'Before' })).toBe('unchanged')
    expect(s().doc.nodes[id].label).toBe('Before')
    expect(s().past.length).toBe(steps)
  })

  it('keeps connector labels too, and never removes an emptied text shape', () => {
    const a = s().addNode({ layerId: layer })
    const b = s().addNode({ layerId: layer, x: 300 })
    const edge = s().addEdge({ source: a, target: b })!
    expect(keepLabel({ type: 'edge', id: edge }, 'calls')).toBe(true)
    expect(s().doc.edges[edge].label).toBe('calls')

    const text = s().addNode({ layerId: layer, kind: 'text', label: 'Words' })
    expect(wouldRemove({ type: 'node', id: text }, '  ')).toBe(true)
    expect(keepLabel({ type: 'node', id: text }, '  ')).toBe(false)
    expect(s().doc.nodes[text].label).toBe('Words')
    expect(keepLabel({ type: 'node', id: 'gone' }, 'x')).toBe(false)
  })
})

describe('a text shape that was only just dropped', () => {
  it('is recognised by its creation being the latest step, and nothing else', () => {
    const box = s().addNode({ layerId: layer, kind: 'box' })
    expect(justCreatedText({ type: 'node', id: box })).toBeNull()
    const before = s().doc
    const text = s().addNode({ layerId: layer, kind: 'text' })
    expect(justCreatedText({ type: 'node', id: text })).toBe(before)
    // Anything done since makes it part of the diagram.
    s().updateNode(box, { label: 'Renamed' })
    expect(justCreatedText({ type: 'node', id: text })).toBeNull()
  })

  it('is not one that carries words of its own', () => {
    const text = s().addNode({ layerId: layer, kind: 'text', label: 'Pasted words' })
    expect(justCreatedText({ type: 'node', id: text })).toBeNull()
  })

  it('is taken back with its step, leaving the history as it was', () => {
    s().addNode({ layerId: layer, kind: 'box' })
    const { doc, past } = s()
    const text = s().addNode({ layerId: layer, kind: 'text' })
    const before = justCreatedText({ type: 'node', id: text })!
    expect(takeBackCreation({ type: 'node', id: text }, before)).toBe(true)
    expect(s().doc).toBe(doc)
    expect(s().past).toEqual(past)
    expect(s().future).toEqual([])
  })

  it('is left alone once the history has moved on', () => {
    const text = s().addNode({ layerId: layer, kind: 'text' })
    const before = justCreatedText({ type: 'node', id: text })!
    s().updateNode(text, { rotation: 15 })
    expect(takeBackCreation({ type: 'node', id: text }, before)).toBe(false)
    expect(s().doc.nodes[text]).toBeDefined()
  })
})
