import { afterEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { DOCK_TITLE } from '../../ui/factory/shellWords'
import { splitDefs } from '../meta'
import type { Command } from '../registry'
import { aboutRow, MAX_RESULTS, nextCommandIndex, paletteRows, paletteSearch, RECENT_SHOWN } from './model'
import type { PaletteItem, PaletteRow } from './model'

let selected = false

const COMMANDS: Command[] = splitDefs([
  { id: 'edit.undo', title: 'Undo', group: 'Edit', keys: ['Mod+Z'], run: () => {}, enabled: () => false },
  { id: 'edit.redo', title: 'Redo', group: 'Edit', run: () => {} },
  {
    id: 'insert.roundedBox',
    title: 'Rounded box',
    group: 'Insert',
    keywords: 'rectangle card',
    run: () => {},
    meta: { hint: 'A step, service or any generic thing' },
  },
  { id: 'insert.diamond', title: 'Diamond', group: 'Insert', keywords: 'decision rhombus', run: () => {} },
  { id: 'insert.cylinder', title: 'Cylinder', group: 'Insert', keywords: 'A database or other store', run: () => {} },
  { id: 'insert.concept.database', title: 'Database', group: 'Insert', run: () => {} },
  {
    id: 'style.shape.diamond',
    title: 'Change shape to diamond',
    group: 'Style',
    run: () => {},
    enabled: () => selected,
  },
  {
    id: 'style.fill.red',
    title: 'Fill: Red',
    group: 'Style',
    keywords: 'colour color',
    run: () => {},
    enabled: () => selected,
    meta: { swatch: '#ff6b63' },
  },
  { id: 'view.grid', title: 'Show grid', group: 'View', keywords: 'hide lines', run: () => {}, checked: () => true },
  { id: 'view.top', title: 'Top view', group: 'View', run: () => {} },
  { id: 'secret', title: 'Hidden thing', group: 'Help', hidden: true, run: () => {} },
])

const commands = (rows: PaletteRow[]) => rows.filter((r): r is PaletteItem => r.type === 'command')

// The palette asks the store which interface and which view are in use: each test starts in AI factory, in Build.
afterEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
})
const titles = (rows: PaletteRow[]) => commands(rows).map((r) => r.command.title)
const search = (query: string) => titles(paletteRows(COMMANDS, query))

describe('browsing (no query)', () => {
  it('lists every command under its group, in the order of the groups', () => {
    const rows = paletteRows(COMMANDS, '')
    // The concept library (one command a concept) comes last, under a heading of its own: inside Insert it
    // stood between the first group and all the others.
    expect(rows.filter((r) => r.type === 'heading').map((r) => r.title)).toEqual(['Insert', 'Edit', 'Style', 'View', 'Insert a concept'])
    expect(titles(rows)).toHaveLength(10)
    expect(titles(rows).slice(0, 4)).toEqual(['Rounded box', 'Diamond', 'Cylinder', 'Undo'])
    expect(titles(rows).at(-1)).toBe('Database')
  })

  it('says on a greyed row what it is waiting for, when the command says', () => {
    const waiting: Command[] = splitDefs([
      { id: 'a', title: 'Align top', group: 'Arrange', run: () => {}, enabled: () => false, meta: { hint: 'Line up', unavailable: 'Select two shapes or more first' } },
      { id: 'b', title: 'Align left', group: 'Arrange', run: () => {}, enabled: () => true, meta: { hint: 'Line up', unavailable: 'Select two shapes or more first' } },
      { id: 'c', title: 'Align right', group: 'Arrange', run: () => {}, enabled: () => false, meta: { hint: 'Line up' } },
    ])
    const [top, left, right] = commands(paletteRows(waiting, ''))
    expect(top).toMatchObject({ enabled: false, hint: 'Select two shapes or more first', blocked: true })
    expect(left).toMatchObject({ enabled: true, hint: 'Line up' })
    expect(left.blocked).toBeUndefined()
    expect(right).toMatchObject({ enabled: false, hint: 'Line up' })
  })

  it('says under the list what a greyed command does and then what it waits for, each as a sentence', () => {
    const greyed: Command[] = splitDefs([
      { id: 'a', title: 'Group', group: 'Arrange', run: () => {}, enabled: () => false, meta: { hint: 'Makes one thing of the selection', unavailable: 'Select two shapes or more first' } },
      // Sentences that end in a mark of their own keep it.
      { id: 'b', title: 'Flatten', group: 'Arrange', run: () => {}, enabled: () => false, meta: { hint: 'Every layer becomes one. Undo takes it back.', unavailable: 'Is there a second layer?' } },
    ])
    expect(commands(paletteRows(greyed, '')).map(aboutRow)).toEqual(['Makes one thing of the selection. Select two shapes or more first.', 'Every layer becomes one. Undo takes it back. Is there a second layer?'])
  })

  it('says under the list what the row says, where the row has one thing to say: it can run, or it has a reason and no second line, or a second line and no reason', () => {
    const oneThing: Command[] = splitDefs([
      { id: 'a', title: 'Ungroup', group: 'Arrange', run: () => {}, meta: { hint: 'Takes a group apart', unavailable: 'Select a group first' } },
      { id: 'b', title: 'Bring to front', group: 'Arrange', run: () => {}, enabled: () => false, meta: { unavailable: 'Select a shape first' } },
      { id: 'c', title: 'Send to back', group: 'Arrange', run: () => {}, enabled: () => false, meta: { hint: 'Behind every other shape' } },
    ])
    const rows = commands(paletteRows(oneThing, ''))
    expect(rows.map(aboutRow)).toEqual(['Takes a group apart', 'Select a shape first', 'Behind every other shape'])
    expect(rows.map(aboutRow)).toEqual(rows.map((row) => row.hint))
  })

  it('says under the list the second line alone, where a greyed command’s second line already says what it waits for', () => {
    const waiting = () => 'Select a connector first'
    const saysItself: Command[] = splitDefs([
      // The second line goes on after the reason.
      { id: 'a', title: 'Connect', group: 'Insert', run: () => {}, enabled: () => false, meta: { hint: 'Select two shapes first. K keeps one while you walk', unavailable: 'Select two shapes first.' } },
      { id: 'b', title: 'Attach ends', group: 'Style', run: () => {}, enabled: () => false, meta: { hint: waiting, unavailable: waiting } },
    ])
    expect(commands(paletteRows(saysItself, '')).map(aboutRow)).toEqual(['Select two shapes first. K keeps one while you walk', 'Select a connector first'])
  })

  it('leaves hidden commands out', () => {
    expect(titles(paletteRows(COMMANDS, ''))).not.toContain('Hidden thing')
    expect(search('hidden')).toEqual([])
  })

  it('leads with the commands run most recently', () => {
    const rows = paletteRows(COMMANDS, '', ['view.top', 'gone', 'insert.diamond'])
    expect(rows[0]).toMatchObject({ type: 'heading', title: 'Recent' })
    expect(titles(rows).slice(0, 2)).toEqual(['Top view', 'Diamond'])
    // They are still listed in their groups, under a different row key.
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length)
    expect(titles(rows).filter((t) => t === 'Diamond')).toHaveLength(2)
  })

  it('never leads the empty list with a row that cannot run: a recent command that is greyed gives way to the next that can', () => {
    const rows = paletteRows(COMMANDS, '', ['edit.undo', 'view.top', 'insert.diamond'])
    expect(rows[0]).toMatchObject({ type: 'heading', title: 'Recent' })
    expect(titles(rows).slice(0, 3)).toEqual(['Top view', 'Diamond', 'Undo'])
    expect(commands(rows)[0].enabled).toBe(true)
  })

  it('lists no recent commands at its head where none of them can run: the list leads with its groups, as with nothing run', () => {
    expect(paletteRows(COMMANDS, '', ['edit.undo'])).toEqual(paletteRows(COMMANDS, ''))
  })

  it('shows at most a handful of recent commands', () => {
    const rows = paletteRows(COMMANDS, '', COMMANDS.map((c) => c.id))
    const firstGroup = rows.findIndex((r) => r.type === 'heading' && r.title !== 'Recent')
    expect(firstGroup - 1).toBe(RECENT_SHOWN)
  })

  it('reports enabled and checked state, hints and swatches', () => {
    const rows = commands(paletteRows(COMMANDS, ''))
    const byId = Object.fromEntries(rows.map((r) => [r.command.id, r]))
    expect(byId['edit.undo'].enabled).toBe(false)
    expect(byId['edit.redo'].enabled).toBe(true)
    expect(byId['view.grid'].checked).toBe(true)
    expect(byId['view.top'].checked).toBe(false)
    expect(byId['insert.roundedBox'].hint).toBe('A step, service or any generic thing')
    expect(byId['style.fill.red'].swatch).toBe('#ff6b63')
  })
})

describe('searching', () => {
  it('finds the insert command for a shape name first', () => {
    selected = false
    expect(search('diam')).toEqual(['Diamond', 'Change shape to diamond'])
    // Even when the shape change is available, the plain name leads.
    selected = true
    expect(search('diam')[0]).toBe('Diamond')
    selected = false
  })

  it('finds a shape by what it is used for', () => {
    expect(search('database')).toEqual(['Database', 'Cylinder'])
    expect(search('decision')).toEqual(['Diamond'])
  })

  it('finds the fill command for a colour', () => {
    selected = true
    expect(search('red')[0]).toBe('Fill: Red')
    expect(search('colour red')).toEqual(['Fill: Red'])
    selected = false
  })

  it('keeps the command that was typed on top when it cannot run right now, instead of a look-alike', () => {
    selected = false
    // "red" names the fill. Sinking it because nothing is selected would make Enter run Redo.
    const rows = commands(paletteRows(COMMANDS, 'red'))
    expect(rows.slice(0, 2).map((r) => r.command.title)).toEqual(['Fill: Red', 'Redo'])
    expect(rows[0].enabled).toBe(false)
  })

  it('does not let a runnable look-alike overtake a greyed command, whatever tier it matched in', () => {
    const noop = () => {}
    const off = () => false
    const editing: Command[] = [
      { id: 'layer.delete', title: 'Delete layer', group: 'Layers', keywords: 'remove erase storey', run: noop },
      { id: 'edit.delete', title: 'Delete', group: 'Edit', keywords: 'remove erase clear trash', run: noop, enabled: off },
      { id: 'layer.duplicate', title: 'Duplicate layer', group: 'Layers', run: noop },
      { id: 'edit.duplicate', title: 'Duplicate', group: 'Edit', run: noop, enabled: off },
      { id: 'layer.toggleLock', title: 'Lock layer', group: 'Layers', run: noop },
      { id: 'edit.lock', title: 'Lock', group: 'Edit', run: noop, enabled: off },
      { id: 'file.copyImage', title: 'Copy as image', group: 'File', run: noop },
      { id: 'edit.copy', title: 'Copy', group: 'Edit', run: noop, enabled: off },
      { id: 'view.snap', title: 'Snap to grid', group: 'View', keywords: 'snapping align magnet', run: noop },
      { id: 'arrange.alignTop', title: 'Align top', group: 'Arrange', run: noop, enabled: off },
      { id: 'arrange.alignLeft', title: 'Align left', group: 'Arrange', run: noop, enabled: off },
    ]
    const first = (query: string) => commands(paletteRows(editing, query))[0]
    for (const [query, title] of [
      ['delete', 'Delete'],
      ['delet', 'Delete'],
      ['duplicate', 'Duplicate'],
      ['lock', 'Lock'],
      ['copy', 'Copy'],
    ]) {
      expect(first(query), query).toMatchObject({ command: { title }, enabled: false })
    }
    // A name beats a keyword: the greyed Align commands lead, Snap to grid (found by a keyword) follows.
    expect(commands(paletteRows(editing, 'align')).map((r) => r.command.title)).toEqual(['Align top', 'Align left', 'Snap to grid'])
    // Asked for by more of its name, the look-alike is the one that was meant.
    expect(first('delete l')).toMatchObject({ command: { title: 'Delete layer' }, enabled: true })
  })

  it('puts the runnable one first of two commands that match equally well', () => {
    const twins: Command[] = [
      { id: 'a', title: 'Show layer', group: 'Layers', run: () => {}, enabled: () => false },
      { id: 'b', title: 'Show sheet', group: 'View', run: () => {} },
    ]
    expect(titles(paletteRows(twins, 'show'))).toEqual(['Show sheet', 'Show layer'])
  })

  it('in AI factory puts the factory’s shape before Basic’s outline of the same name, and in Basic leaves the two as the registry has them', () => {
    const twins: Command[] = [
      { id: 'insert.person', title: 'Person', group: 'Insert', run: () => {} },
      { id: 'insert.concept.person', title: 'Person', group: 'Insert', run: () => {} },
    ]
    const ids = (query: string) => commands(paletteRows(twins, query)).map((row) => row.command.id)
    expect(ids('per')).toEqual(['insert.concept.person', 'insert.person'])
    expect(ids('person')).toEqual(['insert.concept.person', 'insert.person'])
    useUI.setState({ appMode: 'basic' })
    expect(ids('per')[0]).toBe('insert.person')
  })

  it('still shows an exact match that is disabled above looser ones', () => {
    expect(search('undo')).toEqual(['Undo'])
  })

  it('drops coincidental matches when there are real ones', () => {
    // "u-n-d-o" is scattered through "Rounded box", but nobody typing "undo" means that.
    expect(search('undo')).not.toContain('Rounded box')
    // With nothing better, scattered letters are all there is.
    expect(search('rdbx')).toEqual(['Rounded box'])
  })

  it('says of a row that only scattered letters found it, and of no other', () => {
    expect(commands(paletteRows(COMMANDS, 'rdbx')).map((row) => row.scattered)).toEqual([true])
    expect(commands(paletteRows(COMMANDS, 'undo')).map((row) => row.scattered)).toEqual([undefined])
  })

  it('matches words in the keywords and the group name', () => {
    expect(search('hide grid')).toEqual(['Show grid'])
    expect(search('view')).toEqual(['Top view', 'Show grid'])
  })

  it('leads with what goes by the word typed, ahead of the shapes that have it in their name: the shape AI agent while building, the chat’s three in every other view and in Basic', () => {
    let working = false
    // The ids are the app's own, so the words of ./alsoSaid.ts reach them as they reach the real commands.
    const agent: Command[] = splitDefs([
      { id: 'insert.concept.agent-loop', title: 'Agent loop', group: 'Insert', run: () => {} },
      { id: 'insert.concept.agent', title: 'AI agent', group: 'Insert', run: () => {} },
      { id: 'insert.concept.spawn', title: 'Spawn sub-agents', group: 'Insert', run: () => {} },
      { id: 'agent.chat', title: 'Chat with an agent', group: 'Agent', run: () => {}, meta: { names: ['Agent', 'Agents'] } },
      { id: 'agent.stop', title: 'Stop the agent', group: 'Agent', run: () => {}, enabled: () => working, meta: { names: ['Agent', 'Agents'] } },
      { id: 'agent.newChat', title: 'Start a new chat with the agent', group: 'Agent', run: () => {}, meta: { names: ['Agent', 'Agents'] } },
    ])
    const find = (query: string) => titles(paletteRows(agent, query))
    const chat = ['Chat with an agent', 'Start a new chat with the agent', 'Stop the agent']
    // While building, "agent" is the shape a factory is built of: Enter arms it, and the chat is the row under it.
    expect(find('agent')).toEqual(['AI agent', ...chat, 'Agent loop', 'Spawn sub-agents'])
    expect(find('agents').slice(0, 3)).toEqual(chat)
    // In every other view the word is the chat's, and the shape comes after the two that can run.
    useUI.setState({ factoryView: 'simulate' })
    expect(find('agent')).toEqual(['Chat with an agent', 'Start a new chat with the agent', 'AI agent', 'Stop the agent', 'Agent loop', 'Spawn sub-agents'])
    // Basic's list is what it was: Enter on the first row opens the chat; before, it armed the "Agent loop" shape.
    useUI.setState({ appMode: 'basic', factoryView: 'build' })
    expect(find('agent')).toEqual([...chat, 'Agent loop', 'AI agent', 'Spawn sub-agents'])
    expect(find('agents').slice(0, 3)).toEqual(chat)
    expect(find('Agent')[0]).toBe('Chat with an agent')
    // The one that can run comes before the one that cannot, as everywhere.
    working = true
    expect(find('agent').slice(0, 3)).toEqual(['Chat with an agent', 'Stop the agent', 'Start a new chat with the agent'])
    working = false
    // The letters that matched in the title are still the ones marked.
    expect(commands(paletteRows(agent, 'agent'))[0].positions).toEqual([13, 14, 15, 16, 17])
    // A name counts typed out whole. Until then, and for more words, the list is what it was, in both interfaces.
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      expect(find('age')[0], appMode).toBe('Agent loop')
      expect(find('agent loop'), appMode).toEqual(['Agent loop'])
      expect(find('stop agent'), appMode).toEqual(['Stop the agent'])
      expect(find('new agent chat'), appMode).toEqual(['Start a new chat with the agent'])
    }
  })

  it('marks which letters of the title matched, and names the group on each row', () => {
    const [row] = commands(paletteRows(COMMANDS, 'top'))
    expect(row.positions).toEqual([0, 1, 2])
    expect(row.showGroup).toBe(true)
  })

  it('has nothing to show for a query that matches nothing', () => {
    expect(paletteRows(COMMANDS, 'zzzz')).toEqual([])
  })

  it('caps the list', () => {
    const many: Command[] = Array.from({ length: 400 }, (_, i) => ({
      id: `x.${i}`,
      title: `Example ${i}`,
      group: 'Edit',
      run: () => {},
    }))
    expect(paletteRows(many, 'example')).toHaveLength(MAX_RESULTS)
    expect(paletteRows(many, '')).toHaveLength(401)
    // How many more were found is told with the rows; with nothing typed the list holds every one.
    expect(['example', 'example 399', ''].map((typed) => paletteSearch(many, typed).more)).toEqual([400 - MAX_RESULTS, 0, 0])
  })
})

describe('the own commands of the AI factory views', () => {
  /** Which views' commands can run: the gate `registerViewCommands` puts on each, without the store behind it. */
  let open: 'build' | 'story' = 'build'
  const of = (view: 'build' | 'story', id: string, title: string): Parameters<typeof splitDefs>[0][number] => ({
    id,
    title,
    group: 'Factory',
    run: () => {},
    enabled: () => open === view,
    meta: { only: 'factory', view, unavailable: () => (open === view ? undefined : `Go to ${view === 'build' ? 'Build' : 'Story'} first`) },
  })
  const views: Command[] = splitDefs([
    { id: 'run.stepForward', title: 'Next step', group: 'Factory', run: () => {} },
    of('story', 'story.nextProblem', 'Go to the next step that cannot happen'),
    of('story', 'story.caption', 'Write this step’s caption'),
    of('build', 'build.finding.next', 'Go to the next thing to fix'),
    { id: 'view.top', title: 'Top view', group: 'View', run: () => {} },
  ])
  // The palette asks the store which view is open: the app starts in AI factory with Build open.

  it('lets a command of a view that is not open sink below everything that can run here, and still finds it', () => {
    open = 'build'
    const rows = commands(paletteRows(views, 'next'))
    expect(rows.map((row) => row.command.id)).toEqual(['run.stepForward', 'build.finding.next', 'story.nextProblem'])
    expect(rows[2]).toMatchObject({ enabled: false, blocked: true, hint: 'Go to Story first', otherView: true })
    // A command of the open view, and one that is no view's, are not marked: their chords are printed.
    expect(rows[0].otherView).toBeUndefined()
    expect(rows[1].otherView).toBeUndefined()
    // With nothing else to offer it is the first row, greyed, and says where to go.
    expect(commands(paletteRows(views, 'caption'))[0]).toMatchObject({ enabled: false, hint: 'Go to Story first' })
  })

  it('names the view on a row of a view’s own command, in a search and while browsing', () => {
    const [step, , problem] = commands(paletteRows(views, 'next'))
    expect(step).toMatchObject({ showGroup: true, groupName: 'Factory' })
    expect(problem).toMatchObject({ showGroup: true, groupName: 'Story' })
    const browsing = commands(paletteRows(views, ''))
    expect(browsing.find((row) => row.command.id === 'run.stepForward')).toMatchObject({ showGroup: false, groupName: 'Factory' })
    expect(browsing.find((row) => row.command.id === 'build.finding.next')).toMatchObject({ showGroup: true, groupName: 'Build' })
    expect(browsing.find((row) => row.command.id === 'view.top')).toMatchObject({ showGroup: false, groupName: 'View' })
  })

  it('browses a group with the open view’s own commands before the other views’, and one heading for them all', () => {
    const rows = paletteRows(views, '')
    expect(rows.filter((row) => row.type === 'heading').map((row) => row.title)).toEqual(['View', 'Factory'])
    expect(commands(rows).map((row) => row.command.id)).toEqual(['view.top', 'run.stepForward', 'build.finding.next', 'story.nextProblem', 'story.caption'])
  })

  it('browses the views that are not open in the order of the views, whatever order the registry has them in', () => {
    const one = (view: 'build' | 'story' | 'simulate' | 'observe', id: string): Parameters<typeof splitDefs>[0][number] => ({
      id,
      title: id,
      group: 'Factory',
      run: () => {},
      meta: { only: 'factory', view },
    })
    // As the registry has them when Observe's module finished loading first and Build's last.
    const loadedAnyhow: Command[] = splitDefs([
      one('observe', 'observe.trace'),
      { id: 'run.stepForward', title: 'Next step', group: 'Factory', run: () => {} },
      one('simulate', 'simulate.push'),
      one('story', 'story.record'),
      one('observe', 'observe.nextWork'),
      one('build', 'build.fix'),
    ])
    const browsed = () => commands(paletteRows(loadedAnyhow, '')).map((row) => row.command.id)
    expect(browsed()).toEqual(['run.stepForward', 'build.fix', 'story.record', 'simulate.push', 'observe.trace', 'observe.nextWork'])
    useUI.setState({ factoryView: 'simulate' })
    expect(browsed()).toEqual(['run.stepForward', 'simulate.push', 'build.fix', 'story.record', 'observe.trace', 'observe.nextWork'])
    useUI.setState({ factoryView: 'observe' })
    expect(browsed()).toEqual(['run.stepForward', 'observe.trace', 'observe.nextWork', 'build.fix', 'story.record', 'simulate.push'])
  })

  it('leaves them out in Basic, where no view is open: a word finds what it found before there were views', () => {
    useUI.setState({ appMode: 'basic' })
    expect(commands(paletteRows(views, 'next')).map((row) => row.command.id)).toEqual(['run.stepForward'])
    expect(paletteRows(views, 'caption')).toEqual([])
    expect(commands(paletteRows(views, '')).map((row) => row.command.id)).toEqual(['view.top', 'run.stepForward'])
    // One that was run in AI factory a moment ago is not under Recent either.
    expect(commands(paletteRows(views, '', ['story.caption', 'view.top'])).map((row) => row.key)).toEqual(['recent:view.top', 'view.top', 'run.stepForward'])
    useUI.setState({ appMode: 'factory' })
    expect(commands(paletteRows(views, 'caption')).map((row) => row.command.id)).toEqual(['story.caption'])
  })

  it('takes the apostrophe a keyboard types for the one a title is written with, and the other way round', () => {
    // "Write this step’s caption" is written with the typographic apostrophe; people type the plain one.
    const typed = commands(paletteRows(views, "step's caption"))
    expect(typed.map((row) => row.command.id)).toEqual(['story.caption'])
    // The letters that are lit are the title's own: "step’s" and "caption", not the space between them.
    expect(typed[0].positions).toEqual([11, 12, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23, 24])
    expect(commands(paletteRows(views, 'write this step\'s caption')).map((row) => row.command.id)).toEqual(['story.caption'])
    expect(commands(paletteRows(views, 'step’s')).map((row) => row.command.id)).toEqual(['story.caption'])
    // A title written with the plain one is found by the typographic one, as pasted from a document.
    const plain: Command[] = splitDefs([{ id: 'story.caption', title: "Write this step's caption", group: 'Factory', run: () => {} }])
    expect(commands(paletteRows(plain, 'step’s caption'))).toHaveLength(1)
  })

  it('finds “Show this view’s panel” by typing view\'s, in the list of every view', () => {
    const shared: Command[] = splitDefs([
      { id: 'factory.panel', title: 'Show this view’s panel', group: 'Factory', keys: ['Shift+J'], run: () => {}, meta: { only: 'factory' } },
      { id: 'factory.dock', title: DOCK_TITLE, group: 'Factory', keys: ['Y'], run: () => {}, meta: { only: 'factory' } },
      { id: 'view.top', title: 'Top view', group: 'View', run: () => {} },
    ])
    for (const factoryView of ['build', 'story', 'simulate', 'observe'] as const) {
      useUI.setState({ appMode: 'factory', factoryView })
      const typed = commands(paletteRows(shared, "view's"))
      expect(typed.map((row) => row.command.id), factoryView).toEqual(['factory.panel'])
      // The letters lit are the title's own, the typographic apostrophe among them.
      expect(typed[0].positions, factoryView).toEqual([10, 11, 12, 13, 14, 15])
      expect(commands(paletteRows(shared, 'view’s')).map((row) => row.command.id), factoryView).toEqual(['factory.panel'])
    }
  })
})

describe('nextCommandIndex', () => {
  const rows = paletteRows(COMMANDS, '', ['view.top'])
  // 0 heading Recent, 1 Top view, 2 heading Insert, 3 … 6 the insert commands, 7 heading Edit, …

  it('skips headings in the direction of travel', () => {
    expect(nextCommandIndex(rows, -1, 1)).toBe(1)
    expect(nextCommandIndex(rows, 1, 1)).toBe(3)
    expect(nextCommandIndex(rows, 3, -1)).toBe(1)
  })

  it('stops at the ends of the list', () => {
    expect(nextCommandIndex(rows, 1, -1)).toBe(1)
    expect(nextCommandIndex(rows, rows.length - 1, 1)).toBe(rows.length - 1)
    expect(nextCommandIndex(rows, 3, 100)).toBe(rows.length - 1)
    expect(nextCommandIndex(rows, 5, -100)).toBe(1)
  })

  it('has nowhere to go without commands', () => {
    expect(nextCommandIndex([], 0, 1)).toBe(-1)
    expect(nextCommandIndex([{ type: 'heading', key: 'h', title: 'Empty' }], 0, 1)).toBe(-1)
  })
})
