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
import { createDocument } from '../../model/defaults'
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

  it('copied before the look and pasted in it arrives as it was copied, with nothing kept; the same look once more takes it in as one step, and the drawing as drawn has it as copied', () => {
    const text = copied()
    const drawn = style('white')
    runCommand(DARK)
    const id = paste(text)
    expect([style(id), kept(id)]).toEqual([drawn, []])
    const before = steps()
    runCommand(DARK)
    expect([steps() - before, style(id)]).toEqual([1, style('white')])
    runCommand(AS_DRAWN)
    expect(style(id)).toEqual(drawn)
  })

  it('copied in a look and pasted into the drawing as drawn stays in the colours of the look, with nothing kept: the look laid and taken off again leaves it in them', () => {
    const drawn = style('white')
    runCommand(DARK)
    const text = copied()
    const dark = style('white')
    runCommand(AS_DRAWN)
    const id = paste(text)
    expect([style(id), kept(id)]).toEqual([dark, []])
    runCommand(DARK)
    runCommand(AS_DRAWN)
    expect([style(id), style('white')]).toEqual([dark, drawn])
  })

  it('copied in one look and pasted in the other arrives in the colours of the first, with what that look kept; the drawing as drawn gives back what was kept and leaves the fill of the first look', () => {
    const drawn = style('white')
    runCommand(NEON)
    const text = copied()
    const neon = style('white')
    runCommand(DARK)
    const id = paste(text)
    expect([style(id), kept(id)]).toEqual([neon, [SHAPE_DRAWN.stroke]])
    runCommand(AS_DRAWN)
    expect([style(id), style('white')]).toEqual([{ ...drawn, fill: neon.fill }, drawn])
  })
})
