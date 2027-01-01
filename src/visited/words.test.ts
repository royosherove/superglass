import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import { kindName } from '../model/shapeWords'
import { NOTE_TYPED_ON_ONE_LINE, NOTE_WORDS, stickyNote } from '../model/testing/documentNote'
import type { ArchDocument } from '../model/types'
import type { By, Place, Standing, Step } from './history'
import { expectNameSaidSafely } from '../testing/namesSaid'
import { standingOf } from './standing'
import { cannotHighlight, goesTo, landsNowhere, passedOver, saidOf } from './words'

function drawing(): ArchDocument {
  const doc = createDocument('Factory')
  doc.id = 'd_one'
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  doc.nodes.hook = createNode({ id: 'hook', layerId: 'base', x: 0, z: 0, label: 'Web\nhook' })
  doc.nodes.lint = createNode({ id: 'lint', layerId: 'base', x: 240, z: 0, label: 'Lint' })
  doc.nodes.bare = createNode({ id: 'bare', layerId: 'base', kind: 'diamond', x: 480, z: 0, label: '' })
  doc.edges.named = createEdge({ id: 'named', source: 'hook', target: 'lint', label: 'passed' })
  doc.edges.plain = createEdge({ id: 'plain', source: 'lint', target: 'bare' })
  return doc
}

const doc = drawing()
const at = (nodeIds: string[], edgeIds: string[] = []): Place => ({ drawing: 'd_one', way: [], nodeIds, edgeIds, said: '“as it was”' })
const NONE: Step = { to: null, passed: [] }
const standing = (stands: Standing) => () => stands
const named = () => 'AI software factory'

describe('what a place is called', () => {
  it('a shape by its text on one line, else by the name of its kind', () => {
    expect(saidOf(doc, at(['hook']))).toBe('“Web hook”')
    expect(saidOf(doc, at(['bare']))).toBe(`“${kindName(doc.nodes.bare)}”`)
  })

  it('a sticky note that is a small document by its words, a plain note of the same text as typed', () => {
    const noted = (as: 'document' | 'plain'): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, note: { ...stickyNote('base', as), id: 'note' } } })
    expect(saidOf(noted('document'), at(['note']))).toBe(`“${NOTE_WORDS}”`)
    expect(saidOf(noted('plain'), at(['note']))).toBe(`“${NOTE_TYPED_ON_ONE_LINE}”`)
  })

  it('a connector by its text, else by the two shapes it joins', () => {
    expect(saidOf(doc, at([], ['named']))).toBe('“passed”')
    expect(saidOf(doc, at([], ['plain']))).toBe(`the connector from “Lint” to “${kindName(doc.nodes.bare)}”`)
  })

  it('a name that holds the marks itself stays between them', () => {
    expectNameSaidSafely((label) => saidOf({ ...doc, nodes: { ...doc.nodes, lint: { ...doc.nodes.lint, label } } }, at(['lint'])), { whole: true })
    expectNameSaidSafely((label) => saidOf({ ...doc, edges: { ...doc.edges, named: { ...doc.edges.named, label } } }, at([], ['named'])), { whole: true })
  })

  it('several by the first and how many more', () => {
    expect(saidOf(doc, at(['lint', 'hook'], ['named']))).toBe('“Lint” and 2 more')
  })
})

describe('what a lit arrow says', () => {
  it('where it goes, by the name the item has now', () => {
    expect(goesTo('back', at(['hook']), doc, named)).toBe('Go back to “Web hook”')
    expect(goesTo('forward', at(['lint']), doc, named)).toBe('Go forward to “Lint”')
  })

  it('and the diagram, where that is not the open one', () => {
    expect(goesTo('back', { ...at(['deep']), way: ['lint'] }, drawingWithTwoHolders(), named)).toBe('Go back to “Guardrail” in “Inside Lint”')
  })

  it('and the drawing, where THAT is not the open one: the item as it was called, the drawing as it was named', () => {
    const far: Place = { ...at(['deep']), drawing: 'd_two', way: ['lint'], said: '“Guardrail”' }
    expect(goesTo('back', far, doc, named)).toBe('Go back to “Guardrail” in “AI software factory”')
    expect(goesTo('forward', far, doc, named)).toBe('Go forward to “Guardrail” in “AI software factory”')
    expectNameSaidSafely((name) => goesTo('back', far, doc, () => name), { whole: true })
  })

  it('a drawing whose name was never noted is no name: nothing stands in quotation marks for it', () => {
    const far: Place = { ...at(['deep']), drawing: 'd_two', said: '“Guardrail”' }
    expect(goesTo('back', far, doc, () => undefined)).toBe('Go back to “Guardrail” in another drawing')
  })
})

/** “Inside Lint”, which holds `deep` (Guardrail), opened by `lint` and by `hook`. */
function drawingWithTwoHolders(): ArchDocument {
  const inside = newSubDiagram('Inside Lint', 'g')
  inside.nodes.deep = createNode({ id: 'deep', layerId: inside.groundLayerId, x: 0, z: 0, label: 'Guardrail' })
  const withInside = drawing()
  withInside.diagrams = { g: inside }
  withInside.nodes.lint.explodesTo = 'g'
  withInside.nodes.hook.explodesTo = 'g'
  return withInside
}

describe('a place whose way is cut off while another shape still opens its diagram', () => {
  const cutOff = drawingWithTwoHolders()
  delete cutOff.nodes.lint.explodesTo
  const guardrail: Place = { ...at(['deep']), way: ['lint'], said: '“Guardrail”' }
  const stands = (place: Place): Standing => standingOf(place, cutOff, { item: () => true, itemOf: () => true, dimmed: () => false, dimmedWhenLeft: () => () => false, drawing: () => false, asItLeft: () => undefined })

  it('is passed over as gone, and no sentence says it left the drawing or the stage: another way may have it open', () => {
    expect(stands(guardrail)).toBe('gone')
    expect(passedOver([guardrail], cutOff, stands)).toBe('Passed over “Guardrail”: it is no longer where you visited it.')
    expect(landsNowhere('back', { ...NONE, passed: [guardrail] }, true, cutOff, stands)).toBe('“Guardrail” is no longer where you visited it')
  })

  it('has left the drawing once no diagram holds it', () => {
    const emptied = { ...cutOff, diagrams: {} }
    expect(passedOver([guardrail], emptied, stands)).toBe('Passed over “Guardrail”: it is no longer in this drawing.')
  })

  it('a place gone from a drawing that is not the open one is never said to have left “this drawing”', () => {
    const far: Place = { ...guardrail, drawing: 'd_two' }
    const gone = (): Standing => 'gone'
    expect(passedOver([far], cutOff, gone)).toBe('Passed over “Guardrail”: it is no longer where you visited it.')
    expect(landsNowhere('forward', { ...NONE, passed: [far, far] }, true, cutOff, gone)).toBe('The 2 places after are no longer where you visited them')
    expect(cannotHighlight(far, cutOff, 'gone')).toBe('“Guardrail” is no longer where you visited it.')
  })
})

describe('why a greyed arrow lands nowhere', () => {
  it('nothing was visited yet', () => {
    expect(landsNowhere('back', NONE, false, doc, standing('there'))).toBe('Nowhere to go back to yet')
    expect(landsNowhere('forward', NONE, false, doc, standing('there'))).toBe('Nothing to go forward to until you go back')
  })

  it('this is the first place, or the last', () => {
    expect(landsNowhere('back', NONE, true, doc, standing('there'))).toBe('This is the first place you visited')
    expect(landsNowhere('forward', NONE, true, doc, standing('there'))).toBe('Nothing to go forward to until you go back')
  })

  it.each<[Standing, string]>([
    ['gone', '“as it was” is no longer in this drawing'],
    ['hidden', '“as it was” is on a hidden layer'],
    ['dimmed', '“as it was” is on a dimmed layer'],
    ['out of reach', '“as it was” is not shown or cannot be selected right now'],
    ['lost', '“as it was” is in a drawing that can no longer be opened from File, Recent diagrams'],
  ])('the one place that way is %s', (stands, says) => {
    expect(landsNowhere('back', { ...NONE, passed: [at(['nowhere'])] }, true, doc, standing(stands))).toBe(says)
  })

  it.each<[Standing, string]>([
    ['gone', 'are no longer in this drawing'],
    ['hidden', 'are on a hidden layer'],
    ['dimmed', 'are on a dimmed layer'],
    ['out of reach', 'are not shown or cannot be selected right now'],
    ['lost', 'are in a drawing that can no longer be opened from File, Recent diagrams'],
  ])('several places that way, all %s, are counted with that cause', (stands, says) => {
    const passed = [at(['nowhere']), at(['neither'])]
    expect(landsNowhere('back', { ...NONE, passed }, true, doc, standing(stands))).toBe(`The 2 places before ${says}`)
    expect(landsNowhere('forward', { ...NONE, passed }, true, doc, standing(stands))).toBe(`The 2 places after ${says}`)
  })

  it('several places that way with causes of their own are counted, and no cause is said', () => {
    const [deleted, faint] = [at(['nowhere']), at(['hook'])]
    const stands = (place: Place): Standing => (place === deleted ? 'gone' : 'dimmed')
    expect(landsNowhere('back', { ...NONE, passed: [deleted, faint] }, true, doc, stands)).toBe('Right now you cannot go to the 2 places before')
    expect(landsNowhere('forward', { ...NONE, passed: [deleted, faint] }, true, doc, stands)).toBe('Right now you cannot go to the 2 places after')
  })
})

describe('what a press says of the places it passed over, once', () => {
  it.each<[Standing, string]>([
    ['gone', 'Passed over “as it was”: it is no longer in this drawing.'],
    ['hidden', 'Passed over “as it was”: it is on a hidden layer.'],
    ['dimmed', 'Passed over “as it was”: it is on a dimmed layer.'],
    ['out of reach', 'Passed over “as it was”: it is not shown or cannot be selected right now.'],
    ['lost', 'Passed over “as it was”: it is in a drawing that can no longer be opened from File, Recent diagrams.'],
  ])('one place that is %s', (stands, says) => {
    expect(passedOver([at(['nowhere'])], doc, standing(stands))).toBe(says)
  })

  it('a place that is out of reach is named as it is now: it is in the drawing still', () => {
    expect(passedOver([at(['hook'])], doc, standing('out of reach'))).toBe('Passed over “Web hook”: it is not shown or cannot be selected right now.')
  })

  it('several that share one cause are counted with it', () => {
    const passed = [at(['nowhere']), at(['neither']), at(['nor'])]
    expect(passedOver(passed, doc, standing('gone'))).toBe('Passed over 3 places that are no longer in this drawing.')
    expect(passedOver(passed, doc, standing('dimmed'))).toBe('Passed over 3 places that are on a dimmed layer.')
  })

  it('several with causes of their own are counted, and no cause is said', () => {
    const [deleted, faint] = [at(['nowhere']), at(['hook'])]
    expect(passedOver([deleted, faint], doc, (place) => (place === deleted ? 'gone' : 'dimmed'))).toBe('Passed over 2 places you cannot go to now.')
  })
})

describe('one place of several items', () => {
  const three = at(['lint', 'hook'], ['named'])
  const ninety: Place = { ...at(Array.from({ length: 90 }, (_, index) => `deleted-${index}`)), said: '“Product” and 89 more' }

  it('is said with "are" and "they"', () => {
    expect(passedOver([three], doc, standing('dimmed'))).toBe('Passed over “Lint” and 2 more: they are on a dimmed layer.')
    expect(landsNowhere('back', { ...NONE, passed: [three] }, true, doc, standing('dimmed'))).toBe('“Lint” and 2 more are on a dimmed layer')
    expect(landsNowhere('back', { ...NONE, passed: [ninety] }, true, doc, standing('gone'))).toBe('“Product” and 89 more are no longer in this drawing')
  })

  it('of which one is left in the drawing is that one item', () => {
    expect(passedOver([at(['lint', 'nowhere'])], doc, standing('hidden'))).toBe('Passed over “Lint”: it is on a hidden layer.')
  })
})

describe('a place the stage went to where nothing can be highlighted on arrival', () => {
  it('is said as it stands there, and never as passed over', () => {
    expect(cannotHighlight(at(['hook']), doc, 'dimmed')).toBe('“Web hook” is on a dimmed layer.')
    expect(cannotHighlight(at(['lint', 'hook']), doc, 'out of reach')).toBe('“Lint” and 1 more are not shown or cannot be selected right now.')
  })
})

describe('every sentence said of places that cannot be gone to is true of every one of them', () => {
  /** A drawing in which “Guardrail” is cut off: `lint` opens its diagram no longer, `hook` still does. */
  const cutOff = drawingWithTwoHolders()
  delete cutOff.nodes.lint.explodesTo

  type Cause = 'gone' | 'cut off' | 'hidden' | 'dimmed' | 'out of reach' | 'lost'
  const CAUSES: Cause[] = ['gone', 'cut off', 'hidden', 'dimmed', 'out of reach', 'lost']

  /** The words by which a sentence names each cause: held here by the test, apart from the table it tests. */
  const NAMES_IT: Record<Cause, RegExp> = {
    gone: /no longer in this drawing/,
    'cut off': /no longer where you visited/,
    hidden: /on a hidden layer/,
    dimmed: /on a dimmed layer/,
    'out of reach': /not shown or cannot be selected right now/,
    lost: /in a drawing that can no longer be opened from File, Recent diagrams/,
  }

  /** A place of one item with that cause, and how it stands: a place that is cut off stands as gone and is in the drawing still. */
  function placeOf(cause: Cause, index: number): { place: Place; cause: Cause; stands: Standing } {
    if (cause === 'cut off') return { place: { ...at(['deep']), way: ['lint'], said: `“Guardrail ${index}”` }, cause, stands: 'gone' }
    if (cause === 'gone') return { place: { ...at([`deleted-${index}`]), said: `“Deleted ${index}”` }, cause, stands: 'gone' }
    if (cause === 'lost') return { place: { ...at(['hook']), drawing: 'd_two', said: `“Far ${index}”` }, cause, stands: 'lost' }
    return { place: at([['hook', 'lint', 'bare'][index % 3]]), cause, stands: cause }
  }

  /** Every one, two and three of the causes. */
  function mixes(): Cause[][] {
    const found: Cause[][] = []
    CAUSES.forEach((a, i) => {
      found.push([a])
      CAUSES.slice(i + 1).forEach((b, j) => {
        found.push([a, b])
        for (const c of CAUSES.slice(i + j + 2)) found.push([a, b, c])
      })
    })
    return found
  }

  /** Each mix as one to five places, its causes taken in turn. */
  const cases = mixes().flatMap((mix) => [1, 2, 3, 4, 5].filter((count) => count >= mix.length).map((count) => ({ mix, count })))

  function sentences(passed: ReturnType<typeof placeOf>[]): string[] {
    const stands = (place: Place): Standing => passed.find((one) => one.place === place)!.stands
    const places = passed.map((one) => one.place)
    const greyed = (by: By): string => landsNowhere(by, { to: null, passed: places }, true, cutOff, stands)
    return [passedOver(places, cutOff, stands), greyed('back'), greyed('forward')]
  }

  it('generates every one, pair and triple of the six causes, as one to five places', () => {
    expect(mixes()).toHaveLength(6 + 15 + 20)
    expect(cases).toHaveLength(6 * 5 + 15 * 4 + 20 * 3)
  })

  it.each(cases)('$count places that are $mix', ({ mix, count }) => {
    const passed = Array.from({ length: count }, (_, index) => placeOf(mix[index % mix.length], index))
    for (const sentence of sentences(passed)) {
      const named = CAUSES.filter((cause) => NAMES_IT[cause].test(sentence))
      // A cause that is named holds of EVERY place.
      for (const cause of named) expect(passed.filter((one) => one.cause !== cause).map((one) => one.cause), `“${sentence}” says “${cause}”`).toEqual([])
      // One shared cause is said; where they share none, how many, and no cause.
      expect(named, sentence).toEqual(mix.length === 1 ? mix : [])
      if (count > 1) expect(sentence).toContain(`${count} places`)
      // "is" for one, "are" for many.
      expect(sentence).not.toMatch(count === 1 ? / are | they / : / is | it /)
    }
  })
})
