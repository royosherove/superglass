import { execFileSync } from 'node:child_process'
import { closeSync, constants, openSync } from 'node:fs'
import { appendFile, link, lstat, mkdir, mkdtemp, readdir, readFile, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { answerOr } from '../server/testing/slowRunner'
import { variableWritten } from '../src/api/variables.mjs'
import { NPM_PACKAGE, TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { packageRoot, skillDir } from './paths'
import { run } from './run'
import { earlierPlaceSaid, installSkill, listFiles, LOCAL_FILE, localNotes, skillDestination } from './skill'
import { isArch3dSkill, skillThere } from './skillFiles'

let root: string

/** The variable that names the server to every command, as it is written. */
const SERVER = variableWritten('SERVER')

/** The lines of the commands that LOCAL.md gives as examples, and the paragraph that stands under them. */
const exampleLines = (notes: string): string[] | undefined => /```bash\n([\s\S]*?)\n```/.exec(notes)?.[1].split('\n')
const underExamples = (notes: string): string | undefined => /```bash\n[\s\S]*?\n```\n\n(.*)\n/.exec(notes)?.[1]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-skill-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('skillDestination', () => {
  const to = (target?: string) => skillDestination(target, '/home/ada', '/work')

  it('knows where each harness keeps skills', () => {
    expect(to()).toEqual({ dir: '/home/ada/.claude/skills/superglass', harness: 'claude' })
    expect(to('claude')).toEqual({ dir: '/home/ada/.claude/skills/superglass', harness: 'claude' })
    expect(to('Kiro')).toEqual({ dir: '/home/ada/.kiro/skills/superglass', harness: 'kiro' })
    // Codex reads a person's skills from the folder that every agent of the kind "agents" reads.
    expect(to('codex')).toEqual({ dir: '/home/ada/.agents/skills/superglass', harness: 'codex' })
    expect(to('agents')).toEqual({ dir: '/home/ada/.agents/skills/superglass', harness: 'agents' })
  })

  it('takes a path as a skills folder, or as the skill folder itself', () => {
    expect(to('.claude/skills')).toEqual({ dir: '/work/.claude/skills/superglass', harness: null })
    expect(to('/opt/skills/')).toEqual({ dir: '/opt/skills/superglass', harness: null })
    expect(to('~/my-skills')).toEqual({ dir: '/home/ada/my-skills/superglass', harness: null })
    expect(to('/opt/skills/superglass')).toEqual({ dir: '/opt/skills/superglass', harness: null })
    expect(() => to(' ')).toThrow(/--target is empty/)
  })

  it('names no folder in the home where no home folder is known: it says so and how to name a folder; a folder that is named is taken as ever', () => {
    const said = 'No home folder is known (HOME is empty or is not a full path), so there is no folder to install the skill into. Name one: --target <folder>'
    for (const home of ['', 'ada']) {
      for (const target of [undefined, 'claude', 'Kiro', 'codex', 'agents', '~', '~/my-skills']) expect(() => skillDestination(target, home, '/work')).toThrow(said)
      expect(skillDestination('.claude/skills', home, '/work')).toEqual({ dir: '/work/.claude/skills/superglass', harness: null })
      expect(skillDestination('/opt/skills', home, '/work')).toEqual({ dir: '/opt/skills/superglass', harness: null })
    }
  })
})

describe('the skill that ships', () => {
  it('has a SKILL.md with the front matter harnesses look for, a reference and an example', async () => {
    const files = await listFiles(skillDir())
    expect(files).toContain('SKILL.md')
    expect(files).toContain('reference.md')
    expect(files.some((file) => file.startsWith(`examples${path.sep}`))).toBe(true)
    const skill = await readFile(path.join(skillDir(), 'SKILL.md'), 'utf8')
    const frontMatter = /^---\n([\s\S]*?)\n---\n/.exec(skill)?.[1] ?? ''
    expect(frontMatter).toMatch(new RegExp(`^name: ${TECH.skill.written}$`, 'm'))
    expect(frontMatter).toMatch(/^description: .{80,}$/m)
    // Focused: the long material lives in reference.md.
    expect(skill.split('\n').length).toBeLessThanOrEqual(200)
    // A line stays short enough to read: what is looked up stands in reference.md.
    expect(Math.max(...skill.split('\n').map((line) => line.split(/\s+/).filter(Boolean).length))).toBeLessThanOrEqual(150)
    expect(skill).toContain('reference.md')
  })

  it('every operations file among the examples applies as written', async () => {
    const { createFromOps } = await import('../src/api')
    const examples = (await listFiles(skillDir())).filter((file) => file.endsWith('.ops.json'))
    expect(examples.length).toBeGreaterThan(0)
    for (const file of examples) {
      const ops = JSON.parse(await readFile(path.join(skillDir(), file), 'utf8')) as unknown[]
      const made = createFromOps('Example', ops)
      expect(Object.keys(made.doc.nodes).length, file).toBeGreaterThan(3)
      // Nothing is repaired or doubtful in an example. The one thing a large example may leave is what its
      // text is about: a couple of things the layout says are still to fix by hand.
      const left = made.results.reduce((sum, result) => sum + (result.op === 'layout' ? (result.findings ?? 0) : 0), 0)
      expect(made.warnings.filter((warning) => !/\(layout\): /.test(warning)), file).toEqual([])
      expect(left, file).toBeLessThanOrEqual(file.includes('ai-software-factory') ? 2 : 0)
    }
  })
})

describe('what the skill says can be drawn', () => {
  it('names only concepts and kinds that exist', async () => {
    const { catalogue } = await import('../src/api')
    const full = catalogue()
    const known = new Set([...full.concepts.map((concept) => concept.id), ...full.kinds.map((kind) => kind.kind)])
    for (const file of ['SKILL.md', 'reference.md']) {
      const text = await readFile(path.join(skillDir(), file), 'utf8')
      const listed = /<!-- concepts:start -->([\s\S]*?)<!-- concepts:end -->/.exec(text)?.[1] ?? ''
      const ids = [...listed.matchAll(/`([^`]+)`/g)].map((match) => match[1])
      expect(ids.length, file).toBeGreaterThan(40)
      for (const id of ids) expect(known.has(id), `${file} names "${id}"`).toBe(true)
      // The sections are the catalogue's own.
      for (const section of [...listed.matchAll(/\*\*([^*]+)\*\*/g)].map((match) => match[1])) expect(full.groups, `${file} has a section "${section}"`).toContain(section)
    }
    // Kinds are named in running text and in the table of the reference: each one is real.
    const reference = await readFile(path.join(skillDir(), 'reference.md'), 'utf8')
    const table = /## Shapes: kinds([\s\S]*?)## Shapes: the concept catalogue/.exec(reference)?.[1] ?? ''
    const kinds = [...table.matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1])
    expect(kinds.length).toBeGreaterThan(10)
    for (const kind of kinds) expect(full.kinds.map((info) => info.kind), `reference.md names the kind "${kind}"`).toContain(kind)
  })

  it('reference.md names every operation', async () => {
    const { OP_NAMES } = await import('../src/api')
    const reference = await readFile(path.join(skillDir(), 'reference.md'), 'utf8')
    for (const op of OP_NAMES) expect(reference, op).toContain(`\`${op}\``)
  })

  it('reference.md names every strategy of a layout with what it is for', async () => {
    const { LAYOUT_STRATEGIES, LAYOUT_STRATEGY_NAMES } = await import('../src/api/layoutStrategies')
    const reference = await readFile(path.join(skillDir(), 'reference.md'), 'utf8')
    for (const name of LAYOUT_STRATEGY_NAMES) expect(reference, name).toContain(`\`${name}\` (${LAYOUT_STRATEGIES[name].use})`)
  })

  it('reference.md names --from-drawio in its row of new, with --dry-run, as the command has them', async () => {
    const { COMMANDS } = await import('./run')
    const options = Object.keys(COMMANDS.find((command) => command.name === 'new')?.options ?? {})
    /** An option of `new` as it is typed: a name that the command does not take fails here. */
    const option = (name: string): string => {
      expect(options).toContain(name)
      return `--${name}`
    }
    const reference = await readFile(path.join(skillDir(), 'reference.md'), 'utf8')
    const row = reference.split('\n').find((line) => line.startsWith('| `new <name> [')) ?? ''
    const from = row.indexOf(` \`new ${option('from-drawio')} <file>\` converts a draw.io file into a new diagram`)
    expect(from).toBeGreaterThan(-1)
    expect(row.slice(from)).toContain(`\`${option('dry-run')}\` makes nothing`)
  })
})

describe('installSkill', () => {
  it('copies the skill, and never overwrites without --force', async () => {
    const destination = path.join(root, 'fresh', 'skills', TECH.skill.written)
    const first = await installSkill(skillDir(), destination, false)
    expect(first).toMatchObject({ dir: destination, replaced: false })
    expect(first.files).toEqual(await listFiles(skillDir()))
    expect(await listFiles(destination)).toEqual(await listFiles(skillDir()))
    expect(await readFile(path.join(destination, 'SKILL.md'), 'utf8')).toBe(await readFile(path.join(skillDir(), 'SKILL.md'), 'utf8'))

    await writeFile(path.join(destination, 'SKILL.md'), `---\nname: ${TECH.skill.written}\ndescription: edited by hand\n---\n`)
    await expect(installSkill(skillDir(), destination, false)).rejects.toMatchObject({ exit: EXIT.refused, message: expect.stringContaining('already installed') })
    expect(await readFile(path.join(destination, 'SKILL.md'), 'utf8')).toContain('edited by hand')

    await writeFile(path.join(destination, 'my-notes.md'), 'mine')
    const forced = await installSkill(skillDir(), destination, true)
    expect(forced.replaced).toBe(true)
    expect(await readFile(path.join(destination, 'SKILL.md'), 'utf8')).not.toContain('edited by hand')
    // Nothing is ever deleted: a file someone added stays.
    expect(await readFile(path.join(destination, 'my-notes.md'), 'utf8')).toBe('mine')
  })

  it('leaves a folder that is not the skill alone, even with --force', async () => {
    const destination = path.join(root, 'project', TECH.skill.written)
    await mkdir(destination, { recursive: true })
    await writeFile(path.join(destination, 'package.json'), '{}')
    await expect(installSkill(skillDir(), destination, true)).rejects.toMatchObject({ exit: EXIT.refused, message: expect.stringContaining('is not a Superglass skill') })
    expect(await listFiles(destination)).toEqual(['package.json'])
    const file = path.join(root, 'a-file')
    await writeFile(file, 'x')
    await expect(installSkill(skillDir(), file, true)).rejects.toMatchObject({ exit: EXIT.refused })
  })

  it('takes a folder whose SKILL.md names the skill by any word of the declaration for the skill, and one that names another, or has no SKILL.md, for none', async () => {
    /** A folder of its own, with a SKILL.md of that head where one is given. */
    const folderWith = async (folder: string, head?: string): Promise<string> => {
      const dir = path.join(root, 'named', folder)
      await mkdir(dir, { recursive: true })
      if (head !== undefined) await writeFile(path.join(dir, 'SKILL.md'), `---\n${head}\ndescription: a skill\n---\n`)
      return dir
    }
    const heads = TECH.skill.read.flatMap((name) => [`name: ${name}`, `name: "${name}"`, `name: '${name}'`])
    const taken = await Promise.all(heads.map(async (head, index) => isArch3dSkill(await folderWith(`ours-${index}`, head))))
    expect(taken).toEqual(heads.map(() => true))
    const others = [`name: ${TECH.skill.read[0]}-notes`, `name: my${TECH.skill.read[0]}`, 'name: another', `title: ${TECH.skill.read[0]}`, undefined]
    const left = await Promise.all(others.map(async (head, index) => isArch3dSkill(await folderWith(`other-${index}`, head))))
    expect(left).toEqual(others.map(() => false))
  })

  it('adds LOCAL.md when given what to say', async () => {
    const destination = path.join(root, 'with-local', TECH.skill.written)
    const notes = localNotes('/opt/superglass', { mcpServers: {} })
    expect(notes).toContain('node "/opt/superglass/cli/bin.js" serve --background')
    const installed = await installSkill(skillDir(), destination, false, notes)
    expect(installed.files.at(-1)).toBe(LOCAL_FILE)
    expect(await readFile(path.join(destination, LOCAL_FILE), 'utf8')).toBe(notes)
  })

  it('LOCAL.md says who wrote it: the installer, or the running app, with its address for every command unless a command finds that app by itself', () => {
    expect(localNotes('/opt/superglass', { mcpServers: {} })).toContain('Written by `superglass skill install`. Superglass is installed in `/opt/superglass`.')
    const served = localNotes('/opt/superglass', { mcpServers: {} }, 'http://127.0.0.1:5861')
    expect(served).toContain('Handed out by the Superglass app that runs at http://127.0.0.1:5861: put `--server http://127.0.0.1:5861` on every command. Superglass is installed in `/opt/superglass`.')
    const found = localNotes('/opt/superglass', { mcpServers: {} }, 'http://127.0.0.1:4317', true)
    expect(found).toContain('Handed out by the Superglass app that runs at http://127.0.0.1:4317: a command finds this app by itself, with neither `--server` nor a variable. Superglass is installed in `/opt/superglass`.')
  })

  it('LOCAL.md says once, for a copy that is the repository alone, that the person runs npm link once to type the command in any folder', async () => {
    const here = packageRoot()
    const said = `To type \`superglass\` in any folder, the person runs \`npm link\` once in \`${here}\`: that step is theirs, not yours.`
    const times = (notes: string, words: string): number => notes.split(words).length - 1
    for (const notes of [localNotes(here, { mcpServers: {} }), localNotes(here, { mcpServers: {} }, 'http://127.0.0.1:5861'), localNotes(here, { mcpServers: {} }, 'http://127.0.0.1:4317', true)]) {
      expect(times(notes, said)).toBe(1)
      expect(times(notes, 'npm link')).toBe(1)
    }
    // A copy that npm installed is not linked that way, and neither is a folder that holds no copy.
    const fromNpm = path.join(root, 'from-npm')
    await mkdir(fromNpm, { recursive: true })
    await writeFile(path.join(fromNpm, 'package.json'), JSON.stringify({ name: NPM_PACKAGE }))
    for (const elsewhere of [fromNpm, '/opt/superglass']) expect(localNotes(elsewhere, { mcpServers: {} })).not.toContain('npm link')
  })

  it('LOCAL.md says under its entry that an entry under an earlier key is this same server and works as it is: add no second one', () => {
    const entry = { mcpServers: { [TECH.mcpKey.written]: { command: 'node', args: ['/opt/superglass/cli/bin.js', 'mcp'] } } }
    const said = `An entry under the key ${TECH.mcpKey.read.slice(1).join(' or ')} is this same server and works as it is: add no second one.`
    expect(localNotes('/opt/superglass', entry).split('\n').slice(-6)).toEqual(['  }', '}', '```', '', said, ''])
  })

  it('LOCAL.md of the installer gives its three examples as it always did, the first of which starts no server', () => {
    const examples = /```bash\n([\s\S]*?)\n```/.exec(localNotes('/opt/superglass', { mcpServers: {} }))?.[1].split('\n')
    expect(examples).toEqual(['node "/opt/superglass/cli/bin.js" status', 'node "/opt/superglass/cli/bin.js" serve --background', 'node "/opt/superglass/cli/bin.js" catalogue --search database'])
  })

  it('LOCAL.md of a running app sends every example to that app, and starts no second server', () => {
    const address = 'http://127.0.0.1:5861'
    const served = localNotes('/opt/superglass', { mcpServers: {} }, address)
    expect(exampleLines(served)).toEqual([`node "/opt/superglass/cli/bin.js" status --server ${address}`, `node "/opt/superglass/cli/bin.js" catalogue --search database --server ${address}`])
    // But for its first line, its examples and the sentence under them it is the installer's text.
    const rest = (text: string): string => text.replace(/^(Handed out|Written by).*$/m, '').replace(/```bash\n[\s\S]*?\n```\n\n.*$/m, '')
    expect(rest(served)).toBe(rest(localNotes('/opt/superglass', { mcpServers: {} })))
  })

  it('LOCAL.md of an app that a command finds by itself gives its examples with no address, and names --server for another app alone', () => {
    const address = 'http://127.0.0.1:4317'
    const found = localNotes('/opt/superglass', { mcpServers: {} }, address, true)
    expect(exampleLines(found)).toEqual(['node "/opt/superglass/cli/bin.js" status', 'node "/opt/superglass/cli/bin.js" catalogue --search database'])
    expect(underExamples(found)).toBe(`An app at another address, or one that an agent session started, takes \`--server <its address>\` on each command, or \`${SERVER}=<its address>\` where the commands get their environment.`)
    expect(found).not.toContain(`--server ${address}`)
  })

  it('LOCAL.md of an app that takes its address on every command names the variable that does the same, and never says that the app is found by itself', () => {
    const address = 'http://127.0.0.1:5861'
    const served = localNotes('/opt/superglass', { mcpServers: {} }, address)
    expect(underExamples(served)).toBe(`\`${SERVER}=${address}\`, set where the commands get their environment, does the same as \`--server\`; in a shell that forgets a variable between two commands, keep \`--server\`.`)
    expect(served).not.toContain('by itself')
  })

  it('LOCAL.md of the installer says where a command finds an app: with no address the one a person started on the usual port, another by --server or the variable', () => {
    const said = `A command with no address finds the app that a person started on the usual port; an app at another address, or one that an agent session started, takes \`--server <its address>\` on each command, or \`${SERVER}=<its address>\` where the commands get their environment.`
    expect(underExamples(localNotes('/opt/superglass', { mcpServers: {} }))).toBe(said)
  })

  it('installs into an empty folder, refuses to copy the skill onto itself, and says when the skill is missing', async () => {
    const empty = path.join(root, 'empty', TECH.skill.written)
    await mkdir(empty, { recursive: true })
    expect((await installSkill(skillDir(), empty, false)).replaced).toBe(false)
    await expect(installSkill(skillDir(), skillDir(), true)).rejects.toMatchObject({ exit: EXIT.refused })
    await expect(installSkill(path.join(root, 'no-such'), path.join(root, 'x', TECH.skill.written), false)).rejects.toMatchObject({ exit: EXIT.unavailable })
  })
})

describe('skillThere: what stands of the skill in the folder an agent keeps it in', () => {
  const source = skillDir()
  const earlierName = TECH.skill.read.find((name) => name !== TECH.skill.written)
  let places = 0

  /** The folder that the skill is written to, in a skills folder of the row's own that holds nothing. */
  async function place(): Promise<string> {
    const skills = path.join(root, `there-${places++}`, 'skills')
    await mkdir(skills, { recursive: true })
    return path.join(skills, TECH.skill.written)
  }

  it('says missing where the folder is not there and where it holds nothing', async () => {
    const dir = await place()
    expect(await skillThere(source, dir)).toEqual({ is: 'missing' })
    await mkdir(dir)
    expect(await skillThere(source, dir)).toEqual({ is: 'missing' })
  })

  it('says current after an installation: LOCAL.md and a file of the person beside the skill are not held against anything', async () => {
    const dir = await place()
    await installSkill(source, dir, false, 'notes of this machine')
    await writeFile(path.join(dir, 'my-notes.md'), 'mine')
    expect(await skillThere(source, dir)).toEqual({ is: 'current' })
  })

  it('says changed where a file of the skill differs, in its bytes at the same size too, and where one is missing', async () => {
    const longer = await place()
    await installSkill(source, longer, false)
    await appendFile(path.join(longer, 'reference.md'), '\nA line of my own.')
    expect(await skillThere(source, longer)).toEqual({ is: 'changed' })

    const sameSize = await place()
    await installSkill(source, sameSize, false)
    const head = await readFile(path.join(sameSize, 'SKILL.md'), 'utf8')
    await writeFile(path.join(sameSize, 'SKILL.md'), `${head.slice(0, -2)}!\n`)
    expect((await readFile(path.join(sameSize, 'SKILL.md'))).length).toBe((await readFile(path.join(source, 'SKILL.md'))).length)
    expect(await skillThere(source, sameSize)).toEqual({ is: 'changed' })

    const without = await place()
    await installSkill(source, without, false)
    await rename(path.join(without, 'reference.md'), path.join(path.dirname(without), 'moved-away.md'))
    expect(await skillThere(source, without)).toEqual({ is: 'changed' })
  })

  it('says earlier, with that folder, where the skill lies under a name it had before beside a folder that holds nothing; beside the skill of this version such a copy changes nothing', async () => {
    expect(earlierName).toBeDefined()
    const dir = await place()
    const copy = path.join(path.dirname(dir), earlierName ?? '')
    await installSkill(source, copy, false)
    expect(await skillThere(source, dir)).toEqual({ is: 'earlier', copy })

    const whole = await place()
    await installSkill(source, whole, false)
    await installSkill(source, path.join(path.dirname(whole), earlierName ?? ''), false)
    expect(await skillThere(source, whole)).toEqual({ is: 'current' })
  })

  it('says other of a folder that holds something else, and of a file that stands where the folder would', async () => {
    const dir = await place()
    await mkdir(dir)
    await writeFile(path.join(dir, 'README.md'), 'not a skill')
    expect(await skillThere(source, dir)).toEqual({ is: 'other' })
    const file = await place()
    await writeFile(file, 'a file')
    expect(await skillThere(source, file)).toEqual({ is: 'other' })
  })

  it('follows no link: a link at the folder, at SKILL.md, at a file of the skill, at a folder inside it and at a copy under an earlier name is other', async () => {
    const installed = await place()
    await installSkill(source, installed, false)

    const linked = await place()
    await symlink(installed, linked)
    expect(await skillThere(source, linked)).toEqual({ is: 'other' })

    for (const name of ['SKILL.md', 'reference.md', 'examples']) {
      const dir = await place()
      await installSkill(source, dir, false)
      await rename(path.join(dir, name), path.join(path.dirname(dir), `kept-${name}`))
      await symlink(path.join(path.dirname(dir), `kept-${name}`), path.join(dir, name))
      expect(await skillThere(source, dir), name).toEqual({ is: 'other' })
    }

    const beside = await place()
    await symlink(installed, path.join(path.dirname(beside), earlierName ?? ''))
    expect(await skillThere(source, beside)).toEqual({ is: 'other' })
  })
})

/** A named pipe: a program that opens it waits until another one opens its other end. */
const pipeAt = (file: string): void => void execFileSync('mkfifo', [file])

/** Lets go of a program that waits at a named pipe to read it: a writer comes and leaves. False where nobody opened the pipe: nobody waits, and no writer gets in. */
function someoneWaitedAt(pipe: string): boolean {
  try {
    closeSync(openSync(pipe, constants.O_WRONLY | constants.O_NONBLOCK))
    return true
  } catch {
    return false
  }
}

/** What is answered, or `hangs` where no answer has come in time. */
const within = <T>(answer: Promise<T>): Promise<T | 'hangs'> => answerOr(answer, 'hangs')

describe('the look opens nothing but a plain file of at most 1 MiB', () => {
  const source = skillDir()
  const earlierName = TECH.skill.read.find((name) => name !== TECH.skill.written) ?? ''
  let places = 0

  /** A home of the row's own, and in it the folder where Claude Code keeps the skill: nothing is there yet. */
  async function home(): Promise<{ home: string; dir: string; outside: string }> {
    const own = path.join(root, `look-${places++}`)
    const skills = path.join(own, '.claude', 'skills')
    await mkdir(skills, { recursive: true })
    // A file of the person's elsewhere in the home whose head names the skill: read, it would count as the skill.
    const outside = path.join(own, 'outside.md')
    await writeFile(outside, `---\nname: ${earlierName}\ndescription: a file of my own\n---\n`)
    return { home: own, dir: path.join(skills, TECH.skill.written), outside }
  }

  /** What may stand where a SKILL.md is looked for and is no plain file of the folder's own: each lays it at `file`, and hands back the pipe that a reader would wait at. */
  const strange: [string, (file: string, outside: string) => Promise<string | undefined>][] = [
    ['a named pipe', async (file) => (pipeAt(file), file)],
    ['a link to a file outside', async (file, outside) => void (await symlink(outside, file))],
    ['a link to a named pipe outside', async (file, outside) => (pipeAt(`${outside}.pipe`), await symlink(`${outside}.pipe`, file), `${outside}.pipe`)],
  ]
  const tooLarge: (typeof strange)[number] = ['a file of 2 MiB', async (file) => void (await writeFile(file, `---\nname: ${earlierName}\n---\n${'x'.repeat(2 * 1024 * 1024)}`))]

  it.each(['SKILL.md', 'reference.md'])('a named pipe at %s of the skill is other, at once, and is not opened', async (name) => {
    const { dir } = await home()
    await installSkill(source, dir, false)
    await rename(path.join(dir, name), path.join(path.dirname(dir), `kept-${name}`))
    pipeAt(path.join(dir, name))
    const answer = await within(skillThere(source, dir))
    const waited = someoneWaitedAt(path.join(dir, name))
    expect(answer).toEqual({ is: 'other' })
    expect(waited).toBe(false)
  })

  it.each([...strange, tooLarge])('SKILL.md of a folder beside the skill under an earlier name is passed over where it is %s: the skill is missing, at once', async (_, lay) => {
    const { dir, outside } = await home()
    const beside = path.join(path.dirname(dir), earlierName)
    await mkdir(beside)
    const pipe = await lay(path.join(beside, 'SKILL.md'), outside)
    const answers = [await within(skillThere(source, dir)), await within(isArch3dSkill(beside))]
    const waited = pipe !== undefined && someoneWaitedAt(pipe)
    expect(answers).toEqual([{ is: 'missing' }, false])
    expect(waited).toBe(false)
  })

  it.each(strange)('the copy in the folder that was written for Codex before is not said where its SKILL.md is %s, at once', async (_, lay) => {
    const { home: own, outside } = await home()
    const before = path.join(own, '.codex', 'skills', TECH.skill.written)
    await mkdir(before, { recursive: true })
    const pipe = await lay(path.join(before, 'SKILL.md'), outside)
    const answer = await within(earlierPlaceSaid('codex', own))
    const waited = pipe !== undefined && someoneWaitedAt(pipe)
    expect(answer).toBeUndefined()
    expect(waited).toBe(false)
  })

  it.each(strange)('the installer takes a folder whose SKILL.md is %s for no skill: it stops at once and writes nothing', async (_, lay) => {
    const { dir, outside } = await home()
    await mkdir(dir)
    const pipe = await lay(path.join(dir, 'SKILL.md'), outside)
    const before = await readFile(outside, 'utf8')
    const said = await within(installSkill(source, dir, true, 'notes of this machine').then(() => 'installed', (error: Error) => error.message))
    const waited = pipe !== undefined && someoneWaitedAt(pipe)
    expect(said).toContain('is not a Superglass skill')
    expect(await readdir(dir)).toEqual(['SKILL.md'])
    expect(await readFile(outside, 'utf8')).toBe(before)
    expect(waited).toBe(false)
  })
})

describe('installSkill writes each file as a new file and renames it into its place', () => {
  const source = skillDir()
  let places = 0

  /** The skill installed in a folder of the row's own, and a file of the person outside it. */
  async function installed(): Promise<{ dir: string; outside: string }> {
    const own = path.join(root, `write-${places++}`)
    const dir = path.join(own, 'skills', TECH.skill.written)
    await installSkill(source, dir, false, 'the notes of an earlier installation')
    const outside = path.join(own, 'mine.txt')
    await writeFile(outside, 'a file of my own, outside the skill')
    return { dir, outside }
  }

  /** Where a row puts a file of the copy away, outside the skill. */
  const putAway = (dir: string): string => path.join(path.dirname(dir), 'put-away')

  /** The names in the folder that the installer made on its way and did not take away again. */
  const leftOver = async (dir: string): Promise<string[]> => (await readdir(dir, { recursive: true })).filter((name) => name.endsWith('.new'))

  it('a link at LOCAL.md is replaced by the notes as a file of the skill: the file that the link led to is unchanged', async () => {
    const { dir, outside } = await installed()
    await rename(path.join(dir, LOCAL_FILE), putAway(dir))
    await symlink(outside, path.join(dir, LOCAL_FILE))
    await installSkill(source, dir, true, 'the notes of this machine')
    expect(await readFile(outside, 'utf8')).toBe('a file of my own, outside the skill')
    expect((await lstat(path.join(dir, LOCAL_FILE))).isFile()).toBe(true)
    expect(await readFile(path.join(dir, LOCAL_FILE), 'utf8')).toBe('the notes of this machine')
    expect(await leftOver(dir)).toEqual([])
  })

  it('a file of the skill that shares its bytes with a file outside (a hard link) is replaced: the file outside is unchanged', async () => {
    const { dir, outside } = await installed()
    await rename(path.join(dir, 'reference.md'), putAway(dir))
    await link(outside, path.join(dir, 'reference.md'))
    await installSkill(source, dir, true)
    expect(await readFile(outside, 'utf8')).toBe('a file of my own, outside the skill')
    expect((await lstat(outside)).nlink).toBe(1)
    expect(await readFile(path.join(dir, 'reference.md'), 'utf8')).toBe(await readFile(path.join(source, 'reference.md'), 'utf8'))
    expect(await leftOver(dir)).toEqual([])
  })

  it.each([LOCAL_FILE, 'reference.md'])('a named pipe at %s is replaced by the file, at once: nothing waits at the pipe', async (name) => {
    const { dir } = await installed()
    await rename(path.join(dir, name), putAway(dir))
    pipeAt(path.join(dir, name))
    const answer = await within(installSkill(source, dir, true, 'the notes of this machine').then(() => 'installed'))
    const now = await lstat(path.join(dir, name))
    // A writer that waits at the pipe is let go: a reader comes and leaves.
    if (now.isFIFO()) closeSync(openSync(path.join(dir, name), constants.O_RDONLY | constants.O_NONBLOCK))
    expect(answer).toBe('installed')
    expect(now.isFile()).toBe(true)
    expect(await leftOver(dir)).toEqual([])
  })

  it('a file and a link of the person that are no file of the skill stay as they are', async () => {
    const { dir, outside } = await installed()
    await writeFile(path.join(dir, 'my-notes.md'), 'mine')
    await symlink(outside, path.join(dir, 'my-link.md'))
    await installSkill(source, dir, true, 'the notes of this machine')
    expect(await readFile(path.join(dir, 'my-notes.md'), 'utf8')).toBe('mine')
    expect(await readlink(path.join(dir, 'my-link.md'))).toBe(outside)
    expect(await readFile(outside, 'utf8')).toBe('a file of my own, outside the skill')
  })

  it('where a folder stands at the name of a file of the skill the installation stops there, and no file of its own making is left beside it', async () => {
    const { dir } = await installed()
    await rename(path.join(dir, 'reference.md'), putAway(dir))
    await mkdir(path.join(dir, 'reference.md'))
    await writeFile(path.join(dir, 'reference.md', 'kept.txt'), 'mine')
    await expect(installSkill(source, dir, true)).rejects.toThrow()
    expect(await readFile(path.join(dir, 'reference.md', 'kept.txt'), 'utf8')).toBe('mine')
    expect(await leftOver(dir)).toEqual([])
  })
})

describe('superglass skill', () => {
  async function arch3d(args: string[], home = path.join(root, 'home')): Promise<{ code: number; out: string; err: string }> {
    const out: string[] = []
    const err: string[] = []
    // A home of its own: the real one is never touched.
    const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home }
    const code = await run(args, io)
    return { code, out: out.join('\n'), err: err.join('\n') }
  }

  it('a link at SKILL.md of an installed skill leaves the folder alone: install stops with exit 4, with --force too, nothing in the folder changes, and the page of the command line says so', async () => {
    const home = path.join(root, 'home-with-a-link')
    const dir = path.join(home, '.claude', 'skills', TECH.skill.written)
    expect((await arch3d(['skill', 'install'], home)).code).toBe(EXIT.ok)
    // The person keeps SKILL.md elsewhere, true to this version, and a link to it in the folder.
    const kept = path.join(home, 'my-SKILL.md')
    await rename(path.join(dir, 'SKILL.md'), kept)
    await symlink(kept, path.join(dir, 'SKILL.md'))
    const names = (await readdir(dir)).sort()
    for (const args of [['skill', 'install'], ['skill', 'install', '--force']]) {
      const refused = await arch3d(args, home)
      expect(refused.code).toBe(EXIT.refused)
      expect(refused.code).toBe(4)
      expect(refused.out).toBe('')
      expect(refused.err).toContain(`${dir} exists and is not a Superglass skill`)
      expect(refused.err).toContain('so it is left alone. Nothing was written.')
    }
    expect(await readlink(path.join(dir, 'SKILL.md'))).toBe(kept)
    expect(await readFile(kept, 'utf8')).toBe(await readFile(path.join(skillDir(), 'SKILL.md'), 'utf8'))
    expect((await readdir(dir)).sort()).toEqual(names)
    expect((await readdir(dir, { recursive: true })).filter((name) => name.endsWith('.new'))).toEqual([])
    const page = (await readFile(path.join(packageRoot(), 'docs', 'cli.md'), 'utf8')).replace(/\s+/g, ' ')
    expect(page).toContain('Only `SKILL.md` is not replaced: a folder whose `SKILL.md` is a link is left alone, with `--force` too (exit 4), and `start` passes that agent over.')
  })

  it('path prints where the skill is', async () => {
    expect((await arch3d(['skill', 'path'])).out).toBe(skillDir())
  })

  it('install goes to ~/.claude/skills/superglass by default, and to the named harness or folder', async () => {
    const claude = await arch3d(['skill', 'install'])
    expect(claude.code).toBe(EXIT.ok)
    expect(claude.out).toContain(`Installed the Superglass skill for Claude Code in ${path.join(root, 'home', '.claude', 'skills', TECH.skill.written)}`)
    expect(claude.out).toContain('"mcpServers"')
    const installed = path.join(root, 'home', '.claude', 'skills', TECH.skill.written)
    expect((await listFiles(installed)).sort()).toEqual([LOCAL_FILE, ...(await listFiles(skillDir()))].sort())
    // The copy knows how to run the installation it came from.
    const local = await readFile(path.join(installed, LOCAL_FILE), 'utf8')
    expect(local).toContain(`node ${JSON.stringify(path.join(packageRoot(), 'cli', 'bin.js'))} status`)
    expect(local).toContain('"mcpServers"')

    const kiro = await arch3d(['skill', 'install', '--target', 'kiro', '--json'])
    expect(JSON.parse(kiro.out)).toMatchObject({ dir: path.join(root, 'home', '.kiro', 'skills', TECH.skill.written), target: 'kiro', replaced: false })
    expect((await arch3d(['skill', 'install', '--target', 'project/skills'])).out).toContain(path.join(root, 'project', 'skills', TECH.skill.written))

    const again = await arch3d(['skill', 'install'])
    expect(again.code).toBe(EXIT.refused)
    expect(again.err).toContain('already installed')
    expect((await arch3d(['skill', 'install', '--force'])).out).toContain('Updated the Superglass skill for Claude Code')
  })

  it('over a copy that was installed under the name before today’s, install stops with exit 4, names that folder and says what --force does; with --force one skill is left, under today’s name, with what a person added to it, and the line of the rename stands before the line of a new session; as JSON the answer names the folder that was renamed; a second --force renames nothing', async () => {
    const [today, before] = TECH.skill.read
    // A home in which nothing was installed under today's name.
    const home = path.join(root, 'home-of-yesterday')
    const note = 'What I ask of my agent beside the skill.\n'
    const yesterday = async (agent: string): Promise<{ copy: string; installed: string }> => {
      const copy = path.join(home, agent, 'skills', before)
      await mkdir(copy, { recursive: true })
      await writeFile(path.join(copy, 'SKILL.md'), `---\nname: ${before}\ndescription: the skill as it was installed before\n---\n`)
      await writeFile(path.join(copy, 'my-notes.md'), note)
      return { copy, installed: path.join(home, agent, 'skills', today) }
    }
    const claude = await yesterday('.claude')

    const refused = await arch3d(['skill', 'install'], home)
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain(`The Superglass skill is already installed in ${claude.copy}, under an earlier name. Nothing was written. Use --force to rename that folder to ${today} and overwrite the skill's files in it with this version: nothing is deleted.`)
    expect(await readdir(path.dirname(claude.copy))).toEqual([before])
    expect((await listFiles(claude.copy)).sort()).toEqual(['SKILL.md', 'my-notes.md'])

    const forced = await arch3d(['skill', 'install', '--force'], home)
    expect(forced.code).toBe(EXIT.ok)
    const lines = forced.out.split('\n')
    expect(lines[0]).toContain(`Updated the Superglass skill for Claude Code in ${claude.installed} (`)
    const renamed = lines.indexOf(`Renamed ${claude.copy} to ${today}. Nothing in it was deleted.`)
    expect(renamed).toBeGreaterThan(0)
    expect(lines[renamed + 1]).toBe('Start a new agent session for it to be picked up.')
    expect(await readdir(path.dirname(claude.copy))).toEqual([today])
    expect(await readFile(path.join(claude.installed, 'my-notes.md'), 'utf8')).toBe(note)
    expect(await readFile(path.join(claude.installed, 'SKILL.md'), 'utf8')).toBe(await readFile(path.join(skillDir(), 'SKILL.md'), 'utf8'))

    const kiro = await yesterday('.kiro')
    const asJson = ['skill', 'install', '--target', 'kiro', '--force', '--json']
    expect(JSON.parse((await arch3d(asJson, home)).out)).toMatchObject({ dir: kiro.installed, renamed: kiro.copy, replaced: true, target: 'kiro' })

    const again = JSON.parse((await arch3d(asJson, home)).out)
    expect(again).toMatchObject({ dir: kiro.installed, replaced: true })
    expect(again).not.toHaveProperty('renamed')
    expect((await arch3d(['skill', 'install', '--force'], home)).out).not.toContain('Renamed')
    expect(await readdir(path.dirname(kiro.copy))).toEqual([today])
  })

  it('the help of skill says that --force renames a copy under an earlier name first and deletes nothing', async () => {
    const help = (await arch3d(['skill', '--help'])).out.replace(/\s+/g, ' ')
    expect(help).toContain(
      "--force overwrite a Superglass skill that is already there. If it is in a folder with the skill's earlier name, that folder is renamed first; nothing in it is deleted. Without --force nothing is overwritten or renamed; a folder that is not a Superglass skill is never written into.",
    )
  })

  it('refuses anything else', async () => {
    expect((await arch3d(['skill', 'remove'])).code).toBe(EXIT.usage)
    expect((await arch3d(['skill'])).code).toBe(EXIT.usage)
    expect((await arch3d(['skill', 'path', '--force'])).code).toBe(EXIT.usage)
  })
})
