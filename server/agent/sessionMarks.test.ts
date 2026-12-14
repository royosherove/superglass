import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { variableNames } from '../../src/api/variables.mjs'
import type { RunningServer } from '../app'
import { turnEnded } from '../testing/standInServer'
import { addressVariables, childEnv } from './childEnv'
import { builtinHarnesses, ownKeyVariables, withoutKeys } from './harnesses'
import type { HarnessRecipe } from './harnesses'
import { isSessionMark, SESSION_MARKS, withoutSessionMarks } from './sessionMarks'
import { serveScratch } from './testing/scratch'

/**
 * A program that the server starts for an agent is handed no mark of an agent session (./sessionMarks.ts), and
 * every other variable as before.
 *
 * The first rows hold the list and `childEnv` by themselves. The last ones are end to end: a real server on a
 * free port whose own environment holds every mark, as one that was started from inside an agent session
 * does, and the stand-in agent in place of every agent (fake-harness.mjs, its script `names`): it answers with
 * the names of the variables it was handed, and no value. No built-in agent is started here. The rows at the end
 * hold what docs/agent.md and SECURITY.md say against the list.
 */

/** Which way this server starts a turn in a folder: a case can have it answer that the launcher cannot become the agent. */
const road = vi.hoisted(() => ({ launcherCannot: false }))
vi.mock('./folderRule', async (importOriginal) => {
  const real = await importOriginal<typeof import('./folderRule')>()
  const becomesProgram: typeof real.becomesProgram = (node, launcher) => !road.launcherCannot && real.becomesProgram(node, launcher)
  return { ...real, becomesProgram }
})

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')
const URL = 'http://127.0.0.1:4317'
const posix = process.platform !== 'win32'
const inOrder = (names: Iterable<string>): string[] => [...new Set(names)].sort()

/** The list, written out once more: a change of the list is a change of this row. */
const LISTED = [
  'CLAUDECODE',
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_SESSION_KIND',
  'CLAUDE_CODE_SESSION_ATTENDED',
  'CLAUDE_CODE_ENTRYPOINT',
  'CLAUDE_CODE_EXECPATH',
  'CLAUDE_CODE_MESSAGING_SOCKET',
  'CLAUDE_CODE_CHILD_NOTES_DIR',
  'CLAUDE_JOB_DIR',
  'CLAUDE_PID',
  'CLAUDE_RUNNER_START_FOLDER',
  'CLAUDE_PROJECT_DIR',
  'CLAUDE_BG_*',
  'AI_AGENT',
  'INIT_CWD',
  'OLDPWD',
]
/** Every whole name of the list, and three made-up names that begin as its one beginning does. */
const MARKS = [...LISTED.filter((name) => !name.endsWith('*')), 'CLAUDE_BG_JOB', 'CLAUDE_BG_SESSION_NAME', 'CLAUDE_BG_X1']
const marked = (value: string): Record<string, string> => Object.fromEntries(MARKS.map((name) => [name, value]))

/** What a person sets to set their agent up, a region and a profile, the home, the path and the language: none is a mark. */
const SET_UP = {
  CLAUDE_CODE_USE_BEDROCK: '1',
  CLAUDE_EFFORT: 'high',
  CLAUDE_CONFIG_DIR: '/Users/ada/.claude-work',
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  ANTHROPIC_MODEL: 'a-model',
  AWS_REGION: 'eu-west-1',
  AWS_DEFAULT_REGION: 'eu-west-1',
  AWS_PROFILE: 'work',
}
/** Names that read like a mark and are none: each is held to the letter. */
const NEAR = ['CLAUDE_BG', 'CLAUDECODE_THEME', 'MY_CLAUDECODE', 'claudecode', 'CLAUDE_PROJECT_DIRS', 'CLAUDE_CODE_SESSION', 'CLAUDE_PIDS', 'PWD', 'INIT_CWD_WAS', 'AI_AGENTS', 'MY_AI_AGENT', 'ai_agent']

const recipes = builtinHarnesses()
const ofAFile: HarnessRecipe = { id: 'mine', name: 'Mine', program: 'mine', args: ['{prompt}'], output: 'text' }
const everyRecipe = [...recipes, ofAFile]

describe('the marks of an agent session', () => {
  it('are one closed list: these names, and every name that begins CLAUDE_BG_', () => {
    expect([...SESSION_MARKS]).toEqual(LISTED)
  })

  it('are known by the whole name, or by how a name begins; a name that only reads like one is none', () => {
    for (const name of MARKS) expect(isSessionMark(name), name).toBe(true)
    for (const name of [...Object.keys(SET_UP), ...NEAR, 'HOME', 'PATH', 'LANG']) expect(isSessionMark(name), name).toBe(false)
  })

  it('are left out of an environment, and every other variable stays as it was, in its place', () => {
    const others = { PATH: '/bin', ...SET_UP, HOME: '/Users/ada', LANG: 'en_GB.UTF-8' }
    const without = withoutSessionMarks({ ...marked('of another session'), ...others })
    expect(without).toEqual(others)
    expect(Object.keys(without)).toEqual(Object.keys(others))
  })
})

describe('what an agent\'s program finds in its environment, on a server that holds the marks of an agent session', () => {
  const others = { PATH: '/bin', HOME: '/Users/ada', LANG: 'en_GB.UTF-8', HTTPS_PROXY: 'http://proxy', ...SET_UP, ...Object.fromEntries(NEAR.map((name) => [name, 'kept'])) }
  const server = { ...others, ...marked('of another session') }

  it.each(everyRecipe.map((recipe) => [recipe.id, recipe] as const))('holds none of them, for %s', (_id, recipe) => {
    const env = childEnv(server, recipe, everyRecipe, {}, {}, URL)
    expect(Object.keys(env).filter((name) => MARKS.includes(name))).toEqual([])
  })

  it.each(everyRecipe.map((recipe) => [recipe.id, recipe] as const))('holds every other variable as before, for %s: what is left out is the list alone', (_id, recipe) => {
    const env = childEnv(server, recipe, everyRecipe, { FAKE_MODEL: 'x' }, {}, URL)
    // The whole environment: what the server has besides the marks, what the recipe sets, and the server's address.
    expect(env).toEqual({ ...others, FAKE_MODEL: 'x', ...addressVariables(URL) })
    // Against what it was before the marks were left out: the difference is the marks, and nothing else.
    const before: Record<string, string | undefined> = { ...withoutKeys(server, everyRecipe, ownKeyVariables(recipe)), FAKE_MODEL: 'x', ...addressVariables(URL) }
    expect(inOrder(Object.keys(before).filter((name) => !(name in env)))).toEqual(inOrder(MARKS))
    expect(Object.keys(env).filter((name) => !(name in before))).toEqual([])
    for (const name of Object.keys(env)) expect(env[name], name).toBe(before[name])
  })

  it('still hands a key to the program of the recipe that lists it, and to no other', () => {
    const claude = recipes.find((recipe) => recipe.id === 'claude') as HarnessRecipe
    const codex = recipes.find((recipe) => recipe.id === 'codex') as HarnessRecipe
    const keyed = { ...server, ANTHROPIC_API_KEY: 'placeholder-marker-not-a-key-0011' }
    expect(childEnv(keyed, claude, everyRecipe, {}, {}, URL)).toEqual({ ...others, ANTHROPIC_API_KEY: 'placeholder-marker-not-a-key-0011', ...addressVariables(URL) })
    expect(childEnv(keyed, codex, everyRecipe, {}, {}, URL)).toEqual({ ...others, ...addressVariables(URL) })
  })

  it.each(MARKS)('hands on %s where the recipe sets it in its own env: with the recipe\'s value, and no other mark', (name) => {
    const env = childEnv(server, ofAFile, everyRecipe, { [name]: 'set by the recipe' }, {}, URL)
    expect(env).toEqual({ ...others, [name]: 'set by the recipe', ...addressVariables(URL) })
  })

  it('hands on a mark that the list of the chosen model or effort sets, as it does one of the recipe', () => {
    // What a recipe, its chosen model and its chosen effort set reaches `childEnv` as one record.
    const env = childEnv(server, ofAFile, everyRecipe, { CLAUDE_PROJECT_DIR: '/Users/ada/code/shop', CLAUDE_BG_OWN: 'mine' }, {}, URL)
    expect(env).toEqual({ ...others, CLAUDE_PROJECT_DIR: '/Users/ada/code/shop', CLAUDE_BG_OWN: 'mine', ...addressVariables(URL) })
  })
})

describe('a server that was started from inside an agent session', () => {
  /** Both ways of starting a turn in a folder; where the launcher is not used at all (Windows, an older Node) the two are one. */
  const ROADS = [
    { name: 'where the launcher becomes the agent', launcherCannot: false },
    { name: 'where the agent is started on the folder\'s path', launcherCannot: true },
  ] as const
  /** The stand-in under every built-in id, as a stream and as plain text: every one a recipe of the named file. */
  const AGENTS = ['fake', 'fake-text', ...recipes.map((recipe) => recipe.id)]
  /** What the recipe "sets" sets itself: two names of the list, one by its beginning, and a variable of no special name. */
  const SETS = { CLAUDE_PROJECT_DIR: '/a/folder/the/recipe/names', INIT_CWD: '/another/the/recipe/names', CLAUDE_BG_OWN: 'the recipe\'s own', SET_BY_THE_RECIPE: 'yes' }
  /** The variable that names the file in which the two checks of the list write the names they were handed. */
  const CHECKS_SEEN = 'SESSION_MARKS_CHECKS_SEEN'
  const VARIABLES = [...MARKS, ...Object.keys(SET_UP), CHECKS_SEEN]

  let root: string
  let checkout: string
  let server: RunningServer
  /** What this process had of each variable before these rows set it. */
  const was = new Map<string, string | undefined>()

  /** A script for `node -e`: it writes the names of the variables it was handed to the file CHECKS_SEEN names, and says `says`. */
  const seen = (check: string, says: string): string =>
    `require('node:fs').appendFileSync(process.env.${CHECKS_SEEN}, JSON.stringify({ check: ${JSON.stringify(check)}, names: Object.keys(process.env).sort() }) + '\\n'); console.log(${JSON.stringify(says)})`

  beforeAll(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'agent-session-marks-')))
    checkout = path.join(root, 'checkout')
    await mkdir(checkout)
    const stream = { program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }
    const text = { program: process.execPath, args: [FAKE, '--text', '{prompt}'], output: 'text' }
    const named = {
      default: 'fake',
      limits: { turnSeconds: 20, maxRunning: 3, messageChars: 2000, outputBytes: 200_000 },
      harnesses: [
        { id: 'fake', name: 'Agent fake', ...stream },
        { id: 'fake-text', name: 'Agent fake-text', ...text },
        ...recipes.map((recipe) => ({ id: recipe.id, name: `Agent ${recipe.id}`, ...stream })),
        { id: 'sets', name: 'Agent sets', ...text, env: SETS },
        { id: 'moved', name: 'Agent moved', ...text, env: { PWD: '/a/folder/the/recipe/names', OLDPWD: '/another/the/recipe/names' } },
        { id: 'checked', name: 'Agent checked', ...text, versionArgs: ['-e', seen('version', 'checked 1.0')], signedOut: { args: ['-e', seen('who', 'somebody@example.com')], says: 'nobody is signed in', note: 'Sign in first.' } },
      ],
    }
    const agentConfig = path.join(root, 'named-agent.json')
    await writeFile(agentConfig, JSON.stringify(named))
    for (const name of VARIABLES) was.set(name, process.env[name])
    Object.assign(process.env, marked('of another session'), SET_UP, { [CHECKS_SEEN]: path.join(root, 'checks-seen.jsonl') })
    server = await serveScratch(root, { agentConfig })
  })

  afterAll(async () => {
    road.launcherCannot = false
    await server.close()
    for (const [name, value] of was) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
    await rm(root, { recursive: true, force: true })
  })

  /** One turn with the stand-in's script `names`: the names of the variables its program was handed. */
  async function namesOf(chatId: string, harness: string, folder?: string): Promise<string[]> {
    const turn = await turnEnded(server, chatId, { message: 'fake:names', harness, ...(folder === undefined ? {} : { folder }) })
    const said = /^NAMES (.*)$/m.exec(turn.text)?.[1]
    expect(said, `${chatId}: ${JSON.stringify(turn)}`).toBeDefined()
    return JSON.parse(said as string) as string[]
  }

  /**
   * The names a turn's program was handed before the marks were left out: the server's own without the keys, what
   * its recipe sets and the server's address; on macOS and Linux `PWD`, and no `OLDPWD`.
   */
  const before = (sets: Record<string, string> = {}): string[] =>
    inOrder([...Object.keys(withoutKeys(process.env)), ...Object.keys(sets), ...variableNames('SERVER'), ...(posix ? ['PWD'] : [])]).filter((name) => !(posix && name === 'OLDPWD'))
  /** The marks that such a program was handed then: every one, but for `OLDPWD` where it was left out before. */
  const handedBefore = inOrder(MARKS.filter((name) => !(posix && name === 'OLDPWD')))

  describe.each(ROADS)('starts the program of a turn in a folder with none of its marks, $name', ({ launcherCannot }) => {
    it.each(AGENTS)('%s: every other variable is there as before, and what is left out is the list alone', async (harness) => {
      road.launcherCannot = launcherCannot
      const handed = await namesOf(`folder-${harness}-${launcherCannot ? 'path' : 'launcher'}`, harness, checkout)
      expect(handed.filter((name) => MARKS.includes(name))).toEqual([])
      for (const name of Object.keys(SET_UP)) expect(handed, name).toContain(name)
      // The whole environment, against the one of before.
      expect(handed).toEqual(before().filter((name) => !MARKS.includes(name)))
      expect(before().filter((name) => !handed.includes(name))).toEqual(handedBefore)
    })
  })

  it.each(AGENTS)('starts the program of a turn with no folder with none of its marks: %s', async (harness) => {
    const handed = await namesOf(`none-${harness}`, harness)
    expect(handed.filter((name) => MARKS.includes(name))).toEqual([])
    expect(handed).toEqual(before().filter((name) => !MARKS.includes(name)))
    expect(before().filter((name) => !handed.includes(name))).toEqual(handedBefore)
  })

  it.each([['in a folder', true], ['with no folder', false]] as const)('hands on the names that a recipe sets in its own env, and no other mark: %s', async (_where, inFolder) => {
    const handed = await namesOf(`sets-${inFolder ? 'folder' : 'none'}`, 'sets', inFolder ? checkout : undefined)
    expect(handed.filter((name) => isSessionMark(name))).toEqual(inOrder(Object.keys(SETS).filter((name) => isSessionMark(name))))
    expect(handed).toEqual(inOrder([...before(SETS).filter((name) => !MARKS.includes(name)), ...Object.keys(SETS)]))
  })

  it.runIf(posix)('does not follow a recipe that sets PWD or OLDPWD: the program finds the folder it is started in, and no folder before it', async () => {
    const turn = await turnEnded(server, 'moved', { message: 'fake:where', harness: 'moved', folder: checkout })
    const said = JSON.parse(/^WHERE (.*)$/m.exec(turn.text)?.[1] ?? 'null') as { cwd: string; pwd: string | null; oldpwd: string | null } | null
    expect(said, JSON.stringify(turn)).toMatchObject({ cwd: checkout, pwd: checkout, oldpwd: null })
  })

  it('hands the two checks of the list of agents none of its marks, and every other variable as before', async () => {
    const listed = (await (await fetch(`${server.url}/api/agent/harnesses?refresh=1`)).json()) as { harnesses: Array<{ id: string; installed: boolean; version?: string }> }
    expect(listed.harnesses.find((row) => row.id === 'checked')).toMatchObject({ installed: true, version: 'checked 1.0' })
    const checks = (await readFile(path.join(root, 'checks-seen.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line) as { check: string; names: string[] })
    expect(inOrder(checks.map(({ check }) => check))).toEqual(['version', 'who'])
    // A check is handed the server's own environment without the keys: its `PWD` too, and nothing of a recipe.
    const checkedBefore = inOrder(Object.keys(withoutKeys(process.env)))
    for (const { check, names } of checks) {
      expect(names.filter((name) => MARKS.includes(name)), check).toEqual([])
      expect(names, check).toEqual(checkedBefore.filter((name) => !MARKS.includes(name)))
      expect(checkedBefore.filter((name) => !names.includes(name)), check).toEqual(inOrder(MARKS))
    }
  })
})

describe('what the pages say of the marks of an agent session', () => {
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
  /** A page as one line: its sentences do not end where its lines do. */
  const read = async (file: string): Promise<string> => (await readFile(path.join(ROOT, file), 'utf8')).replace(/\s+/g, ' ')
  /** What docs/agent.md says between two of its sentences; empty where either is not there. */
  const between = (page: string, from: string, to: string): string => {
    const start = page.indexOf(from)
    const end = start < 0 ? -1 : page.indexOf(to, start)
    return end < 0 ? '' : page.slice(start, end)
  }
  const named = (said: string): string[] => [...said.matchAll(/`([^`]+)`/g)].map((match) => match[1])

  it('docs/agent.md says the rule, names every entry of the list in its order and no other name, and says where the list stands', async () => {
    const page = await read('docs/agent.md')
    expect(page).toContain('`AI_AGENT`, which a session of an agent sets under a name of no product,')
    expect(page).toContain("Everything else of the server's environment reaches every agent's program, a login, a proxy and a cloud role among it, but for the marks of another agent session.")
    const said = between(page, 'a program that the server starts for an agent is handed none of them:', 'The list is closed, and it stands in `server/agent/sessionMarks.ts`.')
    // An entry that stands for a beginning is written as that beginning, after the words that say so.
    expect(named(said)).toEqual(SESSION_MARKS.map((mark) => (mark.endsWith('*') ? mark.slice(0, -1) : mark)))
    for (const mark of SESSION_MARKS.filter((entry) => entry.endsWith('*'))) expect(said).toContain(`every name that begins \`${mark.slice(0, -1)}\``)
  })

  it('docs/agent.md names what passes, and none of it is on the list; it says that a recipe which sets a listed name is followed, and where one is not', async () => {
    const page = await read('docs/agent.md')
    const passes = named(between(page, 'What sets an agent up is not on it and passes:', 'A recipe that sets one of the listed names'))
    expect(passes).toEqual(['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_EFFORT'])
    for (const name of passes) expect(isSessionMark(name), name).toBe(false)
    expect(page).toContain("A recipe that sets one of the listed names in its own `env` is followed: its program is handed the recipe's value.")
    expect(page).toContain('On macOS and Linux the program of a turn is also told where it stands: its `PWD` names the folder it is started in and it has no `OLDPWD`, and a recipe that sets `PWD` or `OLDPWD` in its `env` is not followed there.')
    expect(page).toContain("The list's two checks, a program's version and who is signed in, are handed no key and no mark of another agent session, and are started where the server runs, with the server's own `PWD`;")
    expect(page).toContain("The command of Claude Code that `superglass start` runs from its list (`claude mcp add`) is handed the environment without the variables that end as a key does or that a built-in agent's recipe lists, and without the marks of another agent session; what is no key to that rule reaches it as it reaches the checks.")
    expect(page).not.toContain('(`claude mcp add`) is handed no key')
    expect(page).not.toContain('is the one variable that is set anew')
  })

  it('SECURITY.md says it of the agent\'s program and of the list\'s checks, and which programs are handed the marks', async () => {
    const page = await read('SECURITY.md')
    expect(page).toContain("The agent's program gets the server's environment without the keys in it and without the marks of another agent session.")
    expect(page).toContain("Both are asked with the server's environment without the keys in it and without the marks of another agent session (below)")
    expect(page).toContain("the agent of the chat, the list's checks and the command of Claude Code that `superglass start` runs are started without them, and a recipe that sets one in its own `env` is followed")
    expect(page).toContain("The opener, `taskkill`, the folder dialog and an export's browser are no agent's program and are handed them.")
  })
})
