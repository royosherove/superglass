import { describe, expect, it } from 'vitest'
import type { ArchDocument, SubDiagram } from '../model/types'
import { readScript, readScriptWithBatches, SCRIPT_BOUNDS } from './takeScript'
import { observatory } from './testing/observatoryDrawing'
import { dealerBySeed } from './testing/pairsCounted'
import { MAX_UI_ACTIONS, resolveUiActions, subDiagramById, UiActionError, wayToDiagram } from './view'

/**
 * The reader of a script whose steps go into the diagram inside a shape and come out of it: each step is read
 * against the diagram that the steps before it left on the stage, and what cannot be acted is refused with the
 * number of its step and of its view command before anything is filmed. The drawing is the observatory of
 * ./testing/observatoryDrawing.ts. Counts alone: no row reads a clock.
 */

const DRAWING = observatory()

const film = (script: unknown, drawing: ArchDocument = DRAWING): ReturnType<typeof readScript> => readScript(drawing, script, { gif: false })
const step = (at: number, ...actions: object[]): { at: number; actions: object[] } => ({ at, actions })
const ALL = { type: 'showAll' }
const INTO = (shape: string): object => ({ type: 'openDiagram', shape })
const OUT = { type: 'closeDiagram' }
const SHOW = (...shapes: string[]): object => ({ type: 'showOnly', shapes })

/** What the reader of view commands answers a tab that has this diagram on its stage: the actions, or the sentence of its refusal. */
function toATab(list: object[], diagram: string | null, drawing: ArchDocument = DRAWING): { actions: unknown[] } | { says: string } {
  try {
    return { actions: resolveUiActions(drawing, list, { diagram }) }
  } catch (error) {
    if (error instanceof UiActionError) return { says: error.message }
    throw error
  }
}
const actionsToATab = (list: object[], diagram: string | null): unknown[] => (toATab(list, diagram) as { actions: unknown[] }).actions
const saysToATab = (list: object[], diagram: string | null, drawing: ArchDocument = DRAWING): string => (toATab(list, diagram, drawing) as { says: string }).says

const OPEN_ALREADY = 'the diagram inside this shape is open already: the stage shows it or came through it, and a diagram is not gone into twice.'
const NO_TAB = '"tab" gives the diagram a tab on a page that a person looks at, and the page that films has none: leave "tab" out.'
const NOT_BESIDE_OPS = 'a script with a step of "ops" does not go into a diagram or out of one yet: leave out the steps with "ops", or this view command.'

/** The observatory where a shape of the drive opens the diagram under the dome, which lies above the drive, and the chair under the dome opens that diagram itself. */
function observatoryThatTurnsBack(): ArchDocument {
  const doc = observatory()
  doc.diagrams!.g2.nodes.spring.explodesTo = 'g1'
  doc.diagrams!.g1.nodes.chair.explodesTo = 'g1'
  return doc
}

describe('a script that goes into the diagram inside a shape and comes out', () => {
  it('reads a going in, a step that names a shape of the diagram inside by its id and one by its label, and a coming out, and hands them on as the reader of view commands answers them', () => {
    expect(film([step(0, ALL), step(1, INTO('Dome')), step(2, SHOW('chair')), step(3, SHOW('Chair')), step(4, OUT), step(5, SHOW('Gate'))])).toEqual({
      ticks: 180,
      steps: [
        { tick: 0, actions: [ALL] },
        { tick: 30, actions: [{ type: 'openDiagram', shape: 'dome' }] },
        { tick: 60, actions: actionsToATab([SHOW('chair')], 'g1') },
        { tick: 90, actions: actionsToATab([SHOW('Chair')], 'g1') },
        { tick: 120, actions: [OUT] },
        { tick: 150, actions: actionsToATab([SHOW('Gate')], null) },
      ],
    })
    expect(actionsToATab([SHOW('Chair')], 'g1')).toEqual([{ type: 'showOnly', shapes: ['chair'] }])
  })

  it('refuses the name of a shape of the diagram inside where the step is read against the main diagram: before the going in and after the coming out', () => {
    const atTheMain = saysToATab([SHOW('Chair')], null)
    expect(film([step(0, SHOW('Chair'))])).toEqual({ refused: `steps[0]: ${atTheMain}` })
    expect(film([step(0, INTO('dome')), step(1, OUT), step(2, SHOW('Chair'))])).toEqual({ refused: `steps[2]: ${atTheMain}` })
  })

  it('reads two goings in of one step, two diagrams deep, and the step after them against the second; a script may end inside', () => {
    const read = film([step(0, INTO('dome'), INTO('Mount')), step(1, SHOW('Spring'))])
    expect(read).toEqual({
      ticks: 60,
      steps: [
        { tick: 0, actions: [{ type: 'openDiagram', shape: 'dome' }, { type: 'openDiagram', shape: 'mount' }] },
        { tick: 30, actions: actionsToATab([SHOW('Spring')], 'g2') },
      ],
    })
  })

  it('reads a going in at second 0, which is acted before the first picture', () => {
    expect(film([step(0, INTO('dome'))])).toEqual({ ticks: 30, steps: [{ tick: 0, actions: [{ type: 'openDiagram', shape: 'dome' }] }] })
  })

  it('comes out into the diagram that it went in from, where a second shape of another diagram opens the same diagram', () => {
    // The drive is opened by the annex of the main diagram too: in through the mount under the dome, out under the dome.
    const read = film([step(0, INTO('dome'), INTO('mount')), step(1, OUT), step(2, SHOW('Chair'))])
    expect('steps' in read && read.steps[2].actions).toEqual(actionsToATab([SHOW('Chair')], 'g1'))
  })

  it('does not change the document that it is handed', () => {
    const before = JSON.stringify(DRAWING)
    film([step(0, INTO('dome'), INTO('mount')), step(1, SHOW('Spring')), step(2, OUT)])
    expect(JSON.stringify(DRAWING)).toBe(before)
  })
})

describe('a going in or a coming out that cannot be acted is refused with the number of its step and its own, from 0', () => {
  /** A fixed sentence keeps the room of a sentence of a step: one line, under 200 letters behind the longest numbers of a step and of a view command. */
  function inTheRoom(sentence: string): string {
    expect(sentence).not.toMatch(/[\n\r]/)
    expect(`steps[${SCRIPT_BOUNDS.steps - 1}]: actions[${MAX_UI_ACTIONS - 1}] (closeDiagram): ${sentence}`.length).toBeLessThan(200)
    return sentence
  }

  it('a shape with no diagram inside, in the sentence of the reader of view commands', () => {
    const read = film([step(0, ALL), step(1, ALL, INTO('gate'))])
    expect(read).toEqual({ refused: `steps[1]: ${saysToATab([ALL, INTO('gate')], null)}` })
    expect(read).toEqual({ refused: expect.stringMatching(/^steps\[1\]: actions\[1\] \(openDiagram\): gate "Gate" has no sub-diagram to open\./) })
  })

  it('a coming out at the main diagram, in the sentence of the reader of view commands', () => {
    const AT_THE_MAIN = 'actions[0] (closeDiagram): no inner diagram is open: the main diagram is on the stage.'
    expect(film([step(0, OUT)])).toEqual({ refused: `steps[0]: ${AT_THE_MAIN}` })
    expect(film([step(0, INTO('dome')), step(1, OUT), step(2, OUT)])).toEqual({ refused: `steps[2]: ${AT_THE_MAIN}` })
  })

  it('a shape whose diagram is the one on the stage, or one that the stage came through', () => {
    const turnsBack = observatoryThatTurnsBack()
    expect(film([step(0, INTO('dome')), step(1, ALL, INTO('chair'))], turnsBack)).toEqual({ refused: `steps[1]: actions[1] (openDiagram): ${inTheRoom(OPEN_ALREADY)}` })
    expect(film([step(2, INTO('dome'), INTO('mount'), INTO('spring'))], turnsBack)).toEqual({ refused: `steps[0]: actions[2] (openDiagram): ${OPEN_ALREADY}` })
  })

  it('the word "tab" in a going in, whatever it says', () => {
    expect(film([step(0, ALL), step(2, ALL, { type: 'openDiagram', shape: 'dome', tab: true })])).toEqual({ refused: `steps[1]: actions[1] (openDiagram): ${inTheRoom(NO_TAB)}` })
    expect(film([step(0, { type: 'openDiagram', shape: 'dome', tab: false })])).toEqual({ refused: `steps[0]: actions[0] (openDiagram): ${NO_TAB}` })
  })

  it.each(['__proto__', 'constructor', 'toString'])('finds a shape whose id every object answers to only where the drawing has it: %s', (id) => {
    expect(film([step(0, INTO(id))])).toEqual({ refused: `steps[0]: ${saysToATab([INTO(id)], null)}` })
    const withIt = observatory()
    withIt.nodes = Object.fromEntries([...Object.entries(withIt.nodes), [id, { ...withIt.nodes.dome, id, label: 'Shutter' }]])
    expect(film([step(0, INTO(id)), step(1, SHOW('Chair'))], withIt)).toMatchObject({ steps: [{ actions: [{ type: 'openDiagram', shape: id }] }, { actions: [{ type: 'showOnly', shapes: ['chair'] }] }] })
  })

  it('says the name of a diagram that holds marks of a terminal as the reader of view commands writes them out', () => {
    const ESCAPE = String.fromCodePoint(0x1b)
    const marked = observatory()
    marked.diagrams!.g1.name = `${ESCAPE}[2JUnder the dome`
    const read = film([step(0, INTO('dome')), step(1, SHOW('Orrery'))], marked)
    expect(read).toEqual({ refused: `steps[1]: ${saysToATab([SHOW('Orrery')], 'g1', marked)}` })
    expect('refused' in read && read.refused).toContain('[2JUnder the dome')
    expect('refused' in read && read.refused).not.toContain(ESCAPE)
  })

  it('a script that holds a step with "ops" beside a going in or a coming out: at once, with no turn given away and no half that waits', () => {
    let turns = 0
    const hands = { now: (): number => 0, turn: async (): Promise<void> => void (turns += 1) }
    const batch = { at: 1, ops: [{ op: 'addShape', kind: 'box' }] }
    expect(readScriptWithBatches(DRAWING, [step(0, ALL, INTO('dome')), batch], { gif: false }, hands)).toEqual({ refused: `steps[0]: actions[1] (openDiagram): ${inTheRoom(NOT_BESIDE_OPS)}` })
    expect(readScriptWithBatches(DRAWING, [batch, step(2, OUT)], { gif: false }, hands)).toEqual({ refused: `steps[1]: actions[0] (closeDiagram): ${NOT_BESIDE_OPS}` })
    expect(turns).toBe(0)
  })
})

describe('the labels that a script reads are counted inside as outside', () => {
  const NAMES_OF_A_LIST = 400
  /** A silo: the main diagram holds the dome alone, and under the dome stand 2,000 shapes, each with a label of its own. */
  function silo(): ArchDocument {
    const doc = observatory()
    doc.nodes = { dome: doc.nodes.dome }
    const { chair } = doc.diagrams!.g1.nodes
    doc.diagrams!.g1.nodes = Object.fromEntries(Array.from({ length: 2000 }, (_, at) => [`cog${at}`, { ...chair, id: `cog${at}`, label: `Cog ${at}` }]))
    return doc
  }
  const byLabel = (label: string): object => SHOW(...Array.from({ length: NAMES_OF_A_LIST }, () => label))

  it('refuses a script that goes in and then names by labels past the bound, at the step that passes it: each step is counted against the diagram that it begins in', () => {
    const SILO = silo()
    // Three lists of 400 labels, each held against the 2,000 shapes under the dome: 800,000 a step, and the third passes 2,000,000.
    const inside = [step(0, INTO('dome')), step(1, byLabel('Cog 7')), step(2, byLabel('Cog 8')), step(3, byLabel('Cog 9')), step(4, ALL)]
    expect(film(inside, SILO)).toEqual({ refused: 'steps[3]: a script reads 2000000 labels at the most to find what it names: with this step it reads 2400000. Name shapes and layers by their ids.' })
    expect(film(inside.slice(0, 3), SILO)).toMatchObject({ steps: [{}, { actions: [{ type: 'showOnly' }] }, {}] })
    // A list that goes in and names by labels in one step is counted against the main diagram, where the step begins: one shape.
    expect(film([step(0, INTO('dome'), byLabel('Cog 7')), step(1, byLabel('Cog 8')), step(2, byLabel('Cog 9'))], SILO)).toMatchObject({ steps: [{}, {}, {}] })
  })

  it('truly reads each label of the diagram inside once where a step goes in and names by labels in the same list, however many names it holds', () => {
    const SILO = silo()
    let labelsRead = 0
    for (const node of Object.values(SILO.diagrams!.g1.nodes)) {
      const { label } = node
      Object.defineProperty(node, 'label', { get: () => (labelsRead++, label) })
    }
    // Counted against the main diagram, where the step begins: 400 names against one shape. Read: the 2,000 labels of the diagram inside, once.
    expect(film([step(0, INTO('dome'), byLabel('Cog 7')), step(1, byLabel('Cog 8')), step(2, byLabel('Cog 9'))], SILO)).toMatchObject({ steps: [{}, {}, {}] })
    expect(labelsRead).toBe(2000)
  })

  it('counts a script that neither goes in nor comes out whole and against the main diagram, in the sentence that stands for it', () => {
    const many = silo()
    many.nodes = many.diagrams!.g1.nodes
    const script = Array.from({ length: 3 }, (_, at) => step(at, byLabel('Cog 7')))
    expect(film(script, many)).toEqual({ refused: 'A script reads 2000000 labels at the most to find what it names (a name that is no id is held against every shape, or every layer): this one reads 2400000. Name shapes and layers by their ids.' })
  })
})

describe('the diagram inside a shape, found by its id', () => {
  it('is the diagram of the drawing that bears the id, and none for the name of a diagram, an id of no diagram or an id that every object answers to', () => {
    const { g1, g2 } = DRAWING.diagrams!
    expect([subDiagramById(DRAWING, 'g1'), subDiagramById(DRAWING, 'g2')]).toEqual([g1, g2])
    expect(subDiagramById(DRAWING, 'g1')).toBe(g1)
    for (const id of [g1.name, 'g9', 'dome', '__proto__', 'constructor', 'toString']) expect(subDiagramById(DRAWING, id)).toBeUndefined()
    expect(subDiagramById({ ...DRAWING, diagrams: undefined }, 'g1')).toBeUndefined()
  })
})

describe('a diagram is its own key of the record of a drawing: a name that every object answers to is none', () => {
  const NAMES = ['constructor', 'toString', '__proto__']
  /** The observatory whose gate is linked to a diagram that the drawing does not hold. */
  function gateLinkedTo(name: string): ArchDocument {
    const linked = observatory()
    linked.nodes.gate.explodesTo = name
    return linked
  }

  it.each(NAMES)('refuses a going in through a shape that is linked to no diagram of the drawing, as it refuses a shape with no link: %s', (name) => {
    const linked = gateLinkedTo(name)
    const noDiagram = saysToATab([INTO('gate')], null)
    expect(noDiagram).toContain('gate "Gate" has no sub-diagram to open.')
    expect(film([step(0, INTO('gate')), step(1, ALL)], linked)).toEqual({ refused: `steps[0]: ${noDiagram}` })
    expect(saysToATab([INTO('gate')], null, linked)).toBe(noDiagram)
  })

  it('finds no shape by the name that such a link would bear as a diagram', () => {
    // Every object answers to "constructor" with a function whose name is "Object".
    const unknown = saysToATab([INTO('Object')], null)
    expect(unknown).toContain('is not the id or the label of a shape')
    expect(saysToATab([INTO('Object')], null, gateLinkedTo('constructor'))).toBe(unknown)
  })

  it.each(NAMES)('walks past such a link to the diagrams of the drawing, and finds no way to a diagram that the drawing does not hold: %s', (name) => {
    const linked = gateLinkedTo(name)
    expect(wayToDiagram(linked, 'g3')).toEqual(wayToDiagram(DRAWING, 'g3'))
    expect(wayToDiagram(linked, 'g9')).toBeNull()
    expect(wayToDiagram(linked, name)).toBeNull()
  })
})

describe('a script that stands deep is read with one look at each diagram of its way, by the key of that diagram', () => {
  const LEVELS = 600
  /** A shaft under the dome: the hatch of each level opens the next, 600 levels down, and the record holds the deepest level first. `idsRead` counts each reading of the id that a level bears. */
  function shaft(): { drawing: ArchDocument; idsRead: () => number } {
    const drawing = observatory()
    const { cellar } = drawing.diagrams!
    let read = 0
    const level = (at: number): SubDiagram => {
      const hatch = { ...structuredClone(cellar.nodes.cask), id: 'hatch', label: 'Hatch', ...(at < LEVELS - 1 ? { explodesTo: `level${at + 1}` } : {}) }
      return Object.defineProperty({ ...structuredClone(cellar), name: `Level ${at}`, nodes: { hatch } }, 'id', { get: () => ((read += 1), `level${at}`) })
    }
    drawing.diagrams = Object.fromEntries(Array.from({ length: LEVELS }, (_, down) => [`level${LEVELS - 1 - down}`, level(LEVELS - 1 - down)]))
    drawing.nodes = { dome: { ...drawing.nodes.dome, explodesTo: 'level0' } }
    return { drawing, idsRead: () => read }
  }

  it('reads 110 steps that stand 100 levels deep in a drawing of 600 levels with fewer than five looks at each level for each view command', () => {
    const { drawing, idsRead } = shaft()
    const goingDown = Array.from({ length: 10 }, (_, at) => step(at, ...Array.from({ length: 10 }, (_, k) => INTO(at + k === 0 ? 'dome' : 'hatch'))))
    const atTheFoot = Array.from({ length: SCRIPT_BOUNDS.steps - 10 }, (_, at) => step(10 + at, SHOW('Hatch')))
    const read = film([...goingDown, ...atTheFoot], drawing)
    expect('steps' in read && read.steps.length).toBe(SCRIPT_BOUNDS.steps)
    expect('steps' in read && read.steps.at(-1)).toEqual({ tick: 119 * 30, actions: [{ type: 'showOnly', shapes: ['hatch'] }] })
    const commands = SCRIPT_BOUNDS.goingsIn + atTheFoot.length
    expect(idsRead()).toBeLessThan(5 * LEVELS * commands)
  })
})

describe('a script goes into a diagram 100 times at the most', () => {
  /** A script that goes in under the dome `times` times and comes out after each, `aStep` goings in to a step and the rest in the last one. */
  const inAndOut = (times: number, aStep: number): object[] =>
    Array.from({ length: Math.ceil(times / aStep) }, (_, at) => step(at, ...Array.from({ length: Math.min(aStep, times - at * aStep) }, () => [INTO('dome'), OUT]).flat()))
  const pastTheBound = (place: string, held: number): object => ({ refused: `${place} (openDiagram): a script goes into a diagram 100 times at the most: this one goes in ${held} times, and this is the first past 100.` })

  it('takes a script that goes in 100 times and hands every going in on', () => {
    expect(SCRIPT_BOUNDS.goingsIn).toBe(100)
    const read = film(inAndOut(100, 10))
    expect('steps' in read && read.steps.flatMap(({ actions }) => actions).filter(({ type }) => type === 'openDiagram')).toHaveLength(100)
  })

  it('refuses a script that goes in 101 times, at the 101st going in: the number of its step and its own, and how often the script goes in', () => {
    expect(film(inAndOut(101, 10))).toEqual(pastTheBound('steps[10]: actions[0]', 101))
    expect(film(inAndOut(250, 3))).toEqual(pastTheBound('steps[33]: actions[2]', 250))
  })

  it('counts the goings in of the script as it was sent, before a step is read: a going in that no drawing could act counts too', () => {
    expect(film([...inAndOut(100, 10), step(10, ALL, INTO('gate'))])).toEqual(pastTheBound('steps[10]: actions[1]', 101))
    expect(film([...inAndOut(99, 9), step(11, ALL, INTO('gate'))])).toEqual({ refused: `steps[11]: ${saysToATab([ALL, INTO('gate')], null)}` })
  })

  it('says the bound on one line that keeps the room of a sentence of a step, with the longest numbers that a script can bear', () => {
    const lastStep = step(SCRIPT_BOUNDS.steps - 1, ...Array.from({ length: MAX_UI_ACTIONS - 1 }, () => ALL), INTO('dome'))
    const read = film([...inAndOut(100, 1), ...Array.from({ length: SCRIPT_BOUNDS.steps - 101 }, (_, at) => step(100 + at, ALL)), lastStep])
    expect(read).toEqual(pastTheBound(`steps[${SCRIPT_BOUNDS.steps - 1}]: actions[${MAX_UI_ACTIONS - 1}]`, 101))
    const sentence = 'refused' in read ? read.refused : ''
    expect(sentence).not.toMatch(/[\n\r]/)
    expect(sentence.length).toBeLessThan(200)
  })
})

describe('a script of the kinds that were taken before a script could go into a diagram', () => {
  const SEED = 0x7e1e5c0b
  const SCRIPTS = 300
  const SHAPES = [...Object.values(DRAWING.nodes).flatMap(({ id, label }) => [id, label]), 'Orrery']
  const LAYERS = [...DRAWING.layers.flatMap(({ id, name }) => [id, name]), 'Attic']

  it('is read to the same answer, field for field: 300 dealt scripts, by their count and the sum of their letters', () => {
    const deal = dealerBySeed(SEED)
    const one = (of: readonly string[]): string => of[deal(of.length)]
    const command = (): object =>
      [
        (): object => ({ type: 'view', mode: deal(2) === 0 ? '2d' : '3d' }),
        (): object => ({ type: 'view', fit: [one(SHAPES)] }),
        (): object => ({ type: 'showOnly', shapes: [one(SHAPES), one(SHAPES)] }),
        (): object => ALL,
        (): object => ({ type: 'focusLayers', layers: [one(LAYERS)] }),
      ][deal(5)]()
    const mark = { read: 0, refused: 0, letters: 0, sum: 0 }
    for (let k = 0; k < SCRIPTS; k += 1) {
      let at = 0
      const script = Array.from({ length: 1 + deal(6) }, () => step((at += deal(4) / 2), ...Array.from({ length: 1 + deal(3) }, command)))
      const answer = film(script)
      mark['refused' in answer ? 'refused' : 'read'] += 1
      const text = JSON.stringify(answer)
      mark.letters += text.length
      for (const letter of text) mark.sum = (Math.imul(mark.sum, 31) + letter.codePointAt(0)!) >>> 0
    }
    expect(mark).toEqual({ read: 133, refused: 167, letters: 57832, sum: 3717532506 })
  })
})
