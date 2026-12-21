// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HANDED_REFUSALS } from '../../factory'
import { NO_LUCK, NO_LUCK_IN_A_TOUR } from '../../factory/lucks'
import { createNode } from '../../model/defaults'
import * as persistence from '../../persistence'
import { bridge, stagePoint } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { LUCK_COMMANDS, NO_TALLY, NOT_IN_SIGHT, OWN_IS_SHOWN, SAME_RUN } from '../../ui/factory/lucks/commands'
import { CONNECT_GAP } from '../connected'
import { connectedGap } from '../connectedShape'
import { commandHint, commandMeta, commandUnavailable } from '../meta'
import { HELD_BACK, paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, holdInput, installHotkeys, isEnabled, runCommand } from '../registry'
import { FROM_HERE_SAYS } from './factory'
import { registerAllCommands } from './index'
import { doc, press, resetApp, select, ui } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
// The real one answers null without a scene, as this does until a test says where the pointer is.
vi.mock('../../scene/bridge', async (original) => ({
  ...(await original<typeof import('../../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))
vi.mock('../../ui/agent/actions', () => ({
  toggleAgentChat: vi.fn(),
  stopAgent: vi.fn(),
  newAgentChat: vi.fn(),
  agentIsWorking: vi.fn(() => false),
}))

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
  ui().showOnly(null)
  ui().setSidePanel('design')
  vi.mocked(stagePoint).mockReset().mockReturnValue(null)
})

const enabled = (id: string) => isEnabled(getCommand(id)!)
const checked = (id: string) => getCommand(id)!.checked?.() ?? false
const title = (id: string) => getCommand(id)!.title

/** The commands the palette lists for what was typed, best first. */
function found(query: string): string[] {
  return paletteRows(allCommands(), query)
    .filter((row): row is PaletteItem => row.type === 'command')
    .map((row) => row.command.id)
}

describe('one name for a command, wherever it shows (visual-chrome-1)', () => {
  it('titles the diagram commands as the menus, the toolbar and the breadcrumb word them', () => {
    expect(title('diagram.open')).toBe('Open the diagram inside')
    expect(title('diagram.close')).toBe('Back to the diagram above')
    expect(title('diagram.root')).toBe('Back to the top')
    expect(title('diagram.create')).toBe('Create a diagram inside')
    expect(title('diagram.remove')).toBe('Remove the diagram inside')
    expect(title('diagram.applySimilar.type')).toBe('Use this diagram for everything of the same type')
    expect(title('diagram.applySimilar.shape')).toBe('Use this diagram for everything of the same shape')
    expect(title('diagram.applySimilar.text')).toBe('Use this diagram for everything with the same text')
    expect(title('diagram.applySimilar.colour')).toBe('Use this diagram for everything of the same colour')
  })

  it('calls a connector\'s colour what the toolbar and the panel call it', () => {
    const lines = allCommands().filter((command) => command.id.startsWith('style.line.'))
    expect(lines.length).toBeGreaterThan(3)
    for (const command of lines) expect(command.title).toMatch(/^Line colour: /)
    expect(found('connector colour')[0]).toMatch(/^style\.line\./)
  })

  it.each([
    ['Open the diagram inside', 'diagram.open'],
    ['Back to the diagram above', 'diagram.close'],
    ['diagram above', 'diagram.close'],
    // The stage's menu, for a diagram whose parent has no name.
    ['Back to the diagram outside', 'diagram.close'],
    ['Back to the top', 'diagram.root'],
    // The flow bar's button.
    ['Stop and clear the packets', 'flow.stop'],
    // The two choices of the label setting in the properties panel: one switch, found by either.
    ['lie flat', 'view.labels'],
    ['face the camera', 'view.labels'],
    // What these were called, and what the owner calls them.
    ['explode', 'diagram.open'],
    ['collapse', 'diagram.close'],
    ['main diagram', 'diagram.root'],
  ])('finds “%s” in the palette, first', (query, id) => {
    expect(found(query)[0]).toBe(id)
  })

  it('says on the labels switch which of its two states the diagram is in, since either name finds it', () => {
    const row = () => paletteRows(allCommands(), 'lie flat').find((r): r is PaletteItem => r.type === 'command')!
    expect(doc().settings.labelMode).toBe('flat')
    // Flat already: the row found by "lie flat" is the unticked switch, and it says that they lie flat now.
    expect([row().command.id, row().checked, row().hint]).toEqual(['view.labels', false, 'Now they lie flat on their shapes'])
    runCommand('view.labels')
    expect(doc().settings.labelMode).toBe('billboard')
    expect([row().command.id, row().checked, row().hint]).toEqual(['view.labels', true, 'Now they do, instead of lying flat on their shapes'])
    // From here Enter does what was typed.
    runCommand('view.labels')
    expect(doc().settings.labelMode).toBe('flat')
  })

  it('says on the labels switch, after which state the diagram is in, how many shapes keep their own, only while one does', () => {
    const hint = () => commandHint('view.labels')
    const [first, second, third] = Object.keys(doc().nodes)
    select([first])
    runCommand('look.label.billboard')
    expect(hint()).toBe('Now they lie flat on their shapes; 1 shape keeps its own')
    select([second, third])
    runCommand('look.label.flat')
    runCommand('view.labels')
    expect(hint()).toBe('Now they do, instead of lying flat on their shapes; 3 shapes keep their own')
    runCommand('look.label.drawing.all')
    expect(hint()).toBe('Now they do, instead of lying flat on their shapes')
  })

  it('finds the four ways of sharing a diagram by the menu\'s words, the panel\'s and the old ones', () => {
    const four = ['type', 'shape', 'text', 'colour'].map((by) => `diagram.applySimilar.${by}`).sort()
    for (const query of ['Use this diagram for', 'Also use it for', 'apply the diagram']) {
      expect(found(query).slice(0, 4).sort(), query).toEqual(four)
    }
    expect(found('Also use it for')[0]).toBe('diagram.applySimilar.type')
  })

  it('arms the connector tool for “connect” and “connector” typed whole (keyboard-18)', () => {
    expect(found('connect')[0]).toBe('tool.connect')
    expect(found('connector')[0]).toBe('tool.connect')
    // The live feed runs in AI factory as it does in Basic (the specification's 2.10): the other commands that
    // begin with the word follow in both, and nothing is lost: "Connect this shape to…" (ui/connectTo) among
    // them, in Basic as in AI factory.
    expect(found('connect').slice(1, 4)).toEqual(['flow.liveFeed', 'insert.connectTo', 'insert.connector'])
    expect(found('connect a live feed')[0]).toBe('flow.liveFeed')
    ui().setAppMode('basic')
    expect(found('connect')[0]).toBe('tool.connect')
    expect(found('connect').slice(1, 4)).toEqual(['flow.liveFeed', 'insert.connectTo', 'insert.connector'])
    // A live feed is still what "live feed" finds.
    expect(found('connect a live feed')[0]).toBe('flow.liveFeed')
  })
})

describe('explanations short enough to read on the row (visual-chrome-15)', () => {
  // An estimate of the row, from widths measured in the app: about 496 px are left for the title (some
  // 6.1 px a character) and the explanation (some 5.05 px a character). A row in a list of matches has the
  // same room: the name of the group it also shows gives way when the explanation would be cut (palette.css),
  // and the letters that matched are bold, which a title typed out whole pays a few pixels for. A greyed row
  // shows its reason where the explanation was. The descriptions of concepts and shape themes are theirs to
  // word; the line under the list shows those whole.
  const ROOM = 496 - 4
  const tooLong = (title: string, text: string | (() => string | undefined) | undefined) =>
    typeof text === 'string' && title.length * 6.1 + text.length * 5.05 > ROOM

  it('keeps every fixed explanation of a command, and every fixed reason, to what its row has room for', () => {
    const cut = allCommands()
      .filter((command) => !command.hidden && !command.id.startsWith('insert.concept.') && !command.id.startsWith('theme.'))
      .filter((command) => {
        const meta = commandMeta(command.id)
        return tooLong(command.title, meta?.hint) || tooLong(command.title, meta?.unavailable)
      })
      .map((command) => command.id)
    expect(cut).toEqual([])
    // Two reasons that are chosen when the row is drawn. (The estimate is a cautious one for the longest titles:
    // "Use this diagram for…" with nothing selected fits its row in the app, by 11 px, and fails here.)
    for (const id of ['file.downloadAsFound', 'select.next']) {
      expect(tooLong(title(id), commandUnavailable(id)), id).toBe(false)
    }
  })

  it('keeps what a row chooses as it is drawn to its room too: why a run cannot be drawn again or one of the forty shown, and each second line of “New scenario from…”', () => {
    // `run.again` says why through a function, and the four commands of the forty runs say its reason or one of
    // their own: each is held beside the longest of the five titles.
    const longest = ['run.again', ...Object.values(LUCK_COMMANDS)].map(title).reduce((a, b) => (b.length > a.length ? b : a))
    expect([HANDED_REFUSALS.again, NO_LUCK_IN_A_TOUR, NO_TALLY, NOT_IN_SIGHT, OWN_IS_SHOWN].filter((reason) => tooLong(longest, reason))).toEqual([])
    // Two more of their reasons fail the estimate, a cautious one for the longest titles, and are whole in the
    // app: beside “Show the typical one of the 40 runs” typed whole, which leaves 302 px, they take 295 and 300 px
    // (measured on 25 November 2026). Neither may grow by a letter unseen.
    const MEASURED_WHOLE: ReadonlyArray<readonly [reason: string, letters: number]> = [
      [NO_LUCK, 57],
      [SAME_RUN, 60],
    ]
    expect(MEASURED_WHOLE.filter(([reason, letters]) => reason.length > letters).map(([reason]) => reason)).toEqual([])
    // The second line of `scenario.fromHere` follows what a press would make: every row of its table.
    expect(Object.values(FROM_HERE_SAYS).filter((row) => tooLong(row.title, row.hint)).map((row) => row.hint)).toEqual([])
  })

  it('says of each “Add connected shape …” command that the new shape is a copy (the owner’s row 44), in fewer words on the two longer rows', () => {
    const COPY = 'A copy of this shape, joined by a connector; type its name'
    const SHORTER = 'A copy, joined by a connector; type its name'
    const SECOND_LINES: ReadonlyArray<readonly [id: string, line: string]> = [
      ['insert.connected.east', COPY],
      ['insert.connected.west', COPY],
      ['insert.connected.north', COPY],
      ['insert.connected.south', COPY],
      ['insert.connected.above', SHORTER],
      ['insert.connected.below', SHORTER],
    ]
    expect(SECOND_LINES.map(([id]) => [id, commandHint(id)])).toEqual(SECOND_LINES)
  })

  it('says what would be lost before what would be gained', () => {
    // b and c each get a diagram of their own; a's diagram applied to every rounded box replaces none of them
    // (they are another kind), so make a twin of a with a diagram only it opens.
    useDoc.getState().addNode({ id: 'twin', layerId: 'base', x: 0, z: 240, label: 'Twin' })
    select(['a'])
    expect(runCommand('diagram.create')).toBe(true)
    select(['twin'])
    expect(runCommand('diagram.create')).toBe(true)
    select(['a'])
    const hint = commandHint('diagram.applySimilar.shape')
    expect(hint).toMatch(/^Deletes a diagram only they open now\. \d+ shapes? would open it too$/)
  })
})

describe('Tab when there is no shape to stop at (first-diagram-13)', () => {
  it('is not taken while every layer is hidden, so the browser moves on into the interface', () => {
    expect(enabled('select.next')).toBe(true)
    for (const layer of doc().layers) useDoc.getState().updateLayer(layer.id, { visible: false })
    expect(enabled('select.next')).toBe(false)
    expect(enabled('select.previous')).toBe(false)
    expect(commandUnavailable('select.next')).toBe('Every shape is hidden, locked or dimmed')
    // The key is left alone: nothing cancels it.
    expect(press('Tab').defaultPrevented).toBe(false)
    expect(press('Shift+Tab').defaultPrevented).toBe(false)
    expect(ui().selection.nodeIds).toEqual([])
  })

  it('is not taken while every shape is locked, and says there are no shapes when there are none', () => {
    useDoc.getState().updateNodes(Object.keys(doc().nodes), { locked: true })
    expect(enabled('select.next')).toBe(false)
    useDoc.getState().removeItems(Object.keys(doc().nodes), Object.keys(doc().edges))
    expect(enabled('select.next')).toBe(false)
    expect(commandUnavailable('select.next')).toBe('The diagram has no shapes yet')
  })

  it('still walks the connectors while only a connector is selected, and the shapes otherwise', () => {
    select([], ['ab'])
    expect(enabled('select.next')).toBe(true)
    expect(press('Tab').defaultPrevented).toBe(true)
    expect(ui().selection.edgeIds).toEqual(['bc'])
    select([])
    expect(press('Tab').defaultPrevented).toBe(true)
    expect(ui().selection.nodeIds).toHaveLength(1)
  })
})

describe('the layers and properties panels while the Agent tab is showing', () => {
  it('shows the Design tab with the panel in it, instead of switching off a panel nobody can see', () => {
    ui().setSidePanel('agent')
    expect(ui().panels.layers).toBe(true)
    // Not on screen, so not ticked.
    expect(checked('view.panel.layers')).toBe(false)
    runCommand('view.panel.layers')
    expect(ui().sidePanel).toBe('design')
    expect(ui().panels.layers).toBe(true)
    expect(checked('view.panel.layers')).toBe(true)
    // In the Design tab it is the switch it always was.
    runCommand('view.panel.layers')
    expect(ui().panels.layers).toBe(false)
    expect(ui().sidePanel).toBe('design')
  })

  it('turns a panel that was off on as it brings the Design tab forward', () => {
    runCommand('view.panel.inspector')
    expect(ui().panels.inspector).toBe(false)
    ui().setSidePanel('agent')
    runCommand('view.panel.inspector')
    expect(ui().sidePanel).toBe('design')
    expect(ui().panels.inspector).toBe(true)
  })
})

describe('greyed rows while the stage is being brought back', () => {
  it('give the hold as the reason, not the command\'s standing one', () => {
    const row = (id: string) =>
      paletteRows(allCommands(), '').find((r): r is PaletteItem => r.type === 'command' && r.command.id === id)!
    expect(row('select.all').enabled).toBe(true)
    const release = holdInput('graphics')
    try {
      for (const id of ['select.all', 'edit.delete', 'view.fit']) {
        expect(row(id).enabled, id).toBe(false)
        expect(row(id).hint, id).toBe(HELD_BACK)
        expect(row(id).blocked, id).toBe(true)
      }
      // File, Help and Agent commands still run, and say what they always say.
      expect(row('file.save').enabled).toBe(true)
      expect(row('help.shortcuts').hint).not.toBe(HELD_BACK)
    } finally {
      release()
    }
    expect(row('select.all').enabled).toBe(true)
    expect(row('edit.delete').hint).toBe('Select a shape or a connector first')
  })
})

describe('the two copies the browser can be keeping', () => {
  const kind = vi.mocked(persistence.setAsideKind)

  it('offers each under its own name, and only the one that is there', () => {
    expect(title('file.downloadSetAside')).toBe('Download the diagram that could not be opened')
    expect(title('file.downloadAsFound')).toBe('Download the diagram as it was before the repairs')
    kind.mockReturnValue(null)
    expect([enabled('file.downloadSetAside'), enabled('file.downloadAsFound')]).toEqual([false, false])
    kind.mockReturnValue('unread')
    expect([enabled('file.downloadSetAside'), enabled('file.downloadAsFound')]).toEqual([true, false])
    kind.mockReturnValue('asFound')
    expect([enabled('file.downloadSetAside'), enabled('file.downloadAsFound')]).toEqual([false, true])
    vi.mocked(persistence.downloadSetAside).mockClear()
    expect(runCommand('file.downloadAsFound')).toBe(true)
    expect(persistence.downloadSetAside).toHaveBeenCalledTimes(1)
    kind.mockReturnValue(null)
  })

  it('says why there is no copy from before the repairs in words that are true of each state', () => {
    const repaired = vi.mocked(persistence.hasRepairs)
    const why = () => commandUnavailable('file.downloadAsFound')
    // A first run, a new diagram, one that opened whole: nothing was restored, so "restored" is not the word.
    kind.mockReturnValue(null)
    repaired.mockReturnValue(false)
    expect(why()).toBe('This diagram opened without repairs')
    // A copy that could not be opened at all is waiting: the diagram on the stage is still an unrepaired one.
    kind.mockReturnValue('unread')
    expect(why()).toBe('This diagram opened without repairs')
    // Repaired, but with no copy on hand: opened from a file, or the browser had no room to keep one.
    kind.mockReturnValue(null)
    repaired.mockReturnValue(true)
    expect(why()).toBe('That copy was not kept')
    // The palette's greyed row carries it.
    const row = paletteRows(allCommands(), 'before the repairs').find((r): r is PaletteItem => r.type === 'command')!
    expect(row.command.id).toBe('file.downloadAsFound')
    expect([row.enabled, row.blocked, row.hint]).toEqual([false, true, 'That copy was not kept'])
    repaired.mockReturnValue(false)
  })
})

describe('Enter with a shape that was armed to stay', () => {
  const count = () => Object.keys(doc().nodes).length

  it('drops one and stays armed, without opening it for typing, until Esc', () => {
    const before = count()
    ui().startPlacing({ kind: 'box', keep: true })
    press('Enter')
    expect(count()).toBe(before + 1)
    expect(ui().tool).toBe('place')
    expect(ui().editing).toBeNull()
    press('Enter')
    expect(count()).toBe(before + 2)
    expect(ui().tool).toBe('place')
    // The two do not land on one another.
    const [first, second] = Object.values(doc().nodes).slice(-2)
    expect(first.position).not.toEqual(second.position)
    press('Escape')
    expect(ui().tool).toBe('select')
    expect(count()).toBe(before + 2)
  })

  it('still opens a sticky note for writing, and still puts the tool down for a shape armed the usual way', () => {
    ui().startPlacing({ kind: 'note', keep: true })
    press('Enter')
    expect(ui().tool).toBe('place')
    expect(ui().editing?.type).toBe('node')
    ui().setEditing(null)
    press('Escape')

    ui().startPlacing({ kind: 'box' })
    press('Enter')
    expect(ui().tool).toBe('select')
    expect(ui().editing?.type).toBe('node')
  })

  /** Stands in for a mounted scene with the pointer resting over the stage, pointing at this spot on the layer. */
  const pointAt = (x: number, z: number) => {
    // It can be asked for a frame, as a change of interface asks.
    bridge.store = { getState: () => ({ invalidate: () => {} }) } as never
    bridge.camera = null
    bridge.pointer.overStage = true
    vi.mocked(stagePoint).mockReturnValue({ x, y: 0, z })
  }
  const added = () => Object.values(doc().nodes).filter((n) => !['a', 'b', 'c', 'm'].includes(n.id))
  /** How many pairs of these shapes lie on one another. */
  const overlapping = (nodes: ReturnType<typeof added>) => {
    let pairs = 0
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const [p, q] = [nodes[i], nodes[j]]
        const apartX = Math.abs(p.position.x - q.position.x) >= (p.size.width + q.size.width) / 2
        const apartZ = Math.abs(p.position.z - q.position.z) >= (p.size.depth + q.size.depth) / 2
        if (!apartX && !apartZ) pairs++
      }
    }
    return pairs
  }

  it('puts the first under a pointer that rests over the stage and the next ones beside it, never in a pile', () => {
    // An empty spot ten units below b: nearer to it than a drop that looks for room is ever put, but not on it.
    useDoc.getState().updateSettings({ snapToGrid: false })
    const b = doc().nodes.b
    const box = createNode({ kind: 'roundedBox', layerId: 'base' }).size
    const spot = { x: b.position.x, z: b.position.z + b.size.depth / 2 + 10 + box.depth / 2 }
    pointAt(spot.x, spot.z)
    ui().startPlacing({ kind: 'roundedBox', keep: true })
    press('Enter')
    // The person chose the spot, as with a shape armed the usual way.
    expect(added()[0].position).toEqual(spot)
    press('Enter')
    press('Enter')
    expect(added()).toHaveLength(3)
    expect(overlapping([...added(), b])).toBe(0)
    expect(ui().tool).toBe('place')
    // The pointer moves on to another empty spot: the next one is under it again.
    pointAt(1000, 600)
    press('Enter')
    expect(added()[3].position).toEqual({ x: 1000, z: 600 })
  })

  it('steps aside from a shape the pointer rests on, where in Basic a shape armed the usual way lands on the spot chosen', () => {
    // On top of b.
    pointAt(240, 0)
    ui().startPlacing({ kind: 'roundedBox', keep: true })
    press('Enter')
    expect(overlapping([...added(), doc().nodes.b])).toBe(0)
    press('Escape')

    // With nothing selected: in AI factory Enter joins the armed shape to the one shape that is (../place.test.ts).
    ui().clearSelection()
    // In Basic: in AI factory it lands beside the shape, where its ghost stands (../dropRoom.ghost.test.ts).
    ui().setAppMode('basic')
    ui().startPlacing({ kind: 'roundedBox' })
    press('Enter')
    expect(added()[1].position).toEqual({ x: 240, z: 0 })
    expect(ui().tool).toBe('select')
  })

  it('does not pile zones up either, though a zone is no obstacle to a shape', () => {
    ui().startPlacing({ kind: 'zone', keep: true })
    press('Enter')
    press('Enter')
    press('Enter')
    const zones = added()
    expect(zones.map((n) => n.kind)).toEqual(['zone', 'zone', 'zone'])
    expect(overlapping(zones)).toBe(0)
    press('Escape')
    // A shape still goes where it would have gone without them: zones are backdrops.
    const before = added().length
    ui().startPlacing({ kind: 'roundedBox' })
    press('Enter')
    expect(added()).toHaveLength(before + 1)
    expect(added()[before].position).toEqual({ x: 0, z: 120 })
  })

  it('lays a zone under the shape the pointer rests on, and the next zone beside that one', () => {
    pointAt(480, 0)
    ui().startPlacing({ kind: 'zone', keep: true })
    press('Enter')
    // Round c, which is what a zone is for.
    expect(added()[0].position).toEqual({ x: 480, z: 0 })
    press('Enter')
    expect(added()).toHaveLength(2)
    expect(overlapping(added())).toBe(0)
  })
})

describe('room for the name between a shape and the one added beside it', () => {
  const picture = (label: string) => createNode({ concept: 'custom-agent', layerId: 'base', x: 0, z: 0, label, art: 'custom-agent', kind: 'art' })
  const south = { x: 0, z: 1 }
  const north = { x: 0, z: -1 }
  const east = { x: 1, z: 0 }

  it('keeps the usual gap for shapes whose name is on their face', () => {
    const box = createNode({ layerId: 'base', x: 0, z: 0, label: 'A name that goes on for quite a while, on the face of the box' })
    for (const direction of [south, north, east]) expect(connectedGap(box, box, direction, 20)).toBe(CONNECT_GAP)
  })

  it('widens the gap below a shape by what a long name under it takes, plus room for the connector', () => {
    const short = picture('Billing')
    const long = picture('Order intake and triage agent for enterprise customers')
    const added = picture('Custom agent')
    expect(connectedGap(short, added, south, 20)).toBe(CONNECT_GAP)
    const gap = connectedGap(long, added, south, 0)
    expect(gap).toBeGreaterThan(CONNECT_GAP + 20)
    // Half a grid step more, so that snapping to the nearer line never eats into the room.
    expect(connectedGap(long, added, south, 20)).toBe(gap + 10)
    // To the side, the name is not in the way.
    expect(connectedGap(long, added, east, 20)).toBe(CONNECT_GAP)
  })

  it('counts the new shape\'s own name when it goes above, and the name of a turned shape where it lies: under the south of the stage', () => {
    const source = picture('Billing')
    const longNew = picture('Order intake and triage agent for enterprise customers')
    expect(connectedGap(source, longNew, north, 0)).toBeGreaterThan(CONNECT_GAP + 20)
    // Turned a quarter, the name of the source still lies under the south of the stage: it stays level.
    const turned = { ...picture('Order intake and triage agent for enterprise customers'), rotation: 90 }
    expect(connectedGap(turned, source, south, 0)).toBeGreaterThan(CONNECT_GAP + 20)
    expect(connectedGap(turned, source, { x: -1, z: 0 }, 0)).toBe(CONNECT_GAP)
  })
})
