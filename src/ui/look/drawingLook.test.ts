// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api'
import { copySelection, pasteText } from '../../commands/clipboard'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandHint } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { lookGround } from '../../look/palette'
import { FOUR_CHOSEN, fourOf, OWN_COLOURS } from '../../look/testing/ownColours'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { SHAPE_DRAWN } from '../../model/drawn'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** "Drawing look: Dark", "Drawing look: Neon" and "Drawing look: As drawn" in the app's list of commands: what a press writes, the tick, and the one message. */

const DARK = 'look.drawing.dark'
const NEON = 'look.drawing.neon'
const AS_DRAWN = 'look.drawing.none'
const THREE = [DARK, NEON, AS_DRAWN]

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const ticked = () => THREE.filter((id) => getCommand(id)!.checked?.())
const messages = () => useUI.getState().toasts.map((toast) => toast.message)

/** A white box, a note and a connector on a light canvas, and one shape that its icon set draws. */
function drawing(): ArchDocument {
  return applyOps(createDocument('A look, pressed'), [
    { op: 'setSettings', background: 'paper', shapeTheme: 'tiles' },
    { op: 'addShape', id: 'white', kind: 'box', label: 'White box', style: { fill: 'white' } },
    { op: 'addShape', id: 'note', kind: 'note', label: 'A note' },
    { op: 'addShape', id: 'db', concept: 'database', label: 'Orders' },
    { op: 'connect', id: 'line', from: 'white', to: 'note' },
  ]).doc
}

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp(drawing())
  for (const toast of useUI.getState().toasts) useUI.getState().dismissToast(toast.id)
})

describe('the three rows of the look of a whole drawing', () => {
  it('are rows of the group Style in both interfaces, always offered, each with a line that says what it does and no key of its own', () => {
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      expect(THREE.map((id) => [getCommand(id)?.title, getCommand(id)?.group, getCommand(id)?.keys, isEnabled(getCommand(id)!)]), appMode).toEqual([
        ['Drawing look: Dark', 'Style', undefined, true],
        ['Drawing look: Neon', 'Style', undefined, true],
        ['Drawing look: As drawn', 'Style', undefined, true],
      ])
    }
    expect(THREE.map(commandHint)).toEqual([
      'A dark canvas and dark boxes, in every diagram of this drawing',
      'A black canvas and bright outlines, in every diagram of this drawing',
      'Brings back every colour this drawing had before Dark or Neon',
    ])
  })

  it('tick the row of the look that the drawing is in: "As drawn" where its file keeps none', () => {
    expect(ticked()).toEqual([AS_DRAWN])
    runCommand(NEON)
    expect(ticked()).toEqual([NEON])
    runCommand(DARK)
    expect(ticked()).toEqual([DARK])
    runCommand(AS_DRAWN)
    expect(ticked()).toEqual([AS_DRAWN])
  })

  it('a press is one step of Undo and one message, which takes the place of the one before and names the icon set that suits a dark canvas', () => {
    runCommand(DARK)
    expect([steps(), doc().settings.background]).toEqual([1, lookGround('dark')])
    expect(messages()).toHaveLength(1)
    expect(messages()[0]).toMatch(/^Drawing look: Dark\. The canvas and \d+ colours changed\. 1 shape keeps the colours of their icon set: “Icon set: Slate” suits a dark canvas\. Undo \(.+\) takes it back\.$/)
    runCommand(NEON)
    expect(steps()).toBe(2)
    expect(messages()).toHaveLength(1)
    expect(messages()[0]).toMatch(/^Drawing look: Neon\. /)
    runCommand(AS_DRAWN)
    expect(messages()).toEqual([expect.stringMatching(/^Drawing look: As drawn\. The canvas and \d+ colours are back\. Undo \(.+\) takes it back\.$/)])
  })

  it.each([
    ['Dark', DARK, 'The canvas and 8 colours are back\\.'],
    ['Neon', NEON, 'The canvas and 11 colours are back\\.'],
  ])('%s says how many border, text and connector colours of your own are automatic now, and that “As drawn” brings them back; saved and opened again, it does', (name, look, back) => {
    resetApp(applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc)
    expect(fourOf(doc())).toEqual(FOUR_CHOSEN)
    runCommand(look)
    expect(messages().at(-1)).toMatch(
      new RegExp(`^Drawing look: ${name}\\. The canvas and \\d+ colours changed\\. 4 border, text or connector colours of your own are automatic now: “As drawn” brings them back\\. Undo \\(.+\\) takes it back\\.$`),
    )
    resetApp(parseDocument(JSON.parse(serializeDocument(doc()))).doc)
    runCommand(AS_DRAWN)
    expect([steps(), fourOf(doc())]).toEqual([1, FOUR_CHOSEN])
    expect(messages().at(-1)).toMatch(new RegExp(`^Drawing look: As drawn\\. ${back} Undo \\(.+\\) takes it back\\.$`))
  })

  it('pressed again where nothing turns it writes no step and says that the drawing is in that look already', () => {
    runCommand(DARK)
    runCommand(DARK)
    expect(steps()).toBe(1)
    expect(messages()).toEqual(['This drawing is in the look Dark already.'])
    runCommand(AS_DRAWN)
    runCommand(AS_DRAWN)
    expect(steps()).toBe(2)
    expect(messages()).toEqual(['This drawing is in no look already.'])
  })

  it('counts no colour of one\'s own where it writes none: a name under a standing figure in a colour that does not read stays, and a second press says that the drawing is in that look already', () => {
    useDoc.getState().setDocument(applyOps(createDocument('A name under a shape'), [{ op: 'addShape', id: 'figure', kind: 'actor', label: 'A figure', style: { textColor: 'ink' } }]).doc)
    const words = doc().nodes.figure.style.textColor
    runCommand(DARK)
    expect([steps(), doc().nodes.figure.style.textColor]).toEqual([1, words])
    expect(messages().at(-1)).not.toContain('of your own')
    runCommand(DARK)
    expect(steps()).toBe(1)
    expect(messages()).toEqual(['This drawing is in the look Dark already.'])
  })

  it('pressed again after a shape was pasted from a drawing in no look it takes that shape in, as one more step', () => {
    const pasted = applyOps(doc(), [{ op: 'addShape', id: 'pasted', kind: 'box', label: 'Pasted since', style: { fill: 'white' } }]).doc.nodes.pasted
    runCommand(DARK)
    // A paste lays its shapes as they were copied.
    useDoc.getState().setDocument({ ...doc(), nodes: { ...doc().nodes, pasted } })
    runCommand(DARK)
    expect(doc().nodes.pasted.style.fill).not.toBe(pasted.style.fill)
    expect(messages()).toEqual([expect.stringMatching(/^Drawing look: Dark\. 1 colour changed\./)])
  })

  it('pressed again after a shape was added it says that the drawing is in the look already: the shape came in the look', () => {
    runCommand(DARK)
    useDoc.getState().setDocument(applyOps(doc(), [{ op: 'addShape', id: 'added', kind: 'box', label: 'Added since', style: { fill: 'white' } }]).doc)
    const before = steps()
    runCommand(DARK)
    expect([steps(), messages()]).toEqual([before, ['This drawing is in the look Dark already.']])
  })

  it('names no icon set where the drawing is drawn in the set that suits a dark canvas already', () => {
    useDoc.getState().setShapeTheme('slate')
    runCommand(DARK)
    expect(messages()[0]).not.toContain('icon set')
  })
})

describe('a box that is copied and pasted by the clipboard', () => {
  const style = (id: string) => doc().nodes[id].style
  const NAMES: string[] = Object.values(SHAPE_DRAWN)
  /** The names under which a look keeps a colour of the shape beside it. */
  const kept = (id: string) => Object.keys(style(id)).filter((name) => NAMES.includes(name))
  const copied = () => {
    select(['white'])
    return copySelection()!
  }
  /** Pastes the text of a copy: the id of the shape that it laid. */
  const paste = (text: string) => {
    const stood = Object.keys(doc().nodes)
    pasteText(text)
    return Object.keys(doc().nodes).find((id) => !stood.includes(id))!
  }

  it.each([DARK, NEON])('while the drawing is in one look (%s) has the style of its original to the letter, with what is kept beside it, and the drawing as drawn has both as drawn', (look) => {
    const drawn = style('white')
    runCommand(look)
    const id = paste(copied())
    expect([style(id), kept(id)]).toEqual([style('white'), kept('white')])
    runCommand(AS_DRAWN)
    expect([style(id), style('white')]).toEqual([drawn, drawn])
  })

  it.each([DARK, NEON])('copied before the look (%s) and pasted in it comes in the look at once, as its original stands there with what is kept beside it; the same look once more turns nothing, and the drawing as drawn has it as copied', (look) => {
    const text = copied()
    const drawn = style('white')
    runCommand(look)
    const id = paste(text)
    expect([style(id), kept(id)]).toEqual([style('white'), kept('white')])
    const before = steps()
    runCommand(look)
    expect(steps()).toBe(before)
    runCommand(AS_DRAWN)
    expect([style(id), style('white')]).toEqual([drawn, drawn])
  })

  it.each([DARK, NEON])('copied in a look (%s) and pasted into the drawing as drawn comes as drawn, with nothing kept: the look laid and taken off again leaves it as drawn', (look) => {
    const drawn = style('white')
    runCommand(look)
    const text = copied()
    runCommand(AS_DRAWN)
    const id = paste(text)
    expect([style(id), kept(id)]).toEqual([drawn, []])
    runCommand(look)
    runCommand(AS_DRAWN)
    expect([style(id), style('white')]).toEqual([drawn, drawn])
  })

  it.each([
    [NEON, DARK],
    [DARK, NEON],
  ])('copied in one look (%s) and pasted in the other (%s) comes in the look of the drawing, as its original stands there with what is kept beside it; the drawing as drawn has both as drawn', (first, second) => {
    const drawn = style('white')
    runCommand(first)
    const text = copied()
    runCommand(second)
    const id = paste(text)
    expect([style(id), kept(id)]).toEqual([style('white'), kept('white')])
    runCommand(AS_DRAWN)
    expect([style(id), style('white')]).toEqual([drawn, drawn])
  })

  it('a box whose fill a person turned white while the drawing is in Dark, copied and pasted there, stays white', () => {
    const white = style('white').fill
    runCommand(DARK)
    useDoc.getState().updateNode('white', { style: { fill: white } })
    const id = paste(copied())
    expect([style(id), kept(id)]).toEqual([style('white'), kept('white')])
    expect(style(id).fill).toBe(white)
  })

  const TOGETHER = ['white', 'note', 'db', 'zone']
  const ink = (id: string) => doc().edges[id].style
  /** Copies the box, the note, the ready-made shape, a zone and the connector between the box and the note. */
  const copiedTogether = () => {
    select(TOGETHER)
    return copySelection()!
  }
  /** Pastes the text of a copy: the ids of the shapes and of the connectors that it laid, in the order of their originals. */
  const pasteAll = (text: string) => {
    const shapes = Object.keys(doc().nodes)
    const lines = Object.keys(doc().edges)
    pasteText(text)
    return { shapes: Object.keys(doc().nodes).filter((id) => !shapes.includes(id)), lines: Object.keys(doc().edges).filter((id) => !lines.includes(id)) }
  }

  it.each([
    [AS_DRAWN, DARK],
    [AS_DRAWN, NEON],
    [DARK, AS_DRAWN],
    [NEON, AS_DRAWN],
    [NEON, DARK],
    [DARK, NEON],
    [DARK, DARK],
    [AS_DRAWN, AS_DRAWN],
  ])('a box, a note, a ready-made shape, a zone and a connector copied under %s and pasted under %s come as their originals stand there; the paste is one step of Undo, which takes all of it back, and writes no setting; the drawing as drawn has them as drawn', (first, second) => {
    resetApp(applyOps(drawing(), [{ op: 'addShape', id: 'zone', kind: 'zone', label: 'A zone' }]).doc)
    const drawn = [TOGETHER.map(style), ink('line')]
    runCommand(first)
    const text = copiedTogether()
    runCommand(second)
    const before = doc()
    const step = steps()
    const { shapes, lines } = pasteAll(text)
    expect([shapes.length, lines.length]).toEqual([TOGETHER.length, 1])
    expect([shapes.map(style), ink(lines[0])]).toEqual([TOGETHER.map(style), ink('line')])
    expect([steps() - step, doc().settings]).toEqual([1, before.settings])
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
    useDoc.getState().redo()
    runCommand(AS_DRAWN)
    expect([shapes.map(style), ink(lines[0])]).toEqual(drawn)
    expect([TOGETHER.map(style), ink('line')]).toEqual(drawn)
  })

  /** The text of a copy without the look of its drawing, as every copy made by an earlier version; with a value given, saying that in its place. */
  const sayingLook = (text: string, ...value: unknown[]): string => {
    const { palette: _said, ...rest } = JSON.parse(text)
    return JSON.stringify(value.length > 0 ? { ...rest, palette: value[0] } : rest)
  }

  describe.each([
    ['does not say the look of its drawing', []],
    ['says a look in capitals', [String.fromCodePoint(68, 65, 82, 75)]],
    ['says a number for the look', [7]],
  ])('a copy whose text %s', (_what, value) => {
    it.each([
      [AS_DRAWN, DARK],
      [DARK, AS_DRAWN],
      [NEON, DARK],
      [DARK, DARK],
    ])('copied under %s and pasted under %s arrives as it was copied', (first, second) => {
      runCommand(first)
      const text = sayingLook(copied(), ...value)
      const [as, keeps] = [style('white'), kept('white')]
      runCommand(second)
      const id = paste(text)
      expect([style(id), kept(id)]).toEqual([as, keeps])
    })
  })

  it('a box that holds a diagram, copied in a look and pasted into another drawing in no look, brings its diagram along as drawn: the shapes and the connector inside it', () => {
    const base = drawing()
    const inside = newSubDiagram('Inside', 'inside')
    for (const id of ['one', 'two']) inside.nodes[id] = createNode({ id, layerId: inside.groundLayerId, kind: 'box', style: { fill: base.nodes.white.style.fill } })
    inside.edges.within = createEdge({ id: 'within', source: 'one', target: 'two', style: { color: base.nodes.white.style.fill } })
    resetApp({ ...base, nodes: { ...base.nodes, white: { ...base.nodes.white, explodesTo: inside.id } }, diagrams: { [inside.id]: inside } })
    const within = (drawing: ArchDocument, id: string) => {
      const held = drawing.diagrams![drawing.nodes[id].explodesTo!]
      return [Object.values(held.nodes).map((node) => node.style), Object.values(held.edges).map((edge) => edge.style)]
    }
    const drawn = [style('white'), within(doc(), 'white')]
    runCommand(DARK)
    const text = copied()
    expect(within(doc(), 'white')).not.toEqual(drawn[1])
    resetApp(createDocument('Another drawing'))
    const id = paste(text)
    expect([style(id), within(doc(), id)]).toEqual(drawn)
  })
})
