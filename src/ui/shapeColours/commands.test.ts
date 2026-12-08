// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandMeta, commandUnavailable } from '../../commands/meta'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { createDocument, createNode, PALETTE } from '../../model/defaults'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { quick } from '../inspector/quickActions'
import { AS_DRAWN_COMMAND, CHOOSER } from './commands'
import { chipStands } from './door'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * A shape's two colours in the app's list of commands. "Text colour: White" and its thirteen like: there in both
 * interfaces, what they write and to which of the selected shapes, when they are ticked, and what a greyed one
 * says. "Background and text colours…", which opens the chooser. And "Fill: Orange", which writes by the same rule.
 */

const IDS = ['auto', ...PALETTE.map((s) => s.id)].map((id) => `style.text.${id}`)
const WHITE = 'style.text.white'
const AUTO = 'style.text.auto'

const style = (id: ID) => useDoc.getState().doc.nodes[id].style
const textColor = (id: ID) => style(id).textColor
const markColor = (id: ID) => style(id).markColor
const ORANGE = PALETTE.find((s) => s.id === 'orange')!.color
const steps = () => useDoc.getState().past.length
const command = (id: string) => getCommand(id)!

beforeAll(() => registerAllCommands())
beforeEach(() => {
  const drawing = createDocument()
  drawing.settings.shapeTheme = 'tiles'
  const layerId = drawing.layers[0].id
  for (const [i, id] of ['a', 'b', 'c'].entries()) drawing.nodes[id] = createNode({ id, layerId, kind: 'roundedBox', x: i * 200 })
  drawing.nodes.words = createNode({ id: 'words', layerId, kind: 'text', z: 200 })
  drawing.nodes.tile = createNode({ id: 'tile', layerId, concept: 'model', theme: 'tiles', z: 400 })
  drawing.nodes.lambda = createNode({ id: 'lambda', layerId, concept: 'aws-lambda', theme: 'tiles', x: 200, z: 400 })
  drawing.nodes.person = createNode({ id: 'person', layerId, kind: 'person', x: 400, z: 400 })
  resetApp(drawing)
})

describe('the commands "Text colour: …"', () => {
  it('are fourteen, in the group Style, each with its colour beside its title and no key of its own', () => {
    expect(allCommands().filter((c) => c.id.startsWith('style.text.')).map((c) => c.id)).toEqual(IDS)
    expect(command(AUTO)).toMatchObject({ title: 'Text colour: Auto', group: 'Style' })
    for (const swatch of PALETTE) {
      const id = `style.text.${swatch.id}`
      expect(command(id)).toMatchObject({ title: `Text colour: ${swatch.name}`, group: 'Style' })
      expect(command(id).keys).toBeUndefined()
      expect(commandMeta(id)?.swatch).toBe(swatch.color)
      expect(command(id).keywords).toContain('text colour color ink letter name mark font')
    }
  })

  it('are there in Basic as in AI factory', () => {
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      expect(IDS.filter((id) => getCommand(id) === undefined), appMode).toEqual([])
    }
  })

  it('colour the name on one box, and take it back to automatic', () => {
    select(['a'])
    const before = JSON.stringify(useDoc.getState().doc.nodes)
    runCommand(WHITE)
    expect(textColor('a')).toBe('#ffffff')
    expect(command(WHITE).checked?.()).toBe(true)
    expect(command(AUTO).checked?.()).toBe(false)
    runCommand(AUTO)
    expect(JSON.stringify(useDoc.getState().doc.nodes)).toBe(before)
    expect(command(AUTO).checked?.()).toBe(true)
  })

  it('colour three boxes and a free text as one undo step', () => {
    select(['a', 'b', 'c', 'words'])
    const from = steps()
    runCommand('style.text.yellow')
    expect(steps() - from).toBe(1)
    expect(['a', 'b', 'c', 'words'].map(textColor)).toEqual(Array(4).fill('#ffd23f'))
  })

  it('never colour a name that stands under a shape: on a tile and on AWS\'s icon they colour the mark, a person is left as it is', () => {
    select(['a', 'tile', 'lambda', 'person'])
    const person = JSON.stringify(style('person'))
    const from = steps()
    runCommand(WHITE)
    expect(steps() - from).toBe(1)
    expect(['a', 'tile', 'lambda'].map(textColor)).toEqual(['#ffffff', 'auto', 'auto'])
    expect(['tile', 'lambda'].map(markColor)).toEqual(['#ffffff', '#ffffff'])
    expect(JSON.stringify(style('person'))).toBe(person)
    // Ticked by the shapes that have something written or drawn on them alone.
    expect(command(WHITE).checked?.()).toBe(true)
  })

  it('are not ticked by a colour a picture only shows by itself: AWS\'s white sign ticks "White" once it is chosen', () => {
    select(['lambda'])
    expect(isEnabled(command(WHITE))).toBe(true)
    expect(command(WHITE).checked?.()).toBe(false)
    runCommand(WHITE)
    expect(markColor('lambda')).toBe('#ffffff')
    expect(command(WHITE).checked?.()).toBe(true)
  })

  it('rest over a shape with nothing written or drawn on it, and say where its name\'s colour is chosen', () => {
    select(['person'])
    expect(isEnabled(command(WHITE))).toBe(false)
    expect(commandUnavailable(WHITE)).toBe('Nothing is written on this shape. Its name stands under it: the chip on the bar colours it.')
    runCommand(WHITE)
    expect(textColor('person')).toBe('auto')
  })

  it('are what a quick fill of the bar runs when it is pressed with Shift', () => {
    select(['a', 'tile'])
    quick.text('white')
    expect([textColor('a'), markColor('tile')]).toEqual(['#ffffff', '#ffffff'])
  })

  it('rest with nothing selected, in the words the fills rest with', () => {
    select([])
    expect(isEnabled(command(WHITE))).toBe(false)
    expect(commandUnavailable(WHITE)).toBe(commandUnavailable('style.fill.white'))
  })
})

describe('the command "Background and text colours…"', () => {
  it('is in the list in both interfaces, in the group Style, with no key of its own', () => {
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      expect(command(CHOOSER), appMode).toMatchObject({ title: 'Background and text colours…', group: 'Style' })
    }
    expect(command(CHOOSER).keys).toBeUndefined()
  })

  it('opens the chooser of the chip that stands on the bar', () => {
    const open = vi.fn()
    const away = chipStands(open)
    select(['a'])
    expect(isEnabled(command(CHOOSER))).toBe(true)
    runCommand(CHOOSER)
    expect(open).toHaveBeenCalledTimes(1)
    away()
    expect(isEnabled(command(CHOOSER))).toBe(false)
  })

  it('rests with nothing selected, over locked shapes and while the bar is hidden, each with its reason', () => {
    select([])
    expect(commandUnavailable(CHOOSER)).toBe(commandUnavailable('style.fill.white'))
    select(['a'])
    expect(commandUnavailable(CHOOSER)).toBe('The bar over the selection is hidden')
    useDoc.getState().updateNodes(['a'], { locked: true })
    expect(commandUnavailable(CHOOSER)).toBe(commandUnavailable('shape.turnInto'))
    expect(commandUnavailable(CHOOSER)).toMatch(/^The selected shape is locked\. Unlock it/)
  })
})

describe('"Fill: Orange" and the quick fills of the bar', () => {
  it('write by the rule of the two colours, each shape its own patch, as one undo step; a text is left as it is', () => {
    select(['a', 'words', 'tile', 'lambda'])
    const words = JSON.stringify(style('words'))
    const from = steps()
    runCommand('style.fill.orange')
    expect(steps() - from).toBe(1)
    expect(style('a')).toMatchObject({ fill: ORANGE })
    expect(markColor('a')).toBeUndefined()
    expect(style('tile')).toMatchObject({ fill: ORANGE, markColor: 'auto' })
    expect(style('lambda')).toMatchObject({ fill: ORANGE, markColor: 'auto' })
    expect(JSON.stringify(style('words'))).toBe(words)
  })

  it('give one picture by both doors: the bar\'s Orange and "Fill: Orange" write the same style', () => {
    select(['tile'])
    quick.fill('orange', ORANGE)
    const byBar = { ...style('tile') }
    useDoc.getState().undo()
    runCommand('style.fill.orange')
    expect(style('tile')).toEqual(byBar)
    expect(command('style.fill.orange').checked?.()).toBe(true)
  })

  it("are not ticked by a fill AWS's icon stores and does not wear", () => {
    useDoc.getState().updateNodes(['lambda'], { style: { fill: ORANGE } })
    select(['lambda'])
    expect(command('style.fill.orange').checked?.()).toBe(false)
  })
})

describe('the command "Colours as drawn"', () => {
  it('is in the list in both interfaces, in the group Style, with no key of its own', () => {
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      expect(command(AS_DRAWN_COMMAND), appMode).toMatchObject({ title: 'Colours as drawn', group: 'Style' })
    }
    expect(command(AS_DRAWN_COMMAND).keys).toBeUndefined()
  })

  it('gives the selected pictures the colours they were drawn in, as one undo step, and leaves a box as it is', () => {
    select(['a', 'tile', 'lambda'])
    runCommand(WHITE)
    expect(['tile', 'lambda'].map(markColor)).toEqual(['#ffffff', '#ffffff'])
    const box = JSON.stringify(style('a'))
    const from = steps()
    expect(isEnabled(command(AS_DRAWN_COMMAND))).toBe(true)
    runCommand(AS_DRAWN_COMMAND)
    expect(steps() - from).toBe(1)
    expect(['tile', 'lambda'].map(markColor)).toEqual([undefined, undefined])
    expect(JSON.stringify(style('a'))).toBe(box)
    useDoc.getState().undo()
    expect(['tile', 'lambda'].map(markColor)).toEqual(['#ffffff', '#ffffff'])
  })

  it('a background alone is a repaint: after "Fill: Blue" each icon gets its own background back, and the command then rests with a reason that is so', () => {
    const icons: ID[] = ['tile', 'lambda']
    const own = icons.map((id) => JSON.stringify(style(id)))
    select([...icons, 'a'])
    runCommand('style.fill.blue')
    expect(isEnabled(command(AS_DRAWN_COMMAND))).toBe(true)
    runCommand(AS_DRAWN_COMMAND)
    expect(icons.map((id) => JSON.stringify(style(id)))).toEqual(own)
    expect(isEnabled(command(AS_DRAWN_COMMAND))).toBe(false)
    expect(commandUnavailable(AS_DRAWN_COMMAND)).toBe('Every selected icon is in the colours it was drawn in')
  })

  it('rests with nothing selected, over shapes that are no icons and over icons as they were drawn, each with its reason', () => {
    select([])
    expect(commandUnavailable(AS_DRAWN_COMMAND)).toBe(commandUnavailable('style.fill.white'))
    select(['a', 'words'])
    expect(isEnabled(command(AS_DRAWN_COMMAND))).toBe(false)
    expect(commandUnavailable(AS_DRAWN_COMMAND)).toBe('No selected shape is an icon: only an icon has colours it was drawn in')
    select(['a', 'tile'])
    expect(isEnabled(command(AS_DRAWN_COMMAND))).toBe(false)
    expect(commandUnavailable(AS_DRAWN_COMMAND)).toBe('Every selected icon is in the colours it was drawn in')
    runCommand(WHITE)
    expect(isEnabled(command(AS_DRAWN_COMMAND))).toBe(true)
  })
})
