// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { HOME_LOOP_COLORS, homeLoopsOf } from '../../model/homeLoop'
import { docAsOf } from '../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { chooseShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { homeLoopRefusalSays } from '../../ui/chrome/hints'
import { commandHint, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, installHotkeys, isEnabled, runCommand } from '../registry'
import { archedTrip, standAsArch, USUAL_ARCH } from '../../scene/homeLoops/arched'
import { ADD_HOME_LOOP, addHomeLoopBetween, HIDE_LOOP_PART, LOOP_TEXT, sayLoopRoom } from './homeLoop'
import { HIDE_TITLE, HINT_ONE, HINT_TWO, NO_END, OTHER_IS_HIDDEN, PICK_LOOP_FIRST, SELECT_FIRST, TEXT_FIELD, TEXT_TITLE, TITLE } from './homeLoopWords'
import { registerAllCommands } from './index'
import { doc, LONG_NAME, press, resetApp, select, toasts, ui } from './testkit'

/** "Add a loop" on the commands' small document: Client (a), Route (b) and Store (c) in a row, Cache (m) on the layer above. */

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
})

const loops = () => homeLoopsOf(doc()).map(({ home, end }) => `${home}>${end}`)
const steps = () => useDoc.getState().past.length
const enabled = () => isEnabled(getCommand(ADD_HOME_LOOP)!)
const why = () => commandUnavailable(ADD_HOME_LOOP)
const add = () => runCommand(ADD_HOME_LOOP)
/** The commands that the list shows for what is typed, by their ids, the one that leads first. */
const listed = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
/** Adds a zone to the testing drawing, on its base layer: south of Route and clear of every shape. */
const withZone = (): void => void useDoc.getState().addNode({ id: 'z', layerId: 'base', kind: 'zone', x: 240, z: 320, label: 'Edge' })

describe('"Add a loop" in the list of commands', () => {
  it('with two shapes selected the loop runs from the first selected to the second', () => {
    select(['c', 'a'])
    expect(enabled()).toBe(true)
    expect(commandHint(ADD_HOME_LOOP)).toBe(HINT_TWO)
    const before = steps()
    add()
    expect(loops()).toEqual(['c>a'])
    expect(steps()).toBe(before + 1)
    expect(ui().dialog).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('with one shape selected the command opens the list of shapes, and nothing is made until one is chosen', () => {
    select(['a'])
    expect(enabled()).toBe(true)
    expect(commandHint(ADD_HOME_LOOP)).toBe(HINT_ONE)
    const before = steps()
    add()
    expect(ui().dialog).toBe('loopTo')
    expect(loops()).toEqual([])
    expect(steps()).toBe(before)
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('greyed with nothing, three shapes or a connector selected, with no other shape to choose and while presenting, each with its reason', () => {
    const greyed = (nodeIds: string[], edgeIds: string[] = []): string | undefined => {
      select(nodeIds, edgeIds)
      expect(enabled()).toBe(false)
      expect(add()).toBe(false)
      return why()
    }
    expect(greyed([])).toBe(SELECT_FIRST)
    expect(greyed(['a', 'b', 'c'])).toBe(SELECT_FIRST)
    expect(greyed([], ['ab'])).toBe(SELECT_FIRST)
    expect(greyed(['a'], ['ab'])).toBe(SELECT_FIRST)

    // A loop runs from Client to every other shape that the keyboard reaches. Cache lies over Client on the layer
    // above: the two get their loop all the same.
    for (const end of ['b', 'c', 'm']) addHomeLoopBetween('a', end)
    expect(loops()).toEqual(['a>b', 'a>c', 'a>m'])
    expect(greyed(['a'])).toBe(NO_END)
    // The other way is another loop: from Route there is still Client to go to.
    select(['b'])
    expect(enabled()).toBe(true)

    select(['a', 'b'])
    expect(enabled()).toBe(true)
    useUI.setState({ presenting: true })
    expect(enabled()).toBe(false)
    expect(why()).toMatch(/^Stop presenting( \(.+\))? first$/)
    expect(loops()).toEqual(['a>b', 'a>c', 'a>m'])
  })

  it('takes a zone: with a shape and a zone selected the loop runs from the first selected to the second, and with a zone alone the list of shapes opens', () => {
    withZone()
    select(['a', 'z'])
    expect(enabled()).toBe(true)
    add()
    select(['z', 'b'])
    add()
    expect(loops()).toEqual(['a>z', 'z>b'])
    expect(toasts()).toEqual([])
    select(['z'])
    expect(enabled()).toBe(true)
    add()
    expect(ui().dialog).toBe('loopTo')
  })

  it('between a zone and a shape that stands in it no loop is made, and one message says why', () => {
    withZone()
    useDoc.getState().addNode({ id: 'in', layerId: 'base', x: 240, z: 320, label: 'Review' })
    const before = steps()
    for (const pair of [['z', 'in'], ['in', 'z']]) {
      select(pair)
      expect(enabled()).toBe(true)
      add()
    }
    expect(loops()).toEqual([])
    expect(steps()).toBe(before)
    expect(toasts()).toEqual([homeLoopRefusalSays('inside', 'Edge', 'Review'), homeLoopRefusalSays('inside', 'Review', 'Edge')])
  })

  it('a refused loop names the two shapes as the stage draws them: by the phase that is shown, and by the step that is told', () => {
    withZone()
    useDoc.getState().addNode({ id: 'in', layerId: 'base', x: 240, z: 320, label: 'Review' })
    useDoc.getState().apply((d) => {
      d.phases = [{ id: 'p1', name: 'First' }, { id: 'p2', name: 'Later' }]
      d.nodes.in.later = [{ from: 'p2', label: 'Second look' }]
      d.nodes.b.later = [{ from: 'p2', label: 'Night route' }]
      d.nodes.b.locked = true
    })
    const refuse = (): string[] => {
      useUI.setState({ toasts: [] })
      expect(addHomeLoopBetween('z', 'in')).toBe(false)
      sayLoopRoom({ why: 'locked', shape: 'b' })
      return toasts()
    }
    const told = (review: string, route: string): string[] => [homeLoopRefusalSays('inside', 'Edge', review), `"${route}" is locked and stays under the loop.`]
    const before = doc()
    expect(refuse()).toEqual(told('Review', 'Route'))
    ui().showPhase('p2')
    expect(refuse()).toEqual(told('Second look', 'Night route'))
    wearOnStage(new Map([['b', { label: 'Route at noon' }]]))
    expect(refuse()).toEqual(told('Second look', 'Route at noon'))
    ui().showPhase('p1')
    wearOnStage(NOTHING_WORN)
    expect(refuse()).toEqual(told('Review', 'Route'))
    expect(doc()).toBe(before)
  })

  it('is greyed where a selected shape is out of the keyboard’s reach: its loop could not be picked', () => {
    useDoc.getState().updateLayer('mid', { locked: true })
    useUI.setState({ selection: { nodeIds: ['a', 'm'], edgeIds: [] } })
    expect(enabled()).toBe(false)
    expect(why()).toBe(SELECT_FIRST)
  })
})

describe('the loop that "Add a loop" makes', () => {
  it('the loop that is made is picked, the selection is let go and the tool is Select', () => {
    select(['a', 'b'])
    ui().setTool('connect')
    add()
    const [made] = homeLoopsOf(doc())
    expect(ui().pickedHomeLoopId).toBe(made.id)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(ui().tool).toBe('select')
  })

  it('a new loop wears the next colour at its home', () => {
    useDoc.getState().addNode({ id: 's', layerId: 'base', label: 'South', x: 0, z: 300 })
    for (const end of ['b', 'c', 's']) addHomeLoopBetween('a', end)
    expect(homeLoopsOf(doc()).map((loop) => loop.color)).toEqual(HOME_LOOP_COLORS.slice(0, 3))
  })

  it('one Undo takes the loop away and nothing is picked; Redo brings it back, not picked', () => {
    select(['a', 'b'])
    add()
    useDoc.getState().undo()
    expect(loops()).toEqual([])
    expect(ui().pickedHomeLoopId).toBeNull()
    useDoc.getState().redo()
    expect(loops()).toEqual(['a>b'])
    expect(ui().pickedHomeLoopId).toBeNull()
  })

  it('a second loop from the same home to the same end is not made, and a sentence names both shapes', () => {
    addHomeLoopBetween('a', 'b')
    const before = steps()
    select(['a', 'b'])
    add()
    expect(loops()).toEqual(['a>b'])
    expect(steps()).toBe(before)
    expect(toasts()).toEqual(['There is already a loop from "Client" to "Route".'])
    // Nothing is picked anew and the selection stays.
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    // The other way is another loop.
    select(['b', 'a'])
    add()
    expect(loops()).toEqual(['a>b', 'b>a'])
  })

  it('in a full diagram nothing is made, and a sentence says so', () => {
    const full = Object.fromEntries(Array.from({ length: LIMITS.loops }, (_, at) => [`h${at}`, { id: `h${at}`, home: 'b', end: 'c', color: '#41e0ff' }]))
    resetApp({ ...doc(), loops: full } as ReturnType<typeof doc>)
    select(['a', 'b'])
    const before = steps()
    add()
    expect(homeLoopsOf(doc())).toHaveLength(LIMITS.loops)
    expect(steps()).toBe(before)
    expect(toasts()).toEqual(['No more loops fit: a diagram keeps 2,000 and a document 20,000.'])
    expect(toasts()).toEqual([homeLoopRefusalSays('full', 'Client', 'Route')])
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
  })

  it('says a shape as the status line says it: without a name “a shape”, a long name cut at 24 letters', () => {
    expect(homeLoopRefusalSays('taken', '', '  ')).toBe('There is already a loop from a shape to a shape.')
    expect(homeLoopRefusalSays('taken', LONG_NAME, 'Route')).toBe(`There is already a loop from "${'L'.repeat(23)}…" to "Route".`)
  })

  it('a loop that would overlap another is not made, and a sentence says so', () => {
    // A shape five degrees beside Route as Client sees the two: a loop to each cannot both be thin enough.
    const { a, b } = doc().nodes
    const [dx, dz] = [b.position.x - a.position.x, b.position.z - a.position.z]
    const turn = (5 * Math.PI) / 180
    const beside = { x: a.position.x + dx * Math.cos(turn) - dz * Math.sin(turn), z: a.position.z + dx * Math.sin(turn) + dz * Math.cos(turn) }
    useDoc.getState().addNode({ id: 'near', layerId: 'base', label: 'Beside', ...beside })
    addHomeLoopBetween('a', 'b')
    const before = steps()
    const picked = ui().pickedHomeLoopId
    addHomeLoopBetween('a', 'near')
    expect(loops()).toEqual(['a>b'])
    expect(steps()).toBe(before)
    expect(ui().pickedHomeLoopId).toBe(picked)
    expect(toasts()).toEqual(['No room for a loop to "Beside": it would overlap another loop.'])
  })

  it('two shapes that lie on each other get no loop, and a sentence says so', () => {
    const { a } = doc().nodes
    useDoc.getState().addNode({ id: 'on', layerId: 'base', label: 'On it', x: a.position.x + 4, z: a.position.z })
    const before = steps()
    addHomeLoopBetween('a', 'on')
    expect(loops()).toEqual([])
    expect(steps()).toBe(before)
    expect(toasts()).toEqual(['No room for a loop here: the two shapes lie on each other.'])
  })

  it('“loop” typed whole leads with the command where it can run, in AI factory and in Basic, and with a shape of that name where it cannot', () => {
    const first = (): string | undefined => listed('loop')[0]
    for (const app of ['factory', 'basic'] as const) {
      ui().setAppMode(app)
      select(['a', 'b'])
      expect(first()).toBe(ADD_HOME_LOOP)
      select(['a'])
      expect(first()).toBe(ADD_HOME_LOOP)
      select([])
      expect(first()).toBe('insert.concept.agent-loop')
    }
  })

  it('is titled by its words and has one key, which is not heard in a text field or in a dialog', () => {
    const command = getCommand(ADD_HOME_LOOP)!
    expect(command.title).toBe(TITLE)
    expect(command.keys).toHaveLength(1)
    expect([command.allowInInputs ?? false, command.allowInDialogs ?? false]).toEqual([false, false])
  })
})

describe('a loop made while a later phase is in hand', () => {
  afterEach(() => useUI.getState().showPhase(null))

  it('a loop made while a later phase is in hand shows in every phase in which both its shapes are', () => {
    resetApp(phasesFixture())
    useUI.setState({ factoryView: 'phases' })
    useUI.getState().showPhase(FIXTURE_PHASES.scale)
    addHomeLoopBetween('n_build', 'n_review')
    addHomeLoopBetween('n_build', 'n_reviewer_agent')
    const shownIn = (phase: string) => homeLoopsOf(docAsOf(doc(), phase)).map((loop) => loop.end)
    expect(shownIn(FIXTURE_PHASES.today)).toEqual(['n_review'])
    expect(shownIn(FIXTURE_PHASES.pilot)).toEqual(['n_review', 'n_reviewer_agent'])
    expect(toasts()).toEqual([])
  })
})

describe('a loop between two shapes on different layers', () => {
  it('Cache lies over Client: the loop is made and picked, in one step that Undo takes back, and no sentence comes', () => {
    select(['a', 'm'])
    expect(enabled()).toBe(true)
    const before = steps()
    add()
    expect(loops()).toEqual(['a>m'])
    expect(steps()).toBe(before + 1)
    expect(ui().pickedHomeLoopId).toBe(homeLoopsOf(doc())[0].id)
    expect(ui().selection.nodeIds).toEqual([])
    expect(toasts()).toEqual([])
    useDoc.getState().undo()
    expect(loops()).toEqual([])
    expect(steps()).toBe(before)
  })

  it('the loop back at the same place would lie on the first: none is made, and a sentence says so', () => {
    addHomeLoopBetween('a', 'm')
    const before = steps()
    addHomeLoopBetween('m', 'a')
    expect(loops()).toEqual(['a>m'])
    expect(steps()).toBe(before)
    expect(toasts()).toEqual([homeLoopRefusalSays('noRoom', 'Cache', 'Client')])
  })

  it('two shapes of two layers that stand apart get their loop as any two', () => {
    select(['m', 'b'])
    add()
    expect(loops()).toEqual(['m>b'])
    expect(toasts()).toEqual([])
  })
})

describe('"Add a loop" found by the word make', () => {
  afterEach(() => chooseShell('full'))

  it.each(['make a loop', 'make loop'])('“%s” leads with the command where it can run and lists it where it cannot, in AI factory, in Basic and in the simple interface', (typed) => {
    for (const shell of ['full', 'lean'] as const) {
      chooseShell(shell)
      for (const app of ['factory', 'basic'] as const) {
        ui().setAppMode(app)
        select(['a', 'b'])
        expect(listed(typed)[0], `two shapes, ${shell}, ${app}`).toBe(ADD_HOME_LOOP)
        select(['a'])
        expect(listed(typed)[0], `one shape, ${shell}, ${app}`).toBe(ADD_HOME_LOOP)
        select([])
        expect(listed(typed), `nothing selected, ${shell}, ${app}`).toEqual([ADD_HOME_LOOP])
      }
    }
  })

  it('“make” alone lists the command and does not lead with it', () => {
    select(['a', 'b'])
    expect(listed('make')).toContain(ADD_HOME_LOOP)
    expect(listed('make')[0]).not.toBe(ADD_HOME_LOOP)
  })
})

describe('the key of "Add a loop"', () => {
  let uninstall = (): void => {}
  beforeEach(() => {
    uninstall = installHotkeys(window)
  })
  afterEach(() => uninstall())

  /** A press of the command's one chord, as the registry holds it. */
  const pressKey = (target?: EventTarget): KeyboardEvent => press(getCommand(ADD_HOME_LOOP)!.keys![0], target)

  it('with two shapes selected it lays the loop from the first selected to the second, picked, in one step of Undo', () => {
    select(['b', 'a'])
    const before = steps()
    pressKey()
    expect(loops()).toEqual(['b>a'])
    expect(steps()).toBe(before + 1)
    expect(ui().pickedHomeLoopId).not.toBeNull()
  })

  it('with one shape selected it opens the dialog that asks for the other shape, and lays nothing yet', () => {
    select(['a'])
    pressKey()
    expect(ui().dialog).toBe('loopTo')
    expect(loops()).toEqual([])
  })

  it.each<[string, () => void]>([
    ['nothing is selected', () => select([])],
    ['three shapes are selected', () => select(['a', 'b', 'c'])],
    ['a connector is selected with two shapes', () => select(['a', 'b'], [Object.keys(doc().edges)[0]])],
  ])('where %s it lays nothing, opens nothing and says nothing', (_where, arrange) => {
    arrange()
    pressKey()
    expect(loops()).toEqual([])
    expect(ui().dialog).toBeNull()
    expect(toasts()).toEqual([])
  })

  it.each(['2d', '3d'] as const)('in the %s view it lays the loop and says nothing', (view) => {
    select(['a', 'b'])
    ui().setViewMode(view)
    pressKey()
    expect(loops()).toEqual(['a>b'])
    expect(toasts()).toEqual([])
  })

  it.each(['2d', '3d'] as const)('in the %s view two shapes on one layer and two on two layers get their loop from the first selected to the second, picked, in one step of Undo, and a pair that has its loop gets none and is told so', (view) => {
    ui().setViewMode(view)
    for (const [home, end] of [
      ['b', 'a'],
      ['a', 'm'],
    ]) {
      select([home, end])
      const before = steps()
      pressKey()
      expect(loops().at(-1)).toBe(`${home}>${end}`)
      expect(steps()).toBe(before + 1)
      expect(ui().pickedHomeLoopId).toBe(homeLoopsOf(doc()).at(-1)?.id)
    }
    expect(toasts()).toEqual([])
    select(['b', 'a'])
    const before = steps()
    pressKey()
    expect(loops()).toEqual(['b>a', 'a>m'])
    expect(steps()).toBe(before)
    expect(toasts()).toEqual([homeLoopRefusalSays('taken', 'Route', 'Client')])
    expect(ui().viewMode).toBe(view)
  })

  it('pressed in a text field it lays nothing', () => {
    select(['a', 'b'])
    const field = document.body.appendChild(document.createElement('input'))
    try {
      pressKey(field)
      expect(loops()).toEqual([])
    } finally {
      field.remove()
    }
  })
})

describe('"Hide the arch of the loop" and "Hide the shadow of the loop"', () => {
  const { arch: ARCH, shadow: SHADOW } = HIDE_LOOP_PART
  const usual = archedTrip()
  afterEach(() => standAsArch(usual))
  /** The trip that the one loop of the drawing hides. */
  const hidden = () => homeLoopsOf(doc())[0].hidden
  const ticks = () => [ARCH, SHADOW].map((id) => getCommand(id)!.checked!())
  const greys = () => [ARCH, SHADOW].map((id) => (isEnabled(getCommand(id)!) ? null : commandUnavailable(id)))
  /** A loop from Client to Route, picked as the command that makes it leaves it. */
  const withLoop = () => addHomeLoopBetween('a', 'b')

  it('stand in the list of commands under these titles, each a toggle with no key of its own', () => {
    expect([ARCH, SHADOW].map((id) => getCommand(id)!.title)).toEqual(['Hide the arch of the loop', 'Hide the shadow of the loop'])
    expect([HIDE_TITLE.arch, HIDE_TITLE.shadow]).toEqual(['Hide the arch of the loop', 'Hide the shadow of the loop'])
    for (const id of [ARCH, SHADOW]) expect([getCommand(id)!.keys ?? [], typeof getCommand(id)!.checked]).toEqual([[], 'function'])
    withLoop()
    expect(listed('hide the arch')[0]).toBe(ARCH)
    expect(listed('hide the shadow')[0]).toBe(SHADOW)
  })

  it('with no loop picked both are grey and say to click a loop first; while presenting they give the reason of "Add a loop"', () => {
    expect(PICK_LOOP_FIRST).toBe('Click a loop first')
    expect(greys()).toEqual([PICK_LOOP_FIRST, PICK_LOOP_FIRST])
    expect(ticks()).toEqual([false, false])
    withLoop()
    expect(greys()).toEqual([null, null])
    useUI.setState({ presenting: true })
    select(['a'])
    expect(greys()).toEqual([commandUnavailable(ADD_HOME_LOOP), commandUnavailable(ADD_HOME_LOOP)])
    expect(greys()[0]).toMatch(/^Stop presenting/)
  })

  it('each is one step of Undo, ticks itself, greys the other with its reason, and leaves the loop picked; chosen again it shows the part', () => {
    withLoop()
    const picked = ui().pickedHomeLoopId
    const before = steps()
    runCommand(SHADOW)
    expect([steps(), ui().pickedHomeLoopId]).toEqual([before + 1, picked])
    expect(ticks()).toEqual([false, true])
    expect(greys()).toEqual(['The shadow is hidden: a loop shows at least one of the two.', null])
    expect(OTHER_IS_HIDDEN).toEqual({ arch: 'The shadow is hidden: a loop shows at least one of the two.', shadow: 'The arch is hidden: a loop shows at least one of the two.' })
    runCommand(ARCH)
    expect(steps()).toBe(before + 1)
    runCommand(SHADOW)
    expect([steps(), hidden(), ui().pickedHomeLoopId]).toEqual([before + 2, undefined, picked])
    expect(ticks()).toEqual([false, false])
    runCommand(ARCH)
    expect(ticks()).toEqual([true, false])
    expect(greys()).toEqual([null, 'The arch is hidden: a loop shows at least one of the two.'])
    useDoc.getState().undo()
    expect([hidden(), ticks()]).toEqual([undefined, [false, false]])
  })

  it('the arch is the trip that stands in the 3D view by the choice of the person, and the shadow is the other', () => {
    expect(USUAL_ARCH).toBe('wayOut')
    withLoop()
    const loop = ui().pickedHomeLoopId as string
    const cases = [
      ['wayOut', ARCH, 'out'],
      ['wayOut', SHADOW, 'back'],
      ['wayBack', ARCH, 'back'],
      ['wayBack', SHADOW, 'out'],
    ] as const
    for (const [stands, command, trip] of cases) {
      useDoc.getState().updateHomeLoop(loop, { hidden: 'none' })
      standAsArch(stands)
      runCommand(command)
      expect(hidden()).toBe(trip)
    }
    // The other trip chosen in Settings: the same hidden trip is now the other part.
    standAsArch('wayOut')
    expect(ticks()).toEqual([true, false])
    standAsArch('wayBack')
    expect(ticks()).toEqual([false, true])
  })

  it('the word loop typed into the list still leads with "Add a loop", and neither of the two stands among its first five rows', () => {
    select(['a', 'b'])
    const found = listed('loop')
    expect(found[0]).toBe(ADD_HOME_LOOP)
    expect(found).toEqual(expect.arrayContaining([ARCH, SHADOW]))
    for (const typed of ['loop', 'loo']) expect(listed(typed).slice(0, 5).filter((id) => id === ARCH || id === SHADOW)).toEqual([])
  })
})

describe('"Loop: text on the way out" and "Loop: text on the way back"', () => {
  const { out: OUT, back: BACK } = LOOP_TEXT
  const greys = () => [OUT, BACK].map((id) => (isEnabled(getCommand(id)!) ? null : commandUnavailable(id)))
  /** A loop from Client to Route, picked as the command that makes it leaves it. */
  const withLoop = () => addHomeLoopBetween('a', 'b')

  it('stand in the list of commands under these titles, with no key of their own, and the field has a name for each trip', () => {
    expect([OUT, BACK].map((id) => getCommand(id)!.title)).toEqual(['Loop: text on the way out', 'Loop: text on the way back'])
    expect(TEXT_TITLE).toEqual({ out: 'Loop: text on the way out', back: 'Loop: text on the way back' })
    expect(TEXT_FIELD).toEqual({ out: 'Loop text, way out', back: 'Loop text, way back' })
    for (const id of [OUT, BACK]) expect(getCommand(id)!.keys ?? []).toEqual([])
    withLoop()
    expect(listed('text on the way out')[0]).toBe(OUT)
    expect(listed('text on the way back')[0]).toBe(BACK)
  })

  it('with no loop picked both are grey and say to click a loop first; while presenting they give the reason of "Add a loop"', () => {
    expect(greys()).toEqual([PICK_LOOP_FIRST, PICK_LOOP_FIRST])
    withLoop()
    expect(greys()).toEqual([null, null])
    useUI.setState({ presenting: true })
    select(['a'])
    expect(greys()).toEqual([commandUnavailable(ADD_HOME_LOOP), commandUnavailable(ADD_HOME_LOOP)])
  })

  it('each opens the field in place for its trip of the picked loop, makes no step of Undo, and leaves the loop picked', () => {
    withLoop()
    const picked = ui().pickedHomeLoopId
    const before = steps()
    runCommand(BACK)
    expect(ui().editing).toEqual({ type: 'loop', id: picked, trip: 'back' })
    ui().setEditing(null)
    runCommand(OUT)
    expect(ui().editing).toEqual({ type: 'loop', id: picked, trip: 'out' })
    expect([steps(), ui().pickedHomeLoopId]).toEqual([before, picked])
  })

  it('"Rename" with a loop picked opens the text on the way out, and is grey again once the loop is let go', () => {
    expect(isEnabled(getCommand('edit.text')!)).toBe(false)
    withLoop()
    const picked = ui().pickedHomeLoopId
    expect(isEnabled(getCommand('edit.text')!)).toBe(true)
    runCommand('edit.text')
    expect(ui().editing).toEqual({ type: 'loop', id: picked, trip: 'out' })
    ui().setEditing(null)
    ui().pickHomeLoop(null)
    expect(isEnabled(getCommand('edit.text')!)).toBe(false)
  })

  it('the field of a loop stays open through a change of the drawing and closes when its loop is gone', () => {
    withLoop()
    const picked = ui().pickedHomeLoopId as string
    runCommand(OUT)
    useDoc.getState().updateHomeLoop(picked, { outLabel: 'as' })
    useDoc.getState().updateNode('c', { rotation: 15 })
    expect(ui().editing).toEqual({ type: 'loop', id: picked, trip: 'out' })
    useDoc.getState().removeHomeLoop(picked)
    expect(ui().editing).toBeNull()
  })

  it('the word loop typed into the list still leads with "Add a loop", and neither of the two stands among its first five rows', () => {
    select(['a', 'b'])
    const found = listed('loop')
    expect(found[0]).toBe(ADD_HOME_LOOP)
    expect(found).toEqual(expect.arrayContaining([OUT, BACK]))
    for (const typed of ['loop', 'loo', 'text', 'out', 'back']) expect(listed(typed).slice(0, 5).filter((id) => id === OUT || id === BACK), typed).toEqual([])
  })
})
