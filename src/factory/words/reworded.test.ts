import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf } from '../../testing/imports'
import { NOW_SIMPLE_AGAIN, nowSimple } from './shellSwitch'
import { FOOT_REWORDINGS, LET_THROUGH, PARTS, reworded, rewordedFoot, REWORDINGS } from './reworded'

/*
 * The table of rewordings of the simple UI (UI-v2): no sentence shown there names a part that the simple UI
 * does not show. Held from the table itself and from the text of every source file of the app.
 */

const MENU = 'Menu'
/** The words the table is handed, as the lines' folder hands them on a Mac where no tool line stands: neither the word of that line's first button nor the Hand's name, nor the word that opens the look of what is pressed. */
const HANDED = { menu: MENU, name: 'the drawing’s name', recent: 'Recent', back: '⌥⌘Z brings it back.', chat: 'the chat', properties: 'Properties', shape: '', hand: '', enter: '', does: '', look: '', typing: '' }
const says = (sentence: string): string => reworded(sentence, HANDED)
/** The same where the tool line stands: both are handed in. */
const BY_TOOL_LINE = { ...HANDED, shape: 'Shape…', hand: 'Hand tool' }
const saysByToolLine = (sentence: string): string => reworded(sentence, BY_TOOL_LINE)
/** The same where that line holds the tools of what is pressed: the name of the part that holds its look is handed in too. */
const saysWithNoBar = (sentence: string): string => reworded(sentence, { ...BY_TOOL_LINE, look: 'Look' })
/** The same where Enter opens the name of the one pressed thing: the key is handed in, as the simple UI writes it. */
const saysWhereTheNameLeads = (sentence: string): string => reworded(sentence, { ...BY_TOOL_LINE, enter: 'Return' })
/** The same on a keyboard that says Enter: the word of the key is the classic sentence's own. */
const saysWhereTheNameLeadsOffAMac = (sentence: string): string => reworded(sentence, { ...BY_TOOL_LINE, enter: 'Enter' })
/** The parts that the simple UI does not show, which a sentence names. */
const namesAway = (sentence: string): string[] => PARTS.filter((part) => !part.shown && part.named.test(sentence)).map((part) => part.part)

/** Every source file under src that is no test, by its path from the repository's root. */
function sources(folder = 'src'): string[] {
  return readdirSync(new URL(`../../../${folder}`, import.meta.url), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(`${folder}/${entry.name}`) : /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [`${folder}/${entry.name}`] : []))
}
/** A file as it is written, without its comments, line by line. */
const written = (file: string): string[] =>
  readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1')
    .split('\n')
    .map((line) => line.trim())

describe('the table of rewordings of the simple UI', () => {
  it('passes every string that the status bar’s hints write: after the table none names a part that the simple UI does not show', () => {
    const hints = written('src/ui/chrome/hints.ts').filter((line) => /['"`]/.test(line))
    expect(hints.filter((line) => namesAway(line).length > 0).length).toBe(7)
    expect(hints.filter((line) => namesAway(saysWithNoBar(line)).length > 0)).toEqual([])
  })

  it('walks the sources: every written line of the app that names a part which the simple UI does not show is changed by the table, or is let through by words of its own', () => {
    const left: string[] = []
    const used = new Set<RegExp>()
    let met = 0
    for (const file of sources().filter((one) => one !== 'src/factory/words/reworded.ts')) {
      for (const line of written(file)) {
        if (namesAway(line).length === 0) continue
        met += 1
        if (namesAway(saysWithNoBar(line)).length === 0) continue
        const through = LET_THROUGH.find((one) => one.holds.test(line))
        if (through) used.add(through.holds)
        else left.push(`${file}: ${line.slice(0, 160)}`)
      }
    }
    expect(left).toEqual([])
    expect(met).toBeGreaterThan(40)
    // No entry of what is let through stands for nothing, and each says why.
    expect(LET_THROUGH.filter((one) => !used.has(one.holds)).map((one) => one.why)).toEqual([])
    for (const one of LET_THROUGH) expect(one.why.length, String(one.holds)).toBeGreaterThan(20)
  })

  it('says, to the letter: the hints that name a menu, the roads through File and Insert, the list of commands, a view to go to, an open drawing, the part of Properties, and the mode’s end', () => {
    const table: [string, string][] = [
      ['This shape is locked: it stays where it is. Unlock it from the Edit menu to move or resize it.', 'This shape is locked: it stays where it is. Unlock it from Menu, Edit to move or resize it.'],
      ['Open the diagram inside it from the View menu. Drag to move it, press Enter for its options.', 'Open the diagram inside it from Menu, View. Drag to move it, press Enter for its options.'],
      ['These shapes are locked. Unlock them from the Edit menu to change them.', 'These shapes are locked. Unlock them from Menu, Edit to change them.'],
      ['Drag to move them together. Use the Arrange menu to line them up or space them evenly.', 'Drag to move them together. Use Menu, Arrange to line them up or space them evenly.'],
      ['“Checkout” is closed. Its changes are kept: File, Recent diagrams.', '“Checkout” is closed. Its changes are kept: the drawing’s name, Recent. ⌥⌘Z brings it back.'],
      ['open it (File, Recent diagrams) and save it to a file (⌘S).', 'open it (the drawing’s name, Recent) and save it to a file (⌘S).'],
      ['The diagram is kept: File, Reopen previous.', 'The diagram is kept: the drawing’s name, Recent. ⌥⌘Z brings it back.'],
      ['Open it with File, Open.', 'Open it with Menu, File, Open.'],
      ['To open it as a recorded run: File, Open a recorded run.', 'To open it as a recorded run: Menu, File, Open a recorded run.'],
      ['Open it with File, Open diagram.', 'Open it with Menu, File, Open diagram.'],
      ['File, Extensions switches it off or takes it out.', 'Menu, File, Extensions switches it off or takes it out.'],
      ['File, Download the diagram that could not be opened', 'Menu, File, Download the diagram that could not be opened'],
      ['That version is kept: File, Recent diagrams, "Checkout".', 'That version is kept: the drawing’s name, Recent, "Checkout".'],
      ['drop it on the stage or use Insert, Image (⌘I).', 'drop it on the stage or use Menu, Insert, Image (⌘I).'],
      ['find “Use single-key shortcuts” in the palette (⌘K).', 'find “Use single-key shortcuts” in the list of commands (⌘K).'],
      ['Open the tab “Phases” first', 'Go to Phases first'],
      ['No phases yet. Open the tab “Phases” to add them.', 'No phases yet. Go to Phases to add them.'],
      ['9 tabs are open, the most there can be: close one first', '9 drawings are open, the most there can be: close one first'],
      ['There is no tab 3', 'There is no open drawing 3'],
      ['Its colour and glyph are under Factory, with nothing selected.', 'Its colour and glyph are in Properties, under Factory, with nothing selected.'],
      ['Distraction-free build has ended: the windows are back.', 'Distraction-free build has ended.'],
    ]
    for (const [classic, simple] of table) expect(says(classic), classic).toBe(simple)
    expect(new Set(REWORDINGS.map((row) => row.id)).size).toBe(16)
  })

  it('says “Shape…” where a sentence named the shapes on the left or taught the list’s key alone, and names the Hand with its way back, to the letter, where the word of the tool line’s first button and the Hand’s name are handed in: the foot’s five sentences and the clauses of the two cards of an empty drawing; handed neither, where no tool line stands, each is the classic sentence; and said twice, each is said once', () => {
    const table: [string, string][] = [
      // The two hints that named the rail: a plain diagram that is empty, and Build where the list has no key.
      ['Double-click anywhere to add a box. Pick other shapes from the rail on the left.', 'Double-click anywhere to add a box. Pick other shapes from “Shape…”.'],
      ['Double-click to drop a shape and type, or pick a part on the left.', 'Double-click to drop a shape and type, or pick one from “Shape…”.'],
      // Build's sentence on an empty drawing, by either key of the list; and its sentence with one shape selected.
      ['Press / to add a shape by its name, or double-click the stage and type.', 'Press “Shape…” or / to add a shape by its name, or double-click the stage and type.'],
      ['Press ⌘K to add a shape by its name, or double-click the stage and type.', 'Press “Shape…” or ⌘K to add a shape by its name, or double-click the stage and type.'],
      ['/ adds the next shape, joined to this one. Enter opens its options. Shift+Q edits what it does in a run.', '“Shape…” or / adds the next shape, joined to this one. Enter opens its options. Shift+Q edits what it does in a run.'],
      // The Hand's, flat and in 3D, by each way a person has set the wheel.
      ['Drag to pan. Mouse wheel or pinch to zoom.', 'Hand tool: drag to pan. Mouse wheel or pinch to zoom. Esc goes back to selecting.'],
      ['Drag to pan. Scroll to zoom.', 'Hand tool: drag to pan. Scroll to zoom. Esc goes back to selecting.'],
      ['Drag to pan. Pinch or Cmd-scroll to zoom.', 'Hand tool: drag to pan. Pinch or Cmd-scroll to zoom. Esc goes back to selecting.'],
      ['Drag to pan, Option-drag to orbit, mouse wheel or pinch to zoom.', 'Hand tool: drag to pan, Option-drag to orbit, mouse wheel or pinch to zoom. Esc goes back to selecting.'],
      ['Drag to pan, Alt-drag to orbit, scroll to zoom.', 'Hand tool: drag to pan, Alt-drag to orbit, scroll to zoom. Esc goes back to selecting.'],
      // Build's card of an empty drawing: its clause after the list's key and without one.
      ['Or pick a part on the left, or double-click the stage and type.', 'Or pick one from “Shape…” under the drawing, or double-click the stage and type.'],
      ['Pick a part on the left, or double-click the stage and type.', 'Pick one from “Shape…” under the drawing, or double-click the stage and type.'],
    ]
    for (const [classic, simple] of table) expect([says(classic), saysByToolLine(classic), saysByToolLine(saysByToolLine(classic))], classic).toEqual([classic, simple, simple])
    // What the Hand says while Space is held or a drag is under way names no tool to go back from, and a hand-over document's "from the left." names no rail: no row meets them.
    for (const stays of ['Drag to pan. Let go of Space to get your tool back.', 'Drag to pan the view.', 'Drag to pan the view. Ctrl-drag on empty space selects with a box.', 'The steps are read from the left.']) expect(saysByToolLine(stays), stays).toBe(stays)
    // Each row waits for its own word: handed the button's word and no name of the Hand, the Hand's sentence alone stays.
    const noHand = (sentence: string): string => reworded(sentence, { ...BY_TOOL_LINE, hand: '' })
    expect([noHand('Drag to pan. Scroll to zoom.'), noHand('Press / to add a shape by its name, or double-click the stage and type.')]).toEqual(['Drag to pan. Scroll to zoom.', 'Press “Shape…” or / to add a shape by its name, or double-click the stage and type.'])
  })

  it('says that typing adds a shape, to the letter, where the clause of a typed word is handed in: Build’s sentence on an empty drawing by any key of the list, and no key is said; handed no such clause it names “Shape…” before the key, and handed neither word it is the classic sentence; no other sentence is turned by the clause', () => {
    const TYPED = { ...BY_TOOL_LINE, typing: 'Type to add a shape by its name' }
    const typed = 'Type to add a shape by its name, or double-click the stage and type.'
    for (const key of ['/', '⌘K', 'Ctrl+K']) {
      const classic = `Press ${key} to add a shape by its name, or double-click the stage and type.`
      expect([reworded(classic, TYPED), rewordedFoot(classic, TYPED), saysByToolLine(classic), says(classic)], key).toEqual([typed, typed, `Press “Shape…” or ${key} to add a shape by its name, or double-click the stage and type.`, classic])
    }
    // Said a second time it stays.
    expect(reworded(typed, TYPED)).toBe(typed)
    // Build's sentence where the list of commands has no key, the next shape joined to this one and the Hand's say what they said.
    for (const stays of ['Double-click to drop a shape and type, or pick a part on the left.', '/ adds the next shape, joined to this one. Enter opens its options.', 'Drag to pan. Scroll to zoom.']) expect(reworded(stays, TYPED), stays).toBe(saysByToolLine(stays))
  })

  it('says that Return opens the name, to the letter, where that key is handed in: Build’s sentence leads with it; on a plain diagram a shape, a connector, a text, a file shape and a shape with a diagram inside say it, flat and in 3D; the rename’s chord, which would say the same deed, is not said; so the sheet’s row of a double press and the screen reader’s sentence; handed no key each is as it was, and said twice each is said once', () => {
    const table: [string, string][] = [
      // Build: one shape that the next joins, with the key that edits its run and without; one connector, likewise.
      ['/ adds the next shape, joined to this one. Enter opens its options. Shift+Q edits what it does in a run.', 'Return opens its name. “Shape…” or / adds the next shape, joined to this one. Shift+Q edits what it does in a run.'],
      ['/ adds the next shape, joined to this one. Enter opens its options.', 'Return opens its name. “Shape…” or / adds the next shape, joined to this one.'],
      ['Enter opens its options. Shift+Q edits what it does in a run. ⇧⏎ labels it.', 'Return opens its label. Shift+Q edits what it does in a run.'],
      ['Enter opens its options. ⇧⏎ labels it.', 'Return opens its label.'],
      // A plain diagram: a shape, with the rename's chord and without; a connector; a text; a file shape; a shape with a diagram inside; a shape in 3D.
      ['Drag to move it. Double-click or press Enter for its options, ⇧⏎ to rename it. Drag a side dot to connect it.', 'Drag to move it. Double-click for its options, press Return for its name. Drag a side dot to connect it.'],
      ['Drag to move it. Double-click or press Enter for its options. Drag a side dot to connect it.', 'Drag to move it. Double-click for its options, press Return for its name. Drag a side dot to connect it.'],
      [
        "Drag an end along a shape's edge to choose where it attaches, or to its middle to attach automatically. Double-click or press Enter for its options. ⇧⏎ labels it.",
        "Drag an end along a shape's edge to choose where it attaches, or to its middle to attach automatically. Double-click or press Return for its label.",
      ],
      ['Drag to move it. Double-click or press ⇧⏎ to type in it, Enter for its options. Drag a side dot to connect it.', 'Drag to move it. Double-click or press Return to type in it. Drag a side dot to connect it.'],
      ['Drag to move it. Double-click to type in it, Enter for its options. Drag a side dot to connect it.', 'Drag to move it. Double-click or press Return to type in it. Drag a side dot to connect it.'],
      [
        'Drag to move it. Double-click to get its file back, press Enter for its options, ⇧⏎ to rename it. Drag a side dot to connect it.',
        'Drag to move it. Double-click to get its file back, press Return for its name. Drag a side dot to connect it.',
      ],
      ['Press ⌘⏎ to open the diagram inside it. Drag to move it, press Enter for its options.', 'Press ⌘⏎ to open the diagram inside it. Drag to move it, press Return for its name.'],
      ['Open the diagram inside it from the View menu. Drag to move it, press Enter for its options.', 'Open the diagram inside it from Menu, View. Drag to move it, press Return for its name.'],
      [
        'Drag to move it on its layer. Hold Shift and drag up or down to move it to another layer. Drag the upright arrow to lift it. Press Enter for its options.',
        'Drag to move it on its layer. Hold Shift and drag up or down to move it to another layer. Drag the upright arrow to lift it. Press Return for its name.',
      ],
      // Outside the two lines: what a double press on a shape or connector does, in the sheet of keys; and the stage's sentence for a screen reader.
      ['Opens its options.', "Opens a shape's options, and a connector's label in place as Return does."],
      [
        "Press Tab to move through the shapes, Enter for a shape's options, ⇧⏎ to rename it, and the question mark for every keyboard shortcut.",
        "Press Tab to move through the shapes, Return for a shape's name, and the question mark for every keyboard shortcut.",
      ],
      // A sticky note, with the rename's chord and without: the double click edits it as Markdown, and the key types in it.
      ['Drag to move it. Double-click to edit it as Markdown, ⇧⏎ to type in it, Enter for its options.', 'Drag to move it. Double-click to edit it as Markdown, press Return to type in it.'],
      ['Drag to move it. Double-click to edit it as Markdown, Enter for its options.', 'Drag to move it. Double-click to edit it as Markdown, press Return to type in it.'],
    ]
    for (const [classic, simple] of table) expect([saysWhereTheNameLeads(classic), saysWhereTheNameLeads(saysWhereTheNameLeads(classic))], classic).toEqual([simple, simple])
    // Handed “Enter”, as Windows and Linux say the key, each differs by that word alone; and said twice it is said once: no row reads what a row laid.
    for (const [classic, simple] of table) {
      const offAMac = simple.replaceAll('Return', 'Enter')
      expect([saysWhereTheNameLeadsOffAMac(classic), saysWhereTheNameLeadsOffAMac(saysWhereTheNameLeadsOffAMac(classic))], classic).toEqual([offAMac, offAMac])
    }
    // The six that a person meets, with “Enter”, to the letter: a shape and a connector in Build, a shape and a text on a plain diagram, the sheet's row of a double press, the screen reader's sentence.
    expect(['Enter opens its options.', 'Enter opens its options. ⇧⏎ labels it.', table[11][0], table[8][0], table[13][0], table[14][0]].map(saysWhereTheNameLeadsOffAMac)).toEqual([
      'Enter opens its name.',
      'Enter opens its label.',
      'Open the diagram inside it from Menu, View. Drag to move it, press Enter for its name.',
      'Drag to move it. Double-click or press Enter to type in it. Drag a side dot to connect it.',
      "Opens a shape's options, and a connector's label in place as Enter does.",
      "Press Tab to move through the shapes, Enter for a shape's name, and the question mark for every keyboard shortcut.",
    ])
    // Handed no key, where Enter opens the options, each is as it was: the three that an earlier row changes say what that row makes of them, every other is the classic sentence.
    const asItWas: Record<string, string> = {
      [table[0][0]]: '“Shape…” or / adds the next shape, joined to this one. Enter opens its options. Shift+Q edits what it does in a run.',
      [table[1][0]]: '“Shape…” or / adds the next shape, joined to this one. Enter opens its options.',
      [table[11][0]]: 'Open the diagram inside it from Menu, View. Drag to move it, press Enter for its options.',
    }
    for (const [classic] of table) expect(saysByToolLine(classic), classic).toBe(asItWas[classic] ?? classic)
    // No row of it is asked where the key is not handed in: each holds the key's mark.
    expect(REWORDINGS.filter((row) => row.id === 'R15').map((row) => row.says.includes('$enter'))).toEqual(Array(10).fill(true))
    // Several things, a zone and a locked shape are not told of the key: their sentences are as they were.
    for (const stays of ['Restyle them together from the toolbar. Press Delete to remove them.', 'This shape is locked: it stays where it is. Unlock it from Menu, Edit to move or resize it.']) expect(saysWhereTheNameLeads(stays), stays).toBe(stays)
  })

  it('says of the distraction-free build what it leaves in the simple UI, to the letter: “Only the stage and the two lines under it stay”, with the tool line’s words handed in and without them; the classic line names the status bar and the rail, which are away, and the simple UI’s names no part that is away', () => {
    const classic = 'Only the stage, the shapes on the left and the status bar stay'
    for (const said of [says(classic), saysByToolLine(classic), saysByToolLine(saysByToolLine(classic))]) expect(said).toBe('Only the stage and the two lines under it stay')
    expect([namesAway(classic), namesAway(says(classic))]).toEqual([['the status bar', 'the rail of tools and shapes'], []])
  })

  it('says of the Library’s two words what they group where no left bar stands, to the letter: “Groups the shapes by pack in the Library.”; handed no word of the tool line, where the rail is back, each is the classic sentence', () => {
    const table: [string, string][] = [
      ['Groups the shapes by pack, in the Library and on the left bar.', 'Groups the shapes by pack in the Library.'],
      ['Groups the shapes by category, in the Library and on the left bar.', 'Groups the shapes by category in the Library.'],
    ]
    for (const [classic, simple] of table) {
      expect(saysByToolLine(classic)).toBe(simple)
      expect(says(classic)).toBe(classic)
      expect([namesAway(classic), namesAway(simple)]).toEqual([['the rail of tools and shapes'], []])
    }
  })

  it('says of a view that has no panel of its own what is so where no tab named Design stands: “Build has no panel of its own.”, of each view by its name', () => {
    expect(says('Design is the Build view’s panel.')).toBe('Build has no panel of its own.')
    expect(says('Design is the Movie view’s panel.')).toBe('Movie has no panel of its own.')
  })

  it('says of a tab of the side panel what the simple UI shows in its place, to the letter: the chat for the Agent tab, Properties for the Design tab, and for a view’s own tab the page under the view’s name; the sentences that named a tab, each as it is written and as the simple UI says it', () => {
    const table: [string, string][] = [
      // The eight second lines of commands (src/commands/defs/agent.ts, canvas.ts, src/aws/words.ts).
      ['Opens the Agent tab, ready to type. Again for Design', 'Opens the chat, ready to type. Again puts it away'],
      ['Opens the Agent tab on the agents this computer can run', 'Opens the chat on the agents this computer can run'],
      ['Opens the Agent tab on the models of the agent in use', 'Opens the chat on the models of the agent in use'],
      ['Opens the Agent tab on the efforts of the agent in use', 'Opens the chat on the efforts of the agent in use'],
      ['Opens the Agent tab on the folder the agent is started in', 'Opens the chat on the folder the agent is started in'],
      ['Say "add a lego figure" in the Agent tab: it stands up', 'Say "add a lego figure" in the chat: it stands up'],
      ['Grid size, shadows, labels and the icon set, in the Design tab', 'Grid size, shadows, labels and the icon set, in Properties'],
      ['Goes to its row "Stands for" in the Design tab', 'Goes to its row "Stands for" in Properties'],
      // The two that a part draws itself (Story's note, the Settings dialog's sentence).
      ['Opens the Agent tab, where you say what the story should tell.', 'Opens the chat, where you say what the story should tell.'],
      ['They are not part of the drawing: what belongs to the drawing is in the Design tab, with nothing selected.', 'They are not part of the drawing: what belongs to the drawing is in Properties, with nothing selected.'],
      // A view's own tab: three second lines, a reason and a tip.
      ['In the Simulate tab', 'On the page “Simulate”'],
      ['In the Story tab. With no steps yet: keeps the path first', 'On the page “Story”. With no steps yet: keeps the path first'],
      ['Puts the keyboard in Steps, in the Story tab', 'Puts the keyboard in Steps, on the page “Story”'],
      ['Press More on the card or open the Simulate tab first', 'Press More on the card or open the page “Simulate” first'],
      ['In the Simulate tab, under Expect', 'On the page “Simulate”, under Expect'],
    ]
    for (const [classic, simple] of table) expect(says(classic), classic).toBe(simple)
    for (const [classic, simple] of table) expect([namesAway(classic).length > 0, namesAway(simple)], classic).toEqual([true, []])
    // The side panel itself still stands, where it is asked for: a sentence that names it passes as it is.
    expect(says('Put away the side panel to give the drawing its room.')).toBe('Put away the side panel to give the drawing its room.')
    expect(namesAway('Put away the side panel to give the drawing its room.')).toEqual([])
    // The key named Tab is no tab of the panel.
    expect(says('Press the Tab key to go on.')).toBe('Press the Tab key to go on.')
  })

  it('says where the look of what is pressed is changed, to the letter, where the word of that part is handed in: several connectors are restyled from “Look”, and “Look” colours the name under a shape with nothing written on it; where no such word is handed in the bar over the selection stands, and both sentences pass as they are written; and what is said at the switch passes untouched (a guard)', () => {
    const connectors = 'Restyle them together from the toolbar. Press Delete to remove them.'
    const nothingWritten = 'Nothing is written on this shape. Its name stands under it: the chip on the bar colours it.'
    const inSimpleWords = ['Restyle them together from “Look”. Press Delete to remove them.', 'Nothing is written on this shape. Its name stands under it: “Look” colours it.']
    expect([connectors, nothingWritten].map(saysWithNoBar)).toEqual(inSimpleWords)
    expect(inSimpleWords.map(namesAway)).toEqual([[], []])
    // No such word handed in: the bar stands (the place has its classic bars, or a fault took the words out), and the classic sentences are the true ones.
    expect([[connectors, nothingWritten].map(says), [connectors, nothingWritten].map(saysByToolLine)]).toEqual([[connectors, nothingWritten], [connectors, nothingWritten]])
    for (const switched of [nowSimple('⌘K'), nowSimple(undefined), NOW_SIMPLE_AGAIN]) {
      expect(says(switched), switched).toBe(switched)
      expect(namesAway(switched), switched).toEqual([])
    }
    // Said twice, it is said once: what the table made is not changed again.
    expect(inSimpleWords.map(saysWithNoBar)).toEqual(inSimpleWords)
    expect(says(says('Its changes are kept: File, Recent diagrams.'))).toBe('Its changes are kept: the drawing’s name, Recent.')
  })

  it('names the simple UI’s road to a drawing that left the stage, the drawing’s name and its row “Recent”: after a close of one drawing and after “… is kept: File, Reopen previous.” with the key that brings it back; of several closed together, under a drawing that is still open, and where the command has no key, the road alone', () => {
    const table: [string, string][] = [
      ['Started a new diagram. The previous one is kept: File, Reopen previous.', 'Started a new diagram. The previous one is kept: the drawing’s name, Recent. ⌥⌘Z brings it back.'],
      ['The previous one is kept until this tab is closed: File, Reopen previous.', 'The previous one is kept until this tab is closed: the drawing’s name, Recent. ⌥⌘Z brings it back.'],
      ['3 diagrams are closed. Their changes are kept: File, Recent diagrams.', '3 diagrams are closed. Their changes are kept: the drawing’s name, Recent.'],
      ['Changes are not saved to a file. This browser keeps them: File, Recent diagrams.', 'Changes are not saved to a file. This browser keeps them: the drawing’s name, Recent.'],
      ['in a drawing that can no longer be opened from File, Recent diagrams', 'in a drawing that can no longer be opened from the drawing’s name, Recent'],
    ]
    for (const [classic, simple] of table) expect(says(classic), classic).toBe(simple)
    const noKey = (sentence: string): string => reworded(sentence, { ...HANDED, back: '' })
    expect(noKey('“Checkout” is closed. Its changes are kept: File, Recent diagrams.')).toBe('“Checkout” is closed. Its changes are kept: the drawing’s name, Recent.')
    expect(noKey('The diagram is kept: File, Reopen previous.')).toBe('The diagram is kept: the drawing’s name, Recent.')
  })

  it('says a name that a person gave as it is, between the house’s marks, in a sentence whose own words are still reworded: a drawing named with the words of an open drawing, of the list of commands, of a menu by its place and of a road through File', () => {
    for (const name of ['All tabs are open', 'How the palette works', 'The Edit menu', 'File, Recent diagrams']) {
      expect(says(`“${name}” is closed. Its changes are kept: File, Recent diagrams.`), name).toBe(`“${name}” is closed. Its changes are kept: the drawing’s name, Recent. ⌥⌘Z brings it back.`)
    }
    // A name's own marks are single ones, as the house lays a name: they close nothing.
    const single = '“The ‘tabs are open’ list” is not open again: this browser no longer has it.'
    expect(says(single)).toBe(single)
  })

  it('says two names of one sentence as they are, and rewords the sentence’s own words before the first, between the two and after the last', () => {
    expect(says('The Edit menu holds “The Edit menu”; the palette finds “the palette”, and so does the palette.')).toBe('Menu, Edit holds “The Edit menu”; the list of commands finds “the palette”, and so does the list of commands.')
    const two = '“All tabs are open”, “The Edit menu” are not open again: the workspace no longer has them.'
    expect(says(two)).toBe(two)
  })

  it('finds the sentences of the rows whose own words hold a mark as before, beside a name too: a view to go to after a name, and a road through a menu to a title between marks', () => {
    expect(says('“Phases” has no phases yet. Open the tab “Phases” to add them.')).toBe('“Phases” has no phases yet. Go to Phases to add them.')
    expect(says('Use Insert, “Image…” for a picture.')).toBe('Use Menu, Insert, “Image…” for a picture.')
  })

  it('spells no name of the window’s: the word of the one button is handed in, a menu is read from the sentence, and no row holds a whole sentence of another file (a guard)', () => {
    const text = written('src/factory/words/reworded.ts').join('\n')
    expect(text).not.toMatch(/['"`]Menu\b/)
    // Nor the word of the tool line's first button, nor the Hand's name: both are handed in.
    expect(text).not.toMatch(/Shape…|Hand tool/)
    expect(importsOf('src/factory/words/reworded.ts')).toEqual([])
    expect(says('the Layers menu').replace(MENU, 'M')).toBe('M, Layers')
  })

  it('says everything in the house’s form: sentence case, no middle dot, no arrow, and never “palette” (a guard)', () => {
    for (const row of REWORDINGS) {
      expect(row.says, row.id).not.toMatch(/[·→←]|palette/i)
      expect(row.says, row.id).not.toMatch(/\b[A-Z]{2,}\b/)
    }
  })

  it('is imported by files of the two lines’ folder alone (a guard)', () => {
    const importers = sources().filter((file) => importsOf(file).some(({ from }) => fileOf(from, file) === 'src/factory/words/reworded.ts'))
    expect(importers.length).toBeGreaterThan(0)
    expect(importers.filter((file) => !file.startsWith('src/ui/lean/'))).toEqual([])
  })

  it('says the foot line’s sentence without what a chip of the place line says, to the letter: “Showing only …” and “Inside …” at its head are not said and what the sentence teaches stays; every other sentence is the table’s', () => {
    const table: [string, string][] = [
      ['Showing only 30 of 42 shapes. Press Esc or Shift+Option+Q to show everything.', 'Press Esc or Shift+Option+Q to show everything.'],
      ['Showing only 1 of 1 shape. Press Esc or Shift+Alt+Q to show everything.', 'Press Esc or Shift+Alt+Q to show everything.'],
      ['Inside Review agent. Press Esc to go back.', 'Press Esc to go back.'],
      ['Inside this shape. Double-click anywhere to add a box, or press Esc to go back.', 'Double-click anywhere to add a box, or press Esc to go back.'],
      ['Inside Step 2. The retry. Press Esc to go back.', 'Press Esc to go back.'],
      ['This shape is locked: it stays where it is. Unlock it from the Edit menu to move or resize it.', 'This shape is locked: it stays where it is. Unlock it from Menu, Edit to move or resize it.'],
      ['Press / to add a shape by its name, or double-click the stage and type.', 'Press / to add a shape by its name, or double-click the stage and type.'],
      ['Inside a drag the shape follows the pointer.', 'Inside a drag the shape follows the pointer.'],
    ]
    for (const [classic, simple] of table) expect(rewordedFoot(classic, HANDED), classic).toBe(simple)
    expect(FOOT_REWORDINGS.map((row) => row.id)).toEqual(['F1', 'F2', 'F3'])
    // A message is not the foot's sentence: what was said keeps its head.
    expect(says('Showing only 30 of 42 shapes. Press Esc or Shift+Option+Q to show everything.')).toBe('Showing only 30 of 42 shapes. Press Esc or Shift+Option+Q to show everything.')
  })

  it('does not say, in the foot line’s sentence, the key that edits what a shape does in a run where the tool line holds the word that opens it, to the letter: the sentence ends before the key, and where the key is the foot’s whole sentence the foot says nothing; it says it where the line holds no such word, and in a message', () => {
    const BY_THE_WORD = { ...BY_TOOL_LINE, enter: 'Return', does: 'What it does' }
    const ALONE = 'Shift+Q edits what it does in a run.'
    const table: [string, string][] = [
      // One shape that takes part in a run and that the next joins: Build's sentence ends before the key.
      ['/ adds the next shape, joined to this one. Enter opens its options. Shift+Q edits what it does in a run.', 'Return opens its name. “Shape…” or / adds the next shape, joined to this one.'],
      // The key alone is the foot's whole sentence, of several shapes or of one that the next does not join: the word on the tool line says it, and the foot says nothing.
      [ALONE, ''],
    ]
    for (const [classic, simple] of table) expect(rewordedFoot(classic, BY_THE_WORD), classic).toBe(simple)
    const WHOLE = 'Return opens its name. “Shape…” or / adds the next shape, joined to this one. Shift+Q edits what it does in a run.'
    // The line holds no such word: the sentence is whole. And a message is not the foot's sentence: it keeps the key.
    expect([rewordedFoot(table[0][0], { ...BY_THE_WORD, does: '' }), reworded(table[0][0], BY_THE_WORD)]).toEqual([WHOLE, WHOLE])
    expect([rewordedFoot(ALONE, { ...BY_THE_WORD, does: '' }), reworded(ALONE, BY_THE_WORD)]).toEqual([ALONE, ALONE])
    // The same on a keyboard that says Enter.
    expect(rewordedFoot(table[0][0], { ...BY_THE_WORD, enter: 'Enter' })).toBe('Enter opens its name. “Shape…” or / adds the next shape, joined to this one.')
  })

  it('does not say that key in the foot line’s sentence of one connector either, where the tool line holds the word that opens what the connector is in a run: the sentence is the label’s alone, with the key that labels it and without; where the line holds no such word, and in a message, it is whole', () => {
    const BY_THE_WORD = { ...BY_TOOL_LINE, enter: 'Return', does: 'What it is' }
    // The key stands before the key that labels the connector, which Return stands for; a command with no key leaves its sentence out, and the key ends the foot's.
    const [LABELLED, PLAIN] = ['Enter opens its options. Shift+Q edits what it does in a run. ⇧⏎ labels it.', 'Enter opens its options. Shift+Q edits what it does in a run.']
    expect([rewordedFoot(LABELLED, BY_THE_WORD), rewordedFoot(PLAIN, BY_THE_WORD)]).toEqual(['Return opens its label.', 'Return opens its name.'])
    const WHOLE = 'Return opens its label. Shift+Q edits what it does in a run.'
    expect([rewordedFoot(LABELLED, { ...BY_THE_WORD, does: '' }), reworded(LABELLED, BY_THE_WORD)]).toEqual([WHOLE, WHOLE])
    // The same on a keyboard that says Enter.
    expect([rewordedFoot(LABELLED, { ...BY_THE_WORD, enter: 'Enter' }), rewordedFoot(PLAIN, { ...BY_THE_WORD, enter: 'Enter' })]).toEqual(['Enter opens its label.', 'Enter opens its name.'])
  })
})
