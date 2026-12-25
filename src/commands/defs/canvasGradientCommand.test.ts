// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { isInsideSubDiagram } from '../../model/diagrams'
import { canvasRun, fillRunShade, withCanvasRun } from '../../model/fillRun'
import type { ArchDocument, DocSettings } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { LOOK_NAMES } from '../../ui/look/words'
import { commandHint, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { ADD_CANVAS_GRADIENT, CANVAS_GRADIENT_COMMAND, CANVAS_GRADIENT_KEYWORDS, canvasIsOfTheLook, REMOVE_CANVAS_GRADIENT } from './canvasGradientWords'
import { ADD_GRADIENT_AGAIN, GRADIENT_COMMAND, REMOVE_GRADIENT_AGAIN } from './gradientWords'
import { registerAllCommands } from './index'
import { resetApp, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
// The question of a canvas that runs, counted: the rows of the cost hold how often the command asks it.
vi.mock('../../model/fillRun', async (original) => {
  const real = await original<typeof import('../../model/fillRun')>()
  return { ...real, canvasRun: vi.fn(real.canvasRun) }
})

beforeAll(() => {
  registerAllCommands()
})

// The choice of interface outlives a row: every other row reads the list of the full one.
afterEach(() => chooseShell('full'))

const SAND = '#F4E9D8'
const DUSK = '#1b2a41'
const RUN_WORDS = ['backgroundFrom', 'backgroundTo', 'backgroundDirection'] as const
const CANVAS_WORDS: readonly string[] = ['background', ...RUN_WORDS]

/** A harbour of one layer: a quay, a crane and a shed with one connector, on a canvas of one colour. */
function harbour(canvas: string = SAND): ArchDocument {
  const drawing = createDocument('Harbour')
  const layerId = drawing.layers[0].id
  for (const [at, id] of ['quay', 'crane', 'shed'].entries()) drawing.nodes[id] = createNode({ id, layerId, kind: 'box', x: at * 240, z: 0, label: id })
  const rope = createEdge({ id: 'rope', source: 'quay', target: 'crane' })
  drawing.edges[rope.id] = rope
  drawing.settings.background = canvas
  return drawing
}

/** The harbour with these words laid over its settings as a file or a hand may leave them. */
function harbourSaying(words: Partial<DocSettings>): ArchDocument {
  const drawing = harbour()
  drawing.settings = { ...drawing.settings, ...words }
  return drawing
}

const doc = () => useDoc.getState().doc
const settings = () => doc().settings
const text = () => serializeDocument(doc())
const steps = () => useDoc.getState().past.length
const command = () => getCommand(CANVAS_GRADIENT_COMMAND)!
const title = () => command().title
const greyed = () => !isEnabled(command())
const press = () => runCommand(CANVAS_GRADIENT_COMMAND)
const asked = () => vi.mocked(canvasRun).mock.calls.length
/** The commands that the list finds for a typing, in their order. */
const found = (typed: string) => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row] : []))
/** The settings whose value is another after a change than before it, by their names. */
function turned(before: DocSettings, after: DocSettings): string[] {
  const names = new Set([...Object.keys(before), ...Object.keys(after)])
  const read = (from: DocSettings, name: string) => (from as unknown as Record<string, unknown>)[name]
  return [...names].filter((name) => read(before, name) !== read(after, name)).sort()
}
const waitsFor = (look: string) => `The look ${look} colours the canvas: choose As drawn first`

describe('the command that adds a gradient to the canvas and takes it off', () => {
  it('a first press runs the canvas downward from its colour into a shade of it: one step, these words alone, and the title then removes', () => {
    resetApp(harbour())
    const before = doc()
    expect(title()).toBe(ADD_CANVAS_GRADIENT)
    press()
    const after = doc()
    expect(steps()).toBe(1)
    expect([after.settings.backgroundFrom, after.settings.backgroundTo, 'backgroundDirection' in after.settings]).toEqual([SAND, fillRunShade(SAND), false])
    expect(canvasRun(after.settings)).toMatchObject({ direction: 'down', stops: [{ color: SAND.toLowerCase() }, { color: fillRunShade(SAND) }] })
    expect(turned(before.settings, after.settings)).toEqual(['background', 'backgroundFrom', 'backgroundTo'])
    expect([after.nodes === before.nodes, after.edges === before.edges, after.layers === before.layers]).toEqual([true, true, true])
    expect(title()).toBe(REMOVE_CANVAS_GRADIENT)
    runCommand('edit.undo')
    expect(doc()).toBe(before)
  })

  it('a second press gives the saved text of before to the byte and not one key more; two Undos and two Redos give each state back', () => {
    resetApp(harbour())
    const [plain, keys] = [text(), Object.keys(settings()).length]
    press()
    const running = text()
    press()
    expect([text() === plain, Object.keys(settings()).length, steps(), title()]).toEqual([true, keys, 2, ADD_CANVAS_GRADIENT])
    const states: string[] = []
    for (const step of ['edit.undo', 'edit.undo', 'edit.redo', 'edit.redo']) {
      runCommand(step)
      states.push(text())
    }
    expect(states).toEqual([running, plain, running, plain])
  })

  const RAN = withCanvasRun(harbour().settings, { from: '#204060', to: '#d0e8ff' })
  it.each<[what: string, words: Partial<DocSettings>, reads: string, left: Array<string | undefined>]>([
    ['no word', {}, ADD_CANVAS_GRADIENT, [withCanvasRun(harbour().settings, { from: SAND, to: fillRunShade(SAND) }).background, SAND, fillRunShade(SAND), undefined]],
    ['both ends and their middle', RAN, REMOVE_CANVAS_GRADIENT, ['#204060', undefined, undefined, undefined]],
    ['both ends alike', withCanvasRun(harbour().settings, { from: '#336699', to: '#336699' }), REMOVE_CANVAS_GRADIENT, ['#336699', undefined, undefined, undefined]],
    ['ends of three digits in capitals', withCanvasRun(harbour().settings, { from: '#ABC', to: '#FED' }), REMOVE_CANVAS_GRADIENT, ['#ABC', undefined, undefined, undefined]],
    ['a direction word that this build does not know', { ...RAN, backgroundDirection: 'spiral' }, REMOVE_CANVAS_GRADIENT, ['#204060', undefined, undefined, undefined]],
    ['ends whose middle the background no longer is', { background: DUSK, backgroundFrom: '#ff0000', backgroundTo: '#0000ff', backgroundDirection: 'left' }, ADD_CANVAS_GRADIENT, [undefined, DUSK, fillRunShade(DUSK), undefined]],
  ])('on a canvas that says %s the title and the press follow what the canvas draws, and only the words of the canvas turn', (_what, words, reads, [background, from, to, direction]) => {
    resetApp(harbourSaying(words))
    const before = settings()
    expect(title()).toBe(reads)
    expect(press).not.toThrow()
    const after = settings()
    expect(turned(before, after).filter((name) => !CANVAS_WORDS.includes(name))).toEqual([])
    expect([after.backgroundFrom, after.backgroundTo, after.backgroundDirection]).toEqual([from, to, direction])
    expect(RUN_WORDS.filter((word) => word in after && after[word] === undefined)).toEqual([])
    if (background !== undefined) expect(after.background).toBe(background)
    expect(canvasRun(after) !== undefined).toBe(reads === ADD_CANVAS_GRADIENT)
    expect(steps()).toBe(1)
  })

  it.each([
    ['dark', LOOK_NAMES.dark],
    ['neon', LOOK_NAMES.neon],
  ])('under the look %s it is greyed and says the way out; as drawn again, or on a canvas colour chosen under the look, it runs', (look, named) => {
    resetApp(harbour())
    runCommand(`look.drawing.${look}`)
    const under = doc()
    expect([greyed(), commandUnavailable(CANVAS_GRADIENT_COMMAND), commandHint(CANVAS_GRADIENT_COMMAND)]).toEqual([true, waitsFor(named), undefined])
    expect(canvasIsOfTheLook(named, LOOK_NAMES.none)).toBe(waitsFor(named))
    press()
    expect(doc()).toBe(under)
    // A canvas colour of the person's own under the look: the command runs as under none.
    useDoc.getState().updateSettings({ background: '#335577' })
    expect([greyed(), commandUnavailable(CANVAS_GRADIENT_COMMAND), commandHint(CANVAS_GRADIENT_COMMAND)]).toEqual([false, undefined, ADD_GRADIENT_AGAIN])
    runCommand('edit.undo')
    runCommand('look.drawing.none')
    expect([greyed(), settings().background]).toEqual([false, SAND])
    press()
    expect([canvasRun(settings()) !== undefined, title(), commandHint(CANVAS_GRADIENT_COMMAND)]).toEqual([true, REMOVE_CANVAS_GRADIENT, REMOVE_GRADIENT_AGAIN])
  })

  it('a canvas that ran before a look waits under it with the title that adds, and as drawn brings the run back with its ends as written', () => {
    resetApp(harbour())
    press()
    const [from, to] = [settings().backgroundFrom, settings().backgroundTo]
    runCommand('look.drawing.dark')
    expect([title(), greyed(), settings().backgroundFrom, settings().backgroundTo]).toEqual([ADD_CANVAS_GRADIENT, true, from, to])
    runCommand('look.drawing.none')
    expect([title(), greyed(), settings().backgroundFrom, settings().backgroundTo]).toEqual([REMOVE_CANVAS_GRADIENT, false, SAND, to])
    expect(canvasRun(settings())).toBeDefined()
  })

  it('asks whether the canvas runs once for a change of the settings and never for a moved shape or a selection; a title that stays registers nothing', () => {
    resetApp(harbour())
    // A command that is registered again is another object in the registry.
    const stood = command()
    vi.mocked(canvasRun).mockClear()
    useDoc.getState().apply((draft) => {
      draft.nodes.crane.position.x += 40
    })
    select(['quay'])
    select([])
    expect([asked(), command() === stood]).toEqual([0, true])
    useDoc.getState().updateSettings({ showGrid: !settings().showGrid })
    expect([asked(), command() === stood]).toEqual([1, true])
    press()
    expect([command() === stood, title()]).toEqual([false, REMOVE_CANVAS_GRADIENT])
  })

  it.each<[shell: Shell, appMode: 'factory' | 'basic']>([
    ['full', 'factory'],
    ['full', 'basic'],
    ['lean', 'factory'],
    ['lean', 'basic'],
  ])('is found by the word gradient with nothing selected, where it can run: the %s interface, %s', (shell, appMode) => {
    chooseShell(shell)
    resetApp(harbour())
    useUI.setState({ appMode })
    const rows = found('gradient')
    // The command of the fill leads, greyed with nothing selected, and the one of the canvas stands right under it.
    expect(rows.slice(0, 2).map((row) => [row.command.id, row.enabled])).toEqual([[GRADIENT_COMMAND, false], [CANVAS_GRADIENT_COMMAND, true]])
    const mine = rows[1]
    expect([mine.command.title, mine.enabled, commandHint(CANVAS_GRADIENT_COMMAND)]).toEqual([ADD_CANVAS_GRADIENT, true, ADD_GRADIENT_AGAIN])
    const { group, keys, keysElsewhere, hidden } = command()
    expect([group, keys, keysElsewhere, hidden]).toEqual(['View', undefined, undefined, undefined])
    runCommand(mine.command.id)
    expect(canvasRun(settings())).toBeDefined()
    expect(found('gradient').find((row) => row.command.id === CANVAS_GRADIENT_COMMAND)!.command.title).toBe(REMOVE_CANVAS_GRADIENT)
  })

  it('bears the words that it is found by, and two titles in sentence case that name the canvas', () => {
    for (const word of ['background', 'backdrop', 'colour', 'color', 'fade', 'blend', 'sky']) expect(CANVAS_GRADIENT_KEYWORDS.split(' '), word).toContain(word)
    expect(allCommands().filter((one) => /gradient/i.test(one.title)).map((one) => one.id).sort()).toEqual([GRADIENT_COMMAND, CANVAS_GRADIENT_COMMAND].sort())
  })

  it('says its second lines and its reason within the room of their row: 63 letters beside the title that adds, 55 beside the one that removes', () => {
    // The reckoning of the rows of the list (./rowsAndPlacing.test.ts): 492 px for a title at 6.1 px a letter and a line at 5.05 px a letter.
    const room = (beside: string) => Math.floor((492 - beside.length * 6.1) / 5.05)
    expect([ADD_CANVAS_GRADIENT.length, room(ADD_CANVAS_GRADIENT), REMOVE_CANVAS_GRADIENT.length, room(REMOVE_CANVAS_GRADIENT)]).toEqual([28, 63, 35, 55])
    expect(ADD_GRADIENT_AGAIN.length).toBeLessThanOrEqual(room(ADD_CANVAS_GRADIENT))
    expect(REMOVE_GRADIENT_AGAIN.length).toBeLessThanOrEqual(room(REMOVE_CANVAS_GRADIENT))
    for (const look of [LOOK_NAMES.dark, LOOK_NAMES.neon]) expect(waitsFor(look).length, look).toBeLessThanOrEqual(room(REMOVE_CANVAS_GRADIENT))
  })

  it('inside the diagram of a shape the press writes the settings of the drawing, and the drawing saved and opened again runs', () => {
    resetApp(harbour())
    useDoc.getState().createSubDiagram('shed')
    expect(useDoc.getState().enterDiagram('shed')).toBe(true)
    expect(isInsideSubDiagram(doc())).toBe(true)
    press()
    expect(canvasRun(settings())).toBeDefined()
    const opened = parseDocument(JSON.parse(serializeDocument(doc())))
    expect(canvasRun(opened.doc.settings)).toMatchObject({ stops: [{ color: SAND.toLowerCase() }, { color: fillRunShade(SAND) }] })
    expect(opened.doc.settings.backgroundFrom).toBe(SAND)
  })
})
