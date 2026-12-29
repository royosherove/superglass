// @vitest-environment jsdom
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../../art'
import { registerAllCommands } from '../../commands/defs'
import { layCfnTypeCommands } from '../../commands/defs/insertCfn'
import { layCopiedShapeCommands } from '../../commands/defs/packs'
import type { CopiedShape } from '../../commands/defs/packs'
import { connectorsFrom, doc, node, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { withCfnTypes } from '../../commands/palette/cfnTypeRows'
import { paletteRows } from '../../commands/palette/model'
import type { PaletteItem } from '../../commands/palette/model'
import { PICK_ON_ITS_OWN_CHORD, shapeOfRow } from '../../commands/palette/pickLands'
import { allCommands, formatChord, keyWord, runCommand } from '../../commands/registry'
import { landsConnected, landsInTheMiddle, landsWhereThePointerIs, layerTakesNone, typeItsName } from '../../factory/words/leanLines'
import { CONCEPT_GROUPS, conceptById, CONCEPTS, KINDS, layCopiedConcepts, SHIPPED_PACKS } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import type { Layer } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { keepArmed } from '../../scene/interaction/armed'
import { standInStage } from '../../scene/overlay/testing/fakeStage'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { PACKS_OFF_THE_BAR } from '../../testing/makerPacks'
import { shippedPacks } from '../../testing/packFolders'
import { AWS_SECTION, awsForLibrary, awsListed, searchAws } from '../rail/aws'
import type { PressStart } from '../rail/carry'
import { BASIC_SHAPES, basicEntries, GENERAL_GROUPS } from '../rail/families'
import { forgetLastUsed, lastUsed, rememberUse } from '../rail/lastUsed'
import { groupsOf, libraryEntries, RECENT_SECTION } from '../rail/library'
import { cloudMakerPacks, packGroups } from '../rail/packGroups'
import { helpWords } from '../toolHelp/words'
import { awsCount, carryOffTheList, entryOf, familiesOf, familyOf, familyRows, joinedBy, kindRows, landKind, landsSays, lastUsedUnder, namesOf, stripOf, takeInHand, typedKinds, usedBefore } from './shapeRows'
import type { Family } from './shapeRows'

/*
 * The rows of the simple UI's (UI-v2's) list of shapes and what a press on one does, on the app's own registry
 * and stores. The document is the tests' sample: "Client", "Route" and "Store" on the layer "Base", which is in
 * hand. The list of commands is asked beside the rows, by its own functions: what the rows are held to.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** A shape of a pack that a person copied into their workspace, with an everyday word of its own. */
const ROUTER: CopiedShape = { concept: { id: 'x-hello.router', name: 'Router · Hello pack', label: 'Router', group: 'Agents', kind: 'hexagon', hint: 'A router of a pack', words: 'dispatcher switchboard' } satisfies ConceptSpec }
function lay(shapes: readonly CopiedShape[]): void {
  layCopiedConcepts(shapes.map((shape) => shape.concept))
  layCopiedShapeCommands(shapes)
}

const kinds = (typed: string): PaletteItem[] => typedKinds(allCommands(), typed)
const ids = (rows: readonly PaletteItem[]): string[] => rows.map((row) => row.command.id)
/** The page's list of commands for what was typed, as src/ui/CommandPalette.tsx makes it, less what the drawing holds. */
const theList = (typed: string): PaletteItem[] => withCfnTypes(paletteRows(allCommands(), typed), typed).filter((row): row is PaletteItem => row.type === 'command')
const rowOf = (id: string, typed: string): PaletteItem => kinds(typed).find((row) => row.command.id === id)!
const AGENT = 'insert.concept.agent'
const ZONE = 'insert.zone'
/** The key that lands a kind on its own, as the house says that chord on the machine of these rows. */
const ALONE_KEY = formatChord(PICK_ON_ITS_OWN_CHORD)
/** The word of the Enter key on this keyboard, as the line under the field says it. */
const ENTER = keyWord('Enter')
const shapes = (): number => Object.keys(doc().nodes).length
const steps = (): number => useDoc.getState().past.length
const inHand = (): Layer => doc().layers.find((layer) => layer.id === ui().activeLayerId)!
const turnLayer = (change: Partial<Layer>): void => useDoc.getState().apply((draft) => void Object.assign(draft.layers.find((layer) => layer.id === ui().activeLayerId)!, change))

/** Every name of the library with the command that adds it, family by family; the outlines last. */
const LIBRARY = libraryEntries(CONCEPTS, CONCEPT_GROUPS)
const FAMILIES = [
  ...groupsOf(LIBRARY).map((group) => ({ group, wanted: LIBRARY.filter((entry) => entry.group === group).map((entry) => ({ name: entry.name, id: `insert.concept.${entry.id}` })) })),
  { group: BASIC_SHAPES, wanted: basicEntries().map((entry) => ({ name: entry.name, id: `insert.${entry.id}` })) },
]

beforeAll(() => {
  registerAllCommands()
  layCfnTypeCommands()
})

afterEach(drawnAsFile)
beforeEach(() => {
  localStorage.clear()
  resetApp()
  startShell('lean')
})

afterEach(() => {
  lay([])
  startShell(null)
})

describe('the rows of the list of shapes under a typed word', () => {
  it.each(['agent', 'pr', 'db', 'queue', 'person', 'box', 'lambda', 's3'])('are the list of commands’ kinds for “%s”, in its order: every row of that list that puts a shape in the hand, and no other', (typed) => {
    const wanted = ids(theList(typed).filter((row) => shapeOfRow(row.command.id) !== null))
    expect(wanted.length).toBeGreaterThan(0)
    expect(ids(kinds(typed))).toEqual(wanted)
  })

  it('lead with what that list leads with: an AI agent for “agent” and for “robot”, a pull request for “pr”, a database for “db”', () => {
    expect(['agent', 'robot', 'pr', 'db'].map((typed) => kinds(typed)[0].command.id)).toEqual([AGENT, AGENT, 'insert.concept.pull-request', 'insert.concept.database'])
  })

  it('show a service of AWS as a row where the list of commands does: “lambda” leads with AWS Lambda in both, and the row wears the colour by which that list draws AWS’s picture, and says AWS’s door as its family', () => {
    const [first] = kinds('lambda')
    expect([first.command.id, theList('lambda')[0].command.id, typeof first.swatch, familyOf(first)]).toEqual(['insert.concept.aws-lambda', 'insert.concept.aws-lambda', 'string', AWS_SECTION])
  })

  it('find one of a person’s own shapes by a word of its own, marked as theirs; and a type of AWS CloudFormation by AWS’s own name of it, whole or begun, under its own family', () => {
    lay([ROUTER])
    expect(kinds('dispatcher').map((row) => [row.command.id, row.whose])).toEqual([['insert.concept.x-hello.router', 'Copied pack']])
    const [type] = kinds('AWS::Lambda::Function')
    expect([type.command.id, type.command.title, familyOf(type)]).toEqual(['insert.concept.AWS::Lambda::Function', 'Lambda Function', 'AWS CloudFormation'])
    expect(kinds('aws::lambda').length).toBeGreaterThan(1)
    expect(kinds('aws::lambda').every((row) => row.command.id.startsWith('insert.concept.AWS::Lambda::'))).toBe(true)
  })

  it('are told apart by their command’s id, each once; with nothing typed there is no row', () => {
    for (const typed of ['agent', 'person', 'db', 'lambda function', 'a']) expect(new Set(ids(kinds(typed))).size, typed).toBe(kinds(typed).length)
    expect([kinds(''), kinds('   ')]).toEqual([[], []])
  })

  it('say each row’s family, so that the two kinds named “Person” are told apart: the kind of People first, then the outline of the basic shapes', () => {
    const two = kinds('person').slice(0, 2)
    expect(two.map((row) => [row.command.title, familyOf(row)])).toEqual([
      ['Person', 'People'],
      ['Person', BASIC_SHAPES],
    ])
  })

  it.each(FAMILIES)('bring a kind’s own row first where its whole name is typed: $group', ({ group, wanted }) => {
    const led = wanted.filter(({ name, id }) => kinds(name)[0]?.command.id !== id).map(({ name }) => name)
    // The one name that two rows share: typed, it leads with the kind of People, and the outline is the next row.
    expect(led).toEqual(group === BASIC_SHAPES ? ['Person'] : [])
  })

  it('write no table of names (a guard): no quoted word of the list’s two sources is the name of a kind, of an outline or of a family as the catalogue writes it', () => {
    const names = new Set([...CONCEPTS.flatMap((concept) => [concept.name, concept.label]), ...CONCEPT_GROUPS, ...Object.values(KINDS).map((kind) => kind.name), BASIC_SHAPES, RECENT_SECTION])
    for (const file of ['shapeRows.ts', 'ShapeList.tsx']) {
      const text = readFileSync(join(process.cwd(), 'src/ui/lean', file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|\s)\/\/.*$/gm, '$1')
      const quoted = [...text.matchAll(/'([^'\n]+)'|"([^"\n]+)"|`([^`\n]+)`/g)].map((found) => found[1] ?? found[2] ?? found[3])
      expect(quoted.length, file).toBeGreaterThan(5)
      expect(quoted.filter((word) => names.has(word)), file).toEqual([])
    }
  })
})

describe('a press on a row of the list of shapes', () => {
  it('with nothing selected lands the kind by itself, in one step: a shape more, selected, its name open, the tool Select and nothing in the hand', () => {
    const before = { shapes: shapes(), steps: steps(), connectors: Object.keys(doc().edges).length }
    landKind(rowOf(AGENT, 'agent'))
    const [added] = ui().selection.nodeIds
    expect(node(added)).toMatchObject({ concept: 'agent' })
    expect({ shapes: shapes(), steps: steps(), connectors: Object.keys(doc().edges).length, tool: ui().tool, placing: ui().placing, editing: ui().editing }).toEqual({ shapes: before.shapes + 1, steps: before.steps + 1, connectors: before.connectors, tool: 'select', placing: null, editing: { type: 'node', id: added } })
  })

  it.each(['factory', 'basic'] as const)('with one shape selected lands it at that shape’s right, connected from it, its name open, in one step of Undo: in %s', (appMode) => {
    useUI.setState({ appMode })
    select(['c'])
    const before = { shapes: shapes(), steps: steps() }
    landKind(rowOf(AGENT, 'agent'))
    const [added] = ui().selection.nodeIds
    expect(node(added)).toMatchObject({ concept: 'agent' })
    expect(connectorsFrom('c', added)).toHaveLength(1)
    expect([node(added).position.x > node('c').position.x, node(added).position.z]).toEqual([true, node('c').position.z])
    expect({ shapes: shapes(), steps: steps(), tool: ui().tool, placing: ui().placing, editing: ui().editing }).toEqual({ shapes: before.shapes + 1, steps: before.steps + 1, tool: 'select', placing: null, editing: { type: 'node', id: added } })
    useDoc.getState().undo()
    expect([shapes(), connectorsFrom('c', added)]).toEqual([before.shapes, []])
  })

  it.each(['factory', 'basic'] as const)('with one shape selected and the connection taken off lands it on its own, in one step of Undo: no connector, the shape that was selected let go, the new one selected with its name open and nothing in the hand: in %s', (appMode) => {
    useUI.setState({ appMode })
    select(['c'])
    const before = { shapes: shapes(), steps: steps(), connectors: Object.keys(doc().edges).length }
    landKind(rowOf(AGENT, 'agent'), { connected: false })
    const [added] = ui().selection.nodeIds
    expect(node(added)).toMatchObject({ concept: 'agent' })
    expect({ selected: ui().selection.nodeIds, shapes: shapes(), steps: steps(), connectors: Object.keys(doc().edges).length, tool: ui().tool, placing: ui().placing, editing: ui().editing }).toEqual({ selected: [added], shapes: before.shapes + 1, steps: before.steps + 1, connectors: before.connectors, tool: 'select', placing: null, editing: { type: 'node', id: added } })
  })

  it('with nothing selected lands the kind by itself with the connection taken off too, as with it left on', () => {
    const before = { shapes: shapes(), steps: steps(), connectors: Object.keys(doc().edges).length }
    landKind(rowOf(AGENT, 'agent'), { connected: false })
    const [added] = ui().selection.nodeIds
    expect(node(added)).toMatchObject({ concept: 'agent' })
    expect({ shapes: shapes(), steps: steps(), connectors: Object.keys(doc().edges).length, tool: ui().tool, placing: ui().placing, editing: ui().editing }).toEqual({ shapes: before.shapes + 1, steps: before.steps + 1, connectors: before.connectors, tool: 'select', placing: null, editing: { type: 'node', id: added } })
  })

  it('lands a zone by itself though a shape is selected: nothing is led to a zone', () => {
    select(['c'])
    const before = shapes()
    landKind(rowOf(ZONE, 'zone'))
    const [added] = ui().selection.nodeIds
    expect([node(added).kind, shapes(), connectorsFrom('c', added), ui().tool]).toEqual(['zone', before + 1, [], 'select'])
  })

  it.each([
    ['hidden', { visible: false }],
    ['locked', { locked: true }],
  ] as const)('lands nothing while the layer in hand is %s: the house says why, and nothing is left in the hand', (why, change) => {
    turnLayer(change)
    const before = shapes()
    landKind(rowOf(AGENT, 'agent'))
    expect([shapes(), ui().tool, ui().placing]).toEqual([before, 'select', null])
    expect(toasts().at(-1)).toMatch(new RegExp(`^Base is ${why}\\.`))
  })

  it('does nothing for a row that cannot run', () => {
    const before = shapes()
    landKind({ ...rowOf(AGENT, 'agent'), enabled: false })
    expect([shapes(), ui().tool, ui().placing]).toEqual([before, 'select', null])
  })
})

describe('a row carried off the list of shapes', () => {
  /** Where the list stands in the window, and a press of the mouse that went down on a row inside it. */
  const LIST = { left: 12, right: 532, top: 143, bottom: 655 }
  const pressOf = (pointerType: string): PressStart => ({ pointerId: 1, pointerType, currentTarget: { getBoundingClientRect: () => LIST } })
  /** What the window hears of that press afterwards. */
  const hears = (type: 'pointermove' | 'pointerup' | 'pointercancel', x = 300, y = 400): void => void window.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: x, clientY: y }), { pointerId: 1 }))
  const hand = () => [ui().tool, ui().placing]
  let closed = 0
  const follow = (row: PaletteItem, pointerType = 'mouse'): void => carryOffTheList(pressOf(pointerType), row, () => void closed++)

  beforeEach(() => {
    closed = 0
  })

  afterEach(() => hears('pointerup'))

  it('is in the hand once its press has left the list with the button held, and the list is closed: the kind is armed for the stage to drop, nothing has landed and what was selected stays selected; inside the list nothing is carried', () => {
    select(['c'])
    const before = shapes()
    follow(rowOf(AGENT, 'agent'))
    hears('pointermove', 300, 600)
    expect([closed, ...hand()]).toEqual([0, 'select', null])
    hears('pointermove', 700, 300)
    hears('pointermove', 800, 300)
    expect([closed, ...hand(), shapes(), ui().selection.nodeIds]).toEqual([1, 'place', { concept: 'agent' }, before, ['c']])
  })

  it('puts the hand back where its press ends anywhere but on the drawing, which dropped nothing: the tool that was in the hand, or the kind that was armed before', () => {
    ui().setTool('connect')
    follow(rowOf(AGENT, 'agent'))
    hears('pointermove', 700, 300)
    expect(hand()).toEqual(['place', { concept: 'agent' }])
    hears('pointerup', 700, 680)
    expect(hand()).toEqual(['connect', null])
    ui().startPlacing({ kind: 'note' })
    const note = ui().placing
    follow(rowOf(AGENT, 'agent'))
    hears('pointermove', 700, 300)
    hears('pointerup', 700, 680)
    expect([ui().tool, ui().placing === note]).toEqual(['place', true])
  })

  it('leaves the hand as the stage left it where the stage dropped the shape, and a tool chosen since alone', () => {
    follow(rowOf(AGENT, 'agent'))
    hears('pointermove', 700, 300)
    // The stage dropped the shape where the press ended and put the tool down itself; the person then took the hand tool.
    ui().setTool('select')
    ui().setTool('hand')
    hears('pointerup', 700, 300)
    expect(hand()).toEqual(['hand', null])
  })

  it('stays in the hand where its press ends, on the drawing or off it, while it is a kind that the stage keeps drop after drop (Shift was held at the press)', () => {
    follow(rowOf(AGENT, 'agent'))
    hears('pointermove', 700, 300)
    keepArmed(ui().placing!)
    hears('pointerup', 700, 680)
    expect(hand()).toEqual(['place', { concept: 'agent' }])
  })

  it('puts the hand back where the browser takes the press away', () => {
    follow(rowOf(AGENT, 'agent'))
    hears('pointermove', 700, 300)
    hears('pointercancel')
    expect(hand()).toEqual(['select', null])
  })

  it('goes with a finger only sideways: up and down the finger rolls the rows', () => {
    follow(rowOf(AGENT, 'agent'), 'touch')
    hears('pointermove', 300, 900)
    expect([closed, ...hand()]).toEqual([0, 'select', null])
    hears('pointermove', 600, 900)
    expect([closed, ...hand()]).toEqual([1, 'place', { concept: 'agent' }])
  })

  it('is not carried where its row cannot run: the list stays and the hand is as it was', () => {
    follow({ ...rowOf(AGENT, 'agent'), enabled: false })
    hears('pointermove', 700, 300)
    hears('pointermove', 800, 300)
    expect([closed, ...hand()]).toEqual([0, 'select', null])
  })

  it('goes into the hand and does not land where Shift was held at a press on its row: the drop is not run, though a shape is selected that a press would connect it from; a row that cannot run does nothing', () => {
    select(['c'])
    const before = { shapes: shapes(), steps: steps() }
    takeInHand({ ...rowOf(AGENT, 'agent'), enabled: false })
    expect(hand()).toEqual(['select', null])
    takeInHand(rowOf(AGENT, 'agent'))
    expect([...hand(), shapes(), steps(), ui().selection.nodeIds, ui().editing]).toEqual(['place', { concept: 'agent' }, before.shapes, before.steps, ['c'], null])
  })
})

describe('the foot line’s sentence of an Enter that was passed over in a new shape’s name', () => {
  it('is 120 letters at the most with the longer word of the key, for the longest name that a shape of the catalogue comes with', () => {
    const longest = CONCEPTS.map((concept) => concept.label).reduce((a, b) => (b.length > a.length ? b : a))
    expect(typeItsName('Return', longest).length).toBeLessThanOrEqual(120)
  })
})

describe('the line under the field of the list of shapes', () => {
  const says = (row?: PaletteItem): string => landsSays(inHand(), joinedBy(row))

  it('says before the press where the lit kind will land: in the middle with nothing selected; at the right of the one selected shape, by its name, in AI factory and on a plain diagram; in the middle for a zone, to which nothing is led', () => {
    const agent = rowOf(AGENT, 'agent')
    expect(says(agent)).toBe(landsInTheMiddle(ENTER))
    select(['c'])
    expect([says(agent), says(), says(rowOf(ZONE, 'zone'))]).toEqual([landsConnected('Store', ALONE_KEY, ENTER), landsConnected('Store', ALONE_KEY, ENTER), landsInTheMiddle(ENTER)])
    useUI.setState({ appMode: 'basic' })
    expect(says(agent)).toBe(landsConnected('Store', ALONE_KEY, ENTER))
    select(['a', 'c'])
    expect(says(agent)).toBe(landsInTheMiddle(ENTER))
  })

  it('names the selected shape as the stage draws it', () => {
    select(['c'])
    showLaterNames({ c: 'Night store' })
    expect(says(rowOf(AGENT, 'agent'))).toBe(landsConnected('Night store', ALONE_KEY, ENTER))
    wearNames({ c: 'Store at noon' })
    expect(says(rowOf(AGENT, 'agent'))).toBe(landsConnected('Store at noon', ALONE_KEY, ENTER))
  })

  it('names the key that lands the kind on its own, as the house says that chord, only while a press would connect it: not with nothing selected, not for a zone, and not while the layer in hand takes no shape', () => {
    const agent = rowOf(AGENT, 'agent')
    expect(ALONE_KEY).toBe(formatChord('Alt+Enter'))
    expect(says(agent)).not.toContain(ALONE_KEY)
    select(['c'])
    expect([says(agent).endsWith(`${ALONE_KEY} lands it on its own.`), says(rowOf(ZONE, 'zone')).includes(ALONE_KEY)]).toEqual([true, false])
    turnLayer({ locked: true })
    expect(says(agent)).not.toContain(ALONE_KEY)
  })

  /** The pointer rests on the drawing: a stage stands, and it knows of the pointer. */
  const pointerOnTheDrawing = (): void => {
    standInStage()
    bridge.pointer.overStage = true
  }

  it('says where the pointer is while nothing is joined and the pointer rests on the drawing, and the middle of what is in sight once the pointer is off it', () => {
    const agent = rowOf(AGENT, 'agent')
    pointerOnTheDrawing()
    expect([says(agent), says()]).toEqual([landsWhereThePointerIs(ENTER), landsWhereThePointerIs(ENTER)])
    bridge.pointer.overStage = false
    expect([says(agent), says()]).toEqual([landsInTheMiddle(ENTER), landsInTheMiddle(ENTER)])
  })

  it('lets a hidden or a locked layer in hand, and a shape that the kind joins, win over the pointer that rests on the drawing, the key of a landing on its own named as before', () => {
    const agent = rowOf(AGENT, 'agent')
    pointerOnTheDrawing()
    select(['c'])
    expect(says(agent)).toBe(landsConnected('Store', ALONE_KEY, ENTER))
    turnLayer({ visible: false })
    expect(says(agent)).toBe(layerTakesNone('Base', 'hidden'))
    turnLayer({ visible: true, locked: true })
    expect(says(agent)).toBe(layerTakesNone('Base', 'locked'))
  })

  it('follows the pointer for a zone though a shape is selected: nothing is joined to a zone', () => {
    const zone = rowOf(ZONE, 'zone')
    select(['c'])
    pointerOnTheDrawing()
    expect(says(zone)).toBe(landsWhereThePointerIs(ENTER))
    bridge.pointer.overStage = false
    expect(says(zone)).toBe(landsInTheMiddle(ENTER))
  })

  it('says why nothing can land while the layer in hand is hidden or locked, and where to turn that, to the letter', () => {
    select(['c'])
    turnLayer({ visible: false })
    expect(says(rowOf(AGENT, 'agent'))).toBe(layerTakesNone('Base', 'hidden'))
    turnLayer({ visible: true, locked: true })
    expect(says(rowOf(AGENT, 'agent'))).toBe(layerTakesNone('Base', 'locked'))
    expect([landsInTheMiddle('Return'), landsConnected('Store', '⌥⏎', 'Return'), layerTakesNone('Base', 'hidden'), layerTakesNone('Base', 'locked')]).toEqual([
      'Return or a press lands it in the middle of what is in sight. Drag a row to put it anywhere.',
      'Return connects it at the right of Store. ⌥⏎ lands it on its own.',
      'Base is hidden: nothing can land on it. Show it under “Layer: Base”, at the foot.',
      'Base is locked: nothing can land on it. Unlock it under “Layer: Base”, at the foot.',
    ])
  })
})

describe('the families of the list of shapes', () => {
  const byName = (a: Family, b: Family): number => a.name.localeCompare(b.name)

  it('are the library’s own groups in the factory’s order, each with its kinds in the library’s order, and the basic shapes after them; on a plain diagram the basic shapes lead, then the two general sets, then the factory’s own; with what was used before and AWS’s door the names are never more than twenty-two', () => {
    const groups = groupsOf(LIBRARY)
    const factory = familiesOf(false, CLASSIC_THEME)
    expect(factory.map((family) => family.name)).toEqual([...groups, BASIC_SHAPES])
    expect(groups).toEqual(CONCEPT_GROUPS.filter((group) => groups.includes(group)))
    expect(factory.map((family) => family.kinds.map((entry) => entry.id))).toEqual([...groups.map((group) => LIBRARY.filter((entry) => entry.group === group).map((entry) => entry.id)), basicEntries().map((entry) => entry.id)])
    const plain = familiesOf(true, CLASSIC_THEME)
    expect(plain.slice(0, 1 + GENERAL_GROUPS.length).map((family) => family.name)).toEqual([BASIC_SHAPES, ...GENERAL_GROUPS])
    expect([...plain].sort(byName)).toEqual([...factory].sort(byName))
    expect(factory.length + 2).toBeLessThanOrEqual(22)
  })

  it('give for every family the rows by which the list of commands adds its kinds: the library’s own answer, kind for kind, in its order, each under its own name (a guard)', () => {
    const adds = kindRows(allCommands())
    for (const family of familiesOf(false, CLASSIC_THEME)) {
      const rows = familyRows(family, adds)
      expect(rows.map((row) => shapeOfRow(row.command.id)), family.name).toEqual(family.kinds.map((entry) => (family.name === BASIC_SHAPES ? { kind: entry.id } : { concept: entry.id })))
      expect(rows.map((row) => row.command.title), family.name).toEqual(family.kinds.map((entry) => entry.name))
    }
  })

  it('show what was used before as one family more, read from both of the library’s memories: the kinds used last in this tab, the newest first, then the kind last used from each family and the basic shape last used, in the families’ order; each kind once, eight at the most; none while nothing was used', () => {
    const families = familiesOf(false, CLASSIC_THEME)
    const [first, second] = families
    const outline = basicEntries()[1].id
    expect(usedBefore(families, [], {})).toBeNull()
    expect(usedBefore(families, ['no-such-kind'], { [first.name]: 'no-such-kind' })).toBeNull()
    const used = usedBefore(families, [second.kinds[2].id, first.kinds[0].id, 'no-such-kind'], { [first.name]: first.kinds[0].id, [second.name]: second.kinds[1].id, [BASIC_SHAPES]: outline })
    expect([used?.name, used?.kinds.map((entry) => entry.id)]).toEqual([RECENT_SECTION, [second.kinds[2].id, first.kinds[0].id, second.kinds[1].id, outline]])
    const many = usedBefore(families, families.slice(0, 6).map((family) => family.kinds[0].id), Object.fromEntries(families.map((family) => [family.name, family.kinds[1].id])))
    expect([many?.kinds.length, new Set(many?.kinds).size]).toEqual([8, 8])
  })

  it('count at AWS’s door every service of AWS with nothing typed, and with letters what AWS’s own search finds for them', () => {
    expect(awsCount('')).toBe(awsListed().length)
    const found = searchAws(awsForLibrary(CLASSIC_THEME), 'lambda').entries.length
    expect([awsCount('lambda'), found > 0, found < awsListed().length]).toEqual([found, true, true])
  })

  it('say in the strip the lit kind’s name, what it is and what it usually goes with, in the words of the help card of the rail’s buttons; a kind that goes with nothing has no third line', () => {
    const agent = helpWords({ kind: conceptById('agent')!.kind, concept: 'agent' })
    expect(stripOf(rowOf(AGENT, 'agent'))).toEqual({ name: agent.name, is: agent.is, with: agent.with })
    expect([agent.name, agent.is, agent.with?.startsWith('Usually goes with: ')]).toEqual(['AI agent', 'An AI agent doing the work.', true])
    const box = helpWords({ kind: 'roundedBox' })
    expect(stripOf(rowOf('insert.roundedBox', 'rounded box'))).toEqual({ name: box.name, is: box.is, with: undefined })
  })

  it('find the library’s entry of a row’s kind, from which its small picture is drawn: the kind of People and the outline of the basic shapes for the two rows named “Person”; none for a service of AWS', () => {
    const families = familiesOf(false, CLASSIC_THEME)
    const [kind, outline] = kinds('person')
    expect([entryOf(kind, families)?.group, entryOf(outline, families)?.group, entryOf(kinds('lambda')[0], families)]).toEqual(['People', BASIC_SHAPES, undefined])
  })
})

describe('the packs of the list of shapes', () => {
  const PACKS = packGroups()
  const packNames = PACKS.map((pack) => pack.group)
  const CATEGORIES: readonly string[] = CONCEPT_GROUPS
  /** A name as the alphabet reads it: its letters and its digits, small. */
  const letters = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const byName = (a: Family, b: Family): number => a.name.localeCompare(b.name)
  /** Every kind that the names hold, an outline told from a kind of the catalogue. */
  const held = (names: readonly Family[]): string[] => names.flatMap((one) => one.kinds.map((entry) => `${one.name === BASIC_SHAPES ? 'outline' : 'kind'} ${entry.id}`)).sort()
  const idsOf = (used: Family | null): string[] | undefined => used?.kinds.map((entry) => entry.id)

  /** The packs of cloud makers' services, in the order in which they join the left bar: the names end with them. */
  const MAKERS = PACKS_OFF_THE_BAR.map((maker) => PACKS.find((pack) => pack.pack === maker.folder)!)
  const makerNames = MAKERS.map((pack) => pack.group)
  const OTHERS = PACKS.filter((pack) => !makerNames.includes(pack.group))
  const named = (pack: (typeof PACKS)[number]): [string, string[]] => [pack.group, pack.concepts.map((concept) => concept.id)]
  const said = (name: Family): [string, string[]] => [name.name, name.kinds.map((entry) => entry.id)]

  it('are the library’s own packs under their names, from A to Z, each with its shapes in the pack’s order, then the basic shapes, and last the packs of cloud makers; on a plain diagram the basic shapes lead, then Flow and Architecture, then the other packs from A to Z, and the packs of cloud makers end the names; the list holds by pack the kinds that it holds by category, each once', () => {
    const factory = namesOf('pack', false, CLASSIC_THEME)
    expect(factory.map(said)).toEqual([...OTHERS.map(named), [BASIC_SHAPES, basicEntries().map((entry) => entry.id)], ...MAKERS.map(named)])
    expect(packNames.map(letters)).toEqual(packNames.map(letters).sort())
    expect(packNames.filter((name) => !CATEGORIES.includes(name)).length, 'packs that are no category have names of their own').toBeGreaterThan(0)
    const plain = namesOf('pack', true, CLASSIC_THEME)
    expect(plain.map((pack) => pack.name)).toEqual([BASIC_SHAPES, ...GENERAL_GROUPS, ...OTHERS.map((pack) => pack.group).filter((name) => !GENERAL_GROUPS.includes(name)), ...makerNames])
    expect([...plain].sort(byName)).toEqual([...factory].sort(byName))
    expect(held(factory)).toEqual(held(familiesOf(false, CLASSIC_THEME)))
    expect(held(factory)).toEqual(held(namesOf('category', false, CLASSIC_THEME)))
  })

  it('name every pack that a folder of builtin/ holds, with as many shapes as the folder has files: a pack that stays off the left bar and says no notice among those that roll, and last the packs of cloud makers', () => {
    const counted = (names: readonly Family[]): Array<[string, number]> => names.map((one) => [one.name, one.kinds.length])
    const [roll, makers] = [shippedPacks(), shippedPacks(true)]
    const factory = counted(namesOf('pack', false, CLASSIC_THEME))
    expect(factory.slice(0, roll.length + 1), 'the packs that roll, then the basic shapes').toEqual([...roll, [BASIC_SHAPES, basicEntries().length]])
    expect(factory.slice(roll.length + 1).sort(), 'the packs of cloud makers').toEqual([...makers].sort())
    expect(counted(namesOf('pack', true, CLASSIC_THEME)).sort(), 'on a plain diagram').toEqual([...factory].sort())
  })

  it('are by category the families less the shapes of the cloud makers’ packs and then those packs, each with all its shapes in the pack’s order, on an AI factory and on a plain diagram: no shape of such a pack stands under a family, and every kind stands once', () => {
    const theirs = new Set(MAKERS.flatMap((pack) => pack.concepts.map((concept) => concept.id)))
    expect(MAKERS.length).toBeGreaterThan(0)
    for (const plain of [false, true]) {
      const whole = familiesOf(plain, CLASSIC_THEME)
      const names = namesOf('category', plain, CLASSIC_THEME)
      expect(names.slice(-MAKERS.length).map(said), `plain ${plain}`).toEqual(MAKERS.map(named))
      expect(names.slice(0, -MAKERS.length).map(said), `plain ${plain}`).toEqual(whole.map((family) => [family.name, family.kinds.map((entry) => entry.id).filter((id) => !theirs.has(id))]))
      expect(held(names), `plain ${plain}`).toEqual(held(whole))
      expect(new Set(held(names)).size, `plain ${plain}`).toBe(held(names).length)
    }
  })

  it('end with one pack more the moment its small file says that it stays off the left bar and says a notice, by pack and by category; where no pack says so they are the packs from A to Z and the families, whole', () => {
    const kiro = SHIPPED_PACKS.find((pack) => pack.id === 'kiro')!
    kiro.bar = false
    kiro.notice = 'The names in this pack are their owner\'s.'
    try {
      const makers = cloudMakerPacks()
      expect(makers.length).toBe(MAKERS.length + 1)
      for (const grouping of ['pack', 'category'] as const) expect(namesOf(grouping, false, CLASSIC_THEME).slice(-makers.length).map(said), grouping).toEqual(makers.map(named))
    } finally {
      delete kiro.bar
      delete kiro.notice
    }
    const off = SHIPPED_PACKS.filter((pack) => pack.bar === false)
    for (const pack of off) delete pack.bar
    try {
      expect(namesOf('pack', false, CLASSIC_THEME).map((name) => name.name)).toEqual([...packNames, BASIC_SHAPES])
      expect(namesOf('category', false, CLASSIC_THEME)).toEqual(familiesOf(false, CLASSIC_THEME))
    } finally {
      for (const pack of off) pack.bar = false
    }
  })

  it('show under what was used before a shape of a cloud maker’s pack that was used last: by pack always, by category where the memory by family names it under its category, and either way while it is among the kinds used last in this tab (a guard)', () => {
    const byPack = namesOf('pack', false, CLASSIC_THEME)
    const byCategory = namesOf('category', false, CLASSIC_THEME)
    const underACategory: string[] = []
    for (const { id } of MAKERS.flatMap((pack) => pack.concepts)) {
      forgetLastUsed()
      runCommand(`insert.concept.${id}`)
      runCommand('tool.select')
      const remembered = Object.values(lastUsed()).includes(id)
      if (remembered) underACategory.push(id)
      expect(idsOf(usedBefore(byPack, [], lastUsedUnder('pack'))), `${id}, by pack`).toEqual([id])
      expect(idsOf(usedBefore(byCategory, [], lastUsedUnder('category'))), `${id}, by category`).toEqual(remembered ? [id] : undefined)
      expect(idsOf(usedBefore(byCategory, [id], {})), `${id}, in this tab`).toEqual([id])
    }
    forgetLastUsed()
    expect(underACategory.length, 'a cloud maker’s shape that a category remembers').toBeGreaterThan(0)
  })

  it('give for every pack the rows by which the list of commands adds its kinds, kind for kind, in the pack’s order, each under its own name; and each row finds the library’s entry of its kind, from which its small picture is drawn, by pack as by category (a guard)', () => {
    const adds = kindRows(allCommands())
    const packs = namesOf('pack', false, CLASSIC_THEME)
    for (const pack of packs) {
      const rows = familyRows(pack, adds)
      expect(rows.map((row) => row.command.title), pack.name).toEqual(pack.kinds.map((entry) => entry.name))
      expect(rows.map((row) => entryOf(row, packs)), pack.name).toEqual(pack.kinds)
    }
    const families = familiesOf(false, CLASSIC_THEME)
    for (const family of families) expect(familyRows(family, adds).map((row) => entryOf(row, families)), family.name).toEqual(family.kinds)
    expect(entryOf(kinds('lambda')[0], packs)).toBeUndefined()
  })

  it('show what was used before from the memory by pack: the shape last used from each pack and the basic shape last used, where by category the family of two packs remembers one shape; a pack that the memory by pack does not name says what the family of its name remembers', () => {
    const use = (id: string): void => {
      runCommand(`insert.concept.${id}`)
      runCommand('tool.select')
    }
    // Two packs of one category: one that is no category itself, and the pack named as the category of its shapes.
    const guest = PACKS.find((pack) => !CATEGORIES.includes(pack.group) && !GENERAL_GROUPS.includes(pack.concepts[0].group) && packNames.includes(pack.concepts[0].group))!
    const home = PACKS.find((pack) => pack.group === guest.concepts[0].group)!
    const [ofGuest, ofHome, older] = [guest.concepts[0].id, home.concepts[0].id, home.concepts[1].id]
    const outline = basicEntries()[1].id
    const packs = namesOf('pack', false, CLASSIC_THEME)
    forgetLastUsed()
    expect([lastUsedUnder('pack'), idsOf(usedBefore(packs, [], lastUsedUnder('pack')))]).toEqual([{}, undefined])
    use(ofGuest)
    use(ofHome)
    rememberUse(BASIC_SHAPES, outline)
    expect(lastUsedUnder('category')).toBe(lastUsed())
    expect(idsOf(usedBefore(familiesOf(false, CLASSIC_THEME), [], lastUsedUnder('category')))).toEqual([ofHome, outline])
    expect(idsOf(usedBefore(packs, [], lastUsedUnder('pack')))).toEqual([...packNames.flatMap((name) => (name === guest.group ? ofGuest : name === home.group ? ofHome : [])), outline])
    forgetLastUsed()
    rememberUse(home.group, older)
    expect(idsOf(usedBefore(packs, [], lastUsedUnder('pack')))).toEqual([older])
    forgetLastUsed()
  })
})
