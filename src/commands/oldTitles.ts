import { AWS_NAMED_BEFORE } from '../model/aws'
import { EARLIER } from '../name.mjs'

/**
 * The titles a command had before it was renamed, in their one place. A person who learned “Make the factory so”
 * types it into the list of commands and gets “Write the what-if into the drawing”: the list reads this table
 * where it gathers what a command is found by (`searchRows` of ./palette/model.ts) and nowhere else, so no old
 * title is sprinkled into a command's keywords. A command that is renamed gains a row here in the same change;
 * ./oldTitles.test.ts types every one of them into the list. The table is words, but for two imports: the names
 * that the product had before, for a title that says the name, and the names that AWS's services had before.
 *
 * The rows are the renamed titles, in the order they were laid.
 */
export const OLD_TITLES: Readonly<Record<string, readonly string[]>> = {
  'simulate.whatIf.adopt': ['Make the factory so'],
  'bottleneck.adopt': ['Make the factory so'],
  'bottleneck.back': ['Take back what was kept last'],
  'simulate.here.reset': ['Back to as drawn here'],
  'simulate.try': ['Try the first thing offered'],
  'simulate.here.more': ['One more at once here'],
  'simulate.here.fewer': ['One fewer at once here'],
  'simulate.whatIf.keep': ['Make the what-if part of the scenario'],
  'bottleneck.join': ['Add to the what-if on the stage'],
  'simulate.push': ['Push it: twice the work'],
  'story.nameWork': ['Name the lead'],
  'observe.part.lead': ['Read the lead'],
  'observe.part.load': ['Read the load'],
  'simulate.load.listed': ['Send only what is listed'],
  'factory.dock': ['Show or hide the dock'],
  'factory.waits': ['What work waits for: show or hide'],
  'story.shows': ['Bring the selection onto the stage with this step'],
  'build.by.agent': ['Done by an agent'],
  'build.by.code': ['Done by code'],
  'build.by.person': ['Done by a person'],
  'build.usual': ['Use the usual numbers'],
  'build.status.none': ['Mark as not said'],
  'build.kinds': ['Kinds of work'],
  'build.role.next': ['Connector: make it the next of hand-off, call, uses, relation'],
  'focus.stage': ['Go back to the stage'],
  'view.ui': ['Show interface'],
  'scenario.new.day': ['New scenario with a load: a working day'],
  'scenario.new.week': ['New scenario with a load: a working week'],
  'observe.look.next': ['Look at the next thing'],
  'observe.look.all': ['Look at everything'],
  'observe.look.memory': ['Look at memory and context'],
  'observe.look.people': ['Look at people'],
  'observe.look.blind': ['Look at what leaves a record'],
  'story.wayOn.first': ['Take the first way on'],
  'story.note': ['Add a caption with nothing moving'],
  'story.fold': ['Tell it together with the step before'],
  'story.otherWay': ['Take the other way from here'],
  'story.branch': ['Tell another way from here'],
  'story.retell': ['Tell it differently from here'],
  'story.nameTag': ['Name tag on the work'],
  'story.camera': ['Camera closes in on each step'],
  'observe.trace': ['Go to the rows'],
  'observe.allWork': ['All work'],
  'observe.captions': ['Say what happens'],
  'bottleneck.play.new': ['A thing to try…'],
  'bottleneck.try': ['Try what is in hand'],
  'bottleneck.play.edit': ['Change what this sets'],
  'view.gizmo': ['Show move gizmo'],
  'view.projection': ['Orthographic projection'],
  'style.cycleRouting': ['Next connector routing', 'Next kind of line'],
  'style.cycleDash': ['Next line style'],
  'view.background.blueprint': ['Background: Blueprint'],
  'view.background.paper': ['Background: Paper'],
  'view.background.graphite': ['Background: Graphite'],
  'view.background.white': ['Background: White'],
  'view.background.black': ['Background: Black'],
  'layer.solo': ['Show only this layer'],
  'layer.focus': ['Focus on this layer'],
  'layer.focusToggle': ['Keep this layer in focus'],
  'layer.showOnlyTicked': ['Show only the ticked layers'],
  'simulate.whatIf.none': ['No what-if'],
  'bottleneck.none': ['No what-if'],
  'build.intended': ['That is intended'],
  'bottleneck.aside': ['Not now'],
  'bottleneck.keep': ['Keep it and begin again'],
  'factory.stream': ['Play the whole stream'],
  'simulate.load.stream': ['Send a stream'],
  'bottleneck.load.stream': ['Send a stream'],
  'scenario.fromHere': ['Make a scenario from what is here'],
  'run.compare': ['Compare with the factory as drawn'],
  'bottleneck.ask': ['Ask the agent'],
  'factory.lens.next': ['Lens: the next one'],
  'factory.lens.none': ['Lens: nothing'],
  'factory.lens.setup': ['Lens: numbers'],
  'factory.lens.by': ['Lens: who does the work'],
  'factory.lens.memory': ['Lens: memory and context'],
  'factory.lens.unattended': ['Lens: what runs by itself'],
  'factory.lens.record': ['Lens: what leaves a record'],
  'factory.lens.people': ['Lens: people'],
  'factory.lens.waiting': ['Lens: waiting'],
  'factory.lens.load': ['Lens: how busy'],
  'factory.lens.cost': ['Lens: cost'],
  'factory.lens.time': ['Lens: time'],
  'factory.lens.outcomes': ['Lens: outcomes'],
  'run.again': ['Run it again with other luck'],
  'run.luck.worst': ['Show the worst of the 40 lucks'],
  'run.luck.typical': ['Show the typical one of the 40 lucks'],
  'run.luck.best': ['Show the best of the 40 lucks'],
  'run.luck.own': ["Go back to the scenario's own luck"],
  'run.follow': ['Hold the camera on the lead'],
  'select.byName': ['Select a shape by its name…'],
  // 27 November 2026: one rule for renaming (Shift+Enter), and Enter opens a shape's options.
  'edit.text': ['Edit text'],
  // “Phases” is the view's name now.
  'phase.start': ['Phases'],
  // The button that switches between the two interfaces says what a press does, and its two commands say the button's words.
  'view.shell.lean': ['Use the simple UI'],
  'view.shell.full': ['Use the classic UI'],
  // The bars of the first interface are named as that interface is.
  'view.shell.bars': ['Use the classic bars here'],
  // The title says the product's name: it had one title for each name that the product had before.
  'file.export.json': EARLIER.map(({ display }) => `Export as ${display} file (JSON)`),
  // A service that AWS renamed: the row that adds it is found by the name the service had.
  ...Object.fromEntries(AWS_NAMED_BEFORE.map(([id, name]) => [`insert.concept.${id}`, [name]])),
  // The command puts the run at the next breakpoint and plays nothing: “Go on” read as playing on.
  'debug.toBreakpoint': ['Go on to the next breakpoint'],
  // The tab of Settings holds packs of shapes as well as icon sets, and is named by the one word.
  'settings.iconPacks': ['Icon packs…'],
  // The round of the outline of a zone gained a fourth choice, and the title says every choice.
  'style.zoneDash': ['Next zone dashes: solid, dashed, dotted'],
}

/** The titles the command had, oldest first; none for a command that was never renamed. */
export function oldTitlesOf(id: string): readonly string[] {
  return OLD_TITLES[id] ?? []
}
