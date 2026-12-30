import { describe, expect, it } from 'vitest'
import { NAME, NPM_PACKAGE, TECH } from '../../src/name.mjs'
import { portAgain, startAgain, stopLine } from '../host/words'
import type { Plan } from './plan'
import { planLines, whyNot } from './planSaid'
import type { SaidWhere } from './planSaid'

/** The lines of a plan, from plans that are written out here: nothing is looked at and nothing is asked. */

const REGISTRY = 'https://registry.npmjs.org'
const ROOT = `/opt/prefix/lib/node_modules/${NPM_PACKAGE}`
const ARGS = (prefix: string): string[] => ['install', `${NPM_PACKAGE}@0.4.0`, '--global', '--prefix', prefix, '--registry', REGISTRY, '--ignore-scripts', '--no-audit', '--no-fund', '--no-update-notifier']

const GLOBAL: Plan = {
  package: NPM_PACKAGE,
  from: '0.3.0',
  to: '0.4.0',
  installed: 'global',
  root: ROOT,
  does: 'install',
  because: null,
  npm: { node: '/opt/node/bin/node', cli: '/opt/node/lib/node_modules/npm/bin/npm-cli.js', prefix: '/opt/prefix', registry: REGISTRY, args: ARGS('/opt/prefix'), folder: null },
  mayWrite: true,
  cannotWrite: null,
  workspace: null,
  stage: '/home/someone/kept/update',
  skills: [],
  app: null,
}

/** The folder of the skill in a made-up home, for a folder of agents. */
const skillOf = (agents: string): string => `/home/someone/.${agents}/skills/${TECH.skill.written}`

const HERE: SaidWhere = { windows: false, env: {}, dir: undefined, server: 'http://127.0.0.1:4317' }
const LINE = `/opt/node/bin/node /opt/node/lib/node_modules/npm/bin/npm-cli.js install '${NPM_PACKAGE}@0.4.0' --global --prefix /opt/prefix --registry ${REGISTRY} --ignore-scripts --no-audit --no-fund --no-update-notifier`

describe('the lines of a plan for a global copy', () => {
  it('say how the copy was installed, the npm command whole on a line of its own, what an update writes and where a release would be tried', () => {
    expect(planLines(GLOBAL, HERE)).toEqual([
      `This copy: 0.3.0, installed as global (npm installed it for every folder), in ${ROOT}`,
      'The npm command that updates it to 0.4.0:',
      LINE,
      `An update writes ${ROOT}: you may write there.`,
      'A newer release would first be tried in /home/someone/kept/update: a dry run does not make that folder.',
    ])
  })

  it('name one package in the npm command, the one under which the app is published, and never the bare command', () => {
    const words = LINE.split(' ')
    expect(words.filter((word) => word.includes(NAME.command))).toEqual([`'${NPM_PACKAGE}@0.4.0'`])
    expect(words[2]).toBe('install')
  })

  it('write each word of the npm command as a shell takes it: in marks where it holds a blank or a quote', () => {
    const blank = { ...GLOBAL, npm: { ...GLOBAL.npm, node: "/opt/it's node/bin/node", prefix: '/opt/my prefix', args: ARGS('/opt/my prefix') } }
    expect(planLines(blank, HERE)[2]).toBe(LINE.replace('/opt/node/bin/node', "'/opt/it'\\''s node/bin/node'").replace('--prefix /opt/prefix', "--prefix '/opt/my prefix'"))
  })

  /** Folders of Windows, with marks that its terminals read: a blank, a dollar command, a variable between percent signs, an ampersand and a backquote. */
  const WINDOWS_PREFIXES = ['C:\\npm', 'C:\\Users\\ada lee\\AppData\\Roaming\\npm', 'C:\\Users\\$(calc)\\npm', 'C:\\Users\\%USERNAME% x\\npm', 'C:\\Users\\a&calc\\npm', 'C:\\Users\\a`b\\npm']

  it.each(WINDOWS_PREFIXES)('write no line to copy on Windows, which is handed here as a value: the program and each argument stand on a line of their own, as they are, under a sentence that says so (%s)', (prefix) => {
    const node = 'C:\\Program Files\\nodejs\\node.exe'
    const cli = 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js'
    const plan = { ...GLOBAL, npm: { ...GLOBAL.npm, node, cli, prefix, args: ARGS(prefix) } }
    const lines = planLines(plan, { ...HERE, windows: true })
    expect(lines.slice(1, 15)).toEqual([
      'The npm command that updates it to 0.4.0 is the program and the arguments below, each on a line of its own. It is not written as one line to copy: such a line was not tried on a Windows computer.',
      ...[node, cli, ...ARGS(prefix)].map((word) => `  ${word}`),
    ])
    expect(lines).toHaveLength(17)
    expect(lines[15]).toBe(`An update writes ${ROOT}: you may write there.`)
    // No line holds two words of the command, and no word stands between marks of a shell.
    expect(lines.filter((line) => / (install|--global|--prefix|--registry) /.test(line))).toEqual([])
    expect(lines.slice(2, 15).filter((line) => /^ {2}["']|["']$/.test(line))).toEqual([])
  })

  it('write a backslash of a path outside the marks, behind a backslash of its own, and a path with a tilde in marks', () => {
    const one = String.fromCodePoint(0x5c)
    const ends = { ...GLOBAL, npm: { ...GLOBAL.npm, prefix: `/opt/prefix${one}`, args: ARGS(`/opt/prefix${one}`) } }
    expect(planLines(ends, HERE)[2]).toBe(LINE.replace('--prefix /opt/prefix', `--prefix '/opt/prefix'${one}${one}`))
    const inside = { ...GLOBAL, npm: { ...GLOBAL.npm, node: `/opt/no${one}de/bin/node`, prefix: '/opt/~prefix', args: ARGS('/opt/~prefix') } }
    expect(planLines(inside, HERE)[2]).toBe(LINE.replace('/opt/node/bin/node', `'/opt/no'${one}${one}'de/bin/node'`).replace('--prefix /opt/prefix', "--prefix '/opt/~prefix'"))
  })

  /** A line break, a tab, a carriage return, an escape, a control of the second set, a blank of no width and a mark that turns the order of a line. */
  const UNTYPED = [0x0a, 0x09, 0x0d, 0x1b, 0x9b, 0x200b, 0x202e].map((point) => String.fromCodePoint(point))

  it.each(UNTYPED.map((mark) => [`U+${(mark.codePointAt(0) ?? 0).toString(16).padStart(4, '0')}`, mark]))('write no npm command where a path holds %s: one sentence says that it cannot be typed safely, and the mark is in no line', (_, mark) => {
    const paths = { node: `/opt/no${mark}de/bin/node`, cli: `/opt/no${mark}de/lib/node_modules/npm/bin/npm-cli.js`, prefix: `/opt/pre${mark}fix` }
    const plans: Plan[] = [
      { ...GLOBAL, npm: { ...GLOBAL.npm, prefix: paths.prefix, args: ARGS(paths.prefix) } },
      { ...GLOBAL, npm: { ...GLOBAL.npm, node: paths.node } },
      { ...GLOBAL, npm: { ...GLOBAL.npm, cli: paths.cli } },
      { ...GLOBAL, does: 'nothing', because: 'unsayable', npm: { ...GLOBAL.npm, ...paths, args: ARGS(paths.prefix) } },
    ]
    for (const plan of plans) {
      const lines = planLines(plan, HERE)
      expect(lines).toHaveLength(4)
      expect(lines[1]).toMatch(/^No npm command is written here: the path ".*" holds a mark that cannot be typed safely\.$/)
      expect(lines[1]).toContain(String.fromCodePoint(0x5c))
      const said = lines.join('\n')
      expect(said).not.toContain('The npm command that updates it')
      expect(said).not.toContain('npm-cli.js install')
      expect(said).not.toMatch(/<the |--prefix|--registry/)
      expect(lines.filter((line) => line.includes(mark))).toEqual([])
    }
  })

  it('say which folder may not be written, and in no line the word sudo', () => {
    const scope = ROOT.slice(0, ROOT.lastIndexOf('/'))
    const shut = planLines({ ...GLOBAL, does: 'line', because: 'not-writable', mayWrite: false, cannotWrite: scope }, HERE)
    expect(shut[3]).toBe(`An update writes ${ROOT}: you may not write ${scope}.`)
    const own = planLines({ ...GLOBAL, does: 'line', because: 'not-writable', mayWrite: false, cannotWrite: ROOT }, HERE)
    expect(own[3]).toBe(`An update writes ${ROOT}: you may not write there.`)
    expect([...shut, ...own].join('\n')).not.toMatch(/sudo/i)
  })

  it('say no npm command where no newer version is out, and say why where no npm stands beside Node', () => {
    const none = planLines({ ...GLOBAL, to: null, does: 'nothing', because: 'no-version', npm: { ...GLOBAL.npm, args: null } }, HERE)
    expect(none).toHaveLength(3)
    expect(none.join('\n')).not.toContain('npm-cli.js')
    const noNpm = planLines({ ...GLOBAL, does: 'line', because: 'no-npm', npm: { ...GLOBAL.npm, cli: null, args: null } }, HERE)
    expect(noNpm[1]).toBe('npm was not found beside /opt/node/bin/node: the exact command cannot be said.')
    expect(noNpm).toHaveLength(4)
  })

  it('say of a skill folder that holds this version’s own copy that an update would write it again, of a changed one that it is left, and nothing of the others', () => {
    const skills: Plan['skills'] = [
      { agents: ['claude'], dir: skillOf('claude'), there: 'current', writes: true },
      { agents: ['codex', 'agents'], dir: skillOf('agents'), there: 'changed', writes: false },
      { agents: ['kiro'], dir: skillOf('kiro'), there: 'missing', writes: false },
    ]
    expect(planLines({ ...GLOBAL, skills }, HERE).slice(5)).toEqual([
      `The skill in ${skillOf('claude')} is this version's, unchanged: an update would write it again if the skill changed.`,
      `The skill in ${skillOf('agents')} differs from the one of this version: an update would leave it as it is.`,
    ])
    for (const there of ['missing', 'earlier', 'other'] as const) expect(planLines({ ...GLOBAL, skills: [{ ...skills[2], there }] }, HERE)).toHaveLength(5)
  })

  it('say that nothing was installed in no line of their own, and in no line that something was', () => {
    expect(planLines({ ...GLOBAL, app: { url: 'http://127.0.0.1:4317', pid: 77, startedBy: null } }, HERE).join('\n')).not.toMatch(/\b(was|is|been) (installed|updated)\b|\binstalling\b/)
  })
})

describe('the lines of a plan about the app that runs', () => {
  const last = (app: Plan['app'], where: SaidWhere = HERE): string[] => planLines({ ...GLOBAL, app }, where).slice(5)

  it('give the two commands to type before and after an update, as stop and start say them, for an app at the usual port and at another', () => {
    const usual = 'http://127.0.0.1:4317'
    expect(last({ url: usual, pid: 77, startedBy: null })).toEqual([`An app of this copy runs at ${usual} (process 77). Before an update, stop it: ${stopLine(usual, {})}`, `After it, start it again: ${startAgain(undefined, false)}`])
    const other = 'http://127.0.0.1:5000'
    const said = last({ url: other, pid: 78, startedBy: null }, { ...HERE, dir: '/work/my diagrams', server: other })
    expect(said).toEqual([`An app of this copy runs at ${other} (process 78). Before an update, stop it: ${stopLine(other, {})}`, `After it, start it again: ${startAgain('/work/my diagrams', false)}${portAgain(other, {})}`])
    expect(said[0]).toMatch(/ stop --server http:\/\/127\.0\.0\.1:5000$/)
    expect(said[1]).toMatch(/ start --dir '\/work\/my diagrams' --port 5000$/)
  })

  it('say that your folder belongs where YOUR-FOLDER stands, for a folder that cannot stand in a line to copy', () => {
    const other = 'http://127.0.0.1:5000'
    const said = last({ url: other, pid: 78, startedBy: null }, { ...HERE, dir: '/work/my\tdiagrams', server: other })
    expect(said).toEqual([`An app of this copy runs at ${other} (process 78). Before an update, stop it: ${stopLine(other, {})}`, `After it, start it again, with your folder in the place of YOUR-FOLDER: ${startAgain(undefined, false)} --dir YOUR-FOLDER --port 5000`])
  })

  it('give no command where stop would not stop the app from here: an address that stop refuses, and an app that says no process', () => {
    expect(last({ url: 'http://127.0.0.2:4317', pid: 77, startedBy: null })).toEqual(['An app of this copy runs at http://127.0.0.2:4317 (process 77). Stop it where it was started before an update, and start it again after it.'])
    expect(last({ url: 'http://127.0.0.1:4317', pid: null, startedBy: null })).toEqual(['An app of this copy runs at http://127.0.0.1:4317. Stop it where it was started before an update, and start it again after it.'])
  })

  it('name no command for an app that a program started for its own use', () => {
    expect(last({ url: 'http://127.0.0.1:4317', pid: 77, startedBy: 'mcp' })).toEqual(['An app of this copy runs at http://127.0.0.1:4317 (process 77). A program started it for its own use: it stops with that program.'])
  })

  it('say that an address of another computer was not looked at, and nothing of an app where none runs here', () => {
    expect(last(null, { ...HERE, server: 'https://diagrams.example' })).toEqual(['https://diagrams.example is on another computer: no app was looked for there.'])
    expect(last(null)).toEqual([])
  })
})

describe('the lines of a plan for every other copy', () => {
  it.each([
    ['source', 'it is the repository'],
    ['npx', 'npx fetched it for one run'],
    ['release', 'it was unpacked from a release archive'],
    ['other', 'how it was installed is not known'],
  ] as const)('say how a copy that is %s was installed and where, and nothing else', (installed, how) => {
    const plan: Plan = { ...GLOBAL, installed, root: '/work/copy', does: 'line', because: 'not-global', npm: { ...GLOBAL.npm, prefix: null, args: null }, mayWrite: null, app: { url: 'http://127.0.0.1:4317', pid: 77, startedBy: null } }
    expect(planLines(plan, HERE)).toEqual([`This copy: 0.3.0, installed as ${installed} (${how}), in /work/copy`])
  })
})

describe('the lines of a plan for a copy in a project', () => {
  const PROJECT = '/work/my project'
  const LOCAL: Plan = { ...GLOBAL, installed: 'local', root: `${PROJECT}/node_modules/${NPM_PACKAGE}`, npm: { ...GLOBAL.npm, prefix: null, folder: PROJECT, args: ['install', `${NPM_PACKAGE}@0.4.0`, '--prefix', PROJECT] } }

  it('say the npm command, and that an update writes the packages of the project, its package.json and its lock file', () => {
    expect(planLines(LOCAL, HERE)).toEqual([
      `This copy: 0.3.0, installed as local (npm installed it into one project), in ${LOCAL.root}`,
      'The npm command that updates it to 0.4.0:',
      `/opt/node/bin/node /opt/node/lib/node_modules/npm/bin/npm-cli.js install '${NPM_PACKAGE}@0.4.0' --prefix '${PROJECT}'`,
      `An update writes the packages of ${PROJECT}, its package.json and its lock file: you may write there.`,
      'npm also removes from its node_modules every package that its package.json does not ask for, such as one that you linked or copied there.',
      'A newer release would first be tried in /home/someone/kept/update: a dry run does not make that folder.',
    ])
  })

  it('say why the app does not install it, and give no npm command where another tool keeps the project', () => {
    const lines = (because: Plan['because']): string[] => planLines({ ...LOCAL, does: 'line', because }, HERE)
    expect(lines('uncommitted')[5]).toBe(`The app does not install it: package.json or the lock file in ${PROJECT} has changes that are not committed, and an update writes both.`)
    expect(lines('git-silent')[5]).toMatch(/^The app does not install it: .* nobody could say whether .* git did not answer, or the settings of the repository name a filter/)
    expect(lines('root')[5]).toBe('The app does not install it: This command runs as root, and the app installs nothing as root.')
    expect(lines('other-tool')[2]).toBe(`The app does not install it: Another tool than npm keeps the packages of ${PROJECT}: update the app there with that tool.`)
    expect(lines('other-tool').join('\n')).not.toContain('npm-cli.js')
  })

  it('say of a member of a workspace the folder that keeps it and the line to type in the project, and no npm command', () => {
    const lines = planLines({ ...LOCAL, does: 'line', because: 'workspace', npm: { ...LOCAL.npm, args: null }, workspace: { root: '/work', has: 'the file pnpm-workspace.yaml', line: `pnpm add ${NPM_PACKAGE}@0.4.0` } }, HERE)
    expect(lines.slice(2, 4)).toEqual([`The app does not install it: /work, above ${PROJECT}, has the file pnpm-workspace.yaml. The two may share their packages, so the app does not install it there.`, `To update it, run this in ${PROJECT}: pnpm add ${NPM_PACKAGE}@0.4.0`])
    expect(lines.join('\n')).not.toContain('npm-cli.js')
  })

  it('have a sentence for every reason, and none where the app installs it or no version is newer', () => {
    const said = (['not-global', 'other-tool', 'workspace', 'unsayable', 'root', 'no-npm', 'not-writable', 'uncommitted', 'git-silent'] as const).map((because) => whyNot({ ...LOCAL, because, workspace: { root: '/work', has: 'the file yarn.lock', line: 'a line' } }))
    expect(said.every((sentence) => sentence !== null && sentence.endsWith('.'))).toBe(true)
    expect(new Set(said).size).toBe(9)
    expect([whyNot(LOCAL), whyNot({ ...LOCAL, because: 'no-version' })]).toEqual([null, null])
  })
})
