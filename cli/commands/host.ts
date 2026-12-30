import { existsSync } from 'node:fs'
import { MCP_FILES, SKILL_AGENTS } from '../../src/api/connect'
import type { SkillAgent } from '../../src/api/connect'
import { variableWritten } from '../../src/api/variables.mjs'
import { NAME, TECH } from '../../src/name.mjs'
import { flag, text } from '../args'
import type { Parsed } from '../args'
import { openInBrowser } from '../browser'
import { ArchClient, defaultServerUrl } from '../client'
import type { Command, Context, Outcome } from '../command'
import { EXIT, UsageError } from '../errors'
import { sameFolder } from '../files'
import type { Io } from '../io'
import { noteStarted, serverLookedAt, startedApp } from '../host/found'
import { HEALTH_WAIT_SECONDS, LIST_WAIT_SECONDS } from '../host/checks'
import type { AgentList } from '../host/checks'
import { doctorReport, diagramsIn, MOST_LISTED, reportWithAgents } from '../host/look'
import { missingText } from '../host/missing'
import { offer, offerLooked } from '../host/offer'
import type { Offered, SetUpAsked } from '../host/offer'
import { homeWorkspace, otherHomes, ownFolder, startWorkspace } from '../host/place'
import { reportText } from '../host/report'
import { TRIAL_WAIT_SECONDS, tryAgent } from '../host/tryAgent'
import { doctorWords, portAgain, startAgain, startWords, stopLine, withDiagrams } from '../host/words'
import { packageRoot } from '../paths'
import { localNotes } from '../skillFiles'
import { addressAsked, agentConfigAsked, agentsBeforeAServer, answering, mcpConfig, runningCommands } from './running'
import { sayVersion } from './version'

/** The two commands of running the app on one's own machine: `start` (the sure road) and `doctor` (does it work). */

function commandNamed(name: string): Command {
  const command = runningCommands.find((candidate) => candidate.name === name)
  if (!command) throw new Error(`"start" runs the command "${name}", and there is none of that name.`)
  return command
}

/** `start` is `serve` with the sure choices, never a second server: this is the command it runs. */
const serve = commandNamed('serve')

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

const PARTS = ['skill', 'tools'] as const

/**
 * What `--set-up` names: `all`, `none`, or agents apart by commas, each by its id (`claude`, `codex`, `kiro`)
 * and, for one of its two things alone, with `:skill` or `:tools` behind it. Undefined where the option is not given.
 * @throws UsageError where a word of it is none of these, and where it stands beside `--connect`
 */
function setUpAsked(args: Parsed): SetUpAsked | 'none' | undefined {
  const typed = text(args, 'set-up')
  if (typed === undefined) return undefined
  if (connectAsked(args) === true) throw new UsageError(startWords.setUpOrConnect, 'start')
  const words = typed.split(',').map((word) => word.trim().toLowerCase())
  if (words.length === 1 && (words[0] === 'all' || words[0] === 'none')) return words[0]
  return words.map((word) => {
    const [agent, part, more] = word.split(':')
    const known = (SKILL_AGENTS as readonly string[]).includes(agent) && (part === undefined || (PARTS as readonly string[]).includes(part)) && more === undefined
    if (!known) throw new UsageError(startWords.setUpWord(word), 'start')
    return { agent: agent as SkillAgent, ...(part === undefined ? {} : { part: part as (typeof PARTS)[number] }) }
  })
}

/**
 * The offer of the skill and the tools (host/offer.ts), made BEFORE an app is started or opened: at a terminal
 * its wizard asks, and no line of the app is on the screen until the last answer. `agents`: the agents found,
 * as a server that runs listed them or as this command found them before it starts one. `address`: where the
 * app runs or was asked to run, for the line that starts it again. Nothing where the app that shows is not the
 * one that was asked for (`refused`). With `--json` nobody is asked and no line is said: only `--connect` and
 * `--set-up` do anything there.
 */
async function offered(ctx: Context, args: Parsed, agents: AgentList | null, address: string | null, refused = false): Promise<Offered> {
  const { io } = ctx
  const named = setUpAsked(args)
  const asked = connectAsked(args)
  // `--no-connect` wins over every option that sets something up; `--set-up none` says the same.
  const none = refused || asked === false || named === 'none'
  const setUp = none ? undefined : named
  const connect = none || (ctx.json && asked !== true) ? false : asked
  // The entry as an agent's own configuration takes it: it starts this installation's MCP server, at no one address.
  const entry = mcpConfig(packageRoot())
  const again = `${startAgain(ctx.globals.dir)}${address === null ? '' : portAgain(address, io.env)}`
  return offer({ io, agents, connect: setUp === undefined ? connect : undefined, ...(setUp === undefined ? {} : { setUp }), ask: args.values.ask === true, again, entry, local: localNotes(packageRoot(), entry) })
}

/** How `start` ends where the person left the wizard: what was said, and nothing started or opened. */
const leftOutcome = (made: Offered, json: object): Outcome => ({ json: { ...json, started: false, opened: false, left: true }, text: made.lines.join('\n'), exit: EXIT.failed })

/**
 * What `start` says once an app is there to show: the lines so far with how many diagrams that app's workspace
 * holds, the browser, then what `doctor`'s report of that app says is missing. `--json` carries the whole report.
 * Under those lines, never with `--json`: that an agent drives the app, and, where this app is the one that
 * was asked for (`refused` is not set), what the offer did. The offer is made before the browser is opened:
 * `before` is the one that was made before this command started the app; for an app that already ran it is
 * made here, with the agents that its server lists. Where the person left its wizard, no browser is opened.
 * No answer and no write changes how `start` ends otherwise. With `--json` alone the object says what the
 * offer found and what a yes would write.
 */
async function shown(url: string, lines: readonly string[], json: object, ctx: Context, args: Parsed, refused?: typeof EXIT.refused, before?: Offered): Promise<Outcome> {
  const { io } = ctx
  const client = new ArchClient(url)
  const { report, agents } = await reportWithAgents(client, io.env)
  const made = before ?? (await offered(ctx, args, agents, url, refused !== undefined))
  if (made.left) return leftOutcome(made, json)
  const { opened, says } = openApp(url, io, args)
  const health = await client.health()
  const own = [...lines, says].join('\n')
  const first = [health ? withDiagrams(own, health.diagrams) : own, '', missingText(report)].join('\n')
  // The wizard said that an agent drives the app, in its box: the line is not said a second time.
  const today = ctx.json || made.asked ? first : [first, '', startWords.agentNative].join('\n')
  const asked = connectAsked(args)
  const looked = ctx.json && !refused && asked === undefined && made.setUp === undefined ? await offerLooked({ io, agents, entry: mcpConfig(packageRoot()) }) : undefined
  const under = made.lines.length === 0 ? [today] : [today, '', ...made.lines]
  return { json: { ...json, opened, report, ...(looked ? { offer: looked } : {}), ...(made.connected ? { connect: made.connected } : {}), ...(made.setUp ? { setUp: made.setUp } : {}) }, text: under.join('\n'), exit: refused ?? report.exit }
}

const startCommand: Command = {
  name: 'start',
  group: 'Running',
  summary: 'start the app and open it: one workspace in your home, then say what is missing',
  usage: `${NAME.command} start [--dir <folder>] [--port <n>] [--no-open] [--ask] [--set-up <what> | --connect | --no-connect] [options]`,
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
the app needs or for an error in the agents' settings, the line that adds pictures where they cannot be
taken, a line that begins "?" for a thing that is not known, and the first agent's line while no agent is
installed and signed in. The last of these lines says who can reach the app. Under them one line says that an
agent drives ${NAME.display} by the command line, the MCP server or the skill, with the command that connects one;
after the questions below, their box has said it instead. "${NAME.command} doctor" prints the whole report.
"start" exits with 0 when the app is there and whole, and with 1 when a part the app needs is missing.

Where Claude Code, Codex CLI or Kiro CLI is on this computer and lacks the ${NAME.display} skill or the
${NAME.display} tools (MCP), "start" asks about them at a terminal BEFORE it starts the app or opens a browser:
one question for each agent, "Connect Claude Code to ${NAME.display}?". Under the question stands what a yes
does and where: the files of the skill, one entry in that agent's own file of MCP servers
(~/${MCP_FILES.kiro.file.join('/')}, ~/${MCP_FILES.codex.file.join('/')}), or the command of Claude Code that adds
its tools, which a yes runs once. Move the highlight with the Up and Down arrows and press Enter; the
answer that sets everything up is highlighted first. Nothing is written before the last answer, and a
box then shows what you chose. Ctrl-C leaves: nothing is written, nothing is remembered and the app is
not started (exit 1). What you skip is kept in your home (the file ~/${TECH.homeSettings.written}) and is
not asked about again, unless you give --ask. The questions come only while something can be set up.

Nobody is asked where nobody can answer: through a pipe (standard input, output or error is no
terminal), in a CI run (the variable CI is set), with --json, and with --set-up, --connect or
--no-connect. Without one of those options nothing is written then: one line names the command that
installs the skill. --set-up names what is set up without a question: "all", "none", or agents apart by
commas (claude, codex, kiro), each alone or with :skill or :tools behind it. --connect installs the
skill for the first agent found that lacks it, and adds the entries of Kiro CLI and Codex CLI. No
answer changes how "start" exits, but Ctrl-C.

Options
  -d, --dir <folder>     the workspace folder (default: ${variableWritten('DIR')}, else ~/${TECH.homeFolder.written},
                         or the folder of an earlier name where you have one)
  -p, --port <n>         port to listen on (default: ${variableWritten('PORT')}, else 4317; 0 picks a free one)
  --no-open              do not open the browser (--open, the default, opens it)
  --ask                  at a terminal, ask again about everything that can be set up, also what you skipped
  --set-up <what>        set up without a question: all, none, or agents apart by commas (claude, codex,
                         kiro), each alone or with :skill or :tools (--set-up claude,kiro:tools)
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
                         { agent: null } where none is found) with --connect, setUp (for each thing
                         named: { agent, part, did, said }) with --set-up, else offer (for each agent
                         found: the skill and the tools, and what a yes would write), ownDiagrams (how many)
                         where the folder has diagrams in ./diagrams, otherHome ({ folder, diagrams })
                         where the folder of an earlier name in your home holds diagrams beside the
                         one that is open, and asked (the workspace asked for) where the app shows
                         another folder
  -h, --help             show this help

Examples
  ${NAME.command} start
  ${NAME.command} start --dir ./diagrams
  ${NAME.command} start --port 5000 --no-open
  ${NAME.command} start --set-up all
  ${NAME.command} start --set-up claude,kiro:tools --no-open`,
  // Both forms may stand on one line: each is kept, so that `--no-connect` wins wherever it stands.
  options: { ...serve.options, ask: { type: 'boolean' }, connect: { type: 'boolean', multiple: true }, 'set-up': { type: 'string' } },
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

    // Where no app answers yet, the questions come first, with the agents that this command finds as the
    // server will: only after the last answer is anything started or opened. An app that answers is asked for
    // its agents, and the questions come before its page is opened (`shown`).
    const before = there ? undefined : await offered(ctx, args, await agentsBeforeAServer({ env: io.env, home: io.home, workspace, named: agentConfigAsked(ctx, args) }), asked)
    if (before?.left) return leftOutcome(before, { workspace, ...counted })

    let served: Outcome | null
    try {
      served = await serve.run({ ...ctx, json: false, globals: { ...ctx.globals, dir: workspace } }, { values: { ...args.values, background: true, open: false }, positionals: [] })
    } catch (failure) {
      // Two `start` typed at once: the other one's server holds the port by now, and it is the app that was asked for.
      const meanwhile = await answering(asked)
      if (!meanwhile || !(await sameFolder(meanwhile.health.workspace, workspace))) throw failure
      const { client, health } = meanwhile
      const lines = [startWords.startedMeanwhile(client.url, health.workspace), startWords.stopIt(stop(client.url)), ...notShown(client.url)]
      return shown(client.url, lines, { url: client.url, workspace: health.workspace, app: health.app, started: false, ...counted }, ctx, args, undefined, before)
    }
    // `serve` prints for itself only when it stays in the foreground, which it is never asked to do here.
    if (served === null) return null
    const json = served.json as { url: string; started?: boolean }
    // `serve` says how to stop a server it started; of one that was already running, `start` says it.
    if (json.started === false) return shown(json.url, [served.text, startWords.stopIt(stop(json.url)), ...notShown(json.url)], { ...json, ...counted }, ctx, args, undefined, before)
    noteStarted(workspace, json.url)
    return shown(json.url, [served.text, ...(made ? [startWords.madeWorkspace] : []), ...notShown(json.url)], { ...json, ...counted }, ctx, args, undefined, before)
  },
}

const doctorCommand: Command = {
  name: 'doctor',
  group: 'Running',
  summary: 'say what is here and what is missing, one line each, and who can reach the app',
  usage: `${NAME.command} doctor [--server <url>] [--try-agent] [--json]`,
  help: `Looks whether ${NAME.display} works and says so, one line a thing, each beginning "ok", "no" or "?" (not known):
this command and Node; the server and where it answers; the page; the workspace folder and how many diagrams
it holds; whether the workspace can be written; for an app of this computer, how many browser tabs have a
diagram of the workspace open; the agent's tools (the MCP server); each agent the server offers (installed and
which version, or the line that installs it); pictures (PNG, PDF, video), with the line that adds what they
need. The last line, always, says who can reach the app. Where no server answers, the lines of this command
and of pictures are still answered, from this installation: run it before you draw.

Without --try-agent it only looks: it asks the server three questions (/api/health, /api/agent/harnesses,
/api/connect), waiting ${HEALTH_WAIT_SECONDS} seconds at the most for the first and ${LIST_WAIT_SECONDS} for each of the others and reading
${MOST_LISTED / 1_000_000} MB of an answer at the most, and reads a few files of this computer. It starts no agent, writes no
file and changes no setting.

With --try-agent, and never without it, it does one thing more: it asks the running server to start the
agent that the chat starts with, once, for one short question. One line more then says that the agent
answers, or why not: it is not installed, nobody is signed in to it, it gave no answer in time, it was
refused, or its program failed. What follows "It said:" in that line is the words of the agent program,
which may name a folder of the computer where the server runs: read it before you paste it elsewhere.

A trial is a whole start of the agent for one word. For a real agent that is the standing context of a
start, thousands of tokens, on the subscription or the tokens of whoever runs the server. It can take up to
a minute. A server tries one agent at a time and rests a few seconds before the next, and this command asks
once: it never asks again by itself.

Pointed at a server that does not run on this computer (--server, through a forwarded port), it reports what
that server says, and "?" for what only that computer's disk could tell. It looks at a server, never at a
folder by itself: --dir is refused.

Exits with 0 when the server, the page and the agent's tools are there and the workspace can be written,
with 5 when no server answers, and with 1 when a needed part is missing. With --try-agent, where all of
those are there: 0 when the agent answers, 1 when it does not, and 5 when it was not asked or its answer
could not be read.

Options
  --server <url>         the ${NAME.display} server to look at (default: ${variableWritten('SERVER')}, else
                         http://127.0.0.1:4317, or the port ${variableWritten('PORT')} names; where nothing
                         answers there, the app "${NAME.command} start" put on another port)
  --try-agent            ask the server to start the agent that the chat starts with for one short
                         question, and say in one line more whether it answers
  --json                 print { url, running, here, checks, reach, exit } as JSON: the same facts;
                         with --try-agent also trial: { agent, kind } and, where there is one, cause, line
  -h, --help             show this help

Examples
  ${NAME.command} doctor
  ${NAME.command} doctor --json
  ${NAME.command} doctor --try-agent
  ${NAME.command} doctor --server http://127.0.0.1:4417`,
  options: { 'try-agent': { type: 'boolean' } },
  positionals: [0, 0],
  run: async (ctx, args) => {
    // Everywhere else --dir means "work on this folder, without a server": there is no such report, and a flag that is dropped in silence would look as if it had been heard.
    if (ctx.globals.dir !== undefined) throw new UsageError(doctorWords.noFolder, 'doctor')
    let client: ArchClient
    try {
      client = await serverLookedAt(ctx.globals, ctx.io)
    } catch (error) {
      throw new UsageError(error instanceof Error ? error.message : String(error), 'doctor')
    }
    // A trial is asked for by the typed flag alone, after the three questions, and its sentence of what it costs goes out before the request.
    const tryIt = flag(args, 'try-agent')
      ? (running: boolean, agents: AgentList | null) => tryAgent(client, running, agents, ({ name }) => ctx.io.err(doctorWords.trialBefore(name, client.url, TRIAL_WAIT_SECONDS)))
      : undefined
    const report = await doctorReport(client, ctx.io.env, tryIt)
    return { json: report, text: reportText(report), exit: report.exit }
  },
}

export const hostCommands: Command[] = [startCommand, doctorCommand]
