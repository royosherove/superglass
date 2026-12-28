/**
 * The prompt that a person gives their own agent, and the sentences of it that the dialog, the panel "Live
 * events" and the command line say by themselves. Made of what the server says of itself (`ConnectFacts` of
 * connect.ts) and of the diagram's name and id alone.
 *
 * Pure: nothing of the window and nothing of Node.
 */

import { NAME } from '../name.mjs'
import { addressWord, commandLine, cut } from './connect'
import type { ConnectFacts, OpenDiagram } from './connect'
import { idToCopy, isPlainId, showLines } from './fields'
import { onWindows, quoted } from './lineWord'

const NAME_LENGTH = 80

/**
 * A diagram's name as the dialog and the prompt quote it: cut at eighty characters and ONE line that only these
 * quotes close. A name is what anybody wrote into a file: after a line break or a closing quote of its own, its
 * words would stand in the prompt as if they were the prompt's. A character that nobody sees is written by its
 * number, after the cut, so that no number is cut in two.
 */
function quotedName(name: string): string {
  const oneLine = name.replace(/\s+/g, ' ').trim().replace(/[“”]/g, '"')
  return `“${showLines(cut(oneLine, NAME_LENGTH))}”`
}

/** The diagram a prompt is about: the one the tab has open, or null where it has none of the workspace. */
export type PromptDiagram = Pick<OpenDiagram, 'id' | 'name'> | null

/**
 * What a command and an address show where the id of a diagram belongs and none can stand: a word that every
 * shell hands on bare, so that a command which is copied with it does nothing but ask for a diagram of no such id.
 */
export const ID_PLACE = 'THE-ID-OF-THE-DIAGRAM'

/**
 * A diagram's id as one word of a command, for the shell of the system that the installation stands on
 * (`script` is the path of its command): bare where it is a plain id, else as `quoted` writes one word. The
 * place of the id stands for an id that begins with a hyphen, which a command reads as an option with marks
 * around it or without, and for one that `quoted` hands on no word for.
 */
export function idAsWord(id: string, script: string): string {
  if (isPlainId(id)) return id
  return id.startsWith('-') ? ID_PLACE : quoted(id, onWindows(script), ID_PLACE)
}

/** The word of a command for the diagram that a prompt is about: the place of the id where none is open. */
const idWordOf = (facts: ConnectFacts, diagram: PromptDiagram): string => (diagram === null ? ID_PLACE : idAsWord(diagram.id, facts.command.script))

/**
 * What a command of the prompt ends with to reach the app: nothing where the server says that a command which is
 * given no address finds it and a diagram is open, else `--server` and the address. With no diagram open the
 * first command makes one, and a command that finds no app makes it in a folder of its own and reports no
 * fault: there the address stays. Only the value `true` counts: an answer may carry anything under that key.
 */
const reaching = (facts: ConnectFacts, diagram: PromptDiagram): string => (facts.byItself === true && diagram !== null ? '' : ` --server ${addressWord(facts)}`)

/** A diagram's id as a part of an address. Half of a mark that stands alone is part of no address: the place of the id stands for it. */
const idInAddress = (id: string): string => (/[\ud800-\udfff]/u.test(id) ? ID_PLACE : encodeURIComponent(id))

/** How the dialog and the command line name a diagram that is open. */
export function openHere(diagram: Pick<OpenDiagram, 'id' | 'name'>): string {
  return `Open here: ${quotedName(diagram.name)} (${idToCopy(diagram.id)})`
}

/**
 * The last two sentences of the prompt where the server takes live events; the panel "Live events" copies the
 * same, without the prompt. Made of the facts and the diagram's id alone, with the id as one word of the
 * command (`idAsWord`) and as an address holds it: each is run or asked as it stands. Where the command
 * carries no address the id is its last word: a blank ends it and a parenthesis opens what follows, so a line
 * that is copied up to the next mark names the diagram alone.
 */
export function liveWords(facts: ConnectFacts, diagram: PromptDiagram): string {
  const { address } = facts
  const inAddress = diagram === null ? ID_PLACE : idInAddress(diagram.id)
  const reach = reaching(facts, diagram)
  const command = `${commandLine(facts.command.script)} live ${idWordOf(facts, diagram)}`
  const post = `POST them to ${address}/api/diagrams/${inAddress}/live`
  return (
    `To show live events on the diagram, call the tool send_live_events, or pipe one JSON event a line into ${reach === '' ? `${command} (or ${post})` : `${command}${reach}, or ${post}`}. ` +
    'An event is {"from":"A","to":"B"} or {"node":"A"}: names are those written on the shapes; nothing is saved.'
  )
}

/**
 * The prompt a person gives their agent, enough by itself: where the app runs, the open diagram, the three ways
 * in their order, the skill, and how to behave before a person who is looking. NO SECRET CAN BE IN IT: it is made
 * of `ConnectFacts` and the diagram's name and id alone.
 */
export function connectPrompt(facts: ConnectFacts, diagram: PromptDiagram): string {
  const { address } = facts
  const id = idWordOf(facts, diagram)
  // A server that keeps who spoke reads the agent's own name from the command line. What every command ends
  // with is written once, in the example: an address and a name said twice are a hundred characters of the bound.
  const named = facts.heard !== undefined
  const reach = reaching(facts, diagram)
  const to = `${reach}${named ? ' --as "<your own name>"' : ''}`
  // Where the example carries no address, the prompt asks for `view` first and says when every command gets the
  // address: `view` draws nothing and ends with a fault where it finds no app, so an agent has read what to do
  // before its first shape. A blank follows the id there as in every command: a shell ends the word at it.
  const asExample =
    reach === ''
      ? `${named ? 'always with the --as of' : 'as in'} this example; add --server ${addressWord(facts)} to every command if view fails or one finds no server`
      : `always with the --server${named ? ' and --as' : ''} of this example`
  const view = reach === '' ? `first view ${id} to see what the person sees` : `view ${id} says what the person sees`
  const command = commandLine(facts.command.script)
  const skillFromApp = facts.skill.address === undefined ? '' : `, or ${facts.skill.address}/SKILL.md`
  const lines = [
    `${NAME.display}, a diagram app, is running on this computer at ${address}, and the person who gave you this is looking at it.`,
    '',
    diagram === null
      ? `No diagram of the workspace is open: make one and give the person its address (${address}/?doc=${ID_PLACE}).`
      : `The open diagram is ${quotedName(diagram.name)}, id ${idToCopy(diagram.id)}. Work in it and open no second window.`,
    '',
    'Use the first of these ways that you have:',
    `1. The ${NAME.display} MCP tools, if this session has them: ${diagram === null ? 'create_diagram' : 'get_view of that id'} first. If the tools do not know this diagram they speak to another server: use the command.`,
    `2. The command by its full path, ${asExample}:`,
    `   ${command} add-shape ${id} --concept service --label "Drawn from outside"${to}`,
    `   (${diagram === null ? 'new "<a name>" makes a diagram' : view}; --help lists every command.)`,
    `3. The HTTP API: GET ${address}/api/diagrams lists the diagrams.`,
    '',
    `Read the ${NAME.display} skill first: ${facts.skill.folder}/SKILL.md on this computer${skillFromApp}.`,
    '',
    // Each way by its own name: `say` is a tool; the command line has it as a verb of `view`.
    `Look at what you drew (a screenshot) and say on the person's screen what you did (the tool say; with the command, view ${id} say "<what you did>").`,
    ...(facts.live ? ['', liveWords(facts, diagram)] : []),
  ]
  return lines.join('\n')
}
