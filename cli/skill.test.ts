import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { packageRoot, skillDir } from './paths'
import { run } from './run'
import { installSkill, listFiles, LOCAL_FILE, localNotes, skillDestination } from './skill'
import { isArch3dSkill } from './skillFiles'

let root: string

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
    expect(to('codex')).toEqual({ dir: '/home/ada/.codex/skills/superglass', harness: 'codex' })
    expect(to('agents')).toEqual({ dir: '/home/ada/.agents/skills/superglass', harness: 'agents' })
  })

  it('takes a path as a skills folder, or as the skill folder itself', () => {
    expect(to('.claude/skills')).toEqual({ dir: '/work/.claude/skills/superglass', harness: null })
    expect(to('/opt/skills/')).toEqual({ dir: '/opt/skills/superglass', harness: null })
    expect(to('~/my-skills')).toEqual({ dir: '/home/ada/my-skills/superglass', harness: null })
    expect(to('/opt/skills/superglass')).toEqual({ dir: '/opt/skills/superglass', harness: null })
    expect(() => to(' ')).toThrow(/--target is empty/)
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

  it('LOCAL.md says who wrote it: the installer, or the running app with its address for every command', () => {
    expect(localNotes('/opt/superglass', { mcpServers: {} })).toContain('Written by `superglass skill install`. Superglass is installed in `/opt/superglass`.')
    const served = localNotes('/opt/superglass', { mcpServers: {} }, 'http://127.0.0.1:5861')
    expect(served).toContain('Handed out by the Superglass app that runs at http://127.0.0.1:5861: put `--server http://127.0.0.1:5861` on every command. Superglass is installed in `/opt/superglass`.')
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
    const examples = /```bash\n([\s\S]*?)\n```/.exec(served)?.[1].split('\n')
    expect(examples).toEqual([`node "/opt/superglass/cli/bin.js" status --server ${address}`, `node "/opt/superglass/cli/bin.js" catalogue --search database --server ${address}`])
    // But for its first line and its examples it is the installer's text.
    const rest = (text: string): string => text.replace(/^(Handed out|Written by).*$/m, '').replace(/```bash\n[\s\S]*?\n```/, '')
    expect(rest(served)).toBe(rest(localNotes('/opt/superglass', { mcpServers: {} })))
  })

  it('installs into an empty folder, refuses to copy the skill onto itself, and says when the skill is missing', async () => {
    const empty = path.join(root, 'empty', TECH.skill.written)
    await mkdir(empty, { recursive: true })
    expect((await installSkill(skillDir(), empty, false)).replaced).toBe(false)
    await expect(installSkill(skillDir(), skillDir(), true)).rejects.toMatchObject({ exit: EXIT.refused })
    await expect(installSkill(path.join(root, 'no-such'), path.join(root, 'x', TECH.skill.written), false)).rejects.toMatchObject({ exit: EXIT.unavailable })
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
