// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import architecture from '../../../docs/ARCHITECTURE.md?raw'
import { registerShapeTheme, shapeThemes } from '../../art'
import robot from '../../art/testing/robot.svg?raw'
import { PLAY_ALL_TITLE } from '../../factory/words/loadTitles'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, BACKGROUNDS, CONCEPTS, KINDS, LINE_COLORS, PALETTE } from '../../model/defaults'
import { SHEET_SHAPES } from '../../model/layerSheet'
import { NAME } from '../../name.mjs'
import { useDoc } from '../../store/docStore'
import { FACTORY_LENSES, FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { doors } from '../../tutorials/doors'
import appMenus from '../../ui/chrome/AppMenus.tsx?raw'
import { FOLLOW_TITLE, WAITS_TITLE } from '../../ui/factory/shellWords'
import { registerFactoryView } from '../../ui/factory/slots'
import leanCommands from '../../ui/lean/leanCommands.ts?raw'
import { sheetShapeName } from '../../ui/layers/sheetShapes'
import { LABEL_MODES } from '../../ui/inspector/options'
import { LOOK_NAMES } from '../../ui/look/words'
import toastsSource from '../../ui/Toasts.tsx?raw'
import { shortcutSections } from '../cheatsheet/model'
import { commandMeta } from '../meta'
import { presentCommands } from '../present'
import { heardWhilePresenting } from '../presentKeys'
import { allCommands, canonicalChord, chordConflicts, COMMAND_GROUPS, commandsForChord, getCommand, isEnabled, keysOn } from '../registry'
import { VIEW_CHORDS, viewOfCommand } from './factory'
import { LOOP_COLOUR_NAMES } from './homeLoopWords'
import { registerAllCommands } from './index'
import { COLOUR_NAMES, STYLE_NAMES } from './sankeyWords'
import { useRun } from '../../factory'

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
// Everything the file commands look up in the persistence module, so that each of them is registered.
vi.mock('../../persistence', () => ({
  startNewDocument: vi.fn(),
  openFromFile: vi.fn(async () => {}),
  saveToFile: vi.fn(),
  saveAs: vi.fn(),
  reopenPrevious: vi.fn(),
  canReopenPrevious: vi.fn(() => false),
  hasSetAside: vi.fn(() => false),
  setAsideKind: vi.fn(() => null),
  downloadSetAside: vi.fn(),
  hasRepairs: vi.fn(() => false),
  downloadRepairs: vi.fn(),
}))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false) }))

beforeAll(() => {
  // A shape theme with artwork, as the built-in ones are, so that there is more than the classic theme to list.
  registerShapeTheme({ id: 'toy-blocks', name: 'Toy blocks', description: 'Chunky toys.' }, { slack: robot })
  // The load is in hand, where key 8 follows a piece of work: with no drawing that says how work runs yet the
  // store starts on the lead, where the key holds the camera.
  useRun.setState({ part: 'load' })
  registerAllCommands()
  registerFactoryView('bottleneck', { Card: () => null }) // on the strip, as once its card is built: its chord is held here
})

const DIRECTIONS = ['left', 'right', 'up', 'down']
const NAMESPACES = [
  'tool',
  'insert',
  'edit',
  'select',
  'arrange',
  'style',
  'edge',
  'layer',
  'view',
  'theme',
  'flow',
  'factory',
  'run',
  'scenario',
  'file',
  'diagram',
  'agent',
  'help',
]

/**
 * The namespaces of the four views' own commands (`build.edit`, `story.record`, …). They come in through
 * `registerViewCommands` from the views' own folders, not through `registerAllCommands`, so they are not among
 * the namespaces above: whatever section 6 says of them is held against the views' own lists in ./views.test.ts,
 * which loads those lists.
 */
const VIEW_NAMESPACES: readonly string[] = FACTORY_VIEWS

/**
 * Commands of section 6 that `registerAllCommands` does not register: the component that owns each registers it
 * when it mounts. Each is held against the source of that component instead.
 */
const REGISTERED_ELSEWHERE: Record<string, { where: string; source: string }> = {
  'help.menuBar': { where: 'src/ui/chrome/AppMenus.tsx', source: appMenus },
  'help.messages': { where: 'src/ui/Toasts.tsx', source: toastsSource },
  // The simple UI's own: registered while it is in use and forgotten at the switch back.
  'view.shell.more': { where: 'src/ui/lean/leanCommands.ts', source: leanCommands },
  'view.shell.bars': { where: 'src/ui/lean/leanCommands.ts', source: leanCommands },
  'view.shell.keepSide': { where: 'src/ui/lean/leanCommands.ts', source: leanCommands },
  'view.shell.keepUnder': { where: 'src/ui/lean/leanCommands.ts', source: leanCommands },
  'view.shell.letters': { where: 'src/ui/lean/leanCommands.ts', source: leanCommands },
}

/** The kinds a shape can be turned into. Artwork is not one: a shape is given artwork, not changed into it. */
const BASIC_KINDS = Object.keys(KINDS).filter((kind) => kind !== 'art')

/** What a placeholder in an id pattern of ARCHITECTURE.md stands for. A function is read once the themes are in. */
const PLACEHOLDERS: Record<string, string[] | (() => string[])> = {
  '<conceptId>': CONCEPTS.map((c) => c.id),
  '<swatchId>': PALETTE.map((s) => s.id),
  '<colourId>': LINE_COLORS.map((s) => s.id),
  '<view>': [...FACTORY_VIEWS],
  '<lens>': [...FACTORY_LENSES],
  '<kind>': BASIC_KINDS,
  '<presetId>': BACKGROUNDS.map((b) => b.id),
  '<n>': ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
  '<format>': ['png', 'jpeg', 'svg', 'pdf', 'pptx', 'mp4', 'webm', 'gif', 'glb', 'json'],
  '<themeId>': () => shapeThemes().map((t) => t.id),
  '<tutorialId>': doors().map((door) => door.id),
}

/** Expands one pattern from the document ('edit.nudge.left|right|up|down', 'style.fill.<swatchId>') into ids. */
function expand(pattern: string): string[] {
  const dot = pattern.lastIndexOf('.')
  const prefix = pattern.slice(0, dot + 1)
  const last = pattern.slice(dot + 1)
  if (last === '*') return DIRECTIONS.map((d) => prefix + d)
  const values = PLACEHOLDERS[last]
  if (values) return (typeof values === 'function' ? values() : values).map((value) => prefix + value)
  return last.split('|').map((value) => prefix + value)
}

/** Every command id that section 6 of ARCHITECTURE.md promises. */
function promisedIds(): string[] {
  const start = architecture.indexOf('## 6. Commands and keyboard map')
  const end = architecture.indexOf('\n## 7.', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  // "\`" in the text is the backquote key itself, not the start of a code span.
  const section = architecture.slice(start, end).replaceAll('\\`', '')
  const ids: string[] = []
  for (const [, code] of section.matchAll(/`([^`]+)`/g)) {
    if (!/^[a-z]+(\.[A-Za-z0-9<>|*]+)+$/.test(code)) continue
    if (!NAMESPACES.includes(code.slice(0, code.indexOf('.')))) continue
    ids.push(...expand(code))
  }
  return ids
}

describe('the command set', () => {
  it('has every command that ARCHITECTURE.md section 6 lists', () => {
    const ids = promisedIds()
    // The parser found the section and its families (a guard against it silently matching nothing).
    expect(ids.length).toBeGreaterThan(180)
    expect(ids).toContain('tool.select')
    expect(ids).toContain('edit.nudgeBig.down')
    expect(ids).toContain(`insert.concept.${CONCEPTS[0].id}`)
    expect(ids).toContain('style.fill.red')
    expect(ids).toContain('view.saved.9')
    expect(ids).toContain('file.export.pptx')
    expect(ids).toContain('help.shortcuts')
    // Diagrams inside shapes, diving and layer focus.
    for (const id of [
      'diagram.open',
      'diagram.close',
      'diagram.root',
      'diagram.create',
      'diagram.remove',
      'diagram.applySimilar.type',
      'diagram.applySimilar.shape',
      'diagram.applySimilar.text',
      'diagram.applySimilar.colour',
      'view.dive',
      'layer.focus',
      'layer.focusToggle',
      // Shape themes: one command each, and one that steps through them.
      'theme.toy-blocks',
      'theme.classic',
      'theme.next',
      // This wave: show only, connector ends, the agent chat.
      'view.showOnlySelection',
      'view.showAll',
      'edge.endsAuto',
      'edge.clearBends',
      'edge.bend.remove',
      'arrange.tidyConnectors',
      'arrange.shapes.right',
      'arrange.shapes.down',
      'arrange.layer.right',
      'arrange.layer.down',
      'arrange.stop',
      'agent.chat',
      'agent.stop',
      'agent.newChat',
      'agent.chooseAgent',
      'agent.chooseModel',
      'agent.chooseEffort',
      'agent.chooseFolder',
      'agent.addFiles',
      // The specification's grammar for the keys (2.4, 2.6 to 2.8): the lenses, presenting, a scenario from what is here.
      'factory.present',
      'factory.lens.next',
      'factory.lens.memory',
      'factory.lens.outcomes',
      'scenario.fromHere',
      'scenario.new.day',
      'scenario.new.week',
      // The pattern gallery (src/ui/patterns/commands.ts; the owner's feature 8, 27 November): no chord.
      'file.patterns',
    ]) {
      expect(ids, id).toContain(id)
    }
    // The names of before the lens are gone from the document, as they are from the registry.
    expect(ids.filter((id) => id.startsWith('factory.overlay.'))).toEqual([])
    const missing = ids.filter((id) => !getCommand(id) && !(id in REGISTERED_ELSEWHERE))
    expect(missing).toEqual([])
  })

  it('knows the namespaces of the four views, and registers nothing under them itself', () => {
    expect(VIEW_NAMESPACES).toEqual(['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases'])
    for (const namespace of VIEW_NAMESPACES) {
      expect(NAMESPACES, namespace).not.toContain(namespace)
      // No view is loaded here: a command under one of these names would be the app's own, which is a mistake.
      expect(allCommands().filter((command) => command.id.startsWith(`${namespace}.`)).map((command) => command.id), namespace).toEqual([])
      expect(viewOfCommand(`${namespace}.anything`)).toBe(namespace)
    }
    for (const namespace of NAMESPACES) expect(viewOfCommand(`${namespace}.anything`), namespace).toBeNull()
  })

  it('leaves to their own components only the commands those components do register', () => {
    for (const [id, { where, source }] of Object.entries(REGISTERED_ELSEWHERE)) {
      expect(getCommand(id), `${id} is registered here after all: take it off the list`).toBeUndefined()
      expect(source, `${where} no longer registers ${id}`).toMatch(new RegExp(`\\bid: '${id.replace('.', '\\.')}'`))
      expect(source, `${where} no longer registers anything`).toContain('registerCommands(')
    }
  })

  it('has a command for every shape theme, the classic one last, and one to step through them', () => {
    const listed = shapeThemes()
    expect(listed.map((t) => t.id)).toContain('toy-blocks')
    expect(listed.at(-1)).toMatchObject({ id: 'classic', name: 'Classic shapes' })
    const themes = allCommands().filter((c) => c.id.startsWith('theme.'))
    expect(themes.map((c) => c.id)).toEqual([...listed.map((t) => `theme.${t.id}`), 'theme.next'])
    expect(themes.map((c) => c.title)).toEqual([...listed.map((t) => `Icon set: ${t.name}`), 'Next icon set'])
    expect(getCommand('theme.toy-blocks')?.title).toBe('Icon set: Toy blocks')
    for (const command of themes) expect(command.group, command.id).toBe('View')
    // A theme is one of several: its command says whether it is the one in use. Stepping is not a state.
    expect(themes.map((c) => typeof c.checked)).toEqual([...listed.map(() => 'function'), 'undefined'])
    // They sit with the other looks of the diagram: after the backgrounds, before the saved views.
    const ids = allCommands().map((c) => c.id)
    expect(ids.indexOf(themes[0].id)).toBe(ids.indexOf(`view.background.${BACKGROUNDS[BACKGROUNDS.length - 1].id}`) + 1)
    expect(ids.indexOf('theme.next')).toBe(ids.indexOf('view.saveView') - 1)
  })

  it('has the switch that reveals lower layers right after the dive it goes with', () => {
    const ids = allCommands().map((c) => c.id)
    expect(ids.indexOf('view.reveal')).toBe(ids.indexOf('view.dive') + 1)
    const reveal = getCommand('view.reveal')!
    expect(reveal).toMatchObject({ group: 'View', title: 'Reveal lower layers as you zoom in' })
    expect(typeof reveal.checked).toBe('function')
    expect(commandMeta('view.reveal')?.hint).toMatch(/^In 3D, a layer appears once you zoom down to it$/)
  })

  it('titles the two switches of the 3D view in plain words (the owner’s rows 41 and 42 of 24 November 2026)', () => {
    const TITLES: ReadonlyArray<readonly [id: string, title: string]> = [
      ['view.gizmo', 'Show the move arrows'],
      ['view.projection', '3D without perspective'],
    ]
    expect(TITLES.map(([id]) => [id, getCommand(id)?.title])).toEqual(TITLES)
  })

  it('files the diagram commands under View, where the registry has room for them', () => {
    const diagram = allCommands().filter((c) => c.id.startsWith('diagram.'))
    expect(diagram.map((c) => c.id)).toEqual([
      'diagram.open',
      'diagram.openInTab',
      'diagram.close',
      'diagram.root',
      'diagram.rename',
      'diagram.create',
      'diagram.remove',
      'diagram.checkLinked',
      'diagram.updateLinked',
      'diagram.previousLinked',
      'diagram.itselfLinked',
      'diagram.forgetLinked',
      'diagram.keptLinked',
      'diagram.applySimilar.type',
      'diagram.applySimilar.shape',
      'diagram.applySimilar.text',
      'diagram.applySimilar.colour',
      'diagram.goOutside',
      'diagram.wrap',
      'diagram.unwrap',
      'diagram.moveInto',
      'diagram.putCopy', 'diagram.updateCopy',
    ])
    for (const command of diagram) expect(command.group, command.id).toBe('View')
  })

  it('has an insert command for every shape and concept, a fill for every swatch, a shape change for every kind', () => {
    for (const kind of BASIC_KINDS) {
      expect(getCommand(`insert.${kind}`), `insert.${kind}`).toBeDefined()
      expect(getCommand(`style.shape.${kind}`), `style.shape.${kind}`).toBeDefined()
    }
    // Artwork comes from a file, and nothing is changed into it.
    expect(Object.keys(KINDS)).toContain('art')
    expect(getCommand('insert.artwork')).toMatchObject({ title: 'Add artwork from an SVG file', group: 'Insert' })
    expect(getCommand('insert.art')).toBeUndefined()
    for (const own of ['insert.asPicture', 'insert.myShapes', 'insert.keepShape', 'insert.unkeepShape', 'insert.block']) expect(getCommand(own), own).toMatchObject({ group: 'Insert' })
    expect(getCommand('style.shape.art')).toBeUndefined()
    for (const concept of CONCEPTS) expect(getCommand(`insert.concept.${concept.id}`)?.title).toBe(concept.name)
    for (const swatch of PALETTE) expect(getCommand(`style.fill.${swatch.id}`)?.title).toBe(`Fill: ${swatch.name}`)
    for (const swatch of LINE_COLORS) expect(getCommand(`style.line.${swatch.id}`)).toBeDefined()
    for (const preset of BACKGROUNDS) expect(getCommand(`view.background.${preset.id}`)).toBeDefined()
    expect(getCommand('style.shape.diamond')?.title).toBe('Change shape to diamond')
  })

  it('is a couple of hundred commands, each with a title and a known group', () => {
    const commands = allCommands()
    expect(commands.length).toBeGreaterThan(200)
    for (const command of commands) {
      expect(COMMAND_GROUPS, command.id).toContain(command.group)
      expect(command.title.trim(), command.id).not.toBe('')
    }
  })

  it('writes titles in sentence case, without a full stop', () => {
    for (const command of allCommands()) {
      const { title } = command
      expect(title[0], `${command.id}: ${title}`).toMatch(/[A-Z0-9]/)
      expect(title, command.id).not.toMatch(/[.!]$/)
      // No Title Case: after the first word, capitals only start names (colours, formats, concepts).
      const words = title.split(/\s+/).slice(1)
      const capitalised = words.filter((w) => /^[A-Z][a-z]/.test(w))
      const names = [
        ...PALETTE.map((s) => s.name),
        ...LINE_COLORS.map((s) => s.name),
        ...LOOP_COLOUR_NAMES,
        ...BACKGROUNDS.map((b) => b.name),
        ...CONCEPTS.flatMap((c) => c.name.split(/\s+/)),
        // AWS's services are named as AWS writes them ("AWS Bedrock AgentCore Runtime").
        ...AWS_CONCEPTS.flatMap((c) => c.name.split(/\s+/)),
        // And so are the parts of its services ("AWS Lambda: Lambda Function").
        ...AWS_RESOURCE_CONCEPTS.flatMap((c) => c.name.split(/\s+/)),
        ...shapeThemes().flatMap((t) => t.name.split(/\s+/)),
        // The looks of a whole drawing are named as their choices are ("Drawing look: As drawn").
        ...Object.values(LOOK_NAMES).flatMap((name) => name.split(/\s+/)),
        // The two ways the name of a shape is shown are named as the choices of the field Labels are ("Label: Lie flat").
        ...LABEL_MODES.flatMap(({ label }) => label.split(/\s+/)),
        // The outlines of a sheet are named as the rows of their menu are ("Sheet shape: Square").
        ...SHEET_SHAPES.map(sheetShapeName),
        'Automatic',
        // The two interfaces, the four views and the side panel's tab are names (ai-factory-core.md, section 0).
        'Basic',
        'Build',
        'Story',
        'Simulate',
        'Observe',
        'Bottleneck',
        'Movie',
        'Phases',
        'Design',
        'PowerPoint',
        'WebP',
        'WebM',
        'Sankey',
        // A speech service is named as it writes its own name ("Have ElevenLabs read the last answer").
        'ElevenLabs',
        'Cartesia',
        // The styles of a Sankey are named as their rows are ("Sankey style: Ribbons").
        ...Object.values(STYLE_NAMES),
        // And so are its colours ("Sankey colours: By meaning").
        ...Object.values(COLOUR_NAMES).flatMap((name) => name.split(/\s+/)),
        // The row that takes a prompt off is named as its row is ("Prompt: None").
        'None',
        // The product's own name, word by word.
        ...NAME.display.split(/\s+/),
        // The Open Factory Spec's own name, as the title of "Open a factory folder" writes it: in brackets, before the three dots.
        ...'(Open Factory Spec)…'.split(/\s+/),
      ]
      expect(
        capitalised.filter((w) => !names.includes(w)),
        `${command.id}: ${title}`,
      ).toEqual([])
    }
  })
})

/**
 * True for a chord that only commands of different views share. A view's own commands may use the six chords
 * of `VIEW_CHORDS`, and all four views may use the same ones, since one view is open at a time
 * (ai-factory-spec.md, 2.6). Two commands of one view on a chord, or anything else on it, is a clash.
 */
function sharedByViews(conflict: { chord: string; ids: string[] }): boolean {
  if (!VIEW_CHORDS.includes(conflict.chord)) return false
  const views = conflict.ids.map(viewOfCommand)
  return views.every((view) => view !== null) && new Set(views).size === views.length
}

/** The default keys of ARCHITECTURE.md section 6, written out. */
const KEYS: Record<string, string[]> = {
  'tool.select': ['V'],
  'tool.hand': ['H'],
  'tool.connect': ['C'],
  'tool.cancel': ['Escape'],
  'insert.roundedBox': ['R'],
  'insert.box': ['B'],
  'insert.diamond': ['D'],
  'insert.ellipse': ['O'],
  'insert.hexagon': ['X'],
  'insert.parallelogram': ['I'],
  'insert.cloud': ['A'],
  'insert.cylinder': ['S'],
  'insert.pipe': ['Q'],
  'insert.person': ['U'],
  'insert.actor': ['Shift+U'],
  'insert.note': ['N'],
  'insert.text': ['T'],
  'insert.zone': ['Z'],
  'insert.image': ['Shift+I'],
  'insert.artwork': ['M'],
  'insert.connected.east': ['Mod+ArrowRight'],
  'insert.connected.west': ['Mod+ArrowLeft'],
  'insert.connected.north': ['Mod+ArrowUp'],
  'insert.connected.south': ['Mod+ArrowDown'],
  'insert.connected.above': ['Alt+Mod+ArrowUp'],
  'insert.connected.below': ['Alt+Mod+ArrowDown'],
  'edit.undo': ['Mod+Z'],
  'edit.redo': ['Shift+Mod+Z', 'Mod+Y'],
  'edit.cut': ['Mod+X'],
  'edit.copy': ['Mod+C'],
  'edit.paste': ['Mod+V'],
  'edit.duplicate': ['Mod+D'],
  'edit.delete': ['Backspace', 'Delete'],
  'edit.text': ['Shift+Enter', 'F2'],
  'edit.drop': ['Enter', 'Shift+Enter', 'F2'],
  'edit.amount': ['Enter'],
  'edit.name': ['Enter'],
  'edit.text.several': ['Shift+Enter', 'F2'],
  'edit.options': ['Enter'],
  'edit.options.several': ['Enter'],
  'edit.nudge.left': ['ArrowLeft'],
  'edit.nudge.right': ['ArrowRight'],
  'edit.nudge.up': ['ArrowUp'],
  'edit.nudge.down': ['ArrowDown'],
  'edit.nudgeBig.left': ['Shift+ArrowLeft'],
  'edit.nudgeBig.right': ['Shift+ArrowRight'],
  'edit.nudgeBig.up': ['Shift+ArrowUp'],
  'edit.nudgeBig.down': ['Shift+ArrowDown'],
  'edit.lock': ['Shift+Mod+L'],
  // A mark for what leaves a shape: no key of their own, found by the list of commands, the menus and the properties.
  'edit.mark': [],
  'edit.mark.sources': [],
  'edit.mark.clear': [],
  'select.all': ['Mod+A'],
  'select.none': ['Shift+Mod+A'],
  'select.next': ['Tab'],
  'select.previous': ['Shift+Tab'],
  'select.left': ['Alt+ArrowLeft'],
  'select.right': ['Alt+ArrowRight'],
  'select.up': ['Alt+ArrowUp'],
  'select.down': ['Alt+ArrowDown'],
  'visited.back': ['Mod+['],
  'visited.forward': ['Mod+]'],
  'select.layer': [],
  'select.add': ['K'],
  'insert.connector': ['Shift+C'],
  'insert.connectTo': [],
  'insert.homeLoop': ['Alt+Shift+L'],
  'insert.legend': [],
  'insert.legendOfColours': [],
  'select.byName': [],
  'suggest.open': ['Alt+R'],
  'shape.putIn': ['Alt+I'],
  'teams.set': [],
  'arrange.lanes.team': [],
  'arrange.lanes.back': [],
  'insert.aws': ['Alt+A'],
  'arrange.alignLeft': ['Shift+Mod+ArrowLeft'],
  'arrange.alignRight': ['Shift+Mod+ArrowRight'],
  'arrange.alignTop': ['Shift+Mod+ArrowUp'],
  'arrange.alignBottom': ['Shift+Mod+ArrowDown'],
  'arrange.alignCenterX': ['Alt+Shift+H'],
  'arrange.alignCenterZ': ['Alt+Shift+V'],
  'arrange.distributeX': [],
  'arrange.distributeZ': [],
  'arrange.rotateCw': ['Shift+R'],
  'arrange.rotateCcw': ['Alt+Shift+R'],
  'arrange.liftUp': ['PageUp'],
  'arrange.liftDown': ['PageDown'],
  'arrange.taller': ['Shift+PageUp'],
  'arrange.shorter': ['Shift+PageDown'],
  'arrange.tidyConnectors': ['Alt+Shift+T'],
  'arrange.checkPicture': [],
  'arrange.fixLines': [],
  'arrange.shapes.right': [],
  'arrange.shapes.down': [],
  'arrange.layer.right': [],
  'arrange.layer.down': [],
  'arrange.stop': ['Escape'],
  'arrange.group': ['Mod+G'],
  'arrange.ungroup': ['Shift+Mod+G'],
  'style.bold': ['Mod+B'],
  'style.italic': ['Mod+I'],
  'style.fontLarger': ['Shift+Mod+.'],
  'style.fontSmaller': ['Shift+Mod+,'],
  'style.cycleDash': ['Shift+D'],
  'style.zoneDash': [],
  'style.cycleRouting': ['Shift+E'],
  'style.reverse': ['Shift+X'],
  'style.copy': ['Alt+Mod+C'],
  'style.paste': ['Alt+Mod+V'],
  'shape.turnInto': ['Alt+T'],
  'shape.setState': [],
  'edge.endsAuto': [],
  'edge.clearBends': ['Alt+Shift+B'],
  'edge.bend.remove': ['Backspace', 'Delete'],
  'layer.addAbove': ['L'],
  'layer.addBelow': ['Shift+L'],
  'layer.up': [']'],
  'layer.down': ['['],
  'layer.sendUp': ['Shift+]'],
  'layer.sendDown': ['Shift+['],
  'layer.reorderUp': ['Alt+]'],
  'layer.reorderDown': ['Alt+['],
  'layer.toggleVisible': ['Shift+H'],
  'layer.solo': ['Shift+S'],
  'layer.showAll': ['Shift+A'],
  'layer.toggleLock': ['Shift+K'],
  'layer.focus': ['Shift+F'],
  'layer.focusToggle': ['Shift+Mod+F'],
  'layer.rename': ['Shift+Enter', 'F2'],
  'layer.duplicate': [],
  'layer.delete': [],
  'layer.delete.inHand': ['Backspace', 'Delete'],
  'layer.spreadMore': ['Alt+='],
  'layer.spreadLess': ['Alt+-'],
  'layer.raise': ['Alt+Shift+]'],
  'layer.letDown': ['Alt+Shift+['],
  'layer.putAllBack': [],
  'layer.hideHere': ['Alt+Shift+U'],
  'layer.sheetSolid': ['Alt+O'],
  'layer.sheetOutline': [],
  'layer.sheetsSeeThrough': [],
  'view.fit': ['1'],
  'view.2d': ['2'],
  'view.3d': ['3'],
  'view.toggleMode': ['`'],
  'view.top': ['4'],
  'view.front': ['5'],
  'view.side': ['6'],
  'view.iso': ['7'],
  'view.fitSelection': ['F'],
  'view.zoomIn': ['=', 'Shift+=', 'Mod+=', 'Shift+Mod+='],
  'view.zoomOut': ['-', 'Mod+-', 'Shift+Mod+-'],
  'view.zoomReset': ['Mod+0', '0', 'Shift+Mod+0'],
  'view.pan.left': ['ArrowLeft'],
  'view.pan.right': ['ArrowRight'],
  'view.pan.up': ['ArrowUp'],
  'view.pan.down': ['ArrowDown'],
  'view.panPressed.left': ['ArrowLeft'],
  'view.panPressed.right': ['ArrowRight'],
  'view.panPressed.up': ['ArrowUp'],
  'view.panPressed.down': ['ArrowDown'],
  'view.panPressed.shift': ['Shift+ArrowLeft', 'Shift+ArrowRight', 'Shift+ArrowUp', 'Shift+ArrowDown'],
  'view.orbit.left': ['Alt+Shift+ArrowLeft'],
  'view.orbit.right': ['Alt+Shift+ArrowRight'],
  'view.orbit.up': ['Alt+Shift+ArrowUp'],
  'view.orbit.down': ['Alt+Shift+ArrowDown'],
  'view.projection': ['Shift+O'],
  'view.dive': ['Shift+V'],
  'view.reveal': [],
  'view.grid': ['G'],
  'view.snap': ['Shift+G'],
  'view.sheets': ['Alt+U'],
  'view.shadows': ['Shift+W'],
  'view.labels': ['Shift+B'],
  'view.names': ['Alt+N'],
  'view.gizmo': ['W'],
  'view.ui': ['Mod+\\'],
  'view.fullScreen': ['Alt+Enter'],
  'view.buildOnly': ['Shift+Mod+\\'],
  'view.panel.side': ['Alt+\\'],
  'view.panel.layers': ['Alt+X'],
  'view.panel.inspector': ['Alt+C'],
  'view.theme': [],
  'view.windowBack': [],
  'view.saveView': ['Alt+Shift+S'],
  'view.saved.1': ['Alt+1'],
  'view.saved.9': ['Alt+9'],
  'view.startView': [],
  'view.startView.clear': [],
  'view.startView.slowTurn': [],
  'view.wireframe': [],
  'view.stopMoving': [],
  'view.background.custom': [],
  'view.background.gradient': [],
  'view.background.picture': [],
  'view.canvas': [],
  'stage.menu': ['Alt+Shift+Enter', 'Shift+F10'],
  'theme.next': ['Shift+T'],
  'view.showOnlySelection': ['Alt+Q'],
  'view.showAll': ['Alt+Shift+Q'],
  'agent.chat': ['J', 'Mod+J'],
  'agent.stop': [],
  'agent.newChat': [],
  'agent.history': [],
  'agent.chooseAgent': [],
  'agent.chooseModel': [],
  'agent.chooseEffort': [],
  'agent.chooseFolder': [],
  'agent.addFiles': [],
  'flow.toggle': ['Space'],
  'flow.stop': ['Shift+P'],
  'flow.burst': ['E'],
  'flow.faster': ['.'],
  'flow.slower': [','],
  'flow.counters': ['Shift+N'],
  'flow.liveFeed': [],
  // The AI factory interface (docs/design/ai-factory-core.md, 7.1).
  'factory.interface.basic': ['Shift+0'],
  'factory.interface.factory': [],
  'factory.view.build': ['Shift+1'],
  'factory.view.story': ['Shift+2'],
  'factory.view.simulate': ['Shift+3'],
  'factory.view.observe': ['Shift+4'],
  'factory.view.bottleneck': ['Alt+Shift+5'],
  'factory.panel': ['Shift+J'],
  'factory.dock': ['Y'],
  'factory.present': ['Shift+5'],
  // Heard first while presenting (the specification's 2.8): hidden commands with keys of their own.
  'factory.present.end': ['Escape'],
  'run.stepForward.present': ['ArrowRight', 'ArrowDown', 'Enter', 'PageDown'],
  'run.stepBack.present': ['ArrowLeft', 'ArrowUp', 'Backspace', 'PageUp'],
  'run.restart.present': ['Home'],
  'factory.lens.next': ['9'],
  'factory.lens.none': [],
  'factory.lens.setup': [],
  'factory.lens.by': [],
  'factory.lens.memory': [],
  'factory.lens.unattended': [],
  'factory.lens.record': [],
  'factory.lens.people': [],
  'factory.lens.waiting': [],
  'factory.lens.load': [],
  'factory.lens.cost': [],
  'factory.lens.time': [],
  'factory.lens.outcomes': [],
  'factory.lens.teams': [],
  // What work waits for (ai-factory-toc.md, T7.1): the signs' switch, the way to what holds work up, the whole stream.
  'factory.waits': ['Alt+W'],
  'factory.waits.next': ['Alt+G'],
  'factory.waits.previous': [],
  'factory.stream': [],
  'run.toggle': ['Space'],
  'run.restart': ['Shift+P'],
  'run.stepForward': ["'"],
  'run.stepForward.page': ['PageDown'],
  'run.stepBack': [';'],
  'run.stepBack.page': ['PageUp'],
  'run.faster': ['.'],
  'run.slower': [','],
  'run.sendOne': ['E'],
  'run.follow': ['8'],
  // A breakpoint on a shape (src/ui/breakpoints/commands.ts): F9 as in the editors people debug code in, and a chord with no function key.
  'debug.breakpoint': ['F9', 'Alt+P'],
  'debug.breakpoints.clearAll': ['Alt+Shift+P', 'Shift+Mod+F9'],
  'debug.toBreakpoint': ['Shift+F9', 'Alt+J'],
  // The way back to a breakpoint that a run left: no key.
  'debug.backToBreakpoint': [],
  // The watch window's two (src/ui/runWatch/commands.ts): no key.
  'debug.watch': [],
  'debug.watchAway': [],
  // A debugger's steps for the piece of work in hand (src/ui/runDebug/commands.ts): each has a chord with Alt on the two keys that make a run faster and slower, and a function key as a second way.
  'debug.over': ['Alt+.', 'F8'],
  'debug.into': ['Alt+Shift+.', 'F7'],
  'debug.out': ['Alt+Shift+,', 'Shift+F8'],
  'debug.back': ['Alt+,', 'Shift+F7'],
  'debug.card': ['Alt+L'],
  'debug.pov': ['Alt+V'],
  'run.compare': ['Shift+M'],
  'run.again': [],
  'run.keep': [],
  'run.save': [],
  // Which of the forty lucks is on the stage (the owner's feature "lucks"): no chord.
  'run.luck.worst': [],
  'run.luck.typical': [],
  'run.luck.best': [],
  'run.luck.own': [],
  'run.open': [],
  'scenario.pick': ['\\'],
  'scenario.next': ["Shift+'"],
  'scenario.previous': ['Shift+;'],
  'scenario.new': [],
  'scenario.fromHere': ['Shift+7'],
  'scenario.new.day': [],
  'scenario.new.week': [],
  'scenario.duplicate': [],
  'scenario.rename': [],
  'scenario.delete': [],
  'file.new': ['Alt+Mod+N'],
  'file.open': ['Mod+O'],
  'file.save': ['Mod+S'],
  'file.saveAs': ['Shift+Mod+S'],
  'file.examples': ['Alt+Mod+O'],
  'file.export': ['Mod+E'],
  'file.export.png': ['Shift+Mod+E'],
  'file.export.pdf': [],
  'file.copyImage': ['Alt+Shift+C'],
  'file.copyImage.selection': ['Alt+Shift+Mod+C'],
  'file.rename': [],
  'file.reopenPrevious': ['Alt+Mod+Z'],
  'file.settings': ['Mod+,'],
  'settings.zoneWalls': [],
  'settings.cardStay': [],
  'settings.connections': [],
  'settings.iconPacks': [],
  'settings.textLarger': [],
  'settings.textSmaller': [],
  'settings.textUsual': [],
  'settings.textSize': [],
  'settings.drawingTextSizes': [],
  'settings.thisDrawing': [],
  'settings.scrollZooms': [],
  'settings.scrollPans': [],
  'settings.scrollByDevice': [],
  'file.openInTab': ['Shift+Mod+O'],
  'tabs.new': ['Alt+Mod+T'],
  'tabs.duplicate': [],
  // Not the browser's chord with Alt: on a Mac that one closes every window of the app.
  'tabs.close': ['Alt+Shift+W'],
  'tabs.closeOthers': [],
  'tabs.closeRight': [],
  'tabs.pin': [],
  'tabs.unpin': [],
  'tabs.next': ['Alt+Mod+PageDown'],
  'tabs.previous': ['Alt+Mod+PageUp'],
  // AltGr and a digit reaches the app as Alt+Mod+<digit>: these nine are never allowed in a text field (src/ui/docTabs/commands.test.ts).
  'tabs.go.1': ['Alt+Mod+1'],
  'tabs.go.2': ['Alt+Mod+2'],
  'tabs.go.3': ['Alt+Mod+3'],
  'tabs.go.4': ['Alt+Mod+4'],
  'tabs.go.5': ['Alt+Mod+5'],
  'tabs.go.6': ['Alt+Mod+6'],
  'tabs.go.7': ['Alt+Mod+7'],
  'tabs.go.8': ['Alt+Mod+8'],
  'tabs.go.9': ['Alt+Mod+9'],
  'diagram.open': ['Mod+Enter'],
  'diagram.close': ['Shift+Mod+Enter'],
  'diagram.goOutside': ['Alt+Mod+Enter'],
  'diagram.root': [],
  'diagram.rename': [],
  'diagram.create': [],
  'diagram.remove': [],
  'diagram.checkLinked': [],
  'diagram.updateLinked': [],
  'diagram.previousLinked': [],
  'diagram.itselfLinked': [],
  'diagram.forgetLinked': [],
  'diagram.keptLinked': [],
  'diagram.applySimilar.type': [],
  'diagram.applySimilar.shape': [],
  'diagram.applySimilar.text': [],
  'diagram.applySimilar.colour': [],
  'diagram.wrap': [],
  'diagram.unwrap': [],
  'explain.write': [],
  'explain.remove': [],
  'explain.showPicture': [],
  'explain.applySimilar.type': [],
  'explain.applySimilar.shape': [],
  'explain.applySimilar.text': [],
  'explain.applySimilar.colour': [],
  'note.edit': [],
  'phase.start': [],
  'phase.next': [],
  'phase.back': [],
  'phase.everything': [],
  'phase.add': [],
  'phase.comesIn': [],
  'phase.leaves': [],
  'phase.always': [],
  'phase.takeBack': [],
  'phase.same': [],
  'phase.rename': [],
  'phase.earlier': [],
  'phase.later': [],
  'phase.remove': [],
  'phase.window': [],
  'phase.windowHide': [],
  'phase.windowMove': [],
  'phase.windowHome': [],
  'phase.chipCorner': [],
  'roadmap.show': [],
  'decisions.add': [],
  'decisions.open': [],
  'decisions.copy': [],
  'deliver.document.save': [],
  'deliver.document': [],
  'deliver.case': [],
  'definition.save': [],
  'deliver.case.save': [],
  'whatIs.open': [],
  'help.palette': ['Mod+K', '/'],
  'help.shortcuts': ['Shift+/'],
  // No key on purpose: whatever it had would be one more chord to clash with a browser's, and Mod+K reaches it.
  'help.singleKeys': [],
  'help.tutorials': ['Alt+Mod+/', 'F1'],
  'help.learnView': ['Alt+Shift+Mod+/', 'Shift+F1'],
  // No key of its own: it is the card's button, found by the list of commands.
  'help.askAboutTutorial': [],
  'focus.next': ['Alt+Mod+.', 'F6'],
  'focus.previous': ['Alt+Mod+,', 'Shift+F6'],
  'extend.manage': [],
  'extend.addFile': [],
}

/** The commands whose chords on Windows and Linux are not those of `KEYS` pressed with Ctrl for Cmd: their whole list there. */
const KEYS_ELSEWHERE: Record<string, string[]> = {
  'edit.redo': ['Mod+Y', 'Shift+Mod+Z'],
}

describe('default keys', () => {
  it('match the keyboard map of ARCHITECTURE.md section 6', () => {
    for (const [id, keys] of Object.entries(KEYS)) {
      expect(keysOn(id, 'mac').map(canonicalChord), `${id} on a Mac`).toEqual(keys.map(canonicalChord))
      expect(keysOn(id, 'other').map(canonicalChord), `${id} on Windows and Linux`).toEqual((KEYS_ELSEWHERE[id] ?? keys).map(canonicalChord))
    }
  })

  it('give no keys to concepts, fills, shape changes and shape themes', () => {
    for (const command of allCommands()) {
      if (/^(insert\.concept|style\.fill|style\.line|style\.shape|view\.background)\./.test(command.id)) {
        expect(command.keys ?? [], command.id).toEqual([])
      }
    }
    for (const theme of shapeThemes()) expect(getCommand(`theme.${theme.id}`)?.keys ?? [], theme.id).toEqual([])
  })

  it('share a chord only where that is deliberate', () => {
    const shared = Object.fromEntries(
      chordConflicts()
        .filter((c) => !sharedByViews(c))
        .map((c) => [c.chord, c.ids]),
    )
    expect(shared).toEqual({
      // While the AI factory is presenting Escape ends that before it does anything else (the specification's 2.8).
      // While a drawing is arranged or tidied beside the page Escape stops that before it lets go of the selection.
      Escape: ['factory.present.end', 'arrange.stop', 'tool.cancel'],
      // Arrows move the selection; with nothing selected they move the view instead. While presenting with
      // nothing selected they are a clicker's keys first, and so are Enter and Backspace (2.8): the hidden
      // commands that stand at the head of the list. With the dot of a band of a Sankey in hand they move its
      // bend, and with a point of a picked loop in hand that point
      // (hidden commands that can run only then), and with Shift five steps. Where a run is watched in the simple UI
      // they move the view also with a shape selected, and with Shift nothing (hidden commands that can run only there).
      ArrowLeft: ['run.stepBack.present', 'sankey.bend.nudge.left', 'edit.homeLoop.point.nudge.left', 'view.panPressed.left', 'edit.nudge.left', 'view.pan.left'],
      ArrowRight: ['run.stepForward.present', 'sankey.bend.nudge.right', 'edit.homeLoop.point.nudge.right', 'view.panPressed.right', 'edit.nudge.right', 'view.pan.right'],
      ArrowUp: ['run.stepBack.present', 'sankey.bend.nudge.up', 'edit.homeLoop.point.nudge.up', 'view.panPressed.up', 'edit.nudge.up', 'view.pan.up'],
      ArrowDown: ['run.stepForward.present', 'sankey.bend.nudge.down', 'edit.homeLoop.point.nudge.down', 'view.panPressed.down', 'edit.nudge.down', 'view.pan.down'],
      'Shift+ArrowLeft': ['sankey.bend.nudgeBig.left', 'edit.homeLoop.point.nudgeBig.left', 'view.panPressed.shift', 'edit.nudgeBig.left'],
      'Shift+ArrowRight': ['sankey.bend.nudgeBig.right', 'edit.homeLoop.point.nudgeBig.right', 'view.panPressed.shift', 'edit.nudgeBig.right'],
      'Shift+ArrowUp': ['sankey.bend.nudgeBig.up', 'edit.homeLoop.point.nudgeBig.up', 'view.panPressed.shift', 'edit.nudgeBig.up'],
      'Shift+ArrowDown': ['sankey.bend.nudgeBig.down', 'edit.homeLoop.point.nudgeBig.down', 'view.panPressed.shift', 'edit.nudgeBig.down'],
      // Enter drops the shape in the hand (a hidden command of its own); else, in the simple UI where a drawing is made, it
      // opens the name of the one selected thing in place (another); else it opens the options of what is selected.
      Enter: ['run.stepForward.present', 'edit.drop', 'edit.amount', 'edit.name', 'edit.options', 'edit.options.several'],
      // Delete and Backspace straighten the band of a Sankey whose dot is in hand while it is bent; they remove the
      // bend point in hand while there is one,
      // or the point of a picked loop in hand, and the selection otherwise; with nothing selected, the layer that
      // a click on its tab or its row has just put in hand (the hidden twin of `layer.delete`: ui/layers/keyTakes.ts).
      Backspace: ['run.stepBack.present', 'sankey.bend.remove', 'edge.bend.remove', 'edit.homeLoop.point.remove', 'edit.delete', 'layer.delete.inHand'],
      Delete: ['sankey.bend.remove', 'edge.bend.remove', 'edit.homeLoop.point.remove', 'edit.delete', 'layer.delete.inHand'],
      // Tab and Shift+Tab go from point to point of a picked loop while the stage draws one (hidden commands that
      // can run only then), and walk the shapes otherwise.
      Tab: ['edit.homeLoop.point.next', 'select.next'],
      'Shift+Tab': ['edit.homeLoop.point.previous', 'select.previous'],
      // The palette's twin that also answers while typing in a field ("/" must stay typeable there).
      // Undo, and its stand-in for when there is nothing to undo right after New or Open.
      'Mod+Z': ['edit.undo', 'edit.undo.previousDiagram'],
      'Mod+K': ['help.palette', 'help.palette.fromField'],
      // Shift+Enter renames, and F2 does what it does in every state: the one thing that is selected; with a
      // shape in the hand they drop it; with several things selected they say why not; else the active layer.
      'Shift+Enter': ['edit.text', 'edit.drop', 'edit.text.several', 'layer.rename'],
      F2: ['edit.text', 'edit.drop', 'edit.text.several', 'layer.rename'],
      // And the agent chat's: J must stay a letter in the message box, Mod+J gets back out of it.
      'Mod+J': ['agent.chat', 'agent.chat.fromField'],
      // One key, two interfaces (ai-factory-core.md, 1.5): Basic's data flow runs only in Basic and the playback
      // of a scenario only in AI factory, so the two of a pair are never enabled together. Named pair by pair:
      // any other command that lands on one of these keys fails this test like any other clash.
      Space: ['flow.toggle', 'run.toggle'],
      'Shift+P': ['flow.stop', 'run.restart'],
      E: ['flow.burst', 'run.sendOne'],
      '.': ['flow.faster', 'run.faster'],
      ',': ['flow.slower', 'run.slower'],
      // Page Up and Page Down lift and lower a selected shape; with nothing selected they step through the
      // scenario, which is what a presenter's clicker sends (the hidden twins of run.stepBack and run.stepForward).
      // While someone presents they are the slides' before either, in both interfaces.
      PageUp: ['run.stepBack.present', 'arrange.liftUp', 'run.stepBack.page'],
      PageDown: ['run.stepForward.present', 'arrange.liftDown', 'run.stepForward.page'],
    })
  })

  it('never has both commands of a shared key enabled, in either interface, whatever is selected', () => {
    // The keys of the playback and of the data flow. The clicker's keys of presenting are another matter: they
    // stand first on their chords and win there (below), so they are left out of each chord here.
    const pairs = chordConflicts()
      .map((c) => ({ chord: c.chord, ids: c.ids.filter((id) => !id.endsWith('.present')) }))
      .filter((c) => c.ids.some((id) => /^(run|flow)\./.test(id)))
    expect(pairs.map((c) => c.chord).sort()).toEqual([',', '.', 'E', 'PageDown', 'PageUp', 'Shift+P', 'Space'])
    const was = useUI.getState()
    const doc = useDoc.getState().doc
    const someShape = Object.keys(doc.nodes)[0]
    try {
      for (const appMode of ['factory', 'basic'] as const) {
        for (const nodeIds of [[], someShape ? [someShape] : []]) {
          useUI.setState({ appMode, selection: { nodeIds, edgeIds: [] } })
          for (const { chord, ids } of pairs) {
            const enabled = ids.filter((id) => isEnabled(getCommand(id)!))
            expect(enabled.length, `${chord} in ${appMode} with ${nodeIds.length} selected: ${enabled.join(', ')}`).toBeLessThanOrEqual(1)
            // The playback of a scenario never runs in Basic, the data flow never in AI factory.
            expect(enabled.filter((id) => id.startsWith(appMode === 'basic' ? 'run.' : 'flow.')), chord).toEqual([])
          }
        }
      }
    } finally {
      useUI.setState({ appMode: was.appMode, selection: was.selection })
    }
  })

  it('put the more specific command first where a chord is shared', () => {
    expect(commandsForChord('ArrowLeft').map((c) => c.id)).toEqual(['run.stepBack.present', 'sankey.bend.nudge.left', 'edit.homeLoop.point.nudge.left', 'view.panPressed.left', 'edit.nudge.left', 'view.pan.left'])
    expect(commandsForChord('Mod+K')[0].id).toBe('help.palette')
  })

  it('has one command that can run on each key of presenting while nobody presents, and the presenting one first while someone does', () => {
    const chords = ['Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Backspace', 'PageDown', 'PageUp', 'Home']
    const was = useUI.getState()
    const someShape = Object.keys(useDoc.getState().doc.nodes)[0]
    const canRun = (chord: string) => commandsForChord(chord).filter(isEnabled).map((c) => c.id)
    try {
      for (const nodeIds of [[], someShape ? [someShape] : []]) {
        // Not presenting, in either interface: the keys are what they were before there was presenting.
        for (const appMode of ['factory', 'basic'] as const) {
          useUI.setState({ appMode, presenting: false, selection: { nodeIds, edgeIds: [] } })
          for (const chord of chords) {
            const ids = canRun(chord)
            expect(ids.length, `${chord} in ${appMode} with ${nodeIds.length} selected: ${ids.join(', ')}`).toBeLessThanOrEqual(1)
            expect(ids.filter((id) => id.endsWith('.present') || id === 'factory.present.end'), chord).toEqual([])
          }
        }
        // Presenting: where the presenting command can run it is the first on its chord, so it is the one heard.
        useUI.setState({ appMode: 'factory', presenting: true, selection: { nodeIds, edgeIds: [] } })
        for (const chord of chords) {
          const all = commandsForChord(chord)
          const ids = canRun(chord)
          const first = all[0].id
          // Whatever is selected: a click on a shape in front of a room does not hand the keys to the editor.
          expect(ids[0], `${chord} with ${nodeIds.length} selected`).toBe(first)
          expect(ids.length, `${chord} while presenting with ${nodeIds.length} selected: ${ids.join(', ')}`).toBeLessThanOrEqual(2)
        }
      }
    } finally {
      useUI.setState({ appMode: was.appMode, presenting: was.presenting, selection: was.selection })
    }
  })

  it('repeat on a held key only for nudge, pan, orbit, zoom, spread, raising a layer and the steps of a scenario', () => {
    const repeating = allCommands()
      .filter((c) => c.repeat)
      .map((c) => c.id.replace(/\.(left|right|up|down)$/, ''))
    expect([...new Set(repeating)].sort()).toEqual(
      [
        'edit.homeLoop.point.nudge',
        'edit.homeLoop.point.nudgeBig',
        'edit.nudge',
        'edit.nudgeBig',
        'layer.letDown',
        'layer.raise',
        'layer.spreadLess',
        'layer.spreadMore',
        'sankey.bend.nudge',
        'sankey.bend.nudgeBig',
        // Holding the apostrophe or the semicolon walks through a scenario. Their Page Down and Page Up twins
        // step once for each press: those keys are a clicker's, and so are the arrows, Enter and Backspace of
        // presenting (`run.stepForward.present`, `run.stepBack.present`).
        'run.stepBack',
        'run.stepForward',
        'view.orbit',
        'view.pan',
        'view.panPressed',
        'view.zoomIn',
        'view.zoomOut',
      ].sort(),
    )
    for (const id of ['run.stepForward.page', 'run.stepBack.page', 'run.stepForward.present', 'run.stepBack.present', 'run.restart.present']) {
      expect(getCommand(id)?.repeat, id).toBeFalsy()
    }
    // A command that does not repeat and stands before one that does on its chord takes a held key whole while
    // it can run (the keyboard passes over it while it cannot). Only the clicker's keys of presenting are meant
    // to, and the command that keeps a selected shape still on Shift and an arrow where a run is watched: any
    // other would stop a held arrow from nudging or panning whenever it happened to be enabled.
    const oneShotFirst = new Set<string>()
    for (const command of allCommands().filter((c) => c.repeat)) {
      for (const key of command.keys ?? []) {
        const onChord = commandsForChord(key)
        const before = onChord.slice(0, onChord.findIndex((c) => c.id === command.id))
        for (const first of before.filter((c) => !c.repeat)) oneShotFirst.add(first.id)
      }
    }
    expect([...oneShotFirst].sort()).toEqual(['run.stepBack.present', 'run.stepForward.present', 'view.panPressed.shift'])
  })

  it('never fire a key that types while typing: only chords with Mod, and function keys, may be allowed in text fields', () => {
    for (const command of allCommands()) {
      if (!command.allowInInputs) continue
      for (const chord of command.keys ?? []) {
        const parts = canonicalChord(chord).split('+')
        // F6 types nothing: it is the way out of a field into the next part of the window.
        if (/^F\d+$/.test(parts[parts.length - 1])) continue
        expect(parts, `${command.id} ${chord}`).toContain('Mod')
      }
    }
  })

  it('leave copy, cut and paste to the browser', () => {
    for (const id of ['edit.copy', 'edit.cut', 'edit.paste']) expect(getCommand(id)?.passthrough, id).toBe(true)
    expect(allCommands().filter((c) => c.passthrough).map((c) => c.id).sort()).toEqual(['edit.copy', 'edit.cut', 'edit.paste'])
  })
})

/** One shared command of the AI factory interface: its id, what it is called, and its chords in registry syntax. */
interface CoreRow {
  id: string
  title: string
  chords: string[]
}

/**
 * The shared commands of the AI factory interface. The registry is held to these rows: a title or a chord
 * changes here and in the command, together. Three titles are read from the constant that the command reads:
 * one test file at the most spells the title of a renamed command (../oldTitles.test.ts), and theirs is another.
 */
const CORE_ROWS: readonly CoreRow[] = [
  { id: 'factory.interface.basic', title: 'Use the Basic interface', chords: ['Shift+0'] },
  { id: 'factory.interface.factory', title: 'Use the AI factory interface', chords: [] },
  { id: 'factory.view.build', title: 'Go to Build', chords: ['Shift+1'] },
  { id: 'factory.view.story', title: 'Go to Story', chords: ['Shift+2'] },
  { id: 'factory.view.simulate', title: 'Go to Simulate', chords: ['Shift+3'] },
  { id: 'factory.view.observe', title: 'Go to Observe', chords: ['Shift+4'] },
  { id: 'factory.view.bottleneck', title: 'Go to Bottleneck', chords: ['Alt+Shift+5'] },
  { id: 'factory.panel', title: "Show this view's panel", chords: ['Shift+J'] },
  { id: 'factory.dock', title: 'Show or hide the panel under the drawing', chords: ['Y'] },
  { id: 'factory.waits', title: WAITS_TITLE, chords: ['Alt+W'] },
  { id: 'factory.waits.next', title: 'Go to what holds work up now', chords: ['Alt+G'] },
  { id: 'factory.stream', title: PLAY_ALL_TITLE, chords: [] },
  { id: 'run.toggle', title: 'Play or pause the scenario', chords: ['Space'] },
  { id: 'run.restart', title: 'Back to the start', chords: ['Shift+P'] },
  { id: 'run.stepForward', title: 'Next step', chords: ["'", 'PageDown'] },
  { id: 'run.stepBack', title: 'Previous step', chords: [';', 'PageUp'] },
  { id: 'run.faster', title: 'Faster', chords: ['.'] },
  { id: 'run.slower', title: 'Slower', chords: [','] },
  { id: 'run.sendOne', title: 'Send one piece of work now', chords: ['E'] },
  { id: 'run.follow', title: FOLLOW_TITLE, chords: ['8'] },
  { id: 'run.compare', title: "Compare with the drawing without this scenario's changes", chords: ['Shift+M'] },
  { id: 'run.again', title: 'Run it again with different chances', chords: [] },
  { id: 'run.keep', title: 'Keep this run to compare with later', chords: [] },
  { id: 'run.save', title: 'Save this run as a file', chords: [] },
  { id: 'scenario.pick', title: 'Choose a scenario', chords: ['\\'] },
  { id: 'scenario.next', title: 'Next scenario', chords: ["Shift+'"] },
  { id: 'scenario.previous', title: 'Previous scenario', chords: ['Shift+;'] },
  { id: 'scenario.new', title: 'New scenario', chords: [] },
  { id: 'scenario.duplicate', title: 'Duplicate the scenario', chords: [] },
  { id: 'scenario.rename', title: 'Rename the scenario', chords: [] },
  { id: 'scenario.delete', title: 'Delete the scenario', chords: [] },
]

/** The lenses in their order (`FACTORY_LENSES`, src/store/uiStore.ts:80): the id and the name of each. */
const LENS_ROWS: ReadonlyArray<{ id: string; name: string }> = [
  { id: 'none', name: 'Nothing' },
  { id: 'setup', name: 'Numbers' },
  { id: 'by', name: 'Who does the work' },
  { id: 'memory', name: 'Memory and context' },
  { id: 'unattended', name: 'What runs by itself' },
  { id: 'record', name: 'What leaves a record' },
  { id: 'people', name: 'People' },
  { id: 'waiting', name: 'Waiting' },
  { id: 'load', name: 'How busy' },
  { id: 'cost', name: 'Cost' },
  { id: 'time', name: 'Time' },
  { id: 'outcomes', name: 'Outcomes' },
  { id: 'teams', name: 'Teams' },
]

describe('the commands of the AI factory interface: the shared commands and the lenses', () => {
  /** A title with the plain apostrophe, as the rows have it. */
  const plain = (title: string) => title.replaceAll('’', "'")

  it('are the rows of the table: every id, with its title and its chords', () => {
    const rows = CORE_ROWS
    expect(rows).toHaveLength(31)
    for (const row of rows) {
      const command = getCommand(row.id)
      expect(command, row.id).toBeDefined()
      expect(command!.group, row.id).toBe('Factory')
      expect(plain(command!.title), row.id).toBe(row.title)
      // A chord beyond the first of Next step and Previous step belongs to the hidden twin.
      const twin = getCommand(`${row.id}.page`)
      const keys = [...(command!.keys ?? []), ...(twin?.keys ?? [])]
      expect(keys.map(canonicalChord), row.id).toEqual(row.chords.map(canonicalChord))
    }
  })

  it('have one command for each of the lenses, named as the table of the specification’s 2.7 names them', () => {
    const lenses = LENS_ROWS
    expect(lenses.map((lens) => lens.id)).toEqual([...FACTORY_LENSES])
    for (const { id, name } of lenses) {
      // After the stem a name is said in lower case: "Shapes show: memory and context".
      const said = name.charAt(0).toLowerCase() + name.slice(1)
      const command = getCommand(`factory.lens.${id}`)
      expect(command, id).toMatchObject({ title: `Shapes show: ${said}`, group: 'Factory' })
      expect(command!.keys ?? [], id).toEqual([])
      expect(typeof command!.checked, id).toBe('function')
      expect(commandMeta(`factory.lens.${id}`)?.hint, id).toMatch(/^[A-Z].*[^.]$/)
    }
    // One key steps through them (2.7).
    expect(getCommand('factory.lens.next')).toMatchObject({ title: 'Shapes show: the next one', group: 'Factory', keys: ['9'] })
    expect(getCommand('factory.lens.next')!.checked).toBeUndefined()
    expect(allCommands().filter((c) => c.id.startsWith('factory.lens.')).map((c) => c.id)).toEqual(['factory.lens.next', ...FACTORY_LENSES.map((lens) => `factory.lens.${lens}`)])
    expect(allCommands().filter((c) => c.id.startsWith('factory.overlay.'))).toEqual([])
  })

  it('are no more than the table, the hidden twins and what the specification adds: the lenses, presenting and three ways to a scenario', () => {
    const listed = new Set(CORE_ROWS.map((row) => row.id))
    const extra = allCommands()
      .filter((c) => c.group === 'Factory')
      .map((c) => c.id)
      .filter((id) => !listed.has(id) && !id.startsWith('factory.lens.'))
    const PRESENTING = ['factory.present.end', 'run.stepForward.present', 'run.stepBack.present', 'run.restart.present']
    // A breakpoint's four (src/ui/breakpoints/commands.ts): of the run's group, listed after the factory's own.
    const BREAKPOINTS = ['debug.breakpoint', 'debug.breakpoints.clearAll', 'debug.toBreakpoint', 'debug.backToBreakpoint']
    // The watch window's two (src/ui/runWatch/commands.ts): listed right after the breakpoints', no row of the table, and no chord.
    const WATCH_WINDOW = ['debug.watch', 'debug.watchAway']
    // The six that step a piece of work (src/ui/runDebug/commands.ts): listed after the watch window's.
    const STEPPING = ['debug.over', 'debug.into', 'debug.out', 'debug.back', 'debug.card', 'debug.pov']
    // `factory.waits.previous` is the way back of the table's `factory.waits.next` (ai-factory-toc.md, T7.1): no row, no chord.
    // "Play the recorded request (AWS)" is the first row of Observe's button AWS: no row, no chord.
    // "Go to Movie" opens the sixth view and "Go to Phases" the seventh: no row of the table, and no chord.
    // "Set the team…" gives the selected shapes a team (src/ui/teams/commands.ts): no row, no chord.
    // The phases' commands (src/ui/phases/commands.ts): no row of the table, and no chord.
    const PHASES = ['phase.start', 'phase.next', 'phase.back', 'phase.everything', 'phase.add', 'phase.comesIn', 'phase.leaves', 'phase.always', 'phase.takeBack', 'phase.same', 'phase.rename', 'phase.earlier', 'phase.later', 'phase.remove', 'phase.window', 'phase.windowHide', 'phase.windowMove', 'phase.windowHome', 'phase.chipCorner']
    expect(extra).toEqual([...PRESENTING, 'teams.set', 'arrange.lanes.team', 'arrange.lanes.back', ...PHASES, 'factory.view.movie', 'factory.view.phases', 'factory.present', 'factory.waits.previous', 'run.stepForward.page', 'run.stepBack.page', 'scenario.fromHere', 'scenario.new.day', 'scenario.new.week', 'startEnd.start', 'startEnd.end', ...BREAKPOINTS, ...WATCH_WINDOW, ...STEPPING, 'factory.present.spotlight', 'run.luck.worst', 'run.luck.typical', 'run.luck.best', 'run.luck.own', 'run.open', 'aws.playRecorded', 'aws.standsFor'])
    // It is in the palette, as the way forward is (./factory.waits.test.ts): the hidden ones are the twins.
    expect(extra.filter((id) => getCommand(id)?.hidden)).toEqual([...PRESENTING, 'run.stepForward.page', 'run.stepBack.page'])
  })

  it('hold no command that says whether a drawing runs as a factory: that is read from what the drawing holds, and no title or keyword says otherwise', () => {
    const said = allCommands().map((command) => `${command.id} | ${command.title} | ${command.keywords ?? ''}`)
    expect(said.filter((words) => /runs as a factory|not meant to run|findings rest/i.test(words))).toEqual([])
  })

  it('has the shared commands of the specification’s 2.4, 2.6 and 2.8, by their titles', () => {
    expect(getCommand('factory.present')).toMatchObject({ title: 'Present', group: 'Factory', keys: ['Shift+5'] })
    expect(typeof getCommand('factory.present')!.checked).toBe('function')
    expect(getCommand('scenario.fromHere')).toMatchObject({ title: 'New scenario from the path this piece of work took', group: 'Factory', keys: ['Shift+7'] })
    expect(getCommand('scenario.new.day')).toMatchObject({ title: 'New scenario: work keeps arriving for a working day', group: 'Factory' })
    expect(getCommand('scenario.new.week')).toMatchObject({ title: 'New scenario: work keeps arriving for a working week', group: 'Factory' })
    expect(getCommand('factory.dock')).toMatchObject({ title: 'Show or hide the panel under the drawing', group: 'Factory', keys: ['Y'] })
    expect(getCommand('focus.stage')?.title).toBe('Move the keyboard back to the drawing')
    // "New" is one place (2.4): the ways to a scenario stand together, after the empty one.
    const ids = allCommands().map((c) => c.id)
    expect(ids.slice(ids.indexOf('scenario.new'), ids.indexOf('scenario.new') + 4)).toEqual(['scenario.new', 'scenario.fromHere', 'scenario.new.day', 'scenario.new.week'])
  })

  it('titles Shift+7 by what a press would make: with something selected the scenario is told along it, not along the path', () => {
    useUI.getState().select({ nodeIds: ['a-shape'], edgeIds: [] })
    expect(getCommand('scenario.fromHere')?.title).toBe('New scenario from what is selected')
    useUI.getState().select({ nodeIds: [], edgeIds: [] })
    expect(getCommand('scenario.fromHere')?.title).toBe('New scenario from the path this piece of work took')
  })

  it('puts the block for presenting at the head of the list, then what stops a plan, the tools next: what is registered first is heard first', () => {
    const block = presentCommands().map((def) => def.id)
    expect(block).toEqual(['factory.present.end', 'run.stepForward.present', 'run.stepBack.present', 'run.restart.present'])
    expect(allCommands().slice(0, block.length + 2).map((c) => c.id)).toEqual([...block, 'arrange.stop', 'tool.select'])
    // Each is the first command on every one of its chords (2.8: before the pan, text and delete commands, and
    // `factory.present.end` before `tool.cancel`).
    for (const def of presentCommands()) {
      expect(def.hidden, def.id).toBe(true)
      expect(def.group, def.id).toBe('Factory')
      // Presenting runs in both interfaces: none of them is one interface's alone.
      expect(commandMeta(def.id)?.only, def.id).toBeUndefined()
      for (const key of def.keys ?? []) expect(commandsForChord(key)[0].id, `${def.id} on ${key}`).toBe(def.id)
    }
    // The three that move the playhead run through a swap of diagrams, as the playback commands they stand for.
    expect(presentCommands().map((def) => !!def.duringSwap)).toEqual([false, true, true, true])
  })

  it('come after the data flow in the registry, and their group between Flow and Agent', () => {
    const ids = allCommands().map((c) => c.id)
    expect(ids.indexOf('factory.interface.basic')).toBe(ids.indexOf('flow.liveFeed') + 1)
    expect(COMMAND_GROUPS.slice(COMMAND_GROUPS.indexOf('Flow'), COMMAND_GROUPS.indexOf('Flow') + 3)).toEqual(['Flow', 'Factory', 'Agent'])
  })

  it('keep off the six chords that belong to the views, and have one command on each of the two that are shared', () => {
    expect(VIEW_CHORDS).toEqual(['Shift+6', 'Shift+8', 'Shift+9', 'Shift+Y', 'Shift+Z', 'Shift+Q'])
    for (const chord of VIEW_CHORDS) expect(commandsForChord(chord).map((c) => c.id), chord).toEqual([])
    // The grammar of 2.6: Shift+5 presents and Shift+7 makes a scenario from what is here, in every view.
    expect(commandsForChord('Shift+5').map((c) => c.id)).toEqual(['factory.present'])
    expect(commandsForChord('Shift+7').map((c) => c.id)).toEqual(['scenario.fromHere'])
  })
})

describe('cheat sheet families', () => {
  it('group commands that differ only in direction or number', () => {
    const families = new Map<string, string[]>()
    for (const command of allCommands()) {
      const family = commandMeta(command.id)?.family
      if (!family) continue
      families.set(family.id, [...(families.get(family.id) ?? []), command.id])
    }
    expect(families.get('edit.nudge')).toEqual(DIRECTIONS.map((d) => `edit.nudge.${d}`))
    expect(families.get('view.saved')).toHaveLength(9)
    expect(families.get('insert.connected')).toHaveLength(4)
    // Every member of a family has a shortcut, or the family row would have nothing to show for it.
    for (const ids of families.values()) {
      for (const id of ids) expect(getCommand(id)?.keys?.length ?? 0, id).toBeGreaterThan(0)
    }
  })
})

describe('the cheat sheet', () => {
  const rows = (group: string) => shortcutSections(allCommands()).find((s) => s.title === group)?.rows ?? []

  it('lists adding artwork among the shapes and stepping through the shape themes in the View section', () => {
    expect(rows('Insert').find((row) => row.key === 'insert.artwork')).toMatchObject({ title: 'Add artwork from an SVG file', chords: ['M'] })
    expect(rows('View').find((row) => row.key === 'theme.next')).toMatchObject({ title: 'Next icon set', chords: ['Shift+T'] })
  })

  it('leaves the themes themselves, like every command without a shortcut, to the palette', () => {
    const keys = shortcutSections(allCommands()).flatMap((s) => s.rows.map((row) => row.key))
    expect(keys.filter((key) => key.startsWith('theme.'))).toEqual(['theme.next'])
    expect(keys).not.toContain('view.reveal')
  })

  it('lists the keys of the layer sheets, the layers panel and the properties panel in the View section', () => {
    const chords = Object.fromEntries(rows('View').map((row) => [row.key, row.chords]))
    expect([chords['view.sheets'], chords['view.panel.layers'], chords['view.panel.inspector']]).toEqual([['Alt+U'], ['Alt+X'], ['Alt+C']])
  })
})

describe('the keys of the layer sheets, the layers panel and the properties panel', () => {
  const NEW_KEYS: Array<[chord: string, id: string]> = [
    ['Alt+U', 'view.sheets'],
    ['Alt+X', 'view.panel.layers'],
    ['Alt+C', 'view.panel.inspector'],
  ]

  it('run one command each on Alt+U, Alt+X and Alt+C, and no other command stands on those chords', () => {
    for (const [chord, id] of NEW_KEYS) expect(commandsForChord(chord).map((command) => command.id), chord).toEqual([id])
  })

  it('are read on a Mac by the place of the key, whatever sign Option types there: U, X and C stand where a US keyboard has them on a German and a French keyboard too', async () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' })
    vi.resetModules()
    try {
      const registry = await import('../registry')
      expect(registry.IS_MAC).toBe(true)
      const option = (key: string, code: string) => registry.chordsFromEvent(new KeyboardEvent('keydown', { key, code, altKey: true }))
      // A US keyboard: Option+U waits for a letter to put an umlaut on; a German one types the umlaut's sign; a French one others.
      const typed: Array<[code: string, signs: string[]]> = [
        ['KeyU', ['Dead', '¨', 'º']],
        ['KeyX', ['≈']],
        ['KeyC', ['ç', '©']],
      ]
      const read = typed.map(([code, signs]) => signs.map((sign) => option(sign, code)))
      expect(read).toEqual([
        [['Alt+U'], ['Alt+U'], ['Alt+U']],
        [['Alt+X']],
        [['Alt+C'], ['Alt+C']],
      ])
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })

  it('stay silent while presenting', () => {
    expect(NEW_KEYS.filter(([, id]) => heardWhilePresenting(id))).toEqual([])
  })

  it('do not run from a text field, where the key would take a letter from a person who types', () => {
    expect(NEW_KEYS.filter(([, id]) => getCommand(id)?.allowInInputs)).toEqual([])
  })
})
