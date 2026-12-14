import { existsSync } from 'node:fs'
import { MCP_FILES } from '../../src/api/connect'
import { variableWritten } from '../../src/api/variables.mjs'
import { NAME, TECH } from '../../src/name.mjs'
import { flag, number, text } from '../args'
import type { Parsed } from '../args'
import { openInBrowser } from '../browser'
import { ArchClient, defaultServerUrl } from '../client'
import type { Health } from '../client'
import type { Command, Context, Outcome } from '../command'
import { EXIT, UsageError } from '../errors'
import { sameFolder } from '../files'
import type { Io } from '../io'
import { noteStarted, serverLookedAt, startedApp } from '../host/found'
import { doctorReport, diagramsIn, reportWithAgents } from '../host/look'
import { missingText } from '../host/missing'
import { offer, offerLooked } from '../host/offer'
import { homeWorkspace, otherHomes, ownFolder, startWorkspace } from '../host/place'
import { reportText } from '../host/report'
import { doctorWords, portAgain, startAgain, startWords, stopLine, withDiagrams } from '../host/words'
import { packageRoot } from '../paths'
import { localNotes } from '../skillFiles'
import { mcpConfig, runningCommands } from './running'
import { sayVersion } from './version'

/** The two commands of running the app on one's own machine: `start` (the sure road) and `doctor` (does it work). */

function commandNamed(name: string): Command {
  const command = runningCommands.find((candidate) => candidate.name === name)
  if (!command) throw new Error(`"start" runs the command "${name}", and there is none of that name.`)
  return command
}

/** `start` is `serve` with the sure choices, never a second server: this is the command it runs. */
const serve = commandNamed('serve')

interface Running {
  client: ArchClient
  health: Health
}

/** The address `serve` would take, where it is one a server may already answer at: asked the way `serve` asks before it starts one. */
function addressAsked(io: Io, args: Parsed): string | null {
  const port = number(text(args, 'port'), '--port', { min: 0, max: 65535, integer: true })
  const host = text(args, 'host')
  if (port === 0 || !(host === undefined || host === '127.0.0.1' || host === 'localhost')) return null
  return port === undefined ? defaultServerUrl(io.env) : `http://127.0.0.1:${port}`
}

/** The Superglass server that answers at an address of this computer, where one does. */
async function answering(address: string | null): Promise<Running | null> {
  if (address === null) return null
  const client = new ArchClient(address)
  const health = await client.health(1000)
  return health ? { client, health } : null
}

/** The port and the host a person gave `start`, as they typed them: "--port 5000", "--port 0 --host 127.0.0.2". */
function placeAsked(args: Parsed): string {
  return (['port', 'host'] as const).flatMap((option) => (text(args, option) === undefined ? [] : [`--${option} ${text(args, option)}`])).join(' ')
}

/** Opens the app unless the person asked for none, and says which of the two happened. */
function openApp(url: string, io: Io, args: Parsed): { opened: boolean; says: string } {
  const opened = flag(args, 'open') !== false && openInBrowser(url, io.env)
  return { opened, says: opened ? startWords.opening(url) : startWords.notOpening(url) }
}

/** The first folder of another spelling in the home that holds diagrams, while `workspace` is the one that `start` found there by itself: with how many. */
function otherHomeOf(workspace: string, home: string): { folder: string; diagrams: number } | undefined {
  if (workspace !== homeWorkspace(home)) return undefined
  return otherHomes(home)
    .map((folder) => ({ folder, diagrams: diagramsIn(folder) }))
    .find(({ diagrams }) => diagrams > 0)
}

/** What the two forms of the option ask, however often and in whatever order they stand: `--no-connect` wins over `--connect`. */
function connectAsked(args: Parsed): boolean | undefined {
  const typed = args.values.connect
  const forms = Array.isArray(typed) ? typed : [typed]
  return forms.includes(false) ? false : forms.includes(true) ? true : undefined
}

/**
 * What `start` says once an app is there to show: the lines so far with how many diagrams that app's workspace
 * holds, the browser, then what `doctor`'s report of that app says is missing. `--json` carries the whole report.
 * Under those lines, never with `--json`: that an agent drives the app, and, where this app is the one that
 * was asked for (`refused` is not set), the offer: at a terminal the list of the agents found, whose head
 * says that line in its place. The list is shown only once the lines above are on the screen; no answer and
 * no write changes how `start` ends. With `--json` alone the object says what the offer found and what a yes would write.
 */
async function shown(url: string, lines: readonly string[], json: object, ctx: Context, args: Parsed, refused?: typeof EXIT.refused): Promise<Outcome> {
  const { io } = ctx
  const { opened, says } = openApp(url, io, args)
  const client = new ArchClient(url)
  const { report, agents } = await reportWithAgents(client, io.env)
  const health = await client.health()
  const own = [...lines, says].join('\n')
  const first = [health ? withDiagrams(own, health.diagrams) : own, '', missingText(report)].join('\n')
  const today = ctx.json ? first : [first, '', startWords.agentNative].join('\n')
  // With `--json` nobody is asked and no line is said: only `--connect` does anything there.
  const asked = connectAsked(args)
  const connect = refused || (ctx.json && asked !== true) ? false : asked
  // The entry as an agent's own configuration takes it: it starts this installation's MCP server, at no one address.
  const entry = mcpConfig(packageRoot())
  const offered = await offer({ io, agents, connect, ask: args.values.ask === true, again: `${startAgain(ctx.globals.dir)}${portAgain(url, io.env)}`, entry, local: localNotes(packageRoot(), entry), sayFirst: () => io.out(first), ...(opened ? {} : { address: url }) })
  const looked = ctx.json && !refused && asked === undefined ? await offerLooked({ io, agents, entry }) : undefined
  const under = offered.asked ? offered.lines : offered.lines.length === 0 ? [today] : [today, '', ...offered.lines]
  return { json: { ...json, opened, report, ...(looked ? { offer: looked } : {}), ...(offered.connected ? { connect: offered.connected } : {}) }, text: under.join('\n'), exit: refused ?? report.exit }
}

const startCommand: Command = {
  name: 'start',
  group: 'Running',
  summary: 'start the app and open it: one workspace in your home, then say what is missing',
  usage: `${NAME.command} start [--dir <folder>] [--port <n>] [--no-open] [--ask] [--connect | --no-connect] [options]`,
  help: `Starts ${NAME.display} on this computer, opens it in your browser and says what is missing. It is "${NAME.command} serve" with the
sure choices: the server runs in the background, and your diagrams are kept in ONE folder, whichever folder
you run this from: --dir, else ${variableWritten('DIR')}, else ${TECH.homeFolder.written} in your home, or the folder
of an earlier name where you have one.

Your diagrams of today stay where they are: "${NAME.command} serve" keeps them in ./diagrams of the folder it was run
in, and "start" shows a new, empty workspace unless you name yours. Where the folder you are in has
diagrams in ./diagrams, "start" says how many and gives the line that opens them: it stops the app that
shows the other folder, then starts on ./diagrams.

Run a second time, it says that the app is already running, names the same workspace, says how to stop it
and opens the page. Where the server on the port shows another folder, nothing is started: it says which
folder that app shows, opens that app, gives the line that runs this workspace in its place, and exits
with 4. The same where another port or host is asked for while the app of this very workspace already
runs, on the usual port or where an earlier "start" put it: one folder is never given a second server.

Every time it starts a server, "start" notes the address in the workspace (the file ${TECH.startNote.written},
one line; it stays after a stop, an old one harms nothing, and it is safe to delete). On another port than
the usual one (--port), the lines it prints name the address or the port, and the note is how every other
command that is given no address finds the app when nothing answers on the usual port: "${NAME.command} stop",
"${NAME.command} doctor", "${NAME.command} status", "${NAME.command} open", "${NAME.command} list" and the rest read it in ./diagrams of the
folder they are typed in (or --dir, or ${variableWritten('DIR')}), then in the workspace "start" uses.

After its own lines "start" prints only what is missing or not known: a line that begins "no" for a part
the app needs or for an error in the agents' settings, a line that begins "?" for a thing that is not known,
and the first agent's line while no agent is installed and signed in. The last of these lines says who can
reach the app. Under them one line says that an agent drives ${NAME.display} by the command line, the MCP server
or the skill, with the command that connects one; where the list of agents is shown, its first lines say
it instead. "${NAME.command} doctor" prints the whole report. "start" exits
with 0 when the app is there and whole, and with 1 when a part the app needs is missing.

Where Claude Code, Codex CLI or Kiro CLI is on this computer, "start" then lists them at a terminal. Under
each agent stand the ${NAME.display} skill and the ${NAME.display} tools (MCP), each with "ok" if it is there, a
number if "start" can set it up, or "--" and the reason if it cannot. A line with a number says what a
yes writes or runs, and where: the files of the skill, one entry in that agent's own file of MCP servers
(~/${MCP_FILES.kiro.file.join('/')}, ~/${MCP_FILES.codex.file.join('/')}), or the command of Claude Code that adds
its tools. Type y and Enter to set up everything with a
number, or type the numbers you want and Enter. Enter alone or n sets up nothing; any other line sets
up nothing and keeps nothing. For Claude Code the list has that number where "start" finds the
program on your PATH, and a yes runs the command once; else the list shows the command for you to copy.
What you leave out is kept in your home (the file ~/${TECH.homeSettings.written}) and is not
offered again; where nobody answers, nothing is kept. The list comes only while something has a number.
With no terminal and no --connect it asks nothing and writes nothing: one line names the
command that installs the skill. With --connect it installs the skill without a question, at a terminal
and without one. It adds those entries too. No answer changes how "start" exits.

Options
  -d, --dir <folder>     the workspace folder (default: ${variableWritten('DIR')}, else ~/${TECH.homeFolder.written},
                         or the folder of an earlier name where you have one)
  -p, --port <n>         port to listen on (default: ${variableWritten('PORT')}, else 4317; 0 picks a free one)
  --no-open              do not open the browser (--open, the default, opens it)
  --ask                  at a terminal, list everything that can be set up again, also what you said no to
  --connect              install or update the skill for the first agent found that lacks it, without a
                         question, at a terminal and without one; add the tools for Kiro CLI and Codex CLI
  --no-connect           do not offer the skill or the tools at this run; it wins over --connect
  --host <address>       address to listen on (default 127.0.0.1: only this computer)
  --app <folder>         the built web app to serve (default: dist/ of this installation)
  --max-body <MB>        largest request body, in megabytes (default 64)
  --max-files <MB>       how much the workspace's store of files may hold, in megabytes (default 2048)
  --agent-config <file>  harnesses for the agent chat in the app (docs/agent.md; default:
                         ${variableWritten('AGENT_CONFIG')}, else agent.json in the workspace folder)
  --no-update-check      do not ask npm's registry whether a newer release is out
  --background           always on: "start" returns as soon as the app answers ("${NAME.command} stop" stops it)
  --json                 print { url, workspace, app, started, opened, report } as JSON, with pid and log
                         where a server was started, connect ({ agent, name, skill, dir, files, tools, mcp };
                         { agent: null } where none is found) with --connect, else offer (for each agent
                         found: the skill and the tools, and what a yes would write), ownDiagrams (how many)
                         where the folder has diagrams in ./diagrams, otherHome ({ folder, diagrams })
                         where the folder of an earlier name in your home holds diagrams beside the
                         one that is open, and asked (the workspace asked for) where the app shows
                         another folder
  -h, --help             show this help

Examples
  ${NAME.command} start
  ${NAME.command} start --dir ./diagrams
  ${NAME.command} start --port 5000 --no-open`,
  // Both forms may stand on one line: each is kept, so that `--no-connect` wins wherever it stands.
  options: { ...serve.options, ask: { type: 'boolean' }, connect: { type: 'boolean', multiple: true } },
  positionals: [0, 0],
  run: async (ctx, args) => {
    const { io } = ctx
    sayVersion(io, ctx.json)
    const workspace = startWorkspace({ dir: ctx.globals.dir, env: io.env, cwd: io.cwd, home: io.home })
    const own = ownFolder(io.cwd)
    const ownDiagrams = diagramsIn(own)
    const asked = addressAsked(io, args)
    const there = await answering(asked)
    // Said only where it tells the person something: not when ./diagrams is what is asked for or what is shown.
    const elsewhere = ownDiagrams > 0 && !(await sameFolder(own, workspace)) && !(there && (await sameFolder(own, there.health.workspace)))
    const other = otherHomeOf(workspace, io.home)
    // The same of the other folder in the home: not said when it is what is shown.
    const otherHome = other && !(there && (await sameFolder(other.folder, there.health.workspace))) ? other : undefined
    const stop = (url: string): string => stopLine(url, io.env)
    const besideASession = there?.health.startedBy !== undefined
    // The lines of the folders that this app does not show. Each is typed after this command: it stops the app that shows by then, at `url`.
    const notShown = (url: string): string[] => [
      ...(elsewhere ? [startWords.ownDiagrams(ownDiagrams, besideASession, stop(url), portAgain(url, io.env))] : []),
      ...(otherHome ? [startWords.otherHome(otherHome.diagrams, otherHome.folder, besideASession, stop(url), portAgain(url, io.env))] : []),
    ]
    const counted = { ...(elsewhere ? { ownDiagrams } : {}), ...(otherHome ? { otherHome } : {}) }

    if (there && !(await sameFolder(there.health.workspace, workspace))) {
      const { client, health } = there
      const again = startAgain(ctx.globals.dir)
      const said = health.startedBy === undefined ? startWords.otherFolder(client.url, health.workspace, workspace, `${again}${portAgain(client.url, io.env)}`, stop(client.url)) : startWords.otherFolderOfASession(client.url, health.workspace, workspace, again)
      const lines = [said, ...notShown(client.url)]
      return shown(client.url, lines, { url: client.url, workspace: health.workspace, app: health.app, asked: workspace, started: false, ...counted }, ctx, args, EXIT.refused)
    }

    // Never a second server on one folder: the app of this very workspace answers elsewhere than was asked, on the usual address or where an earlier `start` put it.
    const usual = defaultServerUrl(io.env)
    const onUsual = there || asked === usual ? null : await answering(usual)
    const beside = there ? null : onUsual && (await sameFolder(onUsual.health.workspace, workspace)) ? onUsual : await startedApp(workspace)
    if (beside) {
      const { client, health } = beside
      const place = placeAsked(args)
      const json = { url: client.url, workspace: health.workspace, app: health.app, started: false, ...counted }
      // No port or host was asked for: the app an earlier `start` put elsewhere is the app that was asked for.
      if (place === '') return shown(client.url, [startWords.startedEarlier(client.url, health.workspace), startWords.stopIt(stop(client.url)), ...notShown(client.url)], json, ctx, args)
      const lines = [startWords.sameWorkspace(client.url, health.workspace, place, startAgain(ctx.globals.dir), stop(client.url)), ...notShown(client.url)]
      return shown(client.url, lines, json, ctx, args, EXIT.refused)
    }

    const made = !existsSync(workspace)

    let served: Outcome | null
    try {
      served = await serve.run({ ...ctx, json: false, globals: { ...ctx.globals, dir: workspace } }, { values: { ...args.values, background: true, open: false }, positionals: [] })
    } catch (failure) {
      // Two `start` typed at once: the other one's server holds the port by now, and it is the app that was asked for.
      const meanwhile = await answering(asked)
      if (!meanwhile || !(await sameFolder(meanwhile.health.workspace, workspace))) throw failure
      const { client, health } = meanwhile
      const lines = [startWords.startedMeanwhile(client.url, health.workspace), startWords.stopIt(stop(client.url)), ...notShown(client.url)]
      return shown(client.url, lines, { url: client.url, workspace: health.workspace, app: health.app, started: false, ...counted }, ctx, args)
    }
    // `serve` prints for itself only when it stays in the foreground, which it is never asked to do here.
    if (served === null) return null
    const json = served.json as { url: string; started?: boolean }
    // `serve` says how to stop a server it started; of one that was already running, `start` says it.
    if (json.started === false) return shown(json.url, [served.text, startWords.stopIt(stop(json.url)), ...notShown(json.url)], { ...json, ...counted }, ctx, args)
    noteStarted(workspace, json.url)
    return shown(json.url, [served.text, ...(made ? [startWords.madeWorkspace] : []), ...notShown(json.url)], { ...json, ...counted }, ctx, args)
  },
}

const doctorCommand: Command = {
  name: 'doctor',
  group: 'Running',
  summary: 'say what is here and what is missing, one line each, and who can reach the app',
  usage: `${NAME.command} doctor [--server <url>] [--json]`,
  help: `Looks whether ${NAME.display} works and says so, one line a thing, each beginning "ok", "no" or "?" (not known):
this command and Node; the server and where it answers; the page; the workspace folder and how many diagrams
it holds; whether the workspace can be written; for an app of this computer, how many browser tabs have a
diagram of the workspace open; the agent's tools (the MCP server); each agent the server offers (installed and
which version, or the line that installs it); pictures (PNG, PDF). The last line, always, says who can reach
the app.

It only looks: it asks the server three questions (/api/health, /api/agent/harnesses, /api/connect) and reads
a few files of this computer. It starts no agent, writes no file and changes no setting.

Pointed at a server that does not run on this computer (--server, through a forwarded port), it reports what
that server says, and "?" for what only that computer's disk could tell. It looks at a server, never at a
folder by itself: --dir is refused.

Exits with 0 when the server, the page and the agent's tools are there and the workspace can be written,
with 5 when no server answers, and with 1 when a needed part is missing.

Options
  --server <url>         the ${NAME.display} server to look at (default: ${variableWritten('SERVER')}, else
                         http://127.0.0.1:4317, or the port ${variableWritten('PORT')} names; where nothing
                         answers there, the app "${NAME.command} start" put on another port)
  --json                 print { url, running, here, checks, reach, exit } as JSON: the same facts
  -h, --help             show this help

Examples
  ${NAME.command} doctor
  ${NAME.command} doctor --json
  ${NAME.command} doctor --server http://127.0.0.1:4417`,
  options: {},
  positionals: [0, 0],
  run: async (ctx) => {
    // Everywhere else --dir means "work on this folder, without a server": there is no such report, and a flag that is dropped in silence would look as if it had been heard.
    if (ctx.globals.dir !== undefined) throw new UsageError(doctorWords.noFolder, 'doctor')
    let client: ArchClient
    try {
      client = await serverLookedAt(ctx.globals, ctx.io)
    } catch (error) {
      throw new UsageError(error instanceof Error ? error.message : String(error), 'doctor')
    }
    const report = await doctorReport(client, ctx.io.env)
    return { json: report, text: reportText(report), exit: report.exit }
  },
}

export const hostCommands: Command[] = [startCommand, doctorCommand]
