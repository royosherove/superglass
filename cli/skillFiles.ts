import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { commandLine, earlierEntrySaid } from '../src/api/connect'
import { NAME, TECH } from '../src/name.mjs'
import { cliScript } from './paths'

/**
 * What is read of a skill folder and written beside its copy. A leaf: the command line installs with it
 * (cli/skill.ts) and the server hands the same files out (server/connect.ts), which cannot read cli/skill.ts,
 * since that reaches the server itself.
 */

/** Every file of a folder, as paths relative to it, in a stable order. Hidden files are left out. */
export async function listFiles(dir: string, prefix = ''): Promise<string[]> {
  const out: string[] = []
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.')) continue
    const relative = path.join(prefix, entry.name)
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(dir, entry.name), relative)))
    else if (entry.isFile()) out.push(relative)
  }
  return out
}

/** The line of a head that names the skill by a word of the declaration, in quotation marks or in none. */
const NAMED_AS_THE_SKILL = new RegExp(`^name:\\s*["']?(?:${TECH.skill.read.join('|')})["']?\\s*$`, 'm')

/** True when the folder holds a skill that calls itself by a name of the declaration, today's or an earlier one: something this command put there. */
export async function isArch3dSkill(dir: string): Promise<boolean> {
  try {
    const text = await readFile(path.join(dir, 'SKILL.md'), 'utf8')
    const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
    return NAMED_AS_THE_SKILL.test(frontMatter)
  } catch {
    return false
  }
}

/** The file added to a copy of the skill: how to run this installation, which the skill itself cannot know. */
export const LOCAL_FILE = 'LOCAL.md'

/**
 * What an agent on this machine needs that the skill cannot say in general: the exact command that runs this
 * installation, and the MCP configuration that starts its server. `server`: the address of the running app
 * that hands the notes out. Its examples are then sent to that app, so that they reach it as they are written,
 * and none starts a server: one runs, and a second would open another workspace.
 */
export function localNotes(root: string, mcpConfig: unknown, server?: string): string {
  const command = commandLine(cliScript(root))
  const earlier = earlierEntrySaid()
  const from = server === undefined ? `Written by \`${NAME.command} skill install\`.` : `Handed out by the ${NAME.display} app that runs at ${server}: put \`--server ${server}\` on every command.`
  const examples = server === undefined ? ['status', 'serve --background', 'catalogue --search database'] : [`status --server ${server}`, `catalogue --search database --server ${server}`]
  return [
    `# ${NAME.display} on this machine`,
    '',
    `${from} ${NAME.display} is installed in \`${root}\`.`,
    '',
    '## The command',
    '',
    `When \`${NAME.command}\` is not on the PATH, run it like this, from any folder:`,
    '',
    '```bash',
    ...examples.map((example) => `${command} ${example}`),
    '```',
    '',
    `(\`${NAME.npx} …\` works too, from inside \`${root}\`.) If it says it has not been built, run \`npm run build\` in that folder.`,
    '',
    '## The MCP server',
    '',
    `To give an agent the ${NAME.display} tools, add this to its MCP configuration (\`.mcp.json\` in a project for Claude Code):`,
    '',
    '```json',
    JSON.stringify(mcpConfig, null, 2),
    '```',
    '',
    ...(earlier === undefined ? [] : [earlier, '']),
  ].join('\n')
}
