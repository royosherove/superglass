import { spawn } from 'node:child_process'
import { openSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runMcpServer } from '../../mcp/run'
import { startServer } from '../../server'
import { CONFIG_FILE, findProgram, loadConfig, NAMED_AT_START } from '../../server/agent/harnesses'
import { whereFrom } from '../../server/agent/place'
import { LAID, PORT_WITHIN_MS, START_WORD, startWord, STOP_SIGNALS, successorOf } from '../../server/handOver'
import type { ServerOptions, UpdateCheck } from '../../server'
import { didYouMean, LONGEST_SHOWN, show } from '../../src/api/fields'
import { addressSaid, runningAt } from '../../src/api/runningAt.mjs'
import { setTwiceSaid, variableSet, variableValue, variableWritten } from '../../src/api/variables.mjs'
import { NAME, TECH } from '../../src/name.mjs'
import { asTyped, flag, number, text } from '../args'
import type { Parsed } from '../args'
import { openInBrowser } from '../browser'
import { ArchClient, defaultServerUrl } from '../client'
import { GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import type { Io } from '../io'
import { statusCommand } from './diagrams'
import { sayVersion } from './version'
import { CliError, EXIT, UsageError } from '../errors'
import { sameFolder } from '../files'
import { jsonSaid } from '../format'
import { noteEnded, noteStarted, serverLookedAt } from '../host/found'
import type { AgentList } from '../host/checks'
import type { Found } from '../host/found'
import { commandName, installedAs, webAppWords } from '../host/installed'
import type { Installed } from '../host/installed'
import { answersAtLast, stopFound } from '../host/stopping'
import { stopLine } from '../host/words'
import { LONGEST_PATH, pathSaid } from '../pathSaid'
import { appDir, cliScript, packageRoot, packageVersion, skillDir } from '../paths'
import { earlierPlaceSaid, earlierSaid, installedSaid, installSkill, listFiles, localNotes, NEW_SESSION, SKILL_NAME, SKILL_TARGETS, skillDestination } from '../skill'
import { plainFile } from '../skillFiles'
import { keptFolder, noteSkill } from '../skillNote'
import { toCopy } from '../toCopy'
import { byPress } from '../update/byPress'
import { askerOf, hostOf } from '../update/check'
import { asksByItself } from '../update/daily'
import { expandHome } from '../where'
import { earlierEntrySaid, mcpEntry, SKILL_AGENTS } from '../../src/api/connect'
import type { McpEntry } from '../../src/api/connect'

/** The commands that run or set something up rather than work on a diagram: serve, mcp, skill. */

/**
 * The MCP client configuration that starts this installation's MCP server, ready to paste into `.mcp.json`.
 * With `server` the MCP process attaches to that server and starts none of its own.
 */
export function mcpConfig(root: string, dir?: string, server?: string): McpEntry {
  return mcpEntry(cliScript(root), { ...(dir === undefined ? {} : { dir }), ...(server === undefined ? {} : { server }) })
}

function workspaceOption(ctx: Context): string | undefined {
  return ctx.globals.dir === undefined ? undefined : path.resolve(ctx.io.cwd, expandHome(ctx.globals.dir, ctx.io.home))
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Starts `superglass serve` as a process of its own and waits until it answers. */
/**
 * How a folder is served while another server holds the port, and how it is worked on with no server, for a
 * person to copy: both name the folder only where a shell hands its name on as it is.
 */
export const serveBesideWith = (folder: string): string => {
  const dir = `--dir ${toCopy(folder, '<the folder>', LONGEST_PATH)}`
  return `Start this one on a free port and use the address it prints: ${commandName()} serve ${dir} --port 0 --background (then add --server <that address> to your commands), or work on the folder without a server: ${dir}.`
}

/** How many names the log of a server in the background is tried under: the one of this millisecond, then the ones after it. */
const LOG_NAMES = 5

/**
 * The log of a server in the background: a new file in the system's temporary folder, for this user alone.
 * A name that stands there already, as a file, a folder or a link, is left as it is, and the next one is tried.
 */
function newLog(): { log: string; out: number } {
  const first = Date.now()
  const named = (moment: number): string => path.join(tmpdir(), `${TECH.temporary.written}-serve-${moment}.log`)
  for (let moment = first; moment < first + LOG_NAMES; moment += 1) {
    try {
      // 'ax' makes the file and never opens one that is there: nothing is written through a link laid at the name.
      return { log: named(moment), out: openSync(named(moment), 'ax', 0o600) }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
  throw new CliError(`The server was not started, because its log could not be made: ${pathSaid(named(first))} and the ${LOG_NAMES - 1} names after it are taken.`)
}

/** `--no-update-check` was typed: it wins over `--update-check` however often and in whatever order the two stand. */
function noUpdateCheck(args: Parsed): boolean {
  const typed = args.values['update-check']
  return (Array.isArray(typed) ? typed : [typed]).includes(false)
}

/** The words that a server in the background is started with: what this command was given, handed on. */
export function backgroundWords(args: Parsed, dir: string | undefined): string[] {
  const passed = ['serve']
  for (const name of ['port', 'host', 'app', 'max-body', 'max-files', 'agent-config'] as const) {
    const value = text(args, name)
    if (value !== undefined) passed.push(`--${name}=${value}`)
  }
  if (noUpdateCheck(args)) passed.push('--no-update-check')
  if (dir !== undefined) passed.push(`--dir=${dir}`)
  return passed
}

/**
 * What a server that this command starts is handed for its look for a newer release: the asker that the
 * program's own start made, or why the server does not ask. The one place that decides it. Who started the
 * server and the host that it listens on are read from what this command hands the server.
 */
export function serverCheck(io: Pick<Io, 'env' | 'registry'>, { noCheck, served }: { noCheck: boolean; served: Pick<ServerOptions, 'host' | 'startedBy' | 'agents'> }, installed: Installed = installedAs()): UpdateCheck {
  const daily = asksByItself({ installed, flag: noCheck, env: io.env, host: served.host, startedBy: served.startedBy, agents: served.agents })
  const said = { registry: hostOf(io.registry), installed }
  return daily.asks ? { ...said, ask: askerOf(io.registry) } : { ...said, off: daily.why }
}

async function serveInBackground(ctx: Context, args: Parsed): Promise<Outcome> {
  const passed = backgroundWords(args, workspaceOption(ctx))
  const { log, out } = newLog()
  const child = spawn(process.execPath, [process.argv[1], ...passed], { cwd: ctx.io.cwd, env: { ...ctx.io.env, [START_WORD]: LAID }, detached: true, stdio: ['ignore', out, out] })
  let exited: number | null = null
  child.on('exit', (code) => {
    exited = code ?? 1
  })
  child.unref()
  const read = (): string => {
    try {
      return readFileSync(log, 'utf8')
    } catch {
      return ''
    }
  }
  for (let waited = 0; waited < 20_000; waited += 150) {
    const url = addressSaid(read())
    if (url !== undefined) {
      const health = await new ArchClient(url).health()
      if (health) {
        const stillOurs = exited === null
        return {
          json: { url, workspace: health.workspace, app: health.app, pid: stillOurs ? child.pid : null, log, started: stillOurs },
          text: stillOurs
            ? `${runningAt(url)} in the background (process ${child.pid})\n  Workspace  ${health.workspace}\n  Log        ${log}\n  Stop it with: ${stopLine(url, ctx.io.env)}`
            : `${runningAt(url, { already: true })}\n  Workspace  ${health.workspace}`,
        }
      }
    }
    if (exited !== null) break
    await sleep(150)
  }
  const said = read().trim()
  throw new CliError(`The server did not start${said ? `: ${said.split('\n').slice(-3).join(' ').replace(new RegExp(`^${NAME.pattern.command}: `), '')}` : `. Its output is in ${log}.`}`, exited === null ? EXIT.failed : EXIT.unavailable)
}

/** The file of agents that `--agent-config` names, as a whole path. An empty value (`--agent-config=$UNSET`) names nothing, exactly as an empty SUPERGLASS_AGENT_CONFIG does. */
export function agentConfigAsked(ctx: Pick<Context, 'io'>, args: Parsed): string | undefined {
  return text(args, 'agent-config') ? path.resolve(ctx.io.cwd, expandHome(text(args, 'agent-config') as string, ctx.io.home)) : undefined
}

/**
 * The agents that keep skills, as the server that `start` is about to start will list them: read from the
 * same file of agents by the same rule (the file that was `named` with the option, else the one that the
 * variable names, else the workspace's own), and each program looked for where the server looks. No program
 * is started and nothing is written. Null where that server will say that it is hosted: it then offers nothing
 * for an agent of this computer.
 * shortcut: the server also runs each program for its version and for who is signed in, and this does not;
 * the offer reads neither, so upgrade this when it does.
 */
export async function agentsBeforeAServer({ env, home, workspace, named }: { env: NodeJS.ProcessEnv; home: string; workspace: string; named: string | undefined }): Promise<AgentList | null> {
  if (whereFrom(env).place === 'hosted') return null
  const variable = variableSet(env, 'AGENT_CONFIG')
  const fromVariable = variable?.value ? expandHome(variable.value, home) : undefined
  const config = await loadConfig(path.resolve(named ?? fromVariable ?? path.join(workspace, CONFIG_FILE)), named !== undefined ? NAMED_AT_START.option : fromVariable !== undefined ? variable?.setAs : undefined)
  const agents: AgentList['agents'] = []
  for (const { id, name, program } of config.harnesses) {
    if ((SKILL_AGENTS as readonly string[]).includes(id)) agents.push({ id, name, installed: (await findProgram(program, env)) !== null })
  }
  return { first: config.default, agents }
}

/** The address `serve` would take, where it is one a server may already answer at: `serve` and `start` both look for a running server there, and nowhere else. */
export function addressAsked(io: Pick<Io, 'env'>, args: Parsed): string | null {
  const port = number(text(args, 'port'), '--port', { min: 0, max: 65535, integer: true })
  const host = text(args, 'host')
  if (port === 0 || !(host === undefined || host === '127.0.0.1' || host === 'localhost')) return null
  return port === undefined ? defaultServerUrl(io.env) : `http://127.0.0.1:${port}`
}

/** The Superglass server that answers at an address of this computer, where one does. */
export async function answering(address: string | null): Promise<Found | null> {
  if (address === null) return null
  const client = new ArchClient(address)
  const health = await client.health(1000)
  return health ? { client, health } : null
}

const serveCommand: Command = {
  name: 'serve',
  group: 'Running',
  summary: 'start the local server: the app for people, the API for programs',
  usage: `${NAME.command} serve [--dir <folder>] [--port <n>] [--open] [--background] [options]`,
  help: `Starts ${NAME.display} on this machine. One address serves both the app (open it in a browser, and open a diagram at
/?doc=<id> to watch it change) and the API under /api (docs/api.md). Diagrams are JSON files in the
workspace folder. Runs until interrupted (Ctrl+C), unless --background is given.

When ${NAME.withArticle} server is already running on the port and serves the same folder, this says so and exits with 0.
When the one running serves another folder, nothing is started and it exits with 4, saying how to run both.

Options
  -d, --dir <folder>     the workspace folder (default: ${variableWritten('DIR')}, else ./diagrams)
  -p, --port <n>         port to listen on (default: ${variableWritten('PORT')}, else 4317; 0 picks a free one)
  --host <address>       address to listen on (default 127.0.0.1: only this machine)
  --open                 open the app in the default browser once it is up
  --background           start it as a process of its own and return when it answers ("${NAME.command} stop" stops
                         it). Use this from a script or an agent: without it the command does not return.
  --app <folder>         the built web app to serve (default: dist/ of this installation)
  --max-body <MB>        largest request body, in megabytes (default 64)
  --max-files <MB>       how much the workspace's store of files may hold, in megabytes (default 2048)
  --agent-config <file>  harnesses for the agent chat in the app (docs/agent.md; default:
                         ${variableWritten('AGENT_CONFIG')}, else agent.json in the workspace folder)
  --no-update-check      do not ask npm's registry whether a newer release is out
  --json                 print { url, port, workspace, app } as one line of JSON
  -h, --help             show this help

Examples
  ${NAME.command} serve
  ${NAME.command} serve --dir ~/diagrams --port 5000 --open
  ${NAME.command} serve --background && ${NAME.command} status`,
  options: {
    port: { type: 'string', short: 'p' },
    host: { type: 'string' },
    open: { type: 'boolean' },
    background: { type: 'boolean' },
    app: { type: 'string' },
    'max-body': { type: 'string' },
    'max-files': { type: 'string' },
    'agent-config': { type: 'string' },
    // Both forms may stand on one line: each is kept, so that `--no-update-check` wins wherever it stands.
    'update-check': { type: 'boolean', multiple: true },
  },
  positionals: [0, 0],
  run: async (ctx, args) => {
    // Read before anything else and taken out of the environment: no program that this server starts is handed it.
    const laid = startWord(ctx.io.env)
    const successor = laid.successor === null ? undefined : successorOf(laid.successor)
    const port = number(text(args, 'port'), '--port', { min: 0, max: 65535, integer: true })
    const megabytes = number(text(args, 'max-body'), '--max-body', { min: 1, max: 4096 })
    const storeMegabytes = number(text(args, 'max-files'), '--max-files', { min: 1, max: 1048576 })
    const host = text(args, 'host')
    const dir = workspaceOption(ctx)
    // The folder this command would serve: the one it was given, else the one commands here work on.
    const wanted = dir ?? path.resolve(ctx.io.cwd, expandHome(variableValue(ctx.io.env, 'DIR') || 'diagrams', ctx.io.home))

    // Already there? Starting it twice should not be an error for whoever just wants it running.
    // A successor finds the server that it takes over from there: it waits for its port instead.
    const there = successor ? null : await answering(addressAsked(ctx.io, args))
    if (there) {
      const { client, health } = there
      // A server someone runs on purpose is the one commands here use, whatever folder it serves; one that an
      // agent session started for itself is used only for its own folder (see resolveWhere).
      if (!(await sameFolder(health.workspace, wanted)) && (dir !== undefined || health.startedBy !== undefined)) {
        const whose = health.startedBy === 'mcp' ? ' (it belongs to an agent session, the MCP server, and stops with it)' : ''
        throw new CliError(
          `${NAME.withCapitalArticle} server is already running at ${client.url}, serving another folder: ${health.workspace}${whose}. ` +
            `This command would serve ${wanted}. ${serveBesideWith(wanted)}`,
          EXIT.refused,
        )
      }
      if (flag(args, 'open')) openInBrowser(client.url, ctx.io.env)
      return {
        json: { url: client.url, workspace: health.workspace, app: health.app, started: false },
        text: `${runningAt(client.url, { already: true })}\n  Workspace  ${health.workspace}`,
      }
    }
    // Where a server is about to start, a variable that is set under two names to different values is said once, by its names alone.
    const twice = setTwiceSaid(ctx.io.env)
    if (twice !== undefined) ctx.io.err(twice)
    if (flag(args, 'background')) {
      const outcome = await serveInBackground(ctx, args)
      sayVersion(ctx.io, ctx.json)
      const url = (outcome.json as { url: string }).url
      if (flag(args, 'open')) openInBrowser(url, ctx.io.env)
      return outcome
    }

    const appFolder = text(args, 'app')
    const served: ServerOptions = {
      port,
      host,
      dir: wanted,
      appDir: appFolder === undefined ? appDir() : path.resolve(ctx.io.cwd, expandHome(appFolder, ctx.io.home)),
      maxBody: megabytes === undefined ? undefined : megabytes * 1024 * 1024,
      maxFiles: storeMegabytes === undefined ? undefined : storeMegabytes * 1024 * 1024,
      agentConfig: agentConfigAsked(ctx, args),
      updatePress: byPress(ctx.io),
      ...(laid.background ? { startedAs: { program: process.execPath, options: process.execArgv, words: process.argv.slice(1), cwd: ctx.io.cwd, env: { ...ctx.io.env } }, noteRestart: noteStarted } : {}),
    }
    // All of the app's own code is loaded by now, and every word was read: only the port is missing.
    const handed = successor && { port: await successor.port(packageVersion()), portWithin: PORT_WITHIN_MS }
    const running = await startServer({ ...served, ...handed, updateCheck: serverCheck(ctx.io, { noCheck: noUpdateCheck(args), served }) })
    successor?.listening()
    const health = await new ArchClient(running.url).health()
    // Said once the server stands: a server that fails to start says what it said before, and the log of one in the background begins with its version.
    sayVersion(ctx.io, ctx.json)
    if (ctx.json) {
      ctx.io.out(jsonSaid({ url: running.url, port: running.port, workspace: running.workspace.dir, app: health?.app ?? false }))
    } else {
      ctx.io.out(
        `${runningAt(running.url)}\n` +
          `  API        ${running.url}/api  (docs/api.md)\n` +
          `  Workspace  ${running.workspace.dir}\n` +
          `  Open a diagram at ${running.url}/?doc=<id>` +
          (health?.app ? '' : `\n  ${webAppWords().served}`),
      )
    }
    if (flag(args, 'open')) openInBrowser(running.url, ctx.io.env)
    ctx.io.serving?.(running)
    await new Promise<void>((resolve) => {
      // A successor has taken its place: there is nothing more to run here.
      void running.closed.then(resolve)
      const stop = (): void => {
        successor?.stopped()
        running.close().then(resolve, resolve)
      }
      // Heard every time, as the server's own script hears them: a closing terminal sends its hang-up twice and a
      // person presses Ctrl+C again, and a signal that finds no listener ends the process in the middle of its close.
      // The hang-up is of a closed terminal window or a dropped SSH session.
      for (const signal of STOP_SIGNALS) process.on(signal, stop)
    })
    return null
  },
}

const mcpCommand: Command = {
  name: 'mcp',
  group: 'Running',
  summary: 'start the MCP server on stdio, for an agent to draw with',
  usage: `${NAME.command} mcp [--dir <folder>] [--server <url>] [--port <n>] [--config]`,
  help: `Starts the ${NAME.display} MCP server on standard input and output: tools for an agent to list, create, read, change,
lay out, export and look at diagrams (docs/mcp.md). It is started by an MCP client, not by hand.

It uses the ${NAME.display} server you have running on http://127.0.0.1:4317 ("${NAME.command} serve") when there is one, so the
agent draws into the workspace you have open in the app. Otherwise it starts a server itself, which stops with
it: one entry in the client's configuration is all it takes.

Options
  --config               print the configuration to paste into an MCP client (.mcp.json) and exit;
                         with --server the configuration names that server
  -d, --dir <folder>     the workspace folder of the server it starts (default: ${variableWritten('DIR')}, else ./diagrams)
  --server <url>         use this server, which must be running (default: ${variableWritten('SERVER')})
  -p, --port <n>         port of the server it starts (default: 4317 when free, else any free port)
  -h, --help             show this help

Examples
  ${NAME.command} mcp --config
  ${NAME.command} mcp --dir ~/diagrams`,
  options: { port: { type: 'string', short: 'p' }, config: { type: 'boolean' } },
  positionals: [0, 0],
  run: async (ctx, args) => {
    if (flag(args, 'config')) {
      const config = mcpConfig(packageRoot(), workspaceOption(ctx), ctx.globals.server)
      return { json: config, text: jsonSaid(config, 2) }
    }
    await runMcpServer({
      server: ctx.globals.server,
      dir: ctx.globals.dir,
      port: number(text(args, 'port'), '--port', { min: 0, max: 65535, integer: true }),
      env: ctx.io.env,
      cwd: ctx.io.cwd,
      home: ctx.io.home,
    })
    return null
  },
}

const TARGETS = Object.keys(SKILL_TARGETS).join(', ')

const PATH = 'path'
const SHOW = 'show'
/** What "skill" does, by the word after its name. */
const SKILL_VERBS = ['install', SHOW, PATH] as const

const PAGE_ENDS = '.md'
/** The page that an agent reads first. */
const FIRST_PAGE = 'SKILL'

/** The names of the pages of the skill: the files at the top of its folder that are pages, the first one to read before the others. */
async function skillPages(source: string): Promise<string[]> {
  const files = await listFiles(source).catch((): string[] => [])
  const names = files.filter((file) => path.dirname(file) === '.' && file.endsWith(PAGE_ENDS)).map((file) => file.slice(0, -PAGE_ENDS.length))
  return [...names.filter((name) => name === FIRST_PAGE), ...names.filter((name) => name !== FIRST_PAGE)]
}

/** A page of the skill as its file says it. What was typed is looked up in the list of pages: no part of it becomes a path. */
async function pageShown(source: string, typed: string = FIRST_PAGE): Promise<Outcome> {
  const pages = await skillPages(source)
  const page = pages.find((name) => typed === name || typed === `${name}${PAGE_ENDS}`)
  if (page === undefined) throw new CliError(`The skill has no page called ${show(typed)}.${didYouMean(typed.slice(0, LONGEST_SHOWN + 1), pages)} Pages: ${pages.join(', ')}.`, EXIT.notFound)
  const file = `${page}${PAGE_ENDS}`
  const bytes = await plainFile(path.join(source, file))
  if (bytes === undefined) throw new CliError(`${file} is not in this copy of ${NAME.display}: no file is at ${pathSaid(path.join(source, file))}.`, EXIT.unavailable)
  const text = bytes.toString('utf8')
  // The page ends with a line break, as a file does; the terminal's own ends the last line that is printed.
  return { json: { page, file, text }, text: text.replace(/\n$/, '') }
}

const skillCommand: Command = {
  name: 'skill',
  group: 'Running',
  summary: `read the skill that teaches an agent to use ${NAME.display}, or install it`,
  usage: `${NAME.command} skill install [--target claude|kiro|codex|agents|<folder>] [--force] [--server <url>]\n       ${NAME.command} skill show [<page>]\n       ${NAME.command} skill path`,
  help: `The agent skill is a folder (SKILL.md, a reference, examples) that tells an agent when and how to use ${NAME.display}:
with the MCP tools when it has them, with this command line otherwise.

  install                copy the skill to where an agent harness looks for skills, and add LOCAL.md to
                         the copy: the command that runs this installation and its MCP configuration
  show [<page>]          print a page of the skill: SKILL.md, which an agent reads first, or the page you name
                         (reference, connect); a name it does not have is answered with all of them
  path                   print where the skill is in this installation (to copy or link it yourself)

Options
  --target <where>       claude (default): ~/.claude/skills/${SKILL_NAME}
                         kiro:             ~/.kiro/skills/${SKILL_NAME}
                         codex:            ~/.agents/skills/${SKILL_NAME}, where Codex reads skills
                         agents:           ~/.agents/skills/${SKILL_NAME}
                         or a folder: the skill goes into <folder>/${SKILL_NAME} (for a project's own skills,
                         use for example --target .claude/skills)
  --force                overwrite ${NAME.withArticle} skill that is already there. If it is in a folder with the
                         skill's earlier name, that folder is renamed first; nothing in it is deleted.
                         Without --force nothing is overwritten or renamed; a folder that is not
                         ${NAME.withArticle} skill is never written into.
  --server <url>         with install: the MCP configuration it prints and writes into LOCAL.md names
                         this server, so that the agent's tools attach to the app that runs there
  --json                 print { dir, files, replaced, mcpConfig }, and renamed or left: the folder of a
                         copy under an earlier name; with show: { page, file, text }
  -h, --help             show this help

Examples
  ${NAME.command} skill show
  ${NAME.command} skill show reference
  ${NAME.command} skill install
  ${NAME.command} skill install --target kiro
  ${NAME.command} skill install --target .claude/skills --force
  ${NAME.command} skill path`,
  options: { target: { type: 'string' }, force: { type: 'boolean' } },
  positionals: [1, 2],
  verbs: { at: 0, names: SKILL_VERBS },
  run: async (ctx, args) => {
    const [action, page] = args.positionals
    if (!SKILL_VERBS.some((known) => known === action)) throw new UsageError(`"skill ${asTyped(action)}" is not something this command does: use "skill install", "skill show" or "skill path".`, 'skill')
    if (action !== SHOW && page !== undefined) throw new UsageError(`"skill ${action}" takes nothing after it: ${show(page)} is one too many.`, 'skill')
    if (action !== 'install' && (text(args, 'target') !== undefined || flag(args, 'force'))) throw new UsageError(`"skill ${action}" takes no options.`, 'skill')
    const source = skillDir()
    if (action === SHOW) return pageShown(source, page)
    if (action === PATH) return { json: { path: source }, text: source }
    const destination = skillDestination(text(args, 'target'), ctx.io.home, ctx.io.cwd)
    // The address of a running app goes into the entry: an MCP process started without it looks on port 4317
    // alone, and starts a server of its own where nothing answers there.
    const config = mcpConfig(packageRoot(), undefined, ctx.globals.server)
    const installed = await installSkill(source, destination.dir, flag(args, 'force') === true, localNotes(packageRoot(), config))
    if (destination.harness !== null) await noteSkill(keptFolder(ctx.io.home), destination.dir, source)
    const earlier = earlierEntrySaid()
    const earlierCopy = earlierSaid(installed)
    const earlierPlace = await earlierPlaceSaid(destination.harness, ctx.io.home)
    return {
      json: { ...installed, target: destination.harness ?? 'path', mcpConfig: config },
      text:
        `${installedSaid(installed, destination.harness)}\n` +
        `${installed.files.map((file) => `  ${file}`).join('\n')}\n\n` +
        (earlierCopy === undefined ? '' : `${earlierCopy}\n`) +
        (earlierPlace === undefined ? '' : `${earlierPlace}\n`) +
        `${NEW_SESSION}\n` +
        `To give the agent the ${NAME.display} tools as well, add the MCP server to its configuration (.mcp.json):\n` +
        `${jsonSaid(config, 2)}\n` +
        (earlier === undefined ? '' : `${earlier}\n`) +
        `(Other targets: ${TARGETS}, or a folder.)`,
    }
  },
}

const stopCommand: Command = {
  name: 'stop',
  group: 'Running',
  summary: `stop the server that "${NAME.command} start" or "${NAME.command} serve" started`,
  usage: `${NAME.command} stop [--server <url>] [options]`,
  help: `Stops the ${NAME.display} server on this machine (at --server, else ${variableWritten('SERVER')}, else the usual address, else
where "${NAME.command} start" noted the app of this folder: see --server below). The diagrams stay where they are, as
files in its workspace folder. A server that an agent session started for itself (the MCP server does) is
left alone: it stops with that session.

Exits with 0 when it stopped one, 5 when none was running.

${GLOBAL_HELP}

Examples
  ${NAME.command} stop`,
  options: {},
  positionals: [0, 0],
  run: async (ctx) => {
    let client: ArchClient
    try {
      client = await serverLookedAt(ctx.globals, ctx.io)
    } catch (error) {
      throw new UsageError(error instanceof Error ? error.message : String(error), 'stop')
    }
    const answered = await client.health(3000)
    const found = answered ? { client, health: answered } : await answersAtLast(ctx.globals, ctx.io, client)
    if (!found) return { json: { stopped: false, url: client.url }, text: `No ${NAME.display} server is answering at ${client.url}: there is nothing to stop.`, exit: EXIT.unavailable }
    const pid = await stopFound(ctx.globals, ctx.io, found)
    const { url } = found.client
    const { workspace } = found.health
    noteEnded(workspace, url)
    return { json: { stopped: true, url, pid, workspace }, text: `Stopped the ${NAME.display} server at ${url} (process ${pid}). Its diagrams are in ${workspace}.` }
  },
}

export const runningCommands: Command[] = [serveCommand, statusCommand, stopCommand, mcpCommand, skillCommand]
