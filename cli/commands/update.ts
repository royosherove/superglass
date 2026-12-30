import { variableWritten } from '../../src/api/variables.mjs'
import { NAME } from '../../src/name.mjs'
import { flag } from '../args'
import type { Command, Context, Outcome } from '../command'
import { UsageError } from '../errors'
import { onThisComputer, serverLookedAt } from '../host/found'
import { installedAs } from '../host/installed'
import { runsThisInstallation } from '../host/look'
import { atTerminal } from '../io'
import { packageRoot, packageVersion } from '../paths'
import { appElsewhere } from '../update/appElsewhere'
import { REGISTRY_HOST, checkForNewer } from '../update/check'
import type { Checked } from '../update/checked'
import { nobodyToAsk } from '../update/installSaid'
import type { Plan } from '../update/plan'
import { planHere } from '../update/planHere'
import { planLines } from '../update/planSaid'
import { updateByCommand } from '../update/updateByCommand'
import { NOTHING_INSTALLED } from './pack'

/** The plan of an update of this copy, made from the answer of the check and from looks that only read; and the address that was looked at first for an app. */
async function planFor(ctx: Context, checked: Checked): Promise<{ plan: Plan; server: string }> {
  const looked = await serverLookedAt(ctx.globals, ctx.io)
  const there = onThisComputer(looked.url) ? await looked.health(1000) : null
  // Where this copy runs at no address that the command knows, it may run on another port.
  const app = there !== null && runsThisInstallation(there) ? looked : ((await appElsewhere(runsThisInstallation))?.client ?? looked)
  const plan = await planHere({
    version: checked.version,
    latest: checked.state === 'newer' ? checked.latest : null,
    registry: ctx.io.registry?.address ?? null,
    run: ctx.io.installer,
    env: ctx.io.env,
    home: ctx.io.home,
    app: { url: app.url, health: () => app.health(1000), mine: runsThisInstallation },
  })
  return { plan, server: looked.url }
}

/** What `--dry-run` says after the answer of the check: the plan. With `--json` the object of the check gains `dryRun` and `plan`. */
async function withPlan(ctx: Context, said: Outcome): Promise<Outcome> {
  const checked = said.json as Checked
  const { plan, server } = await planFor(ctx, checked)
  const lines = planLines(plan, { windows: process.platform === 'win32', env: ctx.io.env, dir: ctx.globals.dir, server })
  return { ...said, json: { ...checked, dryRun: true, plan }, text: [said.text, ...lines, NOTHING_INSTALLED].join('\n') }
}

export const updateCommand: Command = {
  name: 'update',
  group: 'Running',
  summary: `install the newest version of ${NAME.display}, or say whether one is out`,
  usage: `${NAME.command} update [--yes] | --check | --dry-run [--json]`,
  help: `Brings this copy of ${NAME.display} to the newest version. It asks npm's registry,
${REGISTRY_HOST}, which version is the latest: once each time you run this command.

With no option it installs that version, after one question. It does so for a copy that npm
installed for every folder ("npm install -g") and for one in a project whose package.json names
it. The new version is fetched into a folder of its own in your home and tried there first; then
npm installs it in the place of this copy, and it is tried again. The skill of your agents is
written again where it is the one that ${NAME.display} wrote. While an app of this copy runs,
nothing is installed: the command says how to stop it. It finds an app that "start" or
"serve --background" started, on any port. One that "serve" runs in front of you on a port of its
own it does not find: stop that one first. For every other copy it says the command that updates it.

Options
  --yes                  install without the question, as in a script
  --check                only ask and say the answer: this copy is the newest, or a newer version is out
                         and what is new in it
  --dry-run              ask the same, then say how this copy was installed and, for a copy that
                         npm installed, the exact npm command that updates it (on Windows its
                         words, one on each line), what that command writes, whether you may
                         write there and why it would not be installed; it installs nothing
  --json                 print one object: { package, version, installed, check, state, latest,
                         asked, registry, line, whatsNew }. "state" is current, newer or unknown (no answer);
                         "line" is the command that updates this copy, or null; "folder" is where
                         to type it, where it runs in one folder alone; "whatsNew" is a list of
                         { version, lines }, the newest first, or [] when none is known. With --dry-run the object
                         has "dryRun": true and "plan" as well; without an option of these two,
                         "plan" and "update", whose "state" is installed, failed, refused or
                         nothing (no newer version). Then it needs --yes
  -h, --help             show this help

${variableWritten('NO_UPDATE_CHECK')}=1 switches the check off: the command then asks nothing and installs nothing.
Exit codes: 0 installed, or this copy is the newest (with --check and --dry-run also: a newer
version is out, or the check is switched off); 1 the update failed: the message says whether
anything was changed; 4 nothing was installed, and why; 5 the registry did not answer.

Examples
  ${NAME.command} update
  ${NAME.command} update --yes --json
  ${NAME.command} update --check
  ${NAME.command} update --dry-run`,
  options: { yes: { type: 'boolean' }, check: { type: 'boolean' }, 'dry-run': { type: 'boolean' } },
  positionals: [0, 0],
  run: async (ctx, args) => {
    const [yes, check, dryRun] = [flag(args, 'yes') === true, flag(args, 'check') === true, flag(args, 'dry-run') === true]
    const wrong = (says: string): UsageError => new UsageError(`${says}\nUsage: ${updateCommand.usage}`, updateCommand.name)
    if (check && dryRun) throw wrong('--check and --dry-run do not go together: give one of them.')
    if (yes && (check || dryRun)) throw wrong('--yes goes with an update that installs: --check and --dry-run install nothing.')
    const installs = !check && !dryRun
    // Said before anything is asked: a program that reads the object is asked no question, and neither is a script.
    if (installs && !yes && ctx.json) throw wrong('"--json" needs --yes, --check or --dry-run.')
    if (installs && !yes && !atTerminal(ctx.io)) throw wrong(nobodyToAsk())
    const said = await checkForNewer({ io: ctx.io, json: ctx.json, copy: { version: packageVersion(), installed: installedAs(), root: packageRoot() } })
    if (dryRun) return withPlan(ctx, said)
    return check ? said : updateByCommand({ io: ctx.io, json: ctx.json, yes, said, planned: async () => (await planFor(ctx, said.json as Checked)).plan })
  },
}
