/**
 * The three lines that a person gives an agent of their own to have one thing made that the app takes: what is
 * asked, the page of the skill to read first, and where the agent stops. Made of a row of the table of ways
 * (`../extend/ways`) and, where a server answers, of three things that it says of itself (`ConnectFacts`): its
 * address, where its skill is, and its command. Nothing of a diagram, of the workspace or of anything installed
 * is read, so none of it can be in a prompt.
 *
 * Pure: nothing of the window and nothing of Node.
 */

import type { WayRow } from '../extend/ways'
import { NAME } from '../name.mjs'
import { commandLine } from './connect'
import type { ConnectFacts } from './connect'

/** What a prompt reads of a row. */
type PromptWay = Pick<WayRow, 'name' | 'ask' | 'whoMakes' | 'check' | 'page'>

/** What a prompt reads of a server. */
type ServerSays = Pick<ConnectFacts, 'address' | 'skill' | 'command'>

/** A line break or another control mark: after one, the words of a path would stand as a line of the prompt's own. */
const BREAKS = /[\p{Cc}\u2028\u2029]/u

/** The server's words where each stays on its line: a server that says one with a break in it counts as none. */
function onOneLine(facts: ServerSays | null): ServerSays | null {
  if (facts === null) return null
  const said = [facts.address, facts.skill.folder, facts.skill.address ?? '', facts.command.script]
  return said.some((words) => BREAKS.test(words)) ? null : facts
}

/** Where a file of the skill is read: in the installation and from the server, or by its name alone. */
function skillFile(file: string, facts: ServerSays | null): string {
  if (facts === null) return `${file} of the ${NAME.display} skill`
  const fromApp = facts.skill.address === undefined ? '' : `, or ${facts.skill.address}/${file}`
  return `${facts.skill.folder}/${file} on this computer${fromApp}`
}

/** A command of the table as a shell takes it from any folder: by the full path of the installation that answers. */
function fromAnyFolder(command: string, facts: ServerSays | null): string {
  const name = `${NAME.command} `
  return facts !== null && command.startsWith(name) ? `${commandLine(facts.command.script)} ${command.slice(name.length)}` : command
}

/**
 * Where the agent stops. What the agent of the chat can make is offered through a tool and added by a button;
 * the rest is a folder that the check takes and the person installs. Neither ending names the step that adds.
 * What a person says for a kind may itself begin with “add”, and may not name the kind: the ending names what is
 * offered and says which word holds.
 */
function stopsAt(way: PromptWay, facts: ServerSays | null): string {
  return way.whoMakes === 'chat'
    ? `Stop when you have offered the ${way.name.toLowerCase()}. Do not add it to the app, even if my words above say “add”: I press the button on its card myself. Tell me what you made and what it leaves out.`
    : `Stop when ${fromAnyFolder(way.check, facts)} takes your folder. Do not install it: tell me the folder and the one line that installs it, and I run it myself.`
}

/** The prompt of a row: three lines, with `facts` of the server that answers or null where none does. */
export function extendPrompt(way: PromptWay, facts: ConnectFacts | null): string {
  const server = onOneLine(facts)
  const where = server === null ? 'on this computer' : `running on this computer at ${server.address}`
  return [
    `In ${NAME.display}, a diagram app ${where}: ${way.ask}`,
    `Read first: ${skillFile(way.page.file, server)}, the part “${way.page.heading}”.`,
    stopsAt(way, server),
  ].join('\n')
}
