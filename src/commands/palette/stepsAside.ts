import { shapesPastFirstSets } from '../../model/arrivals'
import { MAKER_SHAPES, NAMED_AGENTS, NAMED_SERVICES } from '../../model/productShapes'

/**
 * THE PAIRS: a command can step aside for another, each pair with its reason. `steppedAside` of ./order.ts reads
 * them: where the first row of the list is the `aside` of a pair that holds, and the command the pair names is in
 * the list and takes the place, the named one goes first and the row is second; no other row moves. The first
 * pair that holds decides. By id, so a rename turns no row, and a pair whose command is not registered does
 * nothing. ./firstRows.ts holds what each must bring first. Two imports, the shapes that name a product and the shapes that came to a pack after its first set: the rest is words.
 *
 * A pair for WORDS has an end (`upTo`): it holds while those words are being typed and for them whole, and no
 * further. A word typed after them, or other words that list both rows, are on their way elsewhere, and a longer
 * wording must never give a row less than it gave before there were pairs: “go to b” is Go to Build. The row such
 * a pair puts first says the words beside its title where the title does not show them (“also: go to”).
 *
 * A pair whose row CHANGES THE DRAWING where the other only goes somewhere has NO end: whatever lists both rows
 * gets the one that changes nothing (“the next layer”, “up a layer”, “layers above”). A list of the wordings that
 * walk has an end, and twice the fault stood one word past it. What is listed is the other way round: when the
 * row that changes the drawing leads (the pair for “layer” alone). “a” or “an” before a typing changes nothing of
 * that: “a layer above” goes to the layer above, as “layer above” does.
 */
/**
 * In place of a command in `for`: THE ROW THAT STANDS RIGHT UNDER the command that steps aside. For a command that
 * came to the list after its rows were settled and whose title is the shortest that begins with a typing (“Put
 * in…” for “pu” and “put”): what led before it came differs from view to view (four commands for those two
 * typings), a pair names ONE command, and no `unless` can tell a view. The row under it IS what led before it
 * came, in every state: it leads again, as it was, and the command stands right under it.
 * SEVERAL such commands may come, one after another, with titles that begin alike (“Set up the agent…”, then the
 * two that set a start point and an end point): where they stand at the head of the list together they ALL step
 * aside for the first row that is none of them, and stand under it in the order they came, which is the order of
 * their pairs in this table: the pair of a command is written AFTER the pairs of the commands that came before it.
 */
export const THE_ROW_UNDER_IT = 'the row under it'

export interface StepsAside {
  /** The command that steps aside, where it is the first row of the list. */
  aside: string
  /** The command it steps aside for, by id; or `THE_ROW_UNDER_IT`. */
  for: string
  /** Three whens and no fourth. */
  when: 'while it cannot run' | 'while the other can run' | 'whether or not the other can run'
  /** The wordings the pair ends with, where it has an end: it holds while one of them is being typed and for it whole, and no further. */
  upTo?: readonly string[]
  /** The typing the pair begins with, where it has a beginning: it holds once what was typed has gone as far as these words (each of them begins the word typed at its place), and not on the way to them. */
  from?: string
  /**
   * Where the other command asks for a name in a dialog: what is typed after the pair's words is one (`aNameAfter`
   * of ./order.ts), and the dialog begins with it. 'or a row of their own': the words can also go on to a row
   * (“go to b” is Go to Build), which leads where it is found. 'and nothing else': the command's row leads
   * whatever follows, from the first letter of the name to its last.
   */
  thenAName?: 'or a row of their own' | 'and nothing else'
  /** True where only the pair's words whole find the other command (a word of ./alsoSaid.ts): on the way to them it is asked alone, as they find it. */
  askedAlone?: true
  /**
   * A command that keeps the pair from holding while it is listed and can run: the list has an answer of its own there.
   * A pair for the row under it may name ITS OWN command: it then steps aside only while it cannot run, and leads once it
   * can (a word that is the command's own where Enter does something, and the row's that led where Enter would do nothing).
   */
  unless?: string
  /**
   * True where the pair holds in Basic too. FOR THREE CASES ONLY: a command that is NEW would else take in Basic a
   * place main gave to another (“Go back”, the shortest title that begins with “go”, before “Go to Build”); a
   * row would else change what is kept, at Enter, where the typing did not ask for it (“Update the linked diagram”
   * for “linked”); and a word that is a thing's own name leads with the command that makes the thing, where that
   * command can run (“loop” is “Add a loop”). Every other pair is AI factory's alone: Basic's list is, to the row,
   * what it was.
   */
  inBasicToo?: true
  /**
   * True where a pair for the row under it, with words (`upTo`), holds too UNDER ROWS THAT WAIT: every row above the command that steps aside
   * is greyed, so it is the first row that can run, which is what Enter runs in the simple UI. The first row under it that can run is laid
   * right above it and the greyed rows keep their places (`underRowsThatWait` of ./order.ts).
   */
  underRowsThatWait?: true
  why: string
}

/** The typings that led with the switch of the labels of the whole drawing before the commands of the label of a shape came. */
const THE_WORD_LABEL = ['label', 'labels']
const THE_LABEL_OF_A_SHAPE_STEPS_ASIDE =
  'The three commands that show the name of the selected shapes one way have titles that begin with "Label": with a shape selected they stood above the switch of the labels of the whole drawing, which led "label" before they came. The switch leads again and the three stand right under it, in the order of their pairs. Words typed after "label" are a row\'s own ("label flat"). In Basic too: the commands are new there as well.'

/** The words people have for a connector: the wordings of the two pairs that lead from the pointer's tool to a connector made by keys. */
const A_CONNECTOR = ['connect', 'link', 'arrow', 'line']
/** Those words going on to the other shape, whose name follows: “arrow to”. */
const TO_ANOTHER_SHAPE = A_CONNECTOR.map((word) => `${word} to`)

/** The four parts of AWS Continuum whose name holds a word that led with another row before the name came, each with those words. */
const CONTINUUM_PARTS: ReadonlyArray<readonly [part: string, words: readonly string[]]> = [
  ['aws-continuum-code-vulnerabilities', ['vulnerabilities']],
  ['aws-security-agent', ['testing']],
  ['aws-continuum-software-supply-chain', ['software su', 'for software su']],
  ['aws-continuum-threats', ['threats', 'for threats']],
]

/** Every order of the three words that the titles of the two commands of the glowing edge of a sheet share. */
const GLOWING_EDGE_SHEET = ['glowing edge sheet', 'glowing sheet edge', 'edge glowing sheet', 'edge sheet glowing', 'sheet glowing edge', 'sheet edge glowing']

/**
 * The wordings that name the glowing edge of a sheet and nothing else: those three words in every order, bare or after "the", the plural of the edge, and the
 * edge beside "layers", the group of both commands. A typing on the way to one of them ("sheet glo", "glow sheet", "edge glow") asks for the edge, not for
 * taking it off every sheet.
 */
const THE_GLOWING_EDGE_OF_A_SHEET = [...GLOWING_EDGE_SHEET, ...GLOWING_EDGE_SHEET.map((words) => `the ${words}`), 'glowing edges', 'edges glowing', 'layers glowing', 'glowing layers']

/** The commands that write the drawing in another notation (../defs/writeAs.ts), in the order in which they stand. */
const WRITE_AS_ROWS: readonly string[] = ['notation.c4', 'notation.threat', 'notation.plain', 'notation.none']

export const STEPS_ASIDE: readonly StepsAside[] = [
  {
    aside: 'view.background.gradient',
    for: 'style.gradient',
    when: 'whether or not the other can run',
    upTo: ['gradient', 'add a gradient', 'remove the gradient'],
    inBasicToo: true,
    why: 'The command that adds a gradient to the canvas came after the one that adds a gradient to the fill, which leads for the word "gradient" and for the beginnings of its two titles, greyed or not. With a shape in hand Enter must not lay a gradient on the canvas unasked, and the list cannot tell nothing selected from a shape that takes no gradient: the command of the fill leads as it led and the one of the canvas stands right under it. Words that name the canvas beside the gradient find the command of the canvas alone.',
  },
  {
    aside: 'view.startView.clear',
    for: 'view.startView',
    when: 'while it cannot run',
    why: '"start view" with none set means setting one: the shorter title of the command that removes it led, greyed, and Enter did nothing.',
  },
  {
    aside: 'explain.remove',
    for: 'explain.write',
    when: 'while it cannot run',
    why: '"edit the explanation" on an item that shows none means writing one: the row that removes it led, greyed, and Enter did nothing.',
  },
  {
    aside: 'explain.write',
    for: 'agent.chat',
    when: 'while it cannot run',
    why: '"an", on its way to "an agent", with nothing selected to explain: the shorter title "Add an explanation…" led, greyed, where "Chat with an agent" always did.',
  },
  {
    aside: 'edit.mark',
    for: 'view.background.custom',
    when: 'while it cannot run',
    unless: 'style.line.ink',
    why: '"colour" with nothing selected: the canvas is what a colour can be given to. The row that marks what leaves a shape led, greyed, and Enter did nothing. With a connector selected its own colours can run right under that row: the canvas is not what is in hand, and the list is what it was.',
  },
  {
    aside: 'factory.view.build',
    for: 'select.byName',
    when: 'while the other can run',
    upTo: ['go to', 'find', 'search', 'locate', 'where is', 'jump to'],
    thenAName: 'or a row of their own',
    why: '"go to" with no view named after it means going to a shape ("go to the reviewer"): Enter went to Build, or nowhere while Build was open. With a further word the views lead as they always did: "go to b" is Go to Build. "find", "search", "locate", "where is" and "jump to" stand beside "go to" for the name that follows them and for nothing else ("find the reviewer", "where is the reviewer"): Go to Build leads on the way to none of them, so no row steps aside there, and a wording that finds a row by those words is the list it was ("find bottleneck" is Go to Bottleneck).',
  },
  {
    aside: 'whatIs.open',
    for: 'select.byName',
    when: 'while it cannot run',
    upTo: ['where is'],
    why: '"where is" with no one shape selected is on its way to a name ("where is the reviewer": the pair of "go to"): "What is this shape?" led by the "is" of its title and its keyword "where", greyed, and Enter did nothing. With one shape or connector selected that has a card that row can run and leads, as it always did.',
  },
  {
    aside: 'visited.back',
    for: 'select.byName',
    when: 'whether or not the other can run',
    upTo: ['go'],
    why: '"go" is on its way to "go to", as it always was, with a place to go back to and with none: the shorter title "Go back" led, and Enter went one place back (greyed, it did nothing) where it always opened the dialog that goes to something on the drawing (the pair of "go to"). "Go back" stands right under that row. Its own words are its own: "go b" and "go back" find it first, greyed too.',
  },
  {
    aside: 'visited.back',
    for: 'factory.view.build',
    when: 'whether or not the other can run',
    upTo: ['go'],
    inBasicToo: true,
    why: '"go" in Basic, where no row goes to something on the drawing by its name: "Go to Build" led, as it always did, and Enter went to AI factory; the shorter title "Go back" took the first row, and Enter went one place back or, greyed, did nothing. "Go back" stands right under it. In AI factory the pair before this one has taken the place already.',
  },
  {
    aside: 'visited.back',
    for: 'diagram.root',
    when: 'while the other can run',
    upTo: ['back'],
    inBasicToo: true,
    why: '"back" inside a diagram is the way out of it, as it always was: "Go back", by its name, took the first row from "Back to the top", and Enter went one place back, still inside. "Go back" stands right under it. On the main diagram no way out can run and "back" is Go back; "go back" is Go back everywhere.',
  },
  {
    aside: 'visited.forward',
    for: 'edit.redo',
    when: 'while it cannot run',
    upTo: ['forward'],
    inBasicToo: true,
    why: '"forward" with a step to redo and no place to go forward to is Redo, as it always was: "Go forward", by its name, took the first row, greyed, and Enter did nothing where it redid the step. Where "Go forward" can run it leads; with nothing to redo either, it leads greyed and Redo stands greyed right under it.',
  },
  {
    aside: 'help.tutorial.storyBuild',
    for: 'diagram.create',
    when: 'whether or not the other can run',
    upTo: ['make a'],
    inBasicToo: true,
    why: '"make a" in Basic, on its way to "make a story": the tutorial "Build a story" is found by "make" and took the first row from "Create a diagram inside", which makes a diagram in the one selected shape (and led greyed with none selected). A command that makes something keeps the place it had; from "make a st" on the tutorial leads. In AI factory another row leads for "make a" and the tutorial is not first.',
  },
  {
    aside: 'help.tutorial.storyBuild',
    for: 'help.tutorial.drawing',
    when: 'whether or not the other can run',
    upTo: ['build a'],
    inBasicToo: true,
    why: '"build a" is on its way to "build a drawing" as much as to "build a story": the tutorial "Build a drawing" led for it before "Build a story" came, whose shorter title took the first row in every view and in Basic. It leads again, the new tutorial right under it; one letter on ("build a s") the words are the story\'s and its tutorial leads.',
  },
  {
    aside: 'layer.toggleVisible',
    for: 'layer.addAbove',
    when: 'while the other can run',
    upTo: ['layer'],
    why: '"layer" alone asks for a layer, as "person" asks for a person: the shortest title, "Show layer", led, and Enter hid the layer in hand with everything on it.',
  },
  {
    aside: 'layer.addAbove',
    for: 'layer.up',
    when: 'while the other can run',
    why: 'Whatever names the layer above goes to it while there is one ("layer above", "above", "up a layer", "the layers above", and each of them after "a" or "an": "a layer above"): the words say where, not "make", and Enter added a layer unasked. With none above they add one, as they always did. What asks for a layer to be made leads with this row: its own words "new" and "add" (they find no row that walks) and "layer" alone (the pair before this one).',
  },
  {
    aside: 'layer.addBelow',
    for: 'layer.down',
    when: 'while the other can run',
    why: 'Whatever names the layer below goes to it while there is one, as for the layer above; with none below they add one, as they always did.',
  },
  {
    aside: 'layer.colour.next',
    for: 'layer.up',
    when: 'whether or not the other can run',
    why: 'Whatever names the next layer walks to the layer above ("next" is its own keyword): "next layer", "layer next", "the next layer", "next layers". Enter recoloured the layer in hand. On the top layer there is none: the walk leads greyed and Enter does nothing. The colour leads for its own word: "next layer colour" finds no row that walks.',
  },
  {
    aside: 'layer.colour.previous',
    for: 'layer.down',
    when: 'whether or not the other can run',
    why: 'Whatever names the previous layer walks to the layer below; Enter recoloured the layer in hand. On the lowest layer there is none: the walk leads greyed and Enter does nothing.',
  },
  {
    aside: 'layer.letDown',
    for: 'layer.reorderDown',
    when: 'whether or not the other can run',
    upTo: ['layer down'],
    inBasicToo: true,
    why: '"layer down" asks for the order of the stack: "Move layer down" led for it before "Let layer down" came, whose title holds both words and is shorter, so it took the first row where neither can run (the bottom layer in hand). "let down" finds "Let layer down" alone.',
  },
  {
    aside: 'layer.rename',
    for: 'edit.text',
    when: 'while the other can run',
    upTo: ['rename'],
    why: '"rename" with one shape or connector selected means its name: the layer\'s row led, and the name typed next went to the layer. With nothing to type into, the layer is renamed as before.',
  },
  {
    aside: 'select.byName',
    for: 'edit.text',
    when: 'while the other can run',
    upTo: ['name'],
    why: '"name" with one shape or connector selected means naming it: the dialog that selects a shape by its name opened over the shape that was to be named.',
  },
  {
    aside: 'view.orbit.left',
    for: 'style.reverse',
    when: 'while it cannot run',
    upTo: ['turn around'],
    why: '"turn around" with a connector selected in the flat view means turning it round: the four rows that orbit the 3D view led, greyed, and Enter did nothing. In 3D the view orbits, as it always did.',
  },
  {
    aside: 'insert.concept.agent',
    for: 'arrange.alignBottom',
    when: 'while the other can run',
    upTo: ['bot'],
    why: 'With two shapes or more selected "bot" is on its way to "bottom", which aligns them as it always did: the list jumped to AI agent on the "t" and back. With fewer the row is greyed, and the word leads.',
  },
  {
    aside: 'theme.factory-floor',
    for: 'insert.concept.agent',
    when: 'while the other can run',
    upTo: ['robot'],
    askedAlone: true,
    why: '"rob" and "robo" are on their way to "robot", which is AI agent: the shape theme "Factory floor" led by a word of its second line ("robots"), and Enter redrew every shape of the drawing. What leads for the word leads on the way to it.',
  },
  {
    aside: 'tool.connect',
    for: 'style.cycleArrows',
    when: 'while the other can run',
    upTo: ['arrow'],
    why: 'With a connector selected "arrow" is its arrowheads, which this row changes as it always did: the connector tool was armed and the connector in hand stayed as it was. Before the pairs for selected shapes below: shapes selected with it change nothing of that.',
  },
  {
    aside: 'tool.connect',
    for: 'style.line.ink',
    when: 'while the other can run',
    upTo: ['line'],
    why: 'With a connector selected "line" is that line: its colours lead, as they always did. With shapes selected too, Enter drew a connector between every one of them.',
  },
  {
    aside: 'tool.connect',
    for: 'insert.connectTo',
    when: 'while the other can run',
    upTo: A_CONNECTOR,
    why: 'With one shape selected a connector is drawn from it by the other shape\'s name, which needs no pointer: the connector tool waits for a drag.',
  },
  {
    aside: 'tool.connect',
    for: 'insert.connectTo',
    when: 'while the other can run',
    upTo: TO_ANOTHER_SHAPE,
    thenAName: 'and nothing else',
    why: 'With one shape selected "arrow to" goes on to the other shape\'s name ("arrow to the reviewer"), which that dialog asks for. "arrow" is the pointer\'s tool too: its row led from the "t" on, and Enter armed a tool that waits for a drag. Nothing but the name follows those words: the row leads while it is typed (the pointer\'s tool led again at "arrow to t"), and the dialog begins with the name, so that the shape it marks is the one that was named.',
  },
  {
    aside: 'tool.connect',
    for: 'insert.connector',
    when: 'while the other can run',
    upTo: A_CONNECTOR,
    why: 'With several shapes selected a connector means the one between them: the connector tool waits for a drag.',
  },
  {
    aside: 'shape.putIn',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['put'],
    why: '"pu" and "put" are on their way to "pull request" and to "put the window back" as much as to "Put in…", whose title is the shortest that begins with them: it took the first row from the shape of the pull request, from the command that gives the usual numbers back while a factory is built, from the one that puts the window back as it opens in Story, Simulate and Observe, and from Bottleneck\'s own row. What led before it came leads again in every view, and "Put in…" stands right under it; from "put i" on the words are its own and it leads.',
  },
  {
    aside: 'shape.putIn',
    for: 'insert.concept.agent-runtime',
    when: 'whether or not the other can run',
    upTo: ['agent runtime'],
    why: '"agent runtime" is the shape of that name, as it always was; "Put in…" is asked for by the words too (./alsoSaid.ts: an agent runtime is a zone it can put round what is selected) and stands right under the shape. In a view that is not Build a command typed whole stands before a shape typed whole: the shape leads all the same.',
  },
  {
    aside: 'shape.putIn',
    for: 'insert.zone',
    when: 'whether or not the other can run',
    upTo: ['zone'],
    why: '"zone" is the outline Zone, as it always was; "Put in…", asked for by the word too, stands right under it.',
  },
  {
    aside: 'shape.putIn',
    for: 'insert.concept.boundary',
    when: 'whether or not the other can run',
    upTo: ['boundary'],
    why: '"boundary" is the shape Boundary, as it always was; "Put in…", asked for by the word too, stands right under it.',
  },
  {
    aside: 'flags.next',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['go to the next f', 'next f', 'the next f', 'next thing', 'changed'],
    inBasicToo: true,
    why: 'The command that leads to the next thing somebody else changed has the shortest title that begins with "go to the next", its second line says "next thing" and its keywords say "changed": on the way to "go to the next f", for "next f", "the next", "next thing" and "changed" it took the first row from the commands that lead to the finding, the breakpoint and the problem of a story that comes next, from the one that selects the shape that comes next, from the step of a run, and from the one that downloads what was repaired, greyed or not. What led before it came leads again and it stands right under; from "next fl" on the words are its own. In Basic too: the command is new there as well.',
  },
  {
    aside: 'flags.clear',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['clear', 'changed'],
    inBasicToo: true,
    why: 'The command that takes the flags off everything others changed has the shortest title that begins with "clear", and its keywords say "changed": it took the first row, in both interfaces, from the row that led for "clear" before it came (the command that takes every breakpoint away, where the list has it) and from the one that downloads what was repaired, greyed or not. What led leads again and it stands right under, after its twin where both stood above; from "clear f" on the words are its own. In Basic too: the command is new there as well.',
  },
  {
    aside: 'startEnd.start',
    for: 'view.startView',
    when: 'whether or not the other can run',
    from: 'set st',
    upTo: ['set start'],
    inBasicToo: true,
    why: '"set start" names the view a drawing opens with, and the command that keeps the view in hand for that led from "set st" on. The command that marks the selected shapes as the place a run starts at has a title that begins with those two words, and took the row. From "set st" up to "set start" the command of the view leads again and it stands right under; "set s" before, and "set start p" after, are its own. In Basic too: both commands are of both interfaces.',
  },
  {
    aside: 'startEnd.start',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['set', 'point'],
    inBasicToo: true,
    why: 'The command that marks the selected shapes as the place a run starts at has a short title that begins with "set" and ends with "point": for "set" alone and for "point" it stood, with its twin, above the row that led before the two came, greyed or not. That row leads again; a command that came before them and stood right under it stays there; the two stand under those. From "set s" on, and for "start point", the words are its own. In Basic too: the command is new there as well.',
  },
  {
    aside: 'startEnd.end',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['set', 'point', 'checked'],
    inBasicToo: true,
    why: 'The command that marks the selected shapes as the place a run ends at has the shortest title that begins with "set", and it ends with "point": for "set" alone and for "point" it took the first row from the row that led before it came, greyed or not; and by its keyword "checkered" it took "checke", one letter before "checked", from the commands of the ticked layers. That row leads again; a command that came before and stood right under it stays there; this one and its twin stand under those. From "set e" on, and for "end point", the words are its own. In Basic too: the command is new there as well.',
  },
  {
    aside: 'shape.coloursAsDrawn',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['colours a', 'draw', 'as draw'],
    inBasicToo: true,
    why: 'The command that gives a recoloured icon back the colours it was made in has the shortest title that begins with "col" and says "as" and "drawn": it took the first row for "col" to "colou", for "colours" and "colours a", for "dra" and "draw" and for "as d" to "as draw" from the rows that led before it came (a connector\'s first colour, the theme, the canvas\'s chooser, the lesson on drawing, the download of the file as it was found, the comparison of a run), greyed or not. Those rows lead again and it stands right under them. "colours as", "drawn" and "as drawn" are its own words: it leads. In Basic too: the command is new there as well.',
  },
  {
    aside: 'shape.colours',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['colours a'],
    inBasicToo: true,
    why: 'The command that opens the chooser of a shape\'s two colours says "colours" in its title: with the command above it out of the way it would lead for "colours" and "colours a", where the theme and the canvas\'s chooser led before either came. They lead again, and the two stand under them in the order of this table. In Basic too.',
  },
  {
    aside: 'aws.standsFor',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['say what th', 'what this shape s', 'stands f', 'stand for', 'in aws', 'bind', 'arn', 'aws'],
    why: 'The two commands of the live AWS are of AI factory alone. The one that says what a shape stands for is asked for by "bind", "arn" and "aws" (wordings of ./alsoSaid.ts), which led with the sheet of the keys, the lesson of the open view and the shape of an AWS account; and by the words of its title it took the first row for "what this" from the row that says what the thing under the pointer is. Those rows lead again and the command stands right under them; its own phrase, typed further, leads with it.',
  },
  {
    aside: 'aws.playRecorded',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['play the re', 'play re', 'recorded re', 'replay'],
    why: 'The two commands of the live AWS are of AI factory alone. The one that plays the recorded request is asked for by "replay" (a wording of ./alsoSaid.ts), which led with a shape; and by the words of its title it took the first row for "play the r" from the row that plays the work, and for "recorded r" from the row that opens a run that was saved. Those rows lead again and the command stands right under them; its own phrase, typed further, leads with it.',
  },
  {
    aside: 'file.recent.all',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['recent diagrams', 'diagrams', 'all', 'all diagram'],
    inBasicToo: true,
    why: 'The command that opens the whole list of what was opened lately has ONE NAME, the words of its row in the menu and of its dialog, and that title begins with "all" and says "recent" and "diagrams": it took the first row for "recent diagrams" and "diagrams" from the row that opens the newest diagram again, for "all" from the row that selects everything (which can run where this one is greyed) and for "all diagram" from the row that gives a diagram to every shape of a kind. Those rows lead again and it stands right under them; "all recent", its own words, leads with it.',
  },
  {
    aside: 'settings.zoneWalls',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['thicker', 'thinner', 'frame', 'sandbox'],
    inBasicToo: true,
    why: 'The command that opens the setting of how large a zone is walled is asked for by the words "frame" and "sandbox" (wordings of ./alsoSaid.ts), which led with the row that frames the selection and with the shape of that name; and by its keywords it took the first row for "thicker" and "thinner" from the rows that make a shape taller and shorter, which can run with a shape selected. Those rows lead again and it stands right under them. "wall" is its own word (ruled) and leads with it.',
  },
  {
    aside: 'insert.asPicture',
    for: 'explain.showPicture',
    when: 'while the other can run',
    upTo: ['picture'],
    inBasicToo: true,
    why: 'With a shape or a connector in hand whose explanation has a picture, "picture" is the row that shows that picture large, as it was before the command that chooses a picture for the canvas came. The chooser can always run and stands right under the command that adds a drawing flat, so the pair under this one, for the row under it, would hand it the first row. This pair is asked first: the row that shows the picture large leads, and the two stand under it as the list has them. With no such picture in hand it does not hold and the chooser leads; "canvas picture", its own words, leads with it always.',
  },
  {
    aside: 'insert.asPicture',
    for: 'explain.showPicture',
    when: 'while the other can run',
    upTo: ['a picture'],
    from: 'a picture',
    inBasicToo: true,
    why: '"a picture", whole, is "picture": with a picture of an explanation in hand the row that shows it large leads, as it did before the chooser of a canvas picture came, whose title says "a" too. Not on the way to the word: the rows of "a pictu" are other rows, and this pair lifts nothing over them.',
  },
  {
    aside: 'insert.asPicture',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['picture', 'inst', 'add a picture', 'add picture', 'insert picture'],
    inBasicToo: true,
    why: 'The four commands of a person’s own shapes are found by everyday words of their titles and keywords, and three of them are greyed until a shape of one’s own is selected or a drawing has just lost something: the one that adds a drawing flat took the first row for "picture" from the row that shows an explanation’s picture large, and for "add a picture", "add picture" and "insert picture" from the rows that add one. Those rows lead again and the command stands right under them; its own phrase, typed further, leads with it.',
  },
  {
    aside: 'insert.myShapes',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['my', 'shapes', 'custom shap', 'reuse'],
    inBasicToo: true,
    why: 'The four commands of a person’s own shapes are found by everyday words of their titles and keywords, and three of them are greyed until a shape of one’s own is selected or a drawing has just lost something: the one that opens them took the first row for "my" from the row that connects a person’s agent, and in Basic for "shapes" from the row that unlocks every shape. Those rows lead again and the command stands right under them; its own phrase, typed further, leads with it.',
  },
  {
    aside: 'insert.keepShape',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['keep', 'reuse', 'my'],
    inBasicToo: true,
    why: 'The four commands of a person’s own shapes are found by everyday words of their titles and keywords, and three of them are greyed until a shape of one’s own is selected or a drawing has just lost something: the one that keeps a shape took the first row for "keep" from the row that keeps one layer in view, and for "reuse" from the row that gives a diagram to every shape of a kind. Those rows lead again and the command stands right under them; its own phrase, typed further, leads with it.',
  },
  {
    aside: 'insert.unkeepShape',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['take out of', 'kept', 'library', 'remove from', 'my'],
    inBasicToo: true,
    why: 'The four commands of a person’s own shapes are found by everyday words of their titles and keywords, and three of them are greyed until a shape of one’s own is selected or a drawing has just lost something: the one that forgets a kept shape took the first row for "take out" from the row that takes a step from a run (which can run where this one cannot), for "kept" from the download of what was set aside and for "library" from the row that inserts a service of AWS. Those rows lead again and the command stands right under them; its own phrase, typed further, leads with it.',
  },
  {
    aside: 'diagram.keptLinked',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['kept'],
    inBasicToo: true,
    why: 'The command that lists the copies of linked diagrams that the workspace keeps begins its title with "kept", which led with the download of what was set aside and, right under it, the command that forgets a kept shape. Those rows lead again for "kept" alone and the command stands right under them; its title typed further ("kept c") leads with it.',
  },
  {
    aside: 'phase.start',
    for: 'insert.concept.factory-stage',
    when: 'whether or not the other can run',
    upTo: ['phase'],
    from: 'phase',
    why: 'The word alone is the other name of a shape of the library, which led before the commands of the phases came: the shape leads again, and the command that gives a drawing its phases, asked for by the word (./alsoSaid.ts), stands right under it. From the word whole, and no further: "phases" and a title typed out lead with the commands.',
  },
  {
    aside: 'roadmap.show',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['timeline', 'what changes', 'plan', 'numbers', 'compare phases'],
    inBasicToo: true,
    why: 'The command of the roadmap is asked for by "timeline" and by "what changes" (wordings of ./alsoSaid.ts), and each led with another row before it came: the dock of a run, the trace in Observe, the view Observe in Basic; the comparison of two runs, and in Simulate the what-if. Those rows lead again and the command stands right under them.',
  },
  {
    aside: 'phase.takeBack',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['what changes'],
    inBasicToo: true,
    why: 'The title of the command that takes back what shapes change in a phase says "what changes": in Basic, where every row that the two words find waits, it would lead them. The row that led leads again, with the command of the roadmap right under it, and this command stands under both.',
  },
  {
    aside: 'phase.comesIn',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['comes in with'],
    unless: 'phase.comesIn',
    why: 'The command that says with which phase the selected shapes come in is asked for by the three words (./alsoSaid.ts), and the row that says what the thing under the pointer is led for them before it came. WHILE THE COMMAND CANNOT RUN (the drawing has no phases, or nothing is selected) that row leads again and the command stands right under it. On a drawing with phases, with something selected, the words are the name of the field and the command leads. The pair is held off by its own command while that can run.',
  },
  {
    aside: 'file.patterns',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['start from a', 'questions', 'from', 'reference'],
    inBasicToo: true,
    why: 'The command that opens the gallery of patterns has a title that begins with "start from" and keywords that are everyday words: it took the first row for "start" from the row that begins a new chat, for "start from" from the row that plays all the work from its beginning, for "questions" and "from" from shapes of the library, and for "reference" from the sheet of the keys. Those rows lead again and it stands right under them. "pattern", "patterns" and "reference factory" lead with it.',
  },
  {
    aside: 'decisions.add',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['decision', 'add a', 'why', 'trad', 'record'],
    inBasicToo: true,
    why: 'The three commands of the decisions recorded on a drawing share keywords that are everyday words: the one that adds a decision is asked for by "decision" (a wording of ./alsoSaid.ts), which is the shape of that name; and it took the first row for "add a" from the row that adds an extension, for "why" and "trad" from shapes and, in Basic, for "record" from a shape. Those rows lead again and the command stands right under them, in the order the three came.',
  },
  {
    aside: 'decisions.open',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['decision', 'why', 'trad', 'record'],
    inBasicToo: true,
    why: 'The three commands of the decisions recorded on a drawing share keywords that are everyday words: the one that opens them all is asked for by "decision" (a wording of ./alsoSaid.ts), which is the shape of that name; with the first out of the way it led "why", "trad" and, in Basic, "record". Those rows lead again and the command stands right under them, in the order the three came.',
  },
  {
    aside: 'decisions.copy',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['copy de', 'copy the de', 'why', 'trad', 'record'],
    inBasicToo: true,
    why: 'The three commands of the decisions recorded on a drawing share keywords that are everyday words: the one that copies them as text is greyed while a drawing has none, and took the first row for "copy d" and "copy de" from the rows that duplicate a layer or a shape and copy a step’s numbers, which can run. Those rows lead again and the command stands right under them, in the order the three came.',
  },
  {
    aside: 'deliver.document.save',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['document', 'markdown'],
    inBasicToo: true,
    why: 'The commands of the document of a design lead once "document" is typed, and the word alone led with the export of a drawing as a PDF before they came: that row leads again and the two stand right under it. The two words together lead with them.',
  },
  {
    aside: 'deliver.document',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['document', 'markdown'],
    inBasicToo: true,
    why: 'The commands of the document of a design lead once "document" is typed, and the word alone led with the export of a drawing as a PDF before they came: that row leads again and the two stand right under it. The two words together lead with them.',
  },
  {
    aside: 'teams.set',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['set', 'set the t', 'the', 'swimlane', 'assign', 'lane', 'ownership', 'owns'],
    why: 'The command that gives the selected shapes a team has the shortest title that begins with "set" and keywords that are everyday words: it took the first row for "set" from the row that sets a breakpoint, for "set t" and "set the" from the rows that say how long a step takes, set the start view and set an agent up, for "swimlane" from the row that inserts a zone, and for "assign", "lane" and "ownership" from shapes. Those rows lead again and it stands right under them, after the commands that came before it.',
  },
  {
    aside: 'teams.set',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['team'],
    unless: 'teams.set',
    why: 'The command that gives the selected shapes a team has the shortest title that begins with "set" and keywords that are everyday words: "team" is its own word WHERE IT CAN RUN, with a shape selected (the road a person takes: the list, "team", Enter). With nothing selected it is greyed and Enter would do nothing where the shape of that name led and can be inserted: the shape leads again there and the command stands right under it. The pair is held off by its own command while that can run.',
  },
  {
    aside: 'insert.concept.teams',
    for: 'factory.lens.teams',
    when: 'whether or not the other can run',
    upTo: ['teams'],
    from: 'teams',
    why: '"teams", typed whole, is what the shapes are asked to show: the lens that came with the model of teams leads, and the shape of that name, which led and is the longer way to the same thought, stands right under it. From "teams" and not on the way to it: "team" is the command of a shape’s team or the shape.',
  },
  {
    aside: 'arrange.lanes.team',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['lane'],
    why: 'The commands of the lanes lead once a word of theirs is typed, and "lane" alone is the other name of a shape, which led with a shape of the library before any command of the teams came: that row leads again, and the commands of the lanes stand under it, after the command that gives shapes a team (it came before them). "by lane" and "lanes" lead with them.',
  },
  {
    aside: 'arrange.lanes.back',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['lane'],
    why: 'The commands of the lanes lead once a word of theirs is typed, and "lane" alone is the other name of a shape, which led with a shape of the library before any command of the teams came: that row leads again, and the commands of the lanes stand under it, after the command that gives shapes a team (it came before them). "by lane" and "lanes" lead with them.',
  },
  {
    aside: 'observe.look.between',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['handoffs'],
    why: 'The command that highlights where work passes from one team to another is found by "handoffs", and so was the command that gives a connector its next role, which led for the word before this one came: that row leads again in every view and this command stands right under it.',
  },
  {
    aside: 'insert.file',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['any', 'upload a file', 'upload file', 'your', 'obj', 'choose a fil', 'drag an'],
    inBasicToo: true,
    why: 'The command that takes a file of any kind from a person’s computer has a title of everyday words and twenty keywords: it took the first row for "any" from the row that goes to a thing by its name, for "upload a file" and "upload file" from the row that adds a drawing of one’s own, for "your" from the row that gives an agent its own shape, and for "obj" from a shape of the library. Those rows lead again and it stands right under them. Its own phrases lead with it.',
  },
  {
    aside: 'file.download',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['download the file', 'download file', 'held', 'stored'],
    unless: 'file.download',
    inBasicToo: true,
    why: 'The command that saves the file a shape holds has the shortest title that begins with "download". WHILE IT CANNOT RUN (no shape that holds a file is selected) it stands under the row that led before it came: the row that saves the list of what was repaired, the marks of work that waits, a shape of the library. The pair is held off by its own command while that can run.',
  },
  {
    aside: 'file.download',
    for: THE_ROW_UNDER_IT,
    when: 'while the other can run',
    upTo: ['download the file', 'download file', 'held', 'stored'],
    inBasicToo: true,
    why: 'The command that saves the file a shape holds has the shortest title that begins with "download". WHILE IT CAN RUN it steps aside only for a row that can run too: a row that cannot run is not kept above one that can (with a file’s shape selected its title typed and Enter saves it; the greyed row of the repaired list stands under it).',
  },
  {
    aside: 'settings.cardStay',
    for: 'explain.write',
    when: 'while the other can run',
    upTo: ['tooltip'],
    inBasicToo: true,
    why: 'The command that opens the setting of how long a shape’s card stays is found by everyday keywords: with a shape selected the row that adds an explanation can run and led "tooltip" before it came: it leads there, the command right under it. With nothing selected that row cannot run and the command leads.',
  },
  {
    aside: 'settings.cardStay',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['hover', 'stays', 'card', 'map'],
    inBasicToo: true,
    why: 'The command that opens the setting of how long a shape’s card stays is found by everyday keywords: it took the first row for "hover" from the row that lifts a shape up, for "stays" from the row that clears what was opened lately, for "card" from the rows of a card (the one of a piece of work, the one that says what a shape is) and for "map" from that last row. Those rows lead again and it stands right under them. "minimap", "small map" and "mini map", for which nothing a person means was found, lead with it.',
  },
  {
    aside: 'style.fontSmaller',
    for: 'settings.textSmaller',
    when: 'while it cannot run',
    upTo: ['smaller text', 'smaller'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. Where the interface’s text is larger than usual the command that makes it smaller can run, and with nothing selected the row that makes a shape’s text smaller cannot: that row steps aside for it. With a shape selected the shape’s row leads, as always.',
  },
  {
    aside: 'settings.textSize',
    for: 'style.fontLarger',
    when: 'while the other can run',
    upTo: ['larger text', 'bigger text', 'increase font', 'increase font size'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. The command that opens the size is asked for by the words of making text larger (./alsoSaid.ts), so that it is there to run where nothing else can; with a shape selected the row that makes the shape’s text larger can run and led: it leads.',
  },
  {
    aside: 'settings.textSize',
    for: 'settings.textLarger',
    when: 'while the other can run',
    upTo: ['larger text', 'bigger text', 'increase font', 'increase font size'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. While the interface’s text can still grow the command that makes it larger is what those words mean: it leads, the command that opens the size right under it. At the largest size it cannot run, and the command that opens the size leads: the first row that runs.',
  },
  {
    aside: 'style.fontSmaller',
    for: 'settings.textSize',
    when: 'while it cannot run',
    upTo: ['font', 'font size', 'text size'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. With nothing selected the row that makes a shape’s text smaller cannot run, and Enter on it did nothing: it steps aside for the command that opens the size of the interface’s text, which can. With a shape selected it leads, as always.',
  },
  {
    aside: 'style.fontLarger',
    for: 'settings.textLarger',
    when: 'while it cannot run',
    upTo: ['bigger text', 'larger text', 'increase font', 'increase font size'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. With nothing selected the row that makes a shape’s text larger cannot run: it steps aside for the command that makes the interface’s text larger, which can. With a shape selected it leads, as always.',
  },
  {
    aside: 'style.fontLarger',
    for: 'settings.textSize',
    when: 'while it cannot run',
    upTo: ['increase font size', 'larger text', 'bigger text', 'increase font'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. At the largest size neither the row that makes a shape’s text larger (nothing is selected) nor the command that makes the interface’s text larger can run: the greyed row steps aside for the command that opens the size, which can.',
  },
  {
    aside: 'settings.textSize',
    for: 'style.fontSmaller',
    when: 'while the other can run',
    upTo: ['text size'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. With a shape selected the row that makes its text smaller can run and led "text size" before these commands came: it leads, the command right under it.',
  },
  {
    aside: 'settings.textSize',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['accessibility'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. "accessibility" led with the row of the single keys before they came: it leads again, the command that opens the size right under it.',
  },
  {
    aside: 'settings.textUsual',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['accessibility', 'usual'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. "usual" and "accessibility" led with other rows before they came: those lead again, the command under them.',
  },
  {
    aside: 'settings.textLarger',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['accessibility', 'larger'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. "larger" led with the row that makes a shape’s text larger where that can run: it leads there, the command right under it.',
  },
  {
    aside: 'settings.textSmaller',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['accessibility', 'smaller'],
    inBasicToo: true,
    why: 'The commands of the size of the interface’s text and the rows of a shape’s own text answer the same words. "smaller" led with the row that makes a shape’s text smaller: it leads where it can run, the command right under it.',
  },
  {
    aside: 'edit.options',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['options', 'option'],
    unless: 'edit.options',
    inBasicToo: true,
    why: 'The command that opens the options of the selected shape has the shortest title that begins with "option", and the word is a keyword of the row that opens a person’s own choices, which led it. WHILE THE COMMAND CANNOT RUN (nothing is selected) that row leads again and the command stands right under it; with a shape selected the command can run, is what the person means, and leads. The pair is held off by its own command while that can run.',
  },
  {
    aside: 'edit.options',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['fields', 'detai'],
    inBasicToo: true,
    why: 'The command that opens the options of the selected shape took the first row for "fields" from the row that goes to the properties panel and for "detai" from the rows of a diagram inside a shape: those lead again and it stands right under them. "details", its own word, leads with it.',
  },
  {
    aside: 'edit.text',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['rename'],
    unless: 'edit.text',
    inBasicToo: true,
    why: 'The command that edits the name of the one selected thing has a title that is the word itself, and it waits for one thing selected: with nothing selected, or several things, it cannot run, and the word led with the row that names the layer in hand. That row leads again there and the command stands right under it; with one thing selected the command can run and leads, as it did. The pair is held off by its own command while that can run.',
  },
  {
    aside: 'settings.scrollZooms',
    for: THE_ROW_UNDER_IT,
    when: 'while the other can run',
    upTo: ['scr'],
    inBasicToo: true,
    why: 'The three commands of what scrolling on the diagram does have titles that begin with "scrolling": they took the first rows for "scr" from the row of the whole screen. That row leads again and the three stand right under it; from "scro" on, the word is theirs and they lead.',
  },
  {
    aside: 'settings.scrollByDevice',
    for: THE_ROW_UNDER_IT,
    when: 'while the other can run',
    upTo: ['scr', 'mouse', 'track pad', 'pad'],
    inBasicToo: true,
    why: 'The command that lets scrolling go by the device names a mouse and a track pad in its title: it took the first row for "mouse", "track pad" and "pad" from the row of a person’s own choices, which those words are keywords of, and for "track p" with a shape selected from the row that marks what leaves it. Those rows lead again and it stands right under them; a greyed row is not kept above it.',
  },
  {
    aside: 'settings.scrollPans',
    for: THE_ROW_UNDER_IT,
    when: 'while the other can run',
    upTo: ['scr', 'track pad', 'pad', 'as o'],
    inBasicToo: true,
    why: 'The command that makes scrolling pan says "as on a track pad" in its title: with the command that goes by the device it stood above the row of a person’s own choices for "track pad" and "pad", and it took "as o" from rows that say those letters as words. Those rows lead again and it stands right under them; a greyed row is not kept above it.',
  },
  {
    aside: 'phase.start',
    for: 'factory.view.phases',
    when: 'whether or not the other can run',
    upTo: ['phases', 'phases view'],
    from: 'phases',
    inBasicToo: true,
    why: 'The view of the phases is what the two words name: the command that goes to it leads, and the command that gives a drawing its phases, which is asked for by them too (./alsoSaid.ts), stands right under it. AND THE WORD ALONE IS THE VIEW’S NAME: that command was once titled by it (src/commands/oldTitles.ts keeps a renamed command findable by its old title), and a title typed to the letter would lead: it steps aside for the view’s command there too. From the word whole, and no further than the two.',
  },
  {
    aside: 'phase.start',
    for: 'roadmap.show',
    when: 'whether or not the other can run',
    upTo: ['roadmap'],
    inBasicToo: true,
    why: 'In Basic the command of the roadmap rests, greyed, and the commands of the phases can run: the word “roadmap” would lead with the command that gives a drawing its phases, and Enter would change the drawing where the typing asked for a look. The command of the roadmap leads as it did and says where it belongs; the other stands right under it.',
  },
  {
    aside: 'whatIs.open',
    for: 'phase.comesIn',
    when: 'while the other can run',
    upTo: ['comes in with'],
    from: 'come in',
    askedAlone: true,
    why: 'ON A DRAWING WITH PHASES, with something selected, "come in", "comes in", "come in with" and "comes in with" are the name of the field that says with which phase a shape comes in: the command of that field leads, and the row that says what the thing under the pointer is, which led them, stands right under it. From "come in" on: the letters before it are what they were. Where the command cannot run (no phases, nothing selected) that row leads and the list is what it was, to the row.',
  },
  {
    aside: 'phase.always',
    for: 'phase.comesIn',
    when: 'while the other can run',
    upTo: ['set phase'],
    from: 'set phase',
    why: '"set phase" on a drawing with phases, with something selected, means the field that says with which phase a shape comes in: its command leads, and the row that puts the selected shapes in every phase, which led by the letters of its title, stands right under it. Where the command cannot run the list is what it was.',
  },
  {
    aside: 'phase.window',
    for: THE_ROW_UNDER_IT,
    when: 'while the other can run',
    upTo: ['window', 'show wi', 'window bar'],
    why: 'The command that shows the phases’ window, WHILE IT CAN RUN (the window is not in sight), steps aside only for a row that can run too: the row that puts a window back keeps "windo" and "window", the rows of the views keep "show wi", the row that moves the keyboard keeps "window bar" (the two nouns the commands share); the command stands right under each. No word of hiding finds it (its keywords are its own verbs). While it cannot run it stands behind everything (its family).',
  },
  {
    aside: 'phase.windowHide',
    for: THE_ROW_UNDER_IT,
    when: 'while the other can run',
    upTo: ['window', 'hide p', 'window bar'],
    why: 'The command that hides the phases’ window, WHILE IT CAN RUN (the window is in sight), steps aside likewise: "windo" and "window" stay with the row that puts a window back, "window bar" with the row that moves the keyboard, "hide p" with the row that hides the interface, and the command stands right under each. No word of showing finds it: its keywords are its own verbs and its second line names the chip it leaves without one, so it needs no wording of "show". "hide" alone, where the row above it cannot run, stays with it: in that view Enter hides the window, which is what a person there means.',
  },
  {
    aside: 'phase.window',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['back as before'],
    why: 'The command that shows the phases’ window says "bring back" among its keywords, and the phases’ own words say "as" and "before": with the window away every word of "back as before" found it whole, and it led where the row that steps a run back leads (./firstRows.ts pins it), from "back as be" on. That row leads again, greyed or not, and the command stands right under it: Enter on a phrase that names no phase and no window does not show one.',
  },
  {
    aside: 'phase.everything',
    for: 'phase.window',
    when: 'while the other can run',
    upTo: ['show phases'],
    from: 'show phases',
    why: '"show phases" is what the chip of the phases’ window says: while the window is not in sight the command that shows it leads, and the row that shows every phase together, which led, stands right under it; its own words ("show all phases") lead with it as before. With the window in sight that command cannot run (a person who types "show" does not mean "hide"), and with no phases neither: the row that led leads.',
  },
  {
    aside: 'factory.view.phases',
    for: 'phase.window',
    when: 'while the other can run',
    upTo: ['open phases'],
    from: 'open phases',
    why: '"open phases" while the phases’ window is not in sight means the window: the command that shows it leads, and the row that goes to the view stands right under it. With the window in sight, or with no phases, that command cannot run: the row that goes to the view leads as before.',
  },
  {
    aside: 'voice.listen',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['talk'],
    inBasicToo: true,
    why: 'The command that lets a person speak to the agent cannot run where no microphone is at hand. Its title begins with "talk", and the word led with a shape of the library before it came: that shape leads again and the command stands right under it; its title typed further leads with it. In Basic too: the command is in its list as well.',
  },
  {
    aside: 'voice.listen',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['dictate', 'speak', 'speech', 'say', 'hands free', 'talk to the agent'],
    unless: 'voice.listen',
    inBasicToo: true,
    why: 'The command that lets a person speak to the agent cannot run where no microphone is at hand. Its own words ("dictate", "speak", "speech", "say", "hands free", its title) lead with it WHILE IT CAN RUN; while it cannot, Enter on it would do nothing where a row that can run led: that row leads and the command stands right under it. The pair is held off by its own command while that can run. In Basic too: the command is in its list as well.',
  },
  {
    aside: 'voice.listen',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['voice', 'listen', 'hear'],
    why: 'The command that lets a person speak to the agent is asked for by "voice", "listen" and "hear" too (./alsoSaid.ts). Each led before it came: a shape of the library for the first two, the row of the hearing’s set-up for the third. Those rows lead as they did and the command stands right under them, whether or not it can run.',
  },
  {
    aside: 'diagram.goOutside',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['go to a shape o', 'outsid', 'go out', 'exit', 'leave the diagram'],
    unless: 'diagram.goOutside',
    inBasicToo: true,
    why: 'The command that goes from inside a diagram to a shape outside it has a title that begins with the words of going to a shape by its name: it took the first row for "go to a s" up to "go to a shape o" from the row that goes to a thing by its name, for "outs" to "outsid" from the row that steps out of a piece of work, and for "go out" from the row that goes up to the first diagram; and "exit", "leave" and "leave the diagram" ask for it too (./alsoSaid.ts). WHILE IT CANNOT RUN (no diagram inside a shape is open, or none of its ways leads out) those rows lead as they did and it stands right under them. The pair is held off by its own command while that can run.',
  },
  {
    aside: 'diagram.goOutside',
    for: THE_ROW_UNDER_IT,
    when: 'while the other can run',
    upTo: ['go to a shape o', 'outsid', 'go out', 'exit', 'leave the diagram'],
    inBasicToo: true,
    why: 'The command that goes from inside a diagram to a shape outside it, WHILE IT CAN RUN, steps aside only for a row that can run too: the row that goes to a thing by its name keeps "go to a shape", the row of the whole screen keeps "exit", the row that goes up one diagram keeps "leave the diagram", and the command stands right under each. A row that cannot run is not kept above one that can: where the row that led is greyed (nothing selected to leave out of a run, no run that is being stepped) the command leads; its title typed further leads with it.',
  },
  {
    aside: 'agent.connect',
    for: 'diagram.goOutside',
    when: 'while the other can run',
    upTo: ['outside'],
    from: 'outside',
    inBasicToo: true,
    why: '"outside" typed inside a diagram that has a way out means the shapes outside it: the command that goes to one leads, and the row that says how an agent of a person’s own reaches the app, found by its keyword and first before, stands right under it. Where the command cannot run (no diagram inside a shape is open, or none of its ways leads out) that row leads as it did.',
  },
  {
    aside: 'story.note',
    for: 'story.addStep',
    when: 'while the other can run',
    upTo: ['add a step'],
    why: '"add a step" typed in Story means what the button "Add a step" of the Story tab does, the next step: the row that adds a step that is only a caption led from "add a s" on, because its title holds the typed words, and Enter added a caption. With no next step to add that row leads as it did. A word after them is on its way to the caption\'s own title ("add a step that is only"), and it leads there.',
  },
  {
    aside: 'agent.chooseFolder',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['directory'],
    inBasicToo: true,
    why: 'The command that goes to the folder the agent works in has "directory" among its own words, and a command’s own word leads. Before it came "directory" led with the shape "Folder" (the word is in that shape’s second line) and Enter armed the shape; with the command first, Enter on a server that starts the agent in no folder ends in a sentence that there is none. The shape leads as it did, in both interfaces, and the command stands right under it. "codebase" and "choose folder" lead with the command.',
  },
  {
    aside: 'agent.addFiles',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['add file', 'files'],
    inBasicToo: true,
    why: 'The command that adds files to a message of the chat is titled "Add files to the message", and a title that begins with the typed words leads. Before it came "add file" led with "Add a drawing of your own" and then "Add a file of shapes", and "files" with the shape "Shared filesystem": Enter armed a shape or opened a chooser for a drawing. They lead as they did, in both interfaces, and the command stands right under them. "add files" typed whole leads with the command.',
  },
  {
    aside: 'debug.toBreakpoint',
    for: 'select.byName',
    when: 'while the other can run',
    from: 'jump t',
    upTo: ['jump to'],
    why: 'With a breakpoint set the command that puts a run at the next breakpoint can run, and its title begins with "jump to": it led "jump t" and "jump to", where the command that goes to a shape by its name led. A person who types "jump to" is on the way to a name, so the command that goes by a name leads as it led and the jump stands right under it. "jump" alone and "jump to the" lead where their names put them.',
  },
  {
    aside: 'debug.watchAway',
    for: 'debug.watch',
    when: 'while the other can run',
    why: 'A watch window is thought of as a debug window: at a stop with the window away "debug window" led with the greyed "Put the watch window away" and Enter did nothing. The two are one window’s commands and exactly one of them can run at any moment; with "watch" not typed both stand behind, and there their names put the one with "window" in its title first. So wherever the greyed one would lead and the other can run, the other leads and the greyed one stands right under it. Neither a pair for words nor one whose row changes the drawing: it has no end because no typing that finds both means the one that cannot run. With the window in sight the one that can run leads by its title already; with no run at a stop both are greyed and stand as they stood.',
  },
  {
    aside: 'view.windowBack',
    for: 'debug.breakpoints.clearAll',
    when: 'while the other can run',
    from: 'put',
    why: '"Clear all breakpoints" says how what it took comes back ("… puts them back."), and until a breakpoint is next set or cleared its command is the one that puts them back, under the title "Put the cleared breakpoints back". A person who then typed the message’s verb met "Put the window back as it opens" first, by the shorter title, and Enter took the run off the stage. From "put" on, whatever lists both leads with the breakpoints’ command while it can run, and the window’s row stands right under it. A beginning and no end: the verb is what the two titles and the message share, and nothing typed after it means the row that takes the run away while the other is listed; the window’s own words ("window", "back as it opens") lead with its row as they did. ONE COMMAND WITH TWO TITLES: while breakpoints stand it is "Clear all breakpoints", which no typing that begins "put" finds, so the pair does nothing then. "put" alone is what it was: "Put in…" steps aside there for the row under it, and a list takes one step.',
  },
  {
    aside: 'diagram.updateLinked',
    for: 'diagram.checkLinked',
    when: 'whether or not the other can run',
    inBasicToo: true,
    why: 'With an update known, "linked" typed whole led with "Update the linked diagram", the shortest title of the three commands about the kept copy of a linked diagram, and Enter took the update where a person may have asked for the check or for the Diagram shape. The update changes which copy is kept and the check only asks, so the check goes first wherever a typing lists both, in both interfaces; a typing that says "update" does not list the check and leads with the update.',
  },
  {
    aside: 'theme.next',
    for: 'style.cycleDash',
    when: 'while the other can run',
    upTo: ['next'],
    inBasicToo: true,
    why: '"Next icon set" is a shorter title than "Next shape theme", which the step had, and among titles that begin with a typing the shorter leads: on a plain diagram with a connector selected it led "nex" and "next", where the connector’s own "Next dashes" led, and Enter drew the whole drawing in the next set. A command of what is selected leads over a command of the whole drawing: the step stands right under the dashes’ command while that can run. With no connector selected the step leads "next" on a plain diagram, as it did.',
  },
  {
    aside: 'theme.next',
    for: 'view.theme',
    when: 'whether or not the other can run',
    upTo: ['switch theme'],
    inBasicToo: true,
    why: 'The commands of the icon sets keep "theme", the word their titles had, as a name (OLD_NAME of ../defs/themeWords.ts), and a name typed whole counts as a title wherever it stands in a typing: "switch theme" led with "Next icon set", where "Switch between dark and light" led while the step was titled "Next shape theme". Dark and light are the theme that is switched: that command goes first for the two words, in both interfaces, and the step stands right under it, as it did. On the way to the two words the step never leads, so the pair holds for them whole alone.',
  },
  {
    aside: 'loop.recursive',
    for: 'loop.while',
    when: 'while the other can run',
    upTo: ['loop', 'logic'],
    why: 'With a connector from a shape to itself selected, "logic" and "loop" list the three commands of what it says, and "Logic: calls itself" led them, the shortest of the three titles: Enter laid the kind that no run goes round. A person who types the word and presses Enter means the kind that runs: "Logic: while … is true", the kind that a run of AI factory goes round, goes first and "Logic: calls itself" stands right under it. Up to the word and no further: "logic c" is on its way to "calls itself". On a plain diagram of the classic UI nothing runs, and its list is what it was; in the simple UI the list reads what is meant on a plain diagram too, and the choice lays the word and its icon there.',
  },
  ...['spec', 'merge', 'deploy', 'binding-change'].map(
    (gate): StepsAside => ({
      aside: `insert.concept.abstract-gate-${gate}`,
      for: THE_ROW_UNDER_IT,
      when: 'whether or not the other can run',
      upTo: ['gate'],
      inBasicToo: true,
      why: 'The names of four gates of the pack of abstract bindings end with "gate", and three of them are shorter than "Approval gate", which led for the word before they came, in Basic too: they stood before it. All four step aside for it and stand under it in the order of their pack. With a word of its own typed before it ("merge gate") each leads.',
    }),
  ),
  {
    aside: 'insert.concept.agent-loop',
    for: 'insert.homeLoop',
    when: 'while the other can run',
    upTo: ['loop'],
    from: 'loop',
    inBasicToo: true,
    why: '"loop" is the word for the loop that runs from one shape out to another and back. Typed whole with one or two shapes selected, where "Add a loop" can run, it leads with that command, and the three shapes with the word in their names stand right under it. In Basic too: Enter would else arm the shape "Agent loop" where a person asked for the thing by its name. On the way to the word, and wherever the command cannot run, that shape leads as it did.',
  },
  {
    aside: 'insert.concept.abstract-station-learn',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['arn'],
    inBasicToo: true,
    why: 'The letters "arn" stand inside "Learn station", a shorter title than those that led for them before the shape came: "Learn this view", with the command of the live AWS that "arn" also asks for right under it, and in Basic "Strands Harness". The shape steps aside and stands under them.',
  },
  {
    aside: 'insert.concept.abstract-gate-binding-change',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['binding'],
    inBasicToo: true,
    why: 'The name "Binding-change gate" begins with "bind" and "binding", which led with the sheet of the keys before the shape came, in Basic too, and "bind" in AI factory with the command of the live AWS right under it. The shape steps aside for those rows and stands under them. With more of its name typed ("binding change") the shape leads.',
  },
  ...(
    [
      ['account', 'account'],
      ['virtual-network', 'network'],
      ['public-subnet', 'public'],
    ] as const
  ).map(
    ([zone, words]): StepsAside => ({
      aside: `insert.concept.cloud-${zone}`,
      for: THE_ROW_UNDER_IT,
      when: 'whether or not the other can run',
      upTo: [words],
      inBasicToo: true,
      why: 'Three zones of the pack "Cloud" are named with a word that led with another row before the pack came, in Basic too. "account" and "network", the last words of "Cloud account" and "Virtual network", led with the zone Boundary: each is its zone\'s own word (the zone\'s row of the families that stand behind), so that the whole name leads with the zone, and typed alone it leads with Boundary as it did. "public", the first word of "Public subnet", led with a resource icon of AWS, which stands behind every other row. Each zone steps aside for the row that led and stands right under it; with more of its name typed ("public s") the zone leads.',
    }),
  ),
  {
    aside: 'insert.concept.aws-context',
    for: 'insert.concept.aws-account',
    when: 'whether or not the other can run',
    from: 'aws account',
    inBasicToo: true,
    why: '"aws account" is the whole name of the zone AWS account. The shape AWS context is found by the same two words, in what it is for, and led for them before the zone came, in Basic too: once the name is typed whole it steps aside for the zone and stands right under it. On the way to the name ("aws ac") and for "aws" or "account" alone it leads where it led.',
  },
  {
    aside: 'insert.concept.net-switch',
    for: 'view.toggleMode',
    when: 'whether or not the other can run',
    upTo: ['switch'],
    inBasicToo: true,
    why: '"switch" is the first word of "Switch 2D / 3D", which led for it before the pack "Network" came, in Basic too, and it is the whole name of the shape Switch. The command keeps its row: the shape steps aside for it and stands right under it. Where the list holds shapes alone the shape leads.',
  },
  {
    aside: 'insert.concept.net-site',
    for: 'insert.concept.aws-site-to-site-vpn',
    when: 'whether or not the other can run',
    from: 'site to',
    inBasicToo: true,
    why: 'The zone Site of the pack "Network" leads once "site", its whole name, is typed. "site to site" is on its way to AWS Site-to-Site VPN, which led for it before the pack came, in Basic too: from "site to" on the zone steps aside for that service and stands under it.',
  },
  ...(['insert.concept.gateway', 'insert.concept.azure-load-balancer'] as const).map(
    (led): StepsAside => ({
      aside: 'insert.concept.net-load-balancer',
      for: led,
      when: 'whether or not the other can run',
      upTo: ['balancer', 'load balance'],
      inBasicToo: true,
      why: 'The shape Load balancer of the pack "Network" leads once its whole name is typed. "balancer" alone and the beginnings of "load balancer" led with API gateway before the pack came and, where that shape is not in the list, with Azure Load Balancer: on the way to its name the shape steps aside for the one of the two that is listed and stands under it.',
    }),
  ),
  {
    aside: 'insert.concept.net-access-point',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['access poin'],
    inBasicToo: true,
    why: 'The beginnings of "access point" led with a resource icon of AWS before the pack "Network" came, in Basic too, and such an icon stands on a later shelf than a shape that stands behind. The shape Access point steps aside for that row and stands under it. With its name typed whole the shape leads.',
  },
  ...(
    [
      ['github-issues', 'issues'],
      ['claude-platform', 'platform'],
    ] as const
  ).map(
    ([service, word]): StepsAside => ({
      aside: `insert.concept.${service}`,
      for: THE_ROW_UNDER_IT,
      when: 'whether or not the other can run',
      upTo: [word],
      inBasicToo: true,
      why: 'Two named services are named with a word that led with another row before their shapes came, in Basic too: "issues", the last word of "GitHub Issues", led with the findings of Build and in Basic with a shape found by an everyday word; "platform", the last word of "Claude Platform", led with the zone Tenant. Each is its shape\'s own word (the shape\'s row of the families that stand behind), so that the whole name leads with the shape, and typed alone it leads with what it led with.',
    }),
  ),
  ...CONTINUUM_PARTS.map(
    ([part, words]): StepsAside => ({
      aside: `insert.concept.${part}`,
      for: THE_ROW_UNDER_IT,
      when: 'whether or not the other can run',
      upTo: words,
      inBasicToo: true,
      why: 'Four parts of AWS Continuum are named with a word that led with another row before the names came, in Basic too: "vulnerabilities" with AWS Inspector, "testing" (from "testi" on) with the part "Shadow Testing" of AWS SageMaker AI, "software su" with AWS Launch Wizard, "threat" and "threats" with AWS GuardDuty. For those typings the part steps aside and stands under what led; for its whole name and every other word of it, it stands where its name puts it.',
    }),
  ),
  {
    aside: 'view.shell.full',
    for: THE_ROW_UNDER_IT,
    when: 'while it cannot run',
    upTo: ['advanced'],
    inBasicToo: true,
    why: '"Advanced" is the name of the way back from the simple UI. While the advanced UI is in use the way back cannot run: greyed, it steps aside for the row that led "advanced" before it had the name, the shape AWS Shield Advanced, on the way to the word and for it whole, in Basic too. Where it can run it leads.',
  },
  {
    aside: 'view.shell.lean',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['change to'],
    inBasicToo: true,
    why: 'The command that goes to the simple UI says the words of the button that runs it, which begin with "Change to", as the titles that change the outline of a shape do. On the way to "change to" and for it whole it steps aside for the row that led before it had those words, and stands right under it, in Basic too; one letter more of its own name and it leads.',
  },
  {
    aside: 'insert.concept.table',
    for: 'insert.concept.task-item',
    when: 'whether or not the other can run',
    upTo: ['ta'],
    inBasicToo: true,
    why: 'The name "Table" begins with "ta" and is shorter than "Task item", which led for those two letters before the shape came, in Basic too. The shape steps aside for it and stands right under it. From the third letter on the typing is on its way to the shape or to the tabs: "tab" leads as it led, "tabl" and "table" lead to the shape.',
  },
  {
    aside: 'insert.concept.metric',
    for: 'view.iso',
    when: 'whether or not the other can run',
    upTo: ['metric'],
    inBasicToo: true,
    why: '"metric" is the end of a word of the title of the command that turns the view to the isometric one, which led for it before the shape Metric came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.counter',
    for: 'flow.counters',
    when: 'while the other can run',
    upTo: ['counter'],
    inBasicToo: true,
    why: '"counter" begins a word of the title of the command that shows the counters of the lines in Basic, which led for it there before the shape Counter came, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it. After "/" the shape leads, and so it does in AI factory, where nothing led.',
  },
  {
    aside: 'insert.concept.rate',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['rate'],
    inBasicToo: true,
    why: '"rate" is a word that the commands that slow a run down and speed it up are found by, and the one that slows it down led for it before the shape Rate came, in Basic too, where it slows the flow. It is also the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.programs-script',
    for: 'agent.liveEvents',
    when: 'whether or not the other can run',
    upTo: ['script'],
    inBasicToo: true,
    why: '"script" is a word that the command that shows the live events of an agent is found by, which led for it before the shape Script came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.programs-process',
    for: 'flow.counters',
    when: 'while the other can run',
    upTo: ['process'],
    inBasicToo: true,
    why: '"process" begins a word that the command that shows the counters of the lines in Basic is found by, which led for it there before the shape Process came, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it. After "/" the shape leads, and so it does in AI factory, where the command is not listed.',
  },
  {
    aside: 'insert.concept.programs-data-file',
    for: 'file.export.json',
    when: 'whether or not the other can run',
    upTo: ['data file'],
    inBasicToo: true,
    why: '"data file" are two words that the command that saves the drawing as a file of data is found by, which led for them before the shape Data file came, in Basic too, and they are the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.programs-log-file',
    for: 'insert.artwork',
    when: 'whether or not the other can run',
    upTo: ['log file'],
    inBasicToo: true,
    why: '"log file" begins two words that the command that adds a picture from a file is found by, which led for them before the shape Log file came, in Basic too, and they are the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.mcp-server',
    for: 'insert.concept.programs-cli-tool',
    when: 'whether or not the other can run',
    from: 'cli tool',
    upTo: ['cli tool'],
    inBasicToo: true,
    why: '"cli tool" is the whole name of the shape CLI tool, and each of its two words is a word that older shapes are found by, so the shape stands behind while either is typed alone. With the name typed whole, Tool or MCP server, which led for those two words before the shape came, steps aside for it and stands right under it, in Basic too. On the way to the name and for "tool" alone it leads as it led.',
  },
  {
    aside: 'insert.concept.data-parts-record',
    for: 'view.record',
    when: 'whether or not the other can run',
    upTo: ['record'],
    unless: 'factory.lens.record',
    inBasicToo: true,
    why: '"record" is a word that the command that records the view is found by, which led for it in Basic before the shape Record came, and it is the whole name of the shape. Where the lens Record is listed and can run, that lens led and this pair does not hold. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes.',
  },
  {
    aside: 'insert.concept.data-parts-record',
    for: 'factory.lens.record',
    when: 'whether or not the other can run',
    upTo: ['record'],
    why: '"record" is a word that the lens Record of AI factory is found by, which led for it before the shape Record came, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes.',
  },
  {
    aside: 'insert.concept.data-parts-key',
    for: 'help.singleKeys',
    when: 'whether or not the other can run',
    upTo: ['key'],
    inBasicToo: true,
    why: '"key" is a word that the help of the single keys is found by, which led for it before the shape Key came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes.',
  },
  {
    aside: 'insert.concept.data-parts-key',
    for: 'help.tutorial.factoryByKeys',
    when: 'whether or not the other can run',
    from: 'key f',
    upTo: ['key fa'],
    inBasicToo: true,
    why: '"key f" and "key fa" found the tutorial of a factory by its keys before the shape Key came, whose name is their first word and whose hint says "family". The tutorial keeps its row: the shape steps aside for it and stands right under it, and leads from "key fam" on, which the tutorial is not found by.',
  },
  {
    aside: 'insert.concept.data-parts-pointer',
    for: 'tool.select',
    when: 'whether or not the other can run',
    upTo: ['pointer'],
    inBasicToo: true,
    why: '"pointer" is a word that the tool that selects is found by, which led for it before the shape Pointer came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes.',
  },
  {
    aside: 'insert.concept.data-parts-pointer',
    for: 'phase.start',
    when: 'whether or not the other can run',
    upTo: ['current'],
    inBasicToo: true,
    why: '"current" is a word that the command that starts a phase is found by, which led for it before the shape Pointer came, in Basic too, and it is a word of the hint of the shape. The command keeps its row: the shape steps aside for it and stands right under it.',
  },
  {
    aside: 'insert.concept.data-parts-record',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['entry'],
    inBasicToo: true,
    underRowsThatWait: true,
    why: '"entry" is a word of the hint of Azure Front Door, which was the first row that can run for it before the shape Record came, in Basic too, under a command that waits, greyed. It is a word of the hint of the shape as well. The older shape keeps its place: the new one steps aside for it and stands right under it.',
  },
  {
    aside: 'insert.concept.data-parts-column',
    for: 'arrange.shapes.right',
    when: 'whether or not the other can run',
    upTo: ['column'],
    inBasicToo: true,
    why: '"column" is a word that the command that lays the shapes out to the right is found by, which led for it before the shape Column came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes.',
  },
  {
    aside: 'insert.concept.data-parts-column',
    for: 'insert.concept.aws-res-dynamodb-attribute',
    when: 'whether or not the other can run',
    upTo: ['attribute'],
    inBasicToo: true,
    why: '"attribute" is the name of a part of a table of AWS, which led for it before the shape Column came, in Basic too, and it is an everyday word of the shape. The older shape keeps its row: the new one steps aside for it and stands right under it.',
  },
  {
    aside: 'insert.concept.data-parts-schema',
    for: 'theme.schematic',
    when: 'whether or not the other can run',
    upTo: ['schema'],
    inBasicToo: true,
    why: '"schema" begins the name of the icon set that the command for it chooses, which led for these letters before the shape Schema came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes.',
  },
  {
    aside: 'insert.concept.data-parts-change-stream',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['cdc'],
    underRowsThatWait: true,
    why: '"cdc" is an everyday word of the shape Event stream, which was the first row that can run for it before the shape Change stream came, under a command that waits, greyed. It is an everyday word of the new shape as well. The older shape keeps its place: the new one steps aside for it and stands right under it.',
  },
  {
    aside: 'insert.concept.data-parts-change-stream',
    for: 'view.shell.lean',
    when: 'while the other can run',
    upTo: ['change stream'],
    inBasicToo: true,
    why: '"change stream" led to the command that changes to the simple UI before the shape Change stream came, in Basic too: its title begins with "change". It is the whole name of the shape. The command keeps its row where it can run, in the classic UI: the shape steps aside for it and stands right under it, the first of the shapes.',
  },
  {
    aside: 'insert.concept.identity-parts-token',
    for: 'insert.artwork',
    when: 'whether or not the other can run',
    upTo: ['token'],
    inBasicToo: true,
    why: '"token" is a word that the command that adds a picture as a shape is found by, which led for it before the shape Token came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.identity-parts-group',
    for: 'arrange.group',
    when: 'while the other can run',
    upTo: ['group'],
    inBasicToo: true,
    why: '"group" is the whole title of the command that groups the selected shapes, which led for it wherever it could run before the shape Group came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.identity-parts-group',
    for: 'view.bundles',
    when: 'whether or not the other can run',
    upTo: ['group'],
    unless: 'arrange.group',
    inBasicToo: true,
    why: '"group" is a word that the command that shows lines as bundles is found by, which led for it before the shape Group came, in Basic too, where nothing is selected to group, and it is the whole name of the shape. Where the command that groups is listed and can run, that command led and this pair does not hold. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.identity-parts-token',
    for: 'insert.concept.aws-res-identity-access-management-temporary-security-credential',
    when: 'whether or not the other can run',
    from: 'temporary cr',
    upTo: ['temporary credential'],
    inBasicToo: true,
    why: '"temporary cr" to "temporary credential" begin the name of the part Temporary Security Credential of AWS, which led for them before the shape Token came, in Basic too, and they begin two everyday words of the shape. The older shape keeps its row: the new one steps aside for it and stands right under it, and leads for "temporary credentials", which found nothing.',
  },
  {
    aside: 'insert.concept.everyday-home',
    for: 'view.fit',
    when: 'whether or not the other can run',
    upTo: ['home'],
    inBasicToo: true,
    why: '"home" is a word that the command that fits the drawing to the view is found by, which led for it before the shape Home came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.everyday-letter',
    for: 'help.singleKeys',
    when: 'whether or not the other can run',
    upTo: ['letter'],
    inBasicToo: true,
    why: '"letter" is a word that the command that switches the keys of one letter is found by, which led for it before the shape Letter came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.business-apps-salesforce',
    for: 'insert.concept.everyday-till',
    when: 'whether or not the other can run',
    upTo: ['sale'],
    inBasicToo: true,
    why: '"sale" is a word of the hint of the shape Till, which led for it before the shape Salesforce came, and it begins the name of Salesforce. The Till keeps its row: Salesforce stands right under it, and leads from "salesf" on.',
  },
  {
    aside: 'insert.concept.text-blocks-title',
    for: 'layer.rename',
    when: 'whether or not the other can run',
    upTo: ['title'],
    inBasicToo: true,
    why: '"title" is a word that the command that renames a layer is found by, which led for it before the shape Title came, in Basic too, and it is the whole name of the shape. The command keeps its row: the shape steps aside for it and stands right under it, the first of the shapes. After "/" the shape leads.',
  },
  {
    aside: 'insert.concept.text-blocks-terminal',
    for: 'agent.connect',
    when: 'whether or not the other can run',
    from: 'terminal s',
    upTo: ['terminal s'],
    inBasicToo: true,
    why: '"terminal s" led with the command that connects an agent before the shape Terminal came, in Basic too, where the list is opened for anything. The word "terminal" typed whole frees the shape, and its hint says "shell". The command keeps its row: the shape steps aside for it and stands right under it. After "/" the shape Terminal session, whose name is begun, takes the row from the command as it did.',
  },
  {
    aside: 'insert.concept.text-blocks-code-block',
    for: 'insert.concept.text-blocks-title',
    when: 'whether or not the other can run',
    from: 'text blo',
    upTo: ['text blocks'],
    inBasicToo: true,
    why: '"text blo" to "text blocks" begin the name of the pack "Text blocks", for which its first shape, Title, led before the Code block came, in Basic too. The name of the Code block says "block". Title keeps its row: the Code block steps aside for it and stands right under it.',
  },
  {
    aside: 'insert.concept.text-blocks-terminal',
    for: 'insert.concept.text-blocks-title',
    when: 'whether or not the other can run',
    from: 'text blo',
    upTo: ['text blocks'],
    inBasicToo: true,
    why: '"text blocks" is the name of the pack "Text blocks", for which its first shape, Title, led before the Terminal came, in Basic too. Title keeps its row: the Terminal steps aside for it and stands right under it.',
  },
  {
    aside: 'insert.concept.azure-data-explorer',
    for: 'insert.concept.azure-sql-database',
    when: 'whether or not the other can run',
    upTo: ['azure data e'],
    inBasicToo: true,
    why: '"azure data" begins the name of the shape Azure Data Explorer and is found in the name of Azure SQL Database, which led for those letters before the shape came, in Basic too. The older shape keeps its row while the name is being typed and the new one stands right under it; from "azure data ex" on, Azure Data Explorer leads.',
  },
  {
    aside: 'insert.concept.azure-expressroute',
    for: 'insert.concept.azure-data-explorer',
    when: 'whether or not the other can run',
    upTo: ['azure exp'],
    inBasicToo: true,
    why: '"azure ex" begins a word of the name of Azure Data Explorer, which led for those letters before the shape Azure ExpressRoute came, in Basic too, and it begins the name of that shape. The older shape keeps its row while the letters fit both names and the new one stands right under it; from "azure expr" on, Azure ExpressRoute leads.',
  },
  {
    aside: 'insert.concept.gcp-cloud-kms',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['kms'],
    inBasicToo: true,
    underRowsThatWait: true,
    why: '"kms" is the last word of the label of the shape Cloud KMS of Google Cloud and the whole label of the Key Management Service of AWS, which was the first row that could run for that word before the shape came, in Basic too under a command that waits for a selection: that row is the first that can run again and the shape stands right under it, and "cloud kms" leads with Cloud KMS.',
  },
  {
    aside: 'insert.concept.gcp-cloud-monitoring',
    for: 'insert.concept.gcp-memorystore',
    when: 'whether or not the other can run',
    upTo: ['google cloud m'],
    inBasicToo: true,
    why: '"google cloud m" begins a word of the name of Google Cloud Memorystore, which led for those letters before the shape Cloud Monitoring of Google Cloud came, in Basic too, and it begins a word of the name of that shape. The older shape keeps its row while the letters fit both names and the new one stands right under it; from "google cloud mo" on, Cloud Monitoring leads.',
  },
  {
    aside: 'insert.concept.gcp-cloud-logging',
    for: 'insert.concept.gcp-cloud-load-balancing',
    when: 'whether or not the other can run',
    upTo: ['google cloud lo', 'gcp lo'],
    inBasicToo: true,
    why: '"google cloud lo" and "gcp lo" begin a word of the name of Google Cloud Load Balancing, which led for those letters before the shape Cloud Logging of Google Cloud came, in Basic too, and they begin a word of the name of that shape. The older shape keeps its row while the letters fit both names and the new one stands right under it; from "google cloud log" and "gcp log" on, Cloud Logging leads.',
  },
  {
    aside: 'insert.concept.gcp-vertex-ai',
    for: 'insert.concept.gcp-cloud-run',
    when: 'whether or not the other can run',
    upTo: ['google cloud g'],
    inBasicToo: true,
    why: '"google cloud g" led to Google Cloud Run, the first shape of its pack, before the shape Gemini platform of Google Cloud came, in Basic too, and it begins a word of the name of that shape. The older shape keeps its row while the letters fit the names of the whole pack, and the new one stands right under it; from "google cloud ge" on, Gemini platform leads.',
  },
  {
    aside: 'insert.concept.gcp-vertex-ai',
    for: 'insert.concept.edelbyte',
    when: 'whether or not the other can run',
    upTo: ['ai platform'],
    inBasicToo: true,
    why: '"ai platform" says two words of the hint of Edelbyte, a data platform for AI, which led for them before the shape Gemini platform of Google Cloud came, in Basic too; that shape holds "ai" in its hint and "platform" in its label. The older shape keeps its row while the two words are typed and for them whole, and the new one stands right under it; "gemini platform" and "vertex ai" lead to Gemini platform.',
  },
  {
    aside: 'insert.concept.aws-virtual-private-cloud',
    for: 'insert.concept.gcp-virtual-private-cloud',
    when: 'whether or not the other can run',
    from: 'cloud vpc',
    upTo: ['cloud vpc'],
    inBasicToo: true,
    why: '"cloud vpc" is the whole label of the shape Cloud VPC of Google Cloud, and it says two words of the VPC of AWS, which stands before the shapes of the other makers. Typed whole the label leads with its own shape, in Basic too, and the VPC of AWS stands right under it; for "vpc" alone and on the way to the label the VPC of AWS leads as before.',
  },
  {
    aside: 'insert.concept.gcp-identity-and-access-management',
    for: 'insert.concept.gcp-cloud-interconnect',
    when: 'whether or not the other can run',
    upTo: ['google cloud i'],
    inBasicToo: true,
    why: '"google cloud i" begins a word of the name of Google Cloud Interconnect, which led for those letters before the shape Cloud IAM of Google Cloud came, in Basic too, and it begins a word of the name of that shape. The older shape keeps its row while the letters fit both names and the new one stands right under it; from "google cloud ia" on, Cloud IAM leads.',
  },
  {
    aside: 'insert.concept.gcp-cloud-nat',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['nat g'],
    inBasicToo: true,
    underRowsThatWait: true,
    why: '"nat" is the last word of the label of the shape Cloud NAT of Google Cloud and the first word of the label of the NAT Gateway of AWS, which was the first row that could run for that word and for "nat g" before the shape came, in Basic too: that row is the first that can run again and the shape stands right under it, and "cloud nat" leads with Cloud NAT.',
  },
  {
    aside: 'insert.concept.gcp-cloud-nat',
    for: 'insert.concept.gcp-cloud-dns',
    when: 'whether or not the other can run',
    upTo: ['google cloud n'],
    inBasicToo: true,
    why: '"google cloud n" begins the word "names" of the hint of Google Cloud DNS, which led for those letters before the shape Cloud NAT of Google Cloud came, in Basic too, and it begins a word of the name of that shape. The older shape keeps its row while the letters fit both and the new one stands right under it; from "google cloud na" on, Cloud NAT leads.',
  },
  {
    aside: 'factory.interface.basic',
    for: 'insert.concept.azure-data-factory',
    when: 'whether or not the other can run',
    from: 'data factory',
    upTo: ['data factory'],
    inBasicToo: true,
    why: '"data factory" is the whole label of the shape Data Factory of Azure, and it is found in the words of the command that opens the Basic interface, which led for them. Typed whole the label leads with its own shape, in Basic too, and the command stands right under it; for "factory" alone and on the way to the label the list leads as before.',
  },
  {
    aside: 'insert.concept.azure-data-factory',
    for: 'insert.concept.azure-sql-database',
    when: 'whether or not the other can run',
    upTo: ['azure data'],
    inBasicToo: true,
    why: '"azure data" begins the name of the shape Azure Data Factory and is found in the name of Azure SQL Database, which led for those letters before the shape came, in Basic too. The older shape keeps its row while the letters fit both names and the new one stands under it; from "azure data fa" on, Azure Data Factory leads.',
  },
  {
    aside: 'insert.concept.azure-data-factory',
    for: 'insert.concept.azure-database-for-mysql',
    when: 'whether or not the other can run',
    upTo: ['azure data f'],
    inBasicToo: true,
    why: '"azure data f" begins two words of the name of Azure Database for MySQL, which led for those letters before the shape Azure Data Factory came, in Basic too, and it begins the name of that shape. The older shape keeps its row while the letters fit both names and the new one stands right under it; from "azure data fa" on, Azure Data Factory leads.',
  },
  {
    aside: 'insert.concept.ingestion-job',
    for: 'insert.concept.aws-res-redshift-streaming-ingestion',
    when: 'whether or not the other can run',
    upTo: ['ingestio'],
    inBasicToo: true,
    why: '"ingestio" begins the name of the shape Ingestion job and a word of the name of a resource type of AWS Redshift, which led for those letters before the shape came, in Basic too. The resource type keeps its row while the word is being typed and the shape stands right under it; with "ingestion" typed whole, Ingestion job leads, and Edelbyte table, whose hint holds the word, stands right under it.',
  },
  {
    aside: 'insert.concept.dataset',
    for: 'insert.concept.aws-res-file-cache-s3-linked-datasets',
    when: 'whether or not the other can run',
    upTo: ['datase'],
    inBasicToo: true,
    why: '"datase" begins the name of the shape Dataset and a word of the name of a resource type of AWS File Cache, which led for those letters before the shape came, in Basic too. The resource type keeps its row while the name is being typed and the shape stands right under it; with "dataset" typed whole, Dataset leads.',
  },
  {
    aside: 'insert.concept.aws-datazone',
    for: 'insert.concept.data-catalog',
    when: 'whether or not the other can run',
    from: 'data catalog',
    upTo: ['data catalog'],
    inBasicToo: true,
    why: '"data catalog" is the whole name of the shape Data catalog, and "catalog" alone leads with what it led with, so the shape stands behind while either word is typed alone. With the name typed whole, AWS DataZone, which led for those two words before the shape came, steps aside for it and stands right under it, in Basic too.',
  },
  {
    aside: 'insert.concept.aws-redshift',
    for: 'insert.concept.data-warehouse',
    when: 'whether or not the other can run',
    from: 'data warehouse',
    upTo: ['data warehouse'],
    inBasicToo: true,
    why: '"data warehouse" is the whole name of the shape Data warehouse, and "warehouse" alone leads with what it led with, so the shape stands behind while either word is typed alone. With the name typed whole, AWS Redshift, which led for those two words before the shape came, steps aside for it and stands right under it, in Basic too.',
  },
  {
    aside: 'insert.connected.north',
    for: 'insert.concept.threat-and',
    when: 'whether or not the other can run',
    from: 'and node',
    upTo: ['and node'],
    inBasicToo: true,
    why: '"and node" is the whole name of the shape AND node of an attack tree, and "and" and "node" alone lead with what they led with, so the shape stands behind while either word is typed alone. With the name typed whole, the command that adds a shape and connects it, which stood first for those two words before the shape came, steps aside for it and stands right under it, in Basic too.',
  },
  {
    aside: 'insert.roundedBox',
    for: 'insert.concept.threat-or',
    when: 'whether or not the other can run',
    from: 'or node',
    upTo: ['or node'],
    inBasicToo: true,
    why: '"or node" is the whole name of the shape OR node of an attack tree, and "or" and "node" alone lead with what they led with, so the shape stands behind while either word is typed alone. With the name typed whole, the Rounded box, which led for "node" before the shape came, steps aside for it and stands right under it, in Basic too.',
  },
  {
    aside: 'theme.hand-drawn',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['draw'],
    inBasicToo: true,
    why: 'The icon set "Hand-drawn" says "drawn" in its title: it took the first row for "dra" and "draw" from the rows that led before it came (the lesson on drawing; in Simulate the reset of the run), and Enter redrew every shape of the drawing. Those rows lead again and the set stands under them, behind the commands that came before it. "drawn" whole stays the word of "Colours as drawn"; "hand", "hand drawn" and the name of the set find the set.',
  },
  {
    aside: 'view.layersApart',
    for: 'layer.addAbove',
    when: 'while the other can run',
    upTo: ['layer'],
    why: 'The command "Lay the layers apart in the flat view" begins with "Lay" and took the first row for "lay" from the commands of the layers, on the way to "layer". The command that adds a layer leads again for it and this one stands under it. "lay the" and what follows is the command\'s own.',
  },
  {
    aside: 'view.layersApart',
    for: 'view.2d',
    when: 'whether or not the other can run',
    upTo: ['flat'],
    why: '"flat" finds the 2D view, which led for the word before the command "Lay the layers apart in the flat view" came with the word in its title. The view leads again and the command stands under it.',
  },
  {
    aside: 'view.bundles',
    for: 'insert.concept.net-switch',
    when: 'whether or not the other can run',
    upTo: ['cable'],
    inBasicToo: true,
    why: '"cable" finds the shape Switch, by what it is for, and the shape led for the word before the command "Bundle curved connectors" came, in Basic too. The command has the word among its search words: it steps aside for the shape and stands right under it.',
  },
  {
    aside: 'view.bundles',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['curved', 'wires', 'zones'],
    inBasicToo: true,
    why: 'The command "Bundle curved connectors" says "curved" in its title, "zones" in its second line and "wires" among its search words: it took the first row for "curved" and "zones", and on the way to all three, from the rows that led before it came (the command that turns the path of a connector for "curved", shapes for the others), and Enter turned the bundling where it had made a path curved. Those rows lead again and the command stands under them. "wires" whole finds the command alone. "bundle", and the way to it, is the command\'s own.',
  },
  {
    aside: 'view.wireframe',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['wire'],
    unless: 'view.wireframe',
    inBasicToo: true,
    why: 'The command "Wireframe in 3D" begins with "wire": it took the first row for "wir" and "wire" from the rows that led before it came (what a shape does in a run; in Basic the block), and under every icon set but the one drawn by hand its row is greyed, so Enter did nothing. Those rows lead again while the command cannot run, and it stands under them; where it can run the word is its own and it leads.',
  },
  {
    aside: 'insert.legend',
    for: 'insert.concept.threat-legend',
    when: 'whether or not the other can run',
    upTo: ['legend'],
    from: 'legend',
    unless: 'factory.lens.none',
    inBasicToo: true,
    why: 'In Basic the row that says no lens is greyed and stands first for "legend", and the legend of the pack Threat modelling was the first row that Enter ran. The command "Add a legend of the lines" took that place. The legend of the pack leads again there; where the row of the lens can run, in AI factory, it leads as before and this pair does not hold.',
  },
  {
    aside: 'insert.legend',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['add a', 'legend', 'lines'],
    inBasicToo: true,
    underRowsThatWait: true,
    why: 'The command "Add a legend of the lines" says "add a", "legend" and "lines" in its title: it took the first row for "add a", for "legend" and for "line" and "lines" from the rows that led before it came (the extension from a file; the lens of a run, and in Basic the legend of the pack Threat modelling; the connector tool and the grid). Those rows lead again, and the command stands right under them; its title typed further leads to it.',
  },
  {
    aside: 'style.zoneDash',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['dashes', 'dashed', 'dotted', 'corner'],
    unless: 'style.zoneDash',
    inBasicToo: true,
    why: 'The title of the command of the dashes of a zone says "dashes", "dashed" and "dotted", as that of the dashes of a connector, and "corner": with no zone selected it took the first row, greyed, from what led before it came (the dashes of a connector for "dashed", the isometric view for "corner"), and Enter did nothing. It leads once a zone is selected and it can run.',
  },
  {
    aside: 'style.zoneDash',
    for: 'phase.chipCorner',
    when: 'whether or not the other can run',
    upTo: ['next corner'],
    inBasicToo: true,
    why: 'The title of the command of the dashes of a zone says "next" and "corner": on a drawing with phases it took the first row for "next corner" from the command that puts "Show phases" in the next corner, whose own words they are.',
  },
  {
    aside: 'shape.setState',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['state'],
    unless: 'shape.setState',
    inBasicToo: true,
    why: 'The command that sets the state of the selected shapes says "state" in its title: with no shape selected it took the first row, greyed, from the shape of that name, which can be inserted, and Enter did nothing. The shape leads again there and the command stands right under it. "state" is the word of the command where it can run, with a shape selected.',
  },
  {
    aside: 'insert.concept.azure-static-web-apps',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['asa'],
    inBasicToo: true,
    underRowsThatWait: true,
    why: '"asa" are first letters of three words of the shape Azure Static Web Apps. Three commands that wait for a selection or for an answer stand first for those letters, greyed, and under them stood the first row that could run before the shape came: MDF recording, whose hint says "ASAM", and without it AWS Security Agent, in Basic too. That row is the first that can run again and the shape stands right under it.',
  },
  {
    aside: 'look.label.billboard',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: THE_WORD_LABEL,
    inBasicToo: true,
    why: THE_LABEL_OF_A_SHAPE_STEPS_ASIDE,
  },
  {
    aside: 'look.label.flat',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: THE_WORD_LABEL,
    inBasicToo: true,
    why: THE_LABEL_OF_A_SHAPE_STEPS_ASIDE,
  },
  {
    aside: 'look.label.drawing',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: THE_WORD_LABEL,
    inBasicToo: true,
    why: THE_LABEL_OF_A_SHAPE_STEPS_ASIDE,
  },
  {
    aside: 'look.icons.outline',
    for: 'look.drawing.neon',
    when: 'whether or not the other can run',
    upTo: ['outlines'],
    from: 'outlines',
    inBasicToo: true,
    why: 'The command "Icons as outlines" has a title that ends with "outlines", a word that found one row before it came: the command that turns a drawing neon, which is found by it and stands behind for every word but its own. Both stand on the last shelf, where a title leads, so the new command took the first row. The neon look leads "outlines" again, in Basic too, and the command stands right under it; with a word of an icon typed beside it the command leads.',
  },
  {
    aside: 'file.embed',
    for: THE_ROW_UNDER_IT,
    when: 'whether or not the other can run',
    upTo: ['embed', 'html', 'in html'],
    inBasicToo: true,
    why: 'The command that opens the Export window on the row Embed in HTML has a title that begins with "embed" and goes on with "in HTML": it took the first row for "emb" and "embed" from the shape Embedding model, for "ht" from the hand tool and for "in h" from a shape of the library. Those rows lead again and it stands right under them. A letter typed after "embed" is on its way to the title, and leads with it. In Basic too: the command is new there as well.',
  },
  {
    aside: 'file.embed',
    for: 'deliver.document.save',
    when: 'while the other can run',
    upTo: ['html', 'in html'],
    inBasicToo: true,
    why: 'The command that saves the document of a design is found by "html" and led that word, standing behind for every word but its own, before the command with HTML in its title came: no row under the new command is one that led, so the pair names it. While it can run it leads "html" again and the new command stands right under it. In Basic too: the command is new there as well.',
  },
  {
    aside: 'layer.sheetsNoGlow',
    for: 'layer.sheetGlow',
    when: 'whether or not the other can run',
    upTo: THE_GLOWING_EDGE_OF_A_SHEET,
    inBasicToo: true,
    why: 'The command that takes the glowing edge off every sheet has the words "glowing edge" earlier in its title than the command that gives a sheet the edge: it led those words, and "edge glow", "sheet glow" and "glow sheet" while a sheet glows, where Enter would take away what the typing asks for. The pair holds for every order of the words that both titles say (glowing, edge, sheet), begun or whole, also after "the", in the plural and beside "layers": a typing made of them names the edge and does not say take off or every. It stands under the command that gives the edge, in Basic too, because at Enter it changes what the drawing keeps.',
  },
  ...WRITE_AS_ROWS.map(
    (aside): StepsAside => ({
      aside,
      for: THE_ROW_UNDER_IT,
      when: 'whether or not the other can run',
      upTo: ['write', 'write a'],
      inBasicToo: true,
      underRowsThatWait: true,
      why: 'The titles of the four commands that write the drawing in another notation begin with "write", which found the row that saves: it leads again for the word, and what led for "write a" leads there. "write as" and "write in", with what is typed after them, are the way to their titles.',
    }),
  ),
]

/**
 * THE FAMILIES THAT STAND BEHIND: commands that came to a list that already answered the words they are found by.
 * `standsBehind` of ./order.ts reads them: while none of the family's own words is typed whole, every command of
 * the family stands after everything else that was found, as a command of a view that is not open does, whether
 * or not it can run and in both interfaces. So a typing that does not ask for the family leads with what it led
 * with before the family came, row for row (what is new steps aside for what
 * main led with, always), and the family is still in the list, last. With one of its words typed its commands
 * stand where their names put them: a greyed one leads greyed and says why.
 *
 * A pair above moves the first row alone and holds for the wordings it lists; a family has many rows (“Go to tab
 * 1” to “Go to tab 9” under “go to”) and stands behind for every typing but its own.
 */
export interface StandsBehind {
  /** The commands of the family, by id. */
  commands: readonly string[]
  /** The family's own words: with one of them typed whole, anywhere in the typing, its commands stand where their names put them. */
  words: readonly string[]
  /** True where the family stands behind only WHILE IT CANNOT RUN: where it can, it stands where its name puts it, whatever was typed. */
  whileItCannotRun?: true
  /**
   * True where the family stands behind until its own word is typed AND, WHILE A COMMAND OF IT CANNOT RUN, WHATEVER IS TYPED: greyed, its own word finds a row that
   * only says why it waits, and such a row passes no row that was found before the family came. Where it is the one row found it leads, greyed, and says why.
   */
  alsoWhileItCannotRun?: true
  /**
   * True where the family's commands stand among themselves IN THE ORDER THEY ARE NAMED HERE wherever what was typed reads the same letters of each and all of them
   * can run or none can (`inTheirOwnOrder` of ./order.ts): the one with the shorter title does not lead there. A typing that goes on into the name of one reads
   * other letters of it, and leads with it.
   */
  inThisOrder?: true
  /**
   * True where the family is one shape that leads only where it is named: its command stands where its name puts it once what was typed is its whole title or
   * the whole label of the shape, and else stays behind EVERYTHING that was found, the services of AWS and the shapes that an everyday word found too, though it
   * can run: such a typing lists what it listed before the shape came, row for row, and the shape under it.
   */
  onlyNamed?: true
  why: string
}

/**
 * The twelve shapes of the pack "Open Factory Spec" (builtin/open-factory), each with the word that is its own: the last word of its name, where
 * that word typed whole must lead with the shape before a row that led for the name's first letters. The other six have none: their whole names
 * find nothing else. IN THE PACK'S OWN ORDER: after “/” the first of them whose name was begun takes the row (`firstOfItsTable` of ./order.ts), so
 * “blueprint” lays a Blueprint stage.
 */
const OPEN_FACTORY_SHAPES: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['configuration', []],
  ['stage', ['stage']],
  ['gate', []],
  ['start', ['start']],
  ['end', []],
  ['foreman', []],
  ['worker', ['worker']],
  ['automation', []],
  ['webhook', []],
  ['runner', ['runner']],
  ['scorer', ['scorer']],
  ['benchmark', ['benchmark']],
]

/**
 * The eleven shapes of the pack "Network" (builtin/network), each with the word that is its own: its name, where that name typed whole must lead
 * with the shape before a row that led for it, and "balancer", the last word of "Load balancer", so that the whole name leads. "switch" is also a
 * word that a command is found by: that command leads and the shape stands under it (its pair). Access point, Modem and VLAN have none: their
 * whole names find nothing that stands before them. IN THE PACK'S OWN ORDER, as the shapes of the pack "Open Factory Spec".
 */
const NETWORK_SHAPES: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['router', ['router']],
  ['switch', ['switch']],
  ['firewall', ['firewall']],
  ['load-balancer', ['balancer']],
  ['server', ['server']],
  ['access-point', []],
  ['modem', []],
  ['internet', ['internet']],
  ['site', ['site']],
  ['rack', ['rack']],
  ['vlan', []],
]

/**
 * The five shapes for measures and limits of the pack "Architecture" (builtin/architecture), each with the words that are its own: its name, and the
 * everyday words that found nothing before the shapes came. IN THE PACK'S OWN ORDER, as the shapes of the pack "Network".
 */
const MEASURES: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['gauge', ['gauge', 'meter']],
  ['metric', ['metric', 'kpi', 'measure']],
  ['counter', ['counter', 'tally']],
  ['rate', ['rate', 'frequency']],
  ['threshold', ['threshold']],
]

/**
 * The ten shapes of the pack "Files and programs" (builtin/programs), each with the words that are its own: a word of its name that must lead with the
 * shape once it is typed whole, and the everyday words that found nothing before the shapes came. IN THE PACK'S OWN ORDER, as the shapes of the pack "Network".
 */
const PROGRAMS: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['script', ['script', 'bash', 'zsh']],
  ['system-service', ['service', 'systemd']],
  ['config-file', ['toml']],
  ['data-file', ['file', 'csv']],
  ['log-file', ['file']],
  ['terminal-session', ['tmux']],
  ['cli-tool', []],
  ['process', ['process', 'pid']],
  ['timer', ['timer']],
  ['environment-variable', []],
]

/**
 * The seventeen shapes of the pack "Data platforms" (builtin/data-platforms), each with the words that are its own: the name of its product or format,
 * and the everyday words and short names that found nothing before the shapes came ("olap", "kusto", "mf4", "dbc"). "spark" is Databricks' own, and
 * "dataset" is the name of Dataset and a word of Parquet files, which stands right under it. Delta table and the table of Azure Data Explorer have
 * none but "adx": "delta", "data", "table" and "explorer" lead with what they led with. IN THE PACK'S OWN ORDER, as the shapes of the pack "Network".
 *
 * The eight general shapes, which stand in front of them in the pack, have the words that name them and nothing older: "lake", "metastore", "ingestion", "topic",
 * "dashboard" and "notebook", and what people type for such a thing: "kafka", "trino", "duckdb", "dwh", "airflow", "dbt", "etl", "jupyter",
 * "hive", "unity". Data catalog, Query engine and Data warehouse have no word of their name: "catalog", "query" and "warehouse" lead with what
 * they led with. Data catalog and Data warehouse lead for their whole names by a pair above; "query engine" finds no other row.
 */
const DATA_PLATFORMS: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['data-catalog', ['metastore', 'hive', 'unity']],
  ['ingestion-job', ['ingestion', 'airflow', 'dbt', 'etl']],
  ['topic', ['topic', 'kafka']],
  ['query-engine', ['trino', 'duckdb']],
  ['data-warehouse', ['dwh']],
  ['dashboard', ['dashboard']],
  ['notebook', ['notebook', 'jupyter']],
  ['data-lake', ['lake']],
  ['clickhouse', ['clickhouse', 'olap']],
  ['clickhouse-table', ['clickhouse']],
  ['databricks', ['databricks', 'lakehouse', 'spark']],
  ['databricks-managed-table', ['databricks']],
  ['databricks-foreign-catalog', ['databricks']],
  ['azure-data-explorer', ['kusto', 'adx']],
  ['azure-data-explorer-table', ['adx']],
  ['iceberg-table', ['iceberg']],
  ['delta-table', []],
  ['parquet-files', ['parquet', 'columnar', 'dataset']],
  ['mdf-recording', ['mdf', 'mf4', 'asam']],
  ['signal-catalog', ['dbc']],
  ['dataset', ['dataset']],
  ['edelbyte', ['edelbyte']],
  ['edelbyte-table', ['edelbyte']],
  ['edelbyte-lake-table', ['edelbyte']],
  ['snowflake', ['snowflake']],
]

/**
 * The fourteen shapes of the pack "Threat modelling" (builtin/threat), each with the words that are its own: "threat", the pack's word, for the three
 * whose names begin with it; "asset" and "attack", which name the Asset mark and the Attack step and led with a service of a cloud maker; and the
 * everyday words that found nothing before the shapes came. "process", "external", "entity", "control", "security", "actor", "mark", "legend" and
 * "step" lead with what they led with, and so do "data", "store", "data store", "multi", "and", "or" and "node": the Data store, the AND node and
 * the OR node have no word of their own (two pairs of `STEPS_ASIDE` let "and node" and "or node" typed whole lead with them); and so do
 * "boundary" and "line", words of the names of the Trust boundary and the Trust boundary line; "trust" is the word of those two, whose names begin
 * with it; "stride" is the word of the STRIDE mark, and "privilege", a word of its hint, leads with what it led with. IN THE PACK'S OWN
 * ORDER, as the shapes of the pack "Network".
 */
const THREAT: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['external-entity', ['interactor', 'modelling']],
  ['process', ['threat', 'dfd']],
  ['multi-process', ['subprocess']],
  ['data-store', []],
  ['trust-boundary', ['trust', 'dmz', 'perimeter', 'privilege']],
  ['trust-line', ['trust', 'pfd', 'divider']],
  ['asset', ['asset']],
  ['control', ['countermeasure', 'safeguard']],
  ['actor', ['threat', 'attacker', 'adversary']],
  ['stride', ['stride']],
  ['legend', ['threat']],
  ['and', []],
  ['or', []],
  ['step', ['attack']],
]

/**
 * The four shapes of the pack "Incident response" (builtin/incident), each with the word that is its own: "incident" and "evidence", the whole
 * names of the Incident and the Evidence, which led with an Alarm and a Verifier agent. The Response phase and the Response action have none:
 * the whole name of each found nothing before it came, and "response", "phase" and "action" lead with what they led with. IN THE PACK'S OWN
 * ORDER, as the shapes of the pack "Network".
 */
const INCIDENT_RESPONSE: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['case', ['incident']],
  ['phase', []],
  ['action', []],
  ['evidence', ['evidence']],
]

/**
 * The ten shapes of the pack "Data parts" (builtin/data-parts), each with the word that is its own: its whole name. A command led for five
 * of the names and keeps its row; the shape stands right under it (`DATA_PARTS_UNDER_A_COMMAND` of the first rows). An older shape led for
 * "index" and "query" and nothing for "expiry" and "ledger": those four shapes lead for their names typed whole, and what begins a name leads
 * where it led. The word of the Change stream is "stream", the second word of its name: an Event stream leads for that word alone, as it
 * did, and the Change stream leads for its name whole, but under the command that led for it in the classic UI.
 * IN THE PACK'S OWN ORDER, as the shapes of the pack "Network".
 */
const DATA_PARTS: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['record', ['record']],
  ['key', ['key']],
  ['pointer', ['pointer']],
  ['column', ['column']],
  ['index', ['index']],
  ['schema', ['schema']],
  ['query', ['query']],
  ['expiry', ['expiry']],
  ['ledger', ['ledger']],
  ['change-stream', ['stream']],
]

/**
 * The four shapes of the pack "Identity parts" (builtin/identity-parts), each with the word that is its own: its whole name. A row that adds
 * an outline, a picture or a service led for each of the names: the shape of that name leads for it typed whole, as a shape does among
 * shapes, and what begins a name leads where it led. IN THE PACK'S OWN ORDER, as the shapes of the pack "Data parts".
 */
const IDENTITY_PARTS: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['role', ['role']],
  ['token', ['token']],
  ['permission', ['permission']],
  ['group', ['group']],
]

/**
 * The three shapes of the pack "Text blocks" (builtin/text-blocks), each with the words that are its own: its whole name. Other rows led
 * for what begins a name and for words of a hint: each shape leads among the shapes for its name typed whole, and what led on the way to it
 * leads where it led. IN THE PACK'S OWN ORDER, as the shapes of the pack "Identity parts".
 */
const TEXT_BLOCKS: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['title', ['title']],
  ['code-block', ['code block']],
  ['terminal', ['terminal']],
]

/**
 * The sixteen shapes of the pack "Everyday things" (builtin/everyday), each with the words that are its own: the word of its name that says
 * the thing. Other rows led for what begins a name, for words of a hint and for the everyday words that software uses too, such as "store",
 * "package" and "delivery": they lead where they led. IN THE PACK'S OWN ORDER, as the shapes of the pack "Text blocks".
 */
const EVERYDAY_THINGS: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['shop', ['shop']],
  ['market-stall', ['stall']],
  ['workshop', ['workshop']],
  ['warehouse', ['warehouse']],
  ['parcel', ['parcel']],
  ['letter', ['letter']],
  ['shopping-basket', ['basket']],
  ['van', ['van']],
  ['truck', ['truck']],
  ['bicycle-courier', ['bicycle', 'courier']],
  ['card-terminal', ['card terminal']],
  ['till', ['till']],
  ['coin', ['coin']],
  ['receipt', ['receipt']],
  ['home', ['home']],
  ['door-key', ['door key']],
]

/**
 * The seven zones of the pack "Cloud" (builtin/cloud), each with the words that are its own. A word of its name, where its whole name finds other rows
 * too and must lead with the zone: "cloud account", "region", "virtual network". And "vnet", which finds nothing else. The other four have none: their
 * whole names find nothing else.
 */
const CLOUD_ZONES: ReadonlyArray<readonly [zone: string, ownWords: readonly string[]]> = [
  ['account', ['account']],
  ['region', ['region']],
  ['availability-zone', []],
  ['virtual-network', ['network', 'vnet']],
  ['public-subnet', []],
  ['private-subnet', []],
  ['security-group', []],
]

export const STANDS_BEHIND: readonly StandsBehind[] = [
  {
    commands: ['insert.legendOfColours'],
    words: ['means', 'meaning'],
    why: 'The command that lays a legend of the colours has a title that says "add a", "legend" and "colours": each of those led to another command before it came. It stands behind them, and leads for its title typed as far as "legend of the colours" and for "means".',
  },
  {
    commands: ['diagram.openInTab'],
    words: ['tab', 'tabs', 'explode', 'exploding'],
    why: 'The command that gives the diagram inside a shape a tab of its own has a title that says "open", "diagram", "inside" and "new": it led the fifth row of "new" in Basic, where "Add layer above" led. It stands behind until "tab" or "explode" is typed.',
  },
  {
    commands: ['look.font.mono', 'look.font.usual'],
    words: ['mono', 'monospace', 'monospaced', 'typewriter'],
    why: 'The two commands that set the name or the words of a shape in the monospace font and give them the usual font back have titles that say "font" and "usual": they led "font" and "font size", where settings.textSize and style.fontSmaller led, and "usual", where build.usual led. A new command takes no leading row from a typing that led before it came: they stand behind until "mono", "monospace", "monospaced" or "typewriter" is typed whole.',
  },
  {
    commands: ['look.prompt.sign', 'look.prompt.none'],
    words: ['prompt', 'prompts'],
    why: 'The two commands that lay a prompt on a text or a note in the monospace font and take it off have titles that begin with "Prompt": they stood third and fifth for "pr", where Product person and Preview environment stand. They stand behind until "prompt" is typed whole.',
  },
  {
    commands: ['look.inks.shell', 'look.inks.none'],
    words: ['inks', 'syntax'],
    inThisOrder: true,
    why: 'The two commands that draw the words of a text or a note in the monospace font in two colours and in one again have titles that begin with "Colours": they led "col" and "colou", where the commands that colour the text and the fill of a shape lead, and stood among the first rows for "colours" and "colors", where the theme and the colours of the selection lead. They stand behind until "inks" or "syntax" is typed whole. The command that lays the colours stands above the one that takes them off where a typing reads both alike, "colours" as "inks": Enter lays the colours.',
  },
  {
    commands: ['look.icons.mono', 'look.icons.mono.all', 'look.icons.outline', 'look.icons.outline.all', 'look.icons.made', 'look.icons.made.all'],
    words: ['icons', 'icon', 'tiles', 'tile', 'monochrome'],
    why: 'The six commands that draw icons in one colour, as outlines and as their pictures were made have titles that say "as", "made", "one", "colour", "outlines", "whole" and "drawing": they led "as draw", where the comparison of a run and "Colours as drawn" lead, and would lead other typings of a colour and of a drawing. They stand where their names put them once a word of an icon is typed whole.',
  },
  {
    commands: ['look.label.billboard', 'look.label.flat', 'look.label.drawing', 'look.label.drawing.all'],
    words: ['label', 'labels', 'name', 'names'],
    alsoWhileItCannotRun: true,
    why: 'The four commands that show the name of the selected shapes one way, whatever the drawing says, and give shapes back to the drawing have titles that say "lie", "flat", "face", "camera", "as", "has", "whole" and "drawing": they led "lie flat", "flat" and "face", where the switch of the labels of the whole drawing and the flat view lead, and would lead typings of a drawing. They stand where their names put them once "label", "labels", "name" or "names" is typed whole and they can run: greyed, with no shape selected, they pass no row that was found before they came, so "label" leads with the switch as it did.',
  },
  {
    commands: ['layer.hideHere'],
    words: ['here', 'window'],
    why: 'The command that hides the layer in hand in this window alone has a title that begins with "hide" and "layer": it led "hide" and "hide layer", where the commands that close the eye of a layer led. Those are what a person who types "hide" asks for first; "here" and "window" are this command\'s own words.',
  },
  {
    commands: ['layer.split'],
    words: ['split', 'divide'],
    why: 'The command that splits the layer in hand has a title that ends with "layer": it took the third row of "layer" in Basic, where "Move layer up" stood. A new command takes no leading row from a typing that led before it came: it stands behind until "split" or "divide" is typed whole, and "split layer" leads to it.',
  },
  {
    commands: ['layer.putAllBack'],
    words: ['layers'],
    why: 'The command that puts every raised or hidden layer back has a title that begins with "put" and ends with "back", and a second line of everyday words: it led "put b" and "put back", where the command that puts cleared breakpoints back and the one that puts the window back led, stood second for "pu" and "put", and led "hidden". A new command takes no leading row from a typing that led before it came: it stands behind until "layers" is typed whole, and "put all layers back" and "layers back" lead to it.',
  },
  {
    commands: ['phase.chipCorner'],
    words: ['corner'],
    alsoWhileItCannotRun: true,
    why: 'The command that takes what stays of the phases’ window one corner on names it by the words on it, "Show phases", beside "put", "in" and "next", and can run exactly while the window is away: read with those words it would stand among the rows that "show phases", "put in" and "next" lead with. It stands behind until "corner" is typed whole and, while it cannot run, behind whatever is typed.',
  },
  {
    commands: ['phase.windowMove', 'phase.windowHome'],
    words: ['move', 'drag', 'carry', 'grip', 'home'],
    alsoWhileItCannotRun: true,
    why: 'The two commands that move the phases’ window by keys and send it home say everyday words beside their verbs: "window", "bar", "arrows", "arrow keys" in a title, "first", "top", "place", "reset", and the phases’ own. Read with and without them, the one that moves led "arrow" (the connector tool led, and with a shape selected the arrow to another shape), "window bar" and "arrow keys"; the one that goes home, while the window is moved, led "return", "place" and "window bar"; and on a drawing with no phases, where neither can run, one of them stood greyed above the rows of 500 typings. They stand behind until one of their own verbs is typed whole ("move", "drag", "carry", "grip", "home"): then each leads its words while it can run. While one cannot run it stands behind whatever is typed, its verb too: "move window" with no phases is the row it was.',
  },
  {
    commands: ['phase.window', 'phase.windowHide'],
    words: [],
    whileItCannotRun: true,
    why: 'The two commands of the phases’ window: one shows it and can run while it is not in sight, the other hides it and can run while it is; on a drawing with no phases neither can. Each has its own verbs among its keywords and they share the nouns ("window", "bar") and the phases’ own words; no word of showing finds the one that hides, no word of hiding the one that shows (the second line of the one that hides names its chip without a verb). The one that cannot run stands behind, whatever was typed, after every row that is of no such family: with the window in sight no word of showing is led by a row that only says why it waits, with the window away no word of hiding is, and on a drawing with no phases every typing is what it was before the two came, but where the two are the only rows that say the words.',
  },
  {
    commands: ['settings.textLarger', 'settings.textSmaller', 'settings.textUsual', 'settings.textSize'],
    words: ['text', 'larger', 'smaller', 'usual', 'accessibility'],
    why: 'The four commands of the size of the interface’s text share a string of keywords that are everyday words ("font", "page", "web", "words", "menus", "panels", "read", "accessibility", "zoom") and titles that say "interface": one of them led "interface", where the row that hides the panels and the two that choose the interface led, "accessibility", where the row of the single keys led, and "usual". They stand behind until a word of their titles ("text", "larger", "smaller", "usual") or "accessibility" is typed whole: every other typing leads with what it led with, and they stand after it; what those words led with is held by their pairs.',
  },
  {
    commands: ['arrange.lanes.team', 'arrange.lanes.back'],
    words: ['lanes', 'swimlanes', 'lane'],
    why: 'The two commands that arrange a drawing in lanes by team and put it back are found by everyday words ("team", "teams", "rows", "ownership", "my", "back", "undo", "restore", "drawing", "put", "shapes"): one of them led "my", "team" in three views, "by team" in one, "swimlane", "lane" and "ownership", and stood among the rows of the command that walls a selection in and of the shapes a person keeps. They stand behind until "lane", "lanes" or "swimlanes" is typed whole: every other typing leads with what it led with.',
  },
  {
    commands: ['arrange.layer.right', 'arrange.layer.down'],
    words: ['layer'],
    why: 'The two commands that arrange the layer in hand have titles that begin as the two that arrange every shape do, and are found by the same words: one of them took the third row of "auto arrange", "layout", "untangle", "clean up", "reroute" and "organise", where the tidy and the two arrangements of every shape lead. They stand behind until "layer" is typed whole: "arrange", "arr" and "left to right" lead with what they led with, and "arrange this layer" and "arrange layer" lead with the two.',
  },
  {
    commands: ['deliver.document.save', 'deliver.document'],
    words: ['document', 'doc', 'markdown'],
    why: 'The two commands of the document of a design are found by everyday words ("design", "report", "word", "pdf", "html", "print", "export", "mail", "client"): one of them led "design", where the command that opens the panel of that name led. They stand behind until "document" is typed whole: every other typing leads with what it led with.',
  },
  {
    commands: ['roadmap.show'],
    words: ['roadmap', 'timeline', 'changes', 'plan', 'numbers', 'compare', 'done'],
    why: 'The command that shows the roadmap of a drawing in phases is found by everyday words ("timeline", "phases", "what", "changes", "plan", "lead", "time", "cost", "table", "show"). It stands behind until "roadmap", "timeline" or "changes" is typed whole: every other typing leads with what it led with, and "roadmap", for which nothing was found, leads with it; for the two other words it is asked and stands under the row that led (its pair).',
  },
  {
    commands: ['phase.takeBack', 'phase.same'],
    words: ['back', 'same'],
    alsoWhileItCannotRun: true,
    why: 'The two commands of the selected shapes that change in a later phase say everyday words in their titles ("take", "what changes", "draw", "selected shapes", "every phase") beside the phases’ own, and each can run only on such a selection. They stand behind until "back" or "same" is typed whole, as a title typed out does, and while they cannot run: every other typing leads with what it led with.',
  },
  {
    commands: ['phase.start', 'phase.next', 'phase.back', 'phase.everything', 'phase.add', 'phase.comesIn', 'phase.leaves', 'phase.always', 'phase.rename', 'phase.earlier', 'phase.later', 'phase.remove'],
    words: ['phase', 'phases', 'slider', 'as-is', 'to-be', 'comes'],
    why: 'The twelve commands of the phases of a drawing share one string of keywords that are everyday words ("before", "after", "today", "current", "target", "future", "timeline", "roadmap") and titles that say "remove", "rename", "move", "add", "next", "selected shapes": read with and without them, one of them led where a row that says the typed words led in hundreds of lists ("remove", "rem", "swap", "comes in", "every connect", "add a" among them). They stand behind until one of their own words is typed whole: every other typing leads with what it led with.',
  },
  {
    commands: ['style.text.auto', 'style.text.white', 'style.text.smoke', 'style.text.slate', 'style.text.ink', 'style.text.red', 'style.text.orange', 'style.text.yellow', 'style.text.green', 'style.text.teal', 'style.text.sky', 'style.text.blue', 'style.text.violet', 'style.text.pink'],
    words: ['text', 'colour', 'color', 'ink', 'letter', 'name', 'mark', 'font', 'auto', 'white', 'smoke', 'slate', 'red', 'orange', 'yellow', 'green', 'teal', 'sky', 'blue', 'violet', 'pink'],
    why: 'The fourteen commands that colour what is written or drawn on a shape are found by the beginnings of "colour": with a shape selected they can run, and led for "col", "colo" and "colou", where a connector\'s first colour led, greyed, before they came. A new command takes no leading row from a typing that led before it came: they stand behind until one of their own words is typed whole ("text", "colour", "ink", a colour\'s name), in both interfaces, and from "text c" on they lead.',
  },
  {
    commands: ['style.gradient', 'view.background.gradient'],
    words: ['gradient'],
    why: 'The command that adds a gradient to the fill of the selected shapes and takes it off again, and the one that does the same for the canvas, bear titles that begin with "add a" and "remove": each led "add a", where "Add an extension from a file" leads, and the one of the canvas is found by "colour" and "background", where the colours of the canvas lead. A new command takes no leading row from a typing that led before it came: both stand behind until "gradient" is typed whole, and there each leads by its title.',
  },
  {
    commands: ['style.picture'],
    words: ['texture', 'tiled'],
    why: 'The command that fills the selected shapes with a picture says "fill" and "picture" in its title: it led "picture", "a picture" and "pictu", where the command that chooses a picture for the canvas and the row that shows the picture of an explanation lead, and "fill with", where the first colour of a fill leads. A new command takes no leading row from a typing that led before it came: it stands behind until "texture" or "tiled" is typed whole, which found nothing before it came, and it leads where it alone is found, as for its title typed out.',
  },
  {
    commands: ['tabs.new', 'tabs.duplicate', 'file.openInTab', 'tabs.close', 'tabs.closeOthers', 'tabs.closeRight', 'tabs.pin', 'tabs.unpin', 'tabs.next', 'tabs.previous', ...Array.from({ length: 9 }, (_, at) => `tabs.go.${at + 1}`)],
    words: ['tab'],
    why: 'The diagrams\' tabs: their titles are the shortest that begin with "new", "next", "previous", "close" and "go to", so "New tab" led for "n", "Next tab" for "next" where "Next step" did, "Close tab" for "close", "Open diagram in a new tab" for "open a", and nine rows "Go to tab …" stood between "Go to Story" and "Go to Observe". Until "tab" is typed each of those typings is what it was; "tab", "new tab", "close tab", "next tab" and "go to tab 2" lead with the tabs.',
  },
  {
    commands: ['diagram.moveInto'],
    words: [],
    whileItCannotRun: true,
    why: '"Move into the diagram inside…" needs shapes selected. With some selected "move into", "move inside", "put in" and "put inside" lead with it. With none it is greyed, and by its title it took the first row of "move into" from "Go to the layers panel", of "put in" from the shape "Cloud computer" and, in Simulate, from the row that follows a piece of work: each ran, and Enter then did nothing. Greyed, it stands after what was found before it came and says why it waits; where nothing else is found it is the one row.',
  },
  {
    commands: ['debug.watch', 'debug.watchAway'],
    words: ['watch'],
    alsoWhileItCannotRun: true,
    why: 'The two commands of the watch window of a paused breakpoint: "Watch this stop" brings the window and can run while a run stands at a stop, "Put the watch window away" can run while the window is in sight. Their titles and keywords say everyday words: "window", "stop", "debug" (a watch window is like a debug window), "values", "show", "open", "hide", "close", "put away". Each of those led with something before the two came ("window" with "Put the window back as it opens", "stop" with the agent’s) and leads with it still, but "debug", a debugger’s word, which leads with what its row of ./alsoSaid.ts names first: the two stand behind until their own word "watch" is typed. And the one that cannot run stands behind whatever is typed: at a stop "watch" leads with the one that will do something ("Watch this stop", or with the window in sight "Put the watch window away": its title begins with no "watch", so by its name alone the greyed one would lead), and with no run at a stop "watch" leads with what it led with before (the shape "Watchdog"), the two last, greyed, each saying why.',
  },
  {
    commands: ['debug.toBreakpoint'],
    words: ['leap', 'next', 'breakpoint', 'breakpoints', 'break', 'debug', 'debugger', 'debugging', 'continue'],
    whileItCannotRun: true,
    why: 'The title of the command that puts a run at the next breakpoint begins with "jump" and says "to the". While no breakpoint is set it cannot run, and greyed it led "ju", "jum", "jump to" and "jump to the", where the command that goes to a shape by its name led and, in Story, the last step; in Story it also took the first row of "jump" from the last step. A title takes no leading row from a typing that led before it: while the command cannot run it stands behind until a word of its own is typed whole (a word of a breakpoint or of a debugger, "leap", "next", "continue"), where it leads greyed and says why. With a breakpoint set it stands where its name puts it.',
  },
  {
    commands: ['debug.backToBreakpoint'],
    words: ['back'],
    why: 'The command that puts a run back at the breakpoint that it left says "breakpoint" in its title, and "stop", "pause", "last", "return" and "again" among its words. By its title it took the third row of "breakpoint" from "Clear all breakpoints". It stands behind unless "back" is typed whole, the word that its title begins with: a person who types the title finds it first, and every other typing leads as it led.',
  },
  {
    commands: ['view.shell.bars', 'view.shell.keepSide', 'view.shell.keepUnder'],
    words: ['classic', 'keep'],
    why: 'The simple UI’s three commands of what a place keeps say everyday words in their titles and second lines ("here", "bars", "side panel", "open", "legend", "reload"): typed alone each of those led with another row before the three came. They stand behind unless "classic" or "keep" is typed whole, which lead with the rows they led with all the same.',
  },
  {
    commands: ['view.shell.lean', 'view.shell.full'],
    words: [],
    whileItCannotRun: true,
    why: 'The two commands of the switch between the advanced UI and the simple one, UI-v2: each can run only while the other interface is in use. "Advanced" is the name of the way back, "Classic" the name it had, and "Simple" the name of the way there. Greyed, the way back took the first row of "classic" from the shape theme "Classic shapes", and Enter did nothing where it laid the theme; in the simple UI the greyed way there took "simple" from "Use the Basic interface". Greyed, each stands after what was found before it came and says why it waits; where it can run it stands where its name puts it.',
  },
  {
    commands: ['diagram.checkLinked', 'diagram.updateLinked', 'diagram.previousLinked', 'diagram.itselfLinked', 'diagram.forgetLinked'],
    words: ['linked'],
    why: 'The five commands about the copy that the workspace keeps of a linked diagram say everyday words in their titles ("check", "changes", "update", "use", "previous", "copy", "when", "go", "inside", "forget"). Read with them, "link" led with them, greyed, where the connector’s tool and its rows led, "changes" led with the check where the rows of a scenario’s changes and of the flags led, and "inside" would list the switch among the commands that go inside a shape. They stand behind until "linked", their own word, is typed whole: every sentence of the app that names one of them names it by its whole title, and a Diagram shape’s own menu has them as rows.',
  },
  {
    commands: ['diagram.keptLinked'],
    words: ['kept'],
    why: 'The command that lists the copies of linked diagrams that the workspace keeps says everyday words in its title ("copies", "of", "linked", "diagrams") and can always run, where the five about one copy rest unless a Diagram shape is selected. It stands behind until "kept", the word that its title begins with, is typed whole: "linked" and "linked diagram" lead with the five as they did, and "copy", "copies" and "diagram" with what they led with.',
  },
  {
    commands: ['loop.while', 'loop.recursive', 'loop.none'],
    words: ['loop', 'logic', 'recursive', 'recursion'],
    alsoWhileItCannotRun: true,
    why: 'The three commands that say what a connector from a shape back to itself says of itself have titles of everyday words ("while", "is", "true", "calls", "itself", "nothing", "said") and rest unless such a connector is selected: greyed, the first of them stood second for "let go", before the switch of the single keys. With one selected, "logic", the first word of their titles, leads with the three, and "loop", the word they had, finds them under the shapes of that name. "recursive" and "recursion" lead with them too, two keywords that they share with the command that connects a shape to itself and that find nothing else: with such a connector selected that command is greyed and stood first, by its fewer keywords, where the first of the three led and Enter laid it; with the two words their own, the three stand where their names put them and the greyed command behind them.',
  },
  {
    commands: ['insert.loop'],
    words: ['loop', 'itself', 'recursive', 'recursion', 'again'],
    alsoWhileItCannotRun: true,
    why: 'The command that connects the one selected shape to itself has a title of everyday words ("connect", "this", "shape", "to", "itself") and rests unless one shape is selected. While it cannot run it stands behind whatever is typed: greyed, it passes no row that can run. Where it can run it stands behind until one of its own words is typed whole, and then where its name puts it: fourth for "loop", under the three shapes with that word in their names; second for "itself" in AI factory, under the lens of what runs unattended, which led that word before; first for "recursive", where the three commands of what such a connector says are greyed.',
  },
  {
    commands: ['insert.homeLoop'],
    words: ['loop'],
    alsoWhileItCannotRun: true,
    why: 'The command that adds a loop from one shape out to another and back has a title and keywords of everyday words ("add", "a", "make", "out", "back", "return", "round") and rests unless one or two shapes are selected. It stands behind until "loop" is typed whole and, while it cannot run, behind whatever is typed: "add", "make", "return" and "loo" lead with what they led with before it came. With "loop" typed whole where it can run it leads (its pair of the table above).',
  },
  {
    commands: ['edit.homeLoop.hideArch', 'edit.homeLoop.hideShadow'],
    words: ['hide', 'arch', 'shadow'],
    alsoWhileItCannotRun: true,
    why: 'The two commands that hide the arch or the shadow of the loop that runs from one shape out to another and back have titles of everyday words ("hide", "the", "of") and rest unless such a one is picked. They stand behind until "hide", "arch" or "shadow" is typed whole and, while they cannot run, behind whatever is typed: the word of their titles that is not their own leads with what it led with before the two came, row for row.',
  },
  {
    commands: ['edit.homeLoop.textOut', 'edit.homeLoop.textBack'],
    words: ['way'],
    alsoWhileItCannotRun: true,
    why: 'The two commands that open the text on the way out or on the way back of the loop that runs from one shape out to another and back have titles of everyday words ("loop", "text", "out", "back") and rest unless such a one is picked. They stand behind until "way" is typed whole and, while they cannot run, behind whatever is typed: each word of their titles leads with what it led with before the two came, row for row.',
  },
  {
    commands: ['edit.homeLoop.reverse'],
    words: ['reverse'],
    alsoWhileItCannotRun: true,
    why: 'The command that turns round the loop that runs from one shape out to another and back has keywords of everyday words ("turn", "round", "flip", "swap", "direction", "other", "way") and rests unless such a one is picked. It stands behind until "reverse" is typed whole and, while it cannot run, behind whatever is typed: with a connector selected and with nothing picked, "reverse" and every other word for a connector turned round lead with what they led with before it came, row for row. A picked loop leaves no connector selected: there "reverse" typed whole leads with it.',
  },
  {
    commands: ['edit.homeLoop.colour.cyan', 'edit.homeLoop.colour.mint', 'edit.homeLoop.colour.lilac', 'edit.homeLoop.colour.rose', 'edit.homeLoop.colour.peach', 'edit.homeLoop.colour.azure'],
    words: ['colour', 'color', 'cyan', 'mint', 'lilac', 'rose', 'peach', 'azure'],
    alsoWhileItCannotRun: true,
    why: 'The six commands that give a colour to the loop that runs from one shape out to another and back have a title that begins with everyday words and rest unless such a one is picked. They stand behind until "colour", "color" or the name of one of the six is typed whole and, while they cannot run, behind whatever is typed: with a shape or a connector selected and with nothing picked, every word for a colour leads with what it led with before they came, row for row, and so do "col" and "colou" on their way to the word. Where they can run, "colour" leads with the canvas, as it did, and the six stand under the greyed row that led with it.',
  },
  {
    commands: ['edit.homeLoop.plainShape'],
    words: ['plain'],
    alsoWhileItCannotRun: true,
    why: 'The command that puts the loop that runs from one shape out to another and back to its plain shape has a title of everyday words ("put", "the", "loop", "back", "to", "its", "shape") and rests unless such a one is picked and says a width. It stands behind until "plain" is typed whole and, while it cannot run, behind whatever is typed: each other word of its title leads with what it led with before it came, row for row.',
  },
  {
    commands: ['edit.homeLoop.addPoint'],
    words: ['point'],
    alsoWhileItCannotRun: true,
    why: 'The command that adds a point to a side of the loop that runs from one shape out to another and back has a title of everyday words ("add", "a", "to", "the", "loop") and rests unless such a one is picked in the 2D view. It stands behind until "point" is typed whole and, while it cannot run, behind whatever is typed: each other word of its title leads with what it led with before it came, row for row.',
  },
  {
    commands: ['settings.connections'],
    words: ['connections', 'connection'],
    why: 'The command that opens Settings at its part "Connections" is titled by the part’s heading, a shorter title than the connector tool’s that begins with "conn": it led "conn", "conne" and "connec", where that tool led (and, with shapes selected, the rows that draw a connector by keys, which the tool steps aside for), and by its second line "what answers", where a shape of AWS led. A new command takes no leading row from a typing that led before it came: it stands behind until the part’s name, "connections" or "connection", is typed whole. There it leads: a person who types the part’s name means the part, and the shape of AWS that led those two words stands right under it.',
  },
  {
    commands: ['settings.iconPacks'],
    words: ['pack', 'packs'],
    why: 'The command that opens Settings at its tab "Packs" came with the title "Icon packs…" and is still found by it (../oldTitles.ts), a shorter title than an icon set’s that begins with "icon": it led "ic", "ico" and "icon", where the icon set "Icon tiles" led, stood right under the shape "Package" for "pac", and by its second line it led "installed", where two shapes of AWS led. A new command takes no leading row from a typing that led before it came: it stands behind until "pack" or "packs" is typed whole. There it is asked for (the wordings of ./alsoSaid.ts) and leads: the tab says what is installed and where, and "My shapes…", which led those words, stands right under it. After "/", the key that adds a shape, "My shapes…" keeps the first row (./order.ts).',
  },
  {
    commands: ['settings.thisDrawing'],
    words: ['for'],
    why: 'The command that opens Settings at what is saved with the drawing has a title that begins with "Settings" and ends with "this drawing", and a second line that says "look", "text sizes" and "saved": it led "dra", "draw" and "drawing", where the command of a look as drawn and the lesson on drawing led, and stood right under “Settings…” for "settings", where the options of a selected shape stood. A new command takes no leading row from a typing that led before it came: it stands behind until "for" is typed whole, the one word of its title that no other row is asked for by. From "settings for" on it leads, and its title typed whole finds it first.',
  },
  {
    commands: ['help.extend'],
    words: ['extend'],
    why: 'The command of Help that says what a person can add of their own is found by "plugin", "plug-in" and "add-on", and its title begins with "ext": each of those typings led with another row before it came (the two commands of File for extensions, the shape Plugin). It stands behind them, and leads once "extend" is typed whole.',
  },
  {
    commands: ['insert.concept.c4-deployment-node', 'insert.concept.c4-infrastructure-node'],
    words: ['c4'],
    why: 'The names of the two nodes of the C4 model hold "deployment", "infrastructure" and "node", and each of those words led with other rows before the shapes came: "node" with the commands that add a connected shape and, where those are greyed, with the Rounded box; "deployment" with Smoke tests; "infrastructure" with a service of AWS. The two stand behind for every typing but "c4": each of those words leads with what it led with, and the two nodes follow. "deployment node" and "infrastructure node" find nothing else: there the shape leads.',
  },
  ...OPEN_FACTORY_SHAPES.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.open-factory-${shape}`],
      words,
      why: 'The names of the shapes of the pack "Open Factory Spec" begin with letters and hold words that led with other rows before the pack came: "blueprint" with the canvas colour of that name, "factory" with the switch to the AI factory interface, "gate" with the Approval gate, "score" with Evals, "configuration" and "fore" each with a service of AWS. Each shape stands behind while its name is being typed, so such a typing lists what it listed, row for row, and the shape follows. A whole name finds its shape first: nothing else is found for it, or its last word is the shape\'s own ("stage", "start", "worker", "runner", "scorer", "benchmark") and the shape then stands where its name puts it.',
    }),
  ),
  ...CLOUD_ZONES.map(
    ([zone, words]): StandsBehind => ({
      commands: [`insert.concept.cloud-${zone}`],
      words,
      why: 'The names of the zones of the pack "Cloud" begin with letters and hold words that led with other rows before the pack came: "cloud" with the basic shape Cloud, "zone" with the plain Zone, "group" with the command that wraps a selection, "security" with Security scan, "virtual" with Strands Shell, "public" and "private" with services of AWS. Each zone stands behind while its name is being typed, so such a typing lists what it listed, row for row, and the zone follows. A whole name finds its zone first: nothing else is found for it, or its last word is the zone\'s own ("account", "region", "network") and the zone then stands where its name puts it. "vnet", an everyday word for a virtual network, is that zone\'s own too.',
    }),
  ),
  ...NAMED_SERVICES.map(
    ([service, word]): StandsBehind => ({
      commands: [`insert.concept.${service}`],
      words: [word],
      why: 'The names of named services that have a shape of their own (GitHub Issues, Notion, E2B, Claude Platform, Octopus Deploy, Datadog) begin with letters that led with other rows before the shapes came: "e" with Email, "no" with Note, "da" with Database, "oc" with OpenCode, "claude" with Claude Code, "github" with GitHub. Each shape stands behind until the word that is its own is typed whole; where nothing else is found on the way to that word, it leads.',
    }),
  ),
  ...MAKER_SHAPES.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.${shape}`],
      words,
      why: 'The names, the labels and the hints of the shapes of a cloud maker\'s services hold words that led with other rows before the shapes came: "cloudf" with Amazon CloudFront, "workers" with Spawn sub-agents, "kv" with Kiro in VS Code, "dns" with Amazon Route 53, "waf" with AWS WAF, "tunnel" with AWS Site-to-Site VPN, "load balancing" with Elastic Load Balancing, "bucket" with Storage, "sql" with Database. Each shape stands behind while its name is being typed, so such a typing lists what it listed, row for row, and the shape follows. A whole name finds its shape first: nothing else is found for it. A label that found nothing before the shape came ("pages", "r2", "d1", "queues") is the shape\'s own word: typed whole it leads with the shape.',
    }),
  ),
  ...NETWORK_SHAPES.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.net-${shape}`],
      words,
      why: 'The names of the shapes of the pack "Network" begin with letters and hold words that led with other rows before the pack came: "rout" with OpenRouter, "serv" with Service, "fire" with a command of a run, "net" with Boundary, "load" and "point" with commands, "access" with Access policy. Each shape stands behind while its name is being typed, so such a typing leads with what it led with, and leads once its whole name is typed.',
    }),
  ),
  ...NAMED_AGENTS.map(
    ([agent, word]): StandsBehind => ({
      commands: [`insert.concept.${agent}`],
      words: [word],
      why: 'The names of the named agents that have a shape of their own (OpenClaw, NVIDIA NemoClaw, NanoClaw, Hermes Agent, Instinct, Claude Duet, Grok Bot, Meta Muse, OpenAI dots) begin with letters and hold a word that led with other rows before the shapes came: "openc" with OpenCode, "opencl" with Always-on agent, whose hint names OpenClaw, "h" with Hook, "i" with IDE, "claude" with Claude Code, "dots" with Show grid, and "agent" with the shape Agent or with the chat. Each shape stands behind until the word that is its own is typed whole; where nothing else is found on the way to that word, it leads.',
    }),
  ),
  {
    commands: ['look.drawing.dark', 'look.drawing.neon', 'look.drawing.none'],
    words: ['neon', 'look'],
    why: 'The three commands that turn a whole drawing dark, neon and back as it was drawn have titles that say "drawing", "dark" and "as drawn": they would lead "dark", where "Switch between dark and light" leads, "as drawn", where "Colours as drawn" leads, and typings of a drawing. A new command takes no leading row from a typing that led before it came: they stand behind until "neon" or "look" is typed whole, two words that led with no row that says them.',
  },
  ...MEASURES.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.${shape}`],
      words,
      why: 'The names and the hints of the five shapes for measures and limits (Gauge, Metric, Counter, Rate, Threshold) begin with letters and hold words that led with other rows before the shapes came: "ga" with LLM gateway, "me" with a gate, "cou" with Chief of staff, "ra" with RAG database, "th" with commands, "value", "response" and "second" with services of a cloud. Each shape stands behind while its name is being typed, so such a typing leads with what it led with, and leads once its whole name or an everyday word of its own is typed.',
    }),
  ),
  ...PROGRAMS.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.programs-${shape}`],
      words,
      why: 'The names and the hints of the ten shapes of the pack "Files and programs" begin with letters and hold words that led with other rows before the pack came: "scr" and "pr" with commands, "serv" with Service, "config" with AWS Config, "file" and "data" with older shapes, "term" with Terminal agent, "cli" with three older shapes, "env" with Secrets. Each shape stands behind while its name is being typed, so such a typing leads with what it led with, and leads once its whole name or an everyday word of its own is typed.',
    }),
  ),
  ...DATA_PLATFORMS.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.${shape}`],
      words,
      why: 'The names and the hints of the shapes of the pack "Data platforms" begin with letters and hold words that led with other rows before the pack came: "data" with Database, "delta" with AWS Elemental Delta, "table" with Table, "lake", "catalog" and "explorer" with services of AWS, "signal" and "files" with older shapes, "format" and "column" with commands. Each shape stands behind while its name is being typed, so such a typing leads with what it led with, and leads once the name of its product or format, or an everyday word of its own, is typed whole.',
    }),
  ),
  ...THREAT.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.threat-${shape}`],
      words,
      why: 'The names and the hints of the fourteen shapes of the pack "Threat modelling" begin with letters and hold words that led with other rows before the pack came: "ex" and "external" with External system, "proc" and "process" with older shapes, "mar" with a command, "security c" with Security scan, "leg" and "th" with older rows, "data" with Database, "data store" with the Cylinder, "store" with Save, "and" with Traces, "or" with MCP server, "no" with Note, "node" with the Rounded box. Each shape stands behind while its name is being typed, so such a typing leads with what it led with, and leads once its whole name, the word that names it or an everyday word of its own is typed whole.',
    }),
  ),
  ...INCIDENT_RESPONSE.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.incident-${shape}`],
      words,
      why: 'The names and the hints of the four shapes of the pack "Incident response" begin with letters and hold words that led with other rows before the pack came: "inc" with Incoming email, "inci" with Alarm, "evi" with Reviewer, "resp" and "response" with a service of AWS, "phase" with Stage and the phases of a drawing, "action" with Production action, "proof" with Verifier agent, "wrong" with Watchdog. Each shape stands behind while its name is being typed, so such a typing leads with what it led with, and leads once its whole name is typed.',
    }),
  ),
  ...DATA_PARTS.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.data-parts-${shape}`],
      words,
      why: 'The names and the hints of the ten shapes of the pack "Data parts" begin with letters and hold words that led with other rows before the pack came: "rec" and "record" with commands, "ke" and "key" with the help of the keys, "poin" and "pointer" with other commands, "entry" with a service of Azure, "current" with the phases of a drawing, "family" with an icon set, "col" and "column" with commands, "ind" and "index" with a Memory index, "sch" with a Schedule and "schema" with an icon set, "que" with a Queue and "query" with a service of AWS, "exp" with the export of a file, "led" with a Failed build, "cha" with a Chat message and "change" with the command that changes the interface. Each shape stands behind while its name is being typed, so such a typing leads with what it led with, and leads among the shapes once its whole name is typed.',
    }),
  ),
  ...IDENTITY_PARTS.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.identity-parts-${shape}`],
      words,
      why: 'The names and the hints of the four shapes of the pack "Identity parts" begin with letters and hold words that led with other rows before the pack came: "rol" with a Rollback, "tok" with the row that adds a picture, "perm" with a service of AWS, "gro" and "grou" with commands, "person" and "people" with shapes of People, "pass", "time" and "folder" with older rows. Each shape stands behind while its name is being typed, so such a typing leads with what it led with, and leads among the shapes once its whole name is typed.',
    }),
  ),
  ...TEXT_BLOCKS.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.text-blocks-${shape}`],
      words,
      why: 'The names and the hints of the three shapes of the pack "Text blocks" begin with letters and hold words that led with other rows before the pack came: "t" with the row that adds a Text, "ti" with a command or a Timer, "tit" with the sizes of the text of a drawing, "titl" with the command that renames a layer, "cod" and "code" with a Code push, "term" to "termina" with a Terminal agent, "large", "line", "font", "name", "drawing", "part", "space", "dark" and "first" with commands, "shell" and "console" with older shapes. Each shape stands behind while its name is being typed and for the words of its hint, and leads among the shapes for its name typed whole: "title", "code block", "terminal".',
    }),
  ),
  ...EVERYDAY_THINGS.map(
    ([shape, words]): StandsBehind => ({
      commands: [`insert.concept.everyday-${shape}`],
      words,
      onlyNamed: true,
      why: 'The names, the hints and the everyday words of the sixteen shapes of the pack "Everyday things" begin with letters and hold words that led with other rows before the pack came: "home" and "key" with commands, "store", "package", "delivery", "post" and "payment" with shapes of software. Each shape stands behind for these, and leads among the shapes once the word that says the thing is typed whole.',
    }),
  ),
  {
    commands: ['sankey.add'],
    words: ['sankey', 'sankeys'],
    why: 'The command that adds a Sankey has a title that begins with "Add a" and keywords that are everyday words: it led "add a", where the row that adds an extension leads, and in Story "add a s", where the row that adds a step leads. A new command takes no leading row from a typing that led before it came: it stands behind until "sankey" is typed whole, and on the way to that word it is in the list.',
  },
  {
    commands: ['brand.make'],
    words: ['brand', 'brands'],
    why: 'The command that makes a brand of the drawing has a title that begins with "Make a": it led "make a" in Basic, where the row that creates a diagram inside leads. A new command takes no leading row from a typing that led before it came: it stands behind until "brand" is typed whole.',
  },
  {
    commands: ['edit.makeSankey'],
    words: ['sankey', 'sankeys'],
    why: 'The command that makes a Sankey of a table that was pasted as text has a title that begins with "Make a": it led "make a" in Basic, where the row that creates a diagram inside leads. A new command takes no leading row from a typing that led before it came: it stands behind until "sankey" is typed whole, and there it stands under the command that adds one.',
  },
  {
    commands: [
      'sankey.style.ribbons',
      'sankey.style.paper',
      'sankey.colours.drawing',
      'sankey.colours.meaning',
      'sankey.colours.one',
      'sankey.steps',
      'sankey.tidy',
      'sankey.copyTable',
      'sankey.selectWhole',
      'sankey.plain',
      'sankey.back',
      'sankey.bend.straighten',
      'sankey.amounts',
    ],
    words: ['sankey', 'sankeys'],
    alsoWhileItCannotRun: true,
    why: 'The commands of a picked Sankey have "Sankey" in their titles and rest unless a bar or a band of one is picked. They stand behind until "sankey" is typed whole and, while they cannot run, behind whatever is typed: with nothing of a Sankey picked "sankey" leads with the command that adds one, as before they came, and "s3", "plain" and "make a" with what they led with.',
  },
  {
    commands: ['shape.setState'],
    words: ['state'],
    why: 'The command that sets the state of the selected shapes has the shortest title that begins with "set": it led "set" where the command that sets a breakpoint led, "set s" where the one that sets a start point led, and "set st" where the one that sets the start view led. A new command takes no leading row from a typing that led before it came. It stands behind until "state" is typed whole; for "state" alone its pair above says who leads.',
  },
  {
    commands: ['view.gridStyle.lines', 'view.gridStyle.dots', 'view.gridStyle.scanlines'],
    words: ['scanlines', 'scanline'],
    why: 'The three commands that draw the grid as lines, as dots or as scanlines have titles that begin with "Grid" and second lines that say "usual", "dot", "lines" and "cross": they led "grid", "lines" and "grid dots", where Show grid led, "dots", where a shape led, and "style", "usual" and "crossing", where other commands led. A new command takes no leading row from a typing that led before it came: they stand behind until "scanlines" or "scanline" is typed whole, and lead a typing that found nothing before, as "grid style" and their titles typed with the colon.',
  },
  {
    commands: ['view.gridColour'],
    words: [],
    why: 'The command that opens the panel of the colour of the grid has a title that begins with "Grid" and ends with "colour", a search word "color" and a second line that says "usual": it led "gri" and "grid", where Show grid led, "grid c", where the canvas properties led, "col" to "colour", where the colour of a layer led, and "usual", where another command led. A new command takes no leading row from a typing that led before it came. It has no word of its own, so it stands behind whatever is typed and leads where it is the one row found: from "grid co" on.',
  },
  {
    commands: ['layer.sheetGlow', 'layer.sheetsNoGlow'],
    words: ['glowing'],
    alsoWhileItCannotRun: true,
    inThisOrder: true,
    why: 'The two commands that give the sheet of a layer a glowing edge and take it off every sheet have titles that say "glowing", "edge", "sheet", "layer" and "take … off" and search words such as "light": they led "glow", where the command that holds still what moves leads, "edge", where the commands that align lead, and "take off", and stood second for "light". They stand where their names put them once "glowing" is typed whole, the one that gives the edge first; the way back, while no sheet glows, passes no row that was found before it came.',
  },
  {
    commands: ['view.stopMoving'],
    words: ['moving', 'pulsing', 'glow', 'glows'],
    why: 'The command that holds the moving dashes and the pulsing glows of the page still has a title that begins with "Stop": by it the command stood second for "stop", above the two rows that stood under the command that stops the agent, in Basic above the command that stops the data flow, and third for "sto". A new command takes no row from a typing that led before it came: it stands behind until "moving", "pulsing", "glow" or "glows" is typed whole, so "stop moving", "moving" and its title lead with it.',
  },
  ...[...shapesPastFirstSets()].map(
    ([shape, pack]): StandsBehind => ({
      commands: [`insert.concept.${shape}`],
      words: [pack],
      onlyNamed: true,
      why: 'A shape that comes to a pack after the first set of that pack takes no leading row from a typing that led before it came. It stands behind until the word of its pack is typed whole, or what was typed is its whole name or its whole label.',
    }),
  ),
  {
    commands: ['view.record.take'],
    words: ['record', 'recording'],
    why: 'The command that starts and stops a recording has a title that begins with "Start" and holds "stop": by it the command led "start" in Basic, greyed, where the new chat with the agent led, stood among the first rows of "start view", and stood third for "stop", above the setting of scrolling. It stands behind until "record" or "recording" is typed.',
  },
  {
    commands: WRITE_AS_ROWS,
    words: ['notation', 'write'],
    inThisOrder: true,
    why: 'The four commands that write the drawing in another notation say "threat model", "plain shapes", "C4 model" and "the same drawing" in their titles and second lines: they led for words of the packs C4 model and Threat modelling, of an icon set, of the Basic interface and of a view. They stand behind until "write" or "notation" is typed whole.',
  },
  {
    commands: ['shape.standUp', 'shape.layFlat'],
    words: ['it', 'logo', 'solid'],
    alsoWhileItCannotRun: true,
    why: 'The command that stands the SVG picture of a shape up as a solid body and the one that lays it flat say "stand", "up", "3D", "lay" and "flat" in their titles: they led for the layers, for the views, for the switch of the labels and for the beginnings of names of shapes. They stand behind until "logo", "solid" or the "it" of their titles is typed whole: "stand it" and "lay it" are the way to them.',
  },
  {
    commands: ['arrange.checkPicture', 'arrange.fixLines'],
    words: ['check', 'fix', 'problems', 'warnings', 'repair', 'mend'],
    why: '"Check the picture" and "Fix lines and layers" hold whole words that led with other rows: "picture" chooses one for the canvas or shows the one of an explanation, "line" draws a connector and "lines" is the grid. They stand behind until one of their own words is typed.',
  },
  {
    commands: ['file.exportSeveral'],
    words: ['export'],
    why: 'The command that exports several diagrams says "diagrams" in its title and is found by "gallery" and "many": it led for the recent diagrams, for the browser of examples and for the tick of a layer. It stands behind until "export" is typed whole.',
  },
  {
    commands: ['diagram.putCopy', 'diagram.updateCopy'],
    words: [],
    why: 'The command that brings such a copy up to date is found by "up to", "date" and "original", and leads for them only where nothing else is found. The command that puts a copy of a diagram of the workspace inside the selected shape says "put", "here", "diagram" and "inside": greyed on a page with no workspace it led "put in" in Basic, where a shape led, and "reuse", and stood among the first rows of "here" and "pad". It stands behind whatever is typed and leads where it is the one row found, as from "put a c" on.',
  },
]
