import { registerViewCommands } from '../../../commands/defs/factory'
import type { ViewCommandDef } from '../../../commands/defs/factory'
import * as actions from './actions'
import { runBeats, useStory } from './store'

/**
 * The Story view's own commands: twenty-seven, in the order the Factory menu's Story submenu, the palette and
 * the cheat sheet list them. First the eighteen of the specification's table (docs/design/ai-factory-spec.md,
 * 9.7), in its order and with its titles; after them the nine the view has beyond that table and keeps
 * (recording by clicking, the route, other ways, the directed camera, the export, how a shape looks, what else a
 * step lights). Each runs one function of actions.ts and nothing else; whether it can run, and the sentence it
 * shows when it cannot, are that file's `can` and `whyNot`.
 *
 * `registerViewCommands` makes every one of them run only while Story is open in AI factory, and refuses a
 * chord outside the six a view may use. Five are bound here, each to what the grammar of the keys gives that
 * chord in every view (2.6): Shift+6 adds the next step, Shift+Y goes to the next step that cannot happen,
 * Shift+Z takes the first way on, Shift+Q edits the caption, Shift+9 is the next of the ways this story goes.
 * Shift+8 is free. Presenting (Shift+5) and keeping a path as a story (Shift+7) are no commands of this view:
 * they are the shared `factory.present` and `scenario.fromHere`, which mean here what they mean everywhere.
 */

/** A command as it is written below: `enabled` and the reason are added for all of them alike. */
interface Row {
  id: string
  title: string
  keys?: string[]
  /** Words a person would type to find it. */
  keywords: string
  /** What the palette says after the title. */
  hint?: string
  run: () => void | Promise<void>
  /** For a switch and for a command that turns something on and, pressed again, off. */
  checked?: () => boolean
}

/** The title of `story.nameWork`, and the tooltip of the work's name on Story's card (./WorkCard.tsx). */
export const NAME_WORK_TITLE = 'Name the piece of work this story follows'

/** The title of `story.fold`, and the words of its button on a step of Story's tab (./StepEditor.tsx). */
export const FOLD_TITLE = "Remove this step's caption and tell it with the step before"

/** The title of `story.note`, and the words of its button under the step in hand in Story's tab (./StepEditor.tsx). */
export const NOTE_TITLE = 'Add a step that is only a caption'

/** The title of `story.branch`, and the words of its two buttons in Story's tab (./StepEditor.tsx, ./OtherWays.tsx). */
export const BRANCH_TITLE = 'Copy the story up to this step and go on another way'

/** The titles of `story.nameTag` and `story.camera`, and the words of their switches in Story's tab (./TellingOptions.tsx). */
export const NAME_TAG_TITLE = 'Show the name tag on the work'
export const CAMERA_TITLE = 'Zoom in on each step'

/** The title of `story.look`, and the words of its button on a step of Story's tab while no one shape is selected (./StepLooks.tsx). */
export const LOOK_TITLE = 'Change how the selected shape looks from this step on'

/** The title of `story.lights`, and the words of its button on a step of Story's tab (./StepLights.tsx). */
export const LIGHTS_TITLE = 'Light the selection at this step'

const settings = () => useStory.getState().settings

/** The eighteen commands of the specification's 9.7, in the order of its table. */
const TABLE: readonly Row[] = [
  {
    id: 'story.caption',
    // The apostrophe a keyboard types: the palette finds a command by its title as it is typed.
    title: "Write this step's caption",
    keys: ['Shift+Q'],
    keywords: 'edit text words say subtitle type describe sentence explain',
    hint: 'In the Story tab. With no steps yet: keeps the path first',
    run: () => actions.editCaption(),
  },
  {
    id: 'story.addStep',
    title: 'Add the next step',
    keys: ['Shift+6'],
    keywords: 'hop ways on selection append write where the lead goes connector',
    hint: 'After the last step: along the only connector, or you choose',
    run: () => actions.addStep(),
  },
  {
    id: 'story.wayOn.first',
    title: 'Add the next step along the main path',
    keys: ['Shift+Z'],
    keywords: 'next step main path walk along add hop connector follow where the lead goes',
    hint: 'Pressed again and again: walks the main path',
    run: () => actions.takeFirstWay(),
  },
  {
    id: 'story.problem.next',
    title: 'Go to the next step that cannot happen',
    keys: ['Shift+Y'],
    keywords: 'problem broken impossible error fix find wrong',
    hint: 'Puts it on the stage and opens Problems',
    run: () => actions.nextProblem(),
  },
  {
    id: 'story.note',
    title: NOTE_TITLE,
    keywords: 'say something here aside remark pause step without hop point at shape',
    hint: 'After the step on the stage, pointing at the selected shape',
    run: () => actions.addNote(),
  },
  {
    id: 'story.shows',
    title: 'Make the selected shapes appear at this step',
    keywords: 'build up reveal appear arrive show shapes parts part by part brings in',
    hint: 'The selected shapes arrive with this step. With nothing selected: nothing does',
    run: () => actions.showSelection(),
  },
  {
    id: 'story.fold',
    title: FOLD_TITLE,
    keywords: 'fold join merge combine one stop same caption empty unfold apart',
    hint: 'Again: writes a caption back',
    run: () => actions.fold(),
  },
  {
    id: 'story.deleteStep',
    title: 'Delete this step',
    keywords: 'remove erase take out',
    run: () => actions.deleteStep(),
  },
  {
    id: 'story.stepEarlier',
    title: 'Move this step earlier',
    keywords: 'reorder swap order before back up',
    run: () => actions.moveStep(-1),
  },
  {
    id: 'story.stepLater',
    title: 'Move this step later',
    keywords: 'reorder swap order after forward down',
    run: () => actions.moveStep(1),
  },
  {
    id: 'story.removeImpossible',
    title: 'Remove the steps that cannot happen',
    keywords: 'problems broken impossible clean up fix delete mend',
    run: () => actions.removeImpossible(),
  },
  {
    id: 'story.nameWork',
    title: NAME_WORK_TITLE,
    keywords: 'rename call label name tag piece of work the work is called',
    hint: 'What the name tag on the work says',
    run: () => actions.nameWork(),
  },
  {
    id: 'story.new',
    title: 'New story',
    keywords: 'create add another scenario tell write',
    hint: 'A new scenario with no steps yet, its name ready for typing',
    run: () => actions.newStory(),
  },
  {
    id: 'story.steps',
    title: 'Go to the list of steps',
    keywords: 'outline rows jump keyboard focus tab',
    hint: 'Puts the keyboard in Steps, in the Story tab',
    run: () => actions.goToSteps(),
  },
  {
    id: 'story.end',
    title: 'Go to the last step',
    keywords: 'final finish end jump how it ends',
    run: () => actions.goToStep(runBeats().length - 1),
  },
  {
    id: 'story.dim',
    title: 'Dim what the step does not touch',
    keywords: 'spotlight fade light the rest steps back switch toggle',
    run: () => useStory.getState().set({ dim: !settings().dim }),
    checked: () => settings().dim,
  },
  {
    id: 'story.nameTag',
    title: NAME_TAG_TITLE,
    keywords: 'label plate callout what it is called show hide switch toggle',
    run: () => useStory.getState().set({ nameTag: !settings().nameTag }),
    checked: () => settings().nameTag,
  },
  {
    id: 'story.copy',
    title: 'Copy the story as text',
    keywords: 'clipboard script numbered list markdown paste document mail',
    run: () => actions.copyStory(),
  },
]

/**
 * The nine the view keeps beyond that table (nothing that works is taken out). Two had a
 * chord the grammar gives to something else and are in the palette and the menu only: Record steps (Shift+6
 * adds the next step) and the route (Shift+Y goes to the next step that cannot happen). "Take the other way"
 * keeps Shift+9, the next in this view's list.
 */
const KEPT: readonly Row[] = [
  {
    id: 'story.record',
    title: 'Record steps',
    keywords: 'recording write author add steps click shapes start stop',
    hint: 'A click on a shape adds a step. Again: off',
    run: () => actions.record(),
    checked: () => useStory.getState().recording,
  },
  {
    id: 'story.route',
    title: 'Show the route so far',
    keywords: 'path trail whole all steps light overview where it has been',
    hint: 'Every shape and connector told so far. Again: only the step',
    run: () => actions.toggleRoute(),
    checked: () => useStory.getState().route,
  },
  {
    id: 'story.otherWay',
    title: 'Go to the next scenario that starts the same way',
    keys: ['Shift+9'],
    keywords: 'another alternative branch fork variant scenario switch what if next',
    hint: 'The story stays at this step',
    run: () => actions.otherWay(),
  },
  {
    id: 'story.branch',
    title: BRANCH_TITLE,
    keywords: 'other alternative branch fork copy duplicate scenario what if',
    hint: 'A new scenario, and Record is on',
    run: () => actions.branch(),
  },
  {
    id: 'story.retell',
    title: 'Delete the steps after this one and record on from here',
    keywords: 'again record over replace remove the steps after rewrite',
    hint: 'One Undo gives them back',
    run: () => actions.retell(),
  },
  {
    id: 'story.export',
    title: 'Export the story',
    keywords: 'video mp4 clip movie slides powerpoint pdf text download share take away',
    hint: 'A video, slides or text: the export dialog, on the story',
    run: () => actions.exportStory(),
  },
  {
    id: 'story.camera',
    // Not "the camera follows": that is the playback's, on 8, in every view (6.7).
    title: CAMERA_TITLE,
    keywords: 'directed director close up zoom frame shot move switch toggle',
    hint: 'The camera goes to what each step touches. Again: off',
    run: () => actions.followStory(),
    // On means the story holds the camera now, not only that the switch was left on.
    checked: () => useStory.getState().angle !== null,
  },
  {
    id: 'story.look',
    title: LOOK_TITLE,
    keywords: 'rename recolour colour color fill name label state wears look',
    hint: 'A name, a state or a fill colour, in the Story tab. The drawing stays as you drew it',
    run: () => actions.editLook(),
  },
  {
    id: 'story.lights',
    title: LIGHTS_TITLE,
    keywords: 'lit highlight glow also meanwhile beside takes part second actor connector arrow shape',
    hint: 'Beside what the work touches. The work stays where it is',
    run: () => actions.lightSelection(),
  },
]

/** The commands as `registerViewCommands` takes them. */
export function storyCommands(): ViewCommandDef[] {
  return [...TABLE, ...KEPT].map(({ hint, ...row }) => ({
    ...row,
    enabled: () => actions.can(row.id),
    meta: { ...(hint === undefined ? {} : { hint }), unavailable: () => actions.whyNot(row.id) },
  }))
}

registerViewCommands('story', storyCommands())
