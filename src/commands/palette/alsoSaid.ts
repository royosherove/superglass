import { callHoldsWords } from '../../factory/words/callWaits'

/**
 * The few words that ARE a command to the person typing, though its title says it another way. Each word typed out
 * whole finds its command as the title typed out whole would (./order.ts gathers them, in AI factory alone); a
 * word still being typed finds what it found before, but where a pair of ./stepsAside.ts asks its command alone
 * (“rob” on its way to “robot”). One word each: a name of several words never counts.
 *
 * In a view that has a command of its own for the word (“New story”, “Run for a month”) that command keeps the
 * first row (`theViewsOwnFirst` of ./order.ts).
 *
 * Written as a row says them beside its title (“also: run”): a word in small letters, a short name in capitals.
 *
 * By command id, in their one place, each with its reason: no definition of a command carries these, so a word is
 * added or struck here and nowhere else. ./firstRows.ts holds what each must bring first. The table is words, and
 * imports ONE thing: the words of a call that frees its place, which the app writes once
 * (src/factory/words/callWaits.ts) and a wording of `ALSO_ASKED` says.
 */
export const ALSO_SAID: Readonly<Record<string, readonly string[]>> = {
  // “team” IS the command that gives the selected shapes a team, to the person who selected them. On a
  // drawing that has a shape whose name only BEGINS with the word (“Teams”), the command leads the page's list while it can run and the shape's row “Go to”
  // stands under it (./onDrawing.ts: a word that is a command is the first rung); a WHOLE name still finds its shape: “teams” is the shape named Teams.
  // Greyed, the command leads nothing: the shape of the catalogue does, as before it came (its pair of ./stepsAside.ts).
  'teams.set': ['team'],
  // To someone building a factory an agent is the shape, not the chat, and so is a coding agent. “robot” and
  // “robots” redrew every shape in another theme, and “bot” answered a greyed row.
  'insert.concept.agent': ['agent', 'coding', 'robot', 'robots', 'bot'],
  // The short names of a factory's own steps: each found a shape that only begins with the letters.
  'insert.concept.pull-request': ['PR'],
  'insert.concept.ci-pipeline': ['CI'],
  // “review” is the step that reviews; Review app, which begins with the word, is a place to try a change out.
  'insert.concept.code-review': ['review'],
  'insert.concept.mcp-server': ['tool'],
  // The one who asks for the work, not the piece of work “Customer need”; a person, not “Human step”.
  'insert.concept.user': ['customer'],
  'insert.concept.person': ['human'],
  // The model and the database, not the shapes whose names begin with the letters (LLM gateway, RAG DB).
  'insert.concept.model': ['LLM'],
  'insert.concept.database': ['DB'],
  // What people call a connector: each answered a greyed row of the connector's looks.
  'tool.connect': ['arrow', 'line'],
  // The drawing while a factory is built; in Story the view's own New story keeps the first row.
  'file.new': ['new'],
  'agent.chat': ['chat'],
  // The play button.
  'run.toggle': ['run'],
  // What a person before a room calls presenting: the four commands that pan the view have the word, for sliding it.
  'factory.present': ['slide'],
  'edit.delete': ['remove'],
  // The tutorials, which F1 opens, before the list of shortcuts.
  'help.tutorials': ['help'],
  // The dialog of a person's own choices, by the two verbs for it: “configure” led with the agent's three choosers
  // and “customize” found nothing. “config” stays the shape “AWS Config” while a factory is built.
  'file.settings': ['configure', 'customize'],
  // Going to something on the drawing by its name, by the words a person has for it. “find” answered a greyed row
  // while a factory is built (“Mark this finding as intended”), and “locate” one in Observe (“Show on the diagram”).
  'select.byName': ['jump', 'find', 'search', 'locate'],
}

/**
 * WHAT A PERSON ASKS FOR, in their own words, where no word of a command says it: “get help”, “open a file”,
 * “duplicate a shape” (thirteen phrases whose first row did not answer them: it was a
 * shape nobody asked for, a switch, or nothing at all). Each wording TYPED WHOLE finds its command as the title
 * typed whole would, in AI factory alone, as the words above (but for the two of `ASKED_IN_BASIC_TOO`, at the
 * end of this file), and the row says the wording beside its title. A
 * wording counts for NO TYPING BUT ITSELF: no word of it lists the command and no beginning of it does, so every
 * other typing gives the list it gave (`askedWhole` of ./order.ts). After the opening words of a question it is
 * the rest that is read: “how do I get help?” is “get help”. In a view that has a command of its own that holds
 * the words whole, that command keeps the first row, as for a word above.
 *
 * By command id, each with its reason; several commands may share a wording (the six that align), and stand in
 * the registry's order. Written in small letters. ./firstRows.ts holds what each must bring first.
 */
export const ALSO_ASKED: Readonly<Record<string, readonly string[]>> = {
  // The way out of a diagram: “exit”, “leave” and “leave the diagram” ask for it too. The row that led
  // each keeps its place and the command stands right under it (pairs of ./stepsAside.ts): the word of the whole screen is not its keyword for that reason. In
  // Basic as well (`ASKED_IN_BASIC_TOO`).
  'diagram.goOutside': ['exit', 'leave', 'leave the diagram'],
  // The microphone: “voice”, “listen” and “hear” ask for the command that turns it on and off too. The row that
  // led each keeps its place and the command stands right under it (a pair of ./stepsAside.ts). AI factory alone: Basic has the command, found by its
  // title and its own keywords, and not these wordings.
  'voice.listen': ['voice', 'listen', 'hear'],
  // What scrolling on the diagram does: “mouse wheel”, “zoom with mouse” and “magic mouse” ask for the
  // command that makes scrolling zoom (the two that name a mouse in their titles led them), “two fingers” for the one that goes by the device. In Basic as well
  // (`ASKED_IN_BASIC_TOO`): the three commands are of both interfaces.
  'settings.scrollZooms': ['mouse wheel', 'zoom with mouse', 'magic mouse'],
  'settings.scrollByDevice': ['two fingers'],
  // The size of the interface's text: the words of making text larger ask for the command that opens
  // the size too, so that AT THE LARGEST SIZE, where neither the shape's row (nothing selected) nor the command that makes the text larger can run, the first row
  // is one that runs. While either can run it leads and this command stands under it (pairs of ./stepsAside.ts). In Basic as well (`ASKED_IN_BASIC_TOO`).
  'settings.textSize': ['larger text', 'bigger text', 'increase font', 'increase font size', 'text size'],
  // The text sizes of a drawing are a part of Settings whose title says "sizes": the two words that a person types for any size of text ask for the command that
  // opens that part AND for the command of the interface's text, which led them and leads still: the two stand in the registry's order, this one right under
  // that one, and what stepped aside for that one steps aside as before (./stepsAside.ts). In Basic as well (`ASKED_IN_BASIC_TOO`).
  'settings.drawingTextSizes': ['text size'],
  // The marker that says "you are here" on a drawing: its choices are a part of Settings, and
  // no word of that command says so (a keyword there turned a pinned row). Typed whole, each of the three finds “Settings…”: what led for them was found by
  // scattered letters. In Basic as well (`ASKED_IN_BASIC_TOO`): the command is of both interfaces.
  'file.settings': ['marker', 'map marker', 'you are here'],
  // The mark “not meant to run as a factory”: a person who has drawn an architecture asks for it by that
  // word. The shapes of an architecture are found by it too, and led: the first of them leads still, and the command stands right under it (./stepsAside.ts).
  'factory.runsAsFactory': ['architecture'],
  // The hand-offs between teams: three questions a person asks the command by, which no word of it says in that
  // order; what led for them was found by scattered letters. (“hand-offs”, “between teams” and its title lead with it by its own words; “handoffs” is under
  // the row that led: a pair of ./stepsAside.ts.)
  'observe.look.between': ['teams wait', 'who waits for whom', 'waits for another team'],
  // The lanes: “by lane” is the command that arranges a drawing in lanes by team (the command that gives shapes a team
  // led it greyed, by its keyword).
  'arrange.lanes.team': ['by lane'],
  // The lens of the teams has phrases of its own that lead on every drawing: no shape's name says “by”, “lens” or “show”. And “who
  // owns” is the question the command that gives shapes a team answers (what led for it was found by scattered letters).
  'factory.lens.teams': ['by team', 'team lens', 'show teams'],
  'teams.set': ['who owns'],
  // The design document: asked for by its name, it is SAVED first (the command that saves it leads, the one
  // that opens its dialog right under it: that one's title is the two words). In Basic as well (`ASKED_IN_BASIC_TOO`): the two commands are of both interfaces.
  'deliver.document.save': ['design document', /* and its short name */ 'design doc'],
  // The decisions recorded on a drawing: “decision” is the shape of that name, the diamond, as it was
  // before the commands came; typed whole, the word finds the command that adds one and the one that opens them all RIGHT UNDER THE SHAPE, over the next shape
  // (pairs of ./stepsAside.ts). In AI factory alone: in Basic the two stand third and fourth, as they did.
  'decisions.add': ['decision'],
  'decisions.open': ['decision'],
  // The gallery of patterns: the command's title says “pattern”; the plural found only rows by scattered
  // letters. In Basic as well (`ASKED_IN_BASIC_TOO`): the command is of both interfaces.
  'file.patterns': ['patterns'],
  // “comes in with” is what the command that says with which phase the selected shapes come in is asked by: the name of
  // its field. Where the command cannot run (no phases, nothing selected) the row that says what the thing under the pointer is leads, as it did, and the command
  // stands right under it; where it can, the command leads “come in”, “comes in”, “come in with” and the three words (pairs of ./stepsAside.ts).
  'phase.comesIn': ['comes in with'],
  // The roadmap: “timeline” and “what changes” are what a person asks it by. Each led with another row
  // before the command came (the dock of a run and, in Observe, the trace; the comparison of two runs): typed whole, each finds the command RIGHT UNDER THAT ROW
  // (a pair of ./stepsAside.ts).
  // And, by the seat's end notes (27 November): “plan” and “numbers”, each under the row that led (a shape of the library; the lens of a step's numbers), and
  // “compare phases” and “done a day”, for which only letters were found.
  'roadmap.show': ['timeline', 'what changes', 'plan', 'numbers', 'compare phases', 'done a day'],
  // The phases of a drawing: “phase” alone is the shape whose other name it is, a stage of a factory, as before the
  // twelve commands came; typed whole, the word finds the command that gives a drawing its phases RIGHT UNDER THAT SHAPE (a pair of ./stepsAside.ts), before the
  // eleven others, whose titles say the word.
  // And “phases view”: the view's command leads it, and this one is asked for by the two words so that it stands right under (its pair).
  'phase.start': ['phase', 'phases view'],
  // The walls of a zone: the words a person says for what the setting sizes. “frame” and “sandbox” led with
  // other rows (the row that frames the selection, the shape of that name): typed whole, each finds the command right under that row (a pair of
  // ./stepsAside.ts); nothing was found for “enclosure”, which leads with it.
  'settings.zoneWalls': ['frame', 'sandbox', 'enclosure'],
  // The live AWS. The command that says what a shape stands for has no keywords: “bind”, “arn” and “aws” are what a person
  // types for it, and each led with another row (the sheet of the keys, the lesson of the open view, the shape of an AWS account): typed whole, each finds the
  // command right under that row (a pair of ./stepsAside.ts). The command that plays the recorded request is asked for by “replay”, right under the shape of that word.
  'aws.standsFor': ['bind', 'arn', 'aws'],
  'aws.playRecorded': ['replay'],
  // “Remove start point” and “Remove end point” are what the stage's menu says for a shape that is one, and a person types what they read a moment ago:
  // with a shape selected that is none the two commands' titles say “Set …”, and the words whole reach them all the same. “remove end” too: what led
  // for it was found by letters inside “bend”. NOT “remove start”: that is the start view's removal.
  'startEnd.start': ['remove start point'],
  'startEnd.end': ['remove end point', 'remove end'],
  // “Put in…” puts the walls of a zone round what is selected, and is asked for by what such a zone is. No word of it says “agent”, and for “zone” and
  // “boundary” it stood fourth and sixth: typed whole, each finds it, right under the shape or the outline of that name (the pairs of ./stepsAside.ts).
  'shape.putIn': ['agent runtime', 'zone', 'boundary'],
  // What a call that frees its place is called on the bar, on the Design tab and in Bottleneck's lever. The words are written ONCE, in
  // src/factory/words/callWaits.ts (its test holds that no other file writes them), and are read from there. The keywords of the command say
  // the old words and the lever's, and no word of it says the bar's own, which found nothing.
  'simulate.try': [callHoldsWords(true)],
  // The two that led with the switch “Use single-key shortcuts”, found by scattered letters and a keyword: Enter turned single keys off, with no step of Undo.
  // “get help” is what “help” is above, the tutorials; the sheet of shortcuts is asked for by its own name after “see”.
  'help.tutorials': ['get help'],
  'help.shortcuts': ['see keyboard shortcuts'],
  // The canvas is what a colour can be given to while nothing is selected, as for “colour” alone (./stepsAside.ts): a chooser, which changes nothing before a
  // choice. “Next layer colour” led, by its keyword “change”, and Enter recoloured the layer in hand. In both spellings.
  'view.background.custom': ['change the color', 'change the colour'],
  // The file of the app is a diagram: “Open a recorded run…” led, by the “Open a” of its title, and in Basic a greyed row.
  'file.open': ['open a file'],
  // The six that align, greyed until two shapes are selected: the letters of “align” stand scattered through “AWS Billing Conductor”, which led alone, and
  // Enter put that shape in the hand.
  'arrange.alignLeft': ['align shapes'],
  'arrange.alignRight': ['align shapes'],
  'arrange.alignTop': ['align shapes'],
  'arrange.alignBottom': ['align shapes'],
  'arrange.alignCenterX': ['align shapes'],
  'arrange.alignCenterZ': ['align shapes'],
  // The switch that hides the layer in hand, whose keywords say “hide”: “Show this layer and those beneath” led, which puts the layers ABOVE it away.
  'layer.toggleVisible': ['hide a layer'],
  // The shape “agent”, “an agent” and “add agent” lead with: “Handoff from an agent” led, by the “an” of its title.
  'insert.concept.agent': ['add an agent'],
  // The app shares nothing by itself: what is sent to someone is made in the Export dialog, whose keywords say “share”. The zone “Shared filesystem” led, by
  // the start of its name, and Enter put it in the hand.
  'file.export': ['share'],
  // Free text on the layer, whose keywords say “label” and “add”: the shape “Triage agent” led, and Enter put it in the hand.
  'insert.text': ['add a label'],
  // What “new diagram” leads with: the greyed “Create a diagram inside” led, by the words of its title, and Enter did nothing.
  'file.new': ['create a new diagram'],
  // Found nothing: no word of Duplicate says “shape”. Greyed until something is selected, and it says so.
  'edit.duplicate': ['duplicate a shape'],
  // Found nothing: no word of the theme's switch says “use”. What “dark” and “dark mode” lead with; a switch: in the dark theme its Enter goes to light, as theirs does.
  'view.theme': ['use dark mode'],
  // What is installed, and where, is a tab of Settings: the three words for a pack ask for the command that opens it too. It is registered before the
  // command below, so it leads them and that command stands right under it; after “/”, the key that adds a shape, the two stand the other way round
  // (`aShapeBegunLeads` of ./order.ts). In Basic as well (`ASKED_IN_BASIC_TOO` names the wordings).
  'settings.iconPacks': ['pack', 'packs', 'icon pack'],
  // The packs of icons of a workspace are listed where a person's own shapes are, and no word of that command's title says so: “pack” led with the shape
  // “Package” (in Basic two commands of the packets stood above the command too), “icon pack” with a shape theme and “icons” with the services of AWS. In
  // Basic as well (`ASKED_IN_BASIC_TOO`): the command is of both interfaces, and a new drawing of the simple UI opens in Basic.
  'insert.myShapes': ['pack', 'packs', 'icon pack', 'icons', 'my icons'],
}

/** A row of `A_DEBUGGERS_WORDS`: the wordings that mean one thing, and the commands they mean, the one meant first first. */
export interface DebuggersWords {
  said: readonly string[]
  means: readonly string[]
}

/**
 * A DEBUGGER'S WORDS: what someone who debugs code types where a run is debugged, each wording with the commands it means IN THE ORDER
 * THEY ARE MEANT. A wording typed whole finds the commands of its row as their titles typed whole would, never one while it takes something away, and the row says
 * the wording beside its title; THE FIRST OF THEM THAT CAN RUN AND TAKES NOTHING AWAY LEADS, and no other row moves (`aDebuggersWordLeads` of ./order.ts). In AI
 * factory alone. As a wording of `ALSO_ASKED` it counts for no typing but itself; unlike one, it is NOT a word that is also said: no command of the open view
 * takes its first row (“step out” in Story is not the command that deletes a step).
 *
 * A TABLE AND NOT KEYWORDS: “debug” is a keyword of five commands in two files, and which of them led was an accident of the lengths of their keyword strings: at
 * a run paused at a breakpoint it was “Clear all breakpoints”, and Enter cleared them all. The keywords stay: they are what each command is FOUND by (in Basic, on
 * the way to a word, in “debug window”); this says what the whole word LEADS with. A command that steps into or over, when one lands, is one line here.
 *
 * SAID BY THE COMMANDS THEMSELVES, and no row here: “watch” (a title, and the watch window's family of ./stepsAside.ts), “values” (the keywords of the window's
 * two), “next” and “pause” (titles), “continue”, “resume” and “run” (keywords, and the word of `ALSO_SAID` above).
 */
export const A_DEBUGGERS_WORDS: readonly DebuggersWords[] = [
  // The window that shows what the run stands at, then the way on to the next breakpoint, then setting one: with the window in sight Enter goes on.
  { said: ['debug', 'debugger', 'debugging'], means: ['debug.watch', 'debug.toBreakpoint', 'debug.breakpoint'] },
  // What a debugger shows of a stop is the watch window; where it cannot run the two lead with what they led with (the properties panel, a shape).
  { said: ['inspect', 'state'], means: ['debug.watch'] },
  // The window's nouns, as “values” is by its keywords: they find both of its commands, and the one that can run leads.
  { said: ['variables', 'locals'], means: ['debug.watch', 'debug.watchAway'] },
  // The breakpoint's own command while a press would set one (its names say so too: src/runDebug/words.ts). On a shape that has one the way on to the next
  // breakpoint leads, and the command that clears it stands right under.
  { said: ['breakpoint', 'breakpoints', 'break'], means: ['debug.breakpoint', 'debug.toBreakpoint'] },
  // Found by the breakpoint's own keywords and second line too; the second command keeps the clear from being the one row found on a shape that has one.
  { said: ['stop here', 'break here', 'pause here'], means: ['debug.breakpoint', 'debug.watch'] },
  // One step, “Next step”. In Build “step” is the shape of that name, as every word that is a shape and a command.
  { said: ['step'], means: ['run.stepForward'] },
  // A debugger's three steps (src/ui/runDebug/commands.ts): each wording is its own command's title. Where that command cannot run (no run was played yet;
  // “step out” on the main diagram) the one step leads as it did, and the command stands greyed under it and says why.
  { said: ['step over'], means: ['debug.over', 'run.stepForward'] },
  { said: ['step into'], means: ['debug.into', 'run.stepForward'] },
  { said: ['step out'], means: ['debug.out', 'run.stepForward'] },
]

/**
 * THE WORDINGS OF `ALSO_ASKED` THAT COUNT IN BASIC TOO. FOR ONE CASE ONLY, as the flag `inBasicToo` of a pair
 * (./stepsAside.ts): where Basic's own first row for the wording CHANGES A SETTING OR THE DRAWING UNASKED, with no
 * step of Undo. “get help” and “see keyboard shortcuts” led there with the switch “Use single-key shortcuts”, and
 * Enter turned single keys off: they lead with the tutorials and with the sheet, as in AI
 * factory. And the words for a person's packs of icons (“pack”, “icons”): a pack is copied into a workspace by hand, and the list is where a person then
 * looks for it, in whichever interface a new drawing opened. And “remove start point”, “remove end point” and “remove end”: the two commands of a start
 * point and an end point are of both interfaces, as their menu is. Every other wording is AI factory's alone: Basic's list is, to the row, what it was.
 */
export const ASKED_IN_BASIC_TOO: readonly string[] = ['get help', 'see keyboard shortcuts', 'remove start point', 'remove end point', 'remove end', 'patterns', 'design document', 'design doc', 'marker', 'map marker', 'you are here', 'larger text', 'bigger text', 'increase font', 'increase font size', 'text size', 'mouse wheel', 'zoom with mouse', 'magic mouse', 'two fingers', 'exit', 'leave', 'leave the diagram', 'pack', 'packs', 'icon pack', 'icons', 'my icons']

/**
 * WORDINGS THAT COUNT ONLY WHILE THEIR COMMAND IS TICKED. A command that is a switch does the opposite thing once it is on:
 * “mute” asks for the microphone's command while it listens, and must not find it while it does not (Enter would turn on what a person asked to turn off). Each
 * counts as a wording of `ALSO_ASKED` does (the typing whole and nothing else; the row says the wording), is read at every key (`foundBy` of ./order.ts), and counts in
 * Basic only where `ASKED_IN_BASIC_TOO` names it. No wording stands in both tables for one command. Its rows (./firstRows.ts): one in a state where the command is
 * ticked and leads, one in a state where it is not ticked and is not the first row.
 */
export const ASKED_WHILE_TICKED: Readonly<Record<string, readonly string[]>> = {
  // The microphone: while it is on, the three ask for the command that turns it off.
  'voice.listen': ['stop listening', 'microphone off', 'mute'],
}
