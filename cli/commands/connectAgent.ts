import { addressWord, AGENT_KINDS, agentReach, commandLine, connectSteps, LIKE_THE_CHAT, MOST_ENTRY_WORDS, NETWORK_WARNING, NOT_TRIED, notBuilt, readConnectFacts } from '../../src/api/connect'
import { connectPrompt, idAsWord, openHere } from '../../src/api/connectPrompt'
import { show } from '../../src/api/fields'
import { LONGEST_WORD } from '../../src/api/lineWord'
import type { AgentKind, ConnectFacts, ConnectStep, OpenDiagram } from '../../src/api/connect'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import { flag, oneOf, text } from '../args'
import type { Parsed } from '../args'
import { ArchClient } from '../client'
import { GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { plural } from '../format'
import { commandName } from '../host/installed'
import { statusCommand } from './diagrams'

/**
 * `superglass connect-agent`: what the app's dialog "Connect your own agent" says, in a terminal. It asks the running
 * server (`GET /api/connect`) and prints the answer through the functions the dialog reads (src/api/connect.ts):
 * no step and no sentence of the prompt is worded here.
 */

const NAME = 'connect-agent'
const KINDS = Object.keys(AGENT_KINDS) as AgentKind[]

/** Where the app runs is what "superglass status" answers: its outcome, with a mistyped address said as this command's. */
async function statusOutcome(ctx: Context, args: Parsed): Promise<Outcome | null> {
  try {
    return await statusCommand.run(ctx, args)
  } catch (error) {
    if (error instanceof UsageError) throw new UsageError(error.message, NAME)
    throw error
  }
}

/** The address of the server that `superglass status` found running, or null where it found none. */
function runningAt(status: Outcome | null): string | null {
  const said = status?.json as { running?: unknown; url?: unknown } | undefined
  return said?.running === true && typeof said.url === 'string' ? said.url : null
}

/**
 * What is said of a server whose answer holds no facts. A server that does not know the route runs an older
 * build. One that answers it has said a word that no line to copy can hold: nothing is said of its build.
 */
function noFactsSaid(address: string, status: number): string {
  const server = `The ${PRODUCT_NAME.display} server at ${address}`
  if (status === 200) {
    return `${server} answered GET /api/connect, and no line to copy is made of its answer: a word that a line needs (its address, the path of its workspace, its home or its installation, a word of its MCP entry) is missing, empty, longer than ${LONGEST_WORD} characters or holds a mark that no person sees, or its MCP entry has more than ${MOST_ENTRY_WORDS} words after its command. Where a folder has such a mark in its name, start the server from one that has none.`
  }
  return `${server} does not say how an agent connects (GET /api/connect answered ${status}): it runs an older build. Stop it and start it again: ${commandName()} stop --server ${address}, then ${commandName()} serve --background with the port and the folder it was started with.`
}

/** What the server says of itself, read afresh from its disk: as it gave it, and as the facts it holds. */
async function askTheServer(address: string): Promise<{ given: unknown; facts: ConnectFacts }> {
  const answer = await new ArchClient(address).request('GET', '/api/connect?fresh=1')
  const facts = answer.status === 200 ? readConnectFacts(answer.body) : null
  if (facts === null) {
    throw new CliError(noFactsSaid(address, answer.status), EXIT.unavailable)
  }
  return { given: answer.body, facts }
}

const openLine = (diagram: OpenDiagram): string => `${openHere(diagram)}, ${plural(diagram.tabs, 'tab')}`

/** The open diagram a command line means: the one it names, by id or by name, else the only one that is open. */
function diagramMeant(facts: ConnectFacts, named: string | undefined): OpenDiagram | null {
  if (named === undefined) return facts.open.length === 1 ? facts.open[0] : null
  const wanted = named.trim()
  const found = facts.open.find((diagram) => diagram.id === wanted) ?? facts.open.find((diagram) => diagram.name.trim().toLowerCase() === wanted.toLowerCase())
  if (found) return found
  throw new CliError([`Nobody has ${show(named)} open in the app at ${facts.address}.`, ...facts.open.map(openLine)].join('\n'), EXIT.notFound)
}

/** One step as a terminal prints it: its title (and that nobody tried it), what to copy, the sentence under it. */
export function stepLines(step: ConnectStep): string[] {
  return [`  ${step.title}${step.tried ? '' : `: ${NOT_TRIED}`}`, ...step.line.split('\n').map((line) => `    ${line}`), ...(step.note === undefined ? [] : [`    ${step.note}`])]
}

/** The line that prints the prompt for one open diagram, or for a new diagram where none is open. */
function promptLine(facts: ConnectFacts, diagram: OpenDiagram | null): string {
  return `  ${commandLine(facts.command.script)} ${NAME}${diagram === null ? '' : ` ${idAsWord(diagram.id, facts.command.script)}`} --prompt --server ${addressWord(facts)}`
}

/** The dialog's part "Connect an agent" as lines: the state, the open diagrams, the steps for one kind of agent, the way to the prompt. */
function whatTheDialogSays(facts: ConnectFacts, kind: AgentKind, meant: OpenDiagram | null): string {
  const state = [notBuilt(facts), agentReach(facts, Date.now()).detail, facts.reach === 'network' ? NETWORK_WARNING : null, LIKE_THE_CHAT]
  const promptsFor = meant !== null ? [meant] : facts.open.length > 0 ? facts.open : [null]
  return [
    ...state.filter((line) => line !== null),
    '',
    ...(facts.open.length === 0 ? ['No diagram of the workspace is open in the app.'] : facts.open.map(openLine)),
    '',
    `${AGENT_KINDS[kind].name}: set it up once (--kind ${KINDS.filter((other) => other !== kind).join(', ')} for another agent)`,
    ...connectSteps(facts, kind).flatMap(stepLines),
    '',
    'The prompt to give your agent, which says what to run first:',
    ...promptsFor.map((diagram) => promptLine(facts, diagram)),
  ].join('\n')
}

/** `--prompt`: the prompt alone, for the diagram that is meant; it cannot choose among several, and says how each is asked for. */
function promptOutcome(facts: ConnectFacts, meant: OpenDiagram | null): Outcome {
  if (meant === null && facts.open.length > 1) {
    const each = facts.open.flatMap((diagram) => [openLine(diagram), promptLine(facts, diagram)])
    throw new UsageError([`${plural(facts.open.length, 'diagram')} are open in the app: say which one the prompt is for.`, ...each].join('\n'), NAME)
  }
  const prompt = connectPrompt(facts, meant)
  return { json: { diagram: meant === null ? null : { id: meant.id, name: meant.name }, prompt }, text: prompt }
}

export const connectAgentCommand: Command = {
  name: NAME,
  group: 'Running',
  summary: 'say how an agent of your own reaches the running app, and print a prompt for it',
  usage: `${PRODUCT_NAME.command} ${NAME} [<diagram>] [--prompt] [--kind ${KINDS.join('|')}] [options]`,
  help: `Says in a terminal what the app's dialog "Connect your own agent" says: whether ${PRODUCT_NAME.withArticle} server is running and
where, which diagrams are open in the app, and what sets an agent up (the skill, the MCP tools, the command
line, the API), each as a line to copy for this installation and this server.

With --prompt it prints the prompt for an agent and nothing else: where the app runs, the open diagram, the
ways in and what to do first. Paste it into the agent, or pipe it into the clipboard. With --json it prints
what the server answers at /api/connect, and with --prompt --json { diagram, prompt }.

A diagram is open when a tab of the app shows a diagram of the workspace (its address has ?doc=<id>). One that
lives only in the browser is not listed: no agent reaches it until it is saved to the workspace.

Exits with 0 when a server answered; 5 when none is running (it then says what "${PRODUCT_NAME.command} status" says); 3 when
the diagram named is not open; 2 when --prompt cannot tell which of several open diagrams is meant. With
--prompt standard output holds the prompt or nothing: every refusal is said on standard error.

Arguments
  <diagram>              an open diagram, by id or by name: the one the prompt is for (left out: the one
                         diagram that is open)

Options
  --prompt               print only the prompt to give an agent
  --kind <agent>         the agent the steps are for: ${KINDS.join(', ')} (default ${KINDS[0]})

${GLOBAL_HELP}

Examples
  ${PRODUCT_NAME.command} ${NAME}
  ${PRODUCT_NAME.command} ${NAME} --kind codex --server http://127.0.0.1:5000
  ${PRODUCT_NAME.command} ${NAME} checkout --prompt
  ${PRODUCT_NAME.command} ${NAME} --prompt | pbcopy      (macOS: the prompt on the clipboard; elsewhere xclip or wl-copy)`,
  options: { prompt: { type: 'boolean' }, kind: { type: 'string' } },
  positionals: [0, 1],
  run: async (ctx, args) => {
    const kind = oneOf(text(args, 'kind'), '--kind', KINDS) ?? KINDS[0]
    const status = await statusOutcome(ctx, args)
    const address = runningAt(status)
    if (address === null) {
      // `--prompt` is piped into a clipboard: no sentence about a missing server may land there.
      if (flag(args, 'prompt') && status !== null) throw new CliError(status.text, EXIT.unavailable)
      return status
    }
    const { given, facts } = await askTheServer(address)
    const meant = diagramMeant(facts, args.positionals[0])
    return flag(args, 'prompt') ? promptOutcome(facts, meant) : { json: given, text: whatTheDialogSays(facts, kind, meant) }
  },
}
