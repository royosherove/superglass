import { installClipboard } from '../clipboard'
import { installDigitRow } from '../digitRow'
import { splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { registerCommands } from '../registry'
import { installStorySelection } from '../storySelection'
import { agentCommands } from './agent'
import { arrangeCommands } from './arrange'
import { canvasCommands } from './canvas'
import { diagramCommands } from './diagrams'
import { editCommands } from './edit'
import { factoryCommands, installViewChords, presentingBlock } from './factory'
import { fileCommands } from './file'
import { flowCommands } from './flow'
import { focusCommands } from './focus'
import { helpCommands } from './help'
import { homeLoopCommands } from './homeLoop'
import { homeLoopChangeCommands } from './homeLoopChange'
import { homeLoopPointKeyCommands } from './homeLoopPointKeys'
import { homeLoopShapeCommands } from './homeLoopShape'
import { customCommands } from './custom'
import { insertCommands } from './insert'
import { layerHideCommands } from './layerHide'
import { layerRaiseCommands } from './layerRaise'
import { layerCommands } from './layers'
import { loopCommands } from './loop'
import { modeCommands } from './modes'
import { readArrowCommands } from './readArrows'
import { withReasons } from './reasons'
import { roomLightCommands } from './roomLight'
import { sankeyCommands } from './sankey'
import { sankeyBendKeyCommands } from './sankeyBendKeys'
import { sankeyAddCommands } from './sankeyAdd'
import { legendOfLinesCommands } from './legendOfLines'
import { selectCommands } from './select'
import { slowTurnCommands } from './slowTurnSwitch'
import { wireframeCommands } from './wireframeSwitch'
import { standPictureCommands } from './standPicture'
import { brandCommands } from './brandCommands'
import { writeAsCommands } from './writeAs'
import { motionHeldCommands } from './motionHeldSwitch'
import { styleCommands } from './style'
import { threatCommands } from './threats'
import { toolCommands } from './tools'
import { threatReachCommands } from './threatReach'
import { viewCommands } from './view'
import { awsBarCommands } from '../../ui/aws/bar/commands'
import { standsForCommands } from '../../ui/aws/standsFor/commands'
import { connectCommands } from '../../ui/connect/commands'
import { connectToCommands } from '../../ui/connectTo/commands'
import { settingsCommands } from '../../ui/settings/commands'
import { shapeOptionsCommands } from '../../ui/shapeOptions/commands'
import { shapeColourCommands } from '../../ui/shapeColours/commands'
import { drawingLookCommands, fontCommands, iconCommands, labelCommands } from '../../ui/look/commands'
import { putInCommands } from '../../ui/putIn/commands'
import { setStateCommands } from '../../ui/setState/setStateCommand'
import { docTabCommands } from '../../ui/docTabs/commands'
import { voiceCommands } from '../../ui/voice/commands'
import { laneCommands } from '../../ui/lanes/commands'
import { teamCommands } from '../../ui/teams/commands'
import { suggestCommands } from '../../ui/suggest/commands'
import { turnIntoCommands } from '../../ui/turnInto/commands'
import { groupCommands } from '../../ui/groups/commands'
import { wrapCommands } from '../../ui/wrap/commands'
import { blockCommands } from '../../ui/blocks/commands'
import { outsideCommands } from '../../ui/inside/outsideCommand'
import { insideCopyCommands } from '../../ui/insideCopy/insideCopyCommands'
import { moveIntoCommands } from '../../ui/moveInto/commands'
import { visitedCommands } from '../../ui/visited/commands'
import { phaseCommands } from '../../ui/phases/commands'
import { roadmapCommands } from '../../ui/roadmap/commands'
import { caseCommands } from '../../ui/case/commands'
import { decisionCommands } from '../../ui/decisions/commands'
import { definitionCommands } from '../../ui/definition/commands'
import { deliverCommands } from '../../ui/deliver/commands'
import { explainCommands } from '../../ui/explain/commands'
import { noteDocCommands } from '../../ui/noteDoc/noteDocCommands'
import { whatIsCommands } from '../../ui/whatIs/commands'
import { traceCommands } from '../../ui/factory/traces/commands'
import { factoryFolderCommands } from '../../ui/openFactory/factoryFolderCommands'
import { lucksCommands } from '../../ui/factory/lucks/commands'
import { stopArrangingCommands } from '../../ui/connectors/arrange/besidePage'
import { connectorArrangeCommands } from '../../ui/connectors/arrange/commands'
import { connectorHandlingCommands, connectorKeyCommands } from '../../ui/connectors/handling/commands'
import { extendCommands } from '../../ui/extend/commands'
import { patternCommands } from '../../ui/patterns/commands'
import { workMarkCommands } from '../../ui/workMark/commands'
import { breakpointCommands } from '../../ui/breakpoints/commands'
import { watchCommands } from '../../ui/runWatch/commands'
import { startEndCommands } from '../../ui/startEnd/commands'
import { flagCommands } from '../../ui/flags/commands'
import { stepBackCommands } from '../../ui/dimLevel/commands'
import { installBreakStops } from '../../ui/breakpoints/onStop'
import { runDebugCommands } from '../../ui/runDebug/commands'

export { refreshThemeCommands } from './themes'

/**
 * Every command in the app, one file per group. (One group is spread over more files: the view commands
 * bring the shape themes of ./themes.ts with them, and the diagram commands are listed under View as well.)
 *
 * ORDER MATTERS in two ways. The palette and the cheat sheet list commands in this order within a group. And
 * when several commands share a chord, the first one that is enabled wins: the arrow keys nudge the
 * selection (edit) before they pan the view (view), and ⌘K reaches the palette command before its
 * typing-in-a-field twin. Page Up and Page Down lift and lower a selected shape (arrange) and, with nothing
 * selected, step through a scenario (factory). That is why the block for presenting stands at the head: while
 * the AI factory is presenting, its commands are heard before the tools, the panning, the text and the delete
 * commands that share their keys (docs/design/ai-factory-spec.md, 2.8).
 */
export function commandDefs(): CommandDef[] {
  return withReasons([
    // Heard first: Esc goes out of a shape's diagram or ends presenting, and the clicker's keys step
    // (`presentCommands` of ../present.ts).
    ...presentingBlock(),
    // Before the tools, whose Esc lets go of the selection: while a drawing is arranged Esc stops that.
    ...stopArrangingCommands(),
    ...toolCommands(),
    ...insertCommands(),
    // “Add a Sankey”: of the table on the clipboard, else a starter.
    ...sankeyAddCommands(),
    ...legendOfLinesCommands(),
    ...writeAsCommands(),
    ...brandCommands(),
    // The SVG picture of a shape as a solid body, and flat again.
    ...standPictureCommands(),
    // What is changed of a picked Sankey: its style, and whether its columns step down in 3D.
    ...sankeyCommands(),
    // Before the keys of a connector and the edit commands: with the dot of a band in hand the arrow keys move its bend and Delete straightens it.
    ...sankeyBendKeyCommands(),
    // Before the edit commands: Delete removes the bend point in hand while there is one, and not the selection.
    ...connectorKeyCommands(),
    // And so with the point of a loop in hand: Delete removes it and the arrow keys move it, and not the selection.
    ...homeLoopPointKeyCommands(),
    // Where a run is watched in the simple UI the arrow keys move the view, also while a shape is selected.
    ...readArrowCommands(),
    ...editCommands(),
    ...shapeOptionsCommands(),
    ...selectCommands(),
    // "Go back" and "Go forward" between the places a person visited, as a browser's two arrows.
    ...visitedCommands(),
    ...arrangeCommands(),
    ...groupCommands(),
    ...connectorArrangeCommands(),
    ...styleCommands(),
    // "Text colour: White": the colour of what is written on the selected shapes, by keys.
    ...shapeColourCommands(),
    // "Monospace font": the name or the words of every selected shape and the labels of the selected connectors in a font whose columns line up, by keys.
    ...fontCommands(),
    ...iconCommands(),
    ...labelCommands(),
    // "Drawing look: Dark": every diagram of the drawing in dark or neon colours, and back as it was drawn.
    ...drawingLookCommands(),
    // "Step the rest back further while a step is lit": how far the rest of the drawing steps back, by keys.
    ...stepBackCommands(),
    // "Change shape…": the list of every shape, open on what the selected shape is.
    ...turnIntoCommands(),
    // "Set state…": the menu of the states, beside the selected shapes.
    ...setStateCommands(),
    // "Connect this shape to…": two shapes that exist, joined by the second one's name.
    ...connectToCommands(),
    // "Add a loop": from the first selected shape to the second, or from one shape to another chosen by its name.
    ...homeLoopCommands(),
    // "Put the loop back to its plain shape": the picked loop as wide again as it is by itself.
    ...homeLoopShapeCommands(),
    ...homeLoopChangeCommands(),
    // "Add what goes with this shape…": a memory, a sandbox, a trigger, each added and connected the right way round.
    ...suggestCommands(),
    // "Put in…": a sandbox, a runtime or another zone drawn round the selected shapes, which stay on the drawing.
    ...putInCommands(),
    // "Set the team…": which team runs the selected shapes, for "Shapes show: Teams".
    ...teamCommands(),
    // "Arrange in lanes by team" and the press back: the drawing seen by team.
    ...laneCommands(),
    ...connectorHandlingCommands(),
    // "Loop: while … is true": what a selected loop says of itself, by keys.
    ...loopCommands(),
    ...layerCommands(),
    ...layerRaiseCommands(),
    ...layerHideCommands(),
    ...viewCommands(),
    // The canvas's own: the view a drawing opens with.
    ...canvasCommands(),
    ...slowTurnCommands(),
    ...wireframeCommands(),
    ...motionHeldCommands(),
    ...threatCommands(),
    // The modes of the window: "Full screen". Presenting is in the factory's block.
    ...modeCommands(),
    ...diagramCommands(),
    ...outsideCommands(),
    ...wrapCommands(),
    // The keyboard's way to what a drag onto a shape does: the selection goes into the diagram inside another shape.
    ...moveIntoCommands(),
    ...insideCopyCommands(),
    // An explanation of a person's own on any shape or connector, and for the shapes that are the same.
    ...explainCommands(),
    // A sticky note as Markdown, with how it reads beside it.
    ...noteDocCommands(),
    ...decisionCommands(),
    ...deliverCommands(),
    ...definitionCommands(),
    ...caseCommands(),
    // The phases of a drawing, as-is to to-be: the bar on the stage and its commands.
    ...phaseCommands(),
    ...roadmapCommands(),
    // "What is this shape?": the card that says what a shape is, opened with the keyboard in it.
    ...whatIsCommands(),
    // The reach of a shape in a threat model. After the card of a shape: its title begins with the same word and led the list before.
    ...threatReachCommands(),
    // A mark for what leaves a shape: one colour all the way, to see where it came from.
    ...workMarkCommands(),
    ...agentCommands(),
    // "Talk to the agent": the microphone of the chat, on a plain diagram as in AI factory.
    ...voiceCommands(),
    ...connectCommands(),
    ...flowCommands(),
    // After the data flow: the playback of a scenario has its keys, and each runs in its own interface.
    ...factoryCommands(),
    // A start point and an end point on a shape: a sign of where a run starts and ends.
    ...startEndCommands(),
    // A breakpoint on a shape: the run pauses when work arrives there. After the
    // factory's own, so that the sheet of keys still leads with what a person looks for first.
    ...breakpointCommands(),
    // The watch window of a paused breakpoint: "Watch this stop" and "Put the watch window away". No key.
    ...watchCommands(),
    // What somebody else changed wears a flag: the walk through the changes and "Clear flags".
    ...flagCommands(),
    // A debugger's steps for the piece of work in hand, the card that names it and the camera that goes with it.
    ...runDebugCommands(),
    // "Spotlight while presenting": the kept switch for the look of the step in hand in front of a room.
    ...roomLightCommands(),
    // Which of the forty lucks is on the stage: the worst, the typical one, the best, the scenario's own.
    ...lucksCommands(),
    // "Open a recorded run…" (docs/traces.md): a command of the AI factory interface, from every view of it.
    ...traceCommands(),
    // "Open a factory folder (Open Factory Spec)…": the factory folders of the workspace, one drawn in a new tab (docs/open-factory.md).
    ...factoryFolderCommands(),
    // The recorded request of AWS played as live events, with no account.
    ...awsBarCommands(),
    // The way to a shape's row "Stands for" by the words a person would type (docs/live-aws.md, "The binding").
    ...standsForCommands(),
    ...fileCommands(),
    ...docTabCommands(),
    // "Settings…": a person's own choices, kept in this browser; first, which gesture of the mouse pans, rotates and selects with a box.
    ...settingsCommands(),
    ...helpCommands(),
    ...focusCommands(),
    // The shapes a person brings in as files: "Add as a picture instead" and "My shapes…".
    // After every command that was there but the extensions' two, which stay the last of the app's list.
    ...customCommands(),
    // "Insert a block…": a part of a factory lands at the selection, wired, with its steps in the story.
    ...blockCommands(),
    // "Start from a pattern…": the Examples dialog on its tab Patterns.
    ...patternCommands(),
    // File, Extensions and "Add an extension from a file": in Basic as in AI factory.
    ...extendCommands(),
  ])
}

/**
 * Registers every command and starts listening for the browser's copy / cut / paste events (which is how
 * the clipboard commands run from the keyboard), for a press on the stage (which makes a shape that a story
 * left selected the person's own, ../storySelection.ts), for the chord of an AI factory view whose command
 * cannot run (./factory.ts, `installViewChords`) and for the key press that shows a keyboard keeps its digits
 * behind Shift (../digitRow.ts). Called once at startup, before the hotkeys are installed.
 */
export function registerAllCommands(): void {
  registerCommands(splitDefs(commandDefs()))
  if (typeof document !== 'undefined') {
    installClipboard()
    installStorySelection()
    installViewChords()
    installDigitRow()
    installBreakStops()
  }
}
