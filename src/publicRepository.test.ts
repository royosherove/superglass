import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BLOCK_CONTRACT, VIEWER_BASE, VIEWER_FILE } from './embed/block/blockAddress.mjs'
import { NOTICES_FILE } from './embed/build/viewerNotices.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')

interface Package {
  version: string
  author: string
  homepage: string
  repository: { url: string }
  bugs: { url: string }
  scripts: Record<string, string>
  files: string[]
}
const PACKAGE = JSON.parse(read('package.json')) as Package

interface AnimationForm {
  FILM: { file: string; width: number; height: number; most: { seconds: number; bytes: number } }
}
// The form of the README's animation is its script's (scripts/record-readme-film.mjs): a script and no module of
// the app, so it is read here as the script reads it: by its path.
const { FILM } = (await import(/* @vite-ignore */ new URL('../scripts/lib/readme-film-form.mjs', import.meta.url).href)) as AnimationForm

/** The kinds of picture that the README shows, each by the bytes that its file begins with, and the most bytes that it may have. */
const KINDS = [
  { begins: '\x89PNG\r\n\x1a\n', most: 200_000 },
  { begins: 'GIF89a', most: FILM.most.bytes },
]

/** What a GIF file says of itself, block by block: its size, how long its frames stand in all, and whether it begins anew for ever. */
function animationIn(bytes: Buffer): { width: number; height: number; seconds: number; forEver: boolean } {
  /** The bytes of a colour table, by the flags that say whether one follows and how long it is. */
  const table = (flags: number) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0)
  /** The place after a chain of sub-blocks, each led by its length, the last one empty. */
  const after = (chain: number): number => (bytes.readUInt8(chain) === 0 ? chain + 1 : after(chain + bytes.readUInt8(chain) + 1))
  let hundredths = 0
  let forEver = false
  let at = 13 + table(bytes.readUInt8(10))
  while (bytes.readUInt8(at) !== 0x3b) {
    if (bytes.readUInt8(at) === 0x21) {
      if (bytes.readUInt8(at + 1) === 0xf9) hundredths += bytes.readUInt16LE(at + 4)
      if (bytes.toString('latin1', at + 3, at + 14) === 'NETSCAPE2.0') forEver = bytes.readUInt16LE(at + 16) === 0
      at = after(at + 2)
    } else at = after(at + 11 + table(bytes.readUInt8(at + 9)))
  }
  return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8), seconds: hundredths / 100, forEver }
}

describe('where the repository lives', () => {
  // One address, written in two files: whoever turns it in one of them is told here to turn the other.
  const address = PACKAGE.repository.url.replace(/^git\+/, '').replace(/\.git$/, '')

  it('is one address in package.json: the repository, its home page and where a fault is reported', () => {
    expect(address).toMatch(/^https:\/\/[a-z0-9.-]+\/[\w.-]+\/[\w.-]+$/)
    expect(PACKAGE.homepage).toBe(`${address}#readme`)
    expect(PACKAGE.bugs.url).toBe(`${address}/issues`)
  })

  it('is the address that the first lines of the README clone, into the folder they then go into', () => {
    expect(read('README.md')).toContain(`\ngit clone ${address}.git\ncd ${address.split('/').at(-1)}\nnpm install\n`)
  })

  it('is the address that the README gives for the packs of extra shapes, with -extra-shapes after it', () => {
    const given = (page: string) => read(page).match(/https?:\/\/[^\s()[\]`<>"']*extra-shapes[^\s()[\]`<>"']*/g) ?? []
    for (const page of ['README.md']) {
      // As `git clone` takes it, an address may end with .git; the full stop of a sentence is not part of it.
      const written = new Set(given(page).map((url) => url.replace(/[.,;:]+$/, '').replace(/\.git$/, '')))
      expect([...written], page).toEqual([`${address}-extra-shapes`])
    }
  })

  it('names as its author the holder of the licence, and no mailbox', () => {
    const holders = read('LICENSE').split('\n').filter((line) => line.startsWith('Copyright'))
    expect(holders).toEqual([expect.stringMatching(/^Copyright \(c\) [0-9]{4} /)])
    expect(holders[0].endsWith(` ${PACKAGE.author}`)).toBe(true)
    expect(PACKAGE.author).not.toContain('@')
  })
})

describe('the README in a release', () => {
  const pictures = [...read('README.md').matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map(([, path]) => path)

  it('finds the picture it shows and the page of what each version brought: a release carries both', () => {
    expect(pictures.length).toBeGreaterThan(0)
    expect(PACKAGE.files).toEqual(expect.arrayContaining([...pictures, 'docs/changelog.md']))
  })

  it('shows only pictures that are in the repository: a still one is a PNG file of at most 200 kB, an animation is a GIF file of at most 4 MB', () => {
    // What is wrong with a picture, in words a failure shows; nothing where it is as it should be.
    const wrongWith = (path: string): string | null => {
      const file = join(ROOT, path)
      if (!existsSync(file)) return `${path} is not there`
      const bytes = readFileSync(file)
      const kind = KINDS.find(({ begins }) => bytes.subarray(0, begins.length).toString('latin1') === begins)
      if (!kind) return `${path} is neither a PNG nor a GIF file`
      return bytes.length > kind.most ? `${path} has ${bytes.length} bytes` : null
    }
    expect(pictures.map(wrongWith).filter(Boolean)).toEqual([])
  })

  it('shows an animation at its head: 880 px wide, at most 30 seconds long, and it begins anew by itself', () => {
    expect(pictures[0]).toBe(FILM.file)
    const { seconds, ...form } = animationIn(readFileSync(join(ROOT, FILM.file)))
    expect(form).toEqual({ width: FILM.width, height: FILM.height, forEver: true })
    expect(seconds).toBeGreaterThan(0)
    expect(seconds).toBeLessThanOrEqual(FILM.most.seconds)
  })
})

describe('the length of the README', () => {
  it('is at most 130 lines: a part that makes it longer goes to a page of docs/, and one line links it', () => {
    expect(read('README.md').trimEnd().split('\n').length).toBeLessThanOrEqual(130)
  })
})

/** The lines of a workflow, or of one job of it, as the rows below read them, and the values that those lines give a key. */
function linesOf(text: string) {
  // Each line without its indent and without the dash of a list's row: `uses: …`, `run: …`.
  const lines = text.split('\n').map((line) => line.trim().replace(/^- /, ''))
  const valuesOf = (key: string) => lines.filter((line) => line.startsWith(`${key}: `)).map((line) => line.slice(key.length + 2))
  return { lines, valuesOf }
}

/** A workflow as the rows below read it: its text, its lines, and the values that its lines give a key. */
function workflowAt(path: string) {
  const workflow = read(path)
  return { workflow, ...linesOf(workflow) }
}

/** One job of a workflow: what stands under the line that names it, up to the line that names the next job or to the end of the file. */
function jobOf({ workflow }: ReturnType<typeof workflowAt>, id: string) {
  const [, underItsName = ''] = workflow.split(`\n  ${id}:\n`)
  return linesOf(underItsName.split(/\n {2}\S/)[0])
}

/** How a workflow names an action: by a whole commit id, with the release beside it. */
const BY_COMMIT_ID = /^[\w.-]+\/[\w.-]+@[0-9a-f]{40} # v[0-9]+\.[0-9]+\.[0-9]+$/

/**
 * The rules that a workflow that runs tests keeps, whatever starts it: the two below. The workflow that publishes a
 * release (release.yml) is not held by them: to publish it is given a secret and more than the leave to read.
 */
function keepsTheRulesOfATestRun({ workflow, lines, valuesOf }: ReturnType<typeof workflowAt>) {
  const jobs = valuesOf('runs-on').length

  it('runs each of its jobs in a public repository alone, and with a bound of time', () => {
    expect(jobs).toBeGreaterThan(0)
    expect(valuesOf('if').filter((when) => when === '${{ !github.event.repository.private }}')).toHaveLength(jobs)
    // A step may have a bound of its own beside the bound of its job: that one stands four spaces in.
    expect(workflow.match(/^ {4}timeout-minutes: \d+$/gm)).toHaveLength(jobs)
  })

  it('may read the repository and no more: no other permission, no secret, no cache', () => {
    expect(workflow).toContain('\npermissions:\n  contents: read\n\n')
    expect(lines.filter((line) => line.startsWith('permissions:'))).toHaveLength(1)
    expect(workflow).not.toContain('secrets.')
    expect(lines.filter((line) => line.startsWith('cache:') || line.includes('actions/cache'))).toEqual([])
  })

  it('runs only what the repository holds: `npm ci`, a script of package.json or a file of scripts/', () => {
    const commands = valuesOf('run')
    const own = (command: string) => {
      const [program, first, second] = command.split(' ')
      if (program === 'npm') return first === 'ci' || (first === 'run' ? second : first) in PACKAGE.scripts
      return program === 'node' && first.startsWith('scripts/') && existsSync(join(ROOT, first))
    }
    expect(commands.length).toBeGreaterThan(0)
    expect(commands.filter((command) => !own(command))).toEqual([])
  })

  it('names each action it uses by a whole commit id, with the release beside it', () => {
    const actions = valuesOf('uses')
    expect(actions.length).toBeGreaterThan(0)
    expect(actions.filter((action) => !BY_COMMIT_ID.test(action))).toEqual([])
  })
}

describe('the workflow that checks a pull request', () => {
  const check = workflowAt('.github/workflows/check.yml')

  it('runs for a pull request, for every commit that reaches main, and when it is started by hand', () => {
    expect(check.workflow).toContain('\non:\n  pull_request:\n  push:\n    branches: [main]\n  workflow_dispatch:\n')
  })

  keepsTheRulesOfATestRun(check)

  it('runs the smoke list of the browser tests as a job of its own: on the Node.js version of the other jobs, and no job waits for another', () => {
    expect(jobOf(check, 'smoke').valuesOf('runs-on')).toHaveLength(1)
    expect(new Set(check.valuesOf('node-version')).size).toBe(1)
    expect(check.lines.filter((line) => line.startsWith('needs:'))).toEqual([])
  })
})

describe('the workflow that runs the smoke list of the browser tests', () => {
  const smoke = workflowAt('.github/workflows/browser-smoke.yml')

  it('runs when it is started by hand, and for nothing else', () => {
    expect(smoke.workflow).toContain('\non:\n  workflow_dispatch:\n\npermissions:\n')
  })

  keepsTheRulesOfATestRun(smoke)

  it('installs the browser, alone where its system packages cannot be had, then runs the cases of the list two at a time, and tries a case that fails once more', () => {
    expect(smoke.valuesOf('run')).toEqual(['npm ci', 'npm run e2e:install', 'npm run e2e:browser', 'npm run e2e:smoke -- --workers=2 --retries=1'])
  })

  it('runs the steps that the check of a pull request runs for the smoke list', () => {
    expect(jobOf(workflowAt('.github/workflows/check.yml'), 'smoke').valuesOf('run')).toEqual(smoke.valuesOf('run'))
  })

  it('runs on the Node.js version that a pull request is checked on', () => {
    // One version, written in two files: whoever turns it in one of them is told here to turn the other.
    expect(smoke.valuesOf('node-version')).toEqual(workflowAt('.github/workflows/check.yml').valuesOf('NODE'))
  })

  it('has the job that the check of a pull request has: the same lines, but for how each file says the Node.js version', () => {
    // One job, written in two files: whoever turns a line of it in one of them is told here to turn the other.
    /** What a job does, line by line: no comment, and not the Node.js version, which a start of the check by hand may choose. */
    const does = ({ lines }: ReturnType<typeof jobOf>) => lines.filter((line) => line !== '' && !/^(#|node-version: )/.test(line))
    expect(does(jobOf(workflowAt('.github/workflows/check.yml'), 'smoke'))).toEqual(does(jobOf(smoke, 'smoke')))
  })
})

describe('the workflow that lays the viewer of embedded diagrams on the site of the repository', () => {
  const pages = workflowAt('.github/workflows/pages.yml')
  const build = jobOf(pages, 'build')
  const deploy = jobOf(pages, 'deploy')
  /** Whether the site may be deployed, as the job that builds says it after its refusals. */
  const MAY = "needs.build.outputs.deploy == 'true'"
  /** The shell of the step that lays the site, without its comments: from the name of the step to the name of the next. */
  const lays = build.lines.slice(build.lines.findIndex((line) => line.startsWith('name: Lay the site')), build.lines.findIndex((line) => line.startsWith('name: Upload the site'))).filter((line) => !line.startsWith('#'))
  /** The shell of the step that says whether the run may deploy, without its comments and empty lines: from the name of the step to the install. */
  const may = build.lines.slice(build.lines.findIndex((line) => line.startsWith('name: Refuse what must not be deployed')), build.lines.indexOf('run: npm ci --ignore-scripts')).filter((line) => line !== '' && !line.startsWith('#'))
  /** Where that step turns to what only a deploying run is asked, and the two lines that say what the run may do. */
  const WHERE_IT_DEPLOYS = 'if [ "$DEPLOY" = true ]; then'
  const SAYS_THAT_IT_MAY = 'echo "deploy=true" >> "$GITHUB_OUTPUT"'
  const SAYS_THAT_IT_MAY_NOT = 'echo "deploy=false" >> "$GITHUB_OUTPUT"'
  /** The two questions of that step that only a deploying run is asked: whether it was started on one of the two refs, and whether main holds its commit. */
  const ON_NEITHER_REF = 'if ! on_main && ! on_the_tag; then'
  const NOT_ON_MAIN = 'if ! git merge-base --is-ancestor "$GITHUB_SHA" FETCH_HEAD; then'
  /** How a step stops, and the first question of that step: whether the checkout is the commit of the run. */
  const STOPS = 'stop() { echo "::error::$1"; exit 1; }'
  const THE_CHECKOUT_IS_THE_COMMIT = '[ "$(git rev-parse HEAD)" = "$GITHUB_SHA" ] || stop "The checkout is at $(git rev-parse HEAD), not at the commit $GITHUB_SHA of this run."'
  /** Whether a line of that step is one of the two questions about the ref: `on_main() { … }`, `on_the_tag() { … }`. */
  const asksForTheRef = (line: string) => ['on_main() { ', 'on_the_tag() { '].some((question) => line.startsWith(question))
  /** How that step reads main, and the question that it asks of what the fetch brought: whether it is the branch of that name. */
  const FETCHES_MAIN = 'git fetch --quiet origin refs/heads/main'
  const WHAT_WAS_FETCHED = 'fetched=$(cut -f 3 "$(git rev-parse --git-path FETCH_HEAD)")'
  const NOT_THE_BRANCH_MAIN = `[ "\${fetched%% of *}" = "branch 'main'" ]`
  /** What a run says of the ref that it was started on, as the runner hands it to the step. */
  interface Started {
    GITHUB_REF: string
    GITHUB_REF_TYPE: string
    GITHUB_REF_NAME: string
  }
  const startedOn = (type: 'branch' | 'tag', name: string): Started => ({ GITHUB_REF: `refs/${type === 'tag' ? 'tags' : 'heads'}/${name}`, GITHUB_REF_TYPE: type, GITHUB_REF_NAME: name })
  /**
   * Whether a run is on a ref, as the step asks it: by the line of the step that begins with the name,
   * `name() { … }`, whose tests `[ "$VARIABLE" = word ]` are joined by `&&`. A line of another form holds for no run.
   */
  function isOn(name: string, run: Started): boolean {
    const [, tests = ''] = may.find((line) => line.startsWith(`${name}() { `))?.match(/\{ (.*); \}$/) ?? []
    return tests.split(' && ').every((test) => {
      const [, variable, word = ''] = test.match(/^\[ "\$(\w+)" = "?([^"\s]+)"? \]$/) ?? []
      return variable !== undefined && run[variable as keyof Started] === word.replace('$version', PACKAGE.version)
    })
  }
  /** Whether the step lets a deploying run go on: it refuses a run that is on neither ref. */
  const goesOn = (run: Started): boolean => isOn('on_main', run) || isOn('on_the_tag', run)
  /** How the step that lays the site lists the entries of a folder that it refuses: each name as the log may show it. */
  const LISTS_THE_ENTRIES = "find site -mindepth 1 -print0 | shown | tr '\\0' '\\n' | LC_ALL=C sort"
  /** How a step turns a name into what the log may show, and how it reads the ref that the run was started on: through that. */
  const SHOWN = "shown() { LC_ALL=C tr -c 'A-Za-z0-9._/\\0-' '?'; }"
  const THE_REF_SHOWN = 'ref=$(printf %s "$GITHUB_REF" | shown)'
  /** How that step walks the files of the site that are not its own line: each by its own name. */
  const EACH_BUILT_FILE = 'for file in "$FOLDER/$VIEWER" "$FOLDER/$NOTICES"; do'

  it('is started by hand, and as a dry run by a pull request that changes it: no push, no tag and no clock starts it', () => {
    const [, starts = ''] = pages.workflow.split('\non:\n')
    expect(starts.split('\n\n')[0].split('\n').filter((line) => /^ {2}\S/.test(line))).toEqual(['  pull_request:', '  workflow_dispatch:'])
    expect(pages.workflow).toContain('\n  pull_request:\n    paths:\n      - .github/workflows/pages.yml\n  workflow_dispatch:\n')
  })

  it('is a dry run when it is started by hand, unless the box is cleared', () => {
    expect(pages.workflow).toContain('\n    inputs:\n      dry_run:\n')
    expect(pages.valuesOf('type')).toEqual(['boolean'])
    expect(pages.valuesOf('default')).toEqual(['true'])
    expect(pages.valuesOf('DEPLOY')).toEqual(["${{ github.event_name == 'workflow_dispatch' && !inputs.dry_run }}"])
  })

  it('runs each of its two jobs in a public repository alone, and with a bound of time', () => {
    expect(pages.valuesOf('runs-on')).toHaveLength(2)
    expect(build.valuesOf('if')[0]).toBe('${{ !github.event.repository.private }}')
    expect(deploy.valuesOf('if')).toEqual([`\${{ !github.event.repository.private && ${MAY} }}`])
    expect([build, deploy].map((job) => job.valuesOf('timeout-minutes').length)).toEqual([1, 1])
  })

  it('may read the repository and no more where it builds; where it deploys it may write to the site and sign the deployment, and no more', () => {
    expect(pages.workflow).toContain('\npermissions:\n  contents: read\n\n')
    expect(build.lines.filter((line) => line.startsWith('permissions:'))).toEqual([])
    const given = deploy.lines.indexOf('permissions:')
    expect(deploy.lines.slice(given, given + 4)).toEqual(['permissions:', 'pages: write', 'id-token: write', 'steps:'])
    expect(pages.lines.filter((line) => line.startsWith('permissions:'))).toHaveLength(2)
    expect(pages.lines.filter((line) => /: write(-all)?$/.test(line))).toEqual(['pages: write', 'id-token: write'])
  })

  it('takes no secret and no token, keeps no cache, and leaves no credentials in the checkout', () => {
    expect(pages.workflow).not.toMatch(/secrets\.|github\.token|GITHUB_TOKEN/)
    expect(pages.lines.filter((line) => /^(cache|token|password):/.test(line) || line.includes('actions/cache'))).toEqual([])
    expect(pages.valuesOf('persist-credentials')).toEqual(['false'])
    expect(pages.valuesOf('package-manager-cache')).toEqual(['false'])
  })

  it('checks out and builds in one job; the job that deploys is handed the built site and runs nothing of the repository', () => {
    expect(deploy.valuesOf('needs')).toEqual(['build'])
    expect(deploy.valuesOf('run')).toEqual([])
    expect(deploy.valuesOf('uses')).toHaveLength(1)
    expect(deploy.valuesOf('uses')[0].startsWith('actions/deploy-pages@')).toBe(true)
  })

  it('names four actions and no fifth, each by a whole commit id with the release beside it; the two that the check of a pull request names, by its very ids', () => {
    const check = workflowAt('.github/workflows/check.yml').valuesOf('uses')
    const actions = pages.valuesOf('uses')
    const nameOf = (action: string) => action.split('@')[0]
    expect(actions.filter((action) => !BY_COMMIT_ID.test(action))).toEqual([])
    expect(actions.map(nameOf)).toEqual(['actions/checkout', 'actions/setup-node', 'actions/upload-pages-artifact', 'actions/deploy-pages'])
    const checked = actions.filter((action) => check.some((named) => nameOf(named) === nameOf(action)))
    expect(checked.map(nameOf)).toEqual(['actions/checkout', 'actions/setup-node'])
    expect(checked.filter((action) => !check.includes(action))).toEqual([])
  })

  it('builds on the Node.js version that a pull request is checked on, by the lock file, and runs no script of a package as it installs', () => {
    expect(pages.valuesOf('NODE')).toEqual(workflowAt('.github/workflows/check.yml').valuesOf('NODE'))
    expect(pages.valuesOf('node-version')).toEqual(['${{ env.NODE }}'])
    // What a step runs in one line; a step of several lines is the workflow's own shell, held by the rows below.
    expect(pages.valuesOf('run').filter((command) => command !== '|')).toEqual(['npm ci --ignore-scripts', 'npm run build:viewer', 'npm run test:pasted'])
    expect(PACKAGE.scripts['build:viewer']).toBeDefined()
  })

  it('reads the blocks that were pasted before by one script, after the build and before the site is laid, in a dry run too', () => {
    expect(PACKAGE.scripts['test:pasted']).toBe('vitest run src/embed/block/pastedBlocksKept.test.ts')
    expect(existsSync(join(ROOT, 'src/embed/block/pastedBlocksKept.test.ts'))).toBe(true)
    const built = build.lines.indexOf('run: npm run build:viewer')
    const laid = build.lines.findIndex((line) => line.startsWith('name: Lay the site'))
    // Nothing but a comment stands between the three: the step is asked of every run.
    expect(build.lines.slice(built, laid).filter((line) => !line.startsWith('#'))).toEqual(['run: npm run build:viewer', 'run: npm run test:pasted'])
  })

  it('refuses to deploy from anything but the branch main and the tag of the version of package.json, and from a commit that main does not hold, before it says that it may', () => {
    const refusals = [ON_NEITHER_REF, FETCHES_MAIN, NOT_THE_BRANCH_MAIN, NOT_ON_MAIN]
    expect(may).toContain(`version=$(node -p "require('./package.json').version")`)
    const places = [WHERE_IT_DEPLOYS, ...refusals, SAYS_THAT_IT_MAY].map((asked) => may.findIndex((line) => line.startsWith(asked)))
    expect(places.every((place) => place > 0)).toBe(true)
    expect(places).toEqual(places.toSorted((a, b) => a - b))
    expect(pages.valuesOf('fetch-depth')).toEqual(['0'])
    expect(build.valuesOf('deploy')).toEqual(['${{ steps.may.outputs.deploy }}'])
  })

  it.each([
    ['the branch main', startedOn('branch', 'main')],
    ['the tag of the version of package.json', startedOn('tag', `v${PACKAGE.version}`)],
  ])('lets a run go on that was started on %s', (_what, run) => {
    expect(goesOn(run)).toBe(true)
  })

  it.each([
    ['a branch of another name', startedOn('branch', 'mainline')],
    ['a branch whose name ends as main does', startedOn('branch', 'next/main')],
    ['a tag spelled main', startedOn('tag', 'main')],
    ['the tag of another version', startedOn('tag', 'v0.0.1')],
    ['a branch spelled as the tag of the version', startedOn('branch', `v${PACKAGE.version}`)],
    ['the ref of a pull request', { GITHUB_REF: 'refs/pull/7/merge', GITHUB_REF_TYPE: 'branch', GITHUB_REF_NAME: '7/merge' }],
  ])('refuses a run that was started on %s', (_what, run) => {
    expect(goesOn(run)).toBe(false)
  })

  it('refuses in one sentence that names both refs and says the whole ref that the run was started on, as the log may show a name', () => {
    expect(may[may.indexOf(ON_NEITHER_REF) + 1]).toBe('stop "The viewer is deployed from the branch main or from the tag v$version, not from $ref: start the workflow on one of the two."')
  })

  it('reads the ref through one function, of one text in each of its two steps: but for that, the two questions alone read the ref or its name', () => {
    expect([may, lays].map((step) => step.filter((line) => line.startsWith('shown()')))).toEqual([[SHOWN], [SHOWN]])
    expect(pages.lines.filter((line) => /GITHUB_REF(_NAME)?\b/.test(line) && !asksForTheRef(line))).toEqual([THE_REF_SHOWN, THE_REF_SHOWN])
  })

  it('is said by the page of the command line as it is: a start by hand is a dry run unless its box is cleared, and the environment of the repository decides what may publish', () => {
    const page = read('docs/cli.md').replace(/\s+/g, ' ')
    expect(pages.valuesOf('default')).toEqual(['true'])
    expect(page).toContain('A start by hand is a dry run unless its box is cleared: it builds and checks the viewer and publishes nothing.')
    expect(page).toContain('The `github-pages` environment of the repository decides which branches and tags may publish.')
    expect(page).not.toContain('a dry run comes first')
  })

  it('says at its head who decides which refs may deploy: the environment of the repository, and the file itself', () => {
    const head = pages.workflow.split('\nname: ')[0].split('\n').map((line) => line.replace(/^# ?/, '')).join(' ')
    expect(head).toContain('The environment `github-pages` of the repository decides which refs may deploy: this file itself refuses all but the branch main and the tag of the release.')
  })

  it('reads main as the branch, by its whole name, and fetches nothing else', () => {
    expect(may.filter((line) => line.includes('git fetch'))).toEqual([FETCHES_MAIN])
  })

  it('stops unless what it fetched is the branch main itself: where a repository has no such branch, a branch or a tag whose name ends so is not taken for it', () => {
    const fetches = may.indexOf(FETCHES_MAIN)
    expect(may.slice(fetches + 1, fetches + 3)).toEqual([WHAT_WAS_FETCHED, `${NOT_THE_BRANCH_MAIN} || stop "The repository has no branch main: the viewer is deployed from a commit of that branch."`])
    // What the fetch brought is read by these two lines and by the question after them, and no line writes it but the fetch.
    expect(may.filter((line) => /FETCH_HEAD|fetched/.test(line))).toEqual([...may.slice(fetches + 1, fetches + 3), NOT_ON_MAIN])
  })

  it('stops where the checkout is not the commit of the run, in a dry run too, and says both commits', () => {
    const asks = may.indexOf(THE_CHECKOUT_IS_THE_COMMIT)
    expect(asks).toBeGreaterThan(may.indexOf(STOPS))
    expect(asks).toBeLessThan(may.indexOf(WHERE_IT_DEPLOYS))
  })

  it('says that the run may deploy by the word itself, after the refusals, and that it may not wherever they were not asked', () => {
    expect(may.filter((line) => line.includes('GITHUB_OUTPUT'))).toEqual([SAYS_THAT_IT_MAY, SAYS_THAT_IT_MAY_NOT])
    const says = may.indexOf(SAYS_THAT_IT_MAY)
    expect(may.slice(says, says + 4)).toEqual([SAYS_THAT_IT_MAY, 'else', SAYS_THAT_IT_MAY_NOT, 'fi'])
    // What the start handed in is read once, where the step asks for the word, and written nowhere.
    expect(may.filter((line) => line.includes('$DEPLOY'))).toEqual([WHERE_IT_DEPLOYS])
  })

  it('defines each function of the step that refuses once, and names the two questions about the ref where they are defined and where they are asked, and nowhere else', () => {
    expect(may.filter((line) => /^(function\b|\w+\s*\(\))/.test(line)).map((line) => line.split('(')[0])).toEqual(['stop', 'on_main', 'on_the_tag', 'shown'])
    expect(may.filter((line) => /\bon_(main|the_tag)\b/.test(line) && !asksForTheRef(line))).toEqual([ON_NEITHER_REF])
  })

  it('sets nothing that the runner or the start hands it: every name of the runner stands behind a dollar, in both steps, and the version and the word of the start are each set once', () => {
    expect([...may, ...lays].filter((line) => /(?<!\$)GITHUB_/.test(line))).toEqual([])
    const setsOrNames = (name: string) => may.filter((line) => new RegExp(`(?<!\\$)\\b${name}\\b`).test(line))
    expect(setsOrNames('version')).toEqual([`version=$(node -p "require('./package.json').version")`])
    expect(setsOrNames('DEPLOY')).toEqual([`DEPLOY: ${pages.valuesOf('DEPLOY')[0]}`])
  })

  it('says that the run may deploy by one way alone: the step is these lines in this order, and no sentence of a refusal runs a command but the one that reads the checkout', () => {
    /** A line of the step without what other rows hold of it: the sentence of a refusal, and the tests of a question about the ref. */
    const inShort = (line: string) => (asksForTheRef(line) ? line.split('(')[0] : line.replace(/stop ".*"$/, 'stop'))
    expect(may.slice(may.indexOf('run: |') + 1).map(inShort)).toEqual([
      `version=$(node -p "require('./package.json').version")`,
      STOPS,
      'on_main',
      'on_the_tag',
      SHOWN,
      THE_REF_SHOWN,
      inShort(THE_CHECKOUT_IS_THE_COMMIT),
      WHERE_IT_DEPLOYS,
      ON_NEITHER_REF,
      'stop',
      'fi',
      FETCHES_MAIN,
      WHAT_WAS_FETCHED,
      `${NOT_THE_BRANCH_MAIN} || stop`,
      NOT_ON_MAIN,
      'stop',
      'fi',
      SAYS_THAT_IT_MAY,
      'else',
      SAYS_THAT_IT_MAY_NOT,
      'fi',
    ])
    expect(may.filter((line) => /stop ".*(\$\(|`)/.test(line))).toEqual([THE_CHECKOUT_IS_THE_COMMIT])
  })

  it('stops the step at each of its seven refusals, with an error', () => {
    expect([may, lays].map((step) => step.filter((line) => line.startsWith('stop()')))).toEqual([[STOPS], [STOPS]])
    /** What asks for each stop of a step: the question in front of it on its line, or the line above it. */
    const asked = (step: string[]) => step.flatMap((line, at) => (line.startsWith('stop "') ? [step[at - 1]] : line.includes(' || stop "') ? [line.split(' || stop "')[0]] : []))
    expect(asked(may)).toEqual(['[ "$(git rev-parse HEAD)" = "$GITHUB_SHA" ]', ON_NEITHER_REF, NOT_THE_BRANCH_MAIN, NOT_ON_MAIN])
    expect(asked(lays)).toEqual(['[ -d "site/$FOLDER" ] && [ ! -L "site/$FOLDER" ]', 'plain "site/$file"', LISTS_THE_ENTRIES])
    expect(lays[lays.indexOf(LISTS_THE_ENTRIES) - 1]).toBe('if [ "$entries" -ne 4 ]; then')
  })

  it('ends at the first step that fails: no step goes on after a failure, and none runs whatever came before it', () => {
    expect(pages.workflow).not.toMatch(/continue-on-error|always\(\)|failure\(\)|cancelled\(\)/)
  })

  it('runs every step of its own shell in bash, named once for the file: no step names a shell, a folder, a ref or a repository of its own', () => {
    expect(pages.workflow).toContain('\ndefaults:\n  run:\n    shell: bash\n\n')
    expect(['shell', 'working-directory', 'ref', 'repository'].flatMap((key) => pages.valuesOf(key))).toEqual(['bash'])
  })

  it('runs one deployment at a time and lets it end: the next one waits', () => {
    expect(pages.workflow).toContain("\nconcurrency:\n  group: pages-${{ github.event_name == 'pull_request' && github.ref || 'site' }}\n  cancel-in-progress: false\n")
  })

  it('deploys in the environment github-pages, which the job that deploys names and no other job', () => {
    expect(deploy.valuesOf('environment')).toEqual(['github-pages'])
    expect(pages.valuesOf('environment')).toHaveLength(1)
  })

  it('uploads the folder that it laid and checked, and no other', () => {
    expect(pages.valuesOf('path')).toEqual(['site'])
    expect(build.lines[build.lines.indexOf('path: site') - 2].startsWith('uses: actions/upload-pages-artifact@')).toBe(true)
  })

  it('uploads the site only where it may deploy: a dry run and a pull request leave nothing behind', () => {
    const upload = build.lines.findIndex((line) => line.startsWith('uses: actions/upload-pages-artifact@'))
    expect(upload).toBeGreaterThan(0)
    expect(build.lines[upload - 1]).toBe("if: ${{ steps.may.outputs.deploy == 'true' }}")
  })

  it('lays the viewer under the folder and the name that the script line of a block names, and one line at the root of the site', () => {
    // One folder and one name, written in two files: whoever turns them in the module of the address is told here to turn the workflow.
    expect(pages.valuesOf('FOLDER')).toEqual([BLOCK_CONTRACT])
    expect(pages.valuesOf('VIEWER')).toEqual([VIEWER_FILE])
    expect(lays).toContain('cp -R "dist/$FOLDER" "site/$FOLDER"')
    expect(pages.workflow).toContain('> site/index.html\n')
  })

  it('lays the site in a folder that it makes itself: it stops where one stands already', () => {
    expect(lays.filter((line) => line.includes('mkdir'))).toEqual(['mkdir site'])
  })

  it('writes the whole ref and the name of the repository as the log may show a name, into the line at the root and into the summary, and reads neither anywhere else', () => {
    expect(lays).toContain(SHOWN)
    expect(lays.filter((line) => /GITHUB_(REF|REPOSITORY)/.test(line))).toEqual([THE_REF_SHOWN, 'repository=$(printf %s "$GITHUB_REPOSITORY" | shown)'])
    expect(lays).toContain('"$repository" "$repository" "$FOLDER/$VIEWER" "$ref" "$GITHUB_SHA" > site/index.html')
  })

  it('says the ref and the commit that it was built at, and calls neither a release: the ref may be the branch', () => {
    expect(lays.filter((line) => /release/i.test(line))).toEqual([])
  })

  it('lays the notices file beside the viewer, under the name that the build gives it', () => {
    expect(pages.valuesOf('NOTICES')).toEqual([NOTICES_FILE])
  })

  it('names the files of the site one by one and counts every entry: no star, no pattern of names and no fourth name', () => {
    expect(lays.filter((line) => line.includes('*'))).toEqual([])
    const named = lays.flatMap((line) => line.match(/site\/[^\s"]+/g) ?? [])
    expect([...new Set(named)].toSorted()).toEqual(['site/$FOLDER', 'site/$file', 'site/index.html'])
    // Once to ask for each, once to say what was laid.
    expect(lays.filter((line) => line.startsWith('for '))).toEqual([EACH_BUILT_FILE, EACH_BUILT_FILE])
    // The line at the root, the folder and the two files in it: a fifth entry, whatever its name, is refused.
    expect(lays).toContain("entries=$(find site -mindepth 1 -print0 | tr -dc '\\0' | wc -c)")
    expect(lays).toContain('if [ "$entries" -ne 4 ]; then')
  })

  it('asks that the viewer and the notices file each be a plain file with bytes in it, and no link', () => {
    expect(lays).toContain('plain() { [ -f "$1" ] && [ ! -L "$1" ] && [ -s "$1" ]; }')
    const asks = lays.indexOf(EACH_BUILT_FILE)
    expect(lays.slice(asks, asks + 3)).toEqual([EACH_BUILT_FILE, 'plain "site/$file" || stop "$file is not a plain file with bytes in it."', 'done'])
  })

  it('prints what it laid and writes it into the summary of the run: the ref as code, the commit, the three names, and the bytes and the sha256 of the viewer and of the notices file', () => {
    const says = lays.lastIndexOf(EACH_BUILT_FILE)
    expect(says).toBeGreaterThan(lays.indexOf('if [ "$entries" -ne 4 ]; then'))
    expect(lays.slice(says - 3, says + 4)).toEqual([
      "printf 'Laid at `%s` from the commit %s:\\n' \"$ref\" \"$GITHUB_SHA\"",
      'echo',
      'echo "- index.html"',
      EACH_BUILT_FILE,
      'echo "- $file: $(wc -c < "site/$file") bytes, sha256 $(sha256sum < "site/$file" | cut -d \' \' -f 1)"',
      'done',
      '} | tee -a "$GITHUB_STEP_SUMMARY"',
    ])
  })

  it('names no address: the site answers where the repository is served, and the one line reads the repository from the run', () => {
    expect(pages.workflow).not.toMatch(/:\/\/|www\.|\.(io|dev|com|org)\b/)
    expect(pages.workflow).not.toContain(new URL(VIEWER_BASE).host)
  })
})

describe('the smoke list of the browser tests', () => {
  /** How a case says that it is of the list: by the tag in its own declaration, after its title. */
  const DECLARES = /^\s*test\((['`]).*\1, \{ tag: '@smoke' \}, async \(/
  const files = (readdirSync(join(ROOT, 'e2e'), { recursive: true }) as string[]).filter((file) => file.endsWith('.ts')).sort()
  const named = files.flatMap((file) => read(`e2e/${file}`).split('\n').filter((line) => line.includes('@smoke')).map((line) => ({ file, line })))

  it('is installed for by one script of package.json and run by another', () => {
    expect(PACKAGE.scripts['e2e:install']).toBe('playwright install --with-deps chromium')
    expect(PACKAGE.scripts['e2e:browser']).toBe('playwright install chromium')
    expect(PACKAGE.scripts['e2e:smoke']).toBe('playwright test --grep @smoke')
  })

  it('names a case by the tag in the declaration of that case, and in no other way', () => {
    expect(named.filter(({ line }) => !DECLARES.test(line))).toEqual([])
  })

  it('has as many declarations in each file as this table says: a case joins or leaves the list here too', () => {
    const counted: Record<string, number> = {}
    for (const { file } of named) counted[file] = (counted[file] ?? 0) + 1
    expect(counted).toEqual({
      'agent-connect.spec.ts': 1,
      'connect-anywhere.spec.ts': 2,
      'doc-tabs.spec.ts': 1,
      'editing.spec.ts': 1,
      'explain-card.spec.ts': 2,
      'explain-rich.spec.ts': 1,
      'factory.spec.ts': 4,
      'find-item.spec.ts': 4,
      'flow-dialogs.spec.ts': 2,
      'inside-links.spec.ts': 2,
      'layer-delete-key.spec.ts': 1,
      'lean-lines.spec.ts': 5,
      'lean-pressed.spec.ts': 1,
      'lean-room.spec.ts': 3,
      'lean-switch.spec.ts': 5,
      'lean-voice.spec.ts': 1,
      'legend-record.spec.ts': 1,
      'list-connects.spec.ts': 1,
      'phases-view.spec.ts': 2,
      'phases.spec.ts': 2,
      'recent-list.spec.ts': 1,
      'shape-options.spec.ts': 1,
      'side-panel.spec.ts': 1,
      'smoke.spec.ts': 1,
      'story-build.spec.ts': 1,
      'teams.spec.ts': 2,
      'themes-artwork.spec.ts': 1,
      'top-bar.spec.ts': 1,
      'views-layers.spec.ts': 1,
    })
  })
})
