import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { diagramFile } from '../../server/workspace'
import { summarize } from '../../src/api'
import { COMMAND_REQUEST } from '../../src/api/describeRepo'
import { show, showLines } from '../../src/api/fields'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import { text } from '../args'
import type { Parsed } from '../args'
import { ableAgent, ask, forgetChat, listed, lookAtAgents } from '../bench/agent'
import type { Agent, Look } from '../bench/agent'
import { ServerError } from '../client'
import type { ArchClient, FetchedDiagram, Health } from '../client'
import { GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { counts, plural } from '../format'
import { serverLookedAt } from '../host/found'
import { commandName } from '../host/installed'
import type { Io } from '../io'
import { pathSaid } from '../pathSaid'
import { expandHome } from '../where'
import { onInterrupt } from './agentBench'

/**
 * `superglass describe <folder>`: the command line's way to have the app's agent draw the architecture of a repo.
 * It asks the agent of the RUNNING app, which alone starts agents: it makes a new, empty diagram, sends one
 * message about it with the folder, as the Agent tab sends one, waits for the turn's end and says where the
 * diagram is. Nothing is made and nobody is asked before the folder, the app and the agent are known.
 */
const NAME = 'describe'

/** The folder as it was typed, made whole from where the person stands. It must be a folder of this computer. */
async function folderTyped(written: string, io: Io): Promise<string> {
  const folder = path.resolve(io.cwd, expandHome(written, io.home))
  const there = await stat(folder).catch(() => null)
  if (there === null) throw new CliError(`There is no folder at ${pathSaid(folder)}.`, EXIT.notFound)
  if (!there.isDirectory()) throw new CliError(`${pathSaid(folder)} is a file, not a folder.`, EXIT.notFound)
  return folder
}

/** The running app, looked for as `doctor` looks for it: a folder of diagrams never stands in its place. */
async function runningApp(ctx: Context): Promise<{ client: ArchClient; health: Health }> {
  let client: ArchClient
  try {
    client = await serverLookedAt(ctx.globals, ctx.io)
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error), NAME)
  }
  const health = await client.ask(5000)
  if (health === 'sign-in') throw new CliError(client.signInSaid(), EXIT.unavailable)
  if (health === null) throw new CliError(`No ${PRODUCT_NAME.display} app answers at ${client.url}, and the app is what starts the agent. Start it with "${commandName()} start", then run this again.`, EXIT.unavailable)
  return { client, health }
}

/** Who reads and draws: the agent that `--agent` names, else the one the chat starts with, on an app that starts agents in a folder. */
async function agentAsked(client: ArchClient, id: string | undefined): Promise<{ agent: Agent; look: Look }> {
  const look = await lookAtAgents(client, (url, answered) => `${url} has no agent chat (${answered}): it is an older app.`)
  if (look.folders !== true) throw new CliError(`The app at ${client.url} starts no agent in a folder: it is an older one, or one that other computers can reach (started with --host).`, EXIT.refused)
  return { agent: ableAgent(look, id ?? look.default), look }
}

/**
 * What is kept of the command's diagram where no whole drawing came of it, as a sentence; null where nothing is.
 * A diagram that holds no shape is taken away, at the revision that was read: one that somebody changed since
 * is refused there, stays, and is said.
 */
async function keptOf(client: ArchClient, { id, revision }: FetchedDiagram, shapes: number): Promise<string | null> {
  const url = client.urlOf(id)
  if (shapes > 0) return `What it drew so far is kept as ${show(id)} (${plural(shapes, 'shape')}): ${url}`
  try {
    await client.remove(id, revision)
    return null
  } catch (error) {
    if (error instanceof ServerError && error.status === 409) return `${show(id)} was changed meanwhile and is kept: ${url}`
    throw error
  }
}

/** The parts of a failure that are there, as one line. */
const sentences = (...parts: (string | null)[]): string => parts.filter((part) => part !== null).join(' ')

/** Why a turn did not end well, as a sentence that ends: the server closes some with what the agent's program said, which may end anyhow. */
const ended = (why: string): string => (/[.!?]$/.test(why) ? why : `${why}.`)

async function describe(ctx: Context, args: Parsed): Promise<Outcome> {
  // Everywhere else --dir means "work on this folder, without a server". A folder has no agent, and a flag that is dropped in silence would look as if it had been heard.
  if (ctx.globals.dir !== undefined) throw new UsageError(`"${NAME}" asks the agent of a running app, so --dir means nothing to it. Leave --dir out, or name the app with --server <url>.`, NAME)
  const folder = await folderTyped(args.positionals[0], ctx.io)
  const { client, health } = await runningApp(ctx)
  const { agent, look } = await agentAsked(client, text(args, 'agent'))

  const diagram = (await client.create({ name: `${path.basename(folder)} architecture` })).id
  const url = client.urlOf(diagram)
  ctx.io.err(`${agent.name} reads ${pathSaid(folder)} and draws its architecture. What it reads is sent to its provider.`)
  ctx.io.err(`Watch it draw at ${url}. This can take some minutes. Ctrl+C stops it.`)
  const chat = `${NAME}-${randomUUID()}`
  const stop = new AbortController()
  const unheard = onInterrupt(() => {
    ctx.io.err(`Interrupted: stopping ${agent.name}. Interrupt once more to end at once.`)
    stop.abort()
  })
  const { refusal, code, turn } = await ask(client, chat, { diagram, message: COMMAND_REQUEST, folder, harness: agent.id }, stop.signal).finally(unheard)

  const drawn = await client.get(diagram)
  const summary = summarize(drawn.document)
  const answer = typeof turn?.text === 'string' ? turn.text : ''
  if (refusal === undefined && summary.shapes > 0) {
    const file = diagramFile(health.workspace, diagram)
    return {
      json: { id: diagram, name: drawn.name, folder, agent: agent.id, file, url, summary, answer },
      text: [`Drew ${show(drawn.name)}: ${counts(summary)}.`, ...(answer === '' ? [] : [showLines(answer)]), `File: ${file}`, `Open it at ${url}`].join('\n'),
    }
  }

  // No whole drawing came of it. What is no result is taken away again: the chat, and the diagram where it holds no shape.
  await forgetChat(client, chat)
  const kept = await keptOf(client, drawn, summary.shapes)
  if (refusal === undefined) throw new CliError(sentences(`${agent.name} drew nothing.`, answer === '' ? null : `It said: ${showLines(answer)}`, kept), EXIT.failed)
  if (turn !== null) throw new CliError(sentences(`${agent.name} did not finish: ${ended(showLines(refusal))}`, kept ?? 'Nothing was drawn.'), EXIT.failed)
  // The server started no turn. Its sentence for an agent that takes no folder speaks of the Agent tab's field: here the way on is --agent.
  const why = code === 'harness-no-folder' ? `${agent.name} cannot work in a folder yet. Name another agent with --agent <id>. This server has: ${listed(look.agents)}.` : refusal
  throw new CliError(sentences(why, kept), EXIT.refused)
}

export const describeCommand: Command = {
  name: NAME,
  group: 'Diagrams',
  summary: "draw the architecture of a repo's folder as a new diagram: your agent reads the folder",
  usage: `${PRODUCT_NAME.command} ${NAME} <folder> [--agent <id>] [options]`,
  help: `Asks the agent of the running ${PRODUCT_NAME.display} app to read a repo's folder and draw the architecture of the
product in it, as a new diagram named "<the folder's name> architecture". The agent gets the same instructions
as in the Agent tab with that folder set. Start the app first: ${PRODUCT_NAME.command} start.

The command says where to watch the drawing grow, waits for the agent, then prints the diagram's name and
counts, the agent's answer, the diagram's file and its address. What the agent reads in the folder is sent to
its provider: docs/agent.md says what it can read and what leaves this computer. Ctrl+C stops the agent. A
diagram that got no shape is deleted again; one that got some is kept.

  <folder>               the repo's folder on this computer: ".", "~/code/shop"

Options
  --agent <id>           the agent that reads and draws, as the app lists it (default: the one the chat
                         starts with). Not every agent can work in a folder: the command then names those
                         the app has

The agent is asked through the running app, so --dir means nothing to this command: name the app with --server.

Exit codes: 0 drawn; 1 the agent was asked and no whole drawing came of it; 2 the command line; 3 no such
folder; 4 refused (your home folder, an agent that cannot work in a folder); 5 no app answers, or the agent
is not installed.

${GLOBAL_HELP}

Examples
  ${PRODUCT_NAME.command} ${NAME} .
  ${PRODUCT_NAME.command} ${NAME} ~/code/shop --agent claude`,
  options: { agent: { type: 'string' } },
  positionals: [1, 1],
  run: describe,
}
