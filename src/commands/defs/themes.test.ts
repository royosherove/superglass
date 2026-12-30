// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerShapeTheme, shapeThemes } from '../../art'
import robot from '../../art/testing/robot.svg?raw'
import { createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { commandHint } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, installHotkeys, isEnabled, runCommand } from '../registry'
import { refreshThemeCommands, registerAllCommands } from './index'
import { doc, edge, node, press, resetApp, sampleDocument, toasts, ui } from './testkit'
import { ICON_SET, NEXT_ICON_SET } from './themeWords'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/** A second artwork, so that two themes can draw the same concept differently. */
const CRATE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 30" data-height="12"><rect x="2" y="2" width="36" height="26" fill="#ff9a3d" data-role="body"/></svg>'

let uninstall = () => {}

beforeAll(() => {
  // Two themes with artwork, as the built-in ones have. Toys draws Slack and the always-on agent; Crates draws
  // Slack (differently) and the unit tests.
  registerShapeTheme({ id: 'toys', name: 'Toys', description: 'Chunky little robots.' }, { slack: robot, 'always-on-agent': robot })
  registerShapeTheme({ id: 'crates', name: 'Crates', description: '' }, { slack: CRATE, 'unit-tests': CRATE })
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

/**
 * The sample diagram, drawn in the classic theme, with three shapes from the concept library added to it:
 * Slack and Unit tests on the base layer (joined by a connector) and an always-on agent on the layer above.
 */
function factory(): ArchDocument {
  const document = sampleDocument()
  document.settings.shapeTheme = 'classic'
  const concepts = [
    createNode({ id: 'slack', layerId: 'base', concept: 'slack', theme: 'classic', x: 0, z: 300 }),
    createNode({ id: 'tests', layerId: 'base', concept: 'unit-tests', theme: 'classic', x: 300, z: 300, label: 'Our tests' }),
    createNode({ id: 'agent', layerId: 'mid', concept: 'always-on-agent', theme: 'classic', x: 300, z: 0 }),
  ]
  for (const shape of concepts) document.nodes[shape.id] = shape
  return document
}

beforeEach(() => {
  resetApp(factory())
})

const checked = (id: string) => getCommand(id)!.checked?.()
const theme = () => doc().settings.shapeTheme
const look = (id: string) => ({ kind: node(id).kind, art: node(id).art })

/**
 * The files of the window that name the thing to a person, as they are written: the commands, the View menu, the
 * Design tab's field, the rail's field, what is said of a set that is away, the packs' count and an example's
 * description.
 */
const NAMES_THE_THING = import.meta.glob<string>(
  [
    './themes.ts',
    '../../ui/chrome/menuSpec.ts',
    '../../ui/inspector/DiagramSections.tsx',
    '../../ui/rail/ThemeSwitcher.tsx',
    '../../ui/extend/icons/away.ts',
    '../../ui/extend/icons/stepTelling.ts',
    '../../packs/said.ts',
    '../../samples/index.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
)

/** The ids of the commands the palette lists for a query, best first. */
function found(query: string): string[] {
  return paletteRows(allCommands(), query)
    .filter((row): row is PaletteItem => row.type === 'command')
    .map((row) => row.command.id)
}

describe('a command for each shape theme', () => {
  it('is named after the theme and says which theme the diagram is drawn in', () => {
    for (const { id, name } of shapeThemes()) {
      expect(getCommand(`theme.${id}`), id).toMatchObject({ title: `Icon set: ${name}`, group: 'View' })
      expect(checked(`theme.${id}`), id).toBe(id === 'classic')
    }
    expect(commandHint('theme.toys')).toBe('Chunky little robots.')
    expect(commandHint('theme.crates')).toBeUndefined()
  })

  it('re-skins the shapes that came from the concept library and nothing else', () => {
    const before = doc()
    expect(runCommand('theme.toys')).toBe(true)
    expect(theme()).toBe('toys')
    expect(checked('theme.toys')).toBe(true)
    expect(checked('theme.classic')).toBe(false)
    // Toys has artwork for Slack and the agent; the unit tests keep their basic shape.
    expect(look('slack')).toEqual({ kind: 'art', art: 'toys/slack' })
    expect(look('agent')).toEqual({ kind: 'art', art: 'toys/always-on-agent' })
    expect(node('tests')).toBe(before.nodes.tests)
    // Everything else is exactly as it was: plain shapes, connectors, layers, where things are and what they say.
    for (const id of ['a', 'b', 'c', 'm']) expect(node(id), id).toBe(before.nodes[id])
    expect(edge('ab')).toBe(before.edges.ab)
    expect(doc().layers).toBe(before.layers)
    expect(node('slack')).toMatchObject({ label: 'Slack', position: before.nodes.slack.position, layerId: 'base', concept: 'slack' })
  })

  it('says which theme it is now and that Undo brings the old one back, and Undo does', () => {
    const before = doc()
    runCommand('theme.toys')
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0]).toMatch(/^Icon set: Toys\. Undo \(.+\) brings back Classic shapes\.$/)
    // One undo step for the whole diagram.
    expect(useDoc.getState().past).toHaveLength(1)
    runCommand('edit.undo')
    expect(doc()).toBe(before)
    expect(checked('theme.classic')).toBe(true)
    runCommand('edit.redo')
    expect(look('slack')).toEqual({ kind: 'art', art: 'toys/slack' })
  })

  it('goes from one theme with artwork straight to another', () => {
    runCommand('theme.toys')
    runCommand('theme.crates')
    expect(look('slack')).toEqual({ kind: 'art', art: 'crates/slack' })
    // Crates has no artwork for the agent, so it is back to its cloud; it has some for the unit tests.
    expect(look('agent')).toEqual({ kind: 'cloud', art: undefined })
    expect(look('tests')).toEqual({ kind: 'art', art: 'crates/unit-tests' })
    expect(node('tests').label).toBe('Our tests')
    expect(toasts().at(-1)).toMatch(/^Icon set: Crates\. Undo \(.+\) brings back Toys\.$/)
    runCommand('theme.classic')
    expect(['slack', 'tests', 'agent'].map((id) => node(id).kind)).toEqual(['roundedBox', 'roundedBox', 'cloud'])
  })

  it('leaves the diagram alone, and says so, when it is drawn in that theme already', () => {
    runCommand('theme.classic')
    expect(toasts()).toEqual(['The icon set is already Classic shapes.'])
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('says so when no shape in the diagram is one that the theme draws differently', () => {
    resetApp(sampleDocument())
    useDoc.getState().setShapeTheme('classic')
    useDoc.getState().setDocument(doc())
    runCommand('theme.toys')
    expect(theme()).toBe('toys')
    expect(toasts()[0]).toMatch(/^Icon set: Toys\. No shape here changes with it\. Undo \(.+\) brings back Classic shapes\.$/)
  })

  it('counts the shapes of the diagrams inside shapes too', () => {
    const document = sampleDocument()
    document.settings.shapeTheme = 'classic'
    const inner = newSubDiagram('Inside Client', 'inner')
    inner.nodes.deep = createNode({ id: 'deep', layerId: inner.layers[0].id, concept: 'slack', theme: 'classic' })
    document.diagrams = { inner }
    document.nodes.a.explodesTo = 'inner'
    resetApp(document)
    runCommand('theme.toys')
    expect(doc().diagrams?.inner.nodes.deep).toMatchObject({ kind: 'art', art: 'toys/slack' })
    expect(toasts()[0]).toMatch(/^Icon set: Toys\. Undo /)
  })
})

describe('stepping through the shape themes', () => {
  it('goes to the next theme with Shift+T, in menu order, and round to the first again', () => {
    const order = shapeThemes().map((t) => t.id)
    expect(order.slice(-3)).toEqual(['toys', 'crates', 'classic'])
    // The diagram starts in the classic theme, the last one: the first press wraps round.
    const visited: string[] = []
    for (let i = 0; i < order.length; i++) {
      expect(press('Shift+T').defaultPrevented).toBe(true)
      visited.push(theme())
    }
    expect(visited).toEqual(order)
    expect(toasts().at(-1)).toMatch(/^Icon set: Classic shapes\. Undo \(.+\) brings back Crates\.$/)
  })

  it('keeps one message on screen, about the theme the diagram is in now, however fast the steps', () => {
    const rounds = shapeThemes().length + 2
    for (let i = 0; i < rounds; i++) {
      press('Shift+T')
      const name = shapeThemes().find((t) => t.id === theme())?.name
      expect(toasts(), `step ${i + 1}`).toHaveLength(1)
      expect(toasts()[0]).toMatch(new RegExp(`^Icon set: ${name}\\. `))
    }
    // Messages from elsewhere are left alone.
    ui().toast('Saved.')
    runCommand('theme.classic')
    expect(toasts()).toHaveLength(2)
    expect(toasts()[0]).toBe('Saved.')
  })

  it('says where the next step leads', () => {
    useDoc.getState().setShapeTheme('toys')
    expect(commandHint('theme.next')).toBe('To Crates')
    expect(isEnabled(getCommand('theme.next')!)).toBe(true)
  })

  it('is one undo step per theme', () => {
    useDoc.getState().setShapeTheme('toys')
    const before = doc()
    runCommand('theme.next')
    expect(theme()).toBe('crates')
    runCommand('edit.undo')
    expect(doc()).toBe(before)
  })

  it('leaves T, and typing, alone', () => {
    press('T')
    expect(ui().placing).toEqual({ kind: 'text' })
    expect(theme()).toBe('classic')
    const field = document.createElement('input')
    document.body.appendChild(field)
    expect(press('Shift+T', field).defaultPrevented).toBe(false)
    expect(theme()).toBe('classic')
    field.remove()
  })
})

describe('new shapes from the concept library', () => {
  it('are drawn the way the diagram’s theme draws them', () => {
    useDoc.getState().setShapeTheme('toys')
    runCommand('insert.concept.slack')
    expect(ui().placing).toEqual({ concept: 'slack' })
    press('Enter')
    const [id] = ui().selection.nodeIds
    expect(node(id)).toMatchObject({ kind: 'art', art: 'toys/slack', concept: 'slack', label: 'Slack' })
    // A concept the theme has no artwork for is its basic shape, as in the classic theme.
    runCommand('insert.concept.jenkins')
    press('Enter')
    expect(node(ui().selection.nodeIds[0])).toMatchObject({ kind: 'roundedBox', concept: 'jenkins' })
    expect(node(ui().selection.nodeIds[0]).art).toBeUndefined()
  })

  it('are basic shapes in the classic theme', () => {
    runCommand('insert.concept.slack')
    press('Enter')
    expect(node(ui().selection.nodeIds[0])).toMatchObject({ kind: 'roundedBox', concept: 'slack' })
  })
})

describe('the palette', () => {
  it('finds a set by its name, and all of them by "icon set" and by the words they had, "shape theme" and "theme"', () => {
    expect(found('toys')[0]).toBe('theme.toys')
    expect(found('crates')[0]).toBe('theme.crates')
    expect(found('classic')[0]).toBe('theme.classic')
    const all = ['theme.next', ...shapeThemes().map((t) => `theme.${t.id}`)].sort()
    for (const typed of ['icon set', 'shape theme', 'theme']) expect(found(typed).slice(0, all.length).sort(), typed).toEqual(all)
    expect(found('next icon set')[0]).toBe('theme.next')
    expect(found('next theme')[0]).toBe('theme.next')
    // Dark and light are a theme too, of the interface: still found by that word, after the icon sets.
    expect(found('theme')).toContain('view.theme')
    expect(found('dark')[0]).toBe('view.theme')
  })

  it('still answers a person who learnt the words the titles had: "shape theme toys" is Toys, and "next shape theme" the step', () => {
    expect(found('shape theme toys')[0]).toBe('theme.toys')
    expect(found('next shape theme')[0]).toBe('theme.next')
  })

  it('shows which theme is in use', () => {
    runCommand('theme.crates')
    const rows = paletteRows(allCommands(), 'icon set').filter((row): row is PaletteItem => row.type === 'command')
    expect(rows.filter((row) => row.checked).map((row) => row.command.id)).toEqual(['theme.crates'])
  })

  it('leads with the set in use where the thing is typed and no set: Return on it leaves the drawing the very drawing, with no step of Undo, and says so', () => {
    runCommand('theme.crates')
    const drawn = doc()
    const steps = useDoc.getState().past.length
    for (const typed of ['icon set', 'icon', 'theme']) {
      const [first] = found(typed)
      expect(first, typed).toBe('theme.crates')
      runCommand(first)
      expect(doc(), typed).toBe(drawn)
      expect(useDoc.getState().past, typed).toHaveLength(steps)
      expect(toasts().at(-1), typed).toBe('The icon set is already Crates.')
    }
  })

  it('leads as it did with a set that is typed by its name, whichever set is in use', () => {
    const typings = ['toys', 'classic', 'slate', 'icon set toys', 'icon tiles', 'icon set factory']
    const led = typings.map((typed) => found(typed)[0])
    expect(led.slice(0, 2)).toEqual(['theme.toys', 'theme.classic'])
    runCommand('theme.crates')
    expect(typings.map((typed) => found(typed)[0])).toEqual(led)
  })

  it('does not put the set in use before the set that a word names: “tiles” in a drawing drawn in the set whose second line says that word', () => {
    const saysIt = shapeThemes().find((set) => set.id !== 'tiles' && /\btiles\b/i.test(set.description))!
    useDoc.getState().setShapeTheme(saysIt.id)
    expect(checked(`theme.${saysIt.id}`)).toBe(true)
    const list = found('tiles')
    expect(list[0]).toBe('theme.tiles')
    expect(list).toContain(`theme.${saysIt.id}`)
  })
})

describe('one word for the thing', () => {
  it('is said by every file of the window that names it to a person: none says "shape theme" outside a comment', () => {
    expect(Object.keys(NAMES_THE_THING)).toHaveLength(8)
    for (const [file, text] of Object.entries(NAMES_THE_THING)) {
      const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')
      expect(code, file).not.toMatch(/shape themes?\b/i)
    }
  })

  it('is read from one place by the titles, the View menu’s row and the two fields', () => {
    expect([ICON_SET, NEXT_ICON_SET]).toEqual(['Icon set', 'Next icon set'])
    expect(getCommand('theme.next')?.title).toBe(NEXT_ICON_SET)
    for (const file of ['../../ui/chrome/menuSpec.ts', '../../ui/inspector/DiagramSections.tsx', '../../ui/rail/ThemeSwitcher.tsx']) expect(NAMES_THE_THING[file], file).toContain('ICON_SET')
  })
})

describe('themes added while the app runs', () => {
  it('get their command when the list is refreshed, once', () => {
    registerShapeTheme({ id: 'late', name: 'Latecomers', description: 'Drawn after the app started.' }, { slack: CRATE })
    expect(getCommand('theme.late')).toBeUndefined()
    expect(refreshThemeCommands()).toBe(1)
    expect(getCommand('theme.late')).toMatchObject({ title: 'Icon set: Latecomers', group: 'View' })
    expect(refreshThemeCommands()).toBe(0)
    expect(found('latecomers')[0]).toBe('theme.late')
    runCommand('theme.late')
    expect(look('slack')).toEqual({ kind: 'art', art: 'late/slack' })
  })

  it('are reached by stepping, which refreshes the list by itself', () => {
    registerShapeTheme({ id: 'later', name: 'Later still', description: '' }, { slack: robot })
    useDoc.getState().setShapeTheme('late')
    runCommand('theme.next')
    expect(theme()).toBe('later')
    expect(getCommand('theme.later')).toBeDefined()
  })

  it('lead the list for the thing’s name while the drawing is drawn in them, as every set does', () => {
    registerShapeTheme({ id: 'latest', name: 'Latest of all', description: '' }, { slack: CRATE })
    refreshThemeCommands()
    expect(found('icon set')[0]).not.toBe('theme.latest')
    runCommand('theme.latest')
    for (const typed of ['icon set', 'icon', 'theme']) expect(found(typed)[0], typed).toBe('theme.latest')
  })

  it('names the icon set whose id is "notation" "Signs": the word is that of View > Notation, and a drawing keeps the id', () => {
    const command = getCommand('theme.notation')!
    expect(command.title).toBe(`${ICON_SET}: Signs`)
    runCommand(command.id)
    expect(useDoc.getState().doc.settings.shapeTheme).toBe('notation')
  })
})
