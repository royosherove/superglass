// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode, PALETTE } from '../../model/defaults'
import { FILL_RUN_WORDS, shapeFillRun, withFillRun } from '../../model/fillRun'
import type { FillRunSaid } from '../../model/fillRun'
import { backgroundPatch, markPatch } from '../../model/shapeColours'
import type { ArchDocument, ID, NodeStyle, ShapeKind } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { quick } from '../../ui/inspector/quickActions'
import { ruleOf } from '../../ui/shapeColours/pair'
import { patchByRule } from '../../ui/shapeColours/write'
import { getCommand, registerCommands, runCommand, unregisterCommands } from '../registry'
import { ADD_GRADIENT, GRADIENT_COMMAND, REMOVE_GRADIENT } from './gradientWords'
import { registerAllCommands } from './index'
import { node, resetApp, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => {
  registerAllCommands()
})

/** The colour that a person chooses on purpose in these rows, by its place in the palette of the fills. */
const CHOSEN = PALETTE[4]
const FILL_CHOSEN = `style.fill.${CHOSEN.id}`
const KILNS: Readonly<Record<string, string>> = { bisque: '#b45309', glaze: '#0e7490', slip: '#6d28d9', raku: '#be123c', ash: '#3f6212' }
/** The gradient that the kilns `bisque` and `raku` run in. */
const FIRED: FillRunSaid = { from: '#F4E3C1', to: '#5b2', direction: 'up' }
const RUN_WORDS = Object.values(FILL_RUN_WORDS)

/** A pottery of one layer: five boxes of which two run, a can that bears the words of a run, a tile with a mark, and a box in the fill of a new box. */
function pottery(): ArchDocument {
  const drawing = createDocument('Pottery')
  drawing.settings.shapeTheme = 'tiles'
  const layerId = drawing.layers[0].id
  const shape = (id: ID, kind: ShapeKind, fill: string, at: number) => createNode({ id, layerId, kind, x: at * 220, z: 0, label: id, style: { fill } })
  const shapes = [
    ...Object.entries(KILNS).map(([id, fill], at) => shape(id, 'box', fill, at)),
    shape('jar', 'cylinder', '#64748b', 5),
    createNode({ id: 'wheel', layerId, concept: 'model', theme: 'tiles', x: 6 * 220 }),
    createNode({ id: 'fresh', layerId, kind: 'box', x: 7 * 220, z: 0, label: 'fresh' }),
  ]
  for (const made of shapes) drawing.nodes[made.id] = made
  for (const id of ['bisque', 'raku', 'jar', 'wheel']) drawing.nodes[id].style = withFillRun(drawing.nodes[id].style, FIRED)
  return drawing
}

const text = () => serializeDocument(useDoc.getState().doc)
const steps = () => useDoc.getState().past.length
const runs = (id: ID) => shapeFillRun(node(id)) !== undefined
const wordsOf = (id: ID) => RUN_WORDS.filter((word) => word in node(id).style)
const title = () => getCommand(GRADIENT_COMMAND)!.title
/** The words of every style that stand with no value. */
const emptyWords = () => Object.values(useDoc.getState().doc.nodes).flatMap((shape) => Object.entries(shape.style).filter(([, value]) => value === undefined).map(([word]) => `${shape.id}.${word}`))
/** The hands of purpose, each choosing the colour of these rows for the selected shapes. */
const HANDS: ReadonlyArray<[string, (ids: ID[]) => void]> = [
  ['the command of the colour', () => runCommand(FILL_CHOSEN)],
  ['the chooser of the two colours', (ids) => patchByRule(ids, ruleOf('background', CHOSEN.color))],
  ['a quick fill', () => quick.fill(CHOSEN.id, CHOSEN.color)],
  [
    'a quick fill where the command of the colour is not registered',
    () => {
      const command = getCommand(FILL_CHOSEN)!
      unregisterCommands([FILL_CHOSEN])
      quick.fill(CHOSEN.id, CHOSEN.color)
      registerCommands([command])
    },
  ],
]

describe('a fill colour chosen on purpose on a shape whose fill has a gradient', () => {
  it.each(HANDS)('is that one colour by %s: the three words go off in one step, and one Undo makes the fill run again to the byte', (_hand, choose) => {
    resetApp(pottery())
    select(['bisque'])
    expect([runs('bisque'), title()]).toEqual([true, REMOVE_GRADIENT])
    const before = text()
    const stepsBefore = steps()
    choose(['bisque'])
    expect([node('bisque').style.fill, wordsOf('bisque'), emptyWords()]).toEqual([CHOSEN.color, [], []])
    expect(steps()).toBe(stepsBefore + 1)
    expect(title()).toBe(ADD_GRADIENT)
    useDoc.getState().undo()
    expect(text()).toBe(before)
    expect(runs('bisque')).toBe(true)
  })

  it('leaves the command of the gradient adding for a true reason: a press lays new ends from the colour that was chosen', () => {
    resetApp(pottery())
    select(['bisque'])
    runCommand(FILL_CHOSEN)
    runCommand(GRADIENT_COMMAND)
    expect([runs('bisque'), node('bisque').style.fillFrom, node('bisque').style.fillDirection, title()]).toEqual([true, CHOSEN.color, undefined, REMOVE_GRADIENT])
  })

  it.each(HANDS)('is one step over five shapes of which two run, by %s: the two lose their words and the three take the colour as before', (_hand, choose) => {
    resetApp(pottery())
    const kilns = Object.keys(KILNS)
    const stylesBefore = Object.fromEntries(kilns.map((id) => [id, node(id).style]))
    select(kilns)
    const stepsBefore = steps()
    choose(kilns)
    expect(steps()).toBe(stepsBefore + 1)
    for (const id of kilns) {
      const { fillFrom: _from, fillTo: _to, fillDirection: _direction, ...rest } = stylesBefore[id]
      expect(JSON.stringify(node(id).style)).toBe(JSON.stringify({ ...rest, fill: CHOSEN.color }))
    }
    expect(emptyWords()).toEqual([])
    useDoc.getState().undo()
    expect(kilns.map((id) => node(id).style)).toEqual(kilns.map((id) => stylesBefore[id]))
  })

  it('gives a picture with a mark and no mark colour the fill and the mark colour that the rule of the two colours gives it', () => {
    const drawing = pottery()
    drawing.nodes.wheel.style = createNode({ id: 'spare', layerId: drawing.layers[0].id, concept: 'model', theme: 'tiles' }).style
    resetApp(drawing)
    const before = node('wheel')
    const ruled = backgroundPatch(before, CHOSEN.color)
    expect(ruled).toHaveProperty('markColor')
    select(['wheel'])
    runCommand(FILL_CHOSEN)
    expect(node('wheel').style).toEqual({ ...before.style, ...ruled })
  })

  it('takes the words that a picture and a can bear undrawn off for another fill, and leaves them under a mark colour', () => {
    resetApp(pottery())
    expect([runs('wheel'), runs('jar'), wordsOf('wheel'), wordsOf('jar')]).toEqual([false, false, RUN_WORDS, RUN_WORDS])
    patchByRule(['wheel'], (shape) => markPatch(shape, CHOSEN.color))
    expect([node('wheel').style.markColor, wordsOf('wheel')]).toEqual([CHOSEN.color, RUN_WORDS])
    select(['wheel', 'jar'])
    const stepsBefore = steps()
    runCommand(FILL_CHOSEN)
    expect([wordsOf('wheel'), wordsOf('jar'), node('jar').style.fill, emptyWords(), steps()]).toEqual([[], [], CHOSEN.color, [], stepsBefore + 1])
  })
})

describe('a fill colour chosen under a look of the drawing, on a shape whose gradient the look turned into one colour', () => {
  /** Two unlike ends whose middle is the fill of a new box: the colour that a look of the drawing turns. */
  const AROUND_STOCK: FillRunSaid = { from: '#cfd5de', to: '#eff5fe', direction: 'right' }

  /** The pottery under Dark, with `fresh` running between two ends around its stock fill before the look was laid. */
  function underDark(): { stock: string; ran: NodeStyle; dark: string } {
    const drawing = pottery()
    const stock = drawing.nodes.fresh.style.fill
    drawing.nodes.fresh.style = withFillRun(drawing.nodes.fresh.style, AROUND_STOCK)
    expect(drawing.nodes.fresh.style.fill).toBe(stock)
    resetApp(drawing)
    const ran = node('fresh').style
    expect(runs('fresh')).toBe(true)
    runCommand('look.drawing.dark')
    const dark = node('fresh').style.fill
    expect([dark === stock, runs('fresh'), wordsOf('fresh')]).toEqual([false, false, RUN_WORDS])
    select(['fresh'])
    return { stock, ran, dark }
  }

  it.each<[string, (ids: ID[], colour: string) => void]>([
    ['the field of the row', (ids, colour) => patchByRule(ids, (shape) => backgroundPatch(shape, colour))],
    ['the chooser of the two colours', (ids, colour) => patchByRule(ids, ruleOf('background', colour))],
  ])('writes nothing where the colour that is shown is chosen again by %s, and As drawn makes the fill run as before the look', (_hand, choose) => {
    const { ran, dark } = underDark()
    const before = text()
    const stepsBefore = steps()
    choose(['fresh'], dark)
    expect([text() === before, steps()]).toEqual([true, stepsBefore])
    runCommand('look.drawing.none')
    expect(runs('fresh')).toBe(true)
    expect(JSON.stringify(node('fresh').style)).toBe(JSON.stringify(ran))
  })

  it('is one colour where another colour is chosen: the three words go off, and As drawn leaves that colour', () => {
    underDark()
    runCommand(FILL_CHOSEN)
    expect([node('fresh').style.fill, wordsOf('fresh')]).toEqual([CHOSEN.color, []])
    runCommand('look.drawing.none')
    expect([node('fresh').style.fill, wordsOf('fresh'), emptyWords()]).toEqual([CHOSEN.color, [], []])
  })
})
