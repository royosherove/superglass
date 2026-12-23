// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { ADD_GRADIENT, fillIsOfTheLook, GRADIENT_COMMAND, REMOVE_GRADIENT } from '../../commands/defs/gradientWords'
import { PICTURE_FILL_COMMAND } from '../../commands/defs/pictureFillWords'
import { node, resetApp, select } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, holdInput, registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { LOOKS } from '../../look/palette'
import { createDocument, createNode } from '../../model/defaults'
import { shapeFillRun } from '../../model/fillRun'
import type { ArchDocument, ID, ShapeKind } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { LOOK_NAMES, lookTitle } from '../../ui/look/words'
import { buildContextMenu } from './contextMenu'
import { actions, idOutline, rowsUnder } from './menuTestkit'
import { EXPLAIN_AND_PLAY, MORE } from './shapeMenuWords'

/**
 * The row of the gradient command in the menu of a shape: one row under "More", made by the command alone (its
 * title, and its reason while it cannot run). It stands for a selection with a shape that takes a gradient, is
 * greyed with the reason where the look of the drawing coloured the fill, and is left out where no selected shape
 * takes a gradient: that menu is the menu without the command.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const FIRST_LEVEL_MOST = 10
const SENTENCE_MOST = 120
const AT = { x: 400, y: 300 }
const MOVE_TO_LAYER = 'layer'

/** Colours of a harbour's own: no look of the drawing has them in stock, so a look leaves them. */
const OWN = { lamp: '#c2557a', lens: '#3f8f6b', shore: '#7a6fd1' }
const CREST = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="#d9a441" data-role="body"/></svg>'

/** A lighthouse: two boxes and a zone in colours of their own, a box in the fill of a new box, a can, a sticky note and an icon shape. */
function lighthouse(): ArchDocument {
  const drawing = createDocument('Lighthouse')
  const layerId = drawing.layers[0].id
  const shape = (id: ID, kind: ShapeKind, column: number, fill?: string) => createNode({ id, layerId, kind, x: column * 240, z: 0, label: id, ...(fill ? { style: { fill } } : {}) })
  const shapes = [
    shape('lamp', 'box', 0, OWN.lamp),
    shape('lens', 'box', 1, OWN.lens),
    shape('shore', 'zone', 2, OWN.shore),
    shape('keeper', 'box', 3),
    shape('tank', 'cylinder', 4),
    shape('memo', 'note', 5),
    createNode({ id: 'crest', layerId, x: 6 * 240, z: 0, label: 'crest', artSvg: CREST }),
  ]
  for (const one of shapes) drawing.nodes[one.id] = one
  return drawing
}

const menuOf = (ids: readonly ID[]): MenuItem[] => {
  select([...ids])
  return buildContextMenu({ type: 'node', id: ids[0] }, AT)
}
const under = (ids: readonly ID[]) => rowsUnder(menuOf(ids), MORE)
const rowsOf = (ids: readonly ID[]): MenuActionItem[] => actions(under(ids)).filter((row) => row.id === GRADIENT_COMMAND)
/** The ids of a menu at its first level and one level down: what the menu is, row by row. */
const ids = (selected: readonly ID[]) => {
  const menu = menuOf(selected)
  return [idOutline(menu), idOutline(rowsUnder(menu, EXPLAIN_AND_PLAY)), idOutline(rowsUnder(menu, MORE))]
}
const without = (rows: string[][]) => rows.map((level) => level.filter((id) => id !== GRADIENT_COMMAND))
/** What these do with the command out of the registry; it is registered again after, the same command. */
function withTheCommandGone<T>(asked: () => T): T {
  const command = getCommand(GRADIENT_COMMAND)
  if (!command) throw new Error('The gradient command is not registered')
  unregisterCommands([GRADIENT_COMMAND])
  try {
    return asked()
  } finally {
    registerCommands([command])
  }
}

const text = () => serializeDocument(useDoc.getState().doc)
const steps = () => useDoc.getState().past.length
const runs = (id: ID) => shapeFillRun(node(id)) !== undefined
const sentence = (look: (typeof LOOKS)[number]) => fillIsOfTheLook(LOOK_NAMES[look], lookTitle('none'))

beforeAll(() => registerAllCommands())
beforeEach(() => void resetApp(lighthouse()))

describe.each<AppMode>(['basic', 'factory'])('the row of the gradient command in the menu of a shape, in %s', (appMode) => {
  beforeEach(() => useUI.setState({ appMode }))

  it.each([
    ['a box alone', ['lamp']],
    ['a zone alone', ['shore']],
    ['a box with a can', ['lamp', 'tank']],
  ])('is one row under "More" for %s: after the picture row where that stands, before "Move to layer", by the title of the command', (_, selected) => {
    const more = idOutline(under(selected))
    const place = more.indexOf(GRADIENT_COMMAND)
    expect(rowsOf(selected)).toHaveLength(1)
    expect(more[place + 1]).toBe(MOVE_TO_LAYER)
    if (more.includes(PICTURE_FILL_COMMAND)) expect(more[place - 1]).toBe(PICTURE_FILL_COMMAND)
    const [row] = rowsOf(selected)
    expect(row).toMatchObject({ label: ADD_GRADIENT, disabled: false })
    expect([row.shortcut, row.description]).toEqual([undefined, undefined])
    const first = menuOf(selected)
    expect(idOutline(first)).not.toContain(GRADIENT_COMMAND)
    expect(actions(first).length).toBeLessThanOrEqual(FIRST_LEVEL_MOST)
  })

  it('stands in the place of the picture row on a zone, which takes a gradient and no picture', () => {
    expect(idOutline(under(['shore']))).not.toContain(PICTURE_FILL_COMMAND)
    expect(idOutline(under(['lamp']))).toContain(PICTURE_FILL_COMMAND)
    const [ofABox, ofAZone] = [idOutline(under(['lamp'])), idOutline(under(['shore']))]
    expect(ofAZone[ofAZone.indexOf(GRADIENT_COMMAND) - 1]).toBe(ofABox[ofABox.indexOf(PICTURE_FILL_COMMAND) - 1])
  })

  it.each([
    ['a can', 'tank'],
    ['a sticky note', 'memo'],
    ['an icon shape', 'crest'],
  ])('is not there for %s alone, also under a look and while the editor takes no editing: the menu is the menu without the command', (_, alone) => {
    const asWithout = () => expect(ids([alone])).toEqual(withTheCommandGone(() => ids([alone])))
    asWithout()
    runCommand('look.drawing.dark')
    asWithout()
    runCommand('look.drawing.none')
    const release = holdInput('a window over the stage')
    try {
      asWithout()
    } finally {
      release()
    }
  })
})

describe('a press of the row of the gradient command', () => {
  it('runs the fill of both boxes and leaves the can: one step; the row then removes, and a press gives the document back to the byte', () => {
    const selected = ['lamp', 'lens', 'tank']
    const before = text()
    const tank = JSON.stringify(node('tank'))
    const stepsBefore = steps()
    rowsOf(selected)[0].onSelect?.()
    expect([runs('lamp'), runs('lens'), runs('tank')]).toEqual([true, true, false])
    expect(JSON.stringify(node('tank'))).toBe(tank)
    expect(steps()).toBe(stepsBefore + 1)
    const [again] = rowsOf(selected)
    expect(again).toMatchObject({ label: REMOVE_GRADIENT, disabled: false })
    again.onSelect?.()
    expect(text()).toBe(before)
    expect(steps()).toBe(stepsBefore + 2)
    expect(rowsOf(selected)[0].label).toBe(ADD_GRADIENT)
  })
})

describe.each(LOOKS)('the row of the gradient command under the look %s', (look) => {
  it('is greyed over a box whose fill the look coloured and says the reason of the command under its words: a press writes nothing', () => {
    const stock = node('keeper').style.fill
    runCommand(`look.drawing.${look}`)
    expect(node('keeper').style.fill).not.toBe(stock)
    const [row] = rowsOf(['keeper'])
    expect(row).toMatchObject({ label: ADD_GRADIENT, disabled: true, description: sentence(look) })
    expect(row.description).toBe(commandUnavailable(GRADIENT_COMMAND))
    const before = text()
    const stepsBefore = steps()
    row.onSelect?.()
    expect([text(), steps()]).toEqual([before, stepsBefore])
  })

  it('can be pressed over a box whose fill the look left, and over every box when the drawing is as drawn again', () => {
    runCommand(`look.drawing.${look}`)
    expect(node('lamp').style.fill).toBe(OWN.lamp)
    expect(rowsOf(['lamp'])[0]).toMatchObject({ disabled: false })
    expect(rowsOf(['lamp'])[0].description).toBeUndefined()
    runCommand('look.drawing.none')
    expect(rowsOf(['keeper'])[0]).toMatchObject({ label: ADD_GRADIENT, disabled: false })
    expect(rowsOf(['keeper'])[0].description).toBeUndefined()
  })

  it('has a reason that the two lines under a row hold: 120 letters at the most', () => {
    expect(sentence(look).length).toBeLessThanOrEqual(SENTENCE_MOST)
  })
})

describe('the row of the gradient command where the command cannot be asked', () => {
  it('is greyed with no second line while the editor takes no editing at all, as the row beside it', () => {
    const release = holdInput('a window over the stage')
    try {
      const beside = actions(under(['lamp'])).filter((row) => row.id === GRADIENT_COMMAND || row.id === 'suggest.open')
      expect(beside.map((row) => [row.id, row.disabled, row.description])).toEqual([
        ['suggest.open', true, undefined],
        [GRADIENT_COMMAND, true, undefined],
      ])
    } finally {
      release()
    }
  })

  it('is left out where the command is not registered: the menu is the menu without it, and the command is back after', () => {
    const command = getCommand(GRADIENT_COMMAND)
    const here = ids(['lamp'])
    expect(here.flat()).toContain(GRADIENT_COMMAND)
    expect(withTheCommandGone(() => ids(['lamp']))).toEqual(without(here))
    expect(getCommand(GRADIENT_COMMAND)).toBe(command)
    expect(ids(['lamp'])).toEqual(here)
  })
})
