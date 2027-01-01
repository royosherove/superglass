/**
 * THE TABLE: what a person types into the list of commands, in which state, and what must come first. The rules
 * of the order are ./order.ts; this is what they are held to. ./firstRows.test.ts reads every row on the real
 * registry, and the seat's walk types every row into the real list (the one table, read by test and script).
 *
 * By command id, so that a rename turns no row. A row that names a command the registry has not got is red, never
 * passed over. A seat that adds a command or renames one runs the test and adds its row here; the words a tutorial
 * types into the list are rows here, not a second table. No import: the table is words.
 *
 * The states, each from the example “Ticket to merged pull request” in AI factory, in Build, nothing selected and
 * the lowest of its three layers in hand:
 *   B0     as said
 *   MID    the middle layer in hand        TOP    the top layer in hand
 *   B1     one shape selected              B2     two shapes selected
 *   PLAIN  A PLAIN SHAPE SELECTED: a box added to the layer in hand (the shapes of the example are icons)        PLAIN_BASIC   the same in Basic
 *   RUNS   the same box with a gradient on its fill, laid by the command of the gradient                    RUNS_BASIC    the same in Basic
 *   PIC1   ONE SHAPE SELECTED WHOSE EXPLANATION HAS A PICTURE: the command that shows it large can run                PIC1_BASIC    the same in Basic
 *   C1     one connector selected          ALL    every shape of the layer in hand and their connectors (Ctrl+A)
 *   U      after one change (something to undo)
 *   SV     a start view is set             SIM    Simulate is open, with its run
 *   STORY, OBSERVE, BOTTLENECK             that view is open, with its run
 *   BASIC  the Basic interface
 *   IN     inside a diagram: one made in the example's first shape, open and empty      IN_BASIC   the same in Basic
 *   REDO   after one change taken back (something to redo, nothing to undo)             REDO_BASIC the same in Basic
 *   TEXT115, TEXT130   the interface's text at 115 and at 130 per cent, nothing selected (TEXT150: at its largest)
 *   PH0    A DRAWING WITH PHASES (the model's fixture “Ticket to pull request in three phases”), in Build, nothing selected
 *   PH1    the same, one shape selected (the commands of a shape's phases can run)            PH_SIM1   the same in Simulate
 *   PHW_IN   a drawing with phases IN THE VIEW “Phases”, its window in sight, nothing selected        PHW_AWAY   the same, the window put away (its chip stays)
 *   BOX    a message box to talk into (the document is one the server stores): the microphone's command can run, and is not ticked      MIC   the same, the microphone on
 *   SET    A BREAKPOINT ON THE SELECTED SHAPE: set by its command on “Reviewer agent”, a shape the piece of work arrives at; in Build, no run at a stop         SET_BASIC   the same in Basic
 *   STOP   the same in Observe, and THE RUN STANDS AT ITS STOP there (“Jump to the next breakpoint”), the watch window away
 *   STOP_SEEN   the same, the watch window in sight (“Watch this stop”)                 PLAYS   as STOP, the run playing
 *   CLEARED   as STOP, and then every breakpoint cleared by “Clear all breakpoints”: what it took can be put back (“Put the cleared breakpoints back”)
 *   IN_WAY inside a diagram that has a way out: one made in the shape the connector “passed” leaves, with one shape in it that the connector says it leaves
 *          from (a way that is said is drawn at the edge in both interfaces); nothing selected                  IN_WAY_BASIC the same in Basic
 */
export type ListState = 'SET' | 'SET_BASIC' | 'STOP' | 'STOP_SEEN' | 'PLAYS' | 'CLEARED' | 'IN_WAY' | 'IN_WAY_BASIC' | 'BOX' | 'MIC' | 'PHW_IN' | 'PHW_AWAY' | 'PH0' | 'PH1' | 'PH_SIM1' | 'TEXT115' | 'TEXT130' | 'B0' | 'MID' | 'TOP' | 'B1' | 'B2' | 'C1' | 'C1_BASIC' | 'L1' | 'ALL' | 'U' | 'SV' | 'SIM' | 'STORY' | 'OBSERVE' | 'BOTTLENECK' | 'BASIC' | 'IN' | 'IN_BASIC' | 'REDO' | 'REDO_BASIC' | 'TEXT150' | 'HL1' | 'PLAIN' | 'PLAIN_BASIC' | 'RUNS' | 'RUNS_BASIC' | 'PIC1' | 'PIC1_BASIC'

export interface FirstRows {
  typed: string
  state: ListState
  /** The first rows of the list, in their order. */
  first: readonly string[]
  /** Those of `first` that stand greyed: Enter does nothing. Every other one can run. */
  greyed?: readonly string[]
  /** True when `first` is the whole list: nothing else is found. */
  whole?: boolean
  /** What must be in the list, wherever it stands. */
  listed?: readonly string[]
  /** What was run from the list before: it moves no row. */
  usedLast?: readonly string[]
  /** The rule of ./order.ts the row holds; "as it was" for a row that no rule of the order may move. */
  rule: string
}

/** The command that arms a concept of the catalogue or a service of AWS. */
const c = (concept: string) => `insert.concept.${concept}`

/** The same typing with the same first rows in several states. */
function inStates(states: readonly ListState[], typed: string, first: readonly string[], rule: string, more: Partial<FirstRows> = {}): FirstRows[] {
  return states.map((state) => ({ typed, state, first, rule, ...more }))
}

/** Several typings in one state, each with its one first row. */
function each(state: ListState, rule: string, firstByTyped: Readonly<Record<string, string>>, greyed = false): FirstRows[] {
  return Object.entries(firstByTyped).map(([typed, id]) => ({ typed, state, first: [id], rule, ...(greyed ? { greyed: [id] } : {}) }))
}

const BUILDING = ['B0', 'B1'] as const
/** The rule of a row that no rule of the order moves: what main's list gives, read off main's list and off no older one. A row that a rule turns says that rule. */
const AS_IT_WAS = 'as it was'
const A_PART_OF_A_JOINED_WORD = 'a shape with the word among its everyday words and inside its own title leads before a title that has it as a part of a joined word'
const BY_ITS_PAGE = 'in the classic UI in Basic an everyday word finds its shape, under the rows that hold the word'
/** “Hide layer here”: the words of its title lead to it, and what was typed before it came leads where it led. */
const HIDE_HERE_IS_ITS_TITLE = 'stands behind until “here” is typed whole: the words of its title lead to it; “hide”, “hide layer” and “layer” lead where they led'

/** The four views that are not Build. */
const OTHER_VIEWS = ['SIM', 'STORY', 'OBSERVE', 'BOTTLENECK'] as const
const THE_VIEWS_OWN = 'the command of the open view keeps the first row'

/**
 * Every word of ./alsoSaid.ts in the four views that are not Build: the word's command first, as in Build, but
 * where the open view has a command of its own for the word that can run: New story, Go to the last step, Run for
 * a month, and the command that runs the scenario again (`run.again`) where work keeps arriving. That one is
 * first, as it always was.
 */
const WORDS_IN_ANOTHER_VIEW: FirstRows[] = [
  ...inStates(OTHER_VIEWS, 'agent', ['agent.chat', 'agent.newChat', c('agent')], 'the command in every other view'),
  ...OTHER_VIEWS.flatMap((state) => each(state, 'also said', { coding: c('agent'), pr: c('pull-request'), ci: c('ci-pipeline'), tool: c('mcp-server'), chat: 'agent.chat', help: 'help.tutorials' })),
  ...inStates(OTHER_VIEWS, 'remove', ['edit.delete'], 'also said; a greyed row stays', { greyed: ['edit.delete'] }),
  ...inStates(['SIM', 'OBSERVE', 'BOTTLENECK'], 'new', ['file.new'], 'also said'),
  { typed: 'new', state: 'STORY', first: ['story.new', 'file.new'], rule: THE_VIEWS_OWN },
  ...inStates(['SIM', 'OBSERVE', 'BOTTLENECK'], 'jump', ['select.byName'], 'also said'),
  { typed: 'jump', state: 'STORY', first: ['story.end', 'select.byName'], rule: THE_VIEWS_OWN },
  // One piece of work goes the same way every time: the command that runs it again (`run.again`) is greyed there, and the word leads.
  ...inStates(['STORY', 'OBSERVE'], 'run', ['run.toggle', 'run.again'], 'also said', { greyed: ['run.again'] }),
  { typed: 'run', state: 'SIM', first: ['simulate.length.month', 'run.toggle'], rule: THE_VIEWS_OWN },
  { typed: 'run', state: 'BOTTLENECK', first: ['run.again', 'run.toggle'], rule: THE_VIEWS_OWN },
]

/** The words of ./alsoSaid.ts, and the shape of a word while building against its command in every other view. */
const WORDS_THAT_ARE_THE_THING: FirstRows[] = [
  ...inStates(BUILDING, 'agent', [c('agent'), 'agent.chat', 'agent.newChat', 'agent.stop'], 'also said; the shape while building', { greyed: ['agent.stop'] }),
  ...inStates(BUILDING, 'coding', [c('agent')], 'also said'),
  ...inStates(BUILDING, 'coding agent', [c('agent')], 'also said'),
  ...inStates(BUILDING, 'ci', [c('ci-pipeline')], 'also said'),
  ...inStates(BUILDING, 'pr', [c('pull-request')], 'also said'),
  ...inStates(BUILDING, 'tool', [c('mcp-server')], 'also said'),
  ...inStates(['B0', ...OTHER_VIEWS], 'slide', ['factory.present'], 'also said'),
  // The old word and the new ones of the command that runs a scenario again: greyed while one piece of work is played.
  { typed: 'luck', state: 'B0', first: ['run.again'], greyed: ['run.again'], rule: AS_IT_WAS },
  ...each('SIM', AS_IT_WAS, { luck: 'run.again', chances: 'run.again', 'different chances': 'run.again', 'run again': 'run.again' }),
  ...each('B0', 'also said', { chat: 'agent.chat', new: 'file.new', help: 'help.tutorials', jump: 'select.byName' }),
  { typed: 'run', state: 'B0', first: ['run.toggle'], rule: 'also said' },
  { typed: 'remove', state: 'B1', first: ['edit.delete'], rule: 'also said' },
  { typed: 'remove', state: 'B0', first: ['edit.delete'], greyed: ['edit.delete'], rule: 'also said; a greyed row stays' },
  { typed: 'remove', state: 'SV', first: ['edit.delete', 'view.startView.clear'], greyed: ['edit.delete'], rule: 'also said; a greyed row stays' },
  { typed: 'build', state: 'SIM', first: ['factory.view.build'], rule: 'the command in every other view' },
  { typed: 'build', state: 'B0', first: [c('build'), 'factory.view.build'], rule: 'the shape while building' },
]

/**
 * The seven views, in the order the list has them for “go to”: the Movie view stands where its title puts it, after Story, and the
 * view “Phases” after it, before Observe.
 */
const THE_VIEWS = ['factory.view.build', 'factory.view.story', 'factory.view.movie', 'factory.view.phases', 'factory.view.observe', 'factory.view.simulate', 'factory.view.bottleneck'] as const

/** The rules of the four pairs that walk between layers. None has an end: whatever lists the row that walks and the row that changes the drawing walks. */
const WALKS_WHILE_IT_CAN = 'steps aside for the walk while the walk can run, whatever was typed'
const WALKS_GREYED_TOO = 'steps aside for the walk whether or not the walk can run, whatever was typed'

/** The rule of ./order.ts for a command that takes something away, wherever a row holds it. */
const TAKING_AWAY_IS_ASKED_FOR = 'a command that takes something away leads only where what was typed asks for it'

/** A row that has what was typed whole leads over those that only have its letters (`aWholeWordBeforeLetters` of ./order.ts), and what led so stands under it. */
const A_WHOLE_WORD_LEADS = 'the row that has the word whole leads: those that only have its letters stand under it'

/** A row that steps aside for one other (`STEPS_ASIDE`): the start view, going to a shape, and going from layer to layer. */
const STEPPING_ASIDE: FirstRows[] = [
  { typed: 'leads', state: 'B0', first: [c('business-apps-crm'), 'whatIs.open'], greyed: ['whatIs.open'], rule: 'steps aside while it cannot run' },
  { typed: 'leads', state: 'B1', first: ['whatIs.open', c('business-apps-crm')], rule: 'steps aside while it cannot run' },
  { typed: 'start view', state: 'B0', first: ['view.startView', 'view.startView.clear'], greyed: ['view.startView.clear'], rule: 'steps aside while it cannot run' },
  // With one set, “start view” still means setting one, here: the row that removes it led, and Enter removed it unasked.
  { typed: 'start view', state: 'SV', first: ['view.startView', 'view.startView.clear'], rule: TAKING_AWAY_IS_ASKED_FOR },
  { typed: 'remove start view', state: 'SV', first: ['view.startView.clear'], rule: AS_IT_WAS },
  { typed: 'remove start view', state: 'B0', first: ['view.startView.clear'], greyed: ['view.startView.clear'], rule: 'steps aside while it cannot run' },
  // On the way to “remove”: the command that sets a start view is found by the start of its keyword “remember” alone.
  { typed: 'rem', state: 'B0', first: ['view.startView.clear'], greyed: ['view.startView.clear'], rule: 'a greyed row gives its place only for whole words' },
  { typed: 'edit the explanation', state: 'B1', first: ['explain.write', 'explain.remove'], greyed: ['explain.remove'], rule: 'steps aside while it cannot run' },
  // “go to” with no view named after it: the row that selects a shape by its name, and right under it the views: the five as they always stood, the sixth among them.
  ...['go t', 'go to'].flatMap((typed) => inStates(['B0', 'SIM'], typed, ['select.byName', ...THE_VIEWS], 'steps aside while the other can run, up to “go to”')),
  // A further word names a view, and “to” alone is on its way elsewhere (“tool”): the pair has ended, the rows are what they were.
  ...inStates(['B0', 'SIM'], 'go to b', ['factory.view.build', 'factory.view.bottleneck'], AS_IT_WAS),
  ...inStates(['B0', 'SIM'], 'go to bu', ['factory.view.build'], AS_IT_WAS),
  ...inStates(['B0', 'SIM'], 'go to build', ['factory.view.build'], AS_IT_WAS),
  ...inStates(['B0', 'SIM'], 'go to s', ['factory.view.story', 'factory.view.simulate'], AS_IT_WAS),
  ...inStates(['B0', 'SIM'], 'to', ['factory.view.build', 'factory.view.story'], AS_IT_WAS),
  { typed: 'layer above', state: 'B0', first: ['layer.up', 'layer.addAbove'], rule: WALKS_WHILE_IT_CAN },
  { typed: 'layer below', state: 'B0', first: ['layer.addBelow'], rule: WALKS_WHILE_IT_CAN },
  { typed: 'next layer', state: 'B0', first: ['layer.up', 'layer.colour.next'], rule: WALKS_GREYED_TOO },
  // On the lowest layer there is none below: the row that goes there leads greyed and Enter does nothing, where it recoloured the layer.
  { typed: 'previous layer', state: 'B0', first: ['layer.down', 'layer.colour.previous'], greyed: ['layer.down'], rule: WALKS_GREYED_TOO },
  { typed: 'layer below', state: 'MID', first: ['layer.down', 'layer.addBelow'], rule: WALKS_WHILE_IT_CAN },
  { typed: 'previous layer', state: 'MID', first: ['layer.down', 'layer.colour.previous'], rule: WALKS_GREYED_TOO },
  // A word cut short and the two words in the other order walk too: main walked for them.
  { typed: 'prev layer', state: 'MID', first: ['layer.down', 'layer.colour.previous'], rule: WALKS_GREYED_TOO },
  ...inStates(['MID', 'TOP'], 'layer previous', ['layer.down', 'layer.colour.previous'], WALKS_GREYED_TOO),
  ...inStates(['B0', 'MID', 'B1'], 'layer next', ['layer.up', 'layer.colour.next'], WALKS_GREYED_TOO),
  // At the ends there is no layer to walk to: the walk leads greyed and Enter does nothing, as for “previous layer” and “next layer”.
  ...inStates(['B0', 'B1'], 'layer previous', ['layer.down', 'layer.colour.previous'], WALKS_GREYED_TOO, { greyed: ['layer.down'] }),
  { typed: 'layer next', state: 'TOP', first: ['layer.up', 'layer.colour.next'], greyed: ['layer.up'], rule: WALKS_GREYED_TOO },
  { typed: 'layer above', state: 'TOP', first: ['layer.addAbove'], rule: WALKS_WHILE_IT_CAN },
  { typed: 'next layer', state: 'TOP', first: ['layer.up', 'layer.colour.next'], greyed: ['layer.up'], rule: WALKS_GREYED_TOO },
  // “above”, “below” and the two words in the other order say where, not “make”: each goes to that layer while there is one, as on main.
  ...['abo', 'above', 'above l', 'above layer'].flatMap((typed) => inStates(['B0', 'MID', 'B1'], typed, ['layer.up', 'layer.addAbove'], WALKS_WHILE_IT_CAN)),
  ...['bel', 'below', 'below l', 'below layer'].flatMap((typed) => inStates(['MID', 'TOP'], typed, ['layer.down', 'layer.addBelow'], WALKS_WHILE_IT_CAN)),
  // With no layer there they add one, as they always did.
  ...['above', 'above layer'].flatMap((typed) => inStates(['TOP'], typed, ['layer.addAbove'], AS_IT_WAS)),
  ...['below', 'below layer'].flatMap((typed) => inStates(['B0', 'B1'], typed, ['layer.addBelow'], AS_IT_WAS)),
  // One word away from those, as main walked for them: “the” or “this” before the words, a plural, “up” for “above”, an article in the middle. Each
  // led with the row that changes the drawing; ./walk.test.ts holds the whole class.
  ...['the next layer', 'this next layer', 'next layers', 'next the layer', 'a next layer'].flatMap((typed) => inStates(['MID', 'B0'], typed, ['layer.up', 'layer.colour.next'], WALKS_GREYED_TOO)),
  ...['the previous layer', 'previous layers', 'a layer previous'].flatMap((typed) => inStates(['MID', 'TOP'], typed, ['layer.down', 'layer.colour.previous'], WALKS_GREYED_TOO)),
  ...['up a layer', 'layers above', 'storey above', 'layer above layer'].flatMap((typed) => inStates(['MID', 'B0'], typed, ['layer.up', 'layer.addAbove'], WALKS_WHILE_IT_CAN)),
  ...['layers below', 'storey below'].flatMap((typed) => inStates(['MID', 'TOP'], typed, ['layer.down', 'layer.addBelow'], WALKS_WHILE_IT_CAN)),
  // At the ends they lead as “next layer” and “previous layer” do there: the walk greyed, and Enter does nothing.
  { typed: 'the next layer', state: 'TOP', first: ['layer.up', 'layer.colour.next'], greyed: ['layer.up'], rule: WALKS_GREYED_TOO },
  { typed: 'the previous layer', state: 'B0', first: ['layer.down', 'layer.colour.previous'], greyed: ['layer.down'], rule: WALKS_GREYED_TOO },
  // An article FIRST changes nothing of that, on the way to the words too: “a layer” goes to the layer above while there is one, as main did.
  ...['a la', 'a layer', 'a layer above'].flatMap((typed) => inStates(['B0', 'MID'], typed, ['layer.up', 'layer.addAbove'], WALKS_WHILE_IT_CAN)),
  { typed: 'a layer below', state: 'MID', first: ['layer.down', 'layer.addBelow'], rule: WALKS_WHILE_IT_CAN },
  // With no layer above they add one, as they always did.
  ...['a la', 'a layer'].flatMap((typed) => inStates(['TOP'], typed, ['layer.addAbove'], AS_IT_WAS)),
  ...inStates(['B0', 'MID'], 'add layer above', ['layer.addAbove'], AS_IT_WAS),
  ...each('B0', AS_IT_WAS, { 'next layer colour': 'layer.colour.next', 'layer colour': 'layer.colour.next' }),
  ...each('B0', AS_IT_WAS, { 'ask agent': 'agent.chat', 'ask the agent': 'agent.chat' }),
  // What the Play button is called in Story, typed into the list: Play, by its own search word “story” (only scattered letters were found).
  ...['play the story', 'story play'].flatMap((typed) => inStates(['B0', 'STORY', 'SIM'], typed, ['run.toggle'], 'what was typed decides')),
  // “an”, on its way to “an agent”: the greyed row that adds an explanation led where nothing is selected to explain.
  ...inStates(['SIM', 'STORY'], 'an', ['agent.chat', 'explain.write'], 'steps aside while it cannot run', { greyed: ['explain.write'] }),
  // “go to” with a name after it: the row that selects a shape by its name, where no row is found that “go to” are the own words of
  // (scattered letters, nothing, or a shape whose words the letters of “go” merely begin).
  ...['go to the reviewer', 'go to reviewer', 'go to triage'].flatMap((typed) => inStates(['B0', 'SIM', 'STORY'], typed, ['select.byName'], 'what follows “go to” is a name')),
  ...each('B0', 'what follows “go to” is a name', { 'go to agent': 'select.byName', 'go to coding agent': 'select.byName', 'go to person': 'select.byName', 'go to pull request': 'select.byName' }),
  // A greyed row that the words name stays where its name puts it.
  { typed: 'go to what holds work up', state: 'B0', first: ['factory.waits.next'], greyed: ['factory.waits.next'], rule: 'a greyed row stays where its name puts it' },
]

/** What a newcomer calls a shape: the shape, in every view. Each led to another shape, to a greyed row, or redrew every shape (“robot”). */
const A_NEWCOMERS_SHAPES = { robot: c('agent'), robots: c('agent'), customer: c('user'), human: c('person'), llm: c('model'), db: c('database'), review: c('code-review') }
/** “bot” with them, wherever “Align bottom” is greyed: it answered that row, and Enter did nothing. */
const SHAPES_AND_BOT = { ...A_NEWCOMERS_SHAPES, bot: c('agent') }
/** Several things selected: two shapes, and everything on the layer in hand. */
const SEVERAL = ['B2', 'ALL'] as const

/** The words a newcomer types that did not lead with what is meant (the look at the first cut), and what each must bring now. */
const A_NEWCOMERS_WORDS: FirstRows[] = [
  ...[...BUILDING, 'C1' as const, ...OTHER_VIEWS].flatMap((state) => each(state, 'also said', SHAPES_AND_BOT)),
  ...SEVERAL.flatMap((state) => each(state, 'also said', A_NEWCOMERS_SHAPES)),
  // On the way to “robot” the shape leads as it will: the theme “Factory floor” led by a word of its second line, and Enter redrew every shape.
  ...['rob', 'robo'].flatMap((typed) => inStates([...BUILDING, 'SIM'], typed, [c('agent'), 'theme.factory-floor'], 'steps aside while the other can run, up to “robot”')),
  // Before that the list is what it was, and so is Basic's.
  { typed: 'ro', state: 'B0', first: [c('rollback')], rule: AS_IT_WAS },
  { typed: 'rob', state: 'BASIC', first: ['theme.factory-floor'], rule: AS_IT_WAS },
  // With two shapes or more selected “bot” is on its way to “bottom”, which aligns them: the list jumped to AI agent on the “t” and back.
  ...inStates(SEVERAL, 'bot', ['arrange.alignBottom', c('agent')], 'steps aside while the other can run, up to “bot”'),
  // “layer” alone is a new layer, as “person” is a new person: the row that hides the layer in hand led.
  ...['laye', 'layer'].flatMap((typed) => inStates(['B0', 'MID', 'TOP', 'B1', 'C1', ...SEVERAL], typed, ['layer.addAbove', 'layer.toggleVisible'], 'steps aside while the other can run, up to “layer”')),
  // "Lay the layers apart in the flat view" begins with the word: it stands right under the command that leads for it, and under the 2D view for "flat".
  ...inStates(['B0', 'MID', 'TOP', 'B1', 'C1', ...SEVERAL], 'lay', ['layer.addAbove', 'view.layersApart'], 'steps aside while the other can run, up to “layer”'),
  ...inStates(['B0'], 'flat', ['view.2d', 'view.layersApart'], 'steps aside whether or not the other can run, up to “flat”'),
  // With one shape or connector selected a name is its name: the layer's row led, and the name typed next went to the layer.
  ...['ren', 'rename'].flatMap((typed) => inStates(['B1', 'C1'], typed, ['edit.text', 'layer.rename'], 'steps aside while the other can run, up to “rename”')),
  // With nothing selected, or several things (“Edit text” waits for one), the layer in hand is renamed, as before.
  ...inStates(['B0', ...SEVERAL], 'rename', ['layer.rename'], AS_IT_WAS),
  { typed: 'rename layer', state: 'B1', first: ['layer.rename'], rule: AS_IT_WAS },
  ...inStates(['B1', 'C1'], 'name', ['edit.text', 'select.byName'], 'steps aside while the other can run, up to “name”'),
  ...inStates(['B0', ...SEVERAL], 'name', ['select.byName'], AS_IT_WAS),
  { typed: 'by name', state: 'B1', first: ['select.byName'], rule: AS_IT_WAS },
  // A connector, by the words people have for one. Nothing selected: the pointer's tool. One shape: the dialog that
  // connects it by a name, which needs no pointer. Several: the connector between them.
  ...(['B0', ...OTHER_VIEWS] as const).flatMap((state) => each(state, 'also said', { arrow: 'tool.connect', line: 'tool.connect' })),
  { typed: 'link', state: 'B0', first: ['tool.connect'], rule: AS_IT_WAS },
  ...['connect', 'link', 'arrow', 'line'].flatMap((typed): FirstRows[] => [
    { typed, state: 'B1', first: ['insert.connectTo', 'tool.connect'], rule: 'steps aside while the other can run, up to the word' },
    { typed, state: 'B2', first: ['insert.connector', 'tool.connect'], rule: 'steps aside while the other can run, up to the word' },
  ]),
  // “arrow to” goes on to the other shape's name: with one shape selected the dialog that asks for it leads on the way
  // there and with a name after it, as on main. “arrow” is the pointer's tool too: its row led from the “t” on, and Enter armed it.
  ...['arrow t', 'arrow to', 'line t', 'line to'].flatMap((typed) => inStates(['B1'], typed, ['insert.connectTo', 'tool.connect'], 'steps aside while the other can run, up to “arrow to”')),
  ...each('B1', 'what follows “arrow to” is a name', {
    'arrow to reviewer': 'insert.connectTo',
    'arrow to the reviewer': 'insert.connectTo',
    'line to triage': 'insert.connectTo',
    'connect to reviewer': 'insert.connectTo',
    'link to the reviewer': 'insert.connectTo',
  }),
  // The row stays while the name is typed: at the first letter of some names the pointer's tool led again (main: the dialog), and at
  // “arrow to the” a row that adds a shape to the right (on main too, where Enter added one).
  ...each('B1', 'what follows “arrow to” is a name, from its first letter on', {
    'arrow to t': 'insert.connectTo',
    'arrow to a': 'insert.connectTo',
    'arrow to the': 'insert.connectTo',
    'arrow to the r': 'insert.connectTo',
    'arrow to the rev': 'insert.connectTo',
    'line to c': 'insert.connectTo',
  }),
  // With no one shape selected the dialog cannot run: the word's row stays, and the dialog's stands greyed under it.
  ...inStates(['B0', 'C1'], 'arrow to', ['tool.connect', 'insert.connectTo'], 'a pair holds while the other can run', { greyed: ['insert.connectTo'] }),
  // A connector in hand is what its words mean: “arrow” its arrowheads and “line” its colours, as they always were, also
  // where shapes are selected with it. The pointer's tool led, and with shapes selected Enter joined every one of them.
  ...inStates(['C1', 'ALL'], 'arrow', ['style.cycleArrows', 'tool.connect'], 'steps aside while the other can run, up to “arrow”'),
  ...inStates(['C1', 'ALL'], 'line', ['style.line.ink', 'tool.connect'], 'steps aside while the other can run, up to “line”'),
  ...each('C1', AS_IT_WAS, { connect: 'tool.connect', link: 'tool.connect' }),
  ...['connect', 'link'].flatMap((typed) => inStates(['ALL'], typed, ['insert.connector', 'tool.connect'], 'steps aside while the other can run, up to the word')),
  // “turn around” turns the selected connector round. In the flat view nothing orbits: the four rows that orbit the 3D view led, greyed.
  { typed: 'turn around', state: 'C1', first: ['style.reverse', 'view.orbit.left'], greyed: ['view.orbit.left'], rule: 'steps aside while it cannot run, up to “turn around”' },
  { typed: 'turn around', state: 'B0', first: ['view.orbit.left'], greyed: ['view.orbit.left'], rule: 'a greyed row stays where its name puts it' },
  // With nothing selected the canvas is what a colour can be given to; with a shape, what leaves it. With a connector
  // its own colours can run right under the greyed row: the canvas is not what is in hand, and the list is what it was.
  ...['colour', 'color'].flatMap((typed): FirstRows[] => [
    { typed, state: 'B0', first: ['view.background.custom', 'edit.mark'], greyed: ['edit.mark'], rule: 'steps aside while it cannot run' },
    ...inStates(['B1', ...SEVERAL], typed, ['edit.mark'], AS_IT_WAS),
    { typed, state: 'C1', first: ['edit.mark', 'style.line.ink'], greyed: ['edit.mark'], rule: 'steps aside for the canvas unless a connector’s colour can run' },
  ]),
]

/** A service of AWS typed by its own name, and the words that stay with a row of the app or the catalogue. */
const AWS_BY_NAME: FirstRows[] = [
  ...each('B0', 'a service by its name', {
    s3: c('aws-simple-storage-service'),
    sns: c('aws-simple-notification-service'),
    iam: c('aws-identity-and-access-management'),
    ecr: c('aws-elastic-container-registry'),
  }),
  ...each('B0', AS_IT_WAS, { bedrock: c('bedrock'), bedr: c('bedrock'), lambda: c('aws-lambda'), sqs: c('aws-simple-queue-service'), ec2: c('aws-ec2'), q: c('queue') }),
  ...each('B0', 'a command of the app holds the word', {
    inspector: 'view.panel.inspector',
    backup: 'file.export.json',
    transform: 'view.gizmo',
    'x-ray': 'view.dive',
    cloudwatch: 'run.open',
    agentcore: 'insert.aws',
  }),
]

/** The everyday words of a shape: they list it, and put it first where nothing or scattered letters were found. */
const EVERYDAY_WORDS: FirstRows[] = [
  ...BUILDING.flatMap((state) =>
    each(state, 'an everyday word', {
      backlog: c('work-queue'),
      approver: c('reviewer'),
      kanban: c('task-board'),
      coder: c('developer'),
      bug: c('production-issue'),
    }),
  ),
  { typed: 'bucket', state: 'B0', first: [c('storage'), c('aws-simple-storage-service')], rule: 'an everyday word before a service that mentions it' },
  { typed: 'postgres', state: 'B0', first: [c('database'), c('aws-aurora')], rule: 'an everyday word before a service that mentions it' },
  { typed: 'redis', state: 'B0', first: [c('cache'), c('aws-elasticache')], rule: 'an everyday word before a service that mentions it' },
  ...each('U', AS_IT_WAS, { revert: 'edit.undo' }),
  ...each('B0', AS_IT_WAS, {
    toggle: 'view.panel.layers',
    page: 'file.export.pdf',
    design: 'factory.panel',
    hidden: 'view.reveal',
    issues: 'build.findings',
    contents: 'select.layer',
    upload: 'insert.image',
    approve: c('reviewer'),
    firehose: c('aws-data-firehose'),
    'data firehose': c('aws-data-firehose'),
  }),
  { typed: 'sync', state: 'B0', first: [c('abstract-realtime-sync'), c('aws-appsync')], rule: 'a shape whose name has the word stands above one that has it as the end of a joined word' },
  // The row before it follows the run (the title of `run.follow` says "pointer" only while its key follows a piece of work).
  { typed: 'pointer', state: 'B0', first: [], listed: ['tool.select'], rule: AS_IT_WAS },
  { typed: 'mail', state: 'B0', first: [c('email')], listed: [c('aws-workmail')], rule: A_PART_OF_A_JOINED_WORD },
  { typed: 'store', state: 'B0', first: ['file.save'], listed: [c('database')], rule: 'an everyday word lists its shape' },
]

/** “a person” is “person”, and “a backlog” is “backlog”. */
const WITHOUT_ARTICLE: FirstRows[] = [
  ...each('B0', 'an article is left out', { 'a person': c('person'), 'an ai agent': c('agent'), 'an agent': c('agent'), 'a queue': c('queue'), 'a backlog': c('work-queue') }),
  { typed: 'a bucket', state: 'B0', first: [c('storage'), c('aws-simple-storage-service')], rule: 'an article is left out' },
]

/** What no rule of the order may move: the names of shapes and commands, the greyed rows, the pinned ones. */
const HOLD: FirstRows[] = [
  ...inStates(BUILDING, 'person', [c('person'), 'insert.person'], 'the factory’s shape before Basic’s outline'),
  ...inStates(BUILDING, 'per', [c('person'), 'insert.person'], 'the factory’s shape before Basic’s outline'),
  ...inStates(BUILDING, 'tri', [c('trigger'), c('triage-agent')], 'the shorter name first'),
  ...inStates(BUILDING, 'data', [c('database')], 'the beginning of a shape’s name'),
  { typed: 'tri', state: 'B0', first: [c('trigger'), c('triage-agent')], usedLast: [c('triage-agent')], rule: 'what was used last moves no row' },
  ...BUILDING.flatMap((state) =>
    each(state, AS_IT_WAS, {
      'ai agent': c('agent'),
      ai: c('agent'),
      triage: c('triage-agent'),
      queue: c('queue'),
      que: c('queue'),
      reviewer: c('reviewer'),
      rev: c('reviewer'),
      trigger: c('trigger'),
      ticket: c('new-ticket'),
      model: c('model'),
      gate: c('approval-gate'),
      database: c('database'),
      pipeline: c('ci-pipeline'),
      user: c('user'),
      'claude code': c('claude-code'),
      'pull request': c('pull-request'),
    }),
  ),
  ...each('B0', AS_IT_WAS, {
    simulate: 'factory.view.simulate',
    story: 'factory.view.story',
    observe: 'factory.view.observe',
    bottleneck: 'factory.view.bottleneck',
    play: 'run.toggle',
    present: 'factory.present',
    fit: 'view.fit',
    save: 'file.save',
    export: 'file.export',
    tutorial: 'help.tutorials',
    'new diagram': 'file.new',
    'new scenario': 'scenario.new',
    scenario: 'scenario.new',
    '3d': 'view.3d',
    dark: 'view.theme',
    'ai factory': 'factory.interface.factory',
    factory: 'factory.interface.factory',
    basic: 'factory.interface.basic',
    'full screen': 'view.fullScreen',
    'add layer': 'layer.addAbove',
    'new layer': 'layer.addAbove',
    level: 'layer.addAbove',
    tier: 'layer.addAbove',
    'switch layer': 'layer.up',
    'go to layer': 'layer.up',
    next: 'run.stepForward',
    focus: 'layer.solo',
    distraction: 'view.buildOnly',
    zen: 'view.buildOnly',
    select: 'select.all',
    sel: 'select.all',
  }),
  ...each(
    'B0',
    'a greyed row stays where its name puts it',
    {
      undo: 'edit.undo',
      redo: 'edit.redo',
      delete: 'edit.delete',
      delet: 'edit.delete',
      copy: 'edit.copy',
      duplicate: 'edit.duplicate',
      white: 'style.fill.white',
      slate: 'style.fill.slate',
      bottom: 'arrange.alignBottom',
      'top to bottom': 'arrange.distributeZ',
      take: 'edit.mark.clear',
      'dot colour': 'edit.mark',
    },
    true,
  ),
  ...inStates(['B0', 'BASIC'], 'connect', ['tool.connect'], 'pinned'),
  ...inStates(['B0', 'B1', 'BASIC'], 'connector', ['tool.connect'], 'pinned'),
  ...each('B1', 'pinned', { 'connect to': 'insert.connectTo', 'way back': 'insert.connectTo', 'join to': 'insert.connectTo', 'link to': 'insert.connectTo' }),
]

/** Basic's list is to the row what it was: the first five rows the tree gave there before any rule of the order. */
const BASIC: FirstRows[] = [
  { typed: 'agent', state: 'BASIC', first: ['agent.chat', 'agent.newChat', 'agent.stop', c('agent-loop'), c('agent-step')], greyed: ['agent.stop'], rule: AS_IT_WAS },
  // The list as any door but “/” opens it is for anything: “data” may mean the flow. After “/” the shape leads (./shapeBegun.test.ts).
  { typed: 'data', state: 'BASIC', first: ['flow.toggle', 'flow.faster', 'flow.slower', 'flow.stop', c('database')], rule: AS_IT_WAS },
  { typed: 'ci', state: 'BASIC', first: [c('ci-fixer-agent'), c('ci-pipeline'), c('cicd-system'), c('gitlab-ci'), 'layer.sheetShape.circle', c('abstract-ci-build')], rule: A_WHOLE_WORD_LEADS },
  { typed: 'pr', state: 'BASIC', first: ['factory.present', c('production'), c('product-person'), c('production-issue'), c('preview-environment')], rule: AS_IT_WAS },
  { typed: 'tool', state: 'BASIC', first: [c('tool-call'), c('tool-gateway'), c('mcp-server'), 'tool.hand', 'tool.select'], rule: AS_IT_WAS },
  { typed: 'chat', state: 'BASIC', first: [c('chat-message'), 'agent.chat', c('web-chat'), 'agent.history', 'agent.newChat'], rule: 'as it was, and the chat history where its title says the word' },
  { typed: 'new', state: 'BASIC', first: [c('new-ticket'), 'file.new', 'agent.newChat', 'diagram.wrap', 'layer.addAbove'], greyed: ['diagram.wrap'], rule: AS_IT_WAS },
  {
    typed: 'remove',
    state: 'BASIC',
    first: ['view.startView.clear', 'edge.clearBends', 'explain.remove', 'diagram.remove', 'layer.delete'],
    greyed: ['view.startView.clear', 'edge.clearBends', 'explain.remove', 'diagram.remove'],
    rule: AS_IT_WAS,
  },
  { typed: 'help', state: 'BASIC', first: ['help.shortcuts', 'help.singleKeys', 'help.tutorials', 'help.tutorial.firstSteps', 'help.tutorial.drawing'], rule: AS_IT_WAS },
  {
    typed: 's3',
    state: 'BASIC',
    first: [c('aws-simple-storage-service'), c('aws-s3-on-outposts'), c('aws-simple-storage-service-glacier')],
    rule: A_WHOLE_WORD_LEADS,
  },
  { typed: 'backlog', state: 'BASIC', first: [c('work-queue')], listed: [c('task-board'), c('task-item')], rule: BY_ITS_PAGE },
  // The shape “Build station” stands third, by its label “Build”. The tutorial “Build a story” stands fifth, before Basic's own “Build a drawing”, and “Use the AI factory interface” seventh: both tutorials' titles begin
  // with the word and the shorter one scores higher; Basic's list has no rule that holds a row back, and a pair moves the first row alone.
  { typed: 'build', state: 'BASIC', first: [c('build'), 'factory.view.build', c('abstract-station-build'), c('failed-build'), 'help.tutorial.storyBuild', 'help.tutorial.drawing', 'factory.interface.factory'], rule: 'as it is: of two titles that begin with the word the shorter stands first' },
  { typed: 'a person', state: 'BASIC', first: [c('ask-person'), 'insert.person', c('person'), 'style.shape.person', c('agent-console')], greyed: ['style.shape.person'], rule: AS_IT_WAS },
  { typed: 'layer above', state: 'BASIC', first: ['layer.addAbove', 'layer.up', 'layer.sendUp', 'insert.connected.above', 'layer.cut'], greyed: ['layer.sendUp', 'insert.connected.above'], rule: AS_IT_WAS },
  { typed: 'next layer', state: 'BASIC', first: ['layer.colour.next', 'layer.up', 'focus.next', 'view.reveal'], whole: true, rule: AS_IT_WAS },
  { typed: 'start view', state: 'BASIC', first: ['view.startView.clear', 'view.startView', 'diagram.open', 'view.record.take', 'view.windowBack'], greyed: ['view.startView.clear', 'diagram.open', 'view.record.take', 'view.windowBack'], whole: true, rule: 'as it was at its head: the command of View that starts a recording is listed under what led' },
]

/**
 * The agent's chats, which a person can clear, begin anew and find again:
 * the words for beginning again give "Start a new chat with the agent", the
 * words for an earlier chat give "Show the chat history…", in both interfaces. "history" alone gives the chat
 * history too, also with something to undo: Enter on it opens a list and changes nothing, where "Undo" takes a
 * change back.
 */
/**
 * The folder the agent works in (the owner's hundred-and-nineteenth message). The words that are taught for it,
 * "choose folder", lead with its command in both interfaces. "folder", typed whole, is the title of a shape and
 * still leads with that shape, as "model" does: nothing was changed to make it lead with the command.
 * "directory" is a word of the command and of the shape's second line: the shape led before the command came and
 * leads again, the command right under it; "codebase" is the command's alone and leads with it.
 */
const THE_AGENTS_FOLDER: FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'choose folder', ['agent.chooseFolder'], 'the words that are taught for the agent\'s folder lead with its command'),
  ...inStates(['B0', 'BASIC'], 'folder', [c('folder')], AS_IT_WAS),
  ...inStates(['B0', 'BASIC'], 'directory', [c('folder'), 'agent.chooseFolder'], 'the shape that led before the command came leads again, and the command stands right under it'),
  ...inStates(['B0', 'BASIC'], 'codebase', ['agent.chooseFolder'], 'the command\'s own word leads with it'),
]

const FILES_FOR_A_MESSAGE: FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'add files', ['agent.addFiles'], 'the words of the row that adds files to a message lead with its command'),
  ...inStates(['B0', 'BASIC'], 'files', [c('shared-filesystem'), 'agent.addFiles'], 'the shape that led before the command came leads again, and the command stands right under it'),
]

const THE_AGENTS_CHATS: FirstRows[] = [
  ...(['B0', 'BASIC'] as const).flatMap((state) =>
    each(state, 'the chat by the words a person types for it', {
      'new chat': 'agent.newChat',
      'clear chat': 'agent.newChat',
      'chat history': 'agent.history',
      'previous chat': 'agent.history',
      'old chats': 'agent.history',
      'earlier chats': 'agent.history',
      'delete chat': 'agent.history',
      history: 'agent.history',
    }),
  ),
  { typed: 'history', state: 'U', first: ['agent.history', 'edit.undo'], rule: 'what changes nothing before what takes a change back' },
]

/**
 * The words a person says for turning a connector round, such as "reverse line direction":
 * each gives "Reverse connector direction" first. "turn around" is a row of the pairs above.
 */
const REVERSE_A_CONNECTOR: FirstRows[] = [
  ...each('C1', 'the words a person says for it are its keywords', {
    'reverse line direction on selected lines': 'style.reverse',
    'reverse line direction': 'style.reverse',
    'reverse selected lines': 'style.reverse',
    'reverse lines': 'style.reverse',
    'reverse connectors': 'style.reverse',
    'reverse arrows': 'style.reverse',
    'flip arrows': 'style.reverse',
    'flip lines': 'style.reverse',
    'reverse flow': 'style.reverse',
    'invert direction': 'style.reverse',
    'other way': 'style.reverse',
    'change direction': 'style.reverse',
    'switch direction': 'style.reverse',
    backwards: 'style.reverse',
    opposite: 'style.reverse',
    reverse: 'style.reverse',
    'swap ends': 'style.reverse',
    direction: 'style.reverse',
  }),
  { typed: 'flip', state: 'C1', first: ['view.toggleMode', 'style.reverse'], rule: AS_IT_WAS },
  { typed: 'swap', state: 'C1', first: [c('abstract-gate-binding-change'), 'build.by.person', 'style.reverse'], greyed: ['build.by.person'], rule: A_WHOLE_WORD_LEADS },
  { typed: 'turn round', state: 'C1', first: ['style.shape.roundedBox', 'style.reverse'], greyed: ['style.shape.roundedBox'], rule: 'a greyed row stays where its name puts it' },
  // With nothing selected the command leads greyed and says why ("Select a connector first").
  { typed: 'reverse line direction on selected lines', state: 'B0', first: ['style.reverse'], greyed: ['style.reverse'], rule: 'a greyed row stays where its name puts it' },
]

/**
 * An agent of the person's own, which connects through MCP, the command line or the API: the
 * words for it give "Connect your own agent to this app…" first. A word that is a shape's name
 * keeps the shape first, so that typing it and Enter still adds the shape, and the command stands second or third
 * (for "cli" and "kiro" three and eight shapes carry the word in their names: the command is in the list under
 * them). "connect" and "agent" keep the rows they have, and the command is in the list after them; "agents", the
 * word on the top bar, lists it third, after the chat's two rows. The words for live events, a question
 * about how to turn them on among them, lead with "Live events…", which opens the dialog on that part.
 */
const A_SHAPE_KEEPS_ITS_NAME = 'a shape keeps the first row for its name; the command by its keywords'
const AN_AGENT_OF_YOUR_OWN: FirstRows[] = [
  ...(['B0', 'BASIC'] as const).flatMap((state): FirstRows[] => [
    ...each(state, 'the words a person says for it are its names and keywords', {
      prompt: 'agent.connect',
      'connect an agent': 'agent.connect',
      'my agent': 'agent.connect',
      outside: 'agent.connect',
      'mcp status': 'agent.connect',
    }),
    { typed: 'mcp', state, first: [c('mcp-server'), 'view.canvas', 'agent.connect'], rule: A_SHAPE_KEEPS_ITS_NAME },
    { typed: 'api', state, first: [c('api-call'), c('gateway'), 'agent.connect'], rule: A_SHAPE_KEEPS_ITS_NAME },
    { typed: 'skill', state, first: [c('skill'), c('skill-registry'), 'agent.connect'], rule: A_SHAPE_KEEPS_ITS_NAME },
    { typed: 'claude', state, first: [c('claude-code'), c('claude-desktop'), 'agent.connect'], rule: A_SHAPE_KEEPS_ITS_NAME },
    { typed: 'codex', state, first: [c('codex-cli'), 'agent.connect'], rule: A_SHAPE_KEEPS_ITS_NAME },
    { typed: 'server', state, first: [c('net-server'), c('mcp-server'), c('discord')], listed: ['agent.connect'], rule: A_SHAPE_KEEPS_ITS_NAME },
    { typed: 'cli', state, first: [c('kiro-cli'), c('codex-cli'), c('gemini-cli')], listed: ['agent.connect'], rule: A_SHAPE_KEEPS_ITS_NAME },
    { typed: 'kiro', state, first: [c('kiro-ide'), c('kiro-cli'), c('kiro-crew'), c('kiro-power'), c('kiro-mobile'), c('kiro-headless'), c('kiro-web'), c('kiro-vscode'), c('kiro-acp')], listed: ['agent.connect'], rule: A_SHAPE_KEEPS_ITS_NAME },
    // The word on the top bar ("Agents: yes"): the command among the first three, after the chat's two rows.
    { typed: 'agents', state, first: ['agent.chat', 'agent.newChat', 'agent.connect'], rule: 'the word on the top bar lists the command among the first three' },
    ...each(state, 'the words a person says for it are its keywords', { instruction: 'agent.connect', toolbar: 'agent.connect' }),
    { typed: 'instructions', state, first: [c('steering'), c('custom-agent'), 'agent.connect'], rule: A_SHAPE_KEEPS_ITS_NAME },
    // The question of how to turn live events on: its words lead with the dialog's part, in both interfaces.
    ...each(state, 'the title that begins with the word leads', { 'live events': 'agent.liveEvents', live: 'agent.liveEvents', events: 'agent.liveEvents' }),
  ]),
  // "Command line" is in the name of a shape: the command is not found by those two words, and the list is what it was.
  { typed: 'command line', state: 'B0', first: [c('aws-command-line-interface'), c('terminal-agent')], whole: true, rule: A_SHAPE_KEEPS_ITS_NAME },
  { typed: 'command line', state: 'BASIC', first: [c('aws-command-line-interface'), c('terminal-agent')], whole: true, rule: BY_ITS_PAGE },
  // In a state the table has no row for yet: the rows "connect" and "agent" give, with the command after them.
  { typed: 'connect', state: 'MID', first: ['tool.connect', 'flow.liveFeed', 'insert.connectTo', 'insert.connector', 'agent.connect'], greyed: ['insert.connectTo', 'insert.connector'], rule: 'no pinned row gives way: the command stands after them' },
  { typed: 'agent', state: 'MID', first: [c('agent'), 'agent.chat', 'agent.newChat', 'agent.stop'], greyed: ['agent.stop'], listed: ['agent.connect'], rule: 'no pinned row gives way: the command is in the list after them' },
]

/**
 * The words a person says for what is connected to a shape, shown on the shape's
 * card as a small map of what goes in and out, each of them a button: each
 * gives "What is this shape?" first, whose card holds the map. They stand on that command's own line of keywords.
 */
const WHAT_IS_CONNECTED: FirstRows[] = [
  ...each('B1', 'the words a person says for it are its keywords', {
    neighbours: 'whatIs.open',
    neighbors: 'whatIs.open',
    inputs: 'whatIs.open',
    outputs: 'whatIs.open',
    'comes in': 'whatIs.open',
    'goes out': 'whatIs.open',
    'what comes in': 'whatIs.open',
    'what feeds this': 'whatIs.open',
    feeds: 'whatIs.open',
    'where does it go': 'whatIs.open',
    'leads to': 'whatIs.open',
  }),
]

const A_GREYED_ROW_STAYS = 'a greyed row stays where its name puts it'

/**
 * Back and forward through the places visited, like a browser's history:
 * "Go back" and "Go forward", in both interfaces, each found by its name,
 * its title and its keywords. In every state of this table no place was visited, so both rows stand greyed under
 * their words and say why. “go” alone is on its way to “go to”, with a place to go back to and with none: the row
 * that goes to something on the drawing by its name keeps the first place, as on main, and “Go back” stands right
 * under it (the pair of ./stepsAside.ts). Inside a diagram “back” is the way out of it, as on main, and “Go back”
 * stands right under “Back to the top” (the second pair; the states IN and IN_BASIC). Both hold in Basic too,
 * where a pair holds only if it says so: “Go back” is new, and would else take there a place main gave to another:
 * “go” in Basic leads with “Go to Build”, as on main. “forward” with a step to redo and no place to go forward to
 * leads with “Redo”, which can run, as on main, in both interfaces (the third pair; the states REDO and
 * REDO_BASIC); where “Go forward” can run it leads. “history” alone stays the chat's (`THE_AGENTS_CHATS`);
 * “previous”, “next” and “return” lead with what they led with.
 */
const THE_PLACES_VISITED: FirstRows[] = [
  // By its name and by its title the row leads, and main's rows follow it in their order.
  ...inStates(['B0', 'SIM', 'BASIC'], 'back', ['visited.back'], A_GREYED_ROW_STAYS, { greyed: ['visited.back'] }),
  ...inStates(['B0', 'BASIC'], 'go back', ['visited.back'], A_GREYED_ROW_STAYS, { greyed: ['visited.back'] }),
  ...inStates(['B0', 'BASIC'], 'forward', ['visited.forward'], A_GREYED_ROW_STAYS, { greyed: ['visited.forward'] }),
  // By its keywords, and “Go forward” by its title too, each is the one row of the list.
  ...['previous place', 'where was I'].flatMap((typed) => inStates(['B0', 'BASIC'], typed, ['visited.back'], A_GREYED_ROW_STAYS, { greyed: ['visited.back'], whole: true })),
  ...['go forward', 'next place'].flatMap((typed) => inStates(['B0', 'BASIC'], typed, ['visited.forward'], A_GREYED_ROW_STAYS, { greyed: ['visited.forward'], whole: true })),
  // “go” alone: both titles begin with it and “Go back” is the shortest that does. It steps aside for the row main leads with, greyed or not; the views stand as they stood, the
  // sixth (“Go to Movie”) after Story, where its title puts it.
  ...inStates(['B0', 'SIM'], 'go', ['select.byName', 'visited.back', 'factory.view.build', 'factory.view.story', 'factory.view.movie', 'visited.forward', 'factory.view.phases', 'factory.view.observe', 'factory.view.simulate', 'factory.view.bottleneck'], 'steps aside whether or not the other can run, up to “go”', {
    greyed: ['visited.back', 'visited.forward'],
  }),
  // “visited”, the keyword both are found by and no other command: the pair is the whole list, “Go forward” first, as their scores have them.
  ...inStates(['B0', 'SIM', 'BASIC'], 'visited', ['visited.forward', 'visited.back'], A_GREYED_ROW_STAYS, { greyed: ['visited.forward', 'visited.back'], whole: true }),
  // Inside a diagram “back” is the way out of it, as on main, in both interfaces: “Go back” stands right under “Back to the top”.
  ...inStates(['IN', 'IN_BASIC'], 'back', ['diagram.root', 'visited.back'], 'steps aside while the other can run, up to “back”, in Basic too', { greyed: ['visited.back'] }),
  // “go” in Basic, where no row goes to something on the drawing by its name: “Go to Build” leads, as on main, and “Go back” stands right under it.
  { typed: 'go', state: 'BASIC', first: ['factory.view.build', 'visited.back', 'factory.view.story'], greyed: ['visited.back'], rule: 'steps aside whether or not the other can run, up to “go”, in Basic too' },
  // “forward” in Simulate too: “Redo”, which main led with, stands right under it.
  { typed: 'forward', state: 'SIM', first: ['visited.forward', 'edit.redo'], greyed: ['visited.forward', 'edit.redo'], rule: A_GREYED_ROW_STAYS },
  // With a step to redo and no place to go forward to “forward” is “Redo”, as on main, in both interfaces: the greyed “Go forward” stands right under it.
  ...inStates(['REDO', 'REDO_BASIC'], 'forward', ['edit.redo', 'visited.forward'], 'steps aside while it cannot run, up to “forward”, in Basic too', { greyed: ['visited.forward'] }),
  // On the way to the word the greyed row stays, as every greyed row does: it gives its place only for whole words.
  ...inStates(['REDO', 'REDO_BASIC'], 'forw', ['visited.forward', 'edit.redo'], 'a greyed row gives its place only for whole words', { greyed: ['visited.forward'] }),
]

/**
 * “Settings…” (src/ui/settings): the words a person types for a dialog of their own
 * choices lead with it, in both interfaces. “pointer” keeps the row it had (above) and lists it. In AI factory
 * “configure” and “customize” are it too (./alsoSaid.ts): Basic's list reads no such word, and gives for them
 * what it gave.
 */
const A_PERSONS_SETTINGS: FirstRows[] = [
  ...['settings', 'preferences', 'options', 'gestures', 'track pad', 'trackpad'].flatMap((typed) =>
    inStates(['B0', 'BASIC'], typed, ['file.settings'], 'the words for a dialog of a person’s own choices'),
  ),
  // The two verbs for it, in the five views: “configure” led with the agent's three choosers, “customize” found nothing.
  ...(['B0', 'SIM', 'STORY', 'OBSERVE', 'BOTTLENECK'] as const).flatMap((state) => each(state, 'also said', { configure: 'file.settings', customize: 'file.settings' })),
  // A word still being typed finds what it found: “config” is the shape while a factory is built.
  { typed: 'config', state: 'B0', first: [c('aws-config')], rule: AS_IT_WAS },
]
/**
 * “add a step” typed in Story: what the button “Add a step”
 * of the Story tab does, the next step, and not the step that is only a caption, whose row led from “add a s” on
 * because its title holds the typed words. While a next step can be added (the pair of ./stepsAside.ts). A word
 * after them is on its way to the caption's own title, and its row leads there, as it did.
 */
const THE_STORYS_NEXT_STEP: FirstRows[] = [
  ...['add a s', 'add a st', 'add a step'].flatMap((typed) => inStates(['STORY'], typed, ['story.addStep', 'story.note'], 'steps aside while the other can run, up to “add a step”')),
  ...each('STORY', AS_IT_WAS, { 'add a step that is only': 'story.note', 'add a step that is only a caption': 'story.note' }),
]
/**
 * Going to something on the drawing by its name (the list of commands is also the
 * dialog that finds an item by its name), as THE LIST OF COMMANDS answers the words a
 * person has for it. “find”, “search” and “locate” are the command that goes there, as “jump” is (./alsoSaid.ts),
 * in every view but where the open view has a command of its own for the word (Bottleneck's “1 Find it”). After
 * “find”, “search”, “locate”, “where is” and “jump to” a name follows, as after “go to” (the pair of
 * ./stepsAside.ts): the command's row leads and carries the name where no row is found that those words are the
 * own words of; such a row keeps the list as it was. Which ITEM of the drawing the page's list shows with these
 * commands, and whether it leads, is ./onDrawingRows.ts and not this table.
 */
const A_NAME_FOLLOWS = 'what follows the words for going there is a name'
const TO_ANYTHING_ON_THE_DRAWING: FirstRows[] = [
  // The three words in the five views. “find” answered a greyed row while a factory is built, and “locate” one in Observe.
  ...(['B0', 'SIM', 'STORY', 'OBSERVE', 'BOTTLENECK'] as const).flatMap((state) => each(state, 'also said', { search: 'select.byName', locate: 'select.byName' })),
  ...inStates(['B0', 'SIM', 'STORY', 'OBSERVE'], 'find', ['select.byName'], 'also said'),
  { typed: 'find', state: 'BOTTLENECK', first: ['bottleneck.find', 'select.byName'], rule: THE_VIEWS_OWN },
  // A name after each of the five wordings, with “the” before it or without: the row that goes there, in Build and in two other views.
  ...['find the reviewer', 'where is the reviewer', 'jump to the reviewer'].flatMap((typed) => inStates(['B0', 'SIM', 'STORY'], typed, ['select.byName'], A_NAME_FOLLOWS)),
  ...each('B0', A_NAME_FOLLOWS, {
    'find reviewer': 'select.byName',
    'find pull request': 'select.byName',
    'search reviewer': 'select.byName',
    'search the reviewer': 'select.byName',
    'locate reviewer': 'select.byName',
    'locate the reviewer': 'select.byName',
    'where is reviewer': 'select.byName',
    'where is coding agent': 'select.byName',
    'jump to reviewer': 'select.byName',
  }),
  // “where is” alone, on its way to a name: the greyed “What is this shape?” led (the “is” of its title) and Enter did nothing. It steps aside while it cannot run.
  ...inStates(['B0', 'SIM', 'STORY'], 'where is', ['select.byName', 'whatIs.open'], 'steps aside while it cannot run, up to “where is”', { greyed: ['whatIs.open'] }),
  // With one shape selected that row can run and leads, as on main.
  { typed: 'where is', state: 'B1', first: ['whatIs.open'], rule: AS_IT_WAS },
  // A wording that finds a row by those words is the list it was: the view whose second line says “find”, and Story's own last step.
  ...inStates(['B0', 'SIM'], 'find bottleneck', ['factory.view.bottleneck'], AS_IT_WAS),
  { typed: 'jump to the last step', state: 'STORY', first: ['story.end'], rule: AS_IT_WAS },
]

/**
 * The tutorial “Build a story”: the words a person types
 * for it lead with it in Story, in Build and in Basic: its title, “story tutorial”, and the two the seat gave it
 * (“make a story”, “learn story”: `words` of its row in src/tutorials/doors.ts). “build” typed in Basic is a row
 * of `BASIC`. “story” alone is “Go to Story”, with the tutorial second: the list's own order, no row.
 */
const THE_STORY_TUTORIAL: FirstRows[] = [
  ...['build a story', 'story tutorial', 'make a story', 'learn story'].flatMap((typed) => inStates(['STORY', 'B0', 'BASIC'], typed, ['help.tutorial.storyBuild'], 'the words for the tutorial lead with it')),
  // “build a” is on its way to both tutorials: “Build a drawing” leads, as it did before the new one came, in every view and in Basic (the pair of ./stepsAside.ts).
  ...inStates(['STORY', 'B0', 'BASIC'], 'build a', ['help.tutorial.drawing', 'help.tutorial.storyBuild'], 'steps aside whether or not the other can run, up to “build a”, in Basic too'),
  // One letter on the words are the story's: its tutorial leads.
  ...inStates(['STORY', 'B0', 'BASIC'], 'build a s', ['help.tutorial.storyBuild', 'help.tutorial.drawing'], 'the words for the tutorial lead with it'),
  // “make a” in Basic, on its way to “make a story”: “Create a diagram inside” led before the tutorial was found by the word, and keeps its place (the pair of ./stepsAside.ts).
  { typed: 'make a', state: 'BASIC', first: ['diagram.create', 'help.tutorial.storyBuild'], greyed: ['diagram.create'], rule: 'steps aside whether or not the other can run, up to “make a”, in Basic too' },
]
/**
 * The opening words of a question are not part of what is sought (`withoutQuestion` of
 * ./order.ts): after “how do i”, “how do you”, “how can i” and “how to” the rest is found as if it were typed
 * alone, in both interfaces. The tutorial “Build a story” by the two questions a person asks for it; “how do i
 * add a step” in Story is “add a step” there (the pair of ./stepsAside.ts); two of Basic's own.
 */
const A_QUESTION_IS_ITS_REST = 'the opening words of a question are passed over'
const A_QUESTIONS_OPENING_WORDS: FirstRows[] = [
  ...['how do I make a story', 'how to build a story'].flatMap((typed) => inStates(['STORY', 'B0', 'BASIC'], typed, ['help.tutorial.storyBuild'], A_QUESTION_IS_ITS_REST)),
  { typed: 'how do i add a step', state: 'STORY', first: ['story.addStep', 'story.note'], rule: A_QUESTION_IS_ITS_REST },
  // A person ends a question with its mark: it is passed over with the opening words.
  ...inStates(['STORY', 'B0', 'BASIC'], 'how do i make a story?', ['help.tutorial.storyBuild'], 'the opening words of a question and its mark are passed over'),
  ...each('BASIC', A_QUESTION_IS_ITS_REST, { 'how do i build a drawing': 'help.tutorial.drawing', 'how do i export': 'file.export' }),
]
/**
 * What a person asks for in their own words (`ALSO_ASKED` of ./alsoSaid.ts): each wording
 * typed whole leads with the command that does what the words say, or with the one that
 * shows, in Build and in the four other views, and after the opening words of a question; never with a shape
 * nobody asked for or with a switch. On the way to a wording, and one word past it, the list is what it was. In
 * Basic the list reads two of them alone, the two whose first row there turned single keys off
 * (`ASKED_IN_BASIC_TOO` of ./alsoSaid.ts), and gives for every other wording what it gave.
 */
const WHAT_A_PERSON_ASKS_FOR: FirstRows[] = [
  // “frees its place”, the word on a call's bar: Simulate's “Try the card's first suggestion”; in the other views it is Simulate's and stands greyed. It found nothing.
  { typed: 'frees its place', state: 'SIM', first: ['simulate.try'], rule: 'also asked' },
  ...inStates(['B0', 'STORY', 'OBSERVE', 'BOTTLENECK'], 'frees its place', ['simulate.try'], 'also asked; a greyed row stays', { greyed: ['simulate.try'] }),
  // The three its keywords carry lead with it in Simulate.
  ...each('SIM', 'the words a person says for it are its keywords', { 'lets go': 'simulate.try', 'let go': 'simulate.try', 'free its place': 'simulate.try' }),
  // In Basic too: the switch “Use single-key shortcuts” led both there, and Enter turned single keys off with no step of Undo.
  ...each('BASIC', 'also asked, in Basic too', { 'get help': 'help.tutorials', 'see keyboard shortcuts': 'help.shortcuts', 'how to get help': 'help.tutorials', 'how can i see keyboard shortcuts': 'help.shortcuts' }),
  // “let go” in Basic leads with the command that goes to a thing by its name, as in AI factory, since Basic has that command; the switch stands under it.
  // A wording Basic does not read stays the row it was (the same ruling).
  { typed: 'let go', state: 'BASIC', first: ['select.byName', 'help.singleKeys'], rule: 'in Basic as in AI factory: going to a thing by its name leads' },
  { typed: 'add an agent', state: 'BASIC', first: [c('agent-handoff')], rule: AS_IT_WAS },
  // “get help” and “see keyboard shortcuts” led with the switch “Use single-key shortcuts”, and Enter turned single keys off: the tutorials, as for “help”, and the sheet.
  ...inStates(['B0', ...OTHER_VIEWS], 'get help', ['help.tutorials'], 'also asked'),
  ...inStates(['B0', ...OTHER_VIEWS], 'see keyboard shortcuts', ['help.shortcuts'], 'also asked'),
  // As the reading asked them: the rest of a question is the wording.
  ...each('B0', 'also asked, after the opening words of a question', { 'how to get help': 'help.tutorials', 'how can i see keyboard shortcuts': 'help.shortcuts' }),
  // “change the color”, in both spellings: the canvas's chooser, as for “colour” alone; “Next layer colour” led, and Enter recoloured the layer in hand.
  ...['change the color', 'change the colour'].flatMap((typed) => inStates(['B0', ...OTHER_VIEWS], typed, ['view.background.custom'], 'also asked')),
  // “open a file”: “Open diagram” while a factory is built. In another view “Open a recorded run…”, the views' own, keeps the first row, as it always
  // did (it holds the words whole: the rule of the view's own command), and “Open diagram”, which stood fifth, stands right under it.
  { typed: 'open a file', state: 'B0', first: ['file.open'], rule: 'also asked' },
  ...inStates(OTHER_VIEWS, 'open a file', ['run.open', 'file.open'], 'also asked; the command of the open view keeps the first row'),
  // “align shapes”: the six that align, in the registry's order, greyed until two shapes are selected; “AWS Billing Conductor” led alone, by scattered letters.
  ...[['arrange.alignLeft', 'arrange.alignRight', 'arrange.alignTop', 'arrange.alignBottom', 'arrange.alignCenterX', 'arrange.alignCenterZ']].flatMap((six): FirstRows[] => [
    ...inStates(['B0', ...OTHER_VIEWS], 'align shapes', six, 'also asked; a greyed row stays', { greyed: six }),
    { typed: 'align shapes', state: 'B2', first: six, rule: 'also asked' },
  ]),
  // “hide a layer”: the switch that hides the layer in hand; “Show this layer and those beneath” led.
  ...inStates(['B0', ...OTHER_VIEWS], 'hide a layer', ['layer.toggleVisible'], 'also asked'),
  // “add an agent”: the shape, as for “an agent” and “add agent”; “Handoff from an agent” led.
  ...inStates(['B0', ...OTHER_VIEWS], 'add an agent', [c('agent')], 'also asked'),
  // “share”: the Export dialog, which shows; the zone “Shared filesystem” led. One letter short of the word and one letter on, the zone leads as it did.
  ...inStates(['B0', ...OTHER_VIEWS], 'share', ['file.export'], 'also asked'),
  ...['shar', 'shared'].map((typed): FirstRows => ({ typed, state: 'B0', first: [c('shared-filesystem')], rule: AS_IT_WAS })),
  // “add a label”: free text on the layer; the shape “Triage agent” led.
  ...inStates(['B0', ...OTHER_VIEWS], 'add a label', ['insert.text'], 'also asked'),
  // “create a new diagram”: “New diagram”; the greyed “Create a diagram inside” led, and Enter did nothing. “create” alone keeps that row: its Enter
  // never puts the open drawing away.
  ...inStates(['B0', ...OTHER_VIEWS], 'create a new diagram', ['file.new'], 'also asked'),
  { typed: 'create', state: 'B0', first: ['diagram.create'], greyed: ['diagram.create'], rule: AS_IT_WAS },
  // “duplicate a shape”: Duplicate, greyed until something is selected; it found nothing.
  ...inStates(['B0', ...OTHER_VIEWS], 'duplicate a shape', ['edit.duplicate'], 'also asked; a greyed row stays', { greyed: ['edit.duplicate'] }),
  { typed: 'duplicate a shape', state: 'B1', first: ['edit.duplicate'], rule: 'also asked' },
  // “use dark mode”: the theme's switch, as “dark” and “dark mode”; it found nothing.
  ...inStates(['B0', ...OTHER_VIEWS], 'use dark mode', ['view.theme'], 'also asked'),
]

/**
 * “Move into the diagram inside…”: with shapes
 * selected the words for it lead with it; with none it is greyed and stands behind what led before it came
 * (`STANDS_BEHIND` of ./stepsAside.ts), in both interfaces; where nothing else is found it is the one row.
 */
const BEHIND_WHILE_GREYED = 'stands behind while it cannot run: what led before it leads'
const INTO_THE_DIAGRAM_INSIDE: FirstRows[] = [
  ...(['B1', 'B2'] as const).flatMap((state) =>
    each(state, 'the words a person says for it are its title and keywords', { 'move into': 'diagram.moveInto', 'move inside': 'diagram.moveInto', 'put inside': 'diagram.moveInto' }),
  ),
  // With nothing selected it waits: what main led with leads, and the greyed row is in the list after it.
  ...inStates(['B0', 'SIM', 'BASIC'], 'move into', ['focus.layers'], BEHIND_WHILE_GREYED, { listed: ['diagram.moveInto'] }),
  // “put in” is a row of `PUT_IN_A_ZONE` where that command is: in Basic, which has it not, the shape “Cloud computer” leads as it did.
  { typed: 'put in', state: 'BASIC', first: [c('computer')], listed: ['diagram.moveInto'], rule: BEHIND_WHILE_GREYED },
  ...inStates(['B0', 'BASIC'], 'move inside', ['diagram.remove', 'diagram.moveInto'], BEHIND_WHILE_GREYED, { greyed: ['diagram.remove', 'diagram.moveInto'], whole: true }),
  // Nothing else is found but the command that puts a copy of a diagram inside: both greyed, each with its reason.
  ...inStates(['B0', 'BASIC'], 'put inside', ['diagram.putCopy', 'diagram.moveInto'], A_GREYED_ROW_STAYS, { greyed: ['diagram.putCopy', 'diagram.moveInto'], whole: true }),
]

/**
 * “Put in…”: “put in”, “put i”,
 * “surround”, “enclose” and “wall round” lead with it in AI factory, greyed with nothing selected, and “Move into
 * the diagram inside…” stands right under it for “put in” where shapes are selected; “group” leads with Group and
 * “wrap” keeps the Wrap first. What a zone IS finds it second: “sandbox” by its keyword, “agent runtime”, “zone” and “boundary” as
 * wordings (./alsoSaid.ts), each right under the shape or the outline of that name (the pairs of ./stepsAside.ts).
 * On the way to its title, “pu” and “put”, what led before it came leads in every view and it stands right under
 * (the pair for the row under it). Basic has not the command.
 */
const UNDER_THE_NAME = 'also asked; steps aside for the shape of that name, whether or not it can run'
const UNDER_WHAT_LED = 'steps aside for the row under it, up to “put”: what led before it came leads'
const PUT_IN_A_ZONE: FirstRows[] = [
  ...inStates(['B1', 'B2'], 'put in', ['shape.putIn', 'diagram.moveInto'], 'the title typed whole leads'),
  ...inStates(['B0', 'SIM'], 'put in', ['shape.putIn'], A_GREYED_ROW_STAYS, { greyed: ['shape.putIn'], listed: ['diagram.moveInto'] }),
  ...inStates(['B0', 'SIM'], 'put i', ['shape.putIn'], A_GREYED_ROW_STAYS, { greyed: ['shape.putIn'] }),
  ...each('B1', 'the words a person says for it are its keywords', { surround: 'shape.putIn', enclose: 'shape.putIn', 'wall round': 'shape.putIn' }),
  // The shape Group of the pack "Identity parts" stands right under the command of that title: it steps aside for it.
  ...inStates(['B2'], 'group', ['arrange.group', c('identity-parts-group')], 'the title typed whole leads'),
  ...each('B2', AS_IT_WAS, { wrap: 'diagram.wrap' }),
  ...inStates(['B0', 'SIM'], 'sandbox', [c('sandbox'), 'settings.zoneWalls', 'shape.putIn'], 'the shape of the name leads; the setting of a zone’s walls, asked for by that word, right under it; the command by its keyword, greyed', { greyed: ['shape.putIn'] }),
  // The three wordings in the five views, nothing selected: the shape or the outline of the name, then “Put in…”, greyed.
  ...(['B0', ...OTHER_VIEWS] as const).flatMap((state): FirstRows[] => [
    { typed: 'agent runtime', state, first: [c('agent-runtime'), 'shape.putIn'], greyed: ['shape.putIn'], rule: UNDER_THE_NAME },
    { typed: 'zone', state, first: ['insert.zone', 'shape.putIn'], greyed: ['shape.putIn'], rule: UNDER_THE_NAME },
    { typed: 'boundary', state, first: [c('boundary'), 'shape.putIn'], greyed: ['shape.putIn'], rule: UNDER_THE_NAME },
  ]),
  // With a shape selected it can run, and still stands under the name.
  ...each('B1', UNDER_THE_NAME, { 'agent runtime': c('agent-runtime'), zone: 'insert.zone', boundary: c('boundary') }),
  // The beginnings: “Pull request” for “pu”; for “put” the row each view led with.
  ...inStates(['B0', ...OTHER_VIEWS], 'pu', [c('pull-request'), 'shape.putIn'], UNDER_WHAT_LED, { greyed: ['shape.putIn'] }),
  { typed: 'pu', state: 'B1', first: [c('pull-request'), 'shape.putIn'], rule: UNDER_WHAT_LED },
  { typed: 'put', state: 'B0', first: ['build.usual', 'shape.putIn'], greyed: ['build.usual', 'shape.putIn'], rule: UNDER_WHAT_LED },
  { typed: 'put', state: 'B2', first: ['build.usual', 'shape.putIn'], rule: UNDER_WHAT_LED },
  ...inStates(['SIM', 'STORY', 'OBSERVE'], 'put', ['view.windowBack', 'shape.putIn'], UNDER_WHAT_LED, { greyed: ['shape.putIn'] }),
  { typed: 'put', state: 'BOTTLENECK', first: ['bottleneck.ask', 'shape.putIn'], greyed: ['shape.putIn'], rule: UNDER_WHAT_LED },
]

/**
 * The diagrams' tabs: their commands stand behind until
 * “tab” is typed (`STANDS_BEHIND` of ./stepsAside.ts), in both interfaces, so every typing that does not say the
 * word leads with what it led with before they came: the rows of “go”, “go to”, “new”, “next” and “pr” above stand
 * as they stood. With the word they lead. In every state of this table one diagram is open: the commands that go
 * to another tab or close one stand greyed under their own words and say why.
 */
const THE_TABS_LEAD = 'the tabs lead once “tab” is typed'
const BEHIND_UNTIL_TAB = 'the tabs stand behind until “tab” is typed: what led before them leads'
const THE_DIAGRAMS_TABS: FirstRows[] = [
  ...(['B0', 'BASIC'] as const).flatMap((state): FirstRows[] => [
    ...each(state, THE_TABS_LEAD, { tab: 'tabs.new', 'new tab': 'tabs.new', 'open diagram in a new tab': 'file.openInTab' }),
    ...each(state, `${THE_TABS_LEAD}; a greyed row stays`, { 'close tab': 'tabs.close', 'next tab': 'tabs.next', 'previous tab': 'tabs.previous', 'go to tab 2': 'tabs.go.2' }, true),
    ...each(state, `${THE_TABS_LEAD}; a greyed row stays`, { 'close other tabs': 'tabs.closeOthers', 'close tabs to the right': 'tabs.closeRight', 'unpin tab': 'tabs.unpin' }, true),
    ...each(state, THE_TABS_LEAD, { 'pin tab': 'tabs.pin', 'duplicate tab': 'tabs.duplicate' }),
    { typed: 'pin', state, first: ['style.fill.pink'], greyed: ['style.fill.pink'], listed: ['tabs.pin'], rule: BEHIND_UNTIL_TAB },
    { typed: 'unpin', state, first: ['edit.unlockAll'], greyed: ['edit.unlockAll'], listed: ['tabs.unpin'], rule: BEHIND_UNTIL_TAB },
    { typed: 'close', state, first: ['layer.spreadLess'], listed: ['tabs.close', 'tabs.closeOthers', 'tabs.closeRight'], rule: BEHIND_UNTIL_TAB },
    { typed: 'other', state, first: ['layer.focus'], listed: ['tabs.closeOthers'], rule: BEHIND_UNTIL_TAB },
    { typed: 'right', state, first: ['view.pan.right'], listed: ['tabs.closeRight'], rule: BEHIND_UNTIL_TAB },
  ]),
  // Without the word: “Next step” for “n”, “Open a recorded run…” on the way to “open a file”; in Basic the rows Basic had.
  ...each('B0', BEHIND_UNTIL_TAB, { n: 'run.stepForward', ne: 'run.stepForward', previous: 'run.stepBack', 'open a fil': 'run.open' }),
  ...each('BASIC', BEHIND_UNTIL_TAB, { n: c('new-ticket'), ne: c('new-ticket'), next: 'theme.next', previous: 'layer.colour.previous', 'open a fil': c('shared-filesystem') }),
  // “duplicate” alone is “Duplicate” of the selection, with a shape selected and, greyed, with none: “Duplicate tab” is in the list behind it.
  { typed: 'duplicate', state: 'B1', first: ['edit.duplicate'], listed: ['tabs.duplicate'], rule: BEHIND_UNTIL_TAB },
  { typed: 'duplicate', state: 'BASIC', first: ['edit.duplicate'], greyed: ['edit.duplicate'], listed: ['tabs.duplicate'], rule: BEHIND_UNTIL_TAB },
]

/**
 * The flags on what somebody else changed (the law of this table: A NEW
 * COMMAND NEVER TAKES A LEADING ROW FROM A PHRASE THAT LED BEFORE IT CAME). “Go to the next flag” and “Clear flags” stand
 * greyed while nothing is flagged. Their own words lead with them where nothing a person means led before: “clear
 * flags” and “next flag” found nothing; “flags” found two services of AWS by letters inside their names; “changes”
 * found in Basic a shape, by letters inside its words. “flag” is the shape “Feature flag”, as it was, and the two
 * stand right under it; “changes” while a factory is built is the command that compares two runs, as it was. And
 * where a command a person means led, they step aside for the row under them (./stepsAside.ts): “next f” is on its
 * way to the next finding as much as to the next flag, “changed” is the list of what was repaired, and “clear” is
 * held where the table has its state.
 */
const THE_FLAGS_OWN_WORDS = 'the words a person says for the flags are their titles and keywords'
const THE_FLAGS_STEP_ASIDE = 'steps aside for the row under it: what led before it came leads'
const THE_CHANGES_FLAGS: FirstRows[] = [
  ...(['B0', ...OTHER_VIEWS, 'BASIC'] as const).flatMap((state) => each(state, THE_FLAGS_OWN_WORDS, { 'clear flags': 'flags.clear', 'next flag': 'flags.next' }, true)),
  ...inStates(['B0', 'BASIC'], 'flags', ['flags.clear', 'flags.next'], THE_FLAGS_OWN_WORDS, { greyed: ['flags.clear', 'flags.next'] }),
  ...inStates(['B0', 'BASIC'], 'flag', [c('feature-flag'), 'flags.next', 'flags.clear'], 'a shape keeps the first row for its name; the commands by their keyword', { greyed: ['flags.next', 'flags.clear'] }),
  { typed: 'changes', state: 'B0', first: ['run.compare', 'flags.next', 'flags.clear'], greyed: ['run.compare', 'flags.next', 'flags.clear'], rule: AS_IT_WAS },
  { typed: 'changes', state: 'BASIC', first: ['flags.next', 'flags.clear'], greyed: ['flags.next', 'flags.clear'], rule: THE_FLAGS_OWN_WORDS },
  // Where a command a person means led before they came, it leads again and they stand right under it.
  ...inStates(['B0', 'BASIC'], 'changed', ['file.repairs', 'flags.next', 'flags.clear'], THE_FLAGS_STEP_ASIDE, { greyed: ['file.repairs', 'flags.next', 'flags.clear'] }),
  { typed: 'next f', state: 'B0', first: ['build.finding.next', 'flags.next'], greyed: ['build.finding.next', 'flags.next'], rule: THE_FLAGS_STEP_ASIDE },
  { typed: 'next f', state: 'SIM', first: ['simulate.whatIf.next', 'flags.next'], greyed: ['flags.next'], rule: THE_FLAGS_STEP_ASIDE },
  // In Basic “the next” is the shape that comes next, which can run, and “next thing” the step of a run: the command's title and its second line say the words too.
  { typed: 'the next', state: 'BASIC', first: ['select.next', 'flags.next'], greyed: ['flags.next'], rule: THE_FLAGS_STEP_ASIDE },
  { typed: 'next thing', state: 'BASIC', first: ['run.stepForward', 'flags.next'], greyed: ['run.stepForward', 'flags.next'], rule: THE_FLAGS_STEP_ASIDE },
]

/**
 * A start point and an end point: a new command never takes a leading row from a phrase that led before it came.
 * “Set start point” and “Set end point” mark the selected shapes, and stand greyed with nothing selected. Their own
 * words lead with them, in both interfaces: from “set s” and “set e” on, “start point”, “end point”, their titles, “mark start” and “finish” (what led for
 * those before was found by letters inside other words: “Set a breakpoint”, “Remove all bend points”, the shape
 * “SageMaker endpoint”, “Give every source its own colour”, the shape “Merge queue”). BUT “set start” is the start
 * view, as it was, from “set st” on, and “Set start point” stands right under it (a pair of ./stepsAside.ts); and
 * “point” alone is “Export as PowerPoint”, as it was, the two under it. “set” alone is held where the table has its
 * state: what led before the two came, and the two under it.
 */
const THE_POINTS_OWN_WORDS = 'the words a person says for a start point and an end point are their titles and keywords'
const THE_POINTS_OWN = { 'set s': 'startEnd.start', 'start point': 'startEnd.start', 'set start point': 'startEnd.start', 'mark start': 'startEnd.start', 'set e': 'startEnd.end', 'end point': 'startEnd.end', 'set end point': 'startEnd.end', finish: 'startEnd.end' }
const FOR_THE_START_VIEW = 'steps aside for the command that sets the start view, from “set st” up to “set start”, in Basic too'
const UNDER_THE_EXPORT = 'steps aside for the row under it, up to “point”, in Basic too'
const THE_START_AND_END_POINTS: FirstRows[] = [
  ...(['B0', 'BASIC'] as const).flatMap((state) => each(state, THE_POINTS_OWN_WORDS, THE_POINTS_OWN, true)),
  ...each('B1', THE_POINTS_OWN_WORDS, THE_POINTS_OWN),
  ...(['set st', 'set start'] as const).flatMap((typed) => [
    ...inStates(['B0', 'BASIC'], typed, ['view.startView', 'startEnd.start'], FOR_THE_START_VIEW, { greyed: ['startEnd.start'] }),
    { typed, state: 'B1' as const, first: ['view.startView', 'startEnd.start'], rule: FOR_THE_START_VIEW },
  ]),
  ...inStates(['B0', 'BASIC'], 'point', ['file.export.pptx', 'startEnd.start', 'startEnd.end'], UNDER_THE_EXPORT, { greyed: ['startEnd.start', 'startEnd.end'] }),
  { typed: 'point', state: 'B1', first: ['file.export.pptx', 'startEnd.start', 'startEnd.end'], rule: UNDER_THE_EXPORT },
  // “checke” is one letter before “checked”, the word of the ticked layers, and five before the end point's keyword “checkered”: the layers' row leads, as it did.
  ...inStates(['B0', 'BASIC'], 'checke', ['layer.hideTicked', 'startEnd.end'], 'steps aside for the row under it, up to “checked”, in Basic too', { greyed: ['layer.hideTicked', 'startEnd.end'] }),
]

/**
 * “remove start point” and “remove end point”: the words of the stage's menu for a shape that is one. Typed whole
 * they lead with the two commands whatever their titles say at the moment (wordings of ./alsoSaid.ts, in Basic too), greyed with nothing selected. “remove end” as well. What led before: “Set a
 * breakpoint” and “Remove all bend points”, by letters inside their words. “remove start” is NOT theirs: “Remove the
 * start view” led for it, by its title, and leads. “remove” alone and every other typing is what it was.
 */
const THE_POINTS_REMOVAL: FirstRows[] = [
  ...(['B0', ...OTHER_VIEWS] as const).flatMap((state) => each(state, 'also asked', { 'remove start point': 'startEnd.start', 'remove end point': 'startEnd.end', 'remove end': 'startEnd.end' }, true)),
  ...each('B1', 'also asked', { 'remove start point': 'startEnd.start', 'remove end point': 'startEnd.end', 'remove end': 'startEnd.end' }),
  ...each('BASIC', 'also asked, in Basic too', { 'remove start point': 'startEnd.start', 'remove end point': 'startEnd.end', 'remove end': 'startEnd.end' }, true),
]

/**
 * A shape's two colours (the law of this table: A NEW COMMAND NEVER TAKES
 * A LEADING ROW FROM A PHRASE THAT LED BEFORE IT CAME). “Colours as drawn” has the shortest title that begins with
 * “col” and the only one that says “drawn”: it led for eleven typings that led with other rows. Those rows lead
 * again and it stands right under them (a pair of ./stepsAside.ts, in Basic too): “col” to “colou” (a connector's
 * first colour, greyed until one is selected), “colours” (the theme) and “colours a” (the canvas's chooser), with
 * “Background and text colours…” under it; “dra” and “draw” (the lesson on drawing; in Simulate the view's own row);
 * “as d” (the download of the file as it was found) to “as draw” (the comparison of a run). ITS OWN WORDS LEAD WITH
 * IT: “colours as”, “drawn”, “as drawn”, its title in both spellings, “colors”.
 */
const UNDER_WHAT_LED_FOR_COLOURS = 'steps aside for the row under it: what led before the commands of a shape’s colours came leads, in Basic too'
const THE_COLOURS_OWN_WORDS = 'the words of the command that gives an icon its colours back lead with it'
const THE_SHAPES_COLOURS: FirstRows[] = [
  // With a shape selected the fourteen “Text colour: …” can run and are found by the same letters: they stand behind until a word of theirs is typed whole
  // (`STANDS_BEHIND`), so the row that led before they came leads here too, greyed as it was; “text c” on, and “colour” whole, are what they were.
  ...(['col', 'colou'] as const).flatMap((typed) => inStates(['B1'], typed, ['style.line.ink', 'shape.coloursAsDrawn'], 'the commands that colour a shape’s text stand behind until one of their own words is typed: what led before them leads', { greyed: ['style.line.ink', 'shape.coloursAsDrawn'] })),
  ...inStates(['B1'], 'text colour', ['style.text.ink'], 'the commands that colour a shape’s text lead once one of their own words is typed'),
  ...(['col', 'colou'] as const).flatMap((typed): FirstRows[] => [
    ...inStates(['B0', 'SIM', 'BASIC'], typed, ['style.line.ink', 'shape.coloursAsDrawn'], UNDER_WHAT_LED_FOR_COLOURS, { greyed: ['style.line.ink', 'shape.coloursAsDrawn'] }),
    { typed, state: 'C1', first: ['style.line.ink', 'shape.coloursAsDrawn'], greyed: ['shape.coloursAsDrawn'], rule: UNDER_WHAT_LED_FOR_COLOURS },
  ]),
  ...inStates(['B0', 'B1', 'BASIC'], 'colours', ['view.theme', 'shape.coloursAsDrawn', 'shape.colours'], UNDER_WHAT_LED_FOR_COLOURS, { greyed: ['shape.coloursAsDrawn', 'shape.colours'] }),
  ...inStates(['B0', 'B1', 'BASIC'], 'colours a', ['view.background.custom', 'shape.coloursAsDrawn', 'shape.colours'], UNDER_WHAT_LED_FOR_COLOURS, { greyed: ['shape.coloursAsDrawn', 'shape.colours'] }),
  ...(['dra', 'draw'] as const).flatMap((typed): FirstRows[] => [
    ...inStates(['B0', 'BASIC'], typed, ['help.tutorial.drawing', 'shape.coloursAsDrawn'], UNDER_WHAT_LED_FOR_COLOURS, { greyed: ['shape.coloursAsDrawn'] }),
    // One shape selected: under the two, the icon set “Hand-drawn”, whose title says “drawn” and which came after them.
    { typed, state: 'B1', first: ['help.tutorial.drawing', 'shape.coloursAsDrawn', 'theme.hand-drawn'], greyed: ['shape.coloursAsDrawn'], rule: UNDER_WHAT_LED_FOR_COLOURS },
    { typed, state: 'SIM', first: ['simulate.here.reset', 'shape.coloursAsDrawn'], greyed: ['simulate.here.reset', 'shape.coloursAsDrawn'], rule: UNDER_WHAT_LED_FOR_COLOURS },
  ]),
  ...inStates(['B0', 'BASIC'], 'as d', ['file.downloadAsFound', 'shape.coloursAsDrawn'], UNDER_WHAT_LED_FOR_COLOURS, { greyed: ['file.downloadAsFound', 'shape.coloursAsDrawn'] }),
  { typed: 'as draw', state: 'B0', first: ['run.compare', 'shape.coloursAsDrawn'], greyed: ['run.compare', 'shape.coloursAsDrawn'], rule: UNDER_WHAT_LED_FOR_COLOURS },
  // Its own words: one letter on (“drawn”), a word on (“colours as”), its title in both spellings.
  ...(['B0', 'BASIC'] as const).flatMap((state) => each(state, THE_COLOURS_OWN_WORDS, { 'colours as': 'shape.coloursAsDrawn', drawn: 'shape.coloursAsDrawn', 'as drawn': 'shape.coloursAsDrawn', 'colours as drawn': 'shape.coloursAsDrawn', 'colors as drawn': 'shape.coloursAsDrawn' }, true)),
  { typed: 'colors', state: 'B0', first: ['shape.coloursAsDrawn'], greyed: ['shape.coloursAsDrawn'], whole: true, rule: THE_COLOURS_OWN_WORDS },
]

/**
 * The two commands of the live AWS, of AI factory alone. The one that says
 * what a shape stands for has no keywords: “stands for” leads with it (its title); “bind”, “arn” and “aws” are
 * wordings of ./alsoSaid.ts. “arn” leads with it; “bind” and “aws” find it RIGHT UNDER THE ROW THAT LED (the sheet of
 * the keys, the shape of an AWS account: a pair of ./stepsAside.ts). The one that plays the recorded request leads for
 * “recorded request”, “play recorded” and “play aws”; “replay” finds it right under the shape of that word. In
 * Basic neither is asked for: “aws” and “bind” give there what they gave.
 */
const THE_LIVE_AWS_WORDS = 'the words of a title of the live AWS lead with its command'
const UNDER_WHAT_LED_FOR_AWS = 'also asked; steps aside for the row under it: what led before the commands of the live AWS came leads'
const UNDER_WHAT_LED_BY_TITLE = 'steps aside for the row under it: what led before the commands of the live AWS came leads'
const THE_LIVE_AWS: FirstRows[] = [
  { typed: 'bind', state: 'B0', first: ['help.shortcuts', 'aws.standsFor'], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'bind', state: 'SIM', first: ['help.shortcuts', 'aws.standsFor'], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'bind', state: 'STORY', first: ['help.shortcuts', 'aws.standsFor'], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'bind', state: 'OBSERVE', first: ['help.shortcuts', 'aws.standsFor'], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'bind', state: 'BOTTLENECK', first: ['help.shortcuts', 'aws.standsFor'], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'bind', state: 'B1', first: ['help.shortcuts', 'aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'arn', state: 'B0', first: ['aws.standsFor', c('abstract-station-learn'), 'help.learnView'], greyed: ['aws.standsFor'], rule: A_WHOLE_WORD_LEADS },
  { typed: 'arn', state: 'SIM', first: ['aws.standsFor', c('abstract-station-learn'), 'help.learnView'], greyed: ['aws.standsFor'], rule: A_WHOLE_WORD_LEADS },
  { typed: 'arn', state: 'STORY', first: ['aws.standsFor', c('abstract-station-learn'), 'help.learnView'], greyed: ['aws.standsFor'], rule: A_WHOLE_WORD_LEADS },
  { typed: 'arn', state: 'OBSERVE', first: ['aws.standsFor', c('abstract-station-learn'), 'help.learnView'], greyed: ['aws.standsFor'], rule: A_WHOLE_WORD_LEADS },
  { typed: 'arn', state: 'BOTTLENECK', first: ['aws.standsFor', c('abstract-station-learn'), 'help.learnView'], greyed: ['aws.standsFor'], rule: A_WHOLE_WORD_LEADS },
  { typed: 'aws', state: 'B0', first: [c('aws-context'), 'aws.standsFor'], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'aws', state: 'SIM', first: [c('aws-context'), 'aws.standsFor'], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'aws', state: 'STORY', first: [c('aws-context'), 'aws.standsFor'], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'aws', state: 'OBSERVE', first: [c('aws-context'), 'aws.standsFor'], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'aws', state: 'BOTTLENECK', first: [c('aws-context'), 'aws.standsFor'], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'aws', state: 'B1', first: [c('aws-context'), 'aws.standsFor'], rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'replay', state: 'B0', first: [c('dreaming'), 'aws.playRecorded'], whole: true, rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'replay', state: 'SIM', first: [c('dreaming'), 'aws.playRecorded'], whole: true, rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'replay', state: 'STORY', first: [c('dreaming'), 'aws.playRecorded'], whole: true, rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'replay', state: 'OBSERVE', first: [c('dreaming'), 'aws.playRecorded'], whole: true, rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'replay', state: 'BOTTLENECK', first: [c('dreaming'), 'aws.playRecorded'], whole: true, rule: UNDER_WHAT_LED_FOR_AWS },
  { typed: 'stands for', state: 'B0', first: ['aws.standsFor'], greyed: ['aws.standsFor'], rule: THE_LIVE_AWS_WORDS },
  { typed: 'stands for', state: 'B1', first: ['aws.standsFor'], rule: THE_LIVE_AWS_WORDS },
  { typed: 'recorded request', state: 'B0', first: ['aws.playRecorded'], whole: true, rule: THE_LIVE_AWS_WORDS },
  { typed: 'play recorded', state: 'B0', first: ['aws.playRecorded'], whole: true, rule: THE_LIVE_AWS_WORDS },
  { typed: 'play aws', state: 'B0', first: ['aws.playRecorded'], rule: THE_LIVE_AWS_WORDS },
  { typed: 'what this', state: 'B1', first: ['whatIs.open', 'aws.standsFor'], rule: UNDER_WHAT_LED_BY_TITLE },
  { typed: 'play the re', state: 'B0', first: ['run.toggle', 'aws.playRecorded'], rule: UNDER_WHAT_LED_BY_TITLE },
  { typed: 'recorded re', state: 'B0', first: ['run.open', 'aws.playRecorded'], rule: UNDER_WHAT_LED_BY_TITLE },
  { typed: 'aws', state: 'BASIC', first: [c('aws-context'), 'insert.aws'], rule: AS_IT_WAS },
  { typed: 'bind', state: 'BASIC', first: ['help.shortcuts'], rule: AS_IT_WAS },
]

/**
 * The command that opens the whole list of what was opened lately HAS ONE
 * NAME: its title is the words of its row in the menu and of its dialog (src/commands/defs/file.ts). “recent”,
 * “open recent” and “recent diagrams” are the newest diagram, as they were before it came; “all recent” leads
 * with it. “all” is the row that selects everything, as it was (a pair of ./stepsAside.ts, in Basic too).
 */
const THE_WHOLE_LIST_LEADS = 'the words of the whole list of recent diagrams lead with its command'
const THE_NEWEST_LEADS = 'steps aside for the row under it: what led before the command of the whole list came leads, in Basic too'
const ALL_THAT_WAS_OPENED: FirstRows[] = [
  { typed: 'recent', state: 'B0', first: ['file.recent.1', 'file.recent.2'], greyed: ['file.recent.1', 'file.recent.2'], rule: AS_IT_WAS },
  { typed: 'recent', state: 'BASIC', first: ['file.recent.1', 'file.recent.2'], greyed: ['file.recent.1', 'file.recent.2'], rule: AS_IT_WAS },
  { typed: 'open recent', state: 'B0', first: ['file.recent.1', 'file.recent.2'], greyed: ['file.recent.1', 'file.recent.2'], rule: AS_IT_WAS },
  { typed: 'recent diagrams', state: 'B0', first: ['file.recent.1', 'file.recent.all'], greyed: ['file.recent.1', 'file.recent.all'], rule: THE_NEWEST_LEADS },
  { typed: 'recent diagrams', state: 'BASIC', first: ['file.recent.1', 'file.recent.all'], greyed: ['file.recent.1', 'file.recent.all'], rule: THE_NEWEST_LEADS },
  { typed: 'diagrams', state: 'B0', first: ['file.recent.1', 'file.recent.all'], greyed: ['file.recent.1', 'file.recent.all'], rule: THE_NEWEST_LEADS },
  { typed: 'all', state: 'B0', first: ['select.all', 'file.recent.all'], greyed: ['file.recent.all'], rule: THE_NEWEST_LEADS },
  { typed: 'all', state: 'BASIC', first: ['select.all', 'file.recent.all'], greyed: ['file.recent.all'], rule: THE_NEWEST_LEADS },
  { typed: 'all diagram', state: 'B0', first: ['diagram.applySimilar.type', 'file.recent.all'], greyed: ['diagram.applySimilar.type', 'file.recent.all'], rule: THE_NEWEST_LEADS },
  { typed: 'all recent', state: 'B0', first: ['file.recent.all'], greyed: ['file.recent.all'], whole: true, rule: THE_WHOLE_LIST_LEADS },
  { typed: 'all recent', state: 'BASIC', first: ['file.recent.all'], greyed: ['file.recent.all'], whole: true, rule: THE_WHOLE_LIST_LEADS },
  { typed: 'all recent diagrams', state: 'B0', first: ['file.recent.all'], greyed: ['file.recent.all'], whole: true, rule: THE_WHOLE_LIST_LEADS },
]

/**
 * The setting of a zone's walls. THE OWNER'S OWN WORDS FIND IT IN
 * THE FIRST THREE ROWS AND TAKE NO ROW THAT LED: “frame” is the row that frames the selection and “sandbox” the
 * shape of that name, the command right under each (wordings of ./alsoSaid.ts, a pair of ./stepsAside.ts);
 * “enclosure”, for which nothing was found, leads with it. “wall” ALONE LEADS WITH IT (ruled: the word is its own),
 * and so do “walls” and its title. “thicker” and “thinner” keep the rows that make a shape taller and shorter. In
 * Basic the three wordings are not read (they are not among those that count there): “frame” gives what it gave.
 */
const THE_WALLS_OWN_WORD = 'the word of a zone’s walls is its command’s own'
const UNDER_WHAT_LED_FOR_WALLS = 'also asked; steps aside for the row under it: what led before the command of a zone’s walls came leads'
const UNDER_THE_SIZING_ROWS = 'steps aside for the row under it: the rows that size a shape lead, in Basic too'
const THE_ZONES_WALLS: FirstRows[] = [
  { typed: 'frame', state: 'B0', first: ['view.fitSelection', 'settings.zoneWalls'], rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'frame', state: 'SIM', first: ['view.fitSelection', 'settings.zoneWalls'], rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'frame', state: 'STORY', first: ['view.fitSelection', 'settings.zoneWalls'], rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'frame', state: 'OBSERVE', first: ['view.fitSelection', 'settings.zoneWalls'], rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'frame', state: 'BOTTLENECK', first: ['view.fitSelection', 'settings.zoneWalls'], rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'sandbox', state: 'STORY', first: [c('sandbox'), 'settings.zoneWalls'], rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'sandbox', state: 'OBSERVE', first: [c('sandbox'), 'settings.zoneWalls'], rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'sandbox', state: 'BOTTLENECK', first: [c('sandbox'), 'settings.zoneWalls'], rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'sandbox', state: 'B1', first: [c('sandbox'), 'settings.zoneWalls'], rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'enclosure', state: 'B0', first: ['settings.zoneWalls'], whole: true, rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'enclosure', state: 'SIM', first: ['settings.zoneWalls'], whole: true, rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'enclosure', state: 'STORY', first: ['settings.zoneWalls'], whole: true, rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'enclosure', state: 'OBSERVE', first: ['settings.zoneWalls'], whole: true, rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'enclosure', state: 'BOTTLENECK', first: ['settings.zoneWalls'], whole: true, rule: UNDER_WHAT_LED_FOR_WALLS },
  { typed: 'wall', state: 'B0', first: ['settings.zoneWalls', 'shape.putIn'], greyed: ['shape.putIn'], rule: THE_WALLS_OWN_WORD },
  { typed: 'wall', state: 'B1', first: ['settings.zoneWalls', 'shape.putIn'], rule: THE_WALLS_OWN_WORD },
  { typed: 'wall', state: 'BASIC', first: ['settings.zoneWalls', 'view.background.picture'], rule: THE_WALLS_OWN_WORD },
  { typed: 'walls', state: 'B0', first: ['settings.zoneWalls', 'file.settings'], whole: true, rule: THE_WALLS_OWN_WORD },
  { typed: 'zone walls', state: 'B0', first: ['settings.zoneWalls', 'file.settings'], whole: true, rule: THE_WALLS_OWN_WORD },
  { typed: 'zone walls', state: 'BASIC', first: ['settings.zoneWalls', 'file.settings'], whole: true, rule: THE_WALLS_OWN_WORD },
  { typed: 'thicker', state: 'B0', first: ['arrange.taller', 'settings.zoneWalls'], greyed: ['arrange.taller'], whole: true, rule: UNDER_THE_SIZING_ROWS },
  { typed: 'thicker', state: 'B1', first: ['arrange.taller', 'settings.zoneWalls'], whole: true, rule: UNDER_THE_SIZING_ROWS },
  { typed: 'thicker', state: 'BASIC', first: ['arrange.taller', 'settings.zoneWalls'], greyed: ['arrange.taller'], whole: true, rule: UNDER_THE_SIZING_ROWS },
  { typed: 'thinner', state: 'B1', first: ['arrange.shorter', 'settings.zoneWalls'], whole: true, rule: UNDER_THE_SIZING_ROWS },
  { typed: 'frame', state: 'BASIC', first: ['view.fitSelection', 'view.fit'], rule: AS_IT_WAS },
]

/**
 * The dashes of a zone’s outline: the words of the title, typed whole, bring the command; the selected shape of B1 is
 * no zone. With a connector selected the dashes are the connector’s, as they were, in Basic too.
 */
const THE_ZONES_DASHES: FirstRows[] = [
  { typed: 'zone dashes', state: 'B1', first: ['style.zoneDash'], greyed: ['style.zoneDash'], rule: 'the words of a title, typed whole, bring its command' },
  ...inStates(['C1', 'C1_BASIC'], 'dashed', ['style.cycleDash', 'style.zoneDash'], 'steps aside unless it can run: the dashes of a connector lead as they did', { greyed: ['style.zoneDash'] }),
]

/**
 * The commands of a person’s own shapes: the one
 * that adds a drawing as a flat picture, the one that opens the kept shapes, the one that keeps the selected shape
 * and the one that takes it out again. EACH PHRASE FINDS ITS COMMAND AND TAKES NO ROW THAT LED: the four titles
 * typed whole lead with their command (and “remove from my shapes” with the fourth); “picture” is the command
 * that chooses a picture for the canvas, the one of the titles with the word that runs with nothing selected, over
 * the two that wait for a selection; with a shape in hand whose explanation has a picture it is the row that shows
 * that picture large, as it was before the chooser came, and the chooser stands under the rows that stood there
 * (a pair of ./stepsAside.ts, in Basic too); and “add a picture”, “add picture”, “insert picture” are the
 * rows that add one; “my”, “keep”, “reuse”, “take out”, “kept”, “library” and, in Basic, “shapes” keep what they
 * led with, the command right under (pairs of ./stepsAside.ts, in Basic too).
 */
const THE_OWN_SHAPES_WORDS = 'the title of a command of a person’s own shapes, typed whole, leads with it'
const THE_PICTURE_THAT_CAN_BE_CHOSEN = 'the title with the word that can run leads, a chooser that changes nothing before a choice: the two that wait for a selection stand greyed under it'
const THE_PICTURE_THAT_CAN_BE_SHOWN_LARGE = 'the picture of an explanation that can be shown large leads as it did before the chooser of a canvas picture came: the chooser stands under the rows that stood there'
const THE_CHOOSERS_OWN_WORDS = 'the words of the title of the chooser of a canvas picture lead with it, whatever is in hand'
const UNDER_WHAT_LED_FOR_OWN_SHAPES = 'steps aside for the row under it: what led before the commands of a person’s own shapes came leads, in Basic too'
const THE_SHAPES_OF_ONES_OWN: FirstRows[] = [
  { typed: 'picture', state: 'B1', first: ['view.background.picture', 'insert.asPicture', 'explain.showPicture'], greyed: ['insert.asPicture', 'explain.showPicture'], rule: THE_PICTURE_THAT_CAN_BE_CHOSEN },
  { typed: 'picture', state: 'SIM', first: ['view.background.picture', 'insert.asPicture', 'explain.showPicture'], greyed: ['insert.asPicture', 'explain.showPicture'], rule: THE_PICTURE_THAT_CAN_BE_CHOSEN },
  { typed: 'picture', state: 'BASIC', first: ['view.background.picture', 'insert.asPicture', 'explain.showPicture'], greyed: ['insert.asPicture', 'explain.showPicture'], rule: THE_PICTURE_THAT_CAN_BE_CHOSEN },
  ...inStates(['PIC1', 'PIC1_BASIC'], 'picture', ['explain.showPicture', 'insert.asPicture', 'view.background.picture'], THE_PICTURE_THAT_CAN_BE_SHOWN_LARGE, { greyed: ['insert.asPicture'] }),
  ...inStates(['PIC1', 'PIC1_BASIC'], 'a picture', ['explain.showPicture', 'insert.asPicture', 'view.background.picture'], THE_PICTURE_THAT_CAN_BE_SHOWN_LARGE, { greyed: ['insert.asPicture'] }),
  ...inStates(['PIC1', 'PIC1_BASIC'], 'pictu', ['explain.showPicture', 'insert.asPicture', 'view.background.picture'], THE_PICTURE_THAT_CAN_BE_SHOWN_LARGE, { greyed: ['insert.asPicture'] }),
  ...inStates(['PIC1', 'PIC1_BASIC'], 'canvas picture', ['view.background.picture'], THE_CHOOSERS_OWN_WORDS, { whole: true }),
  { typed: 'add a picture', state: 'B0', first: ['explain.write', 'insert.asPicture'], greyed: ['explain.write', 'insert.asPicture'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'add a picture', state: 'B1', first: ['explain.write', 'insert.asPicture'], greyed: ['insert.asPicture'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'add picture', state: 'B0', first: ['insert.artwork', 'insert.asPicture'], greyed: ['insert.asPicture'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'insert picture', state: 'B0', first: ['insert.image', 'insert.asPicture'], greyed: ['insert.asPicture'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'add as a picture instead', state: 'B0', first: ['insert.asPicture'], greyed: ['insert.asPicture'], whole: true, rule: THE_OWN_SHAPES_WORDS },
  { typed: 'add as a picture instead', state: 'BASIC', first: ['insert.asPicture'], greyed: ['insert.asPicture'], whole: true, rule: THE_OWN_SHAPES_WORDS },
  { typed: 'my', state: 'B0', first: ['agent.connect', 'insert.myShapes', 'insert.keepShape', 'insert.unkeepShape'], greyed: ['insert.keepShape', 'insert.unkeepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'my', state: 'BASIC', first: ['agent.connect', 'insert.myShapes', 'insert.keepShape', 'insert.unkeepShape'], greyed: ['insert.keepShape', 'insert.unkeepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'my shapes', state: 'B0', first: ['insert.myShapes', 'insert.keepShape', 'insert.unkeepShape'], greyed: ['insert.keepShape', 'insert.unkeepShape'], rule: THE_OWN_SHAPES_WORDS },
  { typed: 'my shapes', state: 'SIM', first: ['insert.myShapes', 'insert.keepShape', 'insert.unkeepShape'], greyed: ['insert.keepShape', 'insert.unkeepShape'], rule: THE_OWN_SHAPES_WORDS },
  { typed: 'my shapes', state: 'BASIC', first: ['insert.myShapes', 'insert.keepShape', 'insert.unkeepShape'], greyed: ['insert.keepShape', 'insert.unkeepShape'], rule: THE_OWN_SHAPES_WORDS },
  { typed: 'shapes', state: 'BASIC', first: ['edit.unlockAll', 'insert.myShapes'], greyed: ['edit.unlockAll'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'keep', state: 'B0', first: ['layer.focusToggle', 'insert.keepShape'], greyed: ['insert.keepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'keep', state: 'BASIC', first: ['layer.focusToggle', 'insert.keepShape'], greyed: ['insert.keepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'keep in my shapes', state: 'B0', first: ['insert.keepShape'], greyed: ['insert.keepShape'], whole: true, rule: THE_OWN_SHAPES_WORDS },
  { typed: 'keep in my shapes', state: 'BASIC', first: ['insert.keepShape'], greyed: ['insert.keepShape'], whole: true, rule: THE_OWN_SHAPES_WORDS },
  { typed: 'reuse', state: 'B0', first: ['diagram.applySimilar.type', 'insert.myShapes', 'insert.keepShape'], greyed: ['diagram.applySimilar.type', 'insert.keepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'take out', state: 'B0', first: ['build.leaveOut', 'insert.unkeepShape'], greyed: ['build.leaveOut', 'insert.unkeepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'take out', state: 'B1', first: ['build.leaveOut', 'insert.unkeepShape'], greyed: ['insert.unkeepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'take out', state: 'BASIC', first: ['diagram.remove', 'insert.unkeepShape'], greyed: ['diagram.remove', 'insert.unkeepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'take out of', state: 'B0', first: ['build.leaveOut', 'insert.unkeepShape'], greyed: ['build.leaveOut', 'insert.unkeepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'take out of my shapes', state: 'B0', first: ['insert.unkeepShape'], greyed: ['insert.unkeepShape'], whole: true, rule: THE_OWN_SHAPES_WORDS },
  { typed: 'take out of my shapes', state: 'BASIC', first: ['insert.unkeepShape'], greyed: ['insert.unkeepShape'], whole: true, rule: THE_OWN_SHAPES_WORDS },
  { typed: 'remove from my shapes', state: 'B0', first: ['insert.unkeepShape'], greyed: ['insert.unkeepShape'], whole: true, rule: THE_OWN_SHAPES_WORDS },
  { typed: 'remove from my shapes', state: 'BASIC', first: ['insert.unkeepShape'], greyed: ['insert.unkeepShape'], whole: true, rule: THE_OWN_SHAPES_WORDS },
  { typed: 'kept', state: 'B0', first: ['file.downloadSetAside', 'insert.unkeepShape', 'diagram.keptLinked'], greyed: ['file.downloadSetAside', 'insert.unkeepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'library', state: 'B0', first: ['insert.aws', 'insert.unkeepShape'], greyed: ['insert.unkeepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
  { typed: 'remove from', state: 'B0', first: ['story.retell', 'insert.unkeepShape'], greyed: ['story.retell', 'insert.unkeepShape'], rule: UNDER_WHAT_LED_FOR_OWN_SHAPES },
]

/**
 * The Movie view, the sixth. It has no chord: “Go to
 * Movie” in this list is one of its ways in. For “go”, “go t” and “go to” it takes no row: the row that led leads,
 * and the command stands among the views' own, after Story (the rows of `STEPPING_ASIDE` and `THE_PLACES_VISITED`
 * name the six). “movie” is its own word: it leads there, and the export of a video that led stands right under.
 */
const THE_MOVIE_VIEW: FirstRows[] = [
  ...inStates(['B0', 'SIM'], 'movie', ['factory.view.movie', 'file.export.webm'], 'the view’s own name leads with the command that opens it'),
  ...inStates(['B0', 'SIM'], 'go to movie', ['factory.view.movie'], 'the view’s own name leads with the command that opens it', { whole: true }),
]

/**
 * The phases of a drawing (twelve commands). THEY STAND BEHIND until a word of
 * theirs is typed whole (“phase”, “phases”, “slider”, “as-is”, “to-be”): “remove”, “rem”, “swap”, “comes in”, “every connect” and “add a” lead with what
 * they led with (their rows stand where they stood). “phases”, “as-is” and “to-be”, for which nothing a person means was found, lead with the command that
 * gives a drawing its phases; “phase” alone keeps the shape whose other name it is, that command second (a wording of ./alsoSaid.ts, a pair of
 * ./stepsAside.ts). A title typed out leads with its command.
 */
const THE_PHASES_OWN_WORDS = 'the commands of the phases lead once a word of theirs is typed whole'
const THE_STAGE_LEADS = 'also asked; steps aside for the shape whose other name the word is, from the word whole'
const THE_PHASES: FirstRows[] = [
  { typed: 'phase', state: 'B0', first: [c('factory-stage'), 'phase.start'], rule: THE_STAGE_LEADS },
  { typed: 'phase', state: 'SIM', first: [c('factory-stage'), 'phase.start'], rule: THE_STAGE_LEADS },
  { typed: 'phase', state: 'STORY', first: [c('factory-stage'), 'phase.start'], rule: THE_STAGE_LEADS },
  { typed: 'phase', state: 'OBSERVE', first: [c('factory-stage'), 'phase.start'], rule: THE_STAGE_LEADS },
  { typed: 'phase', state: 'BOTTLENECK', first: [c('factory-stage'), 'phase.start'], rule: THE_STAGE_LEADS },
  { typed: 'phase', state: 'B1', first: [c('factory-stage'), 'phase.start'], rule: THE_STAGE_LEADS },
  // Since the view “Phases” came: its name is the view's, and the command that goes there leads; the command that gives a drawing its phases second.
  { typed: 'phases', state: 'B0', first: ['factory.view.phases', 'phase.start'], rule: THE_PHASES_OWN_WORDS },
  { typed: 'phases', state: 'SIM', first: ['factory.view.phases', 'phase.start'], rule: THE_PHASES_OWN_WORDS },
  { typed: 'as-is', state: 'B0', first: ['phase.start'], rule: THE_PHASES_OWN_WORDS },
  { typed: 'to-be', state: 'B0', first: ['phase.start'], rule: THE_PHASES_OWN_WORDS },
  { typed: 'add a phase', state: 'B0', first: ['phase.add'], greyed: ['phase.add'], rule: THE_PHASES_OWN_WORDS },
  { typed: 'next phase', state: 'B0', first: ['phase.next'], greyed: ['phase.next'], rule: THE_PHASES_OWN_WORDS },
]

/**
 * The roadmap. IT STANDS BEHIND until “roadmap” is typed whole: “timeline” and every other everyday word of
 * its keywords lead with what they led with. “roadmap”, for which nothing was found, leads with it. IN BASIC IT RESTS (the command
 * is AI factory's, by `onlyIn`): its row is greyed there, says “This belongs to the AI factory interface”, and Enter does nothing.
 */
const THE_ROADMAPS_OWN_WORD = 'the command of the roadmap leads once its word is typed whole'
const THE_ROADMAP: FirstRows[] = [
  { typed: 'roadmap', state: 'B0', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_WORD },
  { typed: 'roadmap', state: 'SIM', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_WORD },
  { typed: 'roadmap', state: 'BASIC', first: ['roadmap.show', 'phase.start'], greyed: ['roadmap.show'], rule: THE_ROADMAPS_OWN_WORD },
  { typed: 'show the roadmap', state: 'B0', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_WORD },
]

/**
 * The roadmap's two phrases (the lead's word of 27 November): “timeline” and “what changes” find the command SECOND, right under the row that led before
 * it came: the dock of a run (the trace in Observe, the view Observe in Basic); the comparison of two runs (the what-if in Simulate).
 */
const UNDER_WHAT_LED_FOR_THE_ROADMAP = 'also asked; steps aside for the row under it: what led before the command of the roadmap came leads, in Basic too'
const THE_ROADMAPS_PHRASES: FirstRows[] = [
  { typed: 'timeline', state: 'B0', first: ['factory.dock', 'roadmap.show'], greyed: ['factory.dock'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'timeline', state: 'SIM', first: ['factory.dock', 'roadmap.show'], greyed: ['factory.dock'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'timeline', state: 'STORY', first: ['factory.dock', 'roadmap.show'], greyed: ['factory.dock'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'timeline', state: 'OBSERVE', first: ['observe.trace', 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'timeline', state: 'BOTTLENECK', first: ['factory.dock', 'roadmap.show'], greyed: ['factory.dock'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'timeline', state: 'BASIC', first: ['factory.view.observe', 'phase.start'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'what changes', state: 'B0', first: ['run.compare', 'roadmap.show'], greyed: ['run.compare'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'what changes', state: 'SIM', first: ['simulate.whatIf.keep', 'roadmap.show'], greyed: ['simulate.whatIf.keep'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'what changes', state: 'STORY', first: ['run.compare', 'roadmap.show'], greyed: ['run.compare'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'what changes', state: 'OBSERVE', first: ['run.compare', 'roadmap.show'], greyed: ['run.compare'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'what changes', state: 'BOTTLENECK', first: ['run.compare', 'roadmap.show'], greyed: ['run.compare'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'what changes', state: 'B1', first: ['run.compare', 'roadmap.show'], greyed: ['run.compare'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'what changes', state: 'BASIC', first: ['run.compare', 'roadmap.show', 'phase.takeBack'], greyed: ['run.compare', 'roadmap.show', 'phase.takeBack'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
]

/** “comes in with”: the row that says what a thing is leads, as it did; the phases' command that is asked by the words, second. */
const UNDER_WHAT_THE_THING_IS = 'also asked; steps aside for the row under it: what led before the commands of the phases came leads'
const THE_PHASE_A_SHAPE_COMES_IN_WITH: FirstRows[] = [
  { typed: 'comes in with', state: 'B0', first: ['whatIs.open', 'phase.comesIn'], greyed: ['whatIs.open', 'phase.comesIn'], rule: UNDER_WHAT_THE_THING_IS },
  { typed: 'comes in with', state: 'SIM', first: ['whatIs.open', 'phase.comesIn'], greyed: ['whatIs.open', 'phase.comesIn'], rule: UNDER_WHAT_THE_THING_IS },
  { typed: 'comes in with', state: 'STORY', first: ['whatIs.open', 'phase.comesIn'], greyed: ['whatIs.open', 'phase.comesIn'], rule: UNDER_WHAT_THE_THING_IS },
  { typed: 'comes in with', state: 'OBSERVE', first: ['whatIs.open', 'phase.comesIn'], greyed: ['whatIs.open', 'phase.comesIn'], rule: UNDER_WHAT_THE_THING_IS },
  { typed: 'comes in with', state: 'BOTTLENECK', first: ['whatIs.open', 'phase.comesIn'], greyed: ['whatIs.open', 'phase.comesIn'], rule: UNDER_WHAT_THE_THING_IS },
  { typed: 'comes in with', state: 'B1', first: ['whatIs.open', 'phase.comesIn'], greyed: ['phase.comesIn'], rule: UNDER_WHAT_THE_THING_IS },
]

/**
 * The gallery of patterns (one command, of both interfaces). “pattern”, “patterns” and “reference factory” LEAD
 * WITH IT (“patterns” is a wording of ./alsoSaid.ts, in Basic too). “start from”, “questions”, “from” and “reference” keep the rows they led with (the row
 * that plays all the work from its beginning, two shapes of the library, the sheet of the keys), the command SECOND (a pair of ./stepsAside.ts, in Basic
 * too). “template”, “gallery” and “starter” are the examples' browser, as they were, the command second.
 */
const THE_PATTERNS_OWN_WORDS = 'the words of the gallery of patterns lead with its command'
const UNDER_WHAT_LED_FOR_PATTERNS = 'steps aside for the row under it: what led before the command of the patterns came leads, in Basic too'
const UNDER_THE_EXAMPLES = 'the examples’ browser leads, as it did; the command of the patterns by its keyword, right under it'
const THE_PATTERNS: FirstRows[] = [
  { typed: 'pattern', state: 'B0', first: ['file.patterns', 'style.cycleDash'], greyed: ['style.cycleDash'], rule: THE_PATTERNS_OWN_WORDS },
  { typed: 'pattern', state: 'BASIC', first: ['file.patterns', 'style.cycleDash'], greyed: ['style.cycleDash'], rule: THE_PATTERNS_OWN_WORDS },
  { typed: 'patterns', state: 'B0', first: ['file.patterns'], rule: THE_PATTERNS_OWN_WORDS },
  { typed: 'patterns', state: 'SIM', first: ['file.patterns'], rule: THE_PATTERNS_OWN_WORDS },
  { typed: 'patterns', state: 'STORY', first: ['file.patterns'], rule: THE_PATTERNS_OWN_WORDS },
  { typed: 'patterns', state: 'OBSERVE', first: ['file.patterns'], rule: THE_PATTERNS_OWN_WORDS },
  { typed: 'patterns', state: 'BOTTLENECK', first: ['file.patterns'], rule: THE_PATTERNS_OWN_WORDS },
  { typed: 'reference factory', state: 'B0', first: ['file.patterns'], rule: THE_PATTERNS_OWN_WORDS },
  { typed: 'reference factory', state: 'BASIC', first: ['file.patterns'], rule: THE_PATTERNS_OWN_WORDS },
  { typed: 'start from', state: 'B0', first: ['factory.stream', 'file.patterns'], rule: UNDER_WHAT_LED_FOR_PATTERNS },
  { typed: 'start from', state: 'BASIC', first: ['factory.stream', 'file.patterns'], greyed: ['factory.stream'], rule: UNDER_WHAT_LED_FOR_PATTERNS },
  { typed: 'questions', state: 'B0', first: [c('inbox'), 'file.patterns'], rule: UNDER_WHAT_LED_FOR_PATTERNS },
  { typed: 'questions', state: 'BASIC', first: [c('inbox'), 'file.patterns'], rule: UNDER_WHAT_LED_FOR_PATTERNS },
  { typed: 'from', state: 'B0', first: [c('agent-handoff'), 'file.patterns'], rule: UNDER_WHAT_LED_FOR_PATTERNS },
  { typed: 'from', state: 'BASIC', first: [c('agent-handoff'), 'file.patterns'], rule: UNDER_WHAT_LED_FOR_PATTERNS },
  { typed: 'reference', state: 'B0', first: ['help.shortcuts', 'file.patterns'], rule: UNDER_WHAT_LED_FOR_PATTERNS },
  { typed: 'template', state: 'B0', first: ['file.examples', 'file.patterns'], rule: UNDER_THE_EXAMPLES },
  { typed: 'template', state: 'BASIC', first: ['file.examples', 'file.patterns'], rule: UNDER_THE_EXAMPLES },
  { typed: 'gallery', state: 'B0', first: ['file.examples', 'file.patterns'], rule: UNDER_THE_EXAMPLES },
  { typed: 'gallery', state: 'BASIC', first: ['file.examples', 'file.patterns'], rule: UNDER_THE_EXAMPLES },
  { typed: 'starter', state: 'B0', first: ['file.examples', 'file.patterns'], rule: UNDER_THE_EXAMPLES },
  { typed: 'starter', state: 'BASIC', first: ['file.examples', 'file.patterns'], rule: UNDER_THE_EXAMPLES },
  { typed: 'patterns', state: 'BASIC', first: ['file.patterns'], rule: THE_PATTERNS_OWN_WORDS },
]

/**
 * The blocks of a factory: ROWS ONLY, no rule of the order. “block”, “insert a
 * part” and “review gate” lead with the command; “approval” is the shape of that name, as it was, the command second.
 */
const THE_BLOCKS_WORDS_LEAD = 'the words of the command of the blocks lead with it'
const THE_BLOCKS_OF_A_FACTORY: FirstRows[] = [
  { typed: 'block', state: 'B0', first: ['insert.block', 'insert.box'], rule: THE_BLOCKS_WORDS_LEAD },
  { typed: 'block', state: 'B1', first: ['insert.block', 'insert.box'], rule: THE_BLOCKS_WORDS_LEAD },
  { typed: 'block', state: 'BASIC', first: ['insert.block', 'insert.box'], rule: THE_BLOCKS_WORDS_LEAD },
  { typed: 'insert a part', state: 'B0', first: ['insert.block'], rule: THE_BLOCKS_WORDS_LEAD },
  { typed: 'insert a part', state: 'BASIC', first: ['insert.block'], rule: THE_BLOCKS_WORDS_LEAD },
  { typed: 'review gate', state: 'B0', first: ['insert.block'], rule: THE_BLOCKS_WORDS_LEAD },
  { typed: 'review gate', state: 'BASIC', first: ['insert.block'], rule: THE_BLOCKS_WORDS_LEAD },
  { typed: 'approval', state: 'B0', first: [c('approval-gate'), 'insert.block'], rule: 'the shape of that name leads, as it did; the command by its keyword, right under it' },
  { typed: 'approval', state: 'BASIC', first: [c('approval-gate'), 'insert.block'], rule: 'the shape of that name leads, as it did; the command by its keyword, right under it' },
]

/**
 * The decisions recorded on a drawing. “decision”
 * KEEPS ITS FIRST ROW, the shape of that name (the diamond), which led before the commands came; the command that
 * adds a decision stands second and the one that opens them all third, OVER the next shape (wordings of
 * ./alsoSaid.ts, pairs of ./stepsAside.ts). “add a decision”, “decisions”, “adr” and “decided” lead with the
 * commands. “add a”, “why” and “copy de” keep the rows they led with. In Basic “decision” is what it was.
 */
const THE_DECISIONS_OWN_WORDS = 'the words of the decisions lead with their commands'
const UNDER_THE_DIAMOND = 'also asked; steps aside for the row under it: the shape of that name leads, the two commands right under it'
const UNDER_WHAT_LED_FOR_DECISIONS = 'steps aside for the row under it: what led before the commands of the decisions came leads, in Basic too'
const THE_DECISIONS: FirstRows[] = [
  { typed: 'decision', state: 'B0', first: [c('decision'), 'decisions.add', 'decisions.open', c('decision-model')], rule: UNDER_THE_DIAMOND },
  { typed: 'decision', state: 'SIM', first: [c('decision'), 'decisions.add', 'decisions.open', c('decision-model')], rule: UNDER_THE_DIAMOND },
  { typed: 'decision', state: 'STORY', first: [c('decision'), 'decisions.add', 'decisions.open', c('decision-model')], rule: UNDER_THE_DIAMOND },
  { typed: 'decision', state: 'OBSERVE', first: [c('decision'), 'decisions.add', 'decisions.open', c('decision-model')], rule: UNDER_THE_DIAMOND },
  { typed: 'decision', state: 'BOTTLENECK', first: [c('decision'), 'decisions.add', 'decisions.open', c('decision-model')], rule: UNDER_THE_DIAMOND },
  { typed: 'decision', state: 'B1', first: [c('decision'), 'decisions.add', 'decisions.open', c('decision-model')], rule: UNDER_THE_DIAMOND },
  { typed: 'decision', state: 'BASIC', first: [c('decision'), c('decision-model')], rule: AS_IT_WAS },
  { typed: 'add a decision', state: 'B0', first: ['decisions.add'], rule: THE_DECISIONS_OWN_WORDS },
  { typed: 'add a decision', state: 'BASIC', first: ['decisions.add'], rule: THE_DECISIONS_OWN_WORDS },
  { typed: 'decisions', state: 'B0', first: ['decisions.open'], rule: THE_DECISIONS_OWN_WORDS },
  { typed: 'decisions', state: 'BASIC', first: ['decisions.open'], rule: THE_DECISIONS_OWN_WORDS },
  { typed: 'adr', state: 'B0', first: ['decisions.add', 'decisions.open'], rule: THE_DECISIONS_OWN_WORDS },
  { typed: 'decided', state: 'B0', first: ['decisions.add'], whole: true, rule: THE_DECISIONS_OWN_WORDS },
  { typed: 'add a', state: 'B0', first: ['extend.addFile'], listed: ['decisions.add'], rule: UNDER_WHAT_LED_FOR_DECISIONS },
  { typed: 'why', state: 'B0', first: [c('product-person'), 'decisions.add'], rule: UNDER_WHAT_LED_FOR_DECISIONS },
  { typed: 'copy de', state: 'B0', first: ['build.copy', 'decisions.copy'], greyed: ['decisions.copy'], whole: true, rule: UNDER_WHAT_LED_FOR_DECISIONS },
]

/**
 * The design document (two commands). THEY STAND BEHIND until “document” is typed whole:
 * “design” is the command that opens the panel of that name, as it was (its row stands where it stood). “design document” LEADS WITH THE COMMAND THAT SAVES
 * IT, the one that opens its dialog right under it, in Basic too (a wording of ./alsoSaid.ts). “document” alone keeps the export that led, the two under it.
 */
const THE_DOCUMENT_IS_SAVED_FIRST = 'also asked: the design document is saved first, its dialog right under it'
const UNDER_THE_EXPORT_OF_A_DOCUMENT = 'steps aside for the row under it: what led before the commands of the design document came leads, in Basic too'
const THE_DEFINITION_IS_SAVED = 'also asked: the words of the command that saves the definition as a file lead with it'
const UNDER_WHAT_LED_FOR_DEFINITION = 'steps aside for the row under it: what led for the one word before the command came still leads, and the command stands in the first rows'
const THE_DEFINITION_FILE: FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'save definition', ['definition.save'], THE_DEFINITION_IS_SAVED),
  ...inStates(['B0', 'BASIC'], 'definition file', ['definition.save'], THE_DEFINITION_IS_SAVED),
  ...inStates(['B0', 'BASIC'], 'definition', ['insert.concept.abstract-definition', 'definition.save'], UNDER_WHAT_LED_FOR_DEFINITION),
]
const THE_DESIGN_DOCUMENT: FirstRows[] = [
  { typed: 'design document', state: 'B0', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
  { typed: 'design document', state: 'SIM', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
  { typed: 'design document', state: 'STORY', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
  { typed: 'design document', state: 'OBSERVE', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
  { typed: 'design document', state: 'BOTTLENECK', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
  { typed: 'document', state: 'B0', first: ['file.export.pdf', 'deliver.document.save', 'deliver.document'], rule: UNDER_THE_EXPORT_OF_A_DOCUMENT },
  { typed: 'document', state: 'BASIC', first: ['file.export.pdf', 'deliver.document.save', 'deliver.document'], rule: UNDER_THE_EXPORT_OF_A_DOCUMENT },
  { typed: 'design document', state: 'BASIC', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
]

/**
 * The design document's short name and its text: “design doc” leads with the command that saves it, as “design document” does,
 * in Basic too; “markdown” keeps what led (a shape of the library; the copy of a view's text), the save SECOND; where nothing led (Basic) the save leads.
 */
const UNDER_WHAT_LED_FOR_MARKDOWN = 'steps aside for the row under it: what led before the commands of the design document came leads, in Basic too'
const THE_DOCUMENTS_PHRASES: FirstRows[] = [
  { typed: 'design doc', state: 'B0', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
  { typed: 'design doc', state: 'SIM', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
  { typed: 'design doc', state: 'STORY', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
  { typed: 'design doc', state: 'OBSERVE', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
  { typed: 'design doc', state: 'BOTTLENECK', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
  { typed: 'markdown', state: 'B0', first: [c('file-context'), 'deliver.document.save'], rule: UNDER_WHAT_LED_FOR_MARKDOWN },
  { typed: 'markdown', state: 'SIM', first: [c('file-context'), 'deliver.document.save'], rule: UNDER_WHAT_LED_FOR_MARKDOWN },
  { typed: 'markdown', state: 'STORY', first: ['story.copy', 'deliver.document.save'], rule: UNDER_WHAT_LED_FOR_MARKDOWN },
  { typed: 'markdown', state: 'OBSERVE', first: [c('file-context'), 'deliver.document.save'], rule: UNDER_WHAT_LED_FOR_MARKDOWN },
  { typed: 'markdown', state: 'BOTTLENECK', first: ['bottleneck.copy', 'deliver.document.save'], greyed: ['bottleneck.copy'], rule: UNDER_WHAT_LED_FOR_MARKDOWN },
  { typed: 'markdown', state: 'BASIC', first: ['deliver.document.save', 'deliver.document'], rule: UNDER_WHAT_LED_FOR_MARKDOWN },
  { typed: 'design doc', state: 'BASIC', first: ['deliver.document.save', 'deliver.document'], rule: THE_DOCUMENT_IS_SAVED_FIRST },
]

/**
 * The model of teams: the command that gives the selected
 * shapes a team, and the lens that shows who owns what. “set”, “set t”, “set the”, “swimlane”, “assign”, “lane” and
 * “ownership” keep the rows they led with, the command right under (a pair of ./stepsAside.ts). “team” IS THE
 * COMMAND'S OWN WORD WHILE IT CAN RUN (a shape selected: the owner's road), the shape of that name right under it;
 * with nothing selected the shape leads as before, the greyed command under it (a pair held off by its own
 * command). “teams” leads with the lens, the shape right under it. “owns” is the command alone: what led was found
 * by letters and is not listed once a word is found whole. In Basic neither command is at the head: as it was.
 */
/*
 * “Set state…” (src/ui/setState): its title typed whole finds it alone, greyed or not. “state” alone is the command's while a shape is selected; with
 * none the shape of that name leads, as it did, and the command stands greyed under it. On the way to its title (“set”, “set s”, “set st”, “set stat”)
 * it stands behind what led before it came.
 */
const STATE_IS_ITS_OWN_WORD = 'the word is the command that sets a state while a shape is selected; greyed, it stands under the shape of that name'
const SET_STATE_WHOLE = 'the title typed whole finds the command alone; greyed, it says why'
const BEHIND_UNTIL_STATE = 'stands behind until “state” is typed whole: what led before the command came leads'
const THE_STATE_OF_SHAPES: FirstRows[] = [
  ...inStates(['B1', 'B2', 'STOP_SEEN'], 'set state', ['shape.setState'], SET_STATE_WHOLE, { whole: true }),
  ...inStates(['B0', 'C1', 'BASIC'], 'set state', ['shape.setState'], SET_STATE_WHOLE, { greyed: ['shape.setState'], whole: true }),
  ...inStates(['B1', 'B2'], 'state', ['shape.setState', 'insert.ellipse'], STATE_IS_ITS_OWN_WORD),
  { typed: 'state', state: 'BASIC', first: ['insert.ellipse', 'shape.setState'], greyed: ['shape.setState'], rule: STATE_IS_ITS_OWN_WORD },
  ...inStates(['B0', 'B1', 'BASIC'], 'set stat', ['view.startView'], BEHIND_UNTIL_STATE),
  { typed: 'set sta', state: 'B1', first: ['view.startView', 'startEnd.start'], rule: BEHIND_UNTIL_STATE },
  { typed: 'set', state: 'B2', first: ['build.hours', 'teams.set'], listed: ['shape.setState'], rule: BEHIND_UNTIL_STATE },
]

const UNDER_WHAT_LED_FOR_TEAMS = 'steps aside for the row under it: what led before the command of a shape’s team came leads'
const TEAM_IS_ITS_OWN_WORD = 'the word is the command’s own while it can run; greyed, it steps aside for the row under it'
const THE_LENS_LEADS = 'the shape steps aside for the lens, from “teams” whole'
const THE_TEAMS: FirstRows[] = [
  { typed: 'team', state: 'B0', first: [c('teams'), 'teams.set'], greyed: ['teams.set'], rule: TEAM_IS_ITS_OWN_WORD },
  { typed: 'team', state: 'SIM', first: [c('teams'), 'teams.set'], greyed: ['teams.set'], rule: TEAM_IS_ITS_OWN_WORD },
  { typed: 'team', state: 'B1', first: ['teams.set', c('teams')], rule: TEAM_IS_ITS_OWN_WORD },
  { typed: 'team', state: 'BASIC', first: [c('teams')], rule: AS_IT_WAS },
  { typed: 'teams', state: 'B0', first: ['factory.lens.teams', c('teams')], rule: THE_LENS_LEADS },
  { typed: 'teams', state: 'B1', first: ['factory.lens.teams', c('teams')], rule: THE_LENS_LEADS },
  { typed: 'teams', state: 'SIM', first: ['factory.lens.teams', c('teams')], rule: THE_LENS_LEADS },
  { typed: 'teams', state: 'BASIC', first: [c('teams')], rule: AS_IT_WAS },
  { typed: 'swimlane', state: 'B0', first: ['insert.zone', 'teams.set'], greyed: ['teams.set'], rule: UNDER_WHAT_LED_FOR_TEAMS },
  { typed: 'swimlane', state: 'B1', first: ['insert.zone', 'teams.set'], rule: UNDER_WHAT_LED_FOR_TEAMS },
  { typed: 'assign', state: 'B0', first: [c('new-ticket'), 'teams.set', c('abstract-intake-issue-tracker')], greyed: ['teams.set'], whole: true, rule: UNDER_WHAT_LED_FOR_TEAMS },
  { typed: 'lane', state: 'B0', first: [c('reviewer-agent'), 'teams.set'], greyed: ['teams.set'], rule: UNDER_WHAT_LED_FOR_TEAMS },
  { typed: 'ownership', state: 'B0', first: [c('context-graph'), 'teams.set'], greyed: ['teams.set'], rule: UNDER_WHAT_LED_FOR_TEAMS },
  { typed: 'set the', state: 'B0', first: ['build.hours', 'teams.set'], greyed: ['teams.set'], rule: UNDER_WHAT_LED_FOR_TEAMS },
  { typed: 'set t', state: 'SIM', first: ['view.startView', 'teams.set'], greyed: ['teams.set'], rule: UNDER_WHAT_LED_FOR_TEAMS },
  { typed: 'owns', state: 'B0', first: ['teams.set'], greyed: ['teams.set'], whole: true, rule: 'the command’s keyword: nothing else is found by a whole word' },
]

/**
 * The teams' phrases. THE LENS HAS PHRASES OF ITS OWN that lead
 * on every drawing: “by team”, “team lens”, “show teams” (wordings of ./alsoSaid.ts). “who owns” is the command
 * that gives shapes a team (a wording; scattered letters led); “owner” is the shape of that name, as it was, the
 * command right under it. “team” is a word that IS that command (./alsoSaid.ts): its rows in the three views the
 * block of the teams does not name. What the page's list gives on a drawing that has a shape NAMED Teams is held
 * by ./onDrawingRows.ts.
 */
const THE_LENS_OWN_PHRASES = 'also asked: a phrase of the lens of the teams leads with it'
const WHO_OWNS_IS_THE_COMMAND = 'also asked: the question is the command that gives shapes a team'
const THE_TEAMS_PHRASES: FirstRows[] = [
  { typed: 'team', state: 'STORY', first: [c('teams'), 'teams.set'], greyed: ['teams.set'], rule: TEAM_IS_ITS_OWN_WORD },
  { typed: 'team', state: 'OBSERVE', first: [c('teams'), 'teams.set'], greyed: ['teams.set'], rule: TEAM_IS_ITS_OWN_WORD },
  { typed: 'team', state: 'BOTTLENECK', first: [c('teams'), 'teams.set'], greyed: ['teams.set'], rule: TEAM_IS_ITS_OWN_WORD },
  { typed: 'by team', state: 'B0', first: ['factory.lens.teams', 'teams.set'], greyed: ['teams.set'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'by team', state: 'SIM', first: ['factory.lens.teams', 'teams.set'], greyed: ['teams.set'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'by team', state: 'STORY', first: ['factory.lens.teams', 'teams.set'], greyed: ['teams.set'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'by team', state: 'OBSERVE', first: ['factory.lens.teams', 'teams.set'], greyed: ['teams.set'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'by team', state: 'BOTTLENECK', first: ['factory.lens.teams', 'teams.set'], greyed: ['teams.set'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'by team', state: 'B1', first: ['factory.lens.teams', 'teams.set'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'by team', state: 'BASIC', first: [c('teams')], rule: AS_IT_WAS },
  { typed: 'team lens', state: 'B0', first: ['factory.lens.teams'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'team lens', state: 'SIM', first: ['factory.lens.teams'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'team lens', state: 'STORY', first: ['factory.lens.teams'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'team lens', state: 'OBSERVE', first: ['factory.lens.teams'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'team lens', state: 'BOTTLENECK', first: ['factory.lens.teams'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'show teams', state: 'B0', first: ['factory.lens.teams'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'show teams', state: 'SIM', first: ['factory.lens.teams'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'show teams', state: 'STORY', first: ['factory.lens.teams'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'show teams', state: 'OBSERVE', first: ['factory.lens.teams', 'observe.look.between'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'show teams', state: 'BOTTLENECK', first: ['factory.lens.teams', 'observe.look.between'], greyed: ['observe.look.between'], rule: THE_LENS_OWN_PHRASES },
  { typed: 'who owns', state: 'B0', first: ['teams.set'], greyed: ['teams.set'], whole: true, rule: WHO_OWNS_IS_THE_COMMAND },
  { typed: 'who owns', state: 'SIM', first: ['teams.set'], greyed: ['teams.set'], whole: true, rule: WHO_OWNS_IS_THE_COMMAND },
  { typed: 'who owns', state: 'STORY', first: ['teams.set'], greyed: ['teams.set'], whole: true, rule: WHO_OWNS_IS_THE_COMMAND },
  { typed: 'who owns', state: 'OBSERVE', first: ['teams.set'], greyed: ['teams.set'], whole: true, rule: WHO_OWNS_IS_THE_COMMAND },
  { typed: 'who owns', state: 'BOTTLENECK', first: ['teams.set'], greyed: ['teams.set'], whole: true, rule: WHO_OWNS_IS_THE_COMMAND },
  { typed: 'who owns', state: 'B1', first: ['teams.set'], whole: true, rule: WHO_OWNS_IS_THE_COMMAND },
  { typed: 'owner', state: 'B0', first: [c('domain-owner'), 'teams.set'], greyed: ['teams.set'], rule: 'the shape of that name leads, as it did; the command by its keyword, right under it' },
  { typed: 'owner', state: 'B1', first: [c('domain-owner'), 'teams.set'], rule: 'the shape of that name leads, as it did; the command by its keyword, right under it' },
]

/**
 * The lanes (two commands). THEY STAND BEHIND until “lane”, “lanes” or “swimlanes” is typed whole: “my”, “my shapes”, “put
 * in”, “team”, “by team”, “swimlane” and “ownership” are what they were (their rows stand where they stood). “lanes”, “swimlanes” and “by lane” lead with
 * the command that arranges a drawing in lanes; “lane” alone keeps the shape that led, the commands under it (its rows are the teams').
 */
const THE_LANES_OWN_WORDS = 'the commands of the lanes lead once a word of theirs is typed whole'
const THE_LANES: FirstRows[] = [
  // “lane” alone with a shape selected: the shape that led, then the commands in the order they came: the teams', then the two of the lanes.
  { typed: 'lane', state: 'B1', first: [c('reviewer-agent'), 'teams.set', 'arrange.lanes.team', 'arrange.lanes.back'], greyed: ['arrange.lanes.back'], rule: 'steps aside for the row under it, up to “lane”: the shape that led leads' },
  { typed: 'by lane', state: 'B0', first: ['arrange.lanes.team'], rule: THE_LANES_OWN_WORDS },
  { typed: 'by lane', state: 'SIM', first: ['arrange.lanes.team'], rule: THE_LANES_OWN_WORDS },
  { typed: 'by lane', state: 'STORY', first: ['arrange.lanes.team'], rule: THE_LANES_OWN_WORDS },
  { typed: 'by lane', state: 'OBSERVE', first: ['arrange.lanes.team'], rule: THE_LANES_OWN_WORDS },
  { typed: 'by lane', state: 'BOTTLENECK', first: ['arrange.lanes.team'], rule: THE_LANES_OWN_WORDS },
  { typed: 'by lane', state: 'B1', first: ['arrange.lanes.team'], rule: THE_LANES_OWN_WORDS },
  { typed: 'lanes', state: 'B0', first: ['arrange.lanes.team', 'arrange.lanes.back'], greyed: ['arrange.lanes.back'], rule: THE_LANES_OWN_WORDS },
  { typed: 'lanes', state: 'BASIC', first: ['arrange.lanes.team', 'arrange.lanes.back'], greyed: ['arrange.lanes.team', 'arrange.lanes.back'], rule: THE_LANES_OWN_WORDS },
  { typed: 'swimlanes', state: 'B0', first: ['arrange.lanes.team'], rule: THE_LANES_OWN_WORDS },
]

/**
 * The arrangement of one layer (two commands). THEY STAND BEHIND until “layer” is typed whole: “arrange”, “arr”, “left to right” and “this layer”
 * lead with what they led with before the two came (no row held them), the two behind. “arrange this layer”, “arrange layer” and “one layer” lead
 * with the two, greyed where the layer in hand has no shape.
 */
const ONE_LAYER = ['arrange.layer.right', 'arrange.layer.down']
const ONE_LAYERS_OWN_WORD = 'the commands that arrange one layer lead once “layer” is typed whole with a word of theirs'
const BEFORE_ONE_LAYER = 'as it was: the commands that arrange one layer stand behind what led'
const ONE_LAYER_ARRANGED: FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'arrange this layer', ONE_LAYER, ONE_LAYERS_OWN_WORD),
  ...inStates(['B0', 'BASIC'], 'arrange layer', ONE_LAYER, ONE_LAYERS_OWN_WORD),
  ...inStates(['B0', 'BASIC'], 'one layer', ONE_LAYER, ONE_LAYERS_OWN_WORD),
  // Inside a diagram that holds no shape yet: the two lead greyed, and say why.
  { typed: 'arrange this layer', state: 'IN', first: ONE_LAYER, greyed: ONE_LAYER, rule: ONE_LAYERS_OWN_WORD },
  ...inStates(['B0', 'BASIC'], 'arrange', ['arrange.shapes.right', 'arrange.shapes.down', 'arrange.tidyConnectors'], BEFORE_ONE_LAYER, { listed: ONE_LAYER }),
  ...inStates(['B0', 'BASIC'], 'arr', ['arrange.shapes.right', 'arrange.shapes.down'], BEFORE_ONE_LAYER),
  ...inStates(['B0', 'BASIC'], 'left to right', ['arrange.distributeX', 'arrange.shapes.right', 'view.side'], BEFORE_ONE_LAYER, { greyed: ['arrange.distributeX'], listed: ['arrange.layer.right'] }),
  ...inStates(['B0', 'BASIC'], 'this layer', ['layer.tick', 'layer.solo', 'layer.focusToggle', 'layer.sheetSolid', 'layer.cut'], BEFORE_ONE_LAYER, { listed: ONE_LAYER }),
]

/**
 * The hand-offs between teams (one command, of Observe). “hand-offs”, “between teams” and its title lead with it by
 * its own words; “teams wait”, “who waits for whom” and “waits for another team” are wordings of ./alsoSaid.ts and lead with it (letters led before, and
 * are not listed once the question is found whole). “handoffs” is its title typed as one, and leads with it: the command that gives a connector its next role, which led, has only its letters.
 */
/**
 * The one command of a gradient on the fill stands behind (./stepsAside.ts) until "gradient" is typed whole. There it leads by its title, before the command that
 * the word found by a keyword before it came. It leads greyed with nothing selected and with a shape of the example selected, which is an icon and draws no
 * gradient. With a plain shape selected it leads and can run, in both interfaces and under both its titles: where the shape has a gradient the row reads
 * "Remove the gradient from the fill" and still leads (its second line says what another press does: it is no command that takes something away for good).
 * The command of a gradient on the canvas is of the same family and can run with nothing selected: it stands right under the one of the fill (a pair of
 * ./stepsAside.ts), so that Enter lays no gradient on the canvas while a shape is in hand. A typing that names the canvas beside the gradient finds it alone.
 */
const A_GRADIENT_BY_ITS_WORD = 'the word of a gradient leads with its command, which stands behind for every other typing'
const THE_CANVAS_BESIDE_THE_GRADIENT = 'a typing that names the canvas beside the gradient finds the command of the canvas alone'
const THE_GRADIENT_OF_A_FILL: FirstRows[] = [
  ...inStates(['B0', 'B1'], 'gradient', ['style.gradient', 'view.background.gradient', 'insert.asPicture'], A_GRADIENT_BY_ITS_WORD, { greyed: ['style.gradient', 'insert.asPicture'] }),
  ...inStates(['B0', 'B1'], 'add a gradient', ['style.gradient', 'view.background.gradient'], A_GRADIENT_BY_ITS_WORD, { greyed: ['style.gradient'] }),
  ...inStates(['PLAIN', 'PLAIN_BASIC', 'RUNS', 'RUNS_BASIC'], 'gradient', ['style.gradient', 'view.background.gradient', 'insert.asPicture'], A_GRADIENT_BY_ITS_WORD, { greyed: ['insert.asPicture'] }),
  ...['canvas gradient', 'gradient canvas', 'add a gradient to the canvas'].map((typed): FirstRows => ({ typed, state: 'B0', first: ['view.background.gradient'], rule: THE_CANVAS_BESIDE_THE_GRADIENT })),
]

/**
 * The one command that fills the selected shapes with a picture stands behind (./stepsAside.ts) for every typing but "texture" and "tiled", which found
 * nothing before it came. So "picture" leads with what it led with, the new command listed under those rows, with a plain shape selected too, where it can
 * run. Its title typed out finds it alone: it leads there, greyed with nothing selected and with a shape of the example selected (an icon, which draws no
 * picture on its top), and it can run with a plain shape selected, in both interfaces.
 */
const A_PICTURE_FILL_BY_ITS_WORDS = 'the title and the own words of the command that fills shapes with a picture lead with it, which stands behind for every other typing'
const A_PICTURE_FILL_STANDS_BEHIND = 'the command that fills shapes with a picture takes no first row of “picture”: what led before it came leads'
const WHAT_PICTURE_LED = ['view.background.picture', 'insert.asPicture', 'explain.showPicture']
const A_PICTURE_ON_SHAPES: FirstRows[] = [
  ...inStates(['PLAIN', 'PLAIN_BASIC'], 'fill with a picture', ['style.picture'], A_PICTURE_FILL_BY_ITS_WORDS, { whole: true }),
  ...inStates(['B0', 'B1', 'BASIC'], 'fill with a picture', ['style.picture'], A_PICTURE_FILL_BY_ITS_WORDS, { whole: true, greyed: ['style.picture'] }),
  ...inStates(['PLAIN', 'PLAIN_BASIC'], 'texture', ['style.picture'], A_PICTURE_FILL_BY_ITS_WORDS, { whole: true }),
  ...inStates(['PLAIN', 'PLAIN_BASIC'], 'tiled', ['style.picture'], A_PICTURE_FILL_BY_ITS_WORDS, { whole: true }),
  ...inStates(['PLAIN', 'PLAIN_BASIC'], 'picture', WHAT_PICTURE_LED, A_PICTURE_FILL_STANDS_BEHIND, { greyed: ['insert.asPicture', 'explain.showPicture'], listed: ['style.picture'] }),
  ...inStates(['PLAIN', 'PLAIN_BASIC'], 'fill with', ['style.fill.ink'], A_PICTURE_FILL_STANDS_BEHIND, { listed: ['style.picture'] }),
]

const THE_HANDOFFS_PHRASES = 'the words and the questions of the hand-offs between teams lead with their command'
const THE_TITLE_TYPED_AS_ONE = 'words of a title typed as one find it, and no row of scattered letters stands beside it'
const THE_HANDOFFS: FirstRows[] = [
  { typed: 'handoffs', state: 'B0', first: ['observe.look.between'], greyed: ['observe.look.between'], whole: true, rule: THE_TITLE_TYPED_AS_ONE },
  { typed: 'handoffs', state: 'OBSERVE', first: ['observe.look.between'], whole: true, rule: THE_TITLE_TYPED_AS_ONE },
  { typed: 'teams wait', state: 'B0', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'teams wait', state: 'SIM', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'teams wait', state: 'STORY', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'teams wait', state: 'OBSERVE', first: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'teams wait', state: 'BOTTLENECK', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'who waits for whom', state: 'B0', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'who waits for whom', state: 'SIM', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'who waits for whom', state: 'STORY', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'who waits for whom', state: 'OBSERVE', first: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'who waits for whom', state: 'BOTTLENECK', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'waits for another team', state: 'B0', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'waits for another team', state: 'SIM', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'waits for another team', state: 'STORY', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'waits for another team', state: 'OBSERVE', first: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'waits for another team', state: 'BOTTLENECK', first: ['observe.look.between'], greyed: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'hand-offs', state: 'OBSERVE', first: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'between teams', state: 'OBSERVE', first: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
  { typed: 'hand-offs between teams', state: 'OBSERVE', first: ['observe.look.between'], rule: THE_HANDOFFS_PHRASES },
]

/** The rule of ./order.ts for a debugger's words (`A_DEBUGGERS_WORDS` of ./alsoSaid.ts), wherever a row holds it. */
const ITS_OWN_WORD = 'a word that only one command says leads with it'
const A_DEBUGGERS_WORD = 'a debugger’s word leads with the first command of its row that can run and takes nothing away'

/**
 * A breakpoint on a shape, which a person sets, clears, or clears with all the others: the
 * words for it give "Set a breakpoint" first with a shape selected, and with none the row
 * stands greyed and says why. With no breakpoint set the two commands that need one stand greyed under their own
 * words, and "debug" lists the three. In Story "stop here" is the breakpoint, not a command that writes the story.
 */
const A_BREAKPOINT: FirstRows[] = [
  ...each('B1', 'the words a person says for it are its names and keywords', {
    breakpoint: 'debug.breakpoint',
    break: 'debug.breakpoint',
    'set breakpoint': 'debug.breakpoint',
    'stop here': 'debug.breakpoint',
    'pause here': 'debug.breakpoint',
  }),
  ...each('B0', A_GREYED_ROW_STAYS, { breakpoint: 'debug.breakpoint', break: 'debug.breakpoint', 'clear breakpoints': 'debug.breakpoints.clearAll', 'next breakpoint': 'debug.toBreakpoint' }, true),
  { typed: 'debug', state: 'B0', first: ['debug.breakpoint', 'debug.toBreakpoint', 'debug.breakpoints.clearAll'], greyed: ['debug.breakpoint', 'debug.toBreakpoint', 'debug.breakpoints.clearAll'], rule: A_DEBUGGERS_WORD },
  { typed: 'stop here', state: 'STORY', first: ['debug.breakpoint'], greyed: ['debug.breakpoint'], rule: A_GREYED_ROW_STAYS },
  // Basic's data flow pauses at a breakpoint too: its own words find it there, greyed with nothing selected and none set.
  ...each('BASIC', A_GREYED_ROW_STAYS, { breakpoint: 'debug.breakpoint', break: 'debug.breakpoint', 'clear breakpoints': 'debug.breakpoints.clearAll', 'next breakpoint': 'debug.toBreakpoint' }, true),
  // A word of its second line alone takes no row of main's there: “here” is Approval gate and the start view, as it was.
  // “What can be reached from here” ends in the same word: it stands behind the row whose whole title is asked for, greyed while no shape is selected.
  { typed: 'here', state: 'BASIC', first: ['layer.hideHere', 'view.reachFrom', c('approval-gate')], greyed: ['view.reachFrom'], listed: ['view.startView', 'debug.breakpoint'], rule: HIDE_HERE_IS_ITS_TITLE },
  // THE TWO ROWS OF MAIN THE BREAKPOINT TURNS IN BASIC: its titles begin with “Set” and “Clear” and are the shortest that do, and Basic's list has no rule that holds a row back.
  // “Set start point” and “Set end point” came after: the row that led leads, and the two stand right under it (several that step aside for the row under
  // it), in Build as in Basic, with a shape selected too.
  { typed: 'set', state: 'BASIC', first: ['debug.breakpoint', 'startEnd.start', 'startEnd.end'], greyed: ['debug.breakpoint', 'startEnd.start', 'startEnd.end'], rule: 'steps aside for the row under it, up to “set”, in Basic too' },
  { typed: 'set', state: 'B0', first: ['debug.breakpoint', 'startEnd.start', 'startEnd.end'], greyed: ['debug.breakpoint', 'startEnd.start', 'startEnd.end'], rule: 'steps aside for the row under it, up to “set”' },
  { typed: 'set', state: 'B1', first: ['debug.breakpoint', 'startEnd.start', 'startEnd.end'], rule: 'steps aside for the row under it, up to “set”' },
  // “Clear flags” came after: it stands right under the row that led (the pair for the row under it), in Build as in Basic.
  { typed: 'clear', state: 'BASIC', first: ['debug.breakpoints.clearAll', 'flags.clear', 'file.recent.clear'], greyed: ['debug.breakpoints.clearAll', 'flags.clear', 'file.recent.clear'], rule: 'steps aside for the row under it, up to “clear”, in Basic too' },
  { typed: 'clear', state: 'B0', first: ['debug.breakpoints.clearAll', 'flags.clear', 'file.recent.clear'], greyed: ['debug.breakpoints.clearAll', 'flags.clear', 'file.recent.clear'], rule: 'steps aside for the row under it, up to “clear”' },
]


/**
 * A file of any kind from a person's computer (`insert.file`, of both interfaces). IT
 * TAKES NO ROW THAT LED: “upload” is the row that adds a picture and “add a” the row that adds an extension, as before it came; “file”, “add file”, “pdf”
 * and “attach” are what they were; “any”, “upload a file”, “upload file”, “your” and “obj” keep the rows they led with, the command right under (a pair
 * of ./stepsAside.ts, in Basic too). ITS OWN PHRASES LEAD WITH IT: “any file” (a service of AWS was found, which gives way to a command), “add a file from
 * my computer” and “attach a file” (nothing was found).
 */
const UNDER_WHAT_LED_FOR_A_FILE = 'steps aside for the row under it: what led before the command of a file from a computer came leads, in Basic too'
const AS_BEFORE_THE_FILE_CAME = 'as it was before the command of a file from a computer came'
const THE_FILES_OWN_PHRASES = 'the phrases of the command of a file from a computer lead with it'
const A_FILE_FROM_A_COMPUTER: FirstRows[] = [
  { typed: 'any', state: 'B0', first: ['select.byName', 'insert.file'], rule: UNDER_WHAT_LED_FOR_A_FILE },
  { typed: 'any', state: 'BASIC', first: ['select.byName', 'insert.file'], rule: UNDER_WHAT_LED_FOR_A_FILE },
  { typed: 'upload a file', state: 'B0', first: ['insert.artwork', 'insert.file'], rule: UNDER_WHAT_LED_FOR_A_FILE },
  { typed: 'upload a file', state: 'BASIC', first: ['insert.artwork', 'insert.file'], rule: UNDER_WHAT_LED_FOR_A_FILE },
  { typed: 'upload file', state: 'B0', first: ['insert.artwork', 'insert.file'], rule: UNDER_WHAT_LED_FOR_A_FILE },
  { typed: 'your', state: 'B0', first: ['agent.ownShape', 'insert.file'], rule: UNDER_WHAT_LED_FOR_A_FILE },
  { typed: 'obj', state: 'B0', first: [c('storage'), 'insert.file'], rule: UNDER_WHAT_LED_FOR_A_FILE },
  { typed: 'upload', state: 'B1', first: ['insert.image', 'insert.artwork'], rule: AS_BEFORE_THE_FILE_CAME },
  { typed: 'upload', state: 'BASIC', first: ['insert.image', 'insert.artwork'], rule: AS_BEFORE_THE_FILE_CAME },
  { typed: 'add a', state: 'B1', first: ['extend.addFile'], rule: AS_BEFORE_THE_FILE_CAME },
  { typed: 'file', state: 'B0', first: [c('file-change'), c('file-context')], rule: AS_BEFORE_THE_FILE_CAME },
  { typed: 'file', state: 'BASIC', first: [c('file-change'), c('file-context')], rule: AS_BEFORE_THE_FILE_CAME },
  { typed: 'add file', state: 'B0', first: ['insert.artwork', 'extend.addFile'], rule: AS_BEFORE_THE_FILE_CAME },
  { typed: 'add file', state: 'BASIC', first: ['insert.artwork', 'extend.addFile'], rule: AS_BEFORE_THE_FILE_CAME },
  { typed: 'pdf', state: 'B0', first: ['file.export.pdf'], rule: AS_BEFORE_THE_FILE_CAME },
  { typed: 'pdf', state: 'BASIC', first: ['file.export.pdf'], rule: AS_BEFORE_THE_FILE_CAME },
  { typed: 'attach', state: 'B0', first: ['edge.endsAuto'], greyed: ['edge.endsAuto'], rule: AS_BEFORE_THE_FILE_CAME },
  { typed: 'any file', state: 'B0', first: ['insert.file'], rule: THE_FILES_OWN_PHRASES },
  { typed: 'any file', state: 'BASIC', first: ['insert.file'], rule: THE_FILES_OWN_PHRASES },
  { typed: 'add a file from my computer', state: 'B0', first: ['insert.file'], rule: THE_FILES_OWN_PHRASES },
  { typed: 'add a file from my computer', state: 'BASIC', first: ['insert.file'], rule: THE_FILES_OWN_PHRASES },
  { typed: 'attach a file', state: 'B0', first: ['insert.file'], rule: THE_FILES_OWN_PHRASES },
  { typed: 'attach a file', state: 'BASIC', first: ['insert.file'], rule: THE_FILES_OWN_PHRASES },
]

/**
 * Saving the file a shape holds (`file.download`): “download”, “download
 * the file” and “download file” are the row that saves the list of what was repaired, as before the command came; “held” the row that shows the marks of work that waits;
 * “stored” a shape of the library: THE COMMAND SECOND (a pair of ./stepsAside.ts, in Basic too).
 */
const UNDER_WHAT_LED_FOR_A_HELD_FILE = 'steps aside for the row under it: what led before the command that saves a held file came leads, in Basic too'
const A_HELD_FILE: FirstRows[] = [
  { typed: 'download', state: 'B0', first: ['file.repairs', 'file.download'], greyed: ['file.repairs', 'file.download'], rule: UNDER_WHAT_LED_FOR_A_HELD_FILE },
  { typed: 'download', state: 'BASIC', first: ['file.repairs', 'file.download'], greyed: ['file.repairs', 'file.download'], rule: UNDER_WHAT_LED_FOR_A_HELD_FILE },
  { typed: 'download the file', state: 'B0', first: ['file.repairs', 'file.download'], greyed: ['file.repairs', 'file.download'], rule: UNDER_WHAT_LED_FOR_A_HELD_FILE },
  { typed: 'download the file', state: 'BASIC', first: ['file.repairs', 'file.download'], greyed: ['file.repairs', 'file.download'], rule: UNDER_WHAT_LED_FOR_A_HELD_FILE },
  { typed: 'download file', state: 'B0', first: ['file.repairs', 'file.download'], greyed: ['file.repairs', 'file.download'], rule: UNDER_WHAT_LED_FOR_A_HELD_FILE },
  { typed: 'held', state: 'B0', first: ['factory.waits', 'file.download'], greyed: ['file.download'], rule: UNDER_WHAT_LED_FOR_A_HELD_FILE },
  { typed: 'held', state: 'BASIC', first: ['factory.waits.next', 'file.download'], greyed: ['factory.waits.next', 'file.download'], rule: UNDER_WHAT_LED_FOR_A_HELD_FILE },
  { typed: 'stored', state: 'B0', first: [c('artifact-registry'), 'file.download'], greyed: ['file.download'], rule: UNDER_WHAT_LED_FOR_A_HELD_FILE },
]

/**
 * The marker "you are here": “marker”, “map marker” and “you are here” find “Settings…”, where
 * its choices are, in the five views and in Basic (wordings of ./alsoSaid.ts: each counts for the typing whole and for no other). No pinned row moves:
 * “mouse” is what it was.
 */
const THE_MARKERS_SETTINGS = 'also asked: the marker’s choices are a part of Settings'
const THE_MARKER: FirstRows[] = [
  { typed: 'marker', state: 'B0', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'marker', state: 'SIM', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'marker', state: 'STORY', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'marker', state: 'OBSERVE', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'marker', state: 'BOTTLENECK', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'map marker', state: 'B0', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'map marker', state: 'SIM', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'map marker', state: 'STORY', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'map marker', state: 'OBSERVE', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'map marker', state: 'BOTTLENECK', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'you are here', state: 'B0', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'you are here', state: 'SIM', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'you are here', state: 'STORY', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'you are here', state: 'OBSERVE', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'you are here', state: 'BOTTLENECK', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'mouse', state: 'B1', first: ['file.settings', 'settings.scrollByDevice', 'help.shortcuts'], rule: AS_IT_WAS },
  { typed: 'marker', state: 'BASIC', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'map marker', state: 'BASIC', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
  { typed: 'you are here', state: 'BASIC', first: ['file.settings'], rule: THE_MARKERS_SETTINGS },
]

/**
 * How long the card of a shape stays (`settings.cardStay`, of both interfaces). “minimap”, “small map”, “mini
 * map” LEAD WITH IT (nothing a person means was found); “tooltip” too while nothing is selected (with a shape selected the row that adds an explanation
 * can run, led, and leads: the command second). “hover” is the row that lifts a shape up, “stays” the row that clears what was opened lately, “card” the
 * row of a card that led in each view: THE COMMAND RIGHT UNDER (pairs of ./stepsAside.ts, in Basic too). Its title typed out leads with it.
 */
const THE_CARDS_OWN_WORDS = 'the words of the card’s setting, for which nothing a person means was found, lead with its command'
const UNDER_WHAT_LED_FOR_THE_CARD = 'steps aside for the row under it: what led before the command of the card’s setting came leads, in Basic too'
const THE_CARD_OF_A_SHAPE: FirstRows[] = [
  { typed: 'minimap', state: 'B0', first: ['settings.cardStay'], rule: THE_CARDS_OWN_WORDS },
  { typed: 'minimap', state: 'BASIC', first: ['settings.cardStay'], rule: THE_CARDS_OWN_WORDS },
  { typed: 'small map', state: 'B0', first: ['settings.cardStay'], rule: THE_CARDS_OWN_WORDS },
  { typed: 'small map', state: 'BASIC', first: ['settings.cardStay'], rule: THE_CARDS_OWN_WORDS },
  { typed: 'mini map', state: 'B0', first: ['settings.cardStay'], rule: THE_CARDS_OWN_WORDS },
  { typed: 'mini map', state: 'BASIC', first: ['settings.cardStay'], rule: THE_CARDS_OWN_WORDS },
  { typed: 'card of a shape', state: 'B0', first: ['settings.cardStay'], rule: THE_CARDS_OWN_WORDS },
  { typed: 'card of a shape', state: 'BASIC', first: ['settings.cardStay'], rule: THE_CARDS_OWN_WORDS },
  { typed: 'tooltip', state: 'B0', first: ['settings.cardStay', 'explain.write'], greyed: ['explain.write'], rule: 'the row that adds an explanation cannot run with nothing selected: the command leads' },
  { typed: 'tooltip', state: 'BASIC', first: ['settings.cardStay', 'explain.write'], greyed: ['explain.write'], rule: 'the row that adds an explanation cannot run with nothing selected: the command leads' },
  { typed: 'tooltip', state: 'B1', first: ['explain.write', 'settings.cardStay'], rule: 'steps aside for the row that adds an explanation while that can run' },
  { typed: 'hover', state: 'B0', first: ['arrange.liftUp', 'settings.cardStay'], greyed: ['arrange.liftUp'], rule: UNDER_WHAT_LED_FOR_THE_CARD },
  { typed: 'hover', state: 'B1', first: ['arrange.liftUp', 'settings.cardStay'], rule: UNDER_WHAT_LED_FOR_THE_CARD },
  { typed: 'hover', state: 'BASIC', first: ['arrange.liftUp', 'settings.cardStay'], greyed: ['arrange.liftUp'], rule: UNDER_WHAT_LED_FOR_THE_CARD },
  { typed: 'stays', state: 'B0', first: ['file.recent.clear', 'settings.cardStay'], greyed: ['file.recent.clear'], rule: UNDER_WHAT_LED_FOR_THE_CARD },
  { typed: 'stays', state: 'BASIC', first: ['file.recent.clear', 'settings.cardStay'], greyed: ['file.recent.clear'], rule: UNDER_WHAT_LED_FOR_THE_CARD },
  { typed: 'card', state: 'B0', first: ['whatIs.open', 'settings.cardStay'], greyed: ['whatIs.open'], rule: UNDER_WHAT_LED_FOR_THE_CARD },
  { typed: 'card', state: 'B1', first: ['whatIs.open', 'settings.cardStay'], rule: UNDER_WHAT_LED_FOR_THE_CARD },
  { typed: 'card', state: 'SIM', first: ['simulate.try', 'settings.cardStay'], rule: UNDER_WHAT_LED_FOR_THE_CARD },
  { typed: 'card', state: 'BASIC', first: ['whatIs.open', 'settings.cardStay'], greyed: ['whatIs.open'], rule: UNDER_WHAT_LED_FOR_THE_CARD },
  { typed: 'map', state: 'B0', first: [c('aws-cloud-map'), 'build.status.planned', 'settings.cardStay'], greyed: ['build.status.planned'], rule: A_WHOLE_WORD_LEADS },
  { typed: 'map', state: 'BASIC', first: ['whatIs.open', 'settings.cardStay'], greyed: ['whatIs.open'], rule: UNDER_WHAT_LED_FOR_THE_CARD },
]

/**
 * The roadmap's words: “plan” is the shape that led and “numbers” the lens of a
 * step's numbers, THE COMMAND SECOND; “compare phases” and “done a day” (what was found, was found by letters) LEAD WITH IT. In Basic the command rests.
 */
const THE_ROADMAPS_OWN_PHRASES = 'also asked: a phrase of the roadmap leads with its command'
const THE_ROADMAPS_WORDS: FirstRows[] = [
  { typed: 'plan', state: 'B0', first: [c('planning'), 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'plan', state: 'SIM', first: [c('planning'), 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'plan', state: 'STORY', first: [c('planning'), 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'plan', state: 'OBSERVE', first: [c('planning'), 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'plan', state: 'BOTTLENECK', first: [c('planning'), 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'numbers', state: 'B0', first: ['factory.lens.setup', 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'numbers', state: 'SIM', first: ['factory.lens.setup', 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'numbers', state: 'STORY', first: ['factory.lens.setup', 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'numbers', state: 'OBSERVE', first: ['factory.lens.setup', 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'numbers', state: 'BOTTLENECK', first: ['factory.lens.setup', 'roadmap.show'], rule: UNDER_WHAT_LED_FOR_THE_ROADMAP },
  { typed: 'compare phases', state: 'B0', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_PHRASES },
  { typed: 'compare phases', state: 'SIM', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_PHRASES },
  { typed: 'compare phases', state: 'STORY', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_PHRASES },
  { typed: 'compare phases', state: 'OBSERVE', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_PHRASES },
  { typed: 'compare phases', state: 'BOTTLENECK', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_PHRASES },
  { typed: 'done a day', state: 'B0', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_PHRASES },
  { typed: 'done a day', state: 'SIM', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_PHRASES },
  { typed: 'done a day', state: 'STORY', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_PHRASES },
  { typed: 'done a day', state: 'OBSERVE', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_PHRASES },
  { typed: 'done a day', state: 'BOTTLENECK', first: ['roadmap.show'], rule: THE_ROADMAPS_OWN_PHRASES },
]

/**
 * The size of the interface's text (four commands, of both interfaces). THEY STAND
 * BEHIND until a word of their titles is typed whole (“text”, “larger”, “smaller”, “usual”) or “accessibility”: “interface” is the row that hides the
 * panels and the two that choose the interface, as before they came; “zoom”, “magnify” and “bigger” are the drawing's zoom. THE WORDS OF THEIR TITLES LEAD
 * WITH THEM (“larger interface”, “smaller interface”, “usual interface”, “interface text”, “interface text size”), also where the zoom's second line
 * names the title. WITH NOTHING SELECTED “font”, “font size”, “text size” lead with the command that opens the size and “bigger text”, “larger text”,
 * “increase font” with the one that makes the text larger: the shape's own rows cannot run there and step aside (pairs of ./stepsAside.ts); WITH A SHAPE
 * SELECTED the shape's rows lead, as always. “accessibility” keeps the row of the single keys, the command that opens the size second; “usual” what it
 * led with. “smaller text” is the shape's row at the usual size, where the command that makes the interface's text smaller cannot run; AT A LARGER
 * SIZE (the state TEXT150) that command leads “smaller text” and “smaller”, and the words of making text larger lead with the command that opens the
 * size, the first row that runs there.
 */
const THE_TEXTS_COMMANDS_STAND_BEHIND = 'the commands of the interface’s text size stand behind until a word of their titles is typed: what led before them leads'
const THE_TEXTS_TITLES_LEAD = 'the words of a title of the interface’s text size lead with its command'
const WHILE_THE_SHAPES_ROW_CANNOT_RUN = 'the shape’s own row steps aside while it cannot run; where it can, it leads'
const AT_A_LARGER_SIZE = 'at the largest size of the interface’s text: the row that cannot run steps aside for the first that can'
const UNDER_THE_SHAPES_OWN_ROWS = 'what led before the commands of the interface’s text size came leads, the command right under it, in Basic too'
const THE_DRAWINGS_TEXT_SIZES_UNDER_THE_INTERFACES = '“text size” leads with the command of the interface’s text size, as before, and the command that opens the text sizes of a drawing stands right under it'
const THE_DRAWINGS_TEXT_SIZES_BY_THEIR_TITLE = 'the title of the command that opens the text sizes of a drawing, typed whole, leads with it'
const THE_TEXT_OF_THE_INTERFACE: FirstRows[] = [
  { typed: 'interface', state: 'B0', first: ['view.ui', 'factory.interface.basic', 'factory.interface.factory'], rule: THE_TEXTS_COMMANDS_STAND_BEHIND },
  { typed: 'interface', state: 'B1', first: ['view.ui', 'factory.interface.basic', 'factory.interface.factory'], rule: THE_TEXTS_COMMANDS_STAND_BEHIND },
  { typed: 'interface', state: 'BASIC', first: ['view.ui', 'factory.interface.basic', 'factory.interface.factory'], rule: THE_TEXTS_COMMANDS_STAND_BEHIND },
  { typed: 'zoom', state: 'B0', first: ['view.zoomIn'], rule: THE_TEXTS_COMMANDS_STAND_BEHIND },
  { typed: 'magnify', state: 'B0', first: ['view.zoomIn'], rule: THE_TEXTS_COMMANDS_STAND_BEHIND },
  { typed: 'bigger', state: 'B0', first: ['view.zoomIn'], rule: THE_TEXTS_COMMANDS_STAND_BEHIND },
  { typed: 'accessibility', state: 'B0', first: ['help.singleKeys', 'settings.textSize'], rule: UNDER_THE_SHAPES_OWN_ROWS },
  { typed: 'accessibility', state: 'BASIC', first: ['help.singleKeys', 'settings.textSize'], rule: UNDER_THE_SHAPES_OWN_ROWS },
  { typed: 'usual', state: 'B0', first: ['build.usual', 'settings.textUsual'], greyed: ['build.usual', 'settings.textUsual'], rule: UNDER_THE_SHAPES_OWN_ROWS },
  { typed: 'larger', state: 'B1', first: ['style.fontLarger', 'settings.textLarger'], rule: UNDER_THE_SHAPES_OWN_ROWS },
  { typed: 'smaller', state: 'B0', first: ['style.fontSmaller', 'settings.textSmaller'], greyed: ['style.fontSmaller', 'settings.textSmaller'], rule: UNDER_THE_SHAPES_OWN_ROWS },
  { typed: 'smaller', state: 'B1', first: ['style.fontSmaller', 'settings.textSmaller'], greyed: ['settings.textSmaller'], rule: UNDER_THE_SHAPES_OWN_ROWS },
  { typed: 'font', state: 'B0', first: ['settings.textSize', 'style.fontSmaller'], greyed: ['style.fontSmaller'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'font', state: 'BASIC', first: ['settings.textSize', 'style.fontSmaller'], greyed: ['style.fontSmaller'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'font', state: 'B1', first: ['style.fontSmaller', 'style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'font size', state: 'B0', first: ['settings.textSize', 'style.fontSmaller'], greyed: ['style.fontSmaller'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'font size', state: 'BASIC', first: ['settings.textSize', 'style.fontSmaller'], greyed: ['style.fontSmaller'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'font size', state: 'B1', first: ['style.fontSmaller', 'style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'text size', state: 'B0', first: ['settings.textSize', 'settings.drawingTextSizes', 'settings.textUsual', 'style.fontSmaller'], greyed: ['settings.textUsual', 'style.fontSmaller'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'text size', state: 'BASIC', first: ['settings.textSize', 'settings.drawingTextSizes', 'settings.textUsual', 'style.fontSmaller'], greyed: ['settings.textUsual', 'style.fontSmaller'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'text size', state: 'B1', first: ['style.fontSmaller', 'settings.textSize', 'settings.drawingTextSizes'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'text size', state: 'SIM', first: ['settings.textSize', 'settings.drawingTextSizes'], rule: THE_DRAWINGS_TEXT_SIZES_UNDER_THE_INTERFACES },
  { typed: 'text size', state: 'STORY', first: ['settings.textSize', 'settings.drawingTextSizes'], rule: THE_DRAWINGS_TEXT_SIZES_UNDER_THE_INTERFACES },
  { typed: 'text size', state: 'OBSERVE', first: ['settings.textSize', 'settings.drawingTextSizes'], rule: THE_DRAWINGS_TEXT_SIZES_UNDER_THE_INTERFACES },
  { typed: 'text size', state: 'BOTTLENECK', first: ['settings.textSize', 'settings.drawingTextSizes'], rule: THE_DRAWINGS_TEXT_SIZES_UNDER_THE_INTERFACES },
  { typed: 'text sizes in this drawing', state: 'B0', first: ['settings.drawingTextSizes'], rule: THE_DRAWINGS_TEXT_SIZES_BY_THEIR_TITLE },
  { typed: 'text sizes in this drawing', state: 'BASIC', first: ['settings.drawingTextSizes'], rule: THE_DRAWINGS_TEXT_SIZES_BY_THEIR_TITLE },
  { typed: 'text sizes in this drawing', state: 'B1', first: ['settings.drawingTextSizes'], rule: THE_DRAWINGS_TEXT_SIZES_BY_THEIR_TITLE },
  { typed: 'larger text', state: 'B0', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'larger text', state: 'SIM', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'larger text', state: 'STORY', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'larger text', state: 'OBSERVE', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'larger text', state: 'BOTTLENECK', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'larger text', state: 'B1', first: ['style.fontLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'bigger text', state: 'B0', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'bigger text', state: 'SIM', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'bigger text', state: 'STORY', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'bigger text', state: 'OBSERVE', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'bigger text', state: 'BOTTLENECK', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'bigger text', state: 'B1', first: ['style.fontLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font', state: 'B0', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font', state: 'SIM', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font', state: 'STORY', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font', state: 'OBSERVE', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font', state: 'BOTTLENECK', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font', state: 'B1', first: ['style.fontLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font size', state: 'B0', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font size', state: 'SIM', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font size', state: 'STORY', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font size', state: 'OBSERVE', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font size', state: 'BOTTLENECK', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font size', state: 'B1', first: ['style.fontLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'larger', state: 'B0', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'smaller text', state: 'B0', first: ['style.fontSmaller', 'settings.textSmaller'], greyed: ['style.fontSmaller', 'settings.textSmaller'], rule: UNDER_THE_SHAPES_OWN_ROWS },
  { typed: 'smaller text', state: 'TEXT150', first: ['settings.textSmaller', 'style.fontSmaller'], greyed: ['style.fontSmaller'], rule: AT_A_LARGER_SIZE },
  { typed: 'smaller', state: 'TEXT150', first: ['settings.textSmaller', 'style.fontSmaller'], greyed: ['style.fontSmaller'], rule: AT_A_LARGER_SIZE },
  { typed: 'larger text', state: 'TEXT150', first: ['settings.textSize', 'style.fontLarger', 'settings.textLarger'], greyed: ['style.fontLarger', 'settings.textLarger'], rule: AT_A_LARGER_SIZE },
  { typed: 'bigger text', state: 'TEXT150', first: ['settings.textSize', 'style.fontLarger', 'settings.textLarger'], greyed: ['style.fontLarger', 'settings.textLarger'], rule: AT_A_LARGER_SIZE },
  { typed: 'increase font', state: 'TEXT150', first: ['settings.textSize', 'style.fontLarger', 'settings.textLarger'], greyed: ['style.fontLarger', 'settings.textLarger'], rule: AT_A_LARGER_SIZE },
  { typed: 'increase font size', state: 'TEXT150', first: ['settings.textSize', 'style.fontLarger', 'settings.textLarger'], greyed: ['style.fontLarger', 'settings.textLarger'], rule: AT_A_LARGER_SIZE },
  { typed: 'larger interface', state: 'B0', first: ['settings.textLarger'], rule: THE_TEXTS_TITLES_LEAD },
  { typed: 'larger interface', state: 'BASIC', first: ['settings.textLarger'], rule: THE_TEXTS_TITLES_LEAD },
  { typed: 'smaller interface', state: 'B0', first: ['settings.textSmaller'], greyed: ['settings.textSmaller'], rule: THE_TEXTS_TITLES_LEAD },
  { typed: 'usual interface', state: 'B0', first: ['settings.textUsual'], greyed: ['settings.textUsual'], rule: THE_TEXTS_TITLES_LEAD },
  { typed: 'interface text', state: 'B0', first: ['settings.textSize'], rule: THE_TEXTS_TITLES_LEAD },
  { typed: 'interface text', state: 'BASIC', first: ['settings.textSize'], rule: THE_TEXTS_TITLES_LEAD },
  { typed: 'interface text size', state: 'B0', first: ['settings.textSize'], rule: THE_TEXTS_TITLES_LEAD },
  { typed: 'larger interface text', state: 'B0', first: ['settings.textLarger'], rule: THE_TEXTS_TITLES_LEAD },
  { typed: 'larger interface text', state: 'BASIC', first: ['settings.textLarger'], rule: THE_TEXTS_TITLES_LEAD },
  { typed: 'larger text', state: 'BASIC', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'bigger text', state: 'BASIC', first: ['settings.textLarger', 'settings.textSize'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font', state: 'BASIC', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
  { typed: 'increase font size', state: 'BASIC', first: ['settings.textLarger', 'style.fontLarger'], greyed: ['style.fontLarger'], rule: WHILE_THE_SHAPES_ROW_CANNOT_RUN },
]

/**
 * The options of a shape (`edit.options`, of both interfaces). “options” and “option” with NOTHING
 * SELECTED are the row that opens a person's own choices, as before the command came (it cannot run there); WITH A SHAPE SELECTED the command leads (a pair
 * of ./stepsAside.ts held off by its own command). “fields” and “detai” keep the rows that led; “shape options” and “details” lead with it; “shape
 * properties” is the row of the canvas's properties, as it was, the command second; “settings” the row of a person's own choices.
 */
const THE_OPTIONS_OWN_WORDS = 'the words of a shape’s options lead with its command'
const UNDER_WHAT_LED_FOR_OPTIONS = 'steps aside for the row under it: what led before the command of a shape’s options came leads, in Basic too'
const THE_OPTIONS_OF_A_SHAPE: FirstRows[] = [
  // The same seat gave the command that edits a name the title of the word: with nothing selected the row that names the layer leads “rename”, as it was
  // (the rows of B0 and of several things selected stand in the table already); the greyed command right under it.
  { typed: 'rename', state: 'SIM', first: ['layer.rename', 'edit.text'], greyed: ['edit.text'], rule: UNDER_WHAT_LED_FOR_OPTIONS },
  { typed: 'rename', state: 'BASIC', first: ['layer.rename', 'edit.text'], greyed: ['edit.text'], rule: UNDER_WHAT_LED_FOR_OPTIONS },
  { typed: 'options', state: 'B1', first: ['edit.options', 'file.settings'], rule: 'with a shape selected the command can run and leads' },
  { typed: 'options', state: 'C1', first: ['edit.options', 'file.settings'], rule: 'with a shape selected the command can run and leads' },
  { typed: 'option', state: 'B0', first: ['file.settings', 'edit.options'], greyed: ['edit.options'], rule: UNDER_WHAT_LED_FOR_OPTIONS },
  { typed: 'option', state: 'BASIC', first: ['file.settings', 'edit.options'], greyed: ['edit.options'], rule: UNDER_WHAT_LED_FOR_OPTIONS },
  { typed: 'option', state: 'B1', first: ['edit.options', 'file.settings'], rule: 'with a shape selected the command can run and leads' },
  { typed: 'fields', state: 'B0', first: ['focus.properties', 'edit.options'], greyed: ['edit.options'], rule: UNDER_WHAT_LED_FOR_OPTIONS },
  { typed: 'fields', state: 'B1', first: ['focus.properties', 'edit.options'], rule: UNDER_WHAT_LED_FOR_OPTIONS },
  { typed: 'detai', state: 'B0', first: ['diagram.open', 'edit.options'], greyed: ['diagram.open', 'edit.options'], rule: UNDER_WHAT_LED_FOR_OPTIONS },
  { typed: 'detai', state: 'B1', first: ['diagram.open', 'edit.options'], rule: UNDER_WHAT_LED_FOR_OPTIONS },
  { typed: 'details', state: 'B0', first: ['edit.options'], greyed: ['edit.options'], rule: THE_OPTIONS_OWN_WORDS },
  { typed: 'details', state: 'B1', first: ['edit.options'], rule: THE_OPTIONS_OWN_WORDS },
  { typed: 'shape options', state: 'B0', first: ['edit.options'], greyed: ['edit.options'], rule: THE_OPTIONS_OWN_WORDS },
  { typed: 'shape options', state: 'B1', first: ['edit.options'], rule: THE_OPTIONS_OWN_WORDS },
  { typed: 'shape properties', state: 'B0', first: ['view.canvas', 'edit.options'], greyed: ['edit.options'], rule: AS_IT_WAS },
  { typed: 'shape properties', state: 'B1', first: ['view.canvas', 'edit.options'], rule: AS_IT_WAS },
  { typed: 'settings', state: 'B1', first: ['file.settings', 'edit.options'], rule: AS_IT_WAS },
]

/**
 * The size of the interface's text AT 115 AND AT 130 PER CENT: the command that makes
 * it smaller can run there, and leads “smaller text” and “smaller”; the shape's row, greyed with nothing selected, stands right under it (the pair of the size's
 * block: the shape's row steps aside while it cannot run). The rows at the largest size stand in that block.
 */
const THE_TEXT_AT_THE_STEPS_BETWEEN: FirstRows[] = [
  { typed: 'smaller text', state: 'TEXT115', first: ['settings.textSmaller', 'style.fontSmaller'], greyed: ['style.fontSmaller'], rule: AT_A_LARGER_SIZE },
  { typed: 'smaller text', state: 'TEXT130', first: ['settings.textSmaller', 'style.fontSmaller'], greyed: ['style.fontSmaller'], rule: AT_A_LARGER_SIZE },
  { typed: 'smaller', state: 'TEXT115', first: ['settings.textSmaller', 'style.fontSmaller'], greyed: ['style.fontSmaller'], rule: AT_A_LARGER_SIZE },
  { typed: 'smaller', state: 'TEXT130', first: ['settings.textSmaller', 'style.fontSmaller'], greyed: ['style.fontSmaller'], rule: AT_A_LARGER_SIZE },
]

/**
 * What scrolling on the diagram does (three ticked commands). Their keywords are the words of scrolling
 * alone; their titles name a mouse and a track pad.
 *   “scroll”, “scrolling”   lead with the three, the one in force ticked (their titles begin with the word; the row that pans the view by a key, which led
 *                           “scroll” by a keyword, stands under them: ruled).
 *   “wheel”, “scroll zoom”  lead with the command that makes scrolling zoom, by its own words.
 *   “mouse wheel”, “zoom with mouse”, “magic mouse”   ask for that command too; “two fingers” for the one that goes by the device (wordings of ./alsoSaid.ts,
 *                           in Basic too).
 *   “scr”                   keeps the row of the whole screen; “mouse”, “track pad”, “pad” the row of a person's own choices; “as o” the row that led it: the
 *                           commands right under each (pairs of ./stepsAside.ts, in Basic too; only under a row that can run).
 * NOT HERE: “scroll” leading with the command that goes by the device WHILE the one that zooms is ticked (the seat's ask): the list has no pair that asks whether
 * a command is ticked.
 */
const THE_WORD_OF_SCROLLING = 'the commands of what scrolling does lead the words of scrolling'
const UNDER_WHAT_LED_FOR_SCROLLING = 'steps aside for the row under it: what led before the commands of scrolling came leads, in Basic too'
const WHAT_SCROLLING_DOES: FirstRows[] = [
  { typed: 'scroll', state: 'B0', first: ['settings.scrollZooms', 'settings.scrollByDevice', 'settings.scrollPans'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'scroll', state: 'B1', first: ['settings.scrollZooms', 'settings.scrollByDevice', 'settings.scrollPans'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'scroll', state: 'SIM', first: ['settings.scrollZooms', 'settings.scrollByDevice', 'settings.scrollPans'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'scroll', state: 'BASIC', first: ['settings.scrollZooms', 'settings.scrollByDevice', 'settings.scrollPans'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'scrolling', state: 'B0', first: ['settings.scrollZooms', 'settings.scrollByDevice', 'settings.scrollPans'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'scrolling', state: 'BASIC', first: ['settings.scrollZooms', 'settings.scrollByDevice', 'settings.scrollPans'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'wheel', state: 'B0', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'wheel', state: 'BASIC', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'scroll zoom', state: 'B0', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'scroll zoom', state: 'BASIC', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'mouse wheel', state: 'B0', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'mouse wheel', state: 'SIM', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'mouse wheel', state: 'STORY', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'mouse wheel', state: 'OBSERVE', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'mouse wheel', state: 'BOTTLENECK', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'mouse wheel', state: 'BASIC', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'zoom with mouse', state: 'B0', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'zoom with mouse', state: 'SIM', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'zoom with mouse', state: 'STORY', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'zoom with mouse', state: 'OBSERVE', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'zoom with mouse', state: 'BOTTLENECK', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'zoom with mouse', state: 'BASIC', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'magic mouse', state: 'B0', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'magic mouse', state: 'SIM', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'magic mouse', state: 'STORY', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'magic mouse', state: 'OBSERVE', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'magic mouse', state: 'BOTTLENECK', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'magic mouse', state: 'BASIC', first: ['settings.scrollZooms'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'two fingers', state: 'B0', first: ['settings.scrollByDevice'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'two fingers', state: 'SIM', first: ['settings.scrollByDevice'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'two fingers', state: 'STORY', first: ['settings.scrollByDevice'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'two fingers', state: 'OBSERVE', first: ['settings.scrollByDevice'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'two fingers', state: 'BOTTLENECK', first: ['settings.scrollByDevice'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'two fingers', state: 'BASIC', first: ['settings.scrollByDevice'], rule: THE_WORD_OF_SCROLLING },
  { typed: 'scr', state: 'B0', first: ['view.fullScreen', 'settings.scrollZooms', 'settings.scrollByDevice', 'settings.scrollPans'], rule: UNDER_WHAT_LED_FOR_SCROLLING },
  { typed: 'scr', state: 'BASIC', first: ['view.fullScreen', 'settings.scrollZooms', 'settings.scrollByDevice', 'settings.scrollPans'], rule: UNDER_WHAT_LED_FOR_SCROLLING },
  { typed: 'mouse', state: 'B0', first: ['file.settings', 'settings.scrollByDevice'], rule: UNDER_WHAT_LED_FOR_SCROLLING },
  { typed: 'mouse', state: 'BASIC', first: ['file.settings', 'settings.scrollByDevice'], rule: UNDER_WHAT_LED_FOR_SCROLLING },
  { typed: 'mouse', state: 'SIM', first: ['file.settings', 'settings.scrollByDevice'], rule: UNDER_WHAT_LED_FOR_SCROLLING },
  { typed: 'track pad', state: 'SIM', first: ['file.settings', 'settings.scrollByDevice', 'settings.scrollPans'], rule: UNDER_WHAT_LED_FOR_SCROLLING },
  { typed: 'pad', state: 'B0', first: ['file.settings', 'settings.scrollByDevice', 'settings.scrollPans'], rule: UNDER_WHAT_LED_FOR_SCROLLING },
  { typed: 'pad', state: 'BASIC', first: ['file.settings', 'settings.scrollByDevice', 'settings.scrollPans'], rule: UNDER_WHAT_LED_FOR_SCROLLING },
  { typed: 'as o', state: 'BASIC', first: ['agent.ownShape', 'settings.scrollPans'], rule: UNDER_WHAT_LED_FOR_SCROLLING },
]

/**
 * The view “Phases” (`factory.view.phases`, the seventh view). It stands among the views of “go”,
 * “go t” and “go to” where its title puts it, after Movie (THE_VIEWS; no row steps aside for it). “phases” and “phases view” LEAD WITH IT, the command that gives
 * a drawing its phases right under (a wording of ./alsoSaid.ts and a pair of ./stepsAside.ts for the two words; the rows of “phases” stand in the block of the
 * phases). “phase”, “slider”, “as-is”, “to-be”, “roadmap” and “timeline” are what they were.
 */
const THE_VIEW_OF_THE_PHASES_LEADS = 'the name of the view of the phases leads with the command that goes to it'
const THE_PHASES_VIEW: FirstRows[] = [
  { typed: 'phases view', state: 'B0', first: ['factory.view.phases', 'phase.start'], rule: THE_VIEW_OF_THE_PHASES_LEADS },
  { typed: 'phases view', state: 'SIM', first: ['factory.view.phases', 'phase.start'], rule: THE_VIEW_OF_THE_PHASES_LEADS },
  { typed: 'phases view', state: 'STORY', first: ['factory.view.phases', 'phase.start'], rule: THE_VIEW_OF_THE_PHASES_LEADS },
  { typed: 'phases view', state: 'OBSERVE', first: ['factory.view.phases', 'phase.start'], rule: THE_VIEW_OF_THE_PHASES_LEADS },
  { typed: 'phases view', state: 'BOTTLENECK', first: ['factory.view.phases', 'phase.start'], rule: THE_VIEW_OF_THE_PHASES_LEADS },
  { typed: 'phases view', state: 'B1', first: ['factory.view.phases', 'phase.start'], rule: THE_VIEW_OF_THE_PHASES_LEADS },
  { typed: 'go to phases', state: 'B0', first: ['factory.view.phases'], rule: THE_VIEW_OF_THE_PHASES_LEADS },
  { typed: 'go to phases', state: 'SIM', first: ['factory.view.phases'], rule: THE_VIEW_OF_THE_PHASES_LEADS },
  { typed: 'phases', state: 'BASIC', first: ['factory.view.phases'], rule: THE_VIEW_OF_THE_PHASES_LEADS },
  { typed: 'phases v', state: 'B0', first: ['factory.view.phases'], rule: THE_VIEW_OF_THE_PHASES_LEADS },
]

/**
 * THE NAMES OF A SHAPE'S TWO FIELDS OF PHASES (the fields stand in a shape's options in every view). The list knows a
 * drawing with phases by the commands' own `enabled`: they can run where the drawing has phases and something is selected.
 *   ON A DRAWING WITH PHASES, a shape selected (PH1, and PH_SIM1 in another view):
 *     “comes in with”, “come in”, “comes in”, “come in with”   lead with the command of the first field; the row that says what the thing is, right under it.
 *     “gone from”, “gone”          lead with the command of the second field (its own words: nothing led them).
 *     “set phase”                  leads with the command of the first field; the row that puts a shape in every phase, which led, right under it.
 *     “shape phase”                the first field's command, then the second's, as the seat's own case holds it (src/ui/phases/found.test.ts).
 *   WHERE THE COMMANDS CANNOT RUN (a drawing with phases and nothing selected: PH0; a drawing with no phases: B0, B1, SIM): every one of those lists is what it was
 *     before, to the row: the row that says what the thing is leads the first four. Only “set phase”, which scattered letters find, leads with the command
 *     that starts a phase or adds the first ones: it can run.
 */
const THE_FIELDS_OWN_NAMES_LEAD = 'on a drawing with phases, with a shape selected, the name of a field of phases leads with its command'
const WHERE_THE_FIELDS_CANNOT_BE_SET = 'where the commands of a shape’s phases cannot run the list is what it was'
const FOUND_BY_LETTERS_ONE_THAT_CAN_RUN_LEADS = 'where only scattered letters found the rows, one that can run stands above those that cannot'
const THE_FIELDS_OF_A_SHAPES_PHASES: FirstRows[] = [
  { typed: 'comes in with', state: 'PH1', first: ['phase.comesIn', 'whatIs.open'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'comes in with', state: 'PH_SIM1', first: ['phase.comesIn', 'whatIs.open'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'come in', state: 'PH1', first: ['phase.comesIn', 'whatIs.open'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'come in', state: 'PH_SIM1', first: ['phase.comesIn', 'whatIs.open'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'comes in', state: 'PH1', first: ['phase.comesIn', 'whatIs.open'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'comes in', state: 'PH_SIM1', first: ['phase.comesIn', 'whatIs.open'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'come in with', state: 'PH1', first: ['phase.comesIn', 'whatIs.open'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'come in with', state: 'PH_SIM1', first: ['phase.comesIn', 'whatIs.open'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'gone from', state: 'PH1', first: ['phase.leaves', 'phase.always'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'gone from', state: 'PH_SIM1', first: ['phase.leaves', 'phase.always'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'gone', state: 'PH1', first: ['phase.leaves', 'phase.always'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'gone', state: 'PH_SIM1', first: ['phase.leaves', 'phase.always'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'set phase', state: 'PH1', first: ['phase.comesIn', 'phase.always'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'set phase', state: 'PH_SIM1', first: ['phase.comesIn', 'phase.always'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'shape phase', state: 'PH1', first: ['phase.comesIn', 'phase.leaves'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'shape phase', state: 'PH_SIM1', first: ['phase.comesIn', 'phase.leaves'], rule: THE_FIELDS_OWN_NAMES_LEAD },
  { typed: 'come in', state: 'PH0', first: ['whatIs.open', c('tool-call')], greyed: ['whatIs.open'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'come in', state: 'B0', first: ['whatIs.open', c('tool-call')], greyed: ['whatIs.open'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'come in', state: 'B1', first: ['whatIs.open', c('tool-call')], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'come in', state: 'SIM', first: ['whatIs.open', c('tool-call')], greyed: ['whatIs.open'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'comes in', state: 'PH0', first: ['whatIs.open', c('tool-call')], greyed: ['whatIs.open'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'comes in with', state: 'PH0', first: ['whatIs.open', 'phase.comesIn'], greyed: ['whatIs.open', 'phase.comesIn'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'come in with', state: 'B0', first: ['whatIs.open', c('tool-call')], greyed: ['whatIs.open'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'gone from', state: 'PH0', first: ['phase.leaves', 'phase.always'], greyed: ['phase.leaves', 'phase.always'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'gone from', state: 'B0', first: ['phase.leaves', 'phase.always'], greyed: ['phase.leaves', 'phase.always'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'gone', state: 'B0', first: ['phase.leaves', 'phase.always'], greyed: ['phase.leaves', 'phase.always'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'set phase', state: 'PH0', first: ['phase.start', 'phase.everything'], listed: ['phase.always'], rule: FOUND_BY_LETTERS_ONE_THAT_CAN_RUN_LEADS },
  { typed: 'set phase', state: 'B0', first: ['phase.start'], rule: FOUND_BY_LETTERS_ONE_THAT_CAN_RUN_LEADS },
  { typed: 'set phase', state: 'B1', first: ['phase.start'], rule: FOUND_BY_LETTERS_ONE_THAT_CAN_RUN_LEADS },
  { typed: 'shape phase', state: 'PH0', first: ['phase.comesIn', 'phase.leaves'], greyed: ['phase.comesIn', 'phase.leaves'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
  { typed: 'shape phase', state: 'B0', first: ['phase.comesIn', 'phase.leaves'], greyed: ['phase.comesIn', 'phase.leaves'], rule: WHERE_THE_FIELDS_CANNOT_BE_SET },
]

/**
 * THE PHASES' WINDOW: TWO commands, each able to run in its own state: `phase.window` shows
 * the window and can run on a drawing with phases while it is NOT in sight (from another view it goes to the view first); `phase.windowHide` hides it and can run
 * while it is. Each has its own verbs among its keywords ("show", "open"; "hide", "close") and they share the nouns alone. The one that cannot run stands behind
 * everything (their family in ./stepsAside.ts); the pairs ask which can run.
 *   THE WINDOW AWAY (PHW_AWAY):
 *     “show phases”, “open phases”, “phases window”, “show phases window”   lead with the command that shows it.
 *     “hide phases”          leads with the row that led before the two came and can run; the command that hides, greyed, stands behind it. No word of hiding
 *                            finds the command that shows.
 *     “hide phases window”   finds the command that hides alone: greyed, it says the window is not in sight, and Enter does nothing.
 *   THE WINDOW IN SIGHT (PHW_IN, and in Build on a drawing with phases: PH0):
 *     “show phases”          leads with the row that shows every phase together, as before the window came; “open phases” with the row that goes to the view.
 *     “show pha”             on the way to it: the row that led before. No word of showing finds the command that hides (its keywords and its second line say none).
 *     “show phases window”   the row that led before the window came (the one that puts the keyboard on the window); the command that shows, greyed, after it
 *                            says the window is in sight already. The list is those two.
 *     “hide phases”, “hide phases window”, “phases window”   lead with the command that hides it.
 *   IN EVERY STATE “window” leads with the row that puts a window back, the command that can run right under it; “show all phases” and “phases” are what they were.
 *     “back as before” (the command that shows says "bring back"; the phases say "as" and "before") stays with the row that led it before the two came.
 *   ON A DRAWING WITH NO PHASES (B0, SIM) neither can run and both stand last: each phrase leads where it led before the two came; “hide phases” alone leads with
 *     the greyed command that hides, which says why: it is the only row that says those words (what led before was found by scattered letters).
 *     “show the pha”, on the way to “show the phases”, leads with the greyed command that shows, as it did when the window was one command: every row found
 *     there stands behind, and a greyed row gives its place only to words typed whole (`takesThePlace` of ./order.ts).
 */
const THE_COMMAND_THAT_CAN_RUN_LEADS = 'of the two commands of the phases’ window the one that can run leads the words of the window; the other stands behind'
const NO_OTHER_PHRASE_LOSES_ITS_ROW = 'no phrase that led before the commands of the phases’ window came loses its row'
const THE_ONE_THAT_CANNOT_RUN_STANDS_BEHIND = 'the command of the phases’ window that cannot run stands behind every row that can: it leads only where nothing else is found'
const WITHOUT_PHASES_NEITHER_LEADS = 'with no phases neither command of the phases’ window can run: both stand behind, and what led before they came leads'
const THE_PHASES_WINDOW: FirstRows[] = [
  { typed: 'show phases', state: 'PHW_AWAY', first: ['phase.window', 'phase.everything'], rule: THE_COMMAND_THAT_CAN_RUN_LEADS },
  { typed: 'show phases', state: 'PHW_IN', first: ['phase.everything', 'phase.start'], listed: ['phase.window'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'phases window', state: 'PHW_AWAY', first: ['phase.window'], listed: ['phase.windowHide'], rule: THE_COMMAND_THAT_CAN_RUN_LEADS },
  { typed: 'phases window', state: 'PHW_IN', first: ['phase.windowHide'], listed: ['phase.window'], rule: THE_COMMAND_THAT_CAN_RUN_LEADS },
  { typed: 'hide phases', state: 'PHW_AWAY', first: ['factory.present', 'phase.windowHide'], greyed: ['phase.windowHide'], whole: true, rule: THE_ONE_THAT_CANNOT_RUN_STANDS_BEHIND },
  { typed: 'hide phases', state: 'PHW_IN', first: ['phase.windowHide', 'factory.present'], whole: true, rule: THE_COMMAND_THAT_CAN_RUN_LEADS },
  { typed: 'show phases window', state: 'PHW_AWAY', first: ['phase.window', 'phase.start'], whole: true, rule: THE_COMMAND_THAT_CAN_RUN_LEADS },
  { typed: 'show phases window', state: 'PHW_IN', first: ['phase.start', 'phase.window'], greyed: ['phase.window'], whole: true, rule: THE_ONE_THAT_CANNOT_RUN_STANDS_BEHIND },
  { typed: 'hide phases window', state: 'PHW_AWAY', first: ['phase.windowHide'], greyed: ['phase.windowHide'], whole: true, rule: THE_ONE_THAT_CANNOT_RUN_STANDS_BEHIND },
  { typed: 'hide phases window', state: 'PHW_IN', first: ['phase.windowHide'], whole: true, rule: THE_COMMAND_THAT_CAN_RUN_LEADS },
  { typed: 'open phases', state: 'PHW_AWAY', first: ['phase.window', 'factory.view.phases'], rule: THE_COMMAND_THAT_CAN_RUN_LEADS },
  { typed: 'open phases', state: 'PHW_IN', first: ['factory.view.phases', 'phase.start'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'show all phases', state: 'PHW_AWAY', first: ['phase.everything'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'show all phases', state: 'PHW_IN', first: ['phase.everything'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'phases', state: 'PHW_AWAY', first: ['factory.view.phases', 'phase.start'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'phases', state: 'PHW_IN', first: ['factory.view.phases', 'phase.start'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'window', state: 'PHW_AWAY', first: ['view.windowBack', 'phase.window'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'window', state: 'PHW_IN', first: ['view.windowBack', 'phase.windowHide'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'back as before', state: 'PHW_AWAY', first: ['factory.waits.previous', 'phase.window'], greyed: ['factory.waits.previous'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'window', state: 'B0', first: ['view.windowBack', 'focus.next'], listed: ['phase.window', 'phase.windowHide'], rule: WITHOUT_PHASES_NEITHER_LEADS },
  { typed: 'show phases', state: 'PH0', first: ['phase.everything', 'phase.start'], listed: ['phase.window'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'show phases', state: 'B0', first: ['phase.everything', 'phase.start'], greyed: ['phase.everything'], listed: ['phase.window'], rule: WITHOUT_PHASES_NEITHER_LEADS },
  { typed: 'show phases', state: 'SIM', first: ['phase.everything', 'phase.start'], greyed: ['phase.everything'], listed: ['phase.window'], rule: WITHOUT_PHASES_NEITHER_LEADS },
  { typed: 'open phases', state: 'PH0', first: ['factory.view.phases', 'phase.start'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  { typed: 'open phases', state: 'B0', first: ['factory.view.phases'], listed: ['phase.window'], rule: WITHOUT_PHASES_NEITHER_LEADS },
  { typed: 'phases window', state: 'B0', first: ['phase.start'], listed: ['phase.window', 'phase.windowHide'], rule: WITHOUT_PHASES_NEITHER_LEADS },
  { typed: 'show phases window', state: 'B0', first: ['phase.start', 'phase.window'], greyed: ['phase.window'], whole: true, rule: WITHOUT_PHASES_NEITHER_LEADS },
  { typed: 'show pha', state: 'PHW_IN', first: ['factory.present', 'phase.everything'], listed: ['phase.window'], rule: NO_OTHER_PHRASE_LOSES_ITS_ROW },
  // The one phrase a drawing with no phases gives to one of the two: the command that hides is the only row that says its words, and, greyed, says why it waits.
  { typed: 'hide phases', state: 'B0', first: ['phase.windowHide'], greyed: ['phase.windowHide'], whole: true, rule: THE_ONE_THAT_CANNOT_RUN_STANDS_BEHIND },
]

/**
 * THE PHASES' WINDOW IS MOVED BY KEYS AND SENT HOME: two commands more. `phase.windowMove` can run
 * on every drawing with phases; `phase.windowHome` while the window is moved. Beside their verbs they say everyday words ("window", "bar", "arrow keys", "first",
 * "top", "place", "reset"): THEY STAND BEHIND until one of their own verbs is typed whole ("move", "drag", "carry", "grip", "home"), and one that cannot run stands
 * behind whatever is typed (their family in ./stepsAside.ts).
 *   WITH PHASES: “move phases”, “move window”   lead with the command that moves it.   “phases window home”   finds the way home alone: greyed while the window stands
 *     in its place, it says so.   “arrow”, “window bar”   lead with what they led with; “window” and “phases window” are the rows of THE_PHASES_WINDOW.
 *   WITH NO PHASES neither can run: “move window” is the row it was, and so are “window” and “phases window” (rows of THE_PHASES_WINDOW).
 */
const THE_WINDOWS_OWN_VERB_LEADS = 'the commands that move the phases’ window and send it home lead once one of their own verbs is typed whole, while they can run'
const THE_WINDOWS_MOVE_STANDS_BEHIND = 'the commands that move the phases’ window and send it home stand behind until one of their own verbs is typed, and while they cannot run'
const THE_PHASES_WINDOWS_MOVE: FirstRows[] = [
  { typed: 'move phases', state: 'PHW_IN', first: ['phase.windowMove'], rule: THE_WINDOWS_OWN_VERB_LEADS },
  { typed: 'move phases', state: 'PHW_AWAY', first: ['phase.windowMove'], rule: THE_WINDOWS_OWN_VERB_LEADS },
  { typed: 'move window', state: 'PHW_IN', first: ['phase.windowMove', 'focus.next'], rule: THE_WINDOWS_OWN_VERB_LEADS },
  { typed: 'phases window home', state: 'PHW_IN', first: ['phase.windowHome'], greyed: ['phase.windowHome'], whole: true, rule: THE_WINDOWS_MOVE_STANDS_BEHIND },
  { typed: 'arrow', state: 'PHW_IN', first: ['tool.connect'], listed: ['phase.windowMove'], rule: THE_WINDOWS_MOVE_STANDS_BEHIND },
  { typed: 'window bar', state: 'PHW_IN', first: ['focus.next', 'phase.windowHide'], listed: ['phase.windowMove'], rule: THE_WINDOWS_MOVE_STANDS_BEHIND },
  { typed: 'move window', state: 'B0', first: ['focus.next', 'focus.previous'], listed: ['phase.windowMove'], rule: THE_WINDOWS_MOVE_STANDS_BEHIND },
]

/**
 * WHAT STAYS OF THE PHASES' WINDOW GOES ONE CORNER ON: one command more, `phase.chipCorner`, which can run while the window is away. Its title names what
 * stays by the words on it, "Show phases", beside "put", "in" and "next": IT STANDS BEHIND until its own word "corner" is typed whole, and behind whatever
 * is typed while it cannot run (its family in ./stepsAside.ts).
 *   THE WINDOW AWAY: “corner”, “next corner”   lead with it.   “show phases”, “put in”, “next”   lead with what they led with (“show phases” is a row of THE_PHASES_WINDOW).
 *   THE WINDOW IN SIGHT: “next corner”   finds it alone and greyed: Enter does nothing.
 */
const THE_CHIPS_OWN_WORD_LEADS = 'the command that puts “Show phases” in the next corner leads once "corner" is typed whole, while it can run'
const THE_CHIPS_CORNER_STANDS_BEHIND = 'the command that puts “Show phases” in the next corner stands behind until "corner" is typed, and while it cannot run'
const THE_CHIPS_CORNER: FirstRows[] = [
  { typed: 'corner', state: 'PHW_AWAY', first: ['phase.chipCorner'], rule: THE_CHIPS_OWN_WORD_LEADS },
  { typed: 'next corner', state: 'PHW_AWAY', first: ['phase.chipCorner'], rule: THE_CHIPS_OWN_WORD_LEADS },
  { typed: 'next corner', state: 'PHW_IN', first: ['phase.chipCorner'], greyed: ['phase.chipCorner'], rule: THE_CHIPS_CORNER_STANDS_BEHIND },
  { typed: 'next corner', state: 'PH0', first: ['phase.chipCorner', 'style.zoneDash'], greyed: ['phase.chipCorner', 'style.zoneDash'], rule: 'the dashes of a zone step aside for the words of the command that puts “Show phases” in the next corner' },
  { typed: 'put in', state: 'PHW_AWAY', first: ['shape.putIn'], greyed: ['shape.putIn'], listed: ['phase.chipCorner'], rule: THE_CHIPS_CORNER_STANDS_BEHIND },
  { typed: 'next', state: 'PHW_AWAY', first: ['run.stepForward'], listed: ['phase.chipCorner'], rule: THE_CHIPS_CORNER_STANDS_BEHIND },
]

/**
 * Talking to the agent (`voice.listen`, on a plain diagram as in AI factory). “microphone” leads with it (nothing was found).
 * “dictate”, “speak”, “speech”, “say”, “hands free” and its title lead with it WHILE IT CAN RUN (a pair of ./stepsAside.ts held off by its own command;
 * ./order.test.ts holds that half); in these states no microphone is at hand, it is greyed, and the row that led leads, the command right under it.
 * “talk” is the shape that led, whether or not it can run; “stop” and “agent” are what they were. Under “speech” stands
 * the command that says how the app hears, found by its own keyword. Basic (the state BASIC) is as AI factory, typing for typing.
 */
const THE_VOICES_OWN_WORD = 'the word of the microphone, for which nothing else is found, leads with the command that talks to the agent'
const UNDER_WHAT_LED_FOR_THE_VOICE = 'steps aside for the row under it while it cannot run: what led before the command that talks to the agent came leads'
const TALKING_TO_THE_AGENT: FirstRows[] = [
  { typed: 'microphone', state: 'B0', first: ['voice.listen'], greyed: ['voice.listen'], rule: THE_VOICES_OWN_WORD },
  { typed: 'microphone', state: 'SIM', first: ['voice.listen'], greyed: ['voice.listen'], rule: THE_VOICES_OWN_WORD },
  { typed: 'talk', state: 'B0', first: [c('slack'), 'voice.listen'], greyed: ['voice.listen'], rule: 'steps aside for the row under it, up to “talk”: the shape that led leads' },
  { typed: 'talk', state: 'SIM', first: [c('slack'), 'voice.listen'], greyed: ['voice.listen'], rule: 'steps aside for the row under it, up to “talk”: the shape that led leads' },
  { typed: 'talk', state: 'BASIC', first: [c('slack'), 'voice.listen'], greyed: ['voice.listen'], rule: 'steps aside for the row under it, up to “talk”: the shape that led leads' },
  { typed: 'dictate', state: 'B0', first: ['help.singleKeys', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_VOICE },
  { typed: 'speak', state: 'B0', first: [c('aws-aurora'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_VOICE },
  { typed: 'speech', state: 'B0', first: ['voice.hearing', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_VOICE },
  { typed: 'talk to the agent', state: 'B0', first: ['agent.chat', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_VOICE },
  { typed: 'talk to the agent', state: 'SIM', first: ['agent.chat', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_VOICE },
  { typed: 'stop', state: 'B0', first: ['agent.stop'], greyed: ['agent.stop'], rule: AS_IT_WAS },
  { typed: 'dictate', state: 'BASIC', first: ['help.singleKeys', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_VOICE },
  { typed: 'microphone', state: 'BASIC', first: ['voice.listen'], greyed: ['voice.listen'], rule: THE_VOICES_OWN_WORD },
  { typed: 'speak', state: 'BASIC', first: [c('aws-aurora'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_VOICE },
  { typed: 'speech', state: 'BASIC', first: ['voice.hearing', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_VOICE },
  { typed: 'talk to the agent', state: 'BASIC', first: ['agent.chat', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_VOICE },
]

/**
 * The words of hearing, on a plain diagram as in AI factory, but for the three wordings, which are AI factory's alone: in Basic “voice” and “listen”
 * keep the shape that led with no command under it, and “hear” finds the command that says how the app hears alone.
 *   “hearing”, “sound”, “send it”   lead with the command that says how the app hears, by its own keywords (the rows they moved were nobody's phrase).
 *                        PINNED here; no rule of the list is behind them.
 *   “voice”, “listen”    keep the shape of the library that led; “hear” the command that says how the app hears: the microphone's command right under each
 *                        (wordings of ./alsoSaid.ts and a pair of ./stepsAside.ts), greyed where there is no message box to talk into.
 * NOT HERE: “stop listening”, “microphone off”, “mute” (they lead with the microphone's command WHILE IT IS TICKED): the list has no way to ask a
 * wording only while its command is ticked, and asked always they would turn the microphone ON for a person who typed “mute”.
 */
const BY_THE_SEATS_OWN_KEYWORDS = 'the command of the hearing’s set-up leads by its own keywords: pinned'
const UNDER_WHAT_LED_FOR_THE_MICROPHONE = 'steps aside for the row under it: what led before the microphone’s command came leads, the command right under it'
const THE_WORDS_OF_HEARING: FirstRows[] = [
  { typed: 'hearing', state: 'B0', first: ['voice.hearing'], rule: BY_THE_SEATS_OWN_KEYWORDS },
  { typed: 'hearing', state: 'SIM', first: ['voice.hearing'], rule: BY_THE_SEATS_OWN_KEYWORDS },
  { typed: 'sound', state: 'B0', first: ['voice.hearing'], rule: BY_THE_SEATS_OWN_KEYWORDS },
  { typed: 'sound', state: 'SIM', first: ['voice.hearing'], rule: BY_THE_SEATS_OWN_KEYWORDS },
  { typed: 'send it', state: 'B0', first: ['voice.hearing'], rule: BY_THE_SEATS_OWN_KEYWORDS },
  { typed: 'send it', state: 'SIM', first: ['voice.hearing'], rule: BY_THE_SEATS_OWN_KEYWORDS },
  { typed: 'voice', state: 'B0', first: [c('voice'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'voice', state: 'SIM', first: [c('voice'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'voice', state: 'STORY', first: [c('voice'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'voice', state: 'OBSERVE', first: [c('voice'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'voice', state: 'BOTTLENECK', first: [c('voice'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'listen', state: 'B0', first: [c('listener'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'listen', state: 'SIM', first: [c('listener'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'listen', state: 'STORY', first: [c('listener'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'listen', state: 'OBSERVE', first: [c('listener'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'listen', state: 'BOTTLENECK', first: [c('listener'), 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'hear', state: 'B0', first: ['voice.hearing', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'hear', state: 'SIM', first: ['voice.hearing', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'hear', state: 'STORY', first: ['voice.hearing', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'hear', state: 'OBSERVE', first: ['voice.hearing', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'hear', state: 'BOTTLENECK', first: ['voice.hearing', 'voice.listen'], greyed: ['voice.listen'], rule: UNDER_WHAT_LED_FOR_THE_MICROPHONE },
  { typed: 'hearing', state: 'BASIC', first: ['voice.hearing'], rule: BY_THE_SEATS_OWN_KEYWORDS },
  { typed: 'sound', state: 'BASIC', first: ['voice.hearing'], rule: BY_THE_SEATS_OWN_KEYWORDS },
  { typed: 'send it', state: 'BASIC', first: ['voice.hearing'], rule: BY_THE_SEATS_OWN_KEYWORDS },
  { typed: 'hear', state: 'BASIC', first: ['voice.hearing'], rule: BY_THE_SEATS_OWN_KEYWORDS },
  { typed: 'voice', state: 'BASIC', first: [c('voice')], rule: AS_IT_WAS },
  { typed: 'listen', state: 'BASIC', first: [c('listener')], rule: AS_IT_WAS },
]

/**
 * The three ways of asking the microphone to stop (`voice.listen`): wordings that count ONLY WHILE THE
 * COMMAND IS TICKED (`ASKED_WHILE_TICKED` of ./alsoSaid.ts).
 *   the microphone ON (the state MIC)    “stop listening”, “microphone off”, “mute” lead with the command: Enter turns the microphone off.
 *   the microphone OFF                   none of the three finds the command: with a message box to talk into (BOX: the command can run; “microphone” leads with it)
 *                                        and without one (B0: it is greyed) the first two find NOTHING and “mute” what its letters found before the command came
 *                                        (a shape of the library). Enter never turns on what a person asked to turn off.
 *   Basic (BASIC)                        as with the microphone off: the three wordings are AI factory's alone.
 */
const WHILE_THE_MICROPHONE_IS_ON = 'a wording that counts while its command is ticked leads with the command that turns the microphone off'
const NOTHING_TURNS_THE_MICROPHONE_ON = 'a wording that counts only while its command is ticked finds nothing of it while the microphone is off'
const STOPPING_THE_MICROPHONE: FirstRows[] = [
  { typed: 'stop listening', state: 'MIC', first: ['voice.listen'], rule: WHILE_THE_MICROPHONE_IS_ON },
  { typed: 'microphone off', state: 'MIC', first: ['voice.listen'], rule: WHILE_THE_MICROPHONE_IS_ON },
  { typed: 'mute', state: 'MIC', first: ['voice.listen'], rule: WHILE_THE_MICROPHONE_IS_ON },
  { typed: 'stop listening', state: 'BOX', first: [], whole: true, rule: NOTHING_TURNS_THE_MICROPHONE_ON },
  { typed: 'stop listening', state: 'B0', first: [], whole: true, rule: NOTHING_TURNS_THE_MICROPHONE_ON },
  { typed: 'microphone off', state: 'BOX', first: [], whole: true, rule: NOTHING_TURNS_THE_MICROPHONE_ON },
  { typed: 'microphone off', state: 'B0', first: [], whole: true, rule: NOTHING_TURNS_THE_MICROPHONE_ON },
  { typed: 'mute', state: 'BOX', first: [c('computer')], rule: NOTHING_TURNS_THE_MICROPHONE_ON },
  { typed: 'mute', state: 'B0', first: [c('computer')], rule: NOTHING_TURNS_THE_MICROPHONE_ON },
  { typed: 'microphone', state: 'BOX', first: ['voice.listen'], rule: NOTHING_TURNS_THE_MICROPHONE_ON },
  { typed: 'stop listening', state: 'BASIC', first: [], whole: true, rule: NOTHING_TURNS_THE_MICROPHONE_ON },
  { typed: 'microphone off', state: 'BASIC', first: [], whole: true, rule: NOTHING_TURNS_THE_MICROPHONE_ON },
  { typed: 'mute', state: 'BASIC', first: [c('computer')], rule: NOTHING_TURNS_THE_MICROPHONE_ON },
]

/**
 * Going to a shape outside a diagram (`diagram.goOutside`): ONLY THE STEPPING ASIDE: the rows it leads with are not in this block.
 * “go to a shape” is the row that goes to a thing by its name, “outsid” the row that steps out of a piece of work, “go out” the
 * row that goes up to the first diagram: the command right under each (a pair of ./stepsAside.ts, in Basic too). “leads to” is what it was (its row
 * stands in the table already).
 */
const UNDER_WHAT_LED_FOR_GOING_OUTSIDE = 'steps aside for the row under it: what led before the command that goes outside a diagram came leads, in Basic too'
const GOING_OUTSIDE_A_DIAGRAM: FirstRows[] = [
  { typed: 'go to a shape', state: 'B0', first: ['select.byName', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: UNDER_WHAT_LED_FOR_GOING_OUTSIDE },
  { typed: 'go to a shape', state: 'B1', first: ['select.byName', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: UNDER_WHAT_LED_FOR_GOING_OUTSIDE },
  { typed: 'outsid', state: 'B0', first: [c('external'), 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: UNDER_WHAT_LED_FOR_GOING_OUTSIDE },
  { typed: 'outsid', state: 'BASIC', first: [c('external'), 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: UNDER_WHAT_LED_FOR_GOING_OUTSIDE },
  { typed: 'go out', state: 'B0', first: ['diagram.root', 'diagram.goOutside'], greyed: ['diagram.root', 'diagram.goOutside'], rule: UNDER_WHAT_LED_FOR_GOING_OUTSIDE },
]

/**
 * The words of the way out of a diagram (`diagram.goOutside`), in the states a person meets
 * and INSIDE A DIAGRAM THAT HAS A WAY OUT (the states IN_WAY and IN_WAY_BASIC: the only ones in which the command can run).
 *   “outside”            leads with it where it can run (a pair of ./stepsAside.ts); elsewhere the row that says how an agent of a person's own reaches the app leads,
 *                        as that seat's block pins it in B0 and in Basic (AN_AGENT_OF_YOUR_OWN: not said again here).
 *   “go outside”, “outside shape”   lead with it (nothing else says the words).
 *   “go to a shape”      keeps the row that goes to a thing by its name; in Basic, which has not got that row, the command leads where it can run (the greyed
 *                        shape under it): a row that cannot run is not kept above one that can.
 *   “exit”               keeps the row of the whole screen; “leave the diagram” the row that goes up one diagram; “leave” the row that led it in each view: the
 *                        command right under each (wordings of ./alsoSaid.ts, in Basic too), and first only where that row is greyed and the command can run.
 */
const WHERE_A_WAY_LEADS_OUT = 'the way out of a diagram leads its own word where it can run, and stands under the row that led the words it is also asked by'
const THE_WAY_OUT_OF_A_DIAGRAM: FirstRows[] = [
  { typed: 'outside', state: 'SIM', first: ['agent.connect', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'outside', state: 'IN', first: ['agent.connect', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'outside', state: 'IN_WAY', first: ['diagram.goOutside', 'agent.connect'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'outside', state: 'IN_WAY_BASIC', first: ['diagram.goOutside', 'agent.connect'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'go outside', state: 'B0', first: ['diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'go outside', state: 'IN_WAY', first: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'go outside', state: 'IN_WAY_BASIC', first: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'outside shape', state: 'B0', first: ['diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'outside shape', state: 'IN_WAY', first: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'outside shape', state: 'IN_WAY_BASIC', first: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'go to a shape', state: 'IN_WAY', first: ['select.byName', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'go to a shape', state: 'IN_WAY_BASIC', first: ['select.byName', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'outsid', state: 'IN_WAY_BASIC', first: ['diagram.close', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'go out', state: 'IN_WAY', first: ['diagram.root', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'go out', state: 'IN_WAY_BASIC', first: ['diagram.root', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'exit', state: 'B0', first: ['view.fullScreen', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'exit', state: 'SIM', first: ['view.fullScreen', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'exit', state: 'STORY', first: ['view.fullScreen', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'exit', state: 'OBSERVE', first: ['view.fullScreen', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'exit', state: 'BOTTLENECK', first: ['view.fullScreen', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'exit', state: 'BASIC', first: ['view.fullScreen', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'exit', state: 'IN_WAY', first: ['view.fullScreen', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'exit', state: 'IN_WAY_BASIC', first: ['view.fullScreen', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave the diagram', state: 'B0', first: ['diagram.close', 'diagram.goOutside'], greyed: ['diagram.close', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave the diagram', state: 'SIM', first: ['diagram.close', 'diagram.goOutside'], greyed: ['diagram.close', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave the diagram', state: 'STORY', first: ['diagram.close', 'diagram.goOutside'], greyed: ['diagram.close', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave the diagram', state: 'OBSERVE', first: ['diagram.close', 'diagram.goOutside'], greyed: ['diagram.close', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave the diagram', state: 'BOTTLENECK', first: ['diagram.close', 'diagram.goOutside'], greyed: ['diagram.close', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave the diagram', state: 'BASIC', first: ['diagram.close', 'diagram.goOutside'], greyed: ['diagram.close', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave the diagram', state: 'IN_WAY', first: ['diagram.close', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave the diagram', state: 'IN_WAY_BASIC', first: ['diagram.close', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave', state: 'B0', first: ['build.leaveOut', 'diagram.goOutside'], greyed: ['build.leaveOut', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave', state: 'SIM', first: ['factory.lens.record', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave', state: 'STORY', first: ['factory.lens.record', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave', state: 'OBSERVE', first: ['factory.lens.record', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave', state: 'BOTTLENECK', first: ['factory.lens.record', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave', state: 'BASIC', first: ['edit.mark', 'diagram.goOutside'], greyed: ['edit.mark', 'diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave', state: 'B1', first: ['build.leaveOut', 'diagram.goOutside'], greyed: ['diagram.goOutside'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave', state: 'IN_WAY', first: ['diagram.goOutside', 'build.leaveOut'], greyed: ['build.leaveOut'], rule: WHERE_A_WAY_LEADS_OUT },
  { typed: 'leave', state: 'IN_WAY_BASIC', first: ['diagram.goOutside', 'edit.mark'], greyed: ['edit.mark'], rule: WHERE_A_WAY_LEADS_OUT },
]

/*
 * THE WATCH WINDOW'S TWO COMMANDS: “Watch this stop” can run while a run stands at a stop,
 * “Put the watch window away” while the window is in sight. The table has no state with a run at a stop, so here both are greyed, and a greyed one of the two
 * stands behind whatever is typed (their family of ./stepsAside.ts): “watch” leads with what it led with before they came, the two are in the list, last;
 * the words that find nothing else lead with the two, greyed, each saying why. That “watch” leads with the one that can run at a stop is held where a run
 * stands at one: src/ui/runWatch/commands.test.ts and e2e/run-watch-window.spec.ts.
 */
const THE_WATCH_WINDOW_WAITS_FOR_A_STOP = 'the watch window’s two stand behind while they cannot run: “watch” leads with what it led with, and words that find nothing else lead with the two, greyed'
const WATCH_WINDOW_STATES = ['B0', 'OBSERVE', 'BASIC'] as const
/** Words that find the two alone, both greyed, in the order their names put them. */
const theTwoAlone = (typed: string, first: readonly string[]): FirstRows[] => inStates(WATCH_WINDOW_STATES, typed, first, THE_WATCH_WINDOW_WAITS_FOR_A_STOP, { greyed: first, whole: true })
const THE_WATCH_WINDOW: FirstRows[] = [
  ...inStates(['B0', 'OBSERVE'], 'watch', ['insert.concept.watchdog', 'agent.liveEvents', 'factory.stream'], THE_WATCH_WINDOW_WAITS_FOR_A_STOP, { listed: ['debug.watch', 'debug.watchAway'] }),
  { typed: 'watch', state: 'BASIC', first: ['insert.concept.watchdog', 'agent.liveEvents'], listed: ['debug.watch', 'debug.watchAway'], rule: THE_WATCH_WINDOW_WAITS_FOR_A_STOP },
  ...theTwoAlone('watch window', ['debug.watchAway', 'debug.watch']),
  ...theTwoAlone('watch values', ['debug.watch', 'debug.watchAway']),
  ...theTwoAlone('debug window', ['debug.watchAway', 'debug.watch']),
]

/*
 * A DEBUGGER'S WORDS (`A_DEBUGGERS_WORDS` of ./alsoSaid.ts): each wording typed whole leads with the first command of its row that can run and
 * takes nothing away, and never with a clear nobody asked for. Where a run stands at a stop (STOP) that is the watch window; with the window in sight (STOP_SEEN)
 * or the run playing (PLAYS) the way on to the next breakpoint; on a shape that has a breakpoint (SET) the thing's name leads with the way on and its clear stands
 * right under it. With nothing to debug (B0) the rows stand greyed as their names put them, and what led “inspect” and “state” leads them still. In Build “step” is
 * the shape; in every other view “Next step”. In Basic the table is not read: there the rule for a command that takes something away keeps the clears from leading.
 */
const THE_WINDOWS_TWO = ['debug.watch', 'debug.watchAway'] as const
const THE_BREAKPOINTS_THREE = ['debug.breakpoint', 'debug.toBreakpoint', 'debug.breakpoints.clearAll'] as const
/** A debugger's three steps where their own commands cannot run (no run was played yet): the one step leads each, as before they were commands. */
const STEPPINGS = { 'step over': 'run.stepForward', 'step into': 'run.stepForward', 'step out': 'run.stepForward' } as const
/** The views a run is watched in: there a debugger's steps lead with their own commands (src/ui/runDebug/commands.ts). */
const STEPPING_VIEWS = ['SIM', 'STORY', 'OBSERVE'] as const
const UNDER_WHAT_LEADS = 'the stepping card is listed for a debugger’s word, under what leads'
const THE_DEBUGGERS_WORDS: FirstRows[] = [
  // AT A STOP, THE WATCH WINDOW AWAY: “debug” and Enter bring the window; the breakpoint stands.
  ...['debug', 'debugger'].map((typed): FirstRows => ({ typed, state: 'STOP', first: ['debug.watch', 'debug.toBreakpoint', 'debug.breakpoints.clearAll', 'debug.breakpoint'], rule: A_DEBUGGERS_WORD })),
  { typed: 'debugging', state: 'STOP', first: ['debug.watch', 'debug.toBreakpoint'], whole: true, rule: A_DEBUGGERS_WORD },
  // A debugger's steps at a stop are their own commands. On the main diagram there is nothing to step out of: “step out” is “Next step” still, and Step out stands greyed under it.
  ...each('STOP', A_DEBUGGERS_WORD, { inspect: 'debug.watch', state: 'debug.watch', step: 'run.stepForward', 'step over': 'debug.over', 'step into': 'debug.into', 'step out': 'run.stepForward' }),
  ...['variables', 'locals'].map((typed): FirstRows => ({ typed, state: 'STOP', first: THE_WINDOWS_TWO, greyed: ['debug.watchAway'], whole: true, rule: A_DEBUGGERS_WORD })),
  ...['breakpoint', 'break'].map((typed): FirstRows => ({ typed, state: 'STOP', first: ['debug.toBreakpoint', 'debug.breakpoint', 'debug.breakpoints.clearAll'], rule: A_DEBUGGERS_WORD })),
  { typed: 'breakpoints', state: 'STOP', first: ['debug.toBreakpoint', 'debug.breakpoints.clearAll'], whole: true, rule: A_DEBUGGERS_WORD },
  ...['stop here', 'break here'].map((typed): FirstRows => ({ typed, state: 'STOP', first: ['debug.watch', 'debug.breakpoint'], whole: true, rule: A_DEBUGGERS_WORD })),
  { typed: 'pause here', state: 'STOP', first: ['debug.watch', 'debug.breakpoint'], rule: A_DEBUGGERS_WORD },
  // What the commands say themselves leads as it led: no row of the table.
  { typed: 'watch', state: 'STOP', first: ['debug.watch', 'insert.concept.watchdog'], rule: AS_IT_WAS },
  { typed: 'values', state: 'STOP', first: THE_WINDOWS_TWO, greyed: ['debug.watchAway'], whole: true, rule: AS_IT_WAS },
  { typed: 'continue', state: 'STOP', first: ['debug.toBreakpoint'], rule: AS_IT_WAS },
  ...['jump t', 'jump to'].flatMap((typed) => inStates(['SET', 'STOP'], typed, ['select.byName', 'debug.toBreakpoint'], 'steps aside while the other can run, from “jump t” up to “jump to”')),
  // “leap” is the command's own word and finds nothing else; “next” steps the run on and lists the jump under it.
  { typed: 'leap', state: 'STOP', first: ['debug.toBreakpoint'], whole: true, rule: ITS_OWN_WORD },
  { typed: 'next', state: 'STOP', first: ['run.stepForward'], listed: ['debug.toBreakpoint'], rule: AS_IT_WAS },
  ...inStates(['B0', 'BASIC'], 'leap', ['debug.toBreakpoint'], A_GREYED_ROW_STAYS, { greyed: ['debug.toBreakpoint'], whole: true }),
  // THE WINDOW IN SIGHT: Enter goes on to the next breakpoint; the window's nouns are its switch, as “watch” is, and put it away.
  { typed: 'debug', state: 'STOP_SEEN', first: ['debug.toBreakpoint', 'debug.breakpoints.clearAll', 'debug.breakpoint'], listed: THE_WINDOWS_TWO, rule: A_DEBUGGERS_WORD },
  ...['variables', 'locals', 'values'].map((typed): FirstRows => ({ typed, state: 'STOP_SEEN', first: ['debug.watchAway', 'debug.watch'], greyed: ['debug.watch'], whole: true, rule: typed === 'values' ? AS_IT_WAS : A_DEBUGGERS_WORD })),
  { typed: 'inspect', state: 'STOP_SEEN', first: ['view.panel.inspector'], listed: ['debug.watch'], rule: AS_IT_WAS },
  // A shape is selected at the stop: “Set state…” can run and the word is its own; the shape of that name stands under it, the watch window listed still.
  { typed: 'state', state: 'STOP_SEEN', first: ['shape.setState', 'insert.ellipse'], listed: ['debug.watch'], rule: STATE_IS_ITS_OWN_WORD },
  // THE RUN PLAYS: neither of the window's two can run.
  { typed: 'debug', state: 'PLAYS', first: ['debug.toBreakpoint', 'debug.breakpoints.clearAll', 'debug.breakpoint'], rule: A_DEBUGGERS_WORD },
  { typed: 'variables', state: 'PLAYS', first: THE_WINDOWS_TWO, greyed: THE_WINDOWS_TWO, whole: true, rule: A_DEBUGGERS_WORD },
  // “stop here” on a shape that has a breakpoint never leads with its clear: where the window cannot come its greyed row leads, and Enter does nothing.
  ...inStates(['STOP_SEEN', 'PLAYS', 'SET'], 'stop here', ['debug.watch', 'debug.breakpoint'], TAKING_AWAY_IS_ASKED_FOR, { greyed: ['debug.watch'], whole: true }),
  // A BREAKPOINT ON THE SELECTED SHAPE, NO RUN AT A STOP: the thing's name leads with the way on to the next breakpoint, in Build too.
  ...['breakpoint', 'break'].map((typed): FirstRows => ({ typed, state: 'SET', first: ['debug.toBreakpoint', 'debug.breakpoint', 'debug.breakpoints.clearAll'], rule: A_DEBUGGERS_WORD })),
  { typed: 'breakpoints', state: 'SET', first: ['debug.toBreakpoint', 'debug.breakpoints.clearAll'], whole: true, rule: A_DEBUGGERS_WORD },
  { typed: 'debug', state: 'SET', first: ['debug.toBreakpoint', 'debug.breakpoints.clearAll', 'debug.breakpoint'], rule: A_DEBUGGERS_WORD },
  // NOTHING TO DEBUG: greyed, the rows stand as their names put them and each says why.
  { typed: 'debugger', state: 'B0', first: THE_BREAKPOINTS_THREE, greyed: THE_BREAKPOINTS_THREE, rule: A_DEBUGGERS_WORD },
  { typed: 'breakpoints', state: 'B0', first: THE_BREAKPOINTS_THREE, greyed: THE_BREAKPOINTS_THREE, whole: true, rule: A_DEBUGGERS_WORD },
  { typed: 'debugging', state: 'B0', first: ['debug.breakpoint', 'debug.toBreakpoint', 'debug.watch'], greyed: ['debug.breakpoint', 'debug.toBreakpoint', 'debug.watch'], whole: true, rule: A_DEBUGGERS_WORD },
  ...['variables', 'locals'].map((typed): FirstRows => ({ typed, state: 'B0', first: THE_WINDOWS_TWO, greyed: THE_WINDOWS_TWO, whole: true, rule: A_DEBUGGERS_WORD })),
  { typed: 'inspect', state: 'B0', first: ['view.panel.inspector'], listed: ['debug.watch'], rule: AS_IT_WAS },
  { typed: 'state', state: 'B0', first: ['insert.ellipse', 'shape.setState'], greyed: ['shape.setState'], listed: ['debug.watch'], rule: STATE_IS_ITS_OWN_WORD },
  ...['stop here', 'break here'].map((typed): FirstRows => ({ typed, state: 'B0', first: ['debug.breakpoint', 'debug.watch'], greyed: ['debug.breakpoint', 'debug.watch'], whole: true, rule: A_DEBUGGERS_WORD })),
  { typed: 'pause here', state: 'B0', first: ['debug.breakpoint', 'debug.watch'], greyed: ['debug.breakpoint', 'debug.watch'], rule: A_DEBUGGERS_WORD },
  // With a shape selected the breakpoint's own command can run, and leads.
  ...each('B1', A_DEBUGGERS_WORD, { debug: 'debug.breakpoint', breakpoints: 'debug.breakpoint' }),
  // “step”: the shape of that name while a factory is built, “Next step” in every other view; the three steppings are “Next step” while no run was played.
  { typed: 'step', state: 'B0', first: ['insert.concept.step', 'run.stepForward'], rule: 'the shape while building' },
  ...inStates(OTHER_VIEWS, 'step', ['run.stepForward', 'insert.concept.step'], 'the command in every other view'),
  ...each('B0', A_DEBUGGERS_WORD, STEPPINGS),
  // WHERE A RUN IS WATCHED the three lead with their own commands; “step out” on the main diagram as at a stop. The card and the camera are found by their titles' words.
  ...STEPPING_VIEWS.flatMap((state) => each(state, A_DEBUGGERS_WORD, { 'step over': 'debug.over', 'step into': 'debug.into' })),
  ...inStates(STEPPING_VIEWS, 'step out', ['run.stepForward'], A_DEBUGGERS_WORD, { listed: ['debug.out'] }),
  ...inStates(STEPPING_VIEWS, 'step through', ['debug.card'], AS_IT_WAS),
  ...inStates(STEPPING_VIEWS, 'point of view', ['debug.pov'], AS_IT_WAS),
  // With all the work on the stage a step takes a piece in hand first, so Step back can run; one piece of work stands at its first stop, and the greyed row says so.
  { typed: 'step back', state: 'SIM', first: ['debug.back'], rule: AS_IT_WAS },
  ...inStates(['STORY', 'OBSERVE'], 'step back', ['debug.back'], A_GREYED_ROW_STAYS, { greyed: ['debug.back'] }),
  // “debug” leads with what it led with in every state above; the card that steps a piece of work is listed under it, by its second line.
  { typed: 'debug', state: 'SIM', first: [], listed: ['debug.card'], rule: UNDER_WHAT_LEADS },
  // IN BASIC THE TABLE IS NOT READ: a wording finds what the commands' own words find, and on a shape that has a breakpoint no clear leads.
  { typed: 'debugging', state: 'BASIC', first: [], whole: true, rule: AS_IT_WAS },
  ...each('SET_BASIC', TAKING_AWAY_IS_ASKED_FOR, { debug: 'debug.toBreakpoint', breakpoint: 'debug.toBreakpoint' }, true),
  // “break” there finds a shape too, whose second line begins with the word: it is the first command found that takes nothing away.
  { typed: 'break', state: 'SET_BASIC', first: ['insert.concept.planning', 'debug.breakpoint', 'debug.breakpoints.clearAll'], rule: TAKING_AWAY_IS_ASKED_FOR },
]

/*
 * THE WAY BACK TO CLEARED BREAKPOINTS. “Clear all breakpoints” says how what it took comes back (“… puts them back.”), and while that can be
 * put back (CLEARED) its command is “Put the cleared breakpoints back”. A person who then typed the message's verb met “Put the window back as it opens” first, and
 * Enter took the run off the stage. From “put” on the way back leads wherever that row led, and the row stands right under it (a pair of ./stepsAside.ts); the
 * window's own words lead with the window's row as they did. “put” alone is what it was: “Put in…” steps aside there for the row under it, and a list takes one
 * step. The way back is found by the thing's own name, “all breakpoints”, and stands in the lists of “restore” and “undo” under the greyed rows that lead them.
 * WITH NOTHING TO PUT BACK (STOP: the breakpoint stands) the command is “Clear all breakpoints” and each of these lists is what it was.
 */
const THE_LOOP_STANDS_AMONG_THEM = 'as it was, with the command that puts the loop that runs from one shape out to another and back to its plain shape greyed among the rows that stand behind, by its score'
const THE_WAY_BACK_LEADS = 'steps aside while the other can run, from “put” on'
const THE_WAY_BACK = ['debug.breakpoints.clearAll', 'view.windowBack'] as const
const THE_WAY_BACK_TO_CLEARED_BREAKPOINTS: FirstRows[] = [
  ...['put b', 'put back', 'put it back', 'put the'].map((typed): FirstRows => ({ typed, state: 'CLEARED', first: THE_WAY_BACK, rule: THE_WAY_BACK_LEADS })),
  { typed: 'put', state: 'CLEARED', first: ['view.windowBack', 'shape.putIn'], listed: ['debug.breakpoints.clearAll'], rule: UNDER_WHAT_LED },
  { typed: 'pu', state: 'CLEARED', first: [c('pull-request'), 'shape.putIn'], listed: THE_WAY_BACK, rule: AS_IT_WAS },
  { typed: 'back as', state: 'CLEARED', first: ['view.windowBack'], listed: ['debug.breakpoints.clearAll'], rule: AS_IT_WAS },
  { typed: 'all breakpoints', state: 'CLEARED', first: ['debug.breakpoints.clearAll'], whole: true, rule: 'the command’s own words find it' },
  { typed: 'restore', state: 'CLEARED', first: ['file.reopenPrevious'], greyed: ['file.reopenPrevious'], listed: ['debug.breakpoints.clearAll'], rule: AS_IT_WAS },
  { typed: 'undo', state: 'CLEARED', first: ['edit.undo'], greyed: ['edit.undo'], listed: ['debug.breakpoints.clearAll'], rule: AS_IT_WAS },
  // NOTHING TO PUT BACK: the three wordings list what they listed, row for row, and “put” leads as it led.
  { typed: 'put back', state: 'STOP', first: ['view.windowBack', 'layer.sheetsSeeThrough', 'arrange.lanes.team', 'layer.putAllBack', 'edit.homeLoop.plainShape', 'arrange.lanes.back', 'build.usual'], greyed: ['layer.sheetsSeeThrough', 'layer.putAllBack', 'edit.homeLoop.plainShape', 'arrange.lanes.back', 'build.usual'], whole: true, rule: THE_LOOP_STANDS_AMONG_THEM },
  { typed: 'all breakpoints', state: 'STOP', first: ['debug.breakpoints.clearAll'], whole: true, rule: AS_IT_WAS },
  { typed: 'clear all breakpoints', state: 'STOP', first: ['debug.breakpoints.clearAll'], whole: true, rule: AS_IT_WAS },
  { typed: 'put', state: 'STOP', first: ['view.windowBack', 'shape.putIn'], rule: AS_IT_WAS },
]

/*
 * THE SWITCH TO THE SIMPLE UI, UI-v2: the command that goes there (../shellSwitch.ts) can run while the advanced UI
 * is in use, which every state of the table is. “Simple” is its name, so the word typed whole leads with it; “ui-v2” is among its keywords and in no title. Its twin, the way
 * back, cannot run there: greyed, it stands behind what its two names, “advanced” and “classic”, led with before it came (`STANDS_BEHIND` of ./stepsAside.ts),
 * in both interfaces. That each leads with the way back while UI-v2 is in use is held where it is: ../shellSwitch.test.ts and e2e/lean-switch.spec.ts.
 * Both titles begin with “Change to”: “change” typed whole leads with what it led with before them.
 */
const THE_SIMPLE_UIS_OWN_WORDS = 'the words of the simple UI lead with the command that goes there'
const THE_WAY_BACK_STANDS_BEHIND = 'the way back to the advanced UI stands behind while it cannot run: what led before it leads'
const THE_BUTTONS_WORDS_STAND_UNDER = 'the switch says the words of its button, which begin as the titles that change a shape’s outline do: what led “change to” before leads it, and the switch stands right under it'
const THE_SIMPLE_UI: FirstRows[] = [
  { typed: 'simple', state: 'B0', first: ['view.shell.lean'], rule: THE_SIMPLE_UIS_OWN_WORDS },
  { typed: 'simple ui', state: 'B0', first: ['view.shell.lean'], rule: THE_SIMPLE_UIS_OWN_WORDS },
  { typed: 'ui-v2', state: 'B0', first: ['view.shell.lean'], rule: THE_SIMPLE_UIS_OWN_WORDS },
  ...inStates(['B0', 'BASIC'], 'classic', ['theme.classic', 'factory.interface.basic', 'view.shell.full'], THE_WAY_BACK_STANDS_BEHIND, { greyed: ['view.shell.full'] }),
  ...inStates(['B0', 'BASIC'], 'change to', ['style.shape.box', 'view.shell.lean'], THE_BUTTONS_WORDS_STAND_UNDER, { greyed: ['style.shape.box'] }),
  ...inStates(['B0', 'BASIC'], 'advanced', ['insert.concept.aws-res-shield-aws-shield-advanced', 'view.shell.full'], THE_WAY_BACK_STANDS_BEHIND, { greyed: ['view.shell.full'] }),
]

/*
 * THE SHAPES OF KIRO'S INTERFACES AND OF THE PRODUCTS OF STRANDS (5 December) stand where the words of their names put them, as every other shape does: a word
 * of a shape's name, typed whole, lists the shape on the first screen. “harness”, “shell” and “sdk” lead with the shape of Strands; “box” and “evals” lead with
 * the rows of that very name and the shape of Strands stands right under them; “vscode” with the shape whose name begins with it. “kiro” lists Kiro's
 * shapes together, before the commands of the chat that say the word in their keywords (`AN_AGENT_OF_YOUR_OWN`, above).
 */
const WHERE_ITS_NAME_PUTS_IT = 'a shape stands where the words of its name put it'
const KIRO_AND_STRANDS: FirstRows[] = (['B0', 'BASIC'] as const).flatMap((state): FirstRows[] => [
  { typed: 'harness', state, first: [c('strands-harness'), c('deepseek-harness'), c('strands-harness-sdk')], rule: WHERE_ITS_NAME_PUTS_IT },
  { typed: 'box', state, first: ['insert.box', 'insert.roundedBox', c('strands-box')], rule: WHERE_ITS_NAME_PUTS_IT },
  // The Terminal of the pack "Text blocks", whose hint says the word, stands between the two.
  { typed: 'shell', state, first: [c('strands-shell'), c('text-blocks-terminal'), c('aws-cloudshell')], rule: WHERE_ITS_NAME_PUTS_IT },
  { typed: 'evals', state, first: [c('evals'), c('strands-evals')], rule: WHERE_ITS_NAME_PUTS_IT },
  { typed: 'sdk', state, first: [c('strands-harness-sdk'), c('aws-chime-sdk')], rule: WHERE_ITS_NAME_PUTS_IT },
  { typed: 'vscode', state, first: [c('vscode-copilot'), c('kiro-vscode')], whole: true, rule: WHERE_ITS_NAME_PUTS_IT },
  { typed: 'strands', state, first: ['box', 'labs', 'stash', 'shell', 'evals', 'factory', 'harness', 'decider', 'harness-sdk'].map((product) => c(`strands-${product}`)), rule: WHERE_ITS_NAME_PUTS_IT },
  ...each(state, WHERE_ITS_NAME_PUTS_IT, { crew: c('kiro-crew'), mobile: c('kiro-mobile'), acp: c('kiro-acp') }),
])

/*
 * A PERSON'S PACKS OF ICONS are listed where their own shapes are, by the command “My shapes…”, whose title says neither “pack” nor “icons”: “icons” and
 * “my icons” lead with it, typed whole, in the five views and in Basic (wordings of ./alsoSaid.ts that count in Basic too); “icons” led with the services of AWS.
 * WHAT IS INSTALLED, AND WHERE, is a tab of Settings: “pack”, “packs” and “icon pack” lead with the command that opens it, “Packs…”, and “My shapes…”
 * stands right under it, as the two stand in the registry (“pack” led with the shape “Package”, “icon pack” with a shape theme). On the way to a word (“pac”,
 * “ico”) the first row is what it was: the command is in the list, behind what was found, until “pack” or “packs” is typed whole (./stepsAside.ts).
 * THE TITLE IT HAD, “icon packs”, is found as every earlier title is (../oldTitles.ts) and leads with it as it did, after “/” too.
 */
const THE_PACKS_ARE_WITH_MY_SHAPES = 'also asked: a person’s packs of icons are listed with their own shapes'
const THE_TAB_OF_THE_PACKS_LEADS = 'also asked: the tab of the packs leads, and a person’s own shapes stand right under it'
const BEHIND_UNTIL_A_PACK_IS_TYPED = 'the command of the tab “Packs” stands behind until “pack” or “packs” is typed whole: what led leads'
const THE_TITLE_IT_HAD_LEADS = 'the title that the tab of the packs had leads with it, and a person’s own shapes stand right under it'
const WHERE_PACKS_ARE_ASKED_FOR = ['B0', 'SIM', 'STORY', 'OBSERVE', 'BOTTLENECK', 'BASIC'] as const
const THE_TAB_OF_THE_PACKS = 'settings.iconPacks'
const A_PERSONS_PACKS: FirstRows[] = [
  ...['pack', 'packs', 'icon pack'].flatMap((typed) => inStates(WHERE_PACKS_ARE_ASKED_FOR, typed, [THE_TAB_OF_THE_PACKS, 'insert.myShapes'], THE_TAB_OF_THE_PACKS_LEADS)),
  ...inStates(WHERE_PACKS_ARE_ASKED_FOR, 'icon packs', [THE_TAB_OF_THE_PACKS, 'insert.myShapes'], THE_TITLE_IT_HAD_LEADS),
  ...['icons', 'my icons'].flatMap((typed) => inStates(WHERE_PACKS_ARE_ASKED_FOR, typed, ['insert.myShapes'], THE_PACKS_ARE_WITH_MY_SHAPES)),
  ...inStates(WHERE_PACKS_ARE_ASKED_FOR, 'pac', [c('package')], BEHIND_UNTIL_A_PACK_IS_TYPED, { listed: [THE_TAB_OF_THE_PACKS] }),
  ...inStates(WHERE_PACKS_ARE_ASKED_FOR, 'ico', ['theme.tiles'], BEHIND_UNTIL_A_PACK_IS_TYPED, { listed: [THE_TAB_OF_THE_PACKS] }),
]

/*
 * WHAT A PERSON CAN ADD OF THEIR OWN is said by a command of Help whose title begins with “Extend”: the word typed whole leads with it, in the five views and
 * in Basic, and what was found before it came stands under it as it stood (“Add to selection”, then the two commands of File for extensions). On the way to
 * the word (“ext”, “exte”) and for what a person might call it by (“plugin”, “plug-in”, “add-on”) the first rows are what they were: the command is in the
 * list, behind what was found, until “extend” is typed whole (./stepsAside.ts).
 */
const EXTEND_TYPED_WHOLE_LEADS = '“extend” typed whole leads with the command of Help that says what a person can add; what was found before stands under it'
const BEHIND_UNTIL_EXTEND_IS_TYPED = 'the command of Help that says what a person can add stands behind until “extend” is typed whole: what led leads'
const WHERE_EXTENDING_IS_ASKED_FOR = ['B0', 'SIM', 'STORY', 'OBSERVE', 'BOTTLENECK', 'BASIC'] as const
const THE_GUIDE_TO_EXTENDING = 'help.extend'
const HOW_THE_APP_IS_EXTENDED: FirstRows[] = [
  ...inStates(WHERE_EXTENDING_IS_ASKED_FOR, 'extend', [THE_GUIDE_TO_EXTENDING, 'select.add', 'extend.manage', 'extend.addFile'], EXTEND_TYPED_WHOLE_LEADS, { whole: true }),
  ...inStates(WHERE_EXTENDING_IS_ASKED_FOR, 'ext', ['extend.manage', c('external')], BEHIND_UNTIL_EXTEND_IS_TYPED),
  ...inStates(WHERE_EXTENDING_IS_ASKED_FOR, 'exte', ['extend.manage', c('external')], BEHIND_UNTIL_EXTEND_IS_TYPED, { listed: [THE_GUIDE_TO_EXTENDING] }),
  ...inStates(WHERE_EXTENDING_IS_ASKED_FOR, 'plugin', [c('plugin'), THE_GUIDE_TO_EXTENDING], BEHIND_UNTIL_EXTEND_IS_TYPED, { whole: true }),
  ...['plug-in', 'add-on'].flatMap((typed) => inStates(WHERE_EXTENDING_IS_ASKED_FOR, typed, ['extend.manage', 'extend.addFile', THE_GUIDE_TO_EXTENDING], BEHIND_UNTIL_EXTEND_IS_TYPED, { whole: true })),
]

/*
 * THE FIVE COMMANDS ABOUT THE KEPT COPY OF A LINKED DIAGRAM stand behind until “linked”, their own word, is typed whole (`STANDS_BEHIND` of ./stepsAside.ts).
 * Typed, the check leads and the update stands right under it (their pair): the update changes which copy is kept, and Enter must not take it where the typing
 * did not ask for it. The switch of the check that the app makes by itself stands under that pair, and the command that forgets the copy under the switch: it leads no typing but its own title. With nothing selected the five are greyed, in both interfaces.
 */
const THE_CHECK_BEFORE_THE_UPDATE = 'the check of a linked diagram leads where a typing lists it with the update'
const ABOUT_THE_KEPT_COPY = ['diagram.checkLinked', 'diagram.updateLinked', 'diagram.itselfLinked', 'diagram.forgetLinked', 'diagram.previousLinked']
const THE_KEPT_COPY_OF_A_LINKED_DIAGRAM: FirstRows[] = ['linked', 'linked diagram'].flatMap((typed) =>
  inStates(['B0', 'BASIC'], typed, ABOUT_THE_KEPT_COPY, THE_CHECK_BEFORE_THE_UPDATE, { greyed: ABOUT_THE_KEPT_COPY }),
)

/*
 * “CONNECT THIS SHAPE TO ITSELF” can run with one shape selected. It stands behind until one of its own words is typed whole and, while it cannot
 * run, behind whatever is typed (`STANDS_BEHIND` of ./stepsAside.ts): each of its words leads with what it led with before the command came, and with one
 * shape selected the command stands right under those rows. “recursive” finds the three commands of what a loop says and nothing else: it is their own
 * word too, so with a loop selected the three lead as they did and Enter lays what it laid; with one shape selected they are greyed and the command leads.
 */
const UNDER_WHAT_LED_BEFORE_THE_LOOP = 'the command that connects a shape to itself stands under what led before it came'
const WHAT_A_LOOP_SAYS = ['loop.while', 'loop.recursive', 'loop.none']
const THE_KIND_THAT_RUNS_LEADS = 'with a connector from a shape to itself selected “logic” leads with the kind that a run goes round, the kind that only says so right under it'
const UNDER_THE_SHAPES_OF_THAT_NAME = 'the word that the three gave up still finds them, under the shapes that have it in their names'
const A_SHAPE_CONNECTED_TO_ITSELF: FirstRows[] = [
  // “Add a loop” leads the word where it can run (its rows are under this table): the command that connects a shape to itself stands where it stood, under the three shapes.
  { typed: 'loop', state: 'B1', first: ['insert.homeLoop', c('agent-loop'), c('human-in-the-loop'), c('self-learning-loop'), 'insert.loop'], rule: UNDER_WHAT_LED_BEFORE_THE_LOOP },
  { typed: 'itself', state: 'B1', first: ['factory.lens.unattended', 'insert.loop'], rule: UNDER_WHAT_LED_BEFORE_THE_LOOP },
  { typed: 'again', state: 'B1', first: ['run.again', 'edit.duplicate', 'edit.redo', 'insert.loop'], greyed: ['run.again', 'edit.redo'], rule: UNDER_WHAT_LED_BEFORE_THE_LOOP },
  { typed: 'recursive', state: 'B1', first: ['insert.loop', ...WHAT_A_LOOP_SAYS], greyed: WHAT_A_LOOP_SAYS, whole: true, rule: 'its own word leads with the command where it can run' },
  // With a loop selected the three can run and the command cannot: they lead, as they did.
  { typed: 'recursive', state: 'L1', first: [...WHAT_A_LOOP_SAYS, 'insert.loop'], greyed: ['insert.loop'], whole: true, rule: UNDER_WHAT_LED_BEFORE_THE_LOOP },
  // “logic” with a loop selected: the kind that a run goes round leads, and the kind that only says so stands right under it (their pair of ./stepsAside.ts).
  // The shape Azure Logic Apps, found by the first word of its label, stands under the three wherever “logic” finds them.
  { typed: 'logic', state: 'L1', first: [...WHAT_A_LOOP_SAYS, c('azure-logic-apps')], whole: true, rule: THE_KIND_THAT_RUNS_LEADS },
  // “loop” was the three’s first word: it finds them still, and leads with what has the word in its name.
  { typed: 'loop', state: 'L1', first: [c('agent-loop'), c('human-in-the-loop'), c('self-learning-loop'), ...WHAT_A_LOOP_SAYS], listed: ['insert.loop', 'insert.homeLoop'], rule: UNDER_THE_SHAPES_OF_THAT_NAME },
  // On the way to “loop” the list is what it was. Past “logic” the typing goes on to a title: “logic c” is on its way to “calls itself”.
  { typed: 'loo', state: 'L1', first: [c('agent-loop'), c('human-in-the-loop'), c('self-learning-loop')], rule: AS_IT_WAS },
  { typed: 'logic c', state: 'L1', first: ['loop.recursive', 'loop.none', 'loop.while', c('azure-logic-apps')], whole: true, rule: 'past the word the typing is on its way to a title' },
  { typed: 'logic w', state: 'L1', first: ['loop.while', 'loop.none', c('azure-logic-apps')], whole: true, rule: 'past the word the typing is on its way to a title' },
  // With no loop selected “logic” finds the three, greyed, and the shape right under them, which can run.
  ...inStates(['B0', 'B1'], 'logic', ['loop.recursive', 'loop.none', 'loop.while', c('azure-logic-apps')], 'three greyed rows, and Azure Logic Apps right under them', { greyed: ['loop.recursive', 'loop.none', 'loop.while'], whole: true }),
  // With nothing that can run the four stand greyed, the one with the fewest keywords first: Enter does nothing, as before.
  ...inStates(['B0', 'C1'], 'recursive', ['insert.loop', ...WHAT_A_LOOP_SAYS], 'four greyed rows: Enter does nothing', { greyed: ['insert.loop', ...WHAT_A_LOOP_SAYS], whole: true }),
  { typed: 'loop', state: 'B0', first: [c('agent-loop'), c('human-in-the-loop'), c('self-learning-loop')], listed: ['insert.loop', 'insert.homeLoop'], rule: AS_IT_WAS },
  { typed: 'itself', state: 'B0', first: ['factory.lens.unattended', c('hook')], listed: ['insert.loop'], rule: AS_IT_WAS },
]

/*
 * “ADD A LOOP” can run with one or two shapes selected. “loop” is its word: typed whole where the command can run it leads with it, above the
 * three shapes that have the word in their names (its pair of ./stepsAside.ts). On the way to the word, and while the command cannot run, it stands behind
 * whatever is typed (`STANDS_BEHIND`): the list is what it was, and the command is in it. Its rows with one shape, with nothing and with a connector from a
 * shape to itself selected are the rows of “loop” in the table above.
 */
const THE_WORD_LEADS_WITH_ADD_A_LOOP = '“loop” typed whole leads with the command that adds a loop where it can run, above the shapes that have the word in their names'
const A_LOOP_ADDED_FROM_THE_LIST: FirstRows[] = [
  { typed: 'loop', state: 'B2', first: ['insert.homeLoop', c('agent-loop'), c('human-in-the-loop'), c('self-learning-loop')], rule: THE_WORD_LEADS_WITH_ADD_A_LOOP },
  { typed: 'loop', state: 'C1', first: [c('agent-loop'), c('human-in-the-loop'), c('self-learning-loop')], listed: ['insert.homeLoop'], rule: AS_IT_WAS },
  ...inStates(['B1', 'B2'], 'loo', [c('agent-loop'), c('human-in-the-loop'), c('self-learning-loop')], AS_IT_WAS, { listed: ['insert.homeLoop'] }),
]

/*
 * “PUT THE LOOP BACK TO ITS PLAIN SHAPE” can run where a loop is picked that says a width. “plain” is its word. With no loop picked it stands greyed
 * behind what the word led with (`STANDS_BEHIND`).
 */
const THE_PLAIN_SHAPE_STANDS_BEHIND = 'the command that puts the loop that runs from one shape out to another and back to its plain shape stands behind what “plain” led with while none is picked'
const A_LOOP_PUT_BACK_FROM_THE_LIST: FirstRows[] = [
  { typed: 'plain', state: 'B0', first: ['factory.interface.basic', 'style.cycleArrows', 'theme.classic'], greyed: ['style.cycleArrows'], listed: ['edit.homeLoop.plainShape'], rule: THE_PLAIN_SHAPE_STANDS_BEHIND },
]

/*
 * “ADD A POINT TO THE LOOP” can run where a loop is picked in the 2D view and a side of it takes one point more. “point” is its word: typed whole on a
 * picked loop it leads with it. With no loop picked it stands greyed behind what the word led with (`STANDS_BEHIND`: the rows of “point” under the export,
 * above, are what they were), and the other words of its title lead with what they led with.
 */
const POINT_LEADS_ON_A_PICKED_LOOP = '“point” typed whole leads with the command that adds a point to a side of the loop that runs from one shape out to another and back, where one is picked'
const A_LOOP_BENT_FROM_THE_LIST: FirstRows[] = [
  { typed: 'point', state: 'HL1', first: ['edit.homeLoop.addPoint'], rule: POINT_LEADS_ON_A_PICKED_LOOP },
]

/*
 * “REVERSE THE LOOP” can run where a loop is picked and none runs the other way between its two shapes. “reverse” is its word: typed whole on a picked loop it
 * leads with it, above the command that turns a connector round, which rests there (a picked loop leaves no connector selected). The other words for a turn
 * lead with what they led with, the command in the list. With no loop picked it stands greyed behind whatever is typed (`STANDS_BEHIND`): the rows of a
 * connector turned round are what they were (their table above).
 */
const REVERSE_LEADS_ON_A_PICKED_LOOP = '“reverse” typed whole leads with the command that turns round the loop that runs from one shape out to another and back, where one is picked, above the command of a connector, which rests'
const A_LOOP_TURNED_FROM_THE_LIST: FirstRows[] = [
  { typed: 'reverse', state: 'HL1', first: ['edit.homeLoop.reverse', 'style.reverse'], greyed: ['style.reverse'], whole: true, rule: REVERSE_LEADS_ON_A_PICKED_LOOP },
  { typed: 'flip', state: 'HL1', first: ['view.toggleMode', 'style.reverse'], greyed: ['style.reverse'], listed: ['edit.homeLoop.reverse'], rule: AS_IT_WAS },
  { typed: 'turn round', state: 'HL1', first: ['style.shape.roundedBox', 'style.reverse'], greyed: ['style.shape.roundedBox', 'style.reverse'], listed: ['edit.homeLoop.reverse'], rule: AS_IT_WAS },
]

/*
 * “LOOP COLOUR: …”, six commands, can run where a loop is picked. “colour”, “color” and the names of the six are their words. On a picked loop their title
 * begun, in either spelling, leads with the six, the shorter names first, as the list orders rows that match alike; “colour” alone leads with the canvas, as
 * it did, and the six stand under the greyed row that led with it. On the way to the word, and for the first word of their title alone, the list is what it
 * was. With no loop picked they stand greyed behind whatever is typed (`STANDS_BEHIND`): their title finds them alone, and each says why it waits.
 */
const SIX_COLOURS = ['cyan', 'mint', 'rose', 'lilac', 'peach', 'azure'].map((colour) => `edit.homeLoop.colour.${colour}`)
/** The title of the six begun, in both spellings. */
const TITLE_OF_THE_SIX = ['colour', 'color'].map((spelled) => ['loop', spelled].join(' '))
const THE_TITLE_LEADS_WITH_THE_SIX = 'the title of the commands that colour the loop that runs from one shape out to another and back leads with the six where one is picked'
const THE_SIX_UNDER_WHAT_LED = 'the canvas and the greyed row that led keep their rows: the six colours stand right under them'
const A_LOOP_COLOURED_FROM_THE_LIST: FirstRows[] = [
  ...inStates(['HL1'], TITLE_OF_THE_SIX[0], SIX_COLOURS, THE_TITLE_LEADS_WITH_THE_SIX, { whole: true }),
  ...inStates(['HL1'], TITLE_OF_THE_SIX[1], SIX_COLOURS, THE_TITLE_LEADS_WITH_THE_SIX, { whole: true }),
  ...inStates(['B0'], TITLE_OF_THE_SIX[0], SIX_COLOURS, 'six greyed rows: Enter does nothing', { greyed: SIX_COLOURS, whole: true }),
  ...(['colour', 'color'] as const).flatMap((typed) => inStates(['HL1'], typed, ['view.background.custom', 'edit.mark', SIX_COLOURS[0]], THE_SIX_UNDER_WHAT_LED, { greyed: ['edit.mark'] })),
  ...(['col', 'colou'] as const).flatMap((typed) => inStates(['HL1'], typed, ['style.line.ink', 'shape.coloursAsDrawn'], AS_IT_WAS, { greyed: ['style.line.ink', 'shape.coloursAsDrawn'] })),
  { typed: 'loop', state: 'HL1', first: [c('agent-loop'), c('human-in-the-loop'), c('self-learning-loop')], listed: SIX_COLOURS, rule: AS_IT_WAS },
]

/**
 * The command that opens Settings at its part “Connections” (`settings.connections`, of both interfaces). Its title is the part's heading, a shorter one
 * than the connector tool's that begins with “conn”, and its second line says “what answers”: it STANDS BEHIND (a family of ./stepsAside.ts) until the
 * part's name is typed whole, so “conn” on its way to “connect” leads with what it led with, with nothing selected, with one shape and with several, and
 * so do “connecti” and “what answers”. “connection” and “connections” LEAD WITH IT: a person who types the part's name means the part, and the shape of
 * AWS that led those two words stands under it, and for “connection” the Tool connection between the two: its name has the word.
 */
const BEHIND_UNTIL_THE_PARTS_NAME = 'the command of the part “Connections” stands behind until the part’s name is typed whole: what led leads'
const THE_PARTS_NAME = 'the part’s name typed whole leads with its command, the shape of AWS that led right under it'
const THEN_THE_SHAPE_NAMED_SO = 'the part’s name typed whole leads with its command, then the shape whose name has the word, then the shape of AWS that only says it of itself'
const THE_PART_CONNECTIONS: FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'conn', ['tool.connect'], BEHIND_UNTIL_THE_PARTS_NAME),
  { typed: 'conn', state: 'B1', first: ['insert.connectTo', 'tool.connect'], rule: BEHIND_UNTIL_THE_PARTS_NAME },
  { typed: 'conn', state: 'B2', first: ['insert.connector', 'tool.connect'], rule: BEHIND_UNTIL_THE_PARTS_NAME },
  { typed: 'connecti', state: 'B0', first: [c('aws-interconnect'), 'settings.connections'], rule: BEHIND_UNTIL_THE_PARTS_NAME },
  { typed: 'what answers', state: 'B0', first: [c('aws-bedrock-guardrails'), 'settings.connections'], whole: true, rule: BEHIND_UNTIL_THE_PARTS_NAME },
  ...inStates(['B0', 'BASIC'], 'connection', ['settings.connections', c('abstract-tool-connectivity'), c('aws-interconnect')], THEN_THE_SHAPE_NAMED_SO),
  ...inStates(['B0', 'BASIC'], 'connections', ['settings.connections', c('aws-interconnect')], THE_PARTS_NAME, { whole: true }),
]

/*
 * THE ICON SETS' COMMANDS were titled “Shape theme: …” and “Next shape theme”; they are “Icon set: …” and “Next icon set” (../defs/themeWords.ts). “theme”,
 * the word the titles had, is each command's name, and “icon set” and “icon” are the thing's own: each finds every set and names none, so THE SET IN USE LEADS
 * (`theSetInUseLeads` of ./order.ts) and Enter redraws nothing. Every state here stands on the one example, which is drawn in Icon tiles: that a drawing in
 * another set leads with that set is held by ../defs/themes.test.ts. “Next icon set” is a
 * shorter title than the step had: on a plain diagram with a connector selected it would lead “nex” and “next”, where the connector's own “Next dashes” led:
 * the step stands right under that command (its pair of ./stepsAside.ts). And “switch theme” leads with the switch between dark and light, as it did (a pair).
 */
const THE_SET_IN_USE_LEADS = 'the icon set in use leads where what was typed names no set'
const THE_STEP_UNDER_THE_DASHES = 'the step to the next icon set stands under the command of the selected connector'
const DARK_AND_LIGHT_ARE_SWITCHED = 'the switch between dark and light leads “switch theme”, as it did while the step was titled “Next shape theme”'
const THE_ICON_SETS: FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'theme', ['theme.tiles', 'theme.notation', 'theme.schematic', 'theme.slate'], THE_SET_IN_USE_LEADS),
  ...['icon set', 'icon'].flatMap((typed) => inStates(['B0', 'BASIC'], typed, ['theme.tiles', 'theme.notation', 'theme.slate', 'theme.schematic'], THE_SET_IN_USE_LEADS)),
  ...['nex', 'next'].flatMap((typed) => inStates(['C1_BASIC'], typed, ['style.cycleDash', 'theme.next', 'style.cycleArrows'], THE_STEP_UNDER_THE_DASHES)),
  ...inStates(['B0', 'BASIC'], 'switch theme', ['view.theme', 'theme.next'], DARK_AND_LIGHT_ARE_SWITCHED),
]

/*
 * THE SHAPES OF THE PACK OF ABSTRACT BINDINGS (builtin/abstract) are found by “abstract”. A word that is a shape's whole label leads with the shape: “intake” is
 * the Intake station, where the Triage agent led by an everyday word of its own, and stands right under it now. A word that is only part of a name takes no first
 * row: four gates of the pack have shorter names than “Approval gate” and in Basic “Learn station” a shorter title than “Strands Harness”, and each steps aside for
 * the row under it (pairs of ./stepsAside.ts), so “gate” and “arn” lead with what they led with, the shapes of the pack right under those rows. In AI factory
 * “arn” leads with the command it is a word for.
 */
const A_SHAPES_WHOLE_LABEL = 'a word that is the whole label of a shape leads with it'
const UNDER_WHAT_LED_FOR_A_PART_OF_A_NAME = 'steps aside for the row under it: what led before the shapes of the pack of abstract bindings came leads'
const THE_ABSTRACT_BINDINGS: FirstRows[] = [
  ...inStates(BUILDING, 'intake', [c('abstract-station-intake'), c('triage-agent')], A_SHAPES_WHOLE_LABEL),
  { typed: 'gate', state: 'B2', first: [c('approval-gate'), ...['spec', 'merge', 'deploy', 'binding-change'].map((gate) => c(`abstract-gate-${gate}`))], rule: UNDER_WHAT_LED_FOR_A_PART_OF_A_NAME },
  { typed: 'arn', state: 'B1', first: ['aws.standsFor', c('abstract-station-learn'), 'help.learnView'], rule: A_WHOLE_WORD_LEADS },
  { typed: 'bind', state: 'B2', first: ['help.shortcuts', 'aws.standsFor', c('abstract-gate-binding-change')], greyed: ['aws.standsFor'], rule: UNDER_WHAT_LED_FOR_A_PART_OF_A_NAME },
  { typed: 'gate', state: 'BASIC', first: [c('approval-gate'), ...['spec', 'merge', 'deploy', 'binding-change'].map((gate) => c(`abstract-gate-${gate}`))], rule: UNDER_WHAT_LED_FOR_A_PART_OF_A_NAME },
  { typed: 'arn', state: 'BASIC', first: [c('strands-harness'), c('abstract-station-learn')], rule: UNDER_WHAT_LED_FOR_A_PART_OF_A_NAME },
  ...inStates(['B0', 'BASIC'], 'binding', ['help.shortcuts', c('abstract-gate-binding-change')], UNDER_WHAT_LED_FOR_A_PART_OF_A_NAME),
  ...inStates(['B0', 'BASIC'], 'binding gate', [c('abstract-gate-binding-change')], A_SHAPES_WHOLE_LABEL),
  ...inStates(['B0', 'BASIC'], 'ops gate', [c('abstract-gate-production-action')], A_SHAPES_WHOLE_LABEL),
  ...inStates(['B0', 'BASIC'], 'ops', [c('azure-devops')], 'as it is: a word of a title leads before the same word of another shape\'s label'),
  ...BUILDING.flatMap((state) => each(state, 'an everyday word', { header: c('abstract-definition'), refine: c('abstract-station-specify'), retro: c('abstract-station-learn') })),
]

/*
 * THE BOUNDARY AND THE TWO NODES OF THE C4 MODEL (builtin/c4): “system boundary”, “deployment node” and “infrastructure node”, each the whole label of its shape,
 * lead with it, and so does the whole name of a node. The words of the nodes’ names take no first row: the two nodes stand behind until “c4” is typed
 * (`STANDS_BEHIND` of ./stepsAside.ts). “node” lists the commands that add a connected shape and the Rounded box, and “infrastructure” the services of AWS, as they
 * did, with the two nodes after everything else; “deployment” leads with Smoke tests, as it did, with the two nodes right behind it, before the services of AWS.
 * “c4” lists the ten shapes of the pack, the person first.
 */
const THE_C4_NODES_STAND_BEHIND = 'stands behind until “c4” is typed: what led before the two nodes of the C4 model came leads'
const A_SHAPES_WHOLE_NAME = 'the whole name of a shape leads with it'
const ADD_CONNECTED = ['north', 'east', 'south', 'west'].map((side) => `insert.connected.${side}`)
const C4_NODES = [c('c4-deployment-node'), c('c4-infrastructure-node')]
const THE_C4_NODES: FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'system boundary', [c('c4-boundary')], A_SHAPES_WHOLE_LABEL),
  ...inStates(['B0', 'BASIC'], 'deployment node', [c('c4-deployment-node')], A_SHAPES_WHOLE_LABEL),
  ...inStates(['B0', 'BASIC'], 'infrastructure node', [c('c4-infrastructure-node')], A_SHAPES_WHOLE_LABEL),
  ...inStates(['B0', 'BASIC'], 'c4 deployment node', [c('c4-deployment-node')], A_SHAPES_WHOLE_NAME),
  ...inStates(['B0', 'BASIC'], 'c4 infrastructure node', [c('c4-infrastructure-node')], A_SHAPES_WHOLE_NAME),
  ...inStates(['B0', 'BASIC'], 'c4', [c('c4-person')], 'the name of a pack lists its shapes', {
    listed: ['person', 'software-system', 'external-system', 'container', 'database', 'queue', 'component', 'boundary', 'deployment-node', 'infrastructure-node'].map((shape) => c(`c4-${shape}`)),
  }),
  ...inStates(['B0', 'BASIC'], 'node', [...ADD_CONNECTED, 'insert.roundedBox'], THE_C4_NODES_STAND_BEHIND, { greyed: ADD_CONNECTED, listed: C4_NODES }),
  { typed: 'node', state: 'B1', first: [...ADD_CONNECTED, 'insert.roundedBox'], listed: C4_NODES, rule: THE_C4_NODES_STAND_BEHIND },
  ...inStates(['B0', 'BASIC'], 'deployment', [c('smoke-tests'), ...C4_NODES, c('aws-sagemaker-ai-model-registry')], THE_C4_NODES_STAND_BEHIND),
  ...inStates(['B0', 'BASIC'], 'infrastructure', [c('aws-infrastructure-composer'), c('abstract-release-infrastructure-apply')], THE_C4_NODES_STAND_BEHIND, { listed: [c('c4-infrastructure-node')] }),
]

/*
 * THE SHAPES OF THE PACK “OPEN FACTORY SPEC” (builtin/open-factory). Each stands behind while its name is being typed (`STANDS_BEHIND` of ./stepsAside.ts), so the
 * letters and the words of the names lead with what they led with: “blueprint” with the canvas colour, “score” with Evals, “stage” with Factory stage, “start”
 * with a new chat, “configuration” with a service of AWS, and “factory” and “gate” with the rows that their own tables above say; the shapes of the pack follow. A whole name leads with its
 * shape, and so does a whole label that no older shape has: “worker”, “runner”, “benchmark”. After “/”, “blueprint” and its beginnings lay a Blueprint stage,
 * the first of the pack's order that begins so (./openFactoryLeads.test.ts).
 */
const BEHIND_ON_THE_WAY_TO_ITS_NAME = 'stands behind while its name is being typed: what led before the shapes of the pack “Open Factory Spec” came leads'
const openFactory = (shape: string) => c(`open-factory-${shape}`)
const OPEN_FACTORY_NAMES: Record<string, string> = {
  'factory configuration': 'configuration',
  'blueprint stage': 'stage',
  'human gate': 'gate',
  'blueprint start': 'start',
  'blueprint end': 'end',
  foreman: 'foreman',
  'factory worker': 'worker',
  'factory automation': 'automation',
  'webhook source': 'webhook',
  'factory runner': 'runner',
  scorer: 'scorer',
  'factory benchmark': 'benchmark',
}
const THE_OPEN_FACTORY_SPEC: FirstRows[] = [
  ...Object.entries(OPEN_FACTORY_NAMES).flatMap(([name, shape]) => inStates(['B0', 'BASIC'], name, [openFactory(shape)], A_SHAPES_WHOLE_NAME)),
  ...['worker', 'runner', 'benchmark'].flatMap((label) => inStates(['B0', 'BASIC'], label, [openFactory(label)], A_SHAPES_WHOLE_LABEL)),
  ...inStates(['B0', 'BASIC'], 'blueprint', ['view.background.blueprint'], BEHIND_ON_THE_WAY_TO_ITS_NAME, { listed: ['stage', 'start', 'end'].map(openFactory) }),
  ...inStates(['B0', 'BASIC'], 'score', [c('evals')], BEHIND_ON_THE_WAY_TO_ITS_NAME, { listed: [openFactory('scorer')] }),
  ...inStates(['B0', 'BASIC'], 'stage', [c('factory-stage'), openFactory('stage')], 'as it is: the older shape whose label is the word stands before the shape of the pack'),
  ...inStates(['B0', 'BASIC'], 'start', ['agent.newChat'], 'as it is: a command whose title begins with the word stands before the shape of the pack', { listed: [openFactory('start')] }),
]

/*
 * THE SHAPES OF THE PACK “NETWORK” (builtin/network). Each stands behind while its name is being typed (`STANDS_BEHIND` of ./stepsAside.ts), so the letters
 * and the words of the names lead with what they led with. A whole name leads with its shape. “switch” is the first word of a command that led for it:
 * the command keeps its row and the shape stands under it, as the shape Load balancer under “balancer”, Access point on the way to its name and the zone
 * Site once “site to” is typed (five pairs of ./stepsAside.ts). “server” is said with the words of an agent of one's own. ./networkLeads.test.ts walks
 * every beginning.
 */
const network = (shape: string) => c(`net-${shape}`)
const UNDER_WHAT_LED_BEFORE_THE_NETWORK = 'steps aside for the row that led before the shapes of the pack “Network” came, and stands under it'
const THE_NETWORK: FirstRows[] = [
  ...['router', 'firewall', 'modem', 'internet', 'site', 'rack', 'vlan'].flatMap((name) => inStates(['B0', 'BASIC'], name, [network(name)], A_SHAPES_WHOLE_NAME)),
  ...inStates(['B0', 'BASIC'], 'load balancer', [network('load-balancer')], A_SHAPES_WHOLE_NAME),
  ...inStates(['B0', 'BASIC'], 'access point', [network('access-point')], A_SHAPES_WHOLE_NAME),
  ...inStates(['B0', 'BASIC'], 'switch', ['view.toggleMode', network('switch')], UNDER_WHAT_LED_BEFORE_THE_NETWORK),
  ...inStates(['B0'], 'balancer', [c('gateway'), network('load-balancer')], UNDER_WHAT_LED_BEFORE_THE_NETWORK),
  ...inStates(['BASIC'], 'balancer', [c('azure-load-balancer'), network('load-balancer')], UNDER_WHAT_LED_BEFORE_THE_NETWORK),
  ...inStates(['B0', 'BASIC'], 'access poin', [c('aws-res-simple-storage-service-vpc-access-points'), network('access-point')], UNDER_WHAT_LED_BEFORE_THE_NETWORK),
  ...inStates(['B0', 'BASIC'], 'site to site', [c('aws-site-to-site-vpn'), network('site')], UNDER_WHAT_LED_BEFORE_THE_NETWORK),
]

/*
 * THE ZONES OF THE PACK “CLOUD” (builtin/cloud). Each stands behind while its name is being typed (`STANDS_BEHIND` of ./stepsAside.ts), so the letters and the
 * words of the names lead with what they led with: “cloud” with the basic shape Cloud, “vpc” with the service of AWS that the word names; the zones of the pack
 * follow. A whole name leads with its zone, and so does “vnet”, which found nothing before. “account” and “network”, the last words of two names, lead with the
 * zone Boundary and “public” with a resource icon of AWS, as they did: the zone steps aside and stands right under it (three pairs of ./stepsAside.ts).
 */
const BEHIND_ON_THE_WAY_TO_A_ZONE_OF_A_CLOUD = 'stands behind while its name is being typed: what led before the zones of the pack “Cloud” came leads'
const UNDER_WHAT_LED_BEFORE_THE_CLOUD = 'steps aside for the row under it: what led before the zones of the pack “Cloud” came leads'
const cloud = (zone: string) => c(`cloud-${zone}`)
const CLOUD_NAMES: Record<string, string> = {
  'cloud account': 'account',
  region: 'region',
  'availability zone': 'availability-zone',
  'virtual network': 'virtual-network',
  'public subnet': 'public-subnet',
  'private subnet': 'private-subnet',
  'security group': 'security-group',
}
const THE_CLOUD: FirstRows[] = [
  ...Object.entries(CLOUD_NAMES).flatMap(([name, zone]) => inStates(['B0', 'BASIC'], name, [cloud(zone)], A_SHAPES_WHOLE_NAME)),
  ...inStates(['B0', 'BASIC'], 'aws account', [c('aws-account'), c('aws-context')], A_SHAPES_WHOLE_NAME),
  ...inStates(['B0', 'BASIC'], 'vnet', [cloud('virtual-network')], 'an everyday word that found nothing before leads with the zone it names'),
  ...inStates(['B0', 'BASIC'], 'account', [c('boundary'), cloud('account')], UNDER_WHAT_LED_BEFORE_THE_CLOUD),
  ...inStates(['B0', 'BASIC'], 'network', [c('boundary'), cloud('virtual-network')], UNDER_WHAT_LED_BEFORE_THE_CLOUD),
  ...inStates(['B0', 'BASIC'], 'public', [c('aws-res-iot-greengrass-component-public'), cloud('public-subnet')], UNDER_WHAT_LED_BEFORE_THE_CLOUD),
  ...inStates(['B0', 'BASIC'], 'cloud', ['insert.cloud'], BEHIND_ON_THE_WAY_TO_A_ZONE_OF_A_CLOUD, { listed: [cloud('account')] }),
  ...inStates(['B0'], 'vpc', [c('aws-virtual-private-cloud')], BEHIND_ON_THE_WAY_TO_A_ZONE_OF_A_CLOUD, { listed: [cloud('virtual-network')] }),
]

/*
 * THE SHAPES OF NAMED SERVICES (GitHub Issues, Notion, E2B, Claude Platform, Octopus Deploy, Datadog and those that came after them). Each stands behind while its name is being typed
 * (`STANDS_BEHIND` of ./stepsAside.ts), so the letters of the names lead with what they led with, and the word that is the shape's own leads with the
 * shape. “issues” and “platform”, the last words of two names, lead with what they led with: the shape steps aside and stands right under it (two pairs
 * of ./stepsAside.ts).
 */
const UNDER_WHAT_LED_BEFORE_THE_NAMED_SERVICES = 'steps aside for the row under it: what led before the named services had shapes leads'
const NAMED_SERVICES: readonly FirstRows[] = [
  ...inStates(['BASIC'], 'issues', [c('strands-factory'), c('github-issues')], UNDER_WHAT_LED_BEFORE_THE_NAMED_SERVICES),
  ...inStates(['B0', 'BASIC'], 'platform', [c('tenant'), c('claude-platform')], UNDER_WHAT_LED_BEFORE_THE_NAMED_SERVICES),
]

/**
 * FOUR PARTS OF AWS CONTINUUM are named with a word that led with another service before the names came: each steps aside for the row under it (pairs of
 * ./stepsAside.ts), so the word leads with what it led with and the part stands right under it.
 */
const UNDER_WHAT_LED_FOR_A_WORD_OF_A_PART = 'steps aside for the row under it: what led before the parts of AWS Continuum were named leads'
const THE_PARTS_OF_CONTINUUM: FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'vulnerabilities', [c('aws-inspector'), c('aws-continuum-code-vulnerabilities')], UNDER_WHAT_LED_FOR_A_WORD_OF_A_PART),
  ...inStates(['B0', 'BASIC'], 'testing', [c('aws-res-sagemaker-ai-shadow-testing'), c('aws-security-agent')], UNDER_WHAT_LED_FOR_A_WORD_OF_A_PART),
  ...inStates(['B0', 'BASIC'], 'software su', [c('aws-launch-wizard'), c('aws-continuum-software-supply-chain')], UNDER_WHAT_LED_FOR_A_WORD_OF_A_PART),
  ...inStates(['B0', 'BASIC'], 'threats', [c('aws-guardduty'), c('aws-continuum-threats')], UNDER_WHAT_LED_FOR_A_WORD_OF_A_PART),
]

/*
 * THE SHORT NAME OF A SERVICE OF AWS LEADS WITH IT THOUGH A SHAPE OF A CLOUD MAKER'S PACK IS NAMED WITH THE SAME WORD. “waf” is AWS WAF, as it was before
 * “Cloudflare WAF” came: a shape that stands behind is no reason for the short name to give way (`awsNameLeads` of ./order.ts). The newer shape has the
 * word too and follows it; the command that starts a scenario, found by its letters, follows both. The rows of the next makers' packs stand here.
 */
const AWS_WAF_LEADS_AS_IT_DID = 'follows AWS WAF: the short name of a service of AWS leads with it though a shape that stands behind is named with the same word'
const MAKER_PACKS: readonly FirstRows[] = [...inStates(['B0'], 'waf', [c('aws-waf'), c('cloudflare-waf')], AWS_WAF_LEADS_AS_IT_DID)]

/*
 * RAISING A LAYER. “raise” is the title of “Raise layer” and leads to it; “let down” finds “Let layer down”. The words for a shape (“lift”) and for
 * the order of the stack (“layer up”) lead where they led: neither command holds them.
 */
const RAISE_IS_ITS_TITLE = 'the word of a title leads to its command; a word of a shape or of the order of the stack leads where it led'
const LET_DOWN_STEPS_ASIDE = 'steps aside for the order of the stack whether or not it can run, up to “layer down”: what led before it came leads'
const RAISING_A_LAYER: readonly FirstRows[] = [
  ...inStates(['B0', 'MID', 'BASIC'], 'raise', ['layer.raise', 'arrange.liftUp', 'layer.reorderUp'], RAISE_IS_ITS_TITLE, { greyed: ['layer.raise', 'arrange.liftUp'] }),
  ...inStates(['B0', 'BASIC'], 'raise layer', ['layer.raise', 'layer.reorderUp'], RAISE_IS_ITS_TITLE, { greyed: ['layer.raise'] }),
  ...inStates(['B0', 'BASIC'], 'let down', ['layer.letDown'], RAISE_IS_ITS_TITLE, { greyed: ['layer.letDown'], whole: true }),
  ...inStates(['B0', 'BASIC'], 'lift', ['arrange.liftUp'], AS_IT_WAS, { greyed: ['arrange.liftUp'] }),
  ...inStates(['B0', 'MID', 'BASIC'], 'layer up', ['layer.reorderUp'], AS_IT_WAS),
  ...inStates(['MID', 'TOP'], 'layer down', ['layer.reorderDown', 'layer.letDown'], AS_IT_WAS, { greyed: ['layer.letDown'] }),
  ...inStates(['B0', 'BASIC', 'B1'], 'layer down', ['layer.reorderDown', 'layer.letDown'], LET_DOWN_STEPS_ASIDE, { greyed: ['layer.reorderDown', 'layer.letDown'] }),
]

/*
 * ALL LAYERS PUT BACK. “Put all layers back” stands behind until “layers” is typed whole (./stepsAside.ts): its title begins with “put” and ends with
 * “back”, which led to other commands before it came. Its own words lead to it, greyed while no layer is raised or hidden here.
 */
const HIDING_A_LAYER_HERE: readonly FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'hide layer here', ['layer.hideHere'], HIDE_HERE_IS_ITS_TITLE),
  ...inStates(['B0', 'BASIC'], 'hide here', ['layer.hideHere'], HIDE_HERE_IS_ITS_TITLE),
  ...inStates(['BASIC'], 'hide', ['layer.hideTicked', 'view.ui', 'layer.toggleVisible'], HIDE_HERE_IS_ITS_TITLE, { greyed: ['layer.hideTicked'] }),
  ...inStates(['BASIC'], 'hide layer', ['layer.hideTicked', 'layer.toggleVisible', 'layer.solo'], HIDE_HERE_IS_ITS_TITLE, { greyed: ['layer.hideTicked'] }),
  ...inStates(['BASIC'], 'layer', ['layer.toggleVisible', 'layer.toggleLock', 'layer.reorderUp'], HIDE_HERE_IS_ITS_TITLE),
]
const ITS_OWN_WORDS_LEAD = 'stands behind until “layers” is typed whole: its own words lead to it, and every other typing leads where it led'
const ALL_LAYERS_PUT_BACK: readonly FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'put all layers back', ['layer.putAllBack'], ITS_OWN_WORDS_LEAD, { greyed: ['layer.putAllBack'] }),
  ...inStates(['B0', 'BASIC'], 'layers back', ['layer.putAllBack'], ITS_OWN_WORDS_LEAD, { greyed: ['layer.putAllBack'] }),
]

const TABLE_STEPS_ASIDE = 'steps aside for Task item up to “ta”: what led before the shape Table came leads'

/**
 * The shape Table of the pack Architecture: its name begins with the two letters that Task item led for, and it
 * is the shorter name. It stands right under Task item for them, in Basic too; from “tabl” on it leads.
 */
const A_TABLE_AMONG_THE_SHAPES: readonly FirstRows[] = inStates(['B0', 'BASIC'], 'ta', [c('task-item'), c('table')], TABLE_STEPS_ASIDE)

/**
 * Reading the agent's answers aloud (`voice.aloud`): its own wordings find nothing else, so it leads for them,
 * greyed where the browser has no voice made on its own computer, as in these rows.
 */
const READ_ALOUD_BY_ITS_OWN_WORDS = 'the wording of reading aloud, for which nothing else is found, leads with the command that reads the agent’s answers aloud'
const READING_THE_ANSWERS_ALOUD: readonly FirstRows[] = (['B0', 'SIM', 'BASIC'] as const).flatMap((state) =>
  ['aloud', 'read aloud', 'out loud'].map((typed) => ({ typed, state, first: ['voice.aloud'], greyed: ['voice.aloud'], rule: READ_ALOUD_BY_ITS_OWN_WORDS })),
)

/**
 * One table a line, A to Z as `LC_ALL=C sort` orders the names: a new table adds one line at its place in that
 * order, never at the end because it is the newest. The order of the lines means nothing to a row, since every
 * row enters its state anew.
 */
/** The three commands of the look of a whole drawing stand behind (./stepsAside.ts) until "neon" or "look" is typed whole: there they lead, the look that was typed first. */
const THE_DRAWING_LOOKS: FirstRows[] = (['B0', 'BASIC'] as const).flatMap((state) => [
  ...each(state, 'the words of the look of a whole drawing lead with its commands, which stand behind for every other typing', {
    neon: 'look.drawing.neon',
    look: 'look.drawing.dark',
    'drawing look': 'look.drawing.dark',
    'dark look': 'look.drawing.dark',
  }),
  // "outlines" found the neon look alone before the two commands that draw icons as outlines came: it leads still, and they stand right under it (a pair of ./stepsAside.ts).
  {
    typed: 'outlines',
    state,
    first: ['look.drawing.neon', 'look.icons.outline', 'look.icons.outline.all'],
    greyed: ['look.icons.outline'],
    whole: true,
    rule: 'the neon look of a drawing leads “outlines”, which found it alone before the commands that draw icons as outlines came: they stand right under it',
  },
])

/**
 * The two commands of the glowing edge of a layer's sheet stand behind (./stepsAside.ts) until "glowing" is typed whole: there the one that gives a sheet the
 * edge leads, and the way back for every sheet, greyed while no sheet glows, stands right under it (a pair of ./stepsAside.ts).
 */
const THE_GLOWING_EDGE: FirstRows[] = (['B0', 'BASIC'] as const).map((state) => ({
  typed: 'glowing edge',
  state,
  first: ['layer.sheetGlow', 'layer.sheetsNoGlow'],
  greyed: ['layer.sheetsNoGlow'],
  whole: true,
  rule: 'the command that gives a sheet a glowing edge leads “glowing edge”, and the way back for every sheet stands right under it',
}))

/**
 * The four commands that show the name of a shape one way, whatever the drawing says, stand behind (./stepsAside.ts) until "label" or "name" is typed whole, and while they
 * cannot run. "label" and "labels" lead with the switch of the whole drawing as they did before the four came: with a shape selected the three of the selection
 * stand right under it (the pairs of ./stepsAside.ts), with none selected they stand behind, greyed. Words typed after "label" are a row's own: "label flat" leads
 * with the row that lays the name flat. "name" leads with what it led with. The two choices typed without "label" are the switch's, as they were, with a shape selected too.
 */
const THE_LABEL_OF_A_SHAPE = 'the commands of the label of the selected shapes stand right under the switch of the whole drawing for “label” while they can run, and behind while they cannot and until “label” or “name” is typed'
const THE_LABELS_OF_SHAPES: FirstRows[] = [
  { typed: 'label', state: 'B1', first: ['view.labels', 'look.label.billboard', 'look.label.flat', 'look.label.drawing'], listed: ['look.label.drawing.all'], rule: THE_LABEL_OF_A_SHAPE },
  { typed: 'labels', state: 'B1', first: ['view.labels'], listed: ['look.label.billboard', 'look.label.flat', 'look.label.drawing', 'look.label.drawing.all'], rule: THE_LABEL_OF_A_SHAPE },
  { typed: 'labels', state: 'B0', first: ['view.labels'], listed: ['look.label.billboard', 'look.label.flat', 'look.label.drawing', 'look.label.drawing.all'], rule: THE_LABEL_OF_A_SHAPE },
  { typed: 'label flat', state: 'B1', first: ['look.label.flat', 'view.labels'], whole: true, rule: THE_LABEL_OF_A_SHAPE },
  { typed: 'label', state: 'B0', first: ['view.labels'], listed: ['look.label.billboard', 'look.label.flat', 'look.label.drawing', 'look.label.drawing.all'], rule: THE_LABEL_OF_A_SHAPE },
  { typed: 'label', state: 'BASIC', first: ['view.labels'], listed: ['look.label.billboard', 'look.label.flat', 'look.label.drawing', 'look.label.drawing.all'], rule: THE_LABEL_OF_A_SHAPE },
  { typed: 'lie flat', state: 'B1', first: ['view.labels'], listed: ['look.label.flat'], rule: THE_LABEL_OF_A_SHAPE },
  { typed: 'face the camera', state: 'B1', first: ['view.labels'], listed: ['look.label.billboard'], rule: THE_LABEL_OF_A_SHAPE },
]

const MEASURE_STEPS_ASIDE = 'steps aside for the command that led for its whole name before the shape came, and stands right under it'

/**
 * Metric, Counter and Rate of the pack Architecture: each whole name is a word that a command was found by and led for. The command keeps its row
 * where the list is opened for anything, in Basic too, and the shape stands right under it. In AI factory no command led for “counter”.
 */
const MEASURES_UNDER_A_COMMAND: readonly FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'metric', [c('metric'), 'view.iso'], A_WHOLE_WORD_LEADS),
  ...inStates(['BASIC'], 'counter', ['flow.counters', c('counter')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0'], 'rate', ['run.slower', c('rate')], MEASURE_STEPS_ASIDE),
  ...inStates(['BASIC'], 'rate', ['flow.slower', c('rate')], MEASURE_STEPS_ASIDE),
]

/**
 * Script and Process of the pack "Files and programs": each whole name is a word that a command was found by and led for. The command keeps its row
 * where the list is opened for anything, in Basic too, and the shape stands right under it. In AI factory no command led for “process”.
 */
const PROGRAMS_UNDER_A_COMMAND: readonly FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'script', ['agent.liveEvents', c('programs-script')], MEASURE_STEPS_ASIDE),
  ...inStates(['BASIC'], 'process', ['flow.counters', c('programs-process')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'data file', ['file.export.json', c('programs-data-file')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'log file', ['insert.artwork', c('programs-log-file')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'cli tool', [c('programs-cli-tool'), c('mcp-server')], 'leads for its whole name, and the shape that led for those two words before it came stands right under it'),
]

/**
 * Record, Key and Pointer of the pack "Data parts": each whole name is a word that a command was found by and led for. The command keeps its row,
 * in Basic too, and the shape stands right under it: it leads among the shapes. And three typings that a word of a name or of a hint finds, for
 * which another row led: that row keeps its place, under a command that waits where one stood first, and the shape stands right under it.
 * Column and Schema stand under the command that led for their names in the same way, and Column under the part of a table of AWS that led
 * for "attribute", an everyday word of the shape. Index and Query lead for their whole names, as a shape does among shapes: no row here.
 * The Change stream stands under the command that changes the interface, which led for "change stream" in the classic UI, and under an
 * Event stream for "cdc", an everyday word of both.
 */
const DATA_PARTS_STEP_ASIDE = 'steps aside for the row that led for these letters before the shape came, and stands right under it'
export const A_NAME_BEFORE_A_DESCRIPTION = 'a shape whose name has the word stands above the shape that only says it of itself'
const DATA_PARTS_UNDER_A_COMMAND: readonly FirstRows[] = [
  ...inStates(['B0'], 'record', ['factory.lens.record', c('data-parts-record')], MEASURE_STEPS_ASIDE),
  ...inStates(['BASIC'], 'record', ['view.record', c('data-parts-record')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'key', ['help.singleKeys', c('data-parts-key')], MEASURE_STEPS_ASIDE),
  ...inStates(['BASIC'], 'pointer', ['tool.select', c('data-parts-pointer')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'key fa', ['help.tutorial.factoryByKeys', c('data-parts-key')], DATA_PARTS_STEP_ASIDE),
  ...inStates(['B0', 'BASIC'], 'current', ['phase.start', c('data-parts-pointer')], DATA_PARTS_STEP_ASIDE),
  ...inStates(['B0', 'BASIC'], 'entry', ['view.reachTo', c('abstract-guarded-entry-point'), c('azure-front-door'), c('data-parts-record')], A_NAME_BEFORE_A_DESCRIPTION, { greyed: ['view.reachTo'] }),
  ...inStates(['B0', 'BASIC'], 'column', ['arrange.shapes.right', c('data-parts-column')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0'], 'attribute', [c('aws-res-dynamodb-attribute'), c('data-parts-column')], DATA_PARTS_STEP_ASIDE),
  ...inStates(['B0', 'BASIC'], 'schema', ['theme.schematic', c('data-parts-schema')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'change stream', ['view.shell.lean', c('data-parts-change-stream')], DATA_PARTS_STEP_ASIDE),
  ...inStates(['B0'], 'cdc', [c('event-stream'), c('data-parts-change-stream')], DATA_PARTS_STEP_ASIDE, { listed: ['run.compare'] }),
]

/**
 * Token and Group of the pack "Identity parts": each whole name is a word that a command was found by and led for. The command keeps its row,
 * in Basic too, and the shape stands right under it: it leads among the shapes. Where shapes are selected the command that groups them led
 * for "group", and keeps its row in the same way. Role and Permission lead for their whole names, as a shape does among shapes: no row here.
 * The Token stands under the part Temporary Security Credential of AWS, which led on the way to "temporary credentials", everyday words of the shape.
 */
const IDENTITY_PARTS_UNDER_A_COMMAND: readonly FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'token', ['insert.artwork', c('identity-parts-token')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'group', ['view.bundles', c('identity-parts-group')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0'], 'temporary credential', [c('aws-res-identity-access-management-temporary-security-credential'), c('identity-parts-token')], DATA_PARTS_STEP_ASIDE),
]

/**
 * Title of the pack "Text blocks": its whole name is a word that the command that renames a layer was found by and led for. The command keeps
 * its row, in Basic too, and the shape stands right under it: it leads among the shapes. Terminal of the same pack leads for its whole name,
 * with the older shape Terminal agent right under it, and steps aside one letter further for the command that led there. Title leads for the
 * name of the pack as it did, and the two shapes that came after it stand under it.
 */
const TEXT_BLOCK_STEPS_ASIDE = 'steps aside for the row that led for these letters before the shape came, and stands right under it'
const TEXT_BLOCKS_UNDER_A_COMMAND: readonly FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'title', ['layer.rename', c('text-blocks-title')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'terminal', [c('text-blocks-terminal'), c('terminal-agent')], 'leads for its whole name, and the shape that led for the word before it came stands right under it'),
  ...inStates(['B0', 'BASIC'], 'terminal s', ['agent.connect', c('text-blocks-terminal')], TEXT_BLOCK_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'text block', [c('text-blocks-title'), c('text-blocks-code-block')], TEXT_BLOCK_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'text blocks', [c('text-blocks-title'), c('text-blocks-terminal')], TEXT_BLOCK_STEPS_ASIDE),
]

/**
 * Home and Letter of the pack "Everyday things": each whole name is a word that a command was found by and led for. The command keeps its row,
 * in Basic too, and the shape stands right under it: it leads among the shapes.
 */
const EVERYDAY_THINGS_UNDER_A_COMMAND: readonly FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'home', ['view.fit', c('everyday-home')], MEASURE_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'letter', ['help.singleKeys', c('everyday-letter')], MEASURE_STEPS_ASIDE),
]

/**
 * Shapes of the pack "Data platforms": letters that begin a name or a word of a hint of theirs, and for which an older shape led. The older shape
 * keeps its row, in Basic too, and the new shape stands right under it. And two whole names and one whole word for which the shape leads, with the
 * service or the table that such a typing also finds right under it.
 */
const DATA_PLATFORM_STEPS_ASIDE = 'steps aside for the older shape that led for these letters before the shape came, and stands right under it'
const DATA_PLATFORM_LEADS_WHOLE = 'leads for its whole name, and the service that led for those two words before it came stands right under it'
/** The three commands that “asa” finds first and that wait, greyed, for a selected shape or an answer to read. */
const WAIT_FOR_ASA = ['insert.connected.north', 'voice.aloud', 'insert.connected.above']
/** The seven commands of an explanation that “nat” finds first and that wait, greyed, for a selected shape: “nat g” finds all but the first two. */
const WAIT_FOR_NAT = ['explain.write', 'explain.remove', 'explain.showPicture', 'explain.applySimilar.type', 'explain.applySimilar.shape', 'explain.applySimilar.text', 'explain.applySimilar.colour']
const DATA_PLATFORMS_UNDER_AN_OLDER_SHAPE: readonly FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'azure data', [c('azure-sql-database'), c('azure-data-factory'), c('azure-data-explorer')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'azure data e', [c('azure-sql-database'), c('azure-data-explorer')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'azure ex', [c('azure-data-explorer'), c('azure-expressroute')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'azure exp', [c('azure-data-explorer'), c('azure-expressroute')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'azure expr', [c('azure-expressroute')], 'leads from the first letter that only its own name has'),
  ...inStates(['B0', 'BASIC'], 'asa', [...WAIT_FOR_ASA, c('mdf-recording'), c('azure-static-web-apps')], 'steps aside under rows that wait for the older shape that was the first row that could run for these letters, and stands right under it', { greyed: WAIT_FOR_ASA }),
  ...inStates(['BASIC'], 'kms', [c('aws-key-management-service'), c('gcp-cloud-kms')], DATA_PLATFORM_STEPS_ASIDE, { listed: ['insert.keepShape'] }),
  ...inStates(['B0', 'BASIC'], 'google cloud m', [c('gcp-memorystore'), c('gcp-cloud-monitoring')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'sale', [c('everyday-till'), c('business-apps-salesforce')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'google cloud lo', [c('gcp-cloud-load-balancing'), c('gcp-cloud-logging')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'gcp lo', [c('gcp-cloud-load-balancing'), c('gcp-cloud-logging')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'google cloud g', [c('gcp-cloud-run'), c('gcp-vertex-ai')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'ai platform', [c('edelbyte'), c('gcp-vertex-ai')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'cloud vpc', [c('gcp-virtual-private-cloud'), c('aws-virtual-private-cloud')], 'leads for its whole label, and the service that led for those two words before it came stands right under it'),
  ...inStates(['B0', 'BASIC'], 'google cloud i', [c('gcp-cloud-interconnect'), c('gcp-identity-and-access-management')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'nat', [c('aws-res-vpc-nat-gateway'), c('gcp-cloud-nat'), ...WAIT_FOR_NAT], A_WHOLE_WORD_LEADS, { greyed: WAIT_FOR_NAT }),
  ...inStates(['B0', 'BASIC'], 'nat g', [...WAIT_FOR_NAT.slice(2), c('aws-res-vpc-nat-gateway'), c('gcp-cloud-nat')], 'steps aside under rows that wait for the older shape that was the first row that could run for these letters, and stands right under it', { greyed: WAIT_FOR_NAT.slice(2) }),
  ...inStates(['B0', 'BASIC'], 'google cloud n', [c('gcp-cloud-dns'), c('gcp-cloud-nat')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'data factory', [c('azure-data-factory'), 'factory.interface.basic'], 'leads for its whole label, and the command that led for those two words before it came stands right under it'),
  ...inStates(['B0', 'BASIC'], 'azure data f', [c('azure-database-for-mysql'), c('azure-data-factory')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'ingestio', [c('aws-res-redshift-streaming-ingestion'), c('ingestion-job')], DATA_PLATFORM_STEPS_ASIDE),
  ...inStates(['B0', 'BASIC'], 'ingestion', [c('ingestion-job'), c('edelbyte-table')], 'leads for the word that names it, typed whole, and the table that such jobs fill stands right under it'),
  ...inStates(['B0', 'BASIC'], 'data catalog', [c('data-catalog'), c('aws-datazone')], DATA_PLATFORM_LEADS_WHOLE),
  ...inStates(['B0', 'BASIC'], 'data warehouse', [c('data-warehouse'), c('aws-redshift')], DATA_PLATFORM_LEADS_WHOLE),
  ...inStates(['B0', 'BASIC'], 'datase', [c('aws-res-file-cache-s3-linked-datasets'), c('dataset')], DATA_PLATFORM_STEPS_ASIDE),
]

/**
 * THE TWO NODES OF AN ATTACK TREE (the pack "Threat modelling") LEAD FOR THEIR WHOLE NAMES. "and" and "node" alone lead with what they led with, and so
 * does "or": each node stands behind while either word is typed alone (`THREAT` of ./stepsAside.ts). With "and node" or "or node" typed whole the row
 * that stood first for the two words before the nodes came steps aside for the node and stands right under it.
 */
const A_NODE_LEADS_WHOLE = 'leads for its whole name, and the row that stood first for those two words before it came stands right under it'
const THE_NODES_OF_AN_ATTACK_TREE: readonly FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'and node', [c('threat-and'), 'insert.connected.north'], A_NODE_LEADS_WHOLE, { greyed: ['insert.connected.north'] }),
  ...inStates(['B0', 'BASIC'], 'or node', [c('threat-or'), 'insert.roundedBox'], A_NODE_LEADS_WHOLE),
]

/**
 * “Add a Sankey” (`sankey.add`): the word of the thing is the word of its command. “Make a Sankey instead” and
 * “Paste as text instead” are found by the same word and stand under it, the first greyed until a table was
 * pasted as text and the second until one was pasted as a Sankey. The commands that change
 * a picked Sankey stand behind the three, greyed while no bar and no band of one is picked (`STANDS_BEHIND`), the
 * shorter title first, and last the one whose title ends with the word.
 */
const OF_A_PICKED_SANKEY = ['sankey.style.paper', 'sankey.style.ribbons', 'sankey.tidy', 'sankey.copyTable', 'sankey.steps', 'sankey.amounts', 'sankey.colours.meaning', 'sankey.colours.one', 'sankey.back', 'sankey.bend.straighten', 'sankey.colours.drawing', 'sankey.plain', 'sankey.selectWhole']
const A_SANKEY_BY_ITS_WORD = 'the word of a Sankey leads with the command that adds one'
const A_SANKEY: readonly FirstRows[] = inStates(['B0', 'B1', 'BASIC'], 'sankey', ['sankey.add', 'edit.makeSankey', 'edit.pasteAsText', ...OF_A_PICKED_SANKEY], A_SANKEY_BY_ITS_WORD, { greyed: ['edit.makeSankey', 'edit.pasteAsText', ...OF_A_PICKED_SANKEY], whole: true })

/**
 * “Bundle curved connectors” (src/commands/defs/view.ts) came to a list that answered the words it is found by. “bundle”, the first word of its
 * title, and the way to it lead with the command. “curved”, “zones” and the way to them and to “wires” lead with what led before it came, and the
 * command stands right under (its pair for the row under it); “cable” leads with the shape Switch, as before (its pair for the shape). “wires” whole
 * finds the command alone. In AI factory and in Basic.
 */
const BUNDLE_IS_THE_COMMANDS_OWN = 'the first word of its title, and the way to it, lead with the command'
const UNDER_WHAT_LED_BEFORE_BUNDLING = 'steps aside for the row under it: what led before the command came leads, in Basic too'
const THE_BUNDLING_OF_CONNECTORS: FirstRows[] = [
  ...(['bun', 'bund', 'bundl', 'bundle'] as const).flatMap((typed) => inStates(['B0', 'BASIC'], typed, ['view.bundles'], BUNDLE_IS_THE_COMMANDS_OWN)),
  ...(['curv', 'curve', 'curved'] as const).flatMap((typed) => inStates(['B0', 'BASIC'], typed, ['style.cycleRouting', 'view.bundles'], UNDER_WHAT_LED_BEFORE_BUNDLING, { greyed: ['style.cycleRouting'] })),
  ...(['cabl', 'cable'] as const).flatMap((typed) => inStates(['B0', 'BASIC'], typed, [network('switch'), 'view.bundles'], 'steps aside for the shape Switch, which the word found before the command came, in Basic too')),
  { typed: 'wir', state: 'B0', first: ['build.edit', 'view.bundles'], rule: UNDER_WHAT_LED_BEFORE_BUNDLING },
  { typed: 'wir', state: 'BASIC', first: ['insert.block', 'view.bundles'], rule: UNDER_WHAT_LED_BEFORE_BUNDLING },
  // Under the bundling stands the wireframe of the 3D view, which came after it and is greyed under a set of exact lines.
  ...inStates(['B0', 'BASIC'], 'wire', ['insert.block', 'view.bundles', 'view.wireframe'], UNDER_WHAT_LED_BEFORE_BUNDLING, { greyed: ['view.wireframe'] }),
  ...inStates(['B0', 'BASIC'], 'wires', ['view.bundles'], 'its search word finds the command alone', { whole: true }),
  ...inStates(['B0', 'BASIC'], 'zones', [c('aws-local-zones'), 'view.bundles'], UNDER_WHAT_LED_BEFORE_BUNDLING),
]

const THE_CHECKS_OWN_WORDS = 'the check of the picture and the row that mends it lead for what is wrong with a picture, and for no word that led with another row before they came'
const THE_CHECK_OF_THE_PICTURE: FirstRows[] = (['B0', 'B1', 'BASIC'] as const).flatMap((state) =>
  each(state, THE_CHECKS_OWN_WORDS, {
    check: 'arrange.checkPicture',
    'check the picture': 'arrange.checkPicture',
    problems: 'arrange.checkPicture',
    'fix lines': 'arrange.fixLines',
    fix: 'arrange.fixLines',
  }),
)

const UNDER_WHAT_LED_BEFORE_THE_LEGEND = 'steps aside for the row under it: what led before the command of the legend of the lines came leads, in Basic too'
const THE_LEGEND_OF_THE_LINES: FirstRows[] = [
  { typed: 'legend', state: 'B0', first: ['factory.lens.none', 'insert.legend'], rule: UNDER_WHAT_LED_BEFORE_THE_LEGEND },
  { typed: 'legend', state: 'BASIC', first: [c('threat-legend'), 'insert.legend'], rule: 'steps aside for the legend of the pack Threat modelling, which Enter ran before the command came' },
  ...inStates(['B0', 'BASIC'], 'lines', ['view.grid', 'insert.legend'], UNDER_WHAT_LED_BEFORE_THE_LEGEND),
  ...inStates(['B0', 'BASIC'], 'add a legend', ['insert.legend', 'insert.legendOfColours'], 'its title typed further leads to the command'),
  ...inStates(['B0', 'BASIC'], 'legend of the colours', ['insert.legendOfColours'], 'the title of the legend of the colours typed further leads to its window'),
]

const UNDER_WHAT_LED_BEFORE_THE_NOTATIONS = 'steps aside: what led before the commands that write the drawing in another notation came leads, in Basic too'
const THE_WAY_TO_A_NOTATION = 'the way to its title leads to the command'
const THE_NOTATIONS: FirstRows[] = [
  ...inStates(['B0', 'BASIC'], 'write', ['file.save', 'notation.c4', 'notation.threat', 'notation.plain', 'notation.none'], UNDER_WHAT_LED_BEFORE_THE_NOTATIONS, { greyed: ['notation.none'] }),
  { typed: 'plain', state: 'BASIC', first: ['factory.interface.basic'], rule: UNDER_WHAT_LED_BEFORE_THE_NOTATIONS },
  ...inStates(['B0', 'BASIC'], 'notation', ['notation.c4', 'notation.threat', 'notation.plain', 'notation.none'], 'the word names the four, and the icon set that had it as its name is found under them', { greyed: ['notation.none'] }),
  ...inStates(['B0', 'BASIC'], 'icon set signs', ['theme.notation'], 'the title of the icon set typed whole leads to it'),
  ...inStates(['B0', 'BASIC'], 'icon set notation', ['theme.notation'], 'the title that the icon set had still finds it'),
  ...inStates(['B0', 'BASIC'], 'write as', ['notation.c4', 'notation.threat'], THE_WAY_TO_A_NOTATION),
  ...inStates(['B0', 'BASIC'], 'write as a c4', ['notation.c4'], THE_WAY_TO_A_NOTATION),
  ...inStates(['B0', 'BASIC'], 'write as a t', ['notation.threat'], THE_WAY_TO_A_NOTATION),
  ...inStates(['B0', 'BASIC'], 'write in', ['notation.plain'], THE_WAY_TO_A_NOTATION),
  ...inStates(['B0', 'BASIC'], 'write as it', ['notation.none'], 'greyed while no shape was written in another notation: it says so', { greyed: ['notation.none'] }),
]

const EMBED_STATES = ['B0', 'BASIC', 'SIM'] as const
const UNDER_WHAT_LED_FOR_THE_EMBED = 'steps aside for the row under it: what led before the command that opens the block of an embedded diagram came leads, in Basic too'
const THE_EMBEDS_TITLE = 'a letter typed after “embed” is on its way to the title of the command, and leads with it'
const UNDER_THE_DOCUMENT_OF_A_DESIGN = 'steps aside for the command that saves the document of a design, which led “html” and can run, in Basic too'
const FOUND_ALONE_BY_ITS_KEYWORD = 'the keyword finds the command alone: no row that can run was found by the whole word before it came'
const AN_EMBEDDED_DIAGRAM: FirstRows[] = [
  ...inStates(EMBED_STATES, 'e', [c('email'), c('evals'), 'file.export'], AS_IT_WAS),
  ...inStates(EMBED_STATES, 'em', [c('email'), 'file.embed'], 'the shape leads as it did; the command by the start of its title, under it'),
  ...inStates(EMBED_STATES, 'emb', [c('embedding-model'), 'file.embed'], UNDER_WHAT_LED_FOR_THE_EMBED),
  ...inStates(EMBED_STATES, 'embed', [c('embedding-model'), 'file.embed'], UNDER_WHAT_LED_FOR_THE_EMBED),
  ...inStates(EMBED_STATES, 'embed in', ['file.embed', c('embedding-model')], THE_EMBEDS_TITLE),
  ...inStates(EMBED_STATES, 'embed in html', ['file.embed'], THE_EMBEDS_TITLE, { whole: true }),
  ...inStates(EMBED_STATES, 'in h', [c('human-in-the-loop'), 'file.embed'], UNDER_WHAT_LED_FOR_THE_EMBED),
  ...inStates(EMBED_STATES, 'ht', ['tool.hand', 'file.embed'], UNDER_WHAT_LED_FOR_THE_EMBED),
  ...inStates(EMBED_STATES, 'html', ['deliver.document.save', 'file.embed', 'deliver.document'], UNDER_THE_DOCUMENT_OF_A_DESIGN),
  ...inStates(EMBED_STATES, 'in html', ['deliver.document.save', 'file.embed', 'deliver.document'], UNDER_THE_DOCUMENT_OF_A_DESIGN),
  ...inStates(EMBED_STATES, 'iframe', ['file.embed'], FOUND_ALONE_BY_ITS_KEYWORD, { whole: true }),
  ...inStates(EMBED_STATES, 'ifr', ['file.embed'], 'the start of the keyword finds the command alone, where letters scattered over other names found rows before', { whole: true }),
  ...inStates(EMBED_STATES, 'web page', [c('cloudflare-pages')], AS_IT_WAS),
  { typed: 'page', state: 'BASIC', first: ['file.export.pdf', 'file.embed'], rule: 'the export leads as it did; the command by a word of its hint, under it' },
]

const SEVERAL_AT_ONCE: FirstRows[] = [
  ...inStates(EMBED_STATES, 'export several', ['file.exportSeveral'], 'the way to its title leads to the command'),
]

/**
 * The command that holds what moves on the page still (“Stop pulsing and moving”) stands behind until “moving”, “pulsing” or a word of a glow is
 * typed (`STANDS_BEHIND` of ./stepsAside.ts), in both interfaces: “stop” and “sto” lead with the command that stops the agent, as they did before it
 * came, at a stop of a run too, and its own words lead with it. “stop” is a word of its title, so it stands above the rows that only have those letters.
 */
const WHAT_MOVES_STANDS_BEHIND = 'the command that holds what moves on the page still stands behind until one of its own words is typed: what led before it came leads'
const WHAT_MOVES_BY_ITS_OWN_WORD = 'the command that holds what moves on the page still leads once one of its own words is typed whole'
const THE_SWITCH_OF_WHAT_MOVES: readonly FirstRows[] = [
  ...inStates(['STOP', 'STOP_SEEN'], 'stop', ['agent.stop', 'observe.look.all', 'view.stopMoving'], WHAT_MOVES_STANDS_BEHIND, { greyed: ['agent.stop', 'observe.look.all'], listed: ['debug.watch'] }),
  { typed: 'stop', state: 'BASIC', first: ['agent.stop', 'flow.stop', 'view.stopMoving'], greyed: ['agent.stop'], rule: WHAT_MOVES_STANDS_BEHIND },
  ...inStates(['B0', 'STOP', 'BASIC'], 'stop moving', ['view.stopMoving'], WHAT_MOVES_BY_ITS_OWN_WORD, { whole: true }),
  ...inStates(['B0', 'BASIC'], 'stop pulsing and moving', ['view.stopMoving'], WHAT_MOVES_BY_ITS_OWN_WORD, { whole: true }),
  ...inStates(['B0', 'BASIC'], 'moving', ['view.stopMoving'], WHAT_MOVES_BY_ITS_OWN_WORD),
  ...inStates(['B0', 'BASIC'], 'pulsing', ['view.stopMoving'], WHAT_MOVES_BY_ITS_OWN_WORD, { whole: true }),
]

export const FIRST_ROWS: readonly FirstRows[] = [
  ...ALL_LAYERS_PUT_BACK,
  ...HIDING_A_LAYER_HERE,
  ...ALL_THAT_WAS_OPENED,
  ...AN_AGENT_OF_YOUR_OWN,
  ...AWS_BY_NAME,
  ...A_BREAKPOINT,
  ...A_FILE_FROM_A_COMPUTER,
  ...A_HELD_FILE,
  ...A_LOOP_ADDED_FROM_THE_LIST,
  ...A_LOOP_PUT_BACK_FROM_THE_LIST,
  ...A_LOOP_BENT_FROM_THE_LIST,
  ...A_LOOP_TURNED_FROM_THE_LIST,
  ...A_LOOP_COLOURED_FROM_THE_LIST,
  ...A_NEWCOMERS_WORDS,
  ...A_PERSONS_PACKS,
  ...A_PERSONS_SETTINGS,
  ...A_QUESTIONS_OPENING_WORDS,
  ...A_SANKEY,
  ...A_SHAPE_CONNECTED_TO_ITSELF,
  ...A_TABLE_AMONG_THE_SHAPES, ...MEASURES_UNDER_A_COMMAND, ...PROGRAMS_UNDER_A_COMMAND, ...DATA_PARTS_UNDER_A_COMMAND, ...IDENTITY_PARTS_UNDER_A_COMMAND, ...TEXT_BLOCKS_UNDER_A_COMMAND, ...EVERYDAY_THINGS_UNDER_A_COMMAND, ...DATA_PLATFORMS_UNDER_AN_OLDER_SHAPE,
  ...THE_NODES_OF_AN_ATTACK_TREE,
  ...BASIC,
  ...EVERYDAY_WORDS,
  ...FILES_FOR_A_MESSAGE,
  ...GOING_OUTSIDE_A_DIAGRAM,
  ...HOLD,
  ...HOW_THE_APP_IS_EXTENDED,
  ...INTO_THE_DIAGRAM_INSIDE,
  ...KIRO_AND_STRANDS,
  ...MAKER_PACKS,
  ...NAMED_SERVICES,
  ...ONE_LAYER_ARRANGED,
  ...PUT_IN_A_ZONE,
  ...RAISING_A_LAYER,
  ...READING_THE_ANSWERS_ALOUD,
  ...REVERSE_A_CONNECTOR,
  ...STEPPING_ASIDE,
  ...STOPPING_THE_MICROPHONE,
  ...TALKING_TO_THE_AGENT,
  ...THE_ABSTRACT_BINDINGS,
  ...THE_AGENTS_CHATS,
  ...THE_AGENTS_FOLDER,
  ...THE_BLOCKS_OF_A_FACTORY,
  ...THE_C4_NODES,
  ...THE_CARD_OF_A_SHAPE,
  ...THE_CHANGES_FLAGS,
  ...THE_CLOUD,
  ...THE_DEBUGGERS_WORDS,
  ...THE_DECISIONS,
  ...THE_DEFINITION_FILE,
  ...THE_DESIGN_DOCUMENT,
  ...THE_DIAGRAMS_TABS,
  ...THE_DOCUMENTS_PHRASES,
  ...THE_FIELDS_OF_A_SHAPES_PHASES,
  ...THE_GRADIENT_OF_A_FILL,
  ...A_PICTURE_ON_SHAPES,
  ...AN_EMBEDDED_DIAGRAM,
  ...SEVERAL_AT_ONCE,
  ...THE_HANDOFFS,
  ...THE_ICON_SETS,
  ...THE_KEPT_COPY_OF_A_LINKED_DIAGRAM,
  ...THE_LANES,
  ...THE_LIVE_AWS,
  ...THE_MARKER,
  ...THE_MOVIE_VIEW,
  ...THE_NETWORK,
  ...THE_OPEN_FACTORY_SPEC,
  ...THE_OPTIONS_OF_A_SHAPE,
  ...THE_PARTS_OF_CONTINUUM,
  ...THE_PART_CONNECTIONS,
  ...THE_PATTERNS,
  ...THE_PHASES,
  ...THE_PHASES_VIEW,
  ...THE_PHASES_WINDOW,
  ...THE_PHASES_WINDOWS_MOVE,
  ...THE_CHIPS_CORNER,
  ...THE_PHASE_A_SHAPE_COMES_IN_WITH,
  ...THE_PLACES_VISITED,
  ...THE_POINTS_REMOVAL,
  ...THE_ROADMAP,
  ...THE_ROADMAPS_PHRASES,
  ...THE_ROADMAPS_WORDS,
  ...THE_SHAPES_COLOURS,
  ...THE_SHAPES_OF_ONES_OWN,
  ...THE_SIMPLE_UI,
  ...THE_START_AND_END_POINTS,
  ...THE_STORYS_NEXT_STEP,
  ...THE_STORY_TUTORIAL,
  ...THE_SWITCH_OF_WHAT_MOVES,
  ...THE_TEAMS,
  ...THE_STATE_OF_SHAPES,
  ...THE_TEAMS_PHRASES,
  ...THE_TEXT_AT_THE_STEPS_BETWEEN,
  ...THE_TEXT_OF_THE_INTERFACE,
  ...THE_WATCH_WINDOW,
  ...THE_WAY_BACK_TO_CLEARED_BREAKPOINTS,
  ...THE_BUNDLING_OF_CONNECTORS,
  ...THE_LEGEND_OF_THE_LINES,
  ...THE_CHECK_OF_THE_PICTURE,
  ...THE_NOTATIONS,
  ...THE_WAY_OUT_OF_A_DIAGRAM,
  ...THE_WORDS_OF_HEARING,
  ...THE_ZONES_DASHES,
  ...THE_ZONES_WALLS,
  ...TO_ANYTHING_ON_THE_DRAWING,
  ...WHAT_A_PERSON_ASKS_FOR,
  ...WHAT_IS_CONNECTED,
  ...THE_DRAWING_LOOKS,
  ...THE_GLOWING_EDGE,
  ...THE_LABELS_OF_SHAPES,
  ...WHAT_SCROLLING_DOES,
  ...WITHOUT_ARTICLE,
  ...WORDS_IN_ANOTHER_VIEW,
  ...WORDS_THAT_ARE_THE_THING,
]
