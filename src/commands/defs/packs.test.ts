// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById, layCopiedConcepts } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { FIRST_ROWS } from '../palette/firstRows'
import { ROWS_AT_ONCE } from '../palette/layout'
import type { PaletteItem } from '../palette/model'
import { shapesNamed } from '../palette/named'
import { runRow } from '../palette/pickLands'
import { readsWhatIsMeant } from '../palette/order'
import { landAtPull } from '../palette/pullLands'
import { enter, offered } from '../palette/tableStates'
import { listed, underTheFold } from '../palette/testkit'
import { getCommand, installHotkeys, runCommand } from '../registry'
import { registerEveryCommand } from './everyCommand'
import { commandMeta } from '../meta'
import { conceptAdded } from './insert'
import { layCopiedShapeCommands } from './packs'
import type { CopiedShape } from './packs'
import { connectorsFrom, doc, node, resetApp, select, ui } from './testkit'

/*
 * The commands of a copied pack's shapes on the real registry: every command of the app and of the five views,
 * with a pack that calls its shapes as the app calls its own.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

const concept = (file: string, name: string, more: Partial<ConceptSpec> = {}): ConceptSpec => ({ id: `x-hello.${file}`, name: `${name} · Hello pack`, label: name, group: 'Agents', kind: 'hexagon', hint: `A ${name.toLowerCase()} of a pack`, ...more })

/** A pack whose shapes take the names people type most: the app has a shape of each. */
const NAMESAKES: CopiedShape[] = ['Queue', 'Agent', 'Database', 'Person', 'Gateway', 'Model', 'Tool', 'Inbox', 'Memory', 'Trigger'].map((name) => ({ concept: concept(name.toLowerCase(), name) }))
const ROUTER: CopiedShape = { concept: concept('router', 'Router', { style: { fill: '#2f7de1' }, size: { width: 120, depth: 90, height: 24 }, words: 'dispatcher switchboard' }) }
const PICTURED: CopiedShape = { concept: concept('crate', 'Crate', { size: { width: 110, depth: 80, height: 40 } }), artSvg: '<svg>rebuilt</svg>' }

function lay(shapes: readonly CopiedShape[]): void {
  layCopiedConcepts(shapes.map((shape) => shape.concept))
  layCopiedShapeCommands(shapes)
}

afterEach(() => lay([]))

const isCopied = (row: PaletteItem): boolean => conceptAdded(row.command.id)?.startsWith('x-') === true
const ids = (rows: readonly PaletteItem[]): string[] => rows.map((row) => `${row.command.id}${row.enabled ? '' : ' (greyed)'}`)

describe('the command of a copied pack\'s shape', () => {
  it('is there while the shape is laid, under the id of a command that adds a concept, and gone with it', () => {
    lay([ROUTER])
    const command = getCommand('insert.concept.x-hello.router')
    expect(command?.title).toBe('Router · Hello pack')
    expect(conceptAdded(command!.id)).toBe('x-hello.router')
    lay([])
    expect(getCommand('insert.concept.x-hello.router')).toBeUndefined()
    expect(conceptById('x-hello.router')).toBeUndefined()
  })

  it('arms the shape for a press on the drawing: its concept, and with a picture of its own the shape whole', () => {
    enter('B0')
    lay([ROUTER, PICTURED])
    expect(runCommand('insert.concept.x-hello.router')).toBe(true)
    expect(useUI.getState()).toMatchObject({ tool: 'place', placing: { concept: 'x-hello.router' } })
    expect(runCommand('insert.concept.x-hello.crate')).toBe(true)
    expect(useUI.getState().placing).toEqual({ own: { concept: 'x-hello.crate', artSvg: '<svg>rebuilt</svg>', size: { width: 110, depth: 80, height: 40 } } })
  })
})

describe('a copied pack\'s shapes in the list of commands', () => {
  it('stand behind the list\'s own rows, by their own name, their pack\'s and the words of their file', () => {
    enter('B0')
    lay([ROUTER])
    for (const typed of ['router', 'hello pack', 'switchboard']) {
      const rows = listed(offered(), typed)
      expect(rows.at(-1), typed).toMatchObject({ command: { id: 'insert.concept.x-hello.router', title: 'Router · Hello pack' }, whose: 'Copied pack', hint: 'A router of a pack', swatch: '#2f7de1' })
      expect(rows.filter(isCopied), typed).toHaveLength(1)
    }
  })

  it('stand among the rows the list shows at once where their whole name is typed, in the last place, though more shapes of the app hold the word than the list shows: "table"', () => {
    enter('B0')
    lay([{ concept: concept('table', 'Table') }])
    expect(listed(offered(), 'table', [], true).filter((row) => !isCopied(row)).length).toBeGreaterThan(ROWS_AT_ONCE)
    expect(underTheFold(offered(), 'insert.concept.x-hello.table', ['table', 'Table'])).toEqual([])
    expect(listed(offered(), 'table', [], true)[ROWS_AT_ONCE - 1].command.id).toBe('insert.concept.x-hello.table')
  })

  it('are no row while nothing is typed: the list opens as it does without a pack', () => {
    enter('B0')
    const before = ids(listed(offered(), ''))
    lay([ROUTER, ...NAMESAKES])
    expect(ids(listed(offered(), ''))).toEqual(before)
  })

  it('are eight rows at the most, the best match first', () => {
    enter('B0')
    lay(Array.from({ length: 30 }, (_, index) => ({ concept: concept(`part-${index}`, index === 20 ? 'Part' : `Part ${index}`) })))
    const copied = listed(offered(), 'part').filter(isCopied)
    expect(copied).toHaveLength(8)
    expect(copied[0].command.title).toBe('Part · Hello pack')
  })

  it('turn no row of the table of first rows: with a pack that names "Queue" and "Agent" every typing leads with the row it led with and lists the rows it listed, the shapes typed by their whole name in their order and the others in theirs; the pack\'s shapes stand after them, but for one typed by its whole name', () => {
    // Every typing of the table that holds a word of the pack's names, and every seventh of the others: the list is long.
    const names = NAMESAKES.map((shape) => shape.concept.label.toLowerCase())
    const typings = [...new Map(FIRST_ROWS.map((row) => [`${row.state} ${row.typed} ${(row.usedLast ?? []).join(' ')}`, row])).values()].filter(
      (row, at) => at % 7 === 0 || names.some((name) => row.typed.toLowerCase().includes(name)),
    )
    expect(typings.length).toBeGreaterThan(150)
    const turned: string[] = []
    for (const state of new Set(typings.map((row) => row.state))) {
      const rows = typings.filter((row) => row.state === state)
      enter(state)
      const before = rows.map((row) => listed(offered(), row.typed, row.usedLast))
      lay(NAMESAKES)
      rows.forEach((row, at) => {
        const after = listed(offered(), row.typed, row.usedLast)
        const named = shapesNamed(offered(), row.typed)
        const isNamed = (one: PaletteItem): boolean => named.has(one.command)
        const own = after.filter((one) => !isCopied(one))
        // A shape typed by its whole name may pass a row to stand where the list shows it at once (../palette/named.ts): the named and the others each keep their order.
        const inOrder = (which: (one: PaletteItem) => boolean): boolean => ids(own.filter(which)).join('\n') === ids(before[at].filter(which)).join('\n')
        // In the classic UI's Basic a shape that only an everyday word finds stands under every row that holds the word, a pack's too.
        const holds = (one: PaletteItem): boolean => readsWhatIsMeant() || one.also === undefined
        const behind = after.filter((one) => holds(one) && !(isCopied(one) && isNamed(one))).slice(own.filter(holds).length)
        // The first row is the one it was; where the typing found no row of the list's own, it finds none now.
        const leadsAsBefore = before[at].length === 0 ? own.length === 0 : after[0].command === before[at][0].command
        const stands = after.filter(isCopied).length <= 8 && behind.every(isCopied) && leadsAsBefore && inOrder(isNamed) && inOrder((one) => !isNamed(one))
        if (!stands) turned.push(`${state}: ${row.typed}`)
      })
      lay([])
    }
    expect(turned).toEqual([])
  }, 240_000)
})

describe('a copied shape that owes its picture, picked in the list', () => {
  /** A picture as the importer writes one: artwork that a shape can be made of. */
  const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect data-role="body" x="10" y="40" width="80" height="55" fill="#2f7de1"/></svg>'

  /** A shape that owes its picture: its door reads when the case lets it, and counts how often it was asked. */
  function owing(file: string, name: string) {
    const shape: CopiedShape = { concept: concept(file, name) }
    const door = { asked: 0, read: (): void => undefined }
    shape.owed = () => {
      door.asked += 1
      return new Promise<void>((done) => {
        door.read = () => {
          shape.artSvg = PICTURE
          delete shape.owed
          done()
        }
      })
    }
    return { shape, door }
  }

  function rowOf(file: string): PaletteItem {
    const found = listed(offered(), `${file} hello pack`).find((row) => row.command.id === `insert.concept.x-hello.${file}`)
    if (!found) throw new Error(`"${file} hello pack" does not list the pack's shape`)
    return found
  }

  /** What waits for a promise that has ended runs before this ends. */
  const turn = (): Promise<void> => new Promise((done) => setTimeout(done))
  const shapes = (): number => Object.keys(doc().nodes).length

  it('lands once its picture is read, as the app\'s own shape lands at once: at the selected shape\'s right, connected from it, its name open, with its own picture, in one undo step', async () => {
    resetApp()
    const router = owing('router', 'Router')
    lay([router.shape])
    select(['c'])
    const before = { shapes: shapes(), steps: useDoc.getState().past.length }
    runRow(rowOf('router'), { connected: true })
    await turn()
    // While the picture is read nothing lands and nothing is in the hand.
    expect({ shapes: shapes(), tool: ui().tool, asked: router.door.asked }).toEqual({ shapes: before.shapes, tool: 'select', asked: 1 })
    router.door.read()
    await turn()
    const [added] = ui().selection.nodeIds
    expect(node(added)).toMatchObject({ concept: 'x-hello.router', kind: 'art', artSvg: PICTURE })
    expect(connectorsFrom('c', added)).toHaveLength(1)
    expect(node(added).position.x).toBeGreaterThan(node('c').position.x)
    expect({ shapes: shapes(), steps: useDoc.getState().past.length, tool: ui().tool, editing: ui().editing }).toEqual({ shapes: before.shapes + 1, steps: before.steps + 1, tool: 'select', editing: { type: 'node', id: added } })

    // A second pick reads nothing, and lands in the same breath.
    select(['c'])
    runRow(rowOf('router'), { connected: true })
    expect({ shapes: shapes(), asked: router.door.asked }).toEqual({ shapes: before.shapes + 2, asked: 1 })
  })

  it('with the connection taken off is in the hand once its picture is read, and the selected shape is let go', async () => {
    resetApp()
    const router = owing('router', 'Router')
    lay([router.shape])
    select(['c'])
    const before = shapes()
    runRow(rowOf('router'), { connected: false })
    await turn()
    router.door.read()
    await turn()
    expect({ shapes: shapes(), selected: ui().selection.nodeIds, tool: ui().tool, placing: ui().placing }).toEqual({ shapes: before, selected: [], tool: 'place', placing: { own: { concept: 'x-hello.router', artSvg: PICTURE, size: undefined } } })
  })

  it('in Basic too lands once its picture is read: at the selected shape\'s right, connected from it, its name open, with its own picture', async () => {
    resetApp()
    useUI.setState({ appMode: 'basic' })
    const router = owing('router', 'Router')
    lay([router.shape])
    select(['c'])
    const before = shapes()
    runRow(rowOf('router'), { connected: true })
    await turn()
    router.door.read()
    await turn()
    const [added] = ui().selection.nodeIds
    expect(node(added)).toMatchObject({ concept: 'x-hello.router', kind: 'art', artSvg: PICTURE })
    expect(connectorsFrom('c', added)).toHaveLength(1)
    expect(node(added).position.x).toBeGreaterThan(node('c').position.x)
    expect({ shapes: shapes(), tool: ui().tool, editing: ui().editing }).toEqual({ shapes: before + 1, tool: 'select', editing: { type: 'node', id: added } })
  })

  it('with no shape selected, and in Basic with one and the connection taken off, is in the hand once its picture is read: the next press lays it', async () => {
    for (const basic of [false, true]) {
      resetApp()
      const router = owing('router', 'Router')
      lay([router.shape])
      if (basic) {
        useUI.setState({ appMode: 'basic' })
        select(['c'])
      }
      const before = shapes()
      runRow(rowOf('router'), { connected: !basic })
      await turn()
      router.door.read()
      await turn()
      expect({ shapes: shapes(), tool: ui().tool, placing: ui().placing }, basic ? 'in Basic' : 'nothing selected').toMatchObject({ shapes: before, tool: 'place', placing: { own: { concept: 'x-hello.router' } } })
    }
  })

  it('picked in the list that a pulled connector opens, lands once its picture is read: where the connector was let go, joined by it, with its own picture', async () => {
    resetApp()
    const router = owing('router', 'Router')
    lay([router.shape])
    const before = shapes()
    const pulledTo = (z: number) => ({ sourceId: 'c', side: 's' as const, at: { x: node('c').position.x, z: node('c').position.z + z }, page: { x: 500, y: 400 }, from: { x: 500, y: 300 } })
    landAtPull(rowOf('router'), pulledTo(240))
    await turn()
    expect({ shapes: shapes(), asked: router.door.asked }).toEqual({ shapes: before, asked: 1 })
    router.door.read()
    await turn()
    const added = Object.values(doc().nodes).find((one) => one.concept === 'x-hello.router')
    expect(added).toMatchObject({ artSvg: PICTURE })
    expect(connectorsFrom('c', added!.id)).toHaveLength(1)

    // Picked at a second pull, it reads nothing and lands with the same picture.
    landAtPull(rowOf('router'), pulledTo(480))
    await turn()
    const routers = Object.values(doc().nodes).filter((one) => one.concept === 'x-hello.router')
    expect({ shapes: shapes(), asked: router.door.asked, pictures: routers.map((one) => one.artSvg) }).toEqual({ shapes: before + 2, asked: 1, pictures: [PICTURE, PICTURE] })
  })

  it('in the hand with its picture, is dropped by Enter as a press on the drawing lays it: the shape of its file with its own picture', () => {
    resetApp()
    lay([{ concept: concept('router', 'Router'), artSvg: PICTURE }])
    const before = shapes()
    runRow(rowOf('router'), { connected: true })
    expect({ shapes: shapes(), tool: ui().tool }).toEqual({ shapes: before, tool: 'place' })
    expect(runCommand('edit.drop')).toBe(true)
    const [added] = ui().selection.nodeIds
    expect(node(added)).toMatchObject({ concept: 'x-hello.router', kind: 'art', label: 'Router', artSvg: PICTURE })
    expect(shapes()).toBe(before + 1)
  })

  /** The drawing, the hand and what is open, as a key or a press could change them. */
  const state = () => ({ drawing: JSON.stringify(doc()), tool: ui().tool, placing: ui().placing, dialog: ui().dialog, selected: ui().selection.nodeIds, chat: getCommand('agent.chat')?.checked?.() })

  it.each([
    ['Backspace', 'Backspace'],
    ['r', 'KeyR'],
    ['l', 'KeyL'],
    ['Enter', 'Enter'],
    ['j', 'KeyJ'],
  ])('takes no key while its picture is read: %s changes nothing of the drawing and opens nothing, and the shape lands as it was picked', async (key, code) => {
    resetApp()
    const router = owing('router', 'Router')
    lay([router.shape])
    select(['c'])
    const stop = installHotkeys(window)
    try {
      runRow(rowOf('router'), { connected: true })
      await turn()
      const was = state()
      const pressed = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true })
      document.body.dispatchEvent(pressed)
      await turn()
      const now = state()
      router.door.read()
      await turn()
      expect(now).toEqual(was)
      // The key is spent on the pick: it reaches no field either.
      expect(pressed.defaultPrevented).toBe(true)
      const [added] = ui().selection.nodeIds
      expect(node(added)).toMatchObject({ concept: 'x-hello.router', artSvg: PICTURE })
      expect(connectorsFrom('c', added)).toHaveLength(1)
    } finally {
      stop()
    }
  })

  it('lets a key pressed with Cmd or Ctrl through while its picture is read: the browser and the app keep their own chords', async () => {
    resetApp()
    const router = owing('router', 'Router')
    lay([router.shape])
    runRow(rowOf('router'), { connected: true })
    await turn()
    const chord = new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', metaKey: true, bubbles: true, cancelable: true })
    const heard = vi.fn()
    document.body.addEventListener('keydown', heard, { once: true })
    document.body.dispatchEvent(chord)
    expect([heard.mock.calls.length, chord.defaultPrevented]).toEqual([1, false])
    router.door.read()
    await turn()
    expect(ui().placing).toMatchObject({ own: { concept: 'x-hello.router' } })
  })

  it('lets no command take another shape in the hand while its picture is read, and every command runs again once it is', async () => {
    resetApp()
    const router = owing('router', 'Router')
    lay([router.shape])
    runRow(rowOf('router'), { connected: true })
    await turn()
    expect(runCommand('insert.concept.database')).toBe(false)
    router.door.read()
    await turn()
    expect(ui().placing).toMatchObject({ own: { concept: 'x-hello.router' } })
    expect(runCommand('insert.concept.database')).toBe(true)
  })

  it('comes into the hand, joined to nothing, where another shape than the one the list named is selected once its picture is read', async () => {
    resetApp()
    const router = owing('router', 'Router')
    lay([router.shape])
    select(['c'])
    const before = { shapes: shapes(), connectors: Object.keys(doc().edges).length }
    runRow(rowOf('router'), { connected: true })
    await turn()
    select(['a'])
    router.door.read()
    await turn()
    expect({ shapes: shapes(), connectors: Object.keys(doc().edges).length, selected: ui().selection.nodeIds, tool: ui().tool }).toEqual({ ...before, selected: ['a'], tool: 'place' })
    expect(ui().placing).toMatchObject({ own: { concept: 'x-hello.router', artSvg: PICTURE } })
  })

  it.each([
    ['Escape', (): boolean => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))],
    ['a press on the page', (): boolean => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))],
  ])('is called off by %s while its picture is read: nothing comes into the hand, nothing lands, and the drawing takes commands again', async (_, act) => {
    resetApp()
    const router = owing('router', 'Router')
    lay([router.shape])
    select(['c'])
    const before = shapes()
    runRow(rowOf('router'), { connected: true })
    await turn()
    act()
    await turn()
    expect(runCommand('insert.concept.database')).toBe(true)
    useUI.getState().setTool('select')
    router.door.read()
    await turn()
    expect({ shapes: shapes(), tool: ui().tool, placing: ui().placing }).toEqual({ shapes: before, tool: 'select', placing: null })
  })

  it('picked in the list that a pulled connector opens and called off by Escape while its picture is read, lands nothing', async () => {
    resetApp()
    const router = owing('router', 'Router')
    lay([router.shape])
    const before = shapes()
    landAtPull(rowOf('router'), { sourceId: 'c', side: 's', at: { x: node('c').position.x, z: node('c').position.z + 240 }, page: { x: 500, y: 400 }, from: { x: 500, y: 300 } })
    await turn()
    expect(runCommand('insert.concept.database')).toBe(false)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
    await turn()
    router.door.read()
    await turn()
    expect(shapes()).toBe(before)
  })
})

describe('a copied shape whose pack went', () => {
  it('leaves nothing of its hint and its colour behind', () => {
    layCopiedShapeCommands([{ concept: concept('router', 'Router', { style: { fill: '#2f7de1' } }) }])
    expect(commandMeta('insert.concept.x-hello.router')?.swatch).toBe('#2f7de1')
    layCopiedShapeCommands([])
    expect(commandMeta('insert.concept.x-hello.router')).toBeUndefined()
  })
})
