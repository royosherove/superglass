import { afterEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { aboutRow, paletteRows } from '../../commands/palette/model'
import type { PaletteItem } from '../../commands/palette/model'
import { acrossJoinedSays, acrossKeptSays, acrossLockedSays } from '../../commands/layerSend'
import { keyWord, registerCommands, setSingleKeysEnabled, shortcutLabel, unregisterCommands } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { closedWithChanges, notOpenAgain } from '../../docTabs/words'
import { bringsItBack, MENU, NAME_LIST, SHAPE, SHEET_NAMES, THE_CHAT, THE_NAME, TYPE_ADDS_A_SHAPE } from '../../factory/words/leanLines'
import { ACTIONS, offered, read } from '../../pointer/gestures'
import type { Gestures } from '../../pointer/gestures'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import { contextHint } from '../chrome/hints'
import type { HintContext } from '../chrome/hints'
import { keyNames } from '../chrome/keyNames'
import { forgetClassicBars, layRewording, saidInUse, setClassicBars } from '../chrome/leanPlace'
import { asWhereNoFolderCame, pressedWordsFailed, toolLineFailed } from '../chrome/leanStands'
import { dragsInSimpleWords, footInSimpleWords, inSimpleWords, layerChangeInSimpleWords, startSimpleWords } from './simpleWords'

/*
 * The one way from the simple UI's lines to the table of rewordings: the words it hands the table, as they
 * stand at the moment a sentence is said. The table's own cases hold every row (src/factory/words/reworded.test.ts).
 */

/** The words that the tool line holds for what is pressed, as a case says them, and what the rule was asked: the rule has its own rows (./pressed.test.ts). */
const onLine = vi.hoisted(() => ({ words: [] as string[], asked: [] as unknown[][] }))
vi.mock('./pressed', () => ({
  pressedWords: (...asked: unknown[]) => {
    onLine.asked.push(asked)
    return onLine.words
  },
}))

const REOPEN = 'file.reopenPrevious'
const KEPT = 'The previous one is kept: File, Reopen previous.'
/** The Hand tool's command as the app has it, and two sentences of the status bar that the tool line turns. */
const HAND = 'tool.hand'
const AT_REST = 'Press / to add a shape by its name, or double-click the stage and type.'
const HAND_SAYS = 'Drag to pan. Scroll to zoom.'

/** Two commands as the app has them, by their second lines to the letter: one that can run, and one that waits and says why. */
const CHAT = 'agent.chat'
const CANVAS = 'view.canvas'
const CHAT_DOES = 'Opens the Agent tab, ready to type. Again for Design'
const CANVAS_DOES = 'Grid size, shadows, labels and the icon set, in the Design tab'
const WAITS = 'Press More on the card or open the Simulate tab first'
const stoodIn = (): Command[] =>
  splitDefs([
    { id: CHAT, title: 'Chat with an agent', group: 'Agent', run: () => {}, meta: { hint: CHAT_DOES } },
    { id: CANVAS, title: 'More canvas properties…', group: 'View', run: () => {}, enabled: () => false, meta: { hint: CANVAS_DOES, unavailable: () => WAITS } },
  ])
/** The row of the list of commands for a command, found by its whole title. */
const rowOf = (commands: readonly Command[], id: string): PaletteItem => paletteRows(commands, commands.find((one) => one.id === id)!.title).find((row): row is PaletteItem => row.type === 'command' && row.command.id === id)!

afterEach(() => {
  onLine.words = []
  onLine.asked = []
  unregisterCommands([REOPEN, CHAT, CANVAS, HAND])
  layRewording(null)
  resetTypedLetters()
  setSingleKeysEnabled(true)
  startShell('full')
  useUI.setState({ showUI: true })
  asWhereNoFolderCame()
})

describe('a sentence of the classic UI in the simple UI’s words', () => {
  it('is handed the word of “Menu”, the drawing’s name and its row “Recent”; and the key of “Reopen previous diagram” as the registry prints it, while that command has one', () => {
    expect(inSimpleWords('Unlock it from the Edit menu.')).toBe(`Unlock it from ${MENU}, Edit.`)
    expect(inSimpleWords(KEPT)).toBe(`The previous one is kept: ${THE_NAME}, ${NAME_LIST.recent}.`)
    registerCommands([{ id: REOPEN, title: 'Reopen previous diagram', group: 'File', keys: ['Alt+Mod+Z'], run: () => {} }])
    const key = shortcutLabel(REOPEN)
    expect(key).toBeDefined()
    expect(inSimpleWords(KEPT)).toBe(`The previous one is kept: ${THE_NAME}, ${NAME_LIST.recent}. ${bringsItBack(key!)}`)
  })

  it('says a drawing’s name as the person gave it, whatever words of the classic UI it holds: the tabs that did not open again, each by its name', () => {
    const said = notOpenAgain(['browser', 'browser'], ['All tabs are open', 'The Edit menu'])
    expect(said).toContain('“All tabs are open”, “The Edit menu”')
    expect(inSimpleWords(said)).toBe(said)
  })

  it('says a closed drawing’s name whole between its marks, though the name holds a closing mark and words of the classic UI behind it; the road to its changes is the simple UI’s', () => {
    expect(inSimpleWords(closedWithChanges('Plan” tabs are open “B'))).toBe(`“Plan’ tabs are open ‘B” is closed. Its changes are kept: ${THE_NAME}, ${NAME_LIST.recent}.`)
  })

  it('hands the foot line’s sentence the same words', () => {
    expect(footInSimpleWords('Showing only 30 of 42 shapes. Unlock it from the Edit menu.')).toBe(`Unlock it from ${MENU}, Edit.`)
  })

  it('is handed the word of “Shape…” and the Hand tool’s own title where the tool line stands, and neither where it does not: in the classic UI, with the interface hidden, and where the tool line failed, the two sentences are the classic ones', () => {
    registerCommands([{ id: HAND, title: 'Hand tool', group: 'Tools', keys: ['H'], run: () => {} }])
    const both = () => [inSimpleWords(AT_REST), inSimpleWords(HAND_SAYS)]
    const byToolLine = [`Press “${SHAPE}” or / to add a shape by its name, or double-click the stage and type.`, 'Hand tool: drag to pan. Scroll to zoom. Esc goes back to selecting.']
    expect(both(), 'the classic UI').toEqual([AT_REST, HAND_SAYS])
    startShell('lean')
    // Build's sentence names the button where a letter runs its shortcut.
    chooseTypedLetters('shortcuts')
    expect(both(), 'the simple UI, its tool line standing').toEqual(byToolLine)
    expect(footInSimpleWords(AT_REST), 'the foot’s sentence').toBe(byToolLine[0])
    useUI.setState({ showUI: false })
    expect(both(), 'the interface hidden').toEqual([AT_REST, HAND_SAYS])
    useUI.setState({ showUI: true })
    expect(both(), 'shown again').toEqual(byToolLine)
    toolLineFailed()
    expect(both(), 'the tool line failed').toEqual([AT_REST, HAND_SAYS])
  })

  it('is handed the clause that typing adds a shape where a typed letter starts the name of a shape and the tool line stands: Build’s sentence on an empty drawing says it, at the foot too; given the letters to the shortcuts and with single-key shortcuts off the sentence names “Shape…” before the key; in a place where a run is read it says what it says in Build; with the interface hidden, where the tool line failed and in the classic UI it is the classic sentence', () => {
    const typed = `${TYPE_ADDS_A_SHAPE}, or double-click the stage and type.`
    const byShape = `Press “${SHAPE}” or / to add a shape by its name, or double-click the stage and type.`
    const says = () => [inSimpleWords(AT_REST), footInSimpleWords(AT_REST)]
    expect(typed).toBe('Type to add a shape by its name, or double-click the stage and type.')
    expect(says(), 'the classic UI').toEqual([AT_REST, AT_REST])
    startShell('lean')
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    expect(says(), 'a letter starts a name').toEqual([typed, typed])
    chooseTypedLetters('shortcuts')
    expect(says(), 'the letters run shortcuts').toEqual([byShape, byShape])
    chooseTypedLetters('shape')
    setSingleKeysEnabled(false)
    expect(says(), 'single-key shortcuts off').toEqual([byShape, byShape])
    setSingleKeysEnabled(true)
    useUI.setState({ factoryView: 'simulate' })
    expect(says(), 'a run is read').toEqual([typed, typed])
    useUI.setState({ factoryView: 'build' })
    expect(says(), 'back where a drawing is made').toEqual([typed, typed])
    useUI.setState({ showUI: false })
    expect(says(), 'the interface hidden').toEqual([AT_REST, AT_REST])
    useUI.setState({ showUI: true })
    toolLineFailed()
    expect(says(), 'the tool line failed').toEqual([AT_REST, AT_REST])
  })

  it('is handed the Enter key by the word of this keyboard, the key that opens a name in place, where names lead: in the simple UI in Build and on a plain diagram, whatever is selected; in a place where a run is read, and in the classic UI, the sentence of Enter and the options is as it is written', () => {
    const OPENS = 'Enter opens its options.'
    const says = () => [inSimpleWords(OPENS), footInSimpleWords(OPENS)]
    const place = useUI.getState()
    try {
      expect(says(), 'the classic UI').toEqual([OPENS, OPENS])
      startShell('lean')
      useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] } })
      expect(says(), 'Build, nothing selected').toEqual(['Enter opens its name.', 'Enter opens its name.'])
      useUI.setState({ selection: { nodeIds: ['a', 'b'], edgeIds: [] } })
      expect(says(), 'Build, two shapes selected').toEqual(['Enter opens its name.', 'Enter opens its name.'])
      useUI.setState({ appMode: 'basic' })
      expect(says(), 'a plain diagram').toEqual(['Enter opens its name.', 'Enter opens its name.'])
      useUI.setState({ appMode: 'factory', factoryView: 'observe' })
      expect(says(), 'Observe').toEqual([OPENS, OPENS])
    } finally {
      useUI.setState({ appMode: place.appMode, factoryView: place.factoryView, selection: place.selection })
    }
  })

  it('hands the foot line that the tool line holds the word which opens what the pressed shape does in a run, by the rule of that line’s words, asked for the open place and what is selected: the foot’s sentence then ends before the key that edits it; a message keeps the key; and with no such word on the line the foot’s sentence is whole', () => {
    const BUILD_SAYS = '/ adds the next shape, joined to this one. Enter opens its options. Shift+Q edits what it does in a run.'
    const WHOLE = `Enter opens its name. “${SHAPE}” or / adds the next shape, joined to this one. Shift+Q edits what it does in a run.`
    const place = useUI.getState()
    try {
      startShell('lean')
      const selection = { nodeIds: ['a'], edgeIds: [] }
      useUI.setState({ appMode: 'factory', factoryView: 'build', selection })
      onLine.words = ['rename', 'delete', 'more']
      expect(footInSimpleWords(BUILD_SAYS), 'no such word on the line').toBe(WHOLE)
      expect(onLine.asked.at(-1)).toEqual(['build', selection])
      onLine.words = ['rename', 'does', 'delete', 'more']
      expect([footInSimpleWords(BUILD_SAYS), inSimpleWords(BUILD_SAYS)], 'the word on the line').toEqual([`Enter opens its name. “${SHAPE}” or / adds the next shape, joined to this one.`, WHOLE])
    } finally {
      useUI.setState({ appMode: place.appMode, factoryView: place.factoryView, selection: place.selection })
    }
  })

  it('hands the foot line the word of pressed connectors that opens what a connector is in a run, as it hands a shape’s: the foot’s sentence of one connector is then the label’s alone; a message keeps the key; and with no such word on the line the foot’s sentence is whole', () => {
    const CONNECTOR_SAYS = 'Enter opens its options. Shift+Q edits what it does in a run. ⇧⏎ labels it.'
    const WHOLE = 'Enter opens its label. Shift+Q edits what it does in a run.'
    const place = useUI.getState()
    try {
      startShell('lean')
      const selection = { nodeIds: [], edgeIds: ['ab'] }
      useUI.setState({ appMode: 'factory', factoryView: 'build', selection })
      onLine.words = ['delete', 'more']
      expect(footInSimpleWords(CONNECTOR_SAYS), 'no such word on the line').toBe(WHOLE)
      expect(onLine.asked.at(-1)).toEqual(['build', selection])
      onLine.words = ['is', 'look', 'delete', 'more']
      expect([footInSimpleWords(CONNECTOR_SAYS), inSimpleWords(CONNECTOR_SAYS)], 'the word on the line').toEqual(['Enter opens its label.', WHOLE])
    } finally {
      useUI.setState({ appMode: place.appMode, factoryView: place.factoryView, selection: place.selection })
    }
  })

  it('with several shapes pressed in Build, where the tool line holds “What it does”, the foot line does not say that panel’s key: the key is Build’s whole sentence there, and the foot says nothing; a message keeps the key; the same of several connectors and “What it is”; and where the line holds no such word, as with a connector pressed beside the shapes, the foot says the key as it did', () => {
    const KEY_ALONE = 'Shift+Q edits what it does in a run.'
    const place = useUI.getState()
    try {
      startShell('lean')
      const selection = { nodeIds: ['a', 'b'], edgeIds: [] }
      useUI.setState({ appMode: 'factory', factoryView: 'build', selection })
      onLine.words = ['putIn', 'does', 'look', 'delete', 'more']
      expect([footInSimpleWords(KEY_ALONE), inSimpleWords(KEY_ALONE)], 'the word on the line').toEqual(['', KEY_ALONE])
      expect(onLine.asked.at(-1)).toEqual(['build', selection])
      onLine.words = ['is', 'look', 'delete', 'more']
      expect(footInSimpleWords(KEY_ALONE), 'several connectors').toBe('')
      onLine.words = ['putIn', 'delete', 'more']
      expect(footInSimpleWords(KEY_ALONE), 'no such word on the line').toBe(KEY_ALONE)
    } finally {
      useUI.setState({ appMode: place.appMode, factoryView: place.factoryView, selection: place.selection })
    }
  })

  it('is handed “Look”, the name of the part that holds the look of what is pressed, where the line holds the tools of what is pressed: the hint of several connectors and the sentence of a shape with nothing written on it then name it, to the letter; with classic bars here, after a fault of the words and in the classic UI the bar stands, and each is as it is written', () => {
    const AS_WRITTEN = ['Restyle them together from the toolbar. Press Delete to remove them.', 'Nothing is written on this shape. Its name stands under it: the chip on the bar colours it.']
    const says = () => AS_WRITTEN.map(inSimpleWords)
    const place = useUI.getState()
    try {
      startShell('lean')
      useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: ['ab', 'bc'] } })
      expect(says()).toEqual(['Restyle them together from “Look”. Press Delete to remove them.', 'Nothing is written on this shape. Its name stands under it: “Look” colours it.'])
      setClassicBars('build', true)
      expect(says(), 'classic bars here').toEqual(AS_WRITTEN)
      setClassicBars('build', false)
      pressedWordsFailed()
      expect(says(), 'after a fault of the words').toEqual(AS_WRITTEN)
      startShell('full')
      expect(says(), 'the classic UI').toEqual(AS_WRITTEN)
    } finally {
      forgetClassicBars()
      useUI.setState({ appMode: place.appMode, factoryView: place.factoryView, selection: place.selection })
    }
  })
  it('names the Hand by whatever title its command has, and leaves the Hand’s sentence as it is where that command is not registered', () => {
    startShell('lean')
    expect(inSimpleWords(HAND_SAYS)).toBe(HAND_SAYS)
    registerCommands([{ id: HAND, title: 'Pan tool', group: 'Tools', keys: ['H'], run: () => {} }])
    expect(inSimpleWords(HAND_SAYS)).toBe('Pan tool: drag to pan. Scroll to zoom. Esc goes back to selecting.')
  })

  it('is handed the simple UI’s own names of what stands where the two tabs stood: the chat and the page “Properties”', () => {
    expect(inSimpleWords('Say "add a lego figure" in the Agent tab: it stands up')).toBe(`Say "add a lego figure" in ${THE_CHAT}: it stands up`)
    expect(inSimpleWords('Grid size and shadows, in the Design tab')).toBe(`Grid size and shadows, in ${SHEET_NAMES.properties}`)
  })
})

describe('a sentence that is read outside the two lines, through the door the folder lays as it starts', () => {
  it('reads in the simple UI as the table says it, and in the classic UI as it is written, to the letter: Story’s note, the Settings dialog’s sentence, the tip of Simulate’s line', () => {
    const three: [string, string][] = [
      ['Opens the Agent tab, where you say what the story should tell.', 'Opens the chat, where you say what the story should tell.'],
      ['A drawing’s canvas, grid and icon set are in the Design tab, with nothing selected.', 'A drawing’s canvas, grid and icon set are in Properties, with nothing selected.'],
      ['In the Simulate tab, under Expect', 'On the page “Simulate”, under Expect'],
    ]
    startSimpleWords()
    for (const [classic] of three) expect(saidInUse(classic), 'the classic UI').toBe(classic)
    startShell('lean')
    for (const [classic, simple] of three) expect(saidInUse(classic), 'the simple UI').toBe(simple)
    startShell('full')
    for (const [classic] of three) expect(saidInUse(classic), 'back in the classic UI').toBe(classic)
  })

  it('the list of commands: in the simple UI a command’s second line says “the chat” and “Properties”, and a greyed row says what it does and what it waits for in the simple UI’s words; in the classic UI both rows read as they are written', () => {
    const commands = stoodIn()
    registerCommands(commands)
    startSimpleWords()
    const classic = [rowOf(commands, CHAT), rowOf(commands, CANVAS)]
    expect(classic.map((row) => [row.hint, aboutRow(row)])).toEqual([
      [CHAT_DOES, CHAT_DOES],
      [WAITS, `${CANVAS_DOES}. ${WAITS}.`],
    ])
    startShell('lean')
    const simple = [rowOf(commands, CHAT), rowOf(commands, CANVAS)]
    expect(simple.map((row) => [row.hint, aboutRow(row)])).toEqual([
      ['Opens the chat, ready to type. Again puts it away', 'Opens the chat, ready to type. Again puts it away'],
      ['Press More on the card or open the page “Simulate” first', 'Grid size, shadows, labels and the icon set, in Properties. Press More on the card or open the page “Simulate” first.'],
    ])
  })
})

describe('what a drag says while it holds a thing over the layer beside', () => {
  it('reads in the simple UI as it is written, to the letter, on the tool line and on the foot line, for a Mac and for any other keyboard', () => {
    const [web, data] = [{ name: 'Web' }, { name: 'Data' }]
    for (const key of [keyWord('Mod', 'mac'), keyWord('Mod', 'other')]) {
      for (const says of [acrossJoinedSays(data, web, key), acrossKeptSays(web, key), acrossLockedSays(data, web)]) {
        expect([inSimpleWords(says), footInSimpleWords(says)]).toEqual([says, says])
      }
    }
  })
})

describe('what the 3D view says of the way to another layer, to a selected zone and to several shapes', () => {
  it('reads in the simple UI as it is written, to the letter, on the tool line and on the foot line, for a Mac and for any other keyboard', () => {
    const selections = [
      { nodes: 1, edges: 0, onlyKind: 'zone' },
      { nodes: 3, edges: 1 },
    ] as const
    for (const isMac of [true, false]) {
      for (const selection of selections) {
        const says = contextHint({ tool: 'select', gesture: null, viewMode: '3d', editing: false, placing: null, selection, empty: false, keys: keyNames(isMac) })
        expect(says).toContain('to another layer.')
        expect([inSimpleWords(says), footInSimpleWords(says)]).toEqual([says, says])
      }
    }
  })
})

describe('what the 3D view says at rest of a drag onto the sheet of the layer beside', () => {
  it('reads in the simple UI as it is written, to the letter, on the tool line and on the foot line, for one plain shape, a zone and several shapes', () => {
    const selections = [
      { nodes: 1, edges: 0, onlyKind: 'box', besideTakes: true },
      { nodes: 1, edges: 0, onlyKind: 'zone', besideTakes: true },
      { nodes: 3, edges: 1, besideTakes: true },
    ] as const
    for (const isMac of [true, false]) {
      for (const selection of selections) {
        const says = contextHint({ tool: 'select', gesture: null, viewMode: '3d', editing: false, placing: null, selection, empty: false, keys: keyNames(isMac) })
        expect(says).toContain('the sheet beside')
        expect([inSimpleWords(says), footInSimpleWords(says)]).toEqual([says, says])
      }
    }
  })
})

describe('the foot line’s one sentence of a selection that can change its layer in the 3D view', () => {
  const zone = { nodes: 1, edges: 0, onlyKind: 'zone' } as const
  const shape = { nodes: 1, edges: 0, onlyKind: 'box' } as const
  const several = { nodes: 3, edges: 1 }
  const written = (selection: HintContext['selection'], isMac: boolean, viewMode: HintContext['viewMode'] = '3d'): string =>
    contextHint({ tool: 'select', gesture: null, viewMode, editing: false, placing: null, selection, empty: false, keys: keyNames(isMac) })

  it('is the drag onto the sheet beside for a zone, one plain shape and several shapes with a layer beside, and the way by Shift for a zone and several shapes with none, in the simple UI’s words, for a Mac and for any other keyboard', () => {
    const SHORT: ReadonlyArray<readonly [HintContext['selection'], string]> = [
      [{ ...zone, besideTakes: true }, 'Drag it onto the sheet beside and its shapes go with it.'],
      [{ ...shape, besideTakes: true }, 'Drag it onto the sheet beside to move it to that layer.'],
      [{ ...several, besideTakes: true }, 'Drag them to the sheet beside to move them to that layer.'],
      [zone, 'Hold Shift and drag up or down to move it and its shapes to another layer.'],
      [several, 'Hold Shift and drag up or down to move them to another layer.'],
    ]
    for (const isMac of [true, false]) {
      const said = SHORT.map(([selection]) => layerChangeInSimpleWords(written(selection, isMac), keyNames(isMac)))
      expect(said).toEqual(SHORT.map(([, short]) => short))
      expect(said).toEqual(SHORT.map(([, short]) => footInSimpleWords(short)))
    }
  })

  it('is nothing for a line of today: the flat view, a lock, one plain shape with no layer beside', () => {
    for (const isMac of [true, false]) {
      const today = [written(zone, isMac, '2d'), written(several, isMac, '2d'), written({ ...zone, locked: true }, isMac), written({ nodes: 3, edges: 0, locked: true }, isMac), written(shape, isMac)]
      expect(today.map((line) => layerChangeInSimpleWords(line, keyNames(isMac)))).toEqual(today.map(() => null))
    }
  })
})

describe('the foot line’s sentence of the two drags, by a person’s own arrangement of the pointer', () => {
  /** Every arrangement that the pointer’s own table accepts (src/pointer/gestures.ts): what is kept and read back as itself. */
  const ARRANGEMENTS: Gestures[] = offered('pan')
    .flatMap((pan) => offered('orbit').flatMap((orbit) => offered('box').map((box) => ({ pan, orbit, box }))))
    .filter((one) => ACTIONS.every((action) => read(one)[action] === one[action]))
  /** The sentence on a Mac, by the gesture that selects and the gesture that moves the view. */
  const ON_A_MAC: Record<string, string> = {
    'modDrag selects, drag moves': 'Cmd-drag on empty space selects several; drag on empty space moves the view.',
    'modDrag selects, rightDrag moves': 'Cmd-drag on empty space selects several; right-drag moves the view.',
    'drag selects, modDrag moves': 'Drag on empty space selects several; Cmd-drag on empty space moves the view.',
    'drag selects, rightDrag moves': 'Drag on empty space selects several; right-drag moves the view.',
  }
  const selectsAndMoves = ({ box, pan }: Gestures): string => `${box} selects, ${pan} moves`

  it('names the drag that selects several first and then the drag that moves the view, under each arrangement that the table accepts, with Cmd on a Mac and Ctrl elsewhere', () => {
    expect(ARRANGEMENTS.map(selectsAndMoves).sort()).toEqual(Object.keys(ON_A_MAC).sort())
    for (const gestures of ARRANGEMENTS) {
      expect(dragsInSimpleWords(gestures, 'Cmd')).toBe(ON_A_MAC[selectsAndMoves(gestures)])
      expect(dragsInSimpleWords(gestures, 'Ctrl')).toBe(ON_A_MAC[selectsAndMoves(gestures)].replaceAll('Cmd', 'Ctrl'))
    }
  })

  it('holds no phrase of the table of rewordings: the table would leave each of them to the letter (a guard)', () => {
    for (const gestures of ARRANGEMENTS) {
      for (const mod of ['Cmd', 'Ctrl']) {
        const says = dragsInSimpleWords(gestures, mod)
        expect([inSimpleWords(says), footInSimpleWords(says)]).toEqual([says, says])
      }
    }
  })
})
