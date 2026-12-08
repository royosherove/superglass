// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registryLookup, resolveMenu } from '../../ui/chrome/menuModel'
import type { MenuRow } from '../../ui/chrome/menuModel'
import { menusFor } from '../../ui/chrome/menuSpec'
import { SHAPES_SHOW } from '../../ui/factory/shellWords'
import { doors } from '../doors'
import type { Place, Task, Tutorial } from '../types'
import { wordsAsText } from '../words'
import { registerEveryCommand, taskOf } from './shared/tableTesting'

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({ startNewDocument: vi.fn(), openFromFile: vi.fn(async () => {}), saveToFile: vi.fn() }))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false) }))

/*
 * Where the tasks point, as a rule for every lesson: a task whose sentence names
 * a menu points at that menu, and names the menu and every row on the way to its command by the words on them, as
 * the app builds that menu; a part of the window is the point only of a task that is done all over it; and each
 * task that was given something to press points at it. What a point finds on the page is
 * ../../ui/tutorials/places.test.tsx; what every lesson's table holds, ../doors.test.ts.
 */

const lessons = new Map<string, Tutorial>()

beforeAll(async () => {
  registerEveryCommand()
  for (const door of doors()) if (door.load) lessons.set(door.id, await door.load())
})

const lesson = (id: string): Tutorial => {
  const found = lessons.get(id)
  if (!found) throw new Error(`No lesson ${id}`)
  return found
}
const everyTask = (): Array<{ at: string; lesson: Tutorial; task: Task }> => [...lessons.values()].flatMap((one) => one.tasks.map((task) => ({ at: `${one.id}.${task.id}`, lesson: one, task })))
const pointOf = (at: string): Place => {
  const [id, task] = at.split('.')
  return taskOf(lesson(id), task).point
}

/** The words on the rows that lead to a command in a menu as the app builds it, the row that runs it last; null where the menu has no such row. */
function wayTo(rows: readonly MenuRow[], command: string): string[] | null {
  for (const row of rows) {
    if (row.type === 'command' && row.id === command) return [row.title]
    if (row.type !== 'submenu') continue
    const inside = wayTo(row.rows, command)
    if (inside) return [row.title, ...inside]
  }
  return null
}

describe('every lesson', () => {
  it('points at the menu wherever a sentence names a menu, and names the menu wherever it points at one', () => {
    const naming = everyTask().filter(({ task }) => /\bmenu\b/i.test(task.say))
    const pointing = everyTask().filter(({ task }) => 'menu' in task.point)

    expect(naming.map(({ at }) => at)).toEqual(pointing.map(({ at }) => at))
    expect(pointing.length).toBeGreaterThan(0)
  })

  it('names the menu, and every row on the way to the command, by the words on them', () => {
    for (const { at, lesson: one, task } of everyTask()) {
      if (!('menu' in task.point)) continue
      const { menu, row } = task.point
      const spec = menusFor(one.app).find((bar) => bar.id === menu)
      const way = wayTo(resolveMenu(spec?.entries ?? [], { lookup: registryLookup, doc: one.drawing(), viewMode: '2d' }), row)
      const said = wordsAsText(task.say)

      expect(way, `${at}: the menu ${menu} has a row for ${row}`).not.toBeNull()
      for (const words of [spec?.label ?? '', ...(way ?? [])]) expect(said, at).toContain(words)
    }
  })

  it('points at a part of the window only where the task is done all over that part', () => {
    const parts = everyTask().filter(({ task }) => 'region' in task.point)

    // Dropping a shape anywhere on the stage, and the rows under the drawing in Observe, each of which is pressed.
    expect(parts.map(({ at, task }) => [at, task.point])).toEqual([
      ['drawing.drop', { region: 'stage' }],
      ['observe.follow', { region: 'dock' }],
    ])
  })
})

describe('the tasks that were given something to press', () => {
  it('“First steps”, undo: the Edit menu, by the words on it', () => {
    expect([taskOf(lesson('firstSteps'), 'undo').say, pointOf('firstSteps.undo')]).toEqual(['Everything can be taken back: press {edit.undo}, or choose Undo in the Edit menu.', { menu: 'edit', row: 'edit.undo' }])
  })

  it('a row of a menu, where the sentence named a key alone, or the list of commands', () => {
    expect(
      ['firstSteps.join', 'drawing.join', 'drawing.lift', 'drawing.lines', 'drawing.line', 'story.add', 'simulate.make', 'simulate.undo', 'bottleneck.next', 'layers.lift', 'layers.peek'].map(pointOf),
    ).toEqual([
      { menu: 'insert', row: 'insert.connected.east' },
      { menu: 'insert', row: 'insert.connector' },
      { menu: 'layers', row: 'layer.sendUp' },
      { menu: 'edit', row: 'select.connectors' },
      { menu: 'edit', row: 'style.cycleRouting' },
      { menu: 'factory', row: 'story.wayOn.first' },
      { menu: 'factory', row: 'simulate.whatIf.adopt' },
      { menu: 'edit', row: 'edit.undo' },
      { menu: 'factory', row: 'bottleneck.play.next' },
      { menu: 'layers', row: 'layer.sendUp' },
      { menu: 'layers', row: 'layer.cut' },
    ])
  })

  it('the button on the view’s card that steps to the next what-if, where the ring went through the Factory menu and its submenu for want of a mark on it', () => {
    expect(['simulate.whatIf', 'simulate.other'].map(pointOf)).toEqual([{ command: 'simulate.whatIf.next' }, { command: 'simulate.whatIf.next' }])
    expect(taskOf(lesson('simulate'), 'whatIf').say).toBe('Press {simulate.whatIf.next}, or the button “{title:simulate.whatIf.next}” on the view’s card.')
  })

  it('its own button or list, where the ring stood round a whole part of the window, the view’s card or the legend', () => {
    expect(['drawing.layer', 'layers.add', 'layers.down', 'factory.next', 'factory.fix', 'observe.load', 'observe.lens', 'bottleneck.try', 'bottleneck.keep', 'bottleneck.signs'].map(pointOf)).toEqual([
      { place: 'side.addLayer' },
      { place: 'side.addLayer' },
      { place: 'side.layerBelow' },
      { place: 'dock.thing' },
      { place: 'dock.fix' },
      { place: 'side.reading' },
      { place: 'legend.lens' },
      { command: 'bottleneck.try' },
      { command: 'bottleneck.keep' },
      { place: 'legend.waits' },
    ])
  })

  it('says the button the ring is round, where a sentence named a key alone and a press on the ringed button does the task', () => {
    expect(taskOf(lesson('firstSteps'), 'zoom').say).toBe('Zoom in: press {view.zoomIn} or the button “{title:view.zoomIn}”, or scroll.')
    expect(taskOf(lesson('scenarios'), 'again').say).toBe('Press {run.toggle} again, or the ringed Play button.')
    expect(taskOf(lesson('bottleneck'), 'try').say).toBe('Press {bottleneck.try}, or the button “{title:bottleneck.try}” under the drawing.')
    expect(taskOf(lesson('bottleneck'), 'keep').say).toBe('Press the button “{title:bottleneck.keep}” under the drawing, or find it with {help.palette}.')
    expect(taskOf(lesson('bottleneck'), 'signs').say).toBe('Press {factory.waits} twice, or the eye in the legend twice.')
    expect(taskOf(lesson('observe'), 'lens').say).toBe(`Press {factory.lens.next}, or the button “${SHAPES_SHOW}: …” in the legend, and choose another row.`)
  })

  it('says “the ringed button”, “the ringed tab” or “the ringed shape” for a name only in the fifth view’s first two tasks, which name neither the view nor the shape before the bottleneck is shown', () => {
    const onlyRinged = [...lessons.values()].flatMap((one) => one.tasks.filter((task) => /the ringed (button|tab|shape)/.test(task.say)).map((task) => `${one.id}/${task.id}`))

    expect(onlyRinged).toEqual(['bottleneck/open', 'bottleneck/go'])
  })
})
