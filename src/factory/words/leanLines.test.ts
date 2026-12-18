import { describe, expect, it } from 'vitest'
import * as words from './leanLines'
import { nowSimple } from './shellSwitch'

/*
 * The words of the simple UI's (UI-v2's) two lines, to the letter: the one place they are written. What a place
 * is for is one sentence a place, the same whatever the drawing holds: none of them holds a figure.
 */

/** How a run can stand, as the sentence of a run says each. */
const RUN_STANDS = ['playing', 'paused', 'atEnd'] as const

const said = (): string[] => [words.MENU, words.MENU_SAYS, ...Object.values(words.NAME_LIST), words.NAME_SAYS, ...Object.values(words.EXAMPLE_IN_FRONT).flatMap((one) => [one.label, one.detail]), words.SAVES_A_FILE, words.INSIDE, words.OUT, ...Object.values(words.PLACE_SAYS), words.BASIC_SAYS, ...RUN_STANDS.flatMap((stands) => [words.runSays('Build', stands, 'Space'), words.runSays('Build', stands, undefined)]), words.AGENT, words.AGENT_NAME, words.AGENT_SAYS, words.BASIC, words.AI_FACTORY, words.ROW_OF_PLACES, words.ROW_OF_INTERFACES, ...Object.values(words.SHEET_NAMES), words.CLOSE, words.SHAPES, words.SHAPE_FIELD, ...ENTER_WORDS.map(words.landsInTheMiddle), words.noShapeFound('queue', 'the door'), ...ENTER_WORDS.map(words.shapeListKeys), words.FAMILIES, ...Object.values(words.MORE_OF_PRESSED_SAYS), words.PRESSED_WORDS_STOPPED, words.WHAT_IT_DOES, words.LOOK_HOLDS, words.WHAT_IT_IS, words.LINE_LOOK_HOLDS]

/** The first word of each row of the name's list: where a sentence names a row by it, that word is a name. */
const ROWS_BY_NAME = new RegExp(`\\b(${Object.values(words.NAME_LIST).map((row) => row.split(/[ …]/)[0]).join('|')})\\b`, 'g')

/** The Enter key by its word on Windows and Linux, and on a Mac. */
const ENTER_WORDS = ['Enter', 'Return']

describe('the words of the simple UI’s two lines', () => {
  it('says each to the letter', () => {
    expect({ ...words }).toEqual({
      MENU: 'Menu',
      MENU_SAYS: 'Every menu of the app, as one list.',
      NAME_LIST: {
        rename: 'Rename',
        newDrawing: 'New drawing',
        open: 'Open…',
        recent: 'Recent',
        examples: 'Examples and patterns…',
        saveAs: 'Save as…',
        export: 'Export…',
        handOver: 'Hand over a document…',
        close: 'Close this drawing',
      },
      NAME_SAYS: 'Rename, New, Open, Save as and Export are here, and your other open drawings.',
      THE_NAME: 'the drawing’s name',
      bringsItBack: expect.any(Function),
      EXAMPLE_IN_FRONT: {
        untouched: {
          label: 'Changes are lost on reload',
          detail: 'This example was opened from a link: a reload opens it again as it was. What you change is kept once you save it to a file, or once another drawing is in front: then it is under the drawing’s name, Recent.',
        },
        changed: {
          label: 'Lost on reload: save',
          detail: 'This example was opened from a link: a reload, or closing this browser tab, loses what you changed. Save it to a file to keep it. Once another drawing is in front, or this one is closed, this browser keeps it: the drawing’s name, Recent.',
        },
      },
      INSIDE: 'Inside',
      OUT: 'Out',
      PLACE_SAYS: {
        build: 'Build: put shapes down, connect them, say what each does.',
        observe: 'Observe: play work through the drawing, stop it at a shape, read what is there.',
        story: 'Story: one piece of work told step by step; the drawing stays the same.',
        simulate: 'Simulate: a whole day of work. Does it keep up?',
        bottleneck: 'Bottleneck: a whole day of work. What holds it back?',
        phases: 'Phases: the drawing itself changes phase by phase: what comes in and what goes.',
        movie: 'Movie: film a story, to send or to play before a room.',
      },
      BASIC_SAYS: 'Basic: boxes and arrows. Play shows how data flows.',
      runSays: expect.any(Function),
      pressedShape: expect.any(Function),
      AGENT: 'Agent',
      AGENT_NAME: 'Agent chat',
      SHEET_NAMES: { layers: 'Layers', properties: 'Properties', agent: 'Agent' },
      CLOSE: 'Close',
      AGENT_SAYS: 'Chat with an agent that builds and changes the diagram',
      CONNECTS_SHORT: { cannot: 'Cannot connect', can: 'Can connect' },
      BASIC: 'Basic',
      AI_FACTORY: 'AI factory',
      ROW_OF_PLACES: 'Views',
      ROW_OF_INTERFACES: 'Interface',
      SAVES_A_FILE: 'Save the diagram to a file',
      SAID_EARLIER: 'Said earlier',
      NOT_READ_YET: 'Not read yet',
      notReadYet: expect.any(Function),
      saidTimes: expect.any(Function),
      COPY: 'Copy',
      saidEarlierKeys: expect.any(Function),
      SEE_ALL: 'See all',
      notShown: expect.any(Function),
      CONTINUE: 'Continue',
      JUMP: 'Jump',
      LAYER_ALONE: 'Layer',
      LAYER: 'Layer:',
      LAYER_IN_HAND_SAYS: 'The active layer. New shapes are added to it.',
      LAYER_LIST: 'Layers',
      ADD_A_LAYER_ABOVE: 'Add a layer above',
      layerListKeys: expect.any(Function),
      shapesOn: expect.any(Function),
      LAYER_NOT_SHOWN: '(not shown)',
      HIDE: 'Hide',
      SHOW: 'Show',
      LOCK: 'Lock',
      UNLOCK: 'Unlock',
      lockSays: expect.any(Function),
      LAYER_SHOWN_ALONE: '(shown alone)',
      FIT: 'Fit',
      FIND: 'Find',
      LAYER_SHEETS: 'Sheets',
      dragsAtRest: expect.any(Function),
      MORE: 'More',
      moreOf: expect.any(Function),
      AT_THE_RIGHT: 'At the right',
      UNDER_THE_DRAWING: 'under the drawing',
      MORE_ROWS: {
        layers: 'Layers, all of them',
        properties: 'Properties',
        worthALook: 'Observe: worth a look',
        load: 'Simulate: the load, how much work arrives and for how long',
        beLed: 'Bottleneck: be led through it, five steps',
        teams: 'Teams, lanes, a diagram inside',
        notes: 'Notes, pictures and files',
        grid: 'Grid and names',
        check: 'Check it for what would not run',
        basic: 'Basic: a plain diagram, data flow',
        openRun: 'Open a recorded run…',
        keepRun: 'Keep this run',
        fromPath: 'A scenario from this path',
        live: 'Live events and AWS…',
        firstStep: 'Start with the first step, by hand',
        anotherEnding: 'Another ending from this step',
        problems: 'Problems: steps that can no longer happen',
        storyboard: 'The storyboard',
        compare: 'Compare two runs…',
        charts: 'The charts and the table',
        tried: 'Tried: everything so far',
        asText: 'The bottleneck as text',
        phases: 'Rename, add, move and remove phases',
        phaseShows: 'What a phase shows only',
        businessCase: 'The business case…',
        phasesWindow: 'The phases’ window, movable',
        spotlight: 'Spotlight while presenting',
        counters: 'Packet counters',
        savedViews: 'Saved views as slides',
        iconSet: 'Icon set',
        nextIconSet: 'Next icon set',
      },
      howItIsTold: expect.any(Function),
      MORE_SAYS: {
        propertiesInBuild: 'With nothing pressed: the drawing’s own',
        propertiesInBasic: 'With nothing pressed: speed and packet limit',
        worthALook: 'With the run and what happened at a shape',
        howItIsTold: 'With the steps and their words, problems, other ways',
        load: 'With how sure, what it should reach, where the numbers come from',
        help: 'A lesson, in the advanced UI',
      },
      MORE_OF_PRESSED_SAYS: {
        properties: 'Its look, its layer and size, what it does in a run',
        propertiesInBasic: 'Its look, its layer and size, its data flow',
        connectors: 'Label and look, where the ends attach, what happens in a run',
        connectorsInBasic: 'Label and look, where the ends attach, the data flow',
        shapes: 'Their look, their layer and size, what they do in a run',
        shapesInBasic: 'Their look, their layer and size, their data flow',
      },
      helpFor: expect.any(Function),
      scenarioIs: expect.any(Function),
      THE_RECORD: 'The record',
      backTo: expect.any(Function),
      outOf: expect.any(Function),
      EVERY_LAYER_AGAIN: 'Showing every layer again.',
      AGENTS_LAYERS_AGAIN: 'Showing what an agent hid again.',
      LAYERS_ABOVE_AGAIN: 'Showing the layers above again.',
      closedIt: expect.any(Function),
      closedPanel: expect.any(Function),
      PANEL_NAMES: {
        observe: 'the record',
        phases: 'the roadmap',
        build: '“To fix”',
        story: 'the storyboard',
        simulate: 'the charts and the table',
        bottleneck: '“Tried”',
      },
      thePanel: expect.any(Function),
      viewsOwnPanel: expect.any(Function),
      THE_CHAT: 'the chat',
      KEEP_OPEN: 'Keep open',
      keepHere: expect.any(Function),
      CLASSIC_BARS_HERE: 'Advanced bars here',
      CLASSIC_BARS_SAYS: 'The tools and shapes at the left, the zoom buttons, the legend',
      KEEPING_SAYS: 'It opens with this view after a reload too',
      staysOpen: expect.any(Function),
      noLongerKept: expect.any(Function),
      classicBarsAre: expect.any(Function),
      LETTERS_RUN_SHORTCUTS: 'Typed letters run shortcuts',
      LETTERS_START_A_NAME: expect.any(String),
      lettersOpenGoTo: expect.any(Function),
      lettersRunShortcuts: expect.any(Function),
      lettersDoNothing: expect.any(Function),
      lettersStartNames: expect.any(Function),
      TOOLS: 'Tools',
      SHAPE: 'Shape…',
      SHAPE_SAYS: 'Add a shape: type what you want in the list that opens.',
      SHAPE_SAYS_TYPED: 'Add a shape: type its name here, or type on the drawing.',
      TYPE_ADDS_A_SHAPE: 'Type to add a shape by its name',
      TOOL_LINE_STOPPED: 'The tool line stopped working. The tools and shapes are back at the left; a reload brings the tool line again.',
      PRESSED_WORDS_STOPPED: 'The tool line no longer shows the tools of what is pressed. The bar over it has them.',
      WHAT_IT_DOES: 'What it does',
      LOOK_HOLDS: 'Colours, text size, bold and italic, opacity',
      WHAT_IT_IS: 'What it is',
      LINE_LOOK_HOLDS: 'Path, colour and width, dashes, arrowheads, opacity',
      CONNECT: 'Connect',
      TEXT: 'Text',
      PLAY: 'Play',
      NOTHING_TO_PLAY: 'Nothing to play yet: connect two shapes, or add a loop.',
      nothingToPlayFrom: expect.any(Function),
      SHAPES: 'Shapes',
      SHAPE_FIELD: 'Type what you need: person, AI agent, queue.',
      landsInTheMiddle: expect.any(Function),
      landsWhereThePointerIs: expect.any(Function),
      landsConnected: expect.any(Function),
      layerTakesNone: expect.any(Function),
      noShapeFound: expect.any(Function),
      underFind: expect.any(Function),
      typingCanFind: expect.any(Function),
      FAMILIES: 'Families',
      shapeListKeys: expect.any(Function),
      typeItsName: expect.any(Function),
    })
  })

  it('says what Escape let go, to the letter of its five forms: the tool, the way out, the layers, the panel under the drawing and the page at the right; a name inside a sentence begins none', () => {
    expect([words.backTo('X tool'), words.outOf('Review agent'), words.EVERY_LAYER_AGAIN]).toEqual(['Back to the X tool.', 'Out of Review agent.', 'Showing every layer again.'])
    expect(Object.values(words.PANEL_NAMES).map((name) => words.closedPanel(name, 'Y'))).toEqual([
      'Closed the record. Y opens it again.',
      'Closed the roadmap. Y opens it again.',
      'Closed “To fix”. Y opens it again.',
      'Closed the storyboard. Y opens it again.',
      'Closed the charts and the table. Y opens it again.',
      'Closed “Tried”. Y opens it again.',
    ])
    // Where no key works the sentence says what was closed, and no more.
    expect(words.closedPanel(words.PANEL_NAMES.observe, undefined)).toBe('Closed the record.')
    const pages = [words.SHEET_NAMES.layers, words.SHEET_NAMES.properties, words.viewsOwnPanel('Observe'), words.THE_CHAT, words.thePanel('panel under the drawing')]
    expect(pages.map((name) => words.closedIt(name))).toEqual(['Closed Layers.', 'Closed Properties.', 'Closed the Observe view’s panel.', 'Closed the chat.', 'Closed the panel under the drawing.'])
    for (const name of [...Object.values(words.PANEL_NAMES), words.THE_CHAT, words.viewsOwnPanel('Observe'), words.thePanel('x')]) expect(name, name).toMatch(/^(the |“)/)
  })

  it('says the words of the place line’s right part, of its chips and of the list of layers that hold a figure, to the letter: what was not read, how often a thing was said, shapes and layers that are not shown, and how many shapes a layer holds', () => {
    expect([words.notReadYet(2), words.saidTimes(3)]).toEqual(['2 not read yet', 'said 3 times'])
    expect([words.shapesOn(0), words.shapesOn(1), words.shapesOn(9)]).toEqual(['no shapes', '1 shape', '9 shapes'])
    // A closed eye is named after the count: one layer and two by their names, more by their number; a layer an agent set aside beside them is said after it.
    expect([words.notShown(30, 42, 0, ['Agents']), words.notShown(30, 42, 0, ['Agents', 'Context']), words.notShown(30, 42, 0, ['Agents', 'Context', 'Delivery']), words.notShown(30, 42, 1, ['Agents']), words.notShown(30, 42, 2, ['Agents', 'Context'])]).toEqual([
      '12 of 42 shapes not shown: the layer Agents is hidden',
      '12 of 42 shapes not shown: the layers Agents and Context are hidden',
      '12 of 42 shapes not shown: 3 layers are hidden',
      '12 of 42 shapes not shown: the layer Agents is hidden, and 1 more layer is not shown',
      '12 of 42 shapes not shown: the layers Agents and Context are hidden, and 2 more layers are not shown',
    ])
    expect([words.lockSays('Agents', false), words.lockSays('Agents', true)]).toEqual(['Lock the layer Agents', 'Unlock the layer Agents'])
    expect([words.notShown(30, 42, 0), words.notShown(0, 1, 0), words.notShown(null, 42, 1), words.notShown(null, 42, 2), words.notShown(30, 42, 1)]).toEqual(['12 of 42 shapes not shown', '1 of 1 shape not shown', '1 layer not shown', '2 layers not shown', '12 of 42 shapes and 1 layer not shown'])
    for (const one of [words.SAID_EARLIER, words.NOT_READ_YET, words.COPY, ...ENTER_WORDS.map(words.saidEarlierKeys), words.SEE_ALL, words.CONTINUE, words.LAYER, words.LAYER_ALONE, words.LAYER_IN_HAND_SAYS, words.LAYER_LIST, words.ADD_A_LAYER_ABOVE, ...ENTER_WORDS.map(words.layerListKeys), words.HIDE, words.SHOW, words.LOCK, words.UNLOCK, words.FIT, words.FIND, words.LAYER_SHEETS]) {
      expect(one, one).toMatch(/^[A-Z]/)
      expect(one, one).not.toMatch(/\b[A-Z]{3,}\b|\bF\d{1,2}\b/)
      expect(one, one).not.toMatch(/[·→←↔⇒]|->|palette|today[’']s|\d/i)
    }
  })

  it('says how a run stands under the name of the place that is handed, to the letter: playing, paused and at the end, each with what the handed key does next; with no key handed, the state alone', () => {
    expect(RUN_STANDS.map((stands) => words.runSays('Build', stands, 'Space'))).toEqual(['Build: playing. Space pauses.', 'Build: paused. Space continues.', 'Build: at the end. Space plays it again.'])
    expect(RUN_STANDS.map((stands) => words.runSays('Build', stands, undefined))).toEqual(['Build: playing.', 'Build: paused.', 'Build: at the end.'])
    expect(words.runSays('Observe', 'paused', 'Space')).toBe('Observe: paused. Space continues.')
  })

  it('keeps the house’s form in every one of them: sentence case, no word in capitals, no middle dot, no arrow, no “palette”, no “today’s” for the classic UI, no function key, no figure (a guard)', () => {
    for (const one of said()) {
      expect(one, one).toMatch(/^[A-Z]/)
      expect(one, one).not.toMatch(/\b[A-Z]{3,}\b|\bF\d{1,2}\b/)
      expect(one, one).not.toMatch(/[·→←↔⇒]|->|palette|today[’']s|\d/i)
      // Sentence case: after its first word a label has a capital only where a sentence begins or a name stands.
      expect(one.replace(/^\S+/, '').replace(/[.:?] [A-Z]/g, '').replace(/\bAI\b/g, '').replace(ROWS_BY_NAME, ''), one).not.toMatch(/[A-Z]/)
    }
  })

  it('says the line under the field of the list of shapes while a shape is selected, to the letter: the key that connects the kind at that shape’s right and the key that lands it on its own stand as they are handed', () => {
    expect([words.landsConnected('Store', '⌥⏎', 'Return'), words.landsConnected('Store', 'Alt+Enter', 'Enter')]).toEqual(['Return connects it at the right of Store. ⌥⏎ lands it on its own.', 'Enter connects it at the right of Store. Alt+Enter lands it on its own.'])
  })

  it('says the line under the field of the list of shapes while the pointer rests on the drawing, to the letter, with the word of the Enter key of either keyboard', () => {
    expect(ENTER_WORDS.map(words.landsWhereThePointerIs)).toEqual(['Enter lands it where the pointer is. Drag a row to put it anywhere.', 'Return lands it where the pointer is. Drag a row to put it anywhere.'])
  })

  it('says in the foot line that a second Enter was passed over in the name of a shape just put on the drawing, to the letter: the key as it is handed and the name the shape came with, in the product’s quotes', () => {
    expect(ENTER_WORDS.map((enter) => words.typeItsName(enter, 'AI agent'))).toEqual(['Type its name. Enter again keeps “AI agent”.', 'Type its name. Return again keeps “AI agent”.'])
  })

  it('names the Enter key in the sentences of the three lists and in the line under the field of the list of shapes by the word that is handed, to the letter: “Enter” as Windows and Linux say it, “Return” as a Mac does', () => {
    const four = (enter: string): string[] => [words.saidEarlierKeys(enter), words.layerListKeys(enter), words.shapeListKeys(enter), words.landsInTheMiddle(enter)]
    expect(ENTER_WORDS.map(four)).toEqual([
      [
        'Tab goes from row to row. Enter copies the row. Esc closes the list.',
        'Arrows move from layer to layer. Enter takes the layer in hand. Esc closes the list.',
        'Arrows move. Enter puts the shape on the drawing, its name open. Esc closes the list.',
        'Enter or a press lands it in the middle of what is in sight. Drag a row to put it anywhere.',
      ],
      [
        'Tab goes from row to row. Return copies the row. Esc closes the list.',
        'Arrows move from layer to layer. Return takes the layer in hand. Esc closes the list.',
        'Arrows move. Return puts the shape on the drawing, its name open. Esc closes the list.',
        'Return or a press lands it in the middle of what is in sight. Drag a row to put it anywhere.',
      ],
    ])
  })

  it('says after the road to a drawing that left the stage the key that brings it back, as it is handed; and names the drawing’s name in words that begin no sentence', () => {
    expect([words.bringsItBack('⌥⌘Z'), words.THE_NAME]).toEqual(['⌥⌘Z brings it back.', 'the drawing’s name'])
  })

  it('says the words of “More” that hold a place’s name, to the letter; and keeps the house’s form in every word of the list: sentence case, the only words in capitals a name, no middle dot, no arrow, no “palette”, no “today’s” for the classic UI, no function key, no figure', () => {
    expect([words.moreOf('Build'), words.helpFor('Observe')]).toEqual(['More of Build', 'Help for Observe'])
    // Build's first own row is put together from the name of the scenario in hand.
    expect(words.scenarioIs('A chat message becomes a release')).toBe('Scenario: A chat message becomes a release')
    // Story's row is put together from the heading it is handed, which is the Story view's own word.
    expect(words.howItIsTold('The heading')).toBe('Story: the heading, what the room sees at each step')
    /** A name in a row: the app's plain interface, whose events come live, and the classic UI. */
    const NAMES = /\b(Basic|AWS|UI)\b/g
    for (const one of [words.MORE, words.AT_THE_RIGHT, words.THE_RECORD, ...Object.values(words.MORE_ROWS), ...Object.values(words.MORE_SAYS)]) {
      expect(one, one).toMatch(/^[A-Z]/)
      expect(one.replace(NAMES, ''), one).not.toMatch(/\b[A-Z]{3,}\b|\bF\d{1,2}\b/)
      expect(one, one).not.toMatch(/[·→←↔⇒]|->|palette|today[’']s|\d/i)
      expect(one.replace(/^\S+/, '').replace(/[.:?] [A-Z]/g, '').replace(NAMES, ''), one).not.toMatch(/[A-Z]/)
    }
    // The note is words inside a row: it begins no sentence.
    expect(words.UNDER_THE_DRAWING).toMatch(/^[a-z ]+$/)
  })

  it('says what a place keeps open and its advanced bars, to the letter: the button, the two rows, their second lines, and what a press says, on and off; a name that is of several things says “stay” and “are”', () => {
    expect([words.KEEP_OPEN, words.CLASSIC_BARS_HERE, words.CLASSIC_BARS_SAYS, words.KEEPING_SAYS]).toEqual(['Keep open', 'Advanced bars here', 'The tools and shapes at the left, the zoom buttons, the legend', 'It opens with this view after a reload too'])
    expect(Object.values(words.PANEL_NAMES).map(words.keepHere)).toEqual([
      'Keep the record open here',
      'Keep the roadmap open here',
      'Keep “To fix” open here',
      'Keep the storyboard open here',
      'Keep the charts and the table open here',
      'Keep “Tried” open here',
    ])
    expect([words.staysOpen('Layers', 'Build'), words.noLongerKept('Layers', 'Build')]).toEqual(['Layers stays open in Build, after a reload too.', 'Layers is no longer kept open in Build.'])
    expect([words.staysOpen(words.PANEL_NAMES.observe, 'Observe'), words.noLongerKept(words.PANEL_NAMES.observe, 'Observe')]).toEqual(['The record stays open in Observe, after a reload too.', 'The record is no longer kept open in Observe.'])
    expect([words.staysOpen(words.PANEL_NAMES.build, 'Build'), words.staysOpen(words.viewsOwnPanel('Story'), 'Story')]).toEqual(['“To fix” stays open in Build, after a reload too.', 'The Story view’s panel stays open in Story, after a reload too.'])
    expect([words.staysOpen(words.PANEL_NAMES.simulate, 'Simulate'), words.noLongerKept(words.PANEL_NAMES.simulate, 'Simulate')]).toEqual(['The charts and the table stay open in Simulate, after a reload too.', 'The charts and the table are no longer kept open in Simulate.'])
    // Put on, the sentence says how they go again: by the same row, named as the list names it.
    expect([words.classicBarsAre(true, 'Build'), words.classicBarsAre(false, 'Build')]).toEqual(['Advanced bars are on in Build. “Advanced bars here” in More takes them off.', 'Advanced bars are off in Build.'])
  })

  it('says what a typed letter does, in each of its four states, the key of the list of commands left out where it has none', () => {
    expect(words.LETTERS_START_A_NAME).toBe('Type on the drawing and the list of shapes opens with what you typed. Shift with a letter is still a shortcut.')
    expect([words.lettersOpenGoTo('Go to', 'Ctrl+K'), words.lettersOpenGoTo('Go to', undefined)]).toEqual(['Type on the drawing and “Go to” opens with what you typed. Ctrl+K adds a shape by its name.', 'Type on the drawing and “Go to” opens with what you typed.'])
    expect([words.lettersRunShortcuts('Ctrl+K'), words.lettersRunShortcuts(undefined)]).toEqual(['A letter runs its shortcut, as in the advanced UI. Ctrl+K adds a shape by its name.', 'A letter runs its shortcut, as in the advanced UI.'])
    expect([words.lettersDoNothing('Ctrl+K', 'Use single-key shortcuts'), words.lettersDoNothing(undefined, 'Use single-key shortcuts')]).toEqual([
      'Single-key shortcuts are off, so a typed letter does nothing. To turn them on, press Ctrl+K and choose “Use single-key shortcuts”.',
      'Single-key shortcuts are off, so a typed letter does nothing. To turn them on, choose “Use single-key shortcuts” in the list of commands.',
    ])
  })

  it('says once what a letter starts and how the letters become shortcuts again, to the letter: the command by its own title after the key of the list of commands as it is handed, and with no key the list by its name; each in 120 letters at the most', () => {
    const said = [words.lettersStartNames('Ctrl+K'), words.lettersStartNames('Cmd+K'), words.lettersStartNames(undefined)]
    expect(said).toEqual([
      'Letters start a shape’s name. For shortcuts instead: press Ctrl+K and choose “Typed letters run shortcuts”.',
      'Letters start a shape’s name. For shortcuts instead: press Cmd+K and choose “Typed letters run shortcuts”.',
      'Letters start a shape’s name. For shortcuts instead: choose “Typed letters run shortcuts” in the list of commands.',
    ])
    expect(said.every((sentence) => sentence.includes(`“${words.LETTERS_RUN_SHORTCUTS}”`) && sentence.length <= 120)).toBe(true)
  })

  it('says after the sentence of no shape where a command or a shape that is on the drawing is found, to the letter: under the foot’s button by its word, its key in brackets as it is handed, and no brackets where it has none', () => {
    expect([words.underFind('Ctrl+K'), words.underFind('⌘K'), words.underFind(undefined)]).toEqual([
      'A command, or a shape that is on the drawing, is under “Find” (Ctrl+K).',
      'A command, or a shape that is on the drawing, is under “Find” (⌘K).',
      'A command, or a shape that is on the drawing, is under “Find”.',
    ])
  })

  it('names the button “Menu” by the button’s own word in what is said at the switch to the simple UI', () => {
    expect(nowSimple('⌘K')).toContain(`Everything is still here: ${words.MORE}, ${words.MENU}, or ⌘K.`)
    expect(nowSimple(undefined)).toContain(`Everything is still here: ${words.MORE} or ${words.MENU}.`)
  })

  it('says the drag that selects several before the drag that moves the view, in one sentence, each under the name it is handed', () => {
    expect(words.dragsAtRest('Cmd-drag on empty space', 'drag on empty space')).toBe('Cmd-drag on empty space selects several; drag on empty space moves the view.')
    expect(words.dragsAtRest('Drag on empty space', 'right-drag')).toBe('Drag on empty space selects several; right-drag moves the view.')
  })

  it('says at which shape the work would start and that it has nowhere to go, to the letter, around the shape as it is handed', () => {
    expect(words.nothingToPlayFrom('“Planner”')).toBe('Nothing to play yet: work starts at “Planner” and has nowhere to go.')
  })

  it('says of the one pressed shape its name and then the name of its kind, each as it is handed; and either alone where the other is not said', () => {
    expect([words.pressedShape('“Planner”', 'AI agent'), words.pressedShape('', 'AI agent'), words.pressedShape('“AI agent”', '')]).toEqual(['“Planner”, AI agent', 'AI agent', '“AI agent”'])
  })
})
