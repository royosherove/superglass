import { variableWritten } from '../../src/api/variables.mjs'
import { NAME } from '../../src/name.mjs'
import { flag } from '../args'
import type { Command } from '../command'
import { UsageError } from '../errors'
import { installedAs } from '../host/installed'
import { packageRoot, packageVersion } from '../paths'
import { REGISTRY_HOST, checkForNewer } from '../update/check'

export const updateCommand: Command = {
  name: 'update',
  group: 'Running',
  summary: `say whether a newer version of ${NAME.display} is out`,
  usage: `${NAME.command} update --check [--json]`,
  help: `Says whether a newer version of ${NAME.display} is out, and the command that updates this copy.
It asks npm's registry, ${REGISTRY_HOST}, which version is the latest: once, and only when you
run this command. Nothing is installed.

Options
  --check                ask and say the answer: this copy is the newest, or a newer version is out
  --json                 print one object: { package, version, installed, check, state, latest,
                         asked, registry, line }. "state" is current, newer or unknown (no answer);
                         "line" is the command that updates this copy, or null; "folder" is where
                         to type it, where it runs in one folder alone
  -h, --help             show this help

${variableWritten('NO_UPDATE_CHECK')}=1 switches the check off: the command then asks nothing.
Exit codes: 0 this copy is the newest, a newer version is out, or the check is switched off;
5 the registry did not answer.

Examples
  ${NAME.command} update --check
  ${NAME.command} update --check --json`,
  options: { check: { type: 'boolean' } },
  positionals: [0, 0],
  run: async (ctx, args) => {
    if (flag(args, 'check') !== true) throw new UsageError(`"update" needs the option --check.\nUsage: ${updateCommand.usage}`, updateCommand.name)
    return checkForNewer({ io: ctx.io, json: ctx.json, copy: { version: packageVersion(), installed: installedAs(), root: packageRoot() } })
  },
}
