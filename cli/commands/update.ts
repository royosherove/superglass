import { variableWritten } from '../../src/api/variables.mjs'
import { NAME } from '../../src/name.mjs'
import { flag } from '../args'
import type { Command, Context, Outcome } from '../command'
import { UsageError } from '../errors'
import { serverLookedAt } from '../host/found'
import { installedAs, onDisk } from '../host/installed'
import { runsThisInstallation } from '../host/look'
import { packageRoot, packageVersion, skillDir } from '../paths'
import { REGISTRY_HOST, checkForNewer } from '../update/check'
import type { Checked } from '../update/checked'
import { planOf } from '../update/plan'
import { planLines } from '../update/planSaid'
import { NOTHING_INSTALLED } from './pack'

/**
 * What `--dry-run` says after the answer of the check: the plan of an update, made from that answer and from
 * looks that only read. With `--json` the object of the check gains `dryRun` and `plan`.
 */
async function withPlan(ctx: Context, said: Outcome): Promise<Outcome> {
  const checked = said.json as Checked
  const windows = process.platform === 'win32'
  const app = await serverLookedAt(ctx.globals, ctx.io)
  const plan = await planOf({
    copy: { version: checked.version, root: packageRoot(), skill: skillDir() },
    latest: checked.state === 'newer' ? checked.latest : null,
    registry: ctx.io.registry?.address ?? null,
    node: onDisk(process.execPath),
    windows,
    asRoot: process.getuid?.() === 0,
    home: ctx.io.home,
    app: { url: app.url, health: () => app.health(1000), mine: runsThisInstallation },
  })
  const lines = planLines(plan, { windows, env: ctx.io.env, dir: ctx.globals.dir, server: app.url })
  return { ...said, json: { ...checked, dryRun: true, plan }, text: [said.text, ...lines, NOTHING_INSTALLED].join('\n') }
}

export const updateCommand: Command = {
  name: 'update',
  group: 'Running',
  summary: `say whether a newer version of ${NAME.display} is out`,
  usage: `${NAME.command} update --check | --dry-run [--json]`,
  help: `Says whether a newer version of ${NAME.display} is out, what is new in it, and the
command that updates this copy. It asks npm's registry, ${REGISTRY_HOST}, which version is the
latest: once each time you run this command. Nothing is installed.

Options
  --check                ask and say the answer: this copy is the newest, or a newer version is out
                         and what is new in it
  --dry-run              ask the same, then say how this copy was installed and, for a copy that
                         npm installed for every folder, the exact npm command that updates it
                         (on Windows its words, one on each line), the folder that command
                         writes and whether you may write there
  --json                 print one object: { package, version, installed, check, state, latest,
                         asked, registry, line, whatsNew }. "state" is current, newer or unknown (no answer);
                         "line" is the command that updates this copy, or null; "folder" is where
                         to type it, where it runs in one folder alone; "whatsNew" is a list of
                         { version, lines }, the newest first, or [] when none is known. With --dry-run the object
                         has "dryRun": true and "plan" as well
  -h, --help             show this help

${variableWritten('NO_UPDATE_CHECK')}=1 switches the check off: the command then asks nothing.
Exit codes: 0 this copy is the newest, a newer version is out, or the check is switched off;
5 the registry did not answer.

Examples
  ${NAME.command} update --check
  ${NAME.command} update --check --json
  ${NAME.command} update --dry-run`,
  options: { check: { type: 'boolean' }, 'dry-run': { type: 'boolean' } },
  positionals: [0, 0],
  run: async (ctx, args) => {
    const [check, dryRun] = [flag(args, 'check') === true, flag(args, 'dry-run') === true]
    if (check === dryRun) {
      const wrong = check ? '--check and --dry-run do not go together: give one of them.' : '"update" needs the option --check or --dry-run.'
      throw new UsageError(`${wrong}\nUsage: ${updateCommand.usage}`, updateCommand.name)
    }
    const said = await checkForNewer({ io: ctx.io, json: ctx.json, copy: { version: packageVersion(), installed: installedAs(), root: packageRoot() } })
    return dryRun ? withPlan(ctx, said) : said
  },
}
