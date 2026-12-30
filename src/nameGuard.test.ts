import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, type TestContext } from 'vitest'
import { COMMANDS } from '../cli/run'
import { anchorsOf, besideWord, byHandFailures, commandWords, commentsOf, copyFailures, handTurns, idleAllowed, KEPT_WORD, linksToHeadings, listsOf, nameFailures, namesLeft, placeLine, placesOf, putTogetherIn, recounted, spellingTurns, totals, walkNames, writerTurns, type NamesWalked } from '../scripts/name-guard.mjs'
import { isHistory, PUBLISHED_ELSEWHERE, type NotWalked } from '../scripts/public-guard.mjs'
import { EARLIER, NAME, NPM_PACKAGE, nameForms, TECH, techForms } from './name.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const GUARD = join(ROOT, 'scripts', 'name-guard.mjs')

/** The comments that the reader finds in a text, as their own words. */
const comments = (text: string, elements = false) => commentsOf(text, { elements }).comments.map(([start, end]) => text.slice(start, end))

describe('the reader that tells a comment from code', () => {
  it.each<[what: string, text: string, found: string[]]>([
    ['a line comment', 'const a = 1 // one\nconst b = 2', ['// one']],
    ['a block comment over two lines', '/* one\n two */ const a = 1', ['/* one\n two */']],
    ['`//` inside a string in single quotes', "const a = 'http://x' // real", ['// real']],
    ['a string in double quotes that holds `/*` and its own quotation mark', 'const a = "say \\"/* no */\\"" /* yes */', ['/* yes */']],
    ['a string that its line ends', "const a = 'no end\nconst b = 1 // real", ['// real']],
    ['a template that holds `//`', 'const a = `http://x` // real', ['// real']],
    ['a comment inside the hole of a template', 'const a = `one ${two /* in the hole */} three // not this`', ['/* in the hole */']],
    ['a template inside the hole of a template', 'const a = `one ${`two ${three} // not this`} // nor this` // real', ['// real']],
    ['a hole that holds braces of its own', 'const a = `${{ b: 1 }.b} // not this` // real', ['// real']],
    ['a pattern that holds a quotation mark', 'const a = /"/.test(b) // real', ['// real']],
    ['a pattern that holds two slashes', 'const a = /https?:\\/\\//.test(b) // real', ['// real']],
    ['a pattern with a slash in a class, after `return`', "return /[/]'/g // real", ['// real']],
    ['a slash that divides', 'const a = b / 2 // half "of" b', ['// half "of" b']],
    ['two slashes that divide, after a bracket and a name', "const a = (b + c[0]) / d / e // it's real", ["// it's real"]],
    ['the first line of a script', '#!/usr/bin/env node\n// real\n', ['// real']],
  ])('%s', (_what, text, found) => {
    expect(comments(text)).toEqual(found)
  })

  it.each<[what: string, text: string, found: string[]]>([
    ['the text of an element', "const a = <p>it's at http://x // not this</p> // real", ['// real']],
    ['a comment in the hole of an element', 'const a = <p>{/* yes */}text</p>', ['/* yes */']],
    ['an attribute that holds `//`', "const a = <a href=\"http://x\" title='//'>x</a> // real", ['// real']],
    ['an element inside an element, and one that closes itself', "const a = <ul><li>one's</li><br /></ul> // real", ['// real']],
    ['a fragment', "const a = <>it's</> // real", ['// real']],
    ['an element with type arguments after its name', "const a = <Tabs<View<'x'>> value={b} onPick={(c) => c} /> // it's real", ["// it's real"]],
    ['an element after an arrow, inside the hole of another', "const a = <ul>{list.map((b) => <li key={b}>{b}'s</li>)}</ul> // real", ['// real']],
    ['the type parameters of a function', "const a = <T,>(b: T) => b // real\nconst c = <T extends string>(b: T) => b // it's real", ['// real', "// it's real"]],
    ['a `<` that compares', "const a = b < c // real\nconst d = 'x'", ['// real']],
  ])('in a file with elements: %s', (_what, text, found) => {
    expect(comments(text, true)).toEqual(found)
  })

  it('reads a `<` as no element in a file without elements', () => {
    expect(comments("const a = <T>b // it's real")).toEqual(["// it's real"])
  })

  it('says where it lost its place: a text that ends inside a template, a comment or an element', () => {
    expect(['const a = `one', 'const a = 1 /* one', 'const a = <p>one'].map((text) => commentsOf(text, { elements: true }).open)).toEqual([true, true, true])
    expect(commentsOf('const a = `one` /* two */ + <p>three</p>', { elements: true }).open).toBe(false)
  })

  it('says where the first thing that never closed begins', () => {
    expect(['const a = `one', 'const a = 1 /* one', 'const a = <p>one', 'const a = `${b + `two'].map((text) => commentsOf(text, { elements: true }).openAt)).toEqual([10, 12, 10, 10])
    expect(commentsOf('const a = `one`', { elements: true }).openAt).toBeUndefined()
  })
})

/** The kind and the sort of copy of each place of a text that stands in a file of this path. */
const kinds = (path: string, text: string) => placesOf(path, text).map(({ kind, of }) => [kind, of])

describe('the kind of a place', () => {
  it('is the declaration in the two files that declare the name', () => {
    expect([kinds('src/name.mjs', `// ${NAME.display}`), kinds('src/name.d.mts', `'${NAME.command}'`)]).toEqual([[['the declaration', '']], [['the declaration', '']]])
  })

  it('is code that runs in a string, a template, a pattern and the text of an element of a source file, and a copy in its comments', () => {
    const text = [`// ${NAME.display}`, `const a = '${NAME.display}' /* ${NAME.display} */`, `const b = /${NAME.pattern.command}/`, `const c = <p>${NAME.display}</p>`].join('\n')
    expect(kinds('src/ui/part.tsx', text)).toEqual([
      ['a copy', 'a comment'],
      ['code that runs', ''],
      ['a copy', 'a comment'],
      ['code that runs', ''],
      ['code that runs', ''],
    ])
  })

  it.each(['src/ui/part.test.tsx', 'e2e/part.spec.ts', 'e2e/helpers.ts', 'src/ui/testing/part.ts', 'cli/host/testing.ts', 'src/commands/presentTestkit.ts', 'src/fromFile/fixtures/notes.txt', 'scripts/walk-factory.mjs', 'mcp/smoke.mjs'])(
    'is a copy, a test’s own, in %s',
    (path) => {
      expect(kinds(path, `const a = '${NAME.display}' // ${NAME.display}`)).toEqual([
        ['a copy', 'a test'],
        ['a copy', 'a test'],
      ])
    },
  )

  it.each(['src/aws/fixture/stack.ts', 'src/samples/testing.ts', 'scripts/shot.mjs', 'vite.config.ts'])('is code that runs in a file that the app or a person runs, whatever its name: %s', (path) => {
    expect(kinds(path, `const a = '${NAME.display}'`)).toEqual([['code that runs', '']])
  })

  it('is a copy in a page and in every other file', () => {
    expect([kinds('docs/page.md', NAME.display), kinds('package.json', `"${NAME.command}"`), kinds('index.html', `<title>${NAME.display}</title>`)]).toEqual([[['a copy', 'a page']], [['a copy', 'another file']], [['a copy', 'another file']]])
  })
})

/** The shape and the form of each place of a line of a page. */
const shapes = (text: string, path = 'docs/page.md') => placesOf(path, text, ['serve', 'add-shape']).map(({ shape, form }) => [shape, form])

describe('the shape of a place', () => {
  it.each([`Start ${NAME.display} now.`, `${NAME.possessive} server`, `<title>${NAME.display}</title>`, `(${NAME.withArticle} diagram)`])('is the display name in: %s', (text) => {
    expect(shapes(text)).toEqual([['the display name', '']])
  })

  it.each<[text: string, form: string]>([
    [`${NAME.npx} serve`, 'after npx'],
    [`npx --no-install ${NAME.command} serve`, 'after npx'],
    [`${NAME.command} serve --port 0`, "before a command's word"],
    [`${NAME.command} add-shape checkout`, "before a command's word"],
    [`Usage: ${NAME.command} <command> [options]`, "before a command's word"],
    [`${NAME.command} --help`, "before a command's word"],
    [`${NAME.launcher} serve`, 'as a launcher'],
    [`Run ${NAME.launcherCmd} on Windows.`, 'as a launcher'],
    [`'${NAME.failure}no such diagram'`, "as a failure's prefix"],
    [`${NAME.failure}no such diagram`, "as a failure's prefix"],
    [`"${NAME.command}"`, 'bare'],
  ])('is the command in: %s', (text, form) => {
    expect(shapes(text)).toEqual([['the command', form]])
  })

  /** Two made-up names, so that these cases hold whatever today's name is: one that its letters tell from its command, and one that is its own command. */
  const TOLD = [{ display: 'Blue Print', command: 'blueprint' }]
  const ONE_WORD = [{ display: 'zorb', command: 'zorb' }]
  const shapesOf = (names: typeof TOLD, text: string, path = 'docs/page.md') => placesOf(path, text, ['serve'], new Map(), names).map(({ shape, form }) => [shape, form])

  it.each(['the blueprint command', 'blueprint served it'])('is the command, bare, where the command of a name that its letters tell from it stands by itself in a sentence: %s', (text) => {
    expect(shapesOf(TOLD, text)).toEqual([['the command', 'bare']])
  })

  it('takes the command before a colon at the start of a line of source for no failure: a key of an object stands so', () => {
    expect(shapesOf(TOLD, "  blueprint: { command: 'node' },", 'src/api/part.ts')).toEqual([['the command', 'bare']])
  })

  it('reads a name that is its own command by its shape: a line to type is the command, the word by itself in a sentence the name, and between two marks it is bare', () => {
    expect(shapesOf(ONE_WORD, 'Start zorb now with `npx zorb serve`, or `zorb serve`: a zorb drawing, the zorb command.')).toEqual([['the display name', ''], ['the command', 'after npx'], ['the command', "before a command's word"], ['the display name', ''], ['the display name', '']])
    expect(shapesOf(ONE_WORD, 'The `zorb` command, "zorb" and \'zorb\'.')).toEqual(Array.from({ length: 3 }, () => ['the command', 'bare']))
    expect(shapesOf(ONE_WORD, "  zorb: { command: 'node' },", 'src/api/part.ts')).toEqual([['the display name', '']])
    expect(shapesOf(ONE_WORD, 'Zorb and ZORB')).toEqual(Array.from({ length: 2 }, () => ['no shape', '']))
  })

  it.each<[text: string, form: string]>([
    ['checkout.arch3d.json', "a drawing's ending"],
    ['monday.arch3d-run.json', "a run's ending"],
    ['costs.arch3d-ext.json', "an extension's ending"],
    ['.arch3d-started.json', 'the note of start'],
    ['~/.arch3d/settings.json', "the app's settings in the home"],
    ['.arch3d-starter.json', "a starter's mark file"],
    ['docs/drawing.arch3d.json', "a starter's drawing"],
    ['arch3d-pack.json', "a pack's small file"],
    ['"arch3d-extension"', 'a mark inside a file'],
    ['"arch3d-brand"', 'a mark inside a file'],
    ["'arch3d-pack-origin'", 'a mark inside a file'],
    ['{ "format": "arch3d", "version": 1 }', 'a mark inside a file'],
    ["const doc = { format: 'arch3d', version: 1 }", 'a mark inside a file'],
    ['{ "arch3d": "shape/1", "parts": [] }', 'a mark inside a file'],
    ['const text = "{\\"arch3d\\":\\"fragment\\"}"', 'a mark inside a file'],
    ['arch3d-model:abc', 'a format id or mark'],
    ["'arch3d.names'", 'a key of the browser'],
    ["'arch3d.shape'", "a trace's word"],
    ['Object.entries(arch3d.names)', 'arch3d.<key>'],
    ['ARCH3D_PORT', "a variable's name"],
    ['process.env.ARCH3D_DIR', "a variable's name"],
    ['X-Arch3D-Client', "a header's name"],
    ['x-arch3d-client', "a header's name"],
    ['mcp__arch3d__add_shape', "a tool's name"],
    ['arch3d___add_shape', "a tool's name"],
    ['@arch3d/add_shape', "a tool's name"],
    ['arch3d://catalogue', "a resource's scheme"],
    ['skills/arch3d/SKILL.md', "the skill's folder"],
    ['name: arch3d', "the skill's name"],
    ['~/superglass-diagrams', 'the home folder'],
    ['/tmp/superglass-chats-Ab12Cd/c1', 'a name in the temporary folder'],
    ['superglass-serve-<time>.log', 'a name in the temporary folder'],
    ['into `superglass-exports-Ab12Cd` there', 'a name in the temporary folder'],
    ['window.arch3d.run()', "the page's handle"],
    ['<div class="arch3d">', "the block's class"],
    ["data-superglass='{}'", "the block's attribute"],
    ["'arch3d:none'", "a trace's word"],
    ["'arch3d:views'", 'the word before a colon'],
    ['/(\\.arch3d)?\\.json$/i', "a drawing's ending"],
    ['Payments.ARCH3D.JSON', "a drawing's ending"],
    ["extension: 'arch3d.json'", "a drawing's ending"],
    ['<meta name="arch3d-packs" content="1">', 'a mark of the page'],
    ['<meta name="arch3d-server" content="1">', 'a mark of the page'],
    ['{ arch3dChat: 1 }', 'a mark inside a file'],
    ["tools: ['@arch3d']", "a tool's name"],
    ['/`(ARCH3D_[A-Z_]+)=<address>`/', "a variable's name"],
    ['mcp_servers.arch3d.command', "the MCP server's key"],
    ['entry.mcpServers.arch3d', "the MCP server's key"],
    ['gemini --allowed-mcp-server-names arch3d -p <prompt>', "the MCP server's key"],
    ['.kiro/agents/arch3d.json', "an agent's profile"],
    ['raw.arch3d !== MARK', "a property's name"],
    ['the skill goes into <folder>/arch3d', "the skill's folder"],
    ["const MADE_BY = 'arch3d scaffold'", "a made file's mark"],
    ['{"madeBy":"arch3d scaffold","files":{}}', "a made file's mark"],
  ])('is a kept shape in: %s', (text, form) => {
    expect(shapes(text)).toEqual([['a kept shape', form]])
  })

  it.each<[text: string, form: string]>([
    [`node /opt/${NAME.command}/cli/bin.js mcp`, 'in a made-up path of an installation'],
    [`cd ~/${NAME.command}`, 'in a made-up path of an installation'],
    [`C:\\tools\\${NAME.command}\\cli\\bin.js`, 'in a made-up path of an installation'],
    [`tar -xzf ${NAME.command}-0.1.0.tgz`, 'before a version'],
    [`release/${NAME.command}-<version>.tgz`, 'before a version'],
    [`${NAME.command} \${WORD} --kind codex`, "before a command's word"],
    [`started by \`${NAME.command}\nserve\``, "before a command's word"],
    [`AgentRuntime of the stack ${NAME.command}-demo-agent`, "in an example's made-up stack"],
    [`"Stands for": "stack:${NAME.command}-demo-agent/AgentRuntime"`, "in an example's made-up stack"],
  ])('is the command, too, in: %s', (text, form) => {
    expect(shapes(text)).toEqual([['the command', form]])
  })

  it('takes the start and the end of a pattern in source for no part of a path', () => {
    expect(shapes(`const a = /${NAME.display} is running at (\\S+)/`, 'e2e/part.spec.ts')).toEqual([['the display name', '']])
    expect(shapes(`expect(said).toMatch(/^Simulated in ${NAME.display}/)`, 'e2e/part.spec.ts')).toEqual([['the display name', '']])
    expect(shapes(`expect(said).toMatch(/${NAME.command} serve --dir/)`, 'e2e/part.spec.ts')).toEqual([['the command', "before a command's word"]])
  })

  it('takes the command before the word "scaffold" for the command where no quotation marks close around the two', () => {
    expect(placesOf('docs/page.md', `Run \`${NAME.command} scaffold checkout\`, or \`${NAME.command} scaffold\`.`, ['scaffold']).map(({ shape, form }) => [shape, form])).toEqual(Array.from({ length: 2 }, () => ['the command', "before a command's word"]))
  })

  it('takes the starter’s mark for kept after its own key alone: the same letters between the quotation marks of a sentence are the command', () => {
    const shaped = (text: string) => placesOf('src/files/words.ts', text, ['scaffold']).map(({ shape, form }) => [shape, form])
    expect(shaped('const a = \'Run "arch3d scaffold" again\'')).toEqual([['the command', "before a command's word"]])
    expect(shaped("describe('arch3d scaffold', () => {})")).toEqual([['the command', "before a command's word"]])
  })

  it('finds a display name of several words where a page wraps it between two of them, or writes two spaces there', () => {
    const names = [{ display: 'Blue Print Works', command: 'blueprint' }]
    expect(placesOf('docs/page.md', 'Open Blue\nPrint  Works, then close Blue Print Works.', [], new Map(), names).map(({ line, word, shape }) => [line, word, shape])).toEqual([
      [1, 'Blue\nPrint  Works', 'the display name'],
      [2, 'Blue Print Works', 'the display name'],
    ])
  })

  it('finds a display name of several words across the end of a comment’s line and of a quoted line: the mark of the next line stands between two of its words', () => {
    const names = [{ display: 'Blue Print Works', command: 'blueprint' }]
    const found = (path: string, text: string) => placesOf(path, text, [], new Map(), names).map(({ word, shape }) => [word, shape])
    expect(found('src/ui/part.ts', '// Open Blue\n// Print Works.\n')).toEqual([['Blue\n// Print Works', 'the display name']])
    expect(found('src/ui/part.ts', '/**\n * Open Blue Print\n * Works.\n */\n')).toEqual([['Blue Print\n * Works', 'the display name']])
    expect(found('docs/page.md', '> Meet Blue\n> Print Works.\n')).toEqual([['Blue\n> Print Works', 'the display name']])
    expect(found('scripts/run.sh', '# Starts Blue Print\n#   Works.\n')).toEqual([['Blue Print\n#   Works', 'the display name']])
  })

  it.each<[what: string, path: string, text: string]>([
    ['a heading', 'docs/page.md', 'Last year they painted for Blue Print\n# Works of the year\n'],
    ['a quoted line', 'docs/page.md', 'The team of Blue Print\n> Works well, somebody said\n'],
    ['an item of a list', 'docs/page.md', 'What it does at Blue Print\n* Works\n* Plays\n'],
    ['a comment of a file of data', 'docs/site.yml', 'title: Blue Print\n# Works only on Linux\n'],
    ['a comment under a line of code', 'src/ui/part.ts', "const title = 'Blue Print'\n// Works only here.\n"],
  ])('does not read %s under a line that ends with the first words of a name as the name wrapped: the line above does not begin with that mark', (_what, path, text) => {
    expect(placesOf(path, text, [], new Map(), [{ display: 'Blue Print Works', command: 'blueprint' }])).toEqual([])
  })

  it('reads a name wrapped in a block comment whose first line opens the comment', () => {
    const names = [{ display: 'Blue Print Works', command: 'blueprint' }]
    expect(placesOf('src/ui/part.ts', '/** Open Blue Print\n * Works. */\n', [], new Map(), names).map(({ word, shape }) => [word, shape])).toEqual([['Blue Print\n * Works', 'the display name']])
  })

  it('is a heading’s anchor after the # of a link in a page, and not in source', () => {
    expect(shapes(`[which server](mcp.md#which-${NAME.command}-server-it-uses)`)).toEqual([["a heading's anchor", '']])
    expect(shapes(`const a = '#which-${NAME.command}-server'`, 'src/part.ts')).toEqual([['no shape', '']])
  })

  it('is a heading’s anchor wherever it stands in the anchor of a link, whatever the anchor’s length: a command of 30 letters stands twice in one', () => {
    const command = `blueprint-${'x'.repeat(20)}`
    const link = `See [how to start it](cli.md#start-it-and-check-it-${command}-start-${command}-doctor).`
    expect(command).toHaveLength(30)
    expect(placesOf('docs/page.md', link, ['start', 'doctor'], new Map(), [{ display: 'Blue Print', command }]).map(({ shape }) => shape)).toEqual(["a heading's anchor", "a heading's anchor"])
  })

  it.each(['ARCH3D', 'Arch3d', 'some-arch3d-thing', 'arch3dfile', 'window.__arch3d.useDoc', '__arch3dHandles'])('is none in: %s', (text) => {
    expect(shapes(text)).toEqual([['no shape', '']])
  })

  it('names each place by its file, its line, its kind and its shape, in the order it is read', () => {
    const text = `${NAME.display}\na plain line\n${NAME.npx} serve and ARCH3D_PORT`
    expect(placesOf('docs/page.md', text, ['serve']).map(placeLine)).toEqual(['docs/page.md:1  a copy, a page  the display name', 'docs/page.md:3  a copy, a page  the command, after npx', "docs/page.md:3  a copy, a page  a kept shape, a variable's name"])
  })

  it('says nothing of a text that does not hold the name', () => {
    expect(placesOf('docs/page.md', 'Draw software architecture, then walk around it in 3D.\n')).toEqual([])
  })
})

/** The row of the allowed list that excuses each place of a text, or nothing where none does. */
const rows = (text: string, path: string) => placesOf(path, text).map(({ kind, of }) => (kind === 'the allowed list' ? of : ''))

/** The row of the allowed list that lets the debug handle's earlier name stand. */
const HANDLES_EARLIER_NAME = "the debug handle's earlier name"

/** The two rows of the allowed list that let a line of running code name a tracked file by its letters. */
const GLOB_OF_THE_PACKS = 'a glob of the packs that come with the app'
const IMPORT_OF_AN_EXAMPLE = 'an import of a shipped example'

/** A glob that brings the small file of each pack of a folder (builtin/, where none is named), with a name of that file. */
const globOf = (name: string, folder = '../../builtin') => `const SMALL_FILES = import.meta.glob('${folder}/*/${name}', { import: 'default', eager: true })\n`

/** The import that brings a shipped example into its kind's contract, with an ending of an extension's file. */
const importOf = (name: string, end: string) => `import example from './examples/${name}${end}'\n`

describe('the allowed list', () => {
  it.each<[row: string, text: string, path: string]>([
    ['an inner name', 'if (isArch3dRoot(dir)) return dir', 'cli/paths.ts'],
    ['an inner name', "const STYLE_ID = 'arch3d-handle-cursor'", 'src/scene/handles/cursor.ts'],
    ["a file's name", "import { words } from './howArch3dIsBuiltWords'", 'src/samples/index.ts'],
    ["the repository's address", 'git clone https://github.com/royosherove/superglass.git', 'README.md'],
    ["the repository's address", 'git clone https://github.com/royosherove/superglass.git\ncd superglass\nnpm install', 'README.md'],
    ["the repository's address", '"homepage": "https://github.com/royosherove/superglass#readme",', 'package.json'],
    ["the repository's address", '"url": "https://github.com/royosherove/superglass/issues"', 'package.json'],
    ["the repository's address", 'const at = `https://github.com/royosherove/superglass/blob/v${version}/docs/changelog.md`', 'src/ui/update/words.ts'],
    ["the repository's address", 'git clone https://github.com/royosherove/superglass-extra-shapes.git', 'README.md'],
    ["the website's address", 'Website: https://superglass.dev', 'README.md'],
    ["the viewer's address", "export const VIEWER_BASE = 'https://royosherove.github.io/superglass'", 'src/embed/block/blockAddress.mjs'],
    ["the viewer's address", '[the viewer](https://royosherove.github.io/superglass/v9/look.js)', 'docs/page.md'],
    ['a made-up value', "const address = 'https://arch3d.example.com'", 'cli/doctor.test.ts'],
    ['a made-up value', "mkdtempSync(join(tmpdir(), 'arch3d-cli-'))", 'cli/cli.test.ts'],
    ["the tests' helper", "await arch3d(['list'])", 'cli/cli.test.ts'],
    ['a drawing of an older build', '{ "format": "arch3d" }', 'src/persistence/testing/old/first.arch3d.json'],
    ['a path to a drawing of an older build', "const FILE = 'src/persistence/testing/old/dev-workflow.arch3d.json'", 'e2e/doc-tabs.spec.ts'],
    ['an import of a shipped example', "import grammarAlone from './examples/blueprint-grammar.arch3d-ext.json'", 'src/extend/icons/contract.ts'],
    ['an import of a shipped example', "import example from './examples/gate-before-production.arch3d-ext.json'", 'src/extend/rule/contract.ts'],
    ['a glob of the packs that come with the app', `const SMALL_FILES = import.meta.glob('../../builtin/*/${TECH.packFile.written}', { import: 'default', eager: true }) as Record<string, PackSays>`, 'src/art/shippedSets.ts'],
    ["an earlier ending named after today's", 'a diagram (.kit.json or .arch3d.json) read, changed or tidied', 'skills/arch3d/SKILL.md'],
    ["the entry of a server's answer", '  "entry": { "mcpServers": { "arch3d": { "command": "node", "args": ["mcp"] } } },', 'docs/api.md'],
    ["the guard's own file", "const KEPT_WORD = 'arch3d'", 'scripts/name-guard.mjs'],
    [HANDLES_EARLIER_NAME, ';(window as unknown as Record<string, unknown>).__arch3d = debug', 'src/app/boot.ts'],
    [HANDLES_EARLIER_NAME, 'const app = held.__app ?? held.__arch3d', 'server/render.ts'],
    [HANDLES_EARLIER_NAME, "const EARLIER = '__arch3d'", 'src/app/boot.test.ts'],
    [HANDLES_EARLIER_NAME, '`window.__arch3d` still works: it is the same object.', 'docs/changelog.md'],
  ])('excuses, as %s: %s', (row, text, path) => {
    expect([...new Set(rows(text, path))]).toEqual([row])
  })

  it('excuses the website’s address whole, and no longer address that begins with it', () => {
    expect(rows('Website: https://superglass.dev/docs', 'README.md')).toEqual(["the website's address"])
    expect(rows('Website: https://superglass.dev.example.org', 'README.md')).toEqual([''])
    expect(rows('Website: https://superglass.devices', 'README.md')).toEqual([''])
  })

  it('excuses the viewer’s address whole and with a path behind it, and no longer name and no other account that begins or ends like it', () => {
    expect(rows('It is https://royosherove.github.io/superglass/v9/look.js there.', 'docs/page.md')).toEqual(["the viewer's address"])
    expect(rows('It is https://royosherove.github.io/superglass.example there.', 'docs/page.md')).toEqual([''])
    expect(rows('It is https://ada.github.io/superglass there.', 'docs/page.md')).toEqual([''])
  })

  it('excuses a test’s made-up prefix and the tests’ helper in a test’s own file alone', () => {
    expect(rows("mkdtempSync(join(tmpdir(), 'arch3d-cli-'))", 'cli/part.ts')).toEqual([''])
    expect(rows("await arch3d(['list'])", 'cli/part.ts')).toEqual([''])
  })

  it('excuses the debug handle’s earlier name between quotation marks in a test’s own file alone, and nowhere that a browser case, a script or a page reaches the app by it: such a place has no shape and fails', () => {
    const NO_SHAPE = 'the name stands here in no shape that the guard knows: in running code take it from src/name.mjs; in a page or a test write it as a sentence or a line to type has it'
    const reached = 'await page.evaluate(() => window.__arch3d.useDoc.getState())'
    const notExcused: Array<[text: string, path: string]> = [
      ["const EARLIER = '__arch3d'", 'src/app/part.ts'],
      [reached, 'e2e/part.spec.ts'],
      [reached, 'scripts/lib/part.mjs'],
      ['A script reads `window.__arch3d.remote.useRemote`.', 'docs/api.md'],
    ]
    for (const [text, path] of notExcused) {
      expect(rows(text, path), path).toEqual([''])
      expect(nameFailures({ places: placesOf(path, text), halves: [], lists: listsOf(() => null) }).failures, path).toEqual([`${path}:1  ${NO_SHAPE}`])
    }
  })

  it('takes the made-up stack of an example for the command in a test too, where a made-up prefix would excuse it: the command that changes the name turns it', () => {
    const stack = placesOf('src/aws/part.test.ts', "expect(said).toBe('stack:arch3d-demo-agent/OrdersApi')", [], new Map(), [
      { display: 'Newer', command: 'newer' },
      { display: 'Arch3D', command: 'arch3d' },
    ])
    expect(stack).toMatchObject([{ kind: 'a copy', of: 'a test', shape: 'the command', form: "in an example's made-up stack", earlier: true }])
    expect(stack.map(writerTurns)).toEqual([true])
  })

  it('leaves a kept shape a kept shape in a test', () => {
    expect(rows("const file = 'arch3d-pack.json'", 'cli/cli.test.ts')).toEqual([''])
  })

  it('lets a line that reaches a drawing of an older build by its path stand, in a test and in running code, and no path into another folder', () => {
    const reached = (path: string) => `const FILE = join(ROOT, '${path}')\n`
    const failures = (text: string, file: string) => nameFailures({ places: placesOf(file, text), halves: [], lists: listsOf(() => null) }).failures
    const there = [reached('src/persistence/testing/old/dev-workflow.arch3d.json'), "import OLD_TINY from './testing/old/tiny.arch3d.json?raw'\n", 'const read = (name: string) => readFileSync(`src/persistence/testing/old/${name}.arch3d.json`)\n']
    for (const file of ['src/part.test.ts', 'scripts/lib/part.mjs']) {
      expect(there.map((line) => rows(line, file)), file).toEqual(there.map(() => ['a path to a drawing of an older build']))
      expect(there.flatMap((line) => failures(line, file)), file).toEqual([])
    }
    // Another folder, a folder inside that one, another kind of file, and a second file's name behind such a path.
    const elsewhere = [reached('src/persistence/testing/dev-workflow.arch3d.json'), reached('src/persistence/testing/older/tiny.arch3d.json'), reached('src/persistence/testing/old/more/tiny.arch3d.json'), "const FILES = ['src/persistence/testing/old/tiny.txt', 'checkout.arch3d.json']\n"]
    expect(elsewhere.map((line) => rows(line, 'src/part.test.ts'))).toEqual(elsewhere.map(() => ['']))
    expect(elsewhere.map((line) => failures(line, 'scripts/lib/part.mjs'))).toEqual(elsewhere.map(() => ["scripts/lib/part.mjs:1  a drawing's ending typed in running code, and no list allows it: take it from src/name.mjs (`TECH.drawing`)"]))
  })

  it('lets the glob of the packs that come with the app stand in running code, with every word of the declaration: one that spells an earlier word is a line that a hand turns; in a test the glob is a copy, and any other line that types a small file fails as every place does', () => {
    const failures = (text: string, file: string) => nameFailures({ places: placesOf(file, text), halves: [], lists: listsOf(() => null) }).failures
    const written = globOf(TECH.packFile.written)
    for (const file of ['src/art/shippedSets.ts', 'src/packs/shipped.ts']) {
      expect(rows(written, file), file).toEqual([GLOB_OF_THE_PACKS])
      expect(failures(written, file), file).toEqual([])
    }
    // A test's own file: the row is passed over, and the glob with the written word is a copy that fails nothing.
    expect(rows(written, 'src/art/check.test.ts')).toEqual([''])
    expect(failures(written, 'src/art/check.test.ts')).toEqual([])
    // The glob with each earlier word: the row lets it stand, nothing fails, and a hand turns it.
    const otherWords = TECH.packFile.read.filter((name) => name !== TECH.packFile.written).map((name) => globOf(name))
    expect(otherWords.map((line) => rows(line, 'src/part.ts'))).toEqual(otherWords.map(() => [GLOB_OF_THE_PACKS]))
    expect(otherWords.flatMap((line) => failures(line, 'src/part.ts'))).toEqual([])
    expect(otherWords.flatMap((line) => placesOf('src/part.ts', line).map(handTurns))).toEqual(otherWords.map(() => true))
    // A glob of another folder, and a path that code puts together.
    const elsewhere = [globOf(TECH.packFile.written, '../builtin'), `const file = join(folder, '${TECH.packFile.written}')\n`]
    expect(elsewhere.map((line) => rows(line, 'src/part.test.ts'))).toEqual(elsewhere.map(() => ['']))
    expect(elsewhere.map((line) => failures(line, 'src/part.ts'))).toEqual(elsewhere.map(() => ["src/part.ts:1  a pack's small file typed in running code, and no list allows it: take it from src/name.mjs (`TECH.packFile`)"]))
  })

  it('lets the two imports that bring a shipped example into its kind’s contract stand in running code, with every word of the declaration, and no other import of an example', () => {
    const failures = (text: string, file: string) => nameFailures({ places: placesOf(file, text), halves: [], lists: listsOf(() => null) }).failures
    const imported = (path: string, word: string) => `import example from '${path}.${word}-ext.json'\n`
    const words = [TECH.word, ...TECH.earlier]
    const two: [file: string, name: string][] = [
      ['src/extend/icons/contract.ts', 'blueprint-grammar'],
      ['src/extend/rule/contract.ts', 'gate-before-production'],
    ]
    for (const [file, name] of two) {
      const lines = words.map((word) => imported(`./examples/${name}`, word))
      expect(lines.map((line) => rows(line, file)), file).toEqual(lines.map(() => ['an import of a shipped example']))
      expect(lines.flatMap((line) => failures(line, file)), file).toEqual([])
    }
    // The same file by a longer path, as a test has it, and another example of the same folder.
    const elsewhere = words.flatMap((word) => [imported('../extend/icons/examples/blueprint-grammar', word), imported('./examples/blueprint', word)])
    expect(elsewhere.map((line) => rows(line, 'src/extend/icons/part.test.ts'))).toEqual(elsewhere.map(() => ['']))
    expect(elsewhere.map((line) => failures(line, 'src/extend/icons/part.ts'))).toEqual(elsewhere.map(() => ["src/extend/icons/part.ts:1  an extension's ending typed in running code, and no list allows it: take it from src/name.mjs (`TECH.extension`)"]))
  })

  it('judges a spelling of the allowed list by the technical words that it is handed: under a made-up declaration the two imports and the glob stand with each of its words, and with no word of this checkout', () => {
    const madeUp = techForms({ word: 'zorb', earlier: ['quib'], notYet: [] })
    const under = (text: string, path: string) => placesOf(path, text, [], new Map(), undefined, madeUp).map(({ kind, of }) => (kind === 'the allowed list' ? of : ''))
    const three: [row: string, file: string, lines: (tech: typeof TECH) => string[]][] = [
      [IMPORT_OF_AN_EXAMPLE, 'src/extend/icons/contract.ts', (tech) => tech.extension.read.map((end) => importOf('blueprint-grammar', end))],
      [IMPORT_OF_AN_EXAMPLE, 'src/extend/rule/contract.ts', (tech) => tech.extension.read.map((end) => importOf('gate-before-production', end))],
      [GLOB_OF_THE_PACKS, 'src/art/shippedSets.ts', (tech) => tech.packFile.read.map((name) => globOf(name))],
    ]
    for (const [row, file, lines] of three) {
      expect(lines(madeUp).map((line) => under(line, file)), file).toEqual(lines(madeUp).map(() => [row]))
      expect(lines(TECH).flatMap((line) => under(line, file)).filter((of) => of !== ''), file).toEqual([])
    }
  })

  it('names a line that a hand turns: the glob of the packs and an import of a shipped example that spell an earlier word; none that spells today’s word, none in a test, none in the changelog and none under another row of the allowed list', () => {
    // The kept word is an earlier word of this declaration, so that a path to a drawing of an older build spells one too.
    const madeUp = techForms({ word: 'zorb', earlier: ['quib', KEPT_WORD], notYet: [] })
    const turned = (text: string, path: string) => placesOf(path, text, [], new Map(), undefined, madeUp).map((place) => ({ byHand: handTurns(place), byTheCommand: spellingTurns(place) }))
    const [todaysFile, earlierFile] = madeUp.packFile.read
    const [todaysEnd, earlierEnd] = madeUp.extension.read
    const [BY_HAND, BY_THE_COMMAND, BY_NEITHER] = [[{ byHand: true, byTheCommand: false }], [{ byHand: false, byTheCommand: true }], [{ byHand: false, byTheCommand: false }]]
    expect(turned(globOf(earlierFile), 'src/art/shippedSets.ts')).toEqual(BY_HAND)
    expect(turned(importOf('blueprint-grammar', earlierEnd), 'src/extend/icons/contract.ts')).toEqual(BY_HAND)
    expect(turned(globOf(todaysFile), 'src/art/shippedSets.ts')).toEqual(BY_NEITHER)
    expect(turned(importOf('blueprint-grammar', todaysEnd), 'src/extend/icons/contract.ts')).toEqual(BY_NEITHER)
    // In a test's own file the line is a copy: the command turns it.
    expect(turned(globOf(earlierFile), 'src/art/check.test.ts')).toEqual(BY_THE_COMMAND)
    // An earlier spelling that the changelog's row lets stand, and one that a path to a drawing of an older build spells.
    expect(turned(`A pack's small file was named \`${earlierFile}\`.\n`, 'docs/changelog.md')).toEqual(BY_NEITHER)
    expect(turned(`const FILE = 'src/persistence/testing/old/tiny${madeUp.drawing.read[2]}'\n`, 'scripts/lib/part.mjs')).toEqual(BY_NEITHER)
  })
})

describe('a spelling that follows the technical word', () => {
  /** A made-up declaration of the technical word, so that these cases hold whatever today's word is: every form follows it. */
  const FOLLOWS = techForms({ word: 'zorb', earlier: ['quib'], notYet: [] })
  const read = (text: string, path = 'docs/page.md', tech = FOLLOWS, names?: Parameters<typeof placesOf>[4]) => placesOf(path, text, ['serve'], new Map(), names, tech)
  const failed = (text: string, path: string, tech = FOLLOWS) => nameFailures({ places: read(text, path, tech), halves: [], lists: listsOf(() => null) }).failures
  const LEFT = 'an earlier spelling of the home folder: `npm run name` turns it'
  const TYPED = 'the home folder typed in running code, and no list allows it: take it from src/name.mjs (`TECH.homeFolder`)'

  it('reads the home folder of today’s word and of an earlier one as one shape', () => {
    expect(read('Diagrams are kept in `~/zorb-diagrams`, or in `~/quib-diagrams`.').map(({ shape, form, tech, left, ahead }) => ({ shape, form, tech, left, ahead }))).toEqual([
      { shape: 'a kept shape', form: 'the home folder', tech: 'homeFolder', left: false, ahead: false },
      { shape: 'a kept shape', form: 'the home folder', tech: 'homeFolder', left: true, ahead: false },
    ])
    // The declaration's own words, each as the folder is spelled with it.
    expect(TECH.homeFolder.read.map((folder) => shapes(`~/${folder}`))).toEqual(TECH.homeFolder.read.map(() => [['a kept shape', 'the home folder']]))
  })

  it('fails a form that follows where running code types it, with either word, and no list allows it', () => {
    const code = "const folder = 'zorb-diagrams'\nconst before = 'quib-diagrams'\n"
    expect(failed(code, 'cli/part.ts')).toEqual([`cli/part.ts:1  ${TYPED}`, `cli/part.ts:2  ${TYPED}`])
    // A row of the list of bare words rules no such place.
    const lists = listsOf(() => "cli/part.ts\tkept: the home folder\tfolder = 'zorb-diagrams'\n")
    expect(nameFailures({ places: placesOf('cli/part.ts', code, ['serve'], lists.bare, undefined, FOLLOWS), halves: [], lists }).failures).toEqual([`cli/part.ts:1  ${TYPED}`, `cli/part.ts:2  ${TYPED}`])
  })

  it('fails an earlier spelling of a form that follows in a page, a comment and a test, and says that the command turns it', () => {
    const copies: [path: string, line: (folder: string) => string][] = [
      ['docs/page.md', (folder) => `Diagrams are kept in \`~/${folder}\`.\n`],
      ['cli/part.ts', (folder) => `// The folder is ~/${folder}.\nexport const one = 1\n`],
      ['cli/part.test.ts', (folder) => `expect(folder).toBe('/home/ada/${folder}')\n`],
    ]
    expect(copies.map(([path, line]) => failed(line('quib-diagrams'), path))).toEqual(copies.map(([path]) => [`${path}:1  ${LEFT}`]))
    expect(copies.map(([path, line]) => failed(line('zorb-diagrams'), path))).toEqual(copies.map(() => []))
  })

  it('says that the command turns an earlier spelling in a copy, and none in the allowed list, in running code or in a form that waits', () => {
    const line = 'Diagrams are kept in `~/zorb-diagrams`, or in `~/quib-diagrams`.\n'
    expect(read(line).map(spellingTurns)).toEqual([false, true])
    expect(read(line, 'docs/changelog.md').map(spellingTurns)).toEqual([false, false])
    expect(read("// The folder is ~/quib-diagrams.\nconst before = 'quib-diagrams'\n", 'cli/part.ts').map(spellingTurns)).toEqual([true, false])
    expect(read(line, 'docs/page.md', techForms({ word: 'zorb', earlier: ['quib'], notYet: ['homeFolder'] })).map(spellingTurns)).toEqual([false, false])
    // It is the technical word's rule alone: the rule of the name turns no such place.
    expect(read(line).map(writerTurns)).toEqual([false, false])
    // The guard says that the command turns a place exactly where this rule says so.
    const places = [...read(line), ...read(line, 'docs/changelog.md'), ...read(line, 'cli/part.test.ts')]
    const saysSo = (place: (typeof places)[number]) => nameFailures({ places: [place], halves: [], lists: listsOf(() => null) }).failures.some((failure) => failure.endsWith(LEFT))
    expect(places.map(saysSo)).toEqual(places.map(spellingTurns))
    expect(places.map(spellingTurns)).toEqual([false, true, false, false, false, true])
  })

  it('lets an earlier spelling stand in the changelog, and in no other page', () => {
    const line = 'The workspace is `zorb-diagrams`, or `quib-diagrams` where that folder is there.\n'
    expect(read(line, 'docs/changelog.md').map(({ kind, of }) => [kind, of])).toEqual([['a copy', 'a page'], ['the allowed list', 'an earlier spelling in the changelog']])
    expect(failed(line, 'docs/changelog.md')).toEqual([])
    expect(failed(line, 'docs/cli.md')).toEqual([`docs/cli.md:1  ${LEFT}`])
  })

  it('holds the name and the command in the changelog as in every page', () => {
    const names = [NAME, { display: 'Orchard', command: 'orchard' }]
    const line = 'Orchard was started with `npx orchard serve`, and kept its diagrams in `quib-diagrams`.\n'
    const places = read(line, 'docs/changelog.md', FOLLOWS, names)
    expect(places.map(({ kind, earlier }) => [kind, Boolean(earlier)])).toEqual([['a copy', true], ['a copy', true], ['the allowed list', false]])
    const turned = 'docs/changelog.md:1  an earlier name of the product: `npm run name` turns what is left of it'
    expect(nameFailures({ places, halves: [], lists: listsOf(() => null) }).failures).toEqual([turned, turned])
    expect(places.map(writerTurns)).toEqual([true, true, false])
  })

  it('holds a form that is named in notYet to the earlier word in a copy', (context) => {
    const waits = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['homeFolder'] })
    const folder = mkdtempSync(join(tmpdir(), 'name-guard-'))
    try {
      writeFileSync(join(folder, 'page.md'), 'Diagrams are kept in `~/quib-diagrams`.\nA new person finds them in `~/zorb-diagrams`.\n')
      writeFileSync(join(folder, 'part.ts'), "export const folder = 'quib-diagrams'\n")
      const git = (...asked: string[]) => spawnSync('git', asked, { cwd: folder }).status === 0
      if (!git('init', '--quiet') || !git('add', '.')) context.skip('git made no checkout to walk')
      const walked = walkNames(folder, waits) as NamesWalked
      expect(walked.places.map(({ path, line, tech, left, ahead }) => ({ path, line, tech, left, ahead }))).toEqual([
        { path: 'page.md', line: 1, tech: 'homeFolder', left: false, ahead: false },
        { path: 'page.md', line: 2, tech: 'homeFolder', left: false, ahead: true },
        { path: 'part.ts', line: 1, tech: 'homeFolder', left: false, ahead: false },
      ])
      expect(nameFailures(walked).failures).toEqual([
        "page.md:2  the home folder spelled with today's word, which src/name.mjs does not write that form with yet (`notYet` of `TECH` names it): a copy holds the word that is written",
        `part.ts:1  ${TYPED}`,
      ])
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  /** A made-up declaration in which a key of the browser still waits: it is written with the earlier word. */
  const KEYS_WAIT = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['browserPrefix'] })
  /** The same, with the guard's own kept word as the earlier one: the shape that keeps a word, a dot and a letter knows that word alone. */
  const KEYS_OF_THE_KEPT_WORD = techForms({ word: 'zorb', earlier: [KEPT_WORD], notYet: ['browserPrefix'] })
  const A_KEY = { shape: 'a kept shape', form: 'a key of the browser', tech: 'browserPrefix' }
  const TYPED_KEY = 'a key of the browser typed in running code, and no list allows it: take it from src/name.mjs (`TECH.browserPrefix`)'
  const A_TRACES_WORD = { shape: 'a kept shape', form: "a trace's word", tech: 'traceWord' }
  const TYPED_TRACES_WORD = "a trace's word typed in running code, and no list allows it: take it from src/name.mjs (`TECH.traceWord`)"
  const THE_PAGES_HANDLE = { shape: 'a kept shape', form: "the page's handle", tech: 'pageHandle' }
  const shaped = (text: string, tech = KEYS_WAIT, path?: string) => read(text, path, tech).map(({ shape, form, tech: key }) => ({ shape, form, tech: key }))

  it('reads a key of the browser of today’s word and of an earlier one as one shape: after a quotation mark or a backtick, in a sentence, and the prefix by itself between two marks', () => {
    const lines = (word: string) => [
      `const KEY = '${word}.theme'`,
      `{ "key": "${word}.dock.2" }`,
      `The theme is kept under \`${word}.theme\`.`,
      `an arrangement kept in this browser under ${word}.pointer is honoured`,
      `local: ${word}.names`,
      `return key.startsWith('${word}.')`,
      `Every key that begins \`${word}.\` is the session's own.`,
    ]
    for (const word of ['zorb', 'quib']) expect(lines(word).map((line) => shaped(line)), word).toEqual(lines(word).map(() => [A_KEY]))
    expect(read(lines('zorb')[0]).map(({ left, ahead }) => ({ left, ahead }))).toEqual([{ left: false, ahead: false }])
    expect(read(lines('quib')[0]).map(({ left, ahead }) => ({ left, ahead }))).toEqual([{ left: true, ahead: false }])
    // The declaration's own words, each as a key is spelled with it.
    expect(TECH.browserPrefix.read.map((prefix) => shapes(`'${prefix}theme'`))).toEqual(TECH.browserPrefix.read.map(() => [['a kept shape', 'a key of the browser']]))
  })

  it.each<[what: string, text: string]>([
    ['a field of a name in code', `const resolved = new Map(Object.entries(${KEPT_WORD}.names))`],
  ])('tells a key of the browser from %s: %s', (_what, text) => {
    expect(new Set(shaped(text, KEYS_OF_THE_KEPT_WORD, 'src/part.ts').map(({ form, tech }) => `${form}, ${tech}`))).toEqual(new Set(['arch3d.<key>, undefined']))
    expect(failed(text, 'src/part.ts', KEYS_OF_THE_KEPT_WORD)).toEqual([])
  })

  it('reads as a key what begins as one of those words and goes on', () => {
    const keys = ['tutorial.from', 'tutorial.clips', 'tutorials', 'costs', 'shapes.v1', 'handlesShown']
    expect(keys.map((key) => shaped(`const KEY = '${KEPT_WORD}.${key}'`, KEYS_OF_THE_KEPT_WORD))).toEqual(keys.map(() => [A_KEY]))
  })

  it('fails a key of the browser that running code types, with either word, and holds a copy to the earlier word while the form waits in notYet', () => {
    const code = "const KEY = 'zorb.theme'\nconst BEFORE = 'quib.theme'\nconst mine = (key: string) => key.startsWith('quib.')\n"
    const typed = [1, 2, 3].map((line) => `src/part.ts:${line}  ${TYPED_KEY}`)
    expect(failed(code, 'src/part.ts', KEYS_WAIT)).toEqual(typed)
    expect(failed(code, 'src/part.ts')).toEqual(typed)
    const AHEAD = "a key of the browser spelled with today's word, which src/name.mjs does not write that form with yet (`notYet` of `TECH` names it): a copy holds the word that is written"
    const copies: [path: string, line: (word: string) => string][] = [
      ['docs/page.md', (word) => `The theme is kept under \`${word}.theme\`.\n`],
      ['src/part.ts', (word) => `// Kept in this browser under \`${word}.theme\`.\nexport const one = 1\n`],
      ['src/part.test.ts', (word) => `expect(storage.getItem('${word}.theme')).toBe('dark')\n`],
    ]
    expect(copies.map(([path, line]) => failed(line('quib'), path, KEYS_WAIT))).toEqual(copies.map(() => []))
    expect(copies.map(([path, line]) => failed(line('zorb'), path, KEYS_WAIT))).toEqual(copies.map(([path]) => [`${path}:1  ${AHEAD}`]))
  })

  it('fails the name of a database that running code types as a key of the browser is spelled, with either word', () => {
    const code = "const DATABASE = 'zorb.handles'\nconst BEFORE = 'quib.handles'\n"
    expect(failed(code, 'src/part.ts', KEYS_WAIT)).toEqual([1, 2].map((line) => `src/part.ts:${line}  ${TYPED_KEY}`))
    expect(failed(`const DATABASE = '${KEPT_WORD}.handles'\n`, 'src/part.ts', KEYS_OF_THE_KEPT_WORD)).toEqual([`src/part.ts:1  ${TYPED_KEY}`])
  })

  it('fails the name of a channel that running code types as a key of the browser is spelled, with either word', () => {
    const code = "const OPENED = 'zorb.tutorial.opened'\nconst BEFORE = 'quib.tutorial.opened'\n"
    expect(failed(code, 'src/part.ts', KEYS_WAIT)).toEqual([1, 2].map((line) => `src/part.ts:${line}  ${TYPED_KEY}`))
    expect(failed(`const OPENED = '${KEPT_WORD}.tutorial.opened'\n`, 'src/part.ts', KEYS_OF_THE_KEPT_WORD)).toEqual([`src/part.ts:1  ${TYPED_KEY}`])
  })

  it('takes today’s word before .git, and at a sentence’s end before a closing mark, for no key of the browser', () => {
    const none: [text: string, path: string][] = [
      ['git clone https://github.com/ada/zorb.git', 'README.md'],
      ['"url": "git+https://github.com/ada/zorb.git"', 'package.json'],
      ["expect(said).toBe('Open http://127.0.0.1:4317/zorb.')", 'src/part.test.ts'],
      ['On Windows the launcher is `zorb.cmd`.', 'docs/page.md'],
    ]
    expect(none.map(([text, path]) => read(text, path, KEYS_WAIT).map(({ tech }) => tech))).toEqual(none.map(() => [undefined]))
  })

  it('reads the one string that is a key and a trace’s word as the trace’s word', () => {
    const line = `const KEY = '${KEPT_WORD}.added'\n`
    expect(shaped(line, KEYS_OF_THE_KEPT_WORD, 'src/part.ts')).toEqual([A_TRACES_WORD])
    expect(failed(line, 'src/part.ts', KEYS_OF_THE_KEPT_WORD)).toEqual([`src/part.ts:1  ${TYPED_TRACES_WORD}`])
  })

  /** A made-up declaration in which a trace's word and the page's handle still wait: each is written with the earlier word. */
  const TRACE_AND_HANDLE_WAIT = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['traceWord', 'pageHandle'] })
  /** What the guard says of a place, with whether its word is left behind the declaration or ahead of it. */
  const readAs = (text: string, tech = FOLLOWS) => read(text, 'docs/page.md', tech).map(({ shape, form, tech: key, left, ahead }) => ({ shape, form, tech: key, left, ahead }))
  /** A line as a page, a comment of running code and a test hold it: three copies. */
  const asCopies = (line: (word: string) => string): [path: string, text: (word: string) => string][] => [
    ['docs/page.md', (word) => `${line(word)}\n`],
    ['src/part.ts', (word) => `// ${line(word)}\nexport const one = 1\n`],
    ['src/part.test.ts', (word) => `expect(said).toBe('${line(word)}')\n`],
  ]
  /** What a form that waits or follows says of its copies and of running code, by the form's name and its key. */
  const saysOf = (form: string, key: string) => ({
    typed: `${form} typed in running code, and no list allows it: take it from src/name.mjs (\`TECH.${key}\`)`,
    left: `an earlier spelling of ${form}: \`npm run name\` turns it`,
    ahead: `${form} spelled with today's word, which src/name.mjs does not write that form with yet (\`notYet\` of \`TECH\` names it): a copy holds the word that is written`,
  })

  it('reads a trace’s word of today’s word and of an earlier one as one shape: one of the five names behind a dot, whole, and the word of no shape behind a colon; a longer name behind the dot is a key of the browser, and another word behind the colon is none', () => {
    const lines = (word: string) => [
      `attributes['${word}.shape']`,
      `Why the trace says that it stands there (\`${word}.why\`).`,
      `const COST = '${word}.cost'`,
      `{ key: "${word}.added", value: true }`,
      `{ key: "${word}.made_up", value: true }`,
      `scope: { name: '${word}.made-up' }`,
      `The word \`${word}:none\` says that a span stands on no shape.`,
    ]
    const each = (word: string, tech = FOLLOWS) => lines(word).map((line) => readAs(line, tech))
    expect(each('zorb')).toEqual(lines('zorb').map(() => [{ ...A_TRACES_WORD, left: false, ahead: false }]))
    expect(each('quib')).toEqual(lines('quib').map(() => [{ ...A_TRACES_WORD, left: true, ahead: false }]))
    expect(each('quib', TRACE_AND_HANDLE_WAIT)).toEqual(lines('quib').map(() => [{ ...A_TRACES_WORD, left: false, ahead: false }]))
    expect(each('zorb', TRACE_AND_HANDLE_WAIT)).toEqual(lines('zorb').map(() => [{ ...A_TRACES_WORD, left: false, ahead: true }]))
    // A name that goes on behind one of the five is a key of the browser, and so is any other name.
    const keys = ['shape.v1', 'shapes', 'added-calls', 'costs', 'made_up_runs']
    expect(keys.map((key) => shaped(`const KEY = 'zorb.${key}'`, FOLLOWS))).toEqual(keys.map(() => [A_KEY]))
    // Another word behind the colon: the window's event keeps the kept word, and with any other word it is no shape.
    expect(shaped(`new Event('${KEPT_WORD}:views')`, KEYS_OF_THE_KEPT_WORD)).toEqual([{ shape: 'a kept shape', form: 'the word before a colon', tech: undefined }])
    expect(shaped("new Event('quib:nonesuch')", FOLLOWS)).toEqual([{ shape: 'no shape', form: '', tech: undefined }])
    // The declaration's own words, each as a span's name and as the word of no shape are spelled with it.
    expect(TECH.traceWord.read.flatMap((word) => [`'${word}.shape'`, `'${word}:none'`]).map((text) => shapes(text))).toEqual(TECH.traceWord.read.flatMap(() => Array(2).fill([['a kept shape', "a trace's word"]])))
  })

  it('fails a trace’s word that running code types, with either word, and an earlier one in a page, a comment and a test; holds a copy to the earlier word while the form waits in notYet', () => {
    const says = saysOf("a trace's word", 'traceWord')
    const code = "const SHAPE = 'zorb.shape'\nconst BEFORE = 'quib.shape'\nconst NONE = 'zorb:none'\nconst NONE_BEFORE = 'quib:none'\n"
    for (const tech of [FOLLOWS, TRACE_AND_HANDLE_WAIT]) expect(failed(code, 'src/part.ts', tech), `${tech.notYet.length} waiting`).toEqual([1, 2, 3, 4].map((line) => `src/part.ts:${line}  ${says.typed}`))
    for (const line of [(word: string) => `A span says its shape with \`${word}.shape\`.`, (word: string) => `The word \`${word}:none\` says no shape.`]) {
      const copies = asCopies(line)
      const failedIn = (word: string, tech = FOLLOWS) => copies.map(([path, text]) => failed(text(word), path, tech))
      expect(failedIn('quib')).toEqual(copies.map(([path]) => [`${path}:1  ${says.left}`]))
      expect(failedIn('zorb')).toEqual(copies.map(() => []))
      expect(failedIn('quib', TRACE_AND_HANDLE_WAIT)).toEqual(copies.map(() => []))
      expect(failedIn('zorb', TRACE_AND_HANDLE_WAIT)).toEqual(copies.map(([path]) => [`${path}:1  ${says.ahead}`]))
    }
  })

  it('reads the page’s handle of today’s word and of an earlier one as one shape: behind window. and where a line of script begins with it before .flow; the debug handle is none', () => {
    const lines = (word: string) => [
      `window.${word}.flow.emit({ from: "A", to: "B" })`,
      `const host = window.${word}`,
      `'${word}.flow.connect("ws://localhost:8787") for a WebSocket'`,
      `or ${word}.flow.emit({ from: "A" })`,
      `await page.evaluate(() => ${word}.flow.status())`,
    ]
    const each = (word: string, tech = FOLLOWS) => lines(word).map((line) => readAs(line, tech))
    expect(each('zorb')).toEqual(lines('zorb').map(() => [{ ...THE_PAGES_HANDLE, left: false, ahead: false }]))
    expect(each('quib')).toEqual(lines('quib').map(() => [{ ...THE_PAGES_HANDLE, left: true, ahead: false }]))
    expect(each('quib', TRACE_AND_HANDLE_WAIT)).toEqual(lines('quib').map(() => [{ ...THE_PAGES_HANDLE, left: false, ahead: false }]))
    expect(each('zorb', TRACE_AND_HANDLE_WAIT)).toEqual(lines('zorb').map(() => [{ ...THE_PAGES_HANDLE, left: false, ahead: true }]))
    // The debug handle's earlier name is no handle of the page: it has no shape. A key of the browser that begins as the controls' name does is a key.
    expect(shaped(`window.__${KEPT_WORD}.runCommand('flow.liveFeed')`, KEYS_OF_THE_KEPT_WORD)).toEqual([{ shape: 'no shape', form: '', tech: undefined }])
    expect(shaped("const KEY = 'zorb.flowSpeed'", FOLLOWS)).toEqual([A_KEY])
    // The declaration's own words, each as a script calls the handle with it.
    expect(TECH.pageHandle.read.map((word) => shapes(`window.${word}.flow.play()`))).toEqual(TECH.pageHandle.read.map(() => [['a kept shape', "the page's handle"]]))
  })

  it('fails the page’s handle that running code types, with either word, and an earlier one in a page, a comment and a test; holds a copy to the earlier word while the form waits in notYet', () => {
    const says = saysOf("the page's handle", 'pageHandle')
    const code = "const line = 'window.zorb.flow.play()'\nconst before = 'window.quib.flow.play()'\nconst bare = 'zorb.flow.stop()'\nconst bareBefore = 'quib.flow.stop()'\n"
    for (const tech of [FOLLOWS, TRACE_AND_HANDLE_WAIT]) expect(failed(code, 'src/part.ts', tech), `${tech.notYet.length} waiting`).toEqual([1, 2, 3, 4].map((line) => `src/part.ts:${line}  ${says.typed}`))
    for (const line of [(word: string) => `A script calls \`window.${word}.flow.emit(event)\`.`, (word: string) => `In the console: ${word}.flow.status()`]) {
      const copies = asCopies(line)
      const failedIn = (word: string, tech = FOLLOWS) => copies.map(([path, text]) => failed(text(word), path, tech))
      expect(failedIn('quib')).toEqual(copies.map(([path]) => [`${path}:1  ${says.left}`]))
      expect(failedIn('zorb')).toEqual(copies.map(() => []))
      expect(failedIn('quib', TRACE_AND_HANDLE_WAIT)).toEqual(copies.map(() => []))
      expect(failedIn('zorb', TRACE_AND_HANDLE_WAIT)).toEqual(copies.map(([path]) => [`${path}:1  ${says.ahead}`]))
    }
  })

  /** A made-up declaration in which what the server and its callers say to each other and a mark inside a file still wait. */
  const THE_WIRE_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['header', 'pageMark', 'fileMark'] })

  it.each<[form: string, key: string, line: (word: string) => string]>([
    ["a header's name", 'header', (word) => `A caller says who asks in \`X-${word[0].toUpperCase()}${word.slice(1)}-Client\`.`],
    ["a header's name", 'header', (word) => `The answer says its revision in x-${word}-revision.`],
    ['a mark of the page', 'pageMark', (word) => `The server marks the page: <meta name="${word}-server" content="1">.`],
    ['a mark inside a file', 'fileMark', (word) => `A saved run says "format": "${word}-run".`],
    ['a mark inside a file', 'fileMark', (word) => `A diagram begins { "format": "${word}", "version": 1 }.`],
    ['a mark inside a file', 'fileMark', (word) => `Parts are { "${word}": "shape/1", "parts": [] }.`],
    ['a mark inside a file', 'fileMark', (word) => `A kept chat begins {"${word}Chat":1}.`],
    ["a made file's mark", 'fileMark', (word) => `The mark file says "madeBy": "${word} scaffold".`],
  ])('holds %s (%s) in a page, a comment and a test to the word that is written: an earlier word fails once the form has turned, and today’s while it waits', (form, key, line) => {
    const says = saysOf(form, key)
    const copies = asCopies(line)
    const failedIn = (word: string, tech = FOLLOWS) => copies.map(([path, text]) => failed(text(word), path, tech))
    expect(failedIn('quib')).toEqual(copies.map(([path]) => [`${path}:1  ${says.left}`]))
    expect(failedIn('zorb')).toEqual(copies.map(() => []))
    expect(failedIn('quib', THE_WIRE_WAITS)).toEqual(copies.map(() => []))
    expect(failedIn('zorb', THE_WIRE_WAITS)).toEqual(copies.map(([path]) => [`${path}:1  ${says.ahead}`]))
  })

  it('fails a mark inside a file that running code types, with either word, while the form waits and once it has turned', () => {
    const says = saysOf('a mark inside a file', 'fileMark')
    const code = "const RUN = 'zorb-run'\nconst made = { format: 'quib', version: 1 }\nconst parts = { quib: 'shape/1' }\n"
    for (const tech of [FOLLOWS, THE_WIRE_WAITS]) expect(failed(code, 'src/part.ts', tech), `${tech.notYet.length} waiting`).toEqual([1, 2, 3].map((line) => `src/part.ts:${line}  ${says.typed}`))
  })

  /** A made-up declaration in which a drawing's ending still waits: it is written with the earlier word. */
  const ENDING_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['drawing'] })
  /** A made-up declaration whose earlier word is the guard's own kept word: a drawing's ending and an ending that stays are then spelled with one word. */
  const ENDINGS_OF_THE_KEPT_WORD = techForms({ word: 'zorb', earlier: [KEPT_WORD], notYet: [] })
  const A_DRAWING = { shape: 'a kept shape', form: "a drawing's ending", tech: 'drawing' }
  const A_RUN = { shape: 'a kept shape', form: "a run's ending", tech: 'run' }
  const AN_ENDING_THAT_STAYS = { shape: 'a kept shape', form: "a file's ending or name", tech: undefined }
  const A_MARK_THAT_STAYS = { shape: 'a kept shape', form: 'a format id or mark', tech: undefined }

  it('reads a drawing’s ending of today’s word and of an earlier one as one shape: behind a dot, in any capitals, inside a pattern and without its dot', () => {
    const lines = (word: string) => [`checkout.${word}.json`, `Payments.${word.toUpperCase()}.JSON`, `/(\\.${word})?\\.json$/i`, `extension: '${word}.json'`]
    const told = (word: string) => lines(word).map((line) => read(line).map(({ shape, form, tech, left, ahead }) => ({ shape, form, tech, left, ahead })))
    expect(told('zorb')).toEqual(lines('zorb').map(() => [{ ...A_DRAWING, left: false, ahead: false }]))
    expect(told('quib')).toEqual(lines('quib').map(() => [{ ...A_DRAWING, left: true, ahead: false }]))
    // A run's file that is named after a drawing's: the drawing's ending stands before the run's.
    expect(shaped('Payments.zorb.zorb-run.json', FOLLOWS)).toEqual([A_DRAWING, A_RUN])
    // The declaration's own words, each as a drawing's file is spelled with it.
    expect(TECH.drawing.read.map((ending) => shapes(`checkout${ending}`))).toEqual(TECH.drawing.read.map(() => [['a kept shape', "a drawing's ending"]]))
  })

  it('fails a drawing’s ending that running code types, with either word, and an earlier one in a page, a comment and a test, and holds a copy to the earlier word while the form waits in notYet', () => {
    const typedEnding = "a drawing's ending typed in running code, and no list allows it: take it from src/name.mjs (`TECH.drawing`)"
    const code = "const file = id + '.zorb.json'\nconst before = id + '.quib.json'\nconst mine = (name: string) => name.endsWith('quib.json')\n"
    const typed = [1, 2, 3].map((line) => `src/part.ts:${line}  ${typedEnding}`)
    expect(failed(code, 'src/part.ts')).toEqual(typed)
    expect(failed(code, 'src/part.ts', ENDING_WAITS)).toEqual(typed)
    const copies: [path: string, line: (word: string) => string][] = [
      ['docs/page.md', (word) => `A diagram is a file, \`checkout.${word}.json\`.\n`],
      ['src/part.ts', (word) => `// Reads \`checkout.${word}.json\`.\nexport const one = 1\n`],
      ['src/part.test.ts', (word) => `expect(file).toBe('checkout.${word}.json')\n`],
    ]
    expect(copies.map(([path, line]) => failed(line('quib'), path))).toEqual(copies.map(([path]) => [`${path}:1  an earlier spelling of a drawing's ending: \`npm run name\` turns it`]))
    expect(copies.map(([path, line]) => failed(line('zorb'), path))).toEqual(copies.map(() => []))
    expect(copies.map(([path, line]) => failed(line('quib'), path, ENDING_WAITS))).toEqual(copies.map(() => []))
    const ahead = "a drawing's ending spelled with today's word, which src/name.mjs does not write that form with yet (`notYet` of `TECH` names it): a copy holds the word that is written"
    expect(copies.map(([path, line]) => failed(line('zorb'), path, ENDING_WAITS))).toEqual(copies.map(([path]) => [`${path}:1  ${ahead}`]))
  })

  it('reads the kept word between a dot and .json as an ending that stays where it is no technical word, and without its dot as no shape', () => {
    expect(shaped(`checkout.${KEPT_WORD}.json`, FOLLOWS)).toEqual([AN_ENDING_THAT_STAYS])
    // The ending without its dot is a drawing's alone: the kept word so, under technical words that it is not among, is no ending that stays.
    expect(shaped(`extension: '${KEPT_WORD}.json'`, FOLLOWS)).toEqual([{ shape: 'no shape', form: '', tech: undefined }])
  })

  /** A made-up declaration in which a run's ending still waits: it is written with the earlier word. */
  const RUN_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['run'] })

  it('reads a run’s ending of today’s word and of an earlier one as one shape: behind a dot, in any capitals, inside a pattern, and before a drawing’s ending', () => {
    const lines = (word: string) => [`monday.${word}-run.json`, `Monday.${word.toUpperCase()}-RUN.JSON`, `/(\\.${word}-run)?\\.json$/i`]
    const told = (word: string) => lines(word).map((line) => read(line).map(({ shape, form, tech, left, ahead }) => ({ shape, form, tech, left, ahead })))
    expect(told('zorb')).toEqual(lines('zorb').map(() => [{ ...A_RUN, left: false, ahead: false }]))
    expect(told('quib')).toEqual(lines('quib').map(() => [{ ...A_RUN, left: true, ahead: false }]))
    // A drawing that is named after a run's file, in capitals too: the run's ending stands before the drawing's.
    const named = ['draft.quib-run.zorb.json', 'Draft.QUIB-RUN.ZORB.JSON']
    expect(named.map((file) => shaped(file, FOLLOWS))).toEqual(named.map(() => [A_RUN, A_DRAWING]))
    // The declaration's own words, each as a run's file is spelled with it.
    expect(TECH.run.read.map((ending) => shapes(`monday${ending}`))).toEqual(TECH.run.read.map(() => [['a kept shape', "a run's ending"]]))
  })

  it('fails a run’s ending that running code types, with either word, and an earlier one in a page, a comment and a test, and holds a copy to the earlier word while the form waits in notYet', () => {
    const typedEnding = "a run's ending typed in running code, and no list allows it: take it from src/name.mjs (`TECH.run`)"
    const code = "const file = name + '.zorb-run.json'\nconst before = name + '.quib-run.json'\n"
    const typed = [1, 2].map((line) => `src/part.ts:${line}  ${typedEnding}`)
    expect(failed(code, 'src/part.ts')).toEqual(typed)
    expect(failed(code, 'src/part.ts', RUN_WAITS)).toEqual(typed)
    const copies: [path: string, line: (word: string) => string][] = [
      ['docs/page.md', (word) => `A run is a file, \`monday.${word}-run.json\`.\n`],
      ['src/part.ts', (word) => `// Reads \`monday.${word}-run.json\`.\nexport const one = 1\n`],
      ['src/part.test.ts', (word) => `expect(file).toBe('monday.${word}-run.json')\n`],
    ]
    expect(copies.map(([path, line]) => failed(line('quib'), path))).toEqual(copies.map(([path]) => [`${path}:1  an earlier spelling of a run's ending: \`npm run name\` turns it`]))
    expect(copies.map(([path, line]) => failed(line('zorb'), path))).toEqual(copies.map(() => []))
    expect(copies.map(([path, line]) => failed(line('quib'), path, RUN_WAITS))).toEqual(copies.map(() => []))
    const ahead = "a run's ending spelled with today's word, which src/name.mjs does not write that form with yet (`notYet` of `TECH` names it): a copy holds the word that is written"
    expect(copies.map(([path, line]) => failed(line('zorb'), path, RUN_WAITS))).toEqual(copies.map(([path]) => [`${path}:1  ${ahead}`]))
  })

  /** A made-up declaration in which the name of a starter's mark file still waits: it is written with the earlier word. */
  const STARTER_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['starterMark'] })
  /** The two shapes of a starter's files, the mark file's first: both follow the form of the mark file's name. */
  const OF_A_STARTER = ["a starter's mark file", "a starter's drawing"].map((form) => ({ shape: 'a kept shape', form, tech: 'starterMark' }))
  /** A starter's two files as a word spells them: its mark file, then its drawing. */
  const startersTwo = (word: string) => [`.${word}-starter.json`, `docs/drawing.${word}.json`]

  it('reads a starter’s mark file and a starter’s drawing of today’s word and of an earlier one as two shapes of one form, the word in any capitals, and a drawing in any other folder as a drawing’s ending', () => {
    const told = (files: string[]) => files.map((file) => read(`The file \`${file}\`.\n`).map(({ shape, form, tech, left, ahead }) => ({ shape, form, tech, left, ahead })))
    const asShaped = (left: boolean) => OF_A_STARTER.map((shape) => [{ ...shape, left, ahead: false }])
    expect(told(startersTwo('zorb'))).toEqual(asShaped(false))
    expect(told(startersTwo('quib'))).toEqual(asShaped(true))
    expect(told(['.ZORB-STARTER.JSON', 'docs/drawing.ZORB.JSON'])).toEqual(asShaped(false))
    // A drawing that is called "drawing" in another folder, or in none, is a drawing as every other.
    expect(told(['pages/drawing.zorb.json', 'drawing.zorb.json'])).toEqual([[{ ...A_DRAWING, left: false, ahead: false }], [{ ...A_DRAWING, left: false, ahead: false }]])
    // The declaration's own words, each as a starter's two files are spelled with it.
    expect(TECH.drawing.read.map((ending) => shapes(`docs/drawing${ending}`))).toEqual(TECH.drawing.read.map(() => [['a kept shape', "a starter's drawing"]]))
    expect([TECH.word, ...TECH.earlier].map((word) => shapes(startersTwo(word)[0]))).toEqual([TECH.word, ...TECH.earlier].map(() => [['a kept shape', "a starter's mark file"]]))
  })

  it('fails a starter’s mark file and a starter’s drawing that running code types, with either word, and an earlier one in a page, a comment and a test; holds a copy to the earlier word while the form waits in notYet', () => {
    const forms = OF_A_STARTER.map(({ form }) => form)
    const code = (word: string) => startersTwo(word).map((file, at) => `const file${at} = '${file}'\n`).join('')
    const typed = forms.map((form, at) => `src/part.ts:${at + 1}  ${form} typed in running code, and no list allows it: take it from src/name.mjs (\`TECH.starterMark\`)`)
    for (const word of ['zorb', 'quib']) for (const tech of [FOLLOWS, STARTER_WAITS]) expect(failed(code(word), 'src/part.ts', tech), `${word}, ${tech.notYet.length} waiting`).toEqual(typed)
    const copies: [path: string, line: (file: string) => string][] = [
      ['docs/page.md', (file) => `The folder holds \`${file}\`.\n`],
      ['src/part.ts', (file) => `// Reads \`${file}\`.\nexport const one = 1\n`],
      ['src/part.test.ts', (file) => `expect(file).toBe('${file}')\n`],
    ]
    const failedIn = (word: string, tech = FOLLOWS) => copies.map(([path, line]) => startersTwo(word).map((file) => failed(line(file), path, tech)))
    expect(failedIn('quib')).toEqual(copies.map(([path]) => forms.map((form) => [`${path}:1  an earlier spelling of ${form}: \`npm run name\` turns it`])))
    expect(failedIn('zorb')).toEqual(copies.map(() => forms.map(() => [])))
    expect(failedIn('quib', STARTER_WAITS)).toEqual(copies.map(() => forms.map(() => [])))
    const ahead = (form: string) => `${form} spelled with today's word, which src/name.mjs does not write that form with yet (\`notYet\` of \`TECH\` names it): a copy holds the word that is written`
    expect(failedIn('zorb', STARTER_WAITS)).toEqual(copies.map(([path]) => forms.map((form) => [`${path}:1  ${ahead(form)}`])))
  })

  /** A made-up declaration in which the note of start still waits: it is written with the earlier word. */
  const NOTE_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['startNote'] })
  const THE_NOTE = { shape: 'a kept shape', form: 'the note of start', tech: 'startNote' }
  /** The note of start as a word spells it. */
  const noteOf = (word: string) => `.${word}-started.json`

  it('reads the note of start of today’s word and of an earlier one as one shape, behind a dot, in any capitals and inside a pattern, and a mark inside a file beside it as a mark that stays', () => {
    const lines = (word: string) => [`The file \`${noteOf(word)}\`.\n`, `W/${noteOf(word).toUpperCase()}`, `/^\\.${word}-started\\.json$/`]
    const told = (word: string) => lines(word).map((line) => read(line).map(({ shape, form, tech, left, ahead }) => ({ shape, form, tech, left, ahead })))
    expect(told('zorb')).toEqual(lines('zorb').map(() => [{ ...THE_NOTE, left: false, ahead: false }]))
    expect(told('quib')).toEqual(lines('quib').map(() => [{ ...THE_NOTE, left: true, ahead: false }]))
    // With no dot before it the word begins no note: it stands in no shape.
    expect(shaped('zorb-started.json', FOLLOWS)).toEqual([{ shape: 'no shape', form: '', tech: undefined }])
    expect(shaped(`The file \`${noteOf('zorb')}\` and the mark \`${KEPT_WORD}-run\`.\n`, FOLLOWS)).toEqual([THE_NOTE, A_MARK_THAT_STAYS])
    // The declaration's own words, each as the note is spelled with it.
    expect(TECH.startNote.read.map((name) => shapes(name))).toEqual(TECH.startNote.read.map(() => [['a kept shape', 'the note of start']]))
  })

  it('fails the note of start that running code types, with either word, and an earlier one in a page, a comment and a test; holds a copy to the earlier word while the form waits in notYet', () => {
    const typed = ['src/part.ts:1  the note of start typed in running code, and no list allows it: take it from src/name.mjs (`TECH.startNote`)']
    for (const word of ['zorb', 'quib']) for (const tech of [FOLLOWS, NOTE_WAITS]) expect(failed(`const NOTE = '${noteOf(word)}'\n`, 'src/part.ts', tech), `${word}, ${tech.notYet.length} waiting`).toEqual(typed)
    const copies: [path: string, line: (word: string) => string][] = [
      ['docs/page.md', (word) => `The workspace holds \`${noteOf(word)}\`.\n`],
      ['src/part.ts', (word) => `// Reads \`${noteOf(word)}\`.\nexport const one = 1\n`],
      ['src/part.test.ts', (word) => `expect(file).toBe('${noteOf(word)}')\n`],
    ]
    const failedIn = (word: string, tech = FOLLOWS) => copies.map(([path, line]) => failed(line(word), path, tech))
    expect(failedIn('quib')).toEqual(copies.map(([path]) => [`${path}:1  an earlier spelling of the note of start: \`npm run name\` turns it`]))
    expect(failedIn('zorb')).toEqual(copies.map(() => []))
    expect(failedIn('quib', NOTE_WAITS)).toEqual(copies.map(() => []))
    const ahead = "the note of start spelled with today's word, which src/name.mjs does not write that form with yet (`notYet` of `TECH` names it): a copy holds the word that is written"
    expect(failedIn('zorb', NOTE_WAITS)).toEqual(copies.map(([path]) => [`${path}:1  ${ahead}`]))
  })

  /** A made-up declaration in which an extension's ending still waits: it is written with the earlier word. */
  const EXTENSION_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['extension'] })
  const AN_EXTENSION = { shape: 'a kept shape', form: "an extension's ending", tech: 'extension' }

  it('reads an extension’s ending of today’s word and of an earlier one as one shape: behind a dot, in any capitals, inside a pattern and inside a glob, and before a drawing’s ending', () => {
    const lines = (word: string) => [`costs.${word}-ext.json`, `Costs.${word.toUpperCase()}-EXT.JSON`, `/\\.${word}-ext\\.json$/`, `import.meta.glob('./*.${word}-ext.json', { import: 'default' })`]
    const told = (word: string) => lines(word).map((line) => read(line).map(({ shape, form, tech, left, ahead }) => ({ shape, form, tech, left, ahead })))
    expect(told('zorb')).toEqual(lines('zorb').map(() => [{ ...AN_EXTENSION, left: false, ahead: false }]))
    expect(told('quib')).toEqual(lines('quib').map(() => [{ ...AN_EXTENSION, left: true, ahead: false }]))
    // A drawing that is named after an extension's file, in capitals too: the extension's ending stands before the drawing's.
    const named = ['costs.quib-ext.zorb.json', 'Costs.QUIB-EXT.ZORB.JSON']
    expect(named.map((file) => shaped(file, FOLLOWS))).toEqual(named.map(() => [AN_EXTENSION, A_DRAWING]))
    // The declaration's own words, each as an extension's file is spelled with it.
    expect(TECH.extension.read.map((ending) => shapes(`costs${ending}`))).toEqual(TECH.extension.read.map(() => [['a kept shape', "an extension's ending"]]))
  })

  it('fails an extension’s ending that running code types, with either word, and an earlier one in a page, a comment and a test, and holds a copy to the earlier word while the form waits in notYet', () => {
    const typedEnding = "an extension's ending typed in running code, and no list allows it: take it from src/name.mjs (`TECH.extension`)"
    const code = "const file = id + '.zorb-ext.json'\nconst before = id + '.quib-ext.json'\n"
    const typed = [1, 2].map((line) => `src/part.ts:${line}  ${typedEnding}`)
    expect(failed(code, 'src/part.ts')).toEqual(typed)
    expect(failed(code, 'src/part.ts', EXTENSION_WAITS)).toEqual(typed)
    const copies: [path: string, line: (word: string) => string][] = [
      ['docs/page.md', (word) => `An extension is a file, \`costs.${word}-ext.json\`.\n`],
      ['src/part.ts', (word) => `// Reads \`costs.${word}-ext.json\`.\nexport const one = 1\n`],
      ['src/part.test.ts', (word) => `expect(file).toBe('costs.${word}-ext.json')\n`],
    ]
    expect(copies.map(([path, line]) => failed(line('quib'), path))).toEqual(copies.map(([path]) => [`${path}:1  an earlier spelling of an extension's ending: \`npm run name\` turns it`]))
    expect(copies.map(([path, line]) => failed(line('zorb'), path))).toEqual(copies.map(() => []))
    expect(copies.map(([path, line]) => failed(line('quib'), path, EXTENSION_WAITS))).toEqual(copies.map(() => []))
    const ahead = "an extension's ending spelled with today's word, which src/name.mjs does not write that form with yet (`notYet` of `TECH` names it): a copy holds the word that is written"
    expect(copies.map(([path, line]) => failed(line('zorb'), path, EXTENSION_WAITS))).toEqual(copies.map(([path]) => [`${path}:1  ${ahead}`]))
  })

  /** A made-up declaration in which the name of a pack's small file still waits: it is written with the earlier word. */
  const PACK_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['packFile'] })
  const A_PACKS_SMALL_FILE = { shape: 'a kept shape', form: "a pack's small file", tech: 'packFile' }

  it('reads a pack’s small file of today’s word and of an earlier one as one shape, in any capitals and inside a pattern, and what such a file says inside as a mark inside a file', () => {
    const lines = (word: string) => [`The file \`${word}-pack.json\`.\n`, `packs/Mine/${word.toUpperCase()}-PACK.JSON`, `/^${word}-pack\\.json is not JSON/`, `/(${word}-pack)?\\.json$/i`]
    const told = (word: string) => lines(word).map((line) => read(line).map(({ shape, form, tech, left, ahead }) => ({ shape, form, tech, left, ahead })))
    expect(told('zorb')).toEqual(lines('zorb').map(() => [{ ...A_PACKS_SMALL_FILE, left: false, ahead: false }]))
    expect(told('quib')).toEqual(lines('quib').map(() => [{ ...A_PACKS_SMALL_FILE, left: true, ahead: false }]))
    // What a small file says inside has no `.json` behind it: under technical words that hold the kept word, the file's name follows them and the mark stays.
    expect(shaped(`The file \`${KEPT_WORD}-pack.json\` says { "format": "${KEPT_WORD}-pack" }.\n`, ENDINGS_OF_THE_KEPT_WORD)).toEqual([A_PACKS_SMALL_FILE, { shape: 'a kept shape', form: 'a mark inside a file', tech: 'fileMark' }])
    // The declaration's own words, each as a pack's small file is spelled with it.
    expect(TECH.packFile.read.map((name) => shapes(name))).toEqual(TECH.packFile.read.map(() => [['a kept shape', "a pack's small file"]]))
  })

  it('fails a pack’s small file that running code types, with either word, and an earlier one in a page, a comment and a test; holds a copy to the earlier word while the form waits in notYet', () => {
    const typedName = "a pack's small file typed in running code, and no list allows it: take it from src/name.mjs (`TECH.packFile`)"
    const code = "const file = join(folder, 'zorb-pack.json')\nconst before = join(folder, 'quib-pack.json')\n"
    const typed = [1, 2].map((line) => `src/part.ts:${line}  ${typedName}`)
    expect(failed(code, 'src/part.ts')).toEqual(typed)
    expect(failed(code, 'src/part.ts', PACK_WAITS)).toEqual(typed)
    const copies: [path: string, line: (word: string) => string][] = [
      ['docs/page.md', (word) => `A pack has a small file, \`${word}-pack.json\`.\n`],
      ['src/part.ts', (word) => `// Reads \`${word}-pack.json\`.\nexport const one = 1\n`],
      ['src/part.test.ts', (word) => `expect(file).toBe('${word}-pack.json')\n`],
    ]
    expect(copies.map(([path, line]) => failed(line('quib'), path))).toEqual(copies.map(([path]) => [`${path}:1  an earlier spelling of a pack's small file: \`npm run name\` turns it`]))
    expect(copies.map(([path, line]) => failed(line('zorb'), path))).toEqual(copies.map(() => []))
    expect(copies.map(([path, line]) => failed(line('quib'), path, PACK_WAITS))).toEqual(copies.map(() => []))
    const ahead = "a pack's small file spelled with today's word, which src/name.mjs does not write that form with yet (`notYet` of `TECH` names it): a copy holds the word that is written"
    expect(copies.map(([path, line]) => failed(line('zorb'), path, PACK_WAITS))).toEqual(copies.map(([path]) => [`${path}:1  ${ahead}`]))
  })

  const THE_BLOCKS_CLASS = { shape: 'a kept shape', form: "the block's class", tech: 'embedClass' }
  const THE_BLOCKS_ATTRIBUTE = { shape: 'a kept shape', form: "the block's attribute", tech: 'embedAttribute' }
  /** The opening tag of the element that holds an embedded diagram, as a word spells it: the class by itself and among a person's own, with either quotation mark. */
  const blockTags = (word: string) => [`<div class="${word}" data-${word}='{}'>`, `<div class='wide ${word} tall' data-${word}="{}">`]

  it('reads the class and the attribute of an embedded diagram of today’s word and of an earlier one as two shapes, and a longer class, a longer attribute and the word by itself as neither', () => {
    const told = (word: string) => blockTags(word).map((tag) => readAs(`A page holds \`${tag}\`.\n`))
    expect(told('zorb')).toEqual(blockTags('zorb').map(() => [{ ...THE_BLOCKS_CLASS, left: false, ahead: false }, { ...THE_BLOCKS_ATTRIBUTE, left: false, ahead: false }]))
    expect(told('quib')).toEqual(blockTags('quib').map(() => [{ ...THE_BLOCKS_CLASS, left: true, ahead: false }, { ...THE_BLOCKS_ATTRIBUTE, left: true, ahead: false }]))
    for (const other of ['class="zorb-wide"', 'class="wide-zorb"', 'className="zorb"', 'data-zorb-view', 'data-zorbs', 'metadata-zorb', 'zorb']) {
      const forms = readAs(`A page holds \`${other}\`.\n`).map(({ form }) => form)
      expect(forms, other).not.toContain(THE_BLOCKS_CLASS.form)
      expect(forms, other).not.toContain(THE_BLOCKS_ATTRIBUTE.form)
    }
    // The declaration's own words, each as a block is spelled with it.
    expect(TECH.embedClass.read.map((word) => shapes(`class="${word}"`))).toEqual(TECH.embedClass.read.map(() => [['a kept shape', "the block's class"]]))
    expect(TECH.embedAttribute.read.map((spelling) => shapes(`${spelling}='{}'`))).toEqual(TECH.embedAttribute.read.map(() => [['a kept shape', "the block's attribute"]]))
  })

  it('fails the class and the attribute of an embedded diagram that running code types, with either word, and an earlier one in a page, a comment and a test', () => {
    const typed = (form: string, key: string) => [`src/part.ts:1  ${form} typed in running code, and no list allows it: take it from src/name.mjs (\`TECH.${key}\`)`]
    for (const word of ['zorb', 'quib']) {
      expect(failed(`const OPENS = '<div class="${word}">'\n`, 'src/part.ts', FOLLOWS), word).toEqual(typed("the block's class", 'embedClass'))
      expect(failed(`const HOLDS = 'data-${word}'\n`, 'src/part.ts', FOLLOWS), word).toEqual(typed("the block's attribute", 'embedAttribute'))
    }
    const copies: [path: string, line: (word: string) => string][] = [
      ['docs/page.md', (word) => `The diagram stands in \`data-${word}\`.\n`],
      ['src/part.ts', (word) => `// Reads \`data-${word}\`.\nexport const one = 1\n`],
      ['src/part.test.ts', (word) => `expect(div.getAttribute('data-${word}')).toBe('{}')\n`],
    ]
    const failedIn = (word: string) => copies.map(([path, line]) => failed(line(word), path, FOLLOWS))
    expect(failedIn('quib')).toEqual(copies.map(([path]) => [`${path}:1  an earlier spelling of the block's attribute: \`npm run name\` turns it`]))
    expect(failedIn('zorb')).toEqual(copies.map(() => []))
  })

  /** A made-up declaration in which the names of the temporary folder still wait: they are written with the earlier word. */
  const TEMPORARY_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['temporary'] })
  const A_TEMPORARY_NAME = { shape: 'a kept shape', form: 'a name in the temporary folder', tech: 'temporary' }
  /** What the app makes in the system's temporary folder, as a word spells each: the chats' folder, the log of a server in the background, the folder of one export's own server, and the folder of an MCP process's exports. */
  const temporaryNames = (word: string) => [`${word}-chats-Ab12Cd`, `${word}-serve-1795707146830.log`, `${word}-render-Ab12Cd`, `${word}-exports-Ab12Cd`]

  it('reads the four names of the temporary folder of today’s word and of an earlier one as one shape, and a longer name, a folder inside a path and the word by itself as none of it', () => {
    const told = (word: string) => temporaryNames(word).map((name) => readAs(`It is \`${name}\` there.\n`))
    expect(told('zorb')).toEqual(temporaryNames('zorb').map(() => [{ ...A_TEMPORARY_NAME, left: false, ahead: false }]))
    expect(told('quib')).toEqual(temporaryNames('quib').map(() => [{ ...A_TEMPORARY_NAME, left: true, ahead: false }]))
    for (const other of ['zorb-server', 'zorb-serves', 'zorb-renderer', 'zorb-exporter', '/opt/zorb/exports', 'zorb/exports', 'zorb']) expect(readAs(`It is \`${other}\` there.\n`).map(({ form }) => form), other).not.toContain(A_TEMPORARY_NAME.form)
    // The declaration's own words, each as the chats' folder is spelled with it.
    expect(TECH.temporary.read.map((word) => shapes(`${word}-chats-Ab12Cd`))).toEqual(TECH.temporary.read.map(() => [['a kept shape', 'a name in the temporary folder']]))
  })

  it('fails a name of the temporary folder that running code types, with either word, and an earlier one in a page, a comment and a test; holds a copy to the earlier word while the form waits in notYet', () => {
    const typed = ['src/part.ts:1  a name in the temporary folder typed in running code, and no list allows it: take it from src/name.mjs (`TECH.temporary`)']
    for (const word of ['zorb', 'quib']) for (const tech of [FOLLOWS, TEMPORARY_WAITS]) expect(failed(`const PREFIX = '${word}-chats-'\n`, 'src/part.ts', tech), `${word}, ${tech.notYet.length} waiting`).toEqual(typed)
    const copies: [path: string, line: (word: string) => string][] = [
      ['docs/page.md', (word) => `The log is \`${word}-serve-<time>.log\`.\n`],
      ['src/part.ts', (word) => `// Makes \`${word}-chats-…\`.\nexport const one = 1\n`],
      ['src/part.test.ts', (word) => `expect(folder).toBe('/tmp/${word}-chats-Ab12Cd/c1')\n`],
    ]
    const failedIn = (word: string, tech = FOLLOWS) => copies.map(([path, line]) => failed(line(word), path, tech))
    expect(failedIn('quib')).toEqual(copies.map(([path]) => [`${path}:1  an earlier spelling of a name in the temporary folder: \`npm run name\` turns it`]))
    expect(failedIn('zorb')).toEqual(copies.map(() => []))
    expect(failedIn('quib', TEMPORARY_WAITS)).toEqual(copies.map(() => []))
    const ahead = "a name in the temporary folder spelled with today's word, which src/name.mjs does not write that form with yet (`notYet` of `TECH` names it): a copy holds the word that is written"
    expect(failedIn('zorb', TEMPORARY_WAITS)).toEqual(copies.map(([path]) => [`${path}:1  ${ahead}`]))
  })

  it('lets a sentence name an earlier ending of a drawing’s file after today’s, in a page, a comment and a test, and no earlier ending that stands by itself or after other words', () => {
    const excused = (text: string, path: string) => read(text, path, ENDINGS_OF_THE_KEPT_WORD).map(({ kind, of }) => (kind === 'the allowed list' ? of : ''))
    const both = `a diagram's file (.zorb.json or .${KEPT_WORD}.json) is read`
    const copies: [path: string, text: string][] = [
      ['docs/page.md', `${both}.\n`],
      ['src/part.ts', `// ${both}.\nexport const one = 1\n`],
      ['src/part.test.ts', `expect(said).toBe("${both}")\n`],
    ]
    expect(copies.map(([path, text]) => excused(text, path))).toEqual(copies.map(() => ['', "an earlier ending named after today's"]))
    expect(copies.flatMap(([path, text]) => failed(text, path, ENDINGS_OF_THE_KEPT_WORD))).toEqual([])
    // Running code may still type neither: today's ending fails there, whatever stands behind it.
    expect(failed(`const SAID = "${both}"\n`, 'src/part.ts', ENDINGS_OF_THE_KEPT_WORD)).toEqual(["src/part.ts:1  a drawing's ending typed in running code, and no list allows it: take it from src/name.mjs (`TECH.drawing`)"])
    // By itself, behind other words, and behind the ending of another kind of file.
    const alone = [`a diagram's file (.${KEPT_WORD}.json) is read.\n`, `a diagram's file (.zorb.json, or .${KEPT_WORD}.json) is read.\n`, `a file (notes.txt or .${KEPT_WORD}.json) is read.\n`]
    expect(alone.map((text) => failed(text, 'docs/page.md', ENDINGS_OF_THE_KEPT_WORD))).toEqual(alone.map(() => ["docs/page.md:1  an earlier spelling of a drawing's ending: `npm run name` turns it"]))
  })

  /** A made-up declaration in which a variable's name still waits: it is written with the earlier word. */
  const VARIABLE_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['variable'] })
  const A_VARIABLE = { shape: 'a kept shape', form: "a variable's name", tech: 'variable' }

  it('reads a variable’s name of today’s word and of an earlier one as one shape: in capitals before an underscore and a capital or a digit, behind `process.env.` and inside a pattern; the word in small letters before an underscore is none', () => {
    const lines = (word: string) => [`${word}_PORT`, `${word}_3D`, `process.env.${word}_DIR`, `/\`(${word}_[A-Z_]+)=<address>\`/`, `/^(?:${word}_)?PORT$/`]
    const told = (word: string, tech = FOLLOWS) => lines(word).map((line) => read(line, 'docs/page.md', tech).map(({ shape, form, tech: key, left, ahead }) => ({ shape, form, tech: key, left, ahead })))
    expect(told('ZORB')).toEqual(lines('ZORB').map(() => [{ ...A_VARIABLE, left: false, ahead: false }]))
    expect(told('QUIB')).toEqual(lines('QUIB').map(() => [{ ...A_VARIABLE, left: true, ahead: false }]))
    // While the form waits, the earlier word is the one that is written: it is not left, and today's is ahead.
    expect(told('QUIB', VARIABLE_WAITS)).toEqual(lines('QUIB').map(() => [{ ...A_VARIABLE, left: false, ahead: false }]))
    expect(told('ZORB', VARIABLE_WAITS)).toEqual(lines('ZORB').map(() => [{ ...A_VARIABLE, left: false, ahead: true }]))
    // In small letters, or with one capital, the word before an underscore is found and is no variable; before two underscores it is a tool's name.
    expect(['zorb_PORT', 'quib_port', 'Zorb_PORT'].map((line) => read(line).map(({ tech }) => tech))).toEqual([[undefined], [undefined], [undefined]])
    expect(shaped('zorb__open', FOLLOWS)).toEqual([{ shape: 'a kept shape', form: "a tool's name", tech: 'mcpKey' }])
    // The declaration's own heads, each with a variable's own name behind it.
    expect(TECH.variable.read.map((head) => shapes(`${head}PORT`))).toEqual(TECH.variable.read.map(() => [['a kept shape', "a variable's name"]]))
  })

  it('fails a variable’s name that running code types, with either word, and an earlier one in a page, a comment and a test, and holds a copy to the earlier word while the form waits in notYet', () => {
    const typedName = "a variable's name typed in running code, and no list allows it: take it from src/name.mjs (`TECH.variable`)"
    const code = "const port = process.env.ZORB_PORT\nconst before = process.env['QUIB_PORT']\nconst said = 'set QUIB_DIR'\n"
    const typed = [1, 2, 3].map((line) => `src/part.ts:${line}  ${typedName}`)
    expect(failed(code, 'src/part.ts')).toEqual(typed)
    expect(failed(code, 'src/part.ts', VARIABLE_WAITS)).toEqual(typed)
    const copies: [path: string, line: (word: string) => string][] = [
      ['docs/page.md', (word) => `Set \`${word}_PORT\` to another port.\n`],
      ['src/part.ts', (word) => `// Reads ${word}_PORT.\nexport const one = 1\n`],
      ['src/part.test.ts', (word) => `expect(said).toBe('set ${word}_PORT')\n`],
    ]
    expect(copies.map(([path, line]) => failed(line('QUIB'), path))).toEqual(copies.map(([path]) => [`${path}:1  an earlier spelling of a variable's name: \`npm run name\` turns it`]))
    expect(copies.map(([path, line]) => failed(line('ZORB'), path))).toEqual(copies.map(() => []))
    expect(copies.map(([path, line]) => failed(line('QUIB'), path, VARIABLE_WAITS))).toEqual(copies.map(() => []))
    const ahead = "a variable's name spelled with today's word, which src/name.mjs does not write that form with yet (`notYet` of `TECH` names it): a copy holds the word that is written"
    expect(copies.map(([path, line]) => failed(line('ZORB'), path, VARIABLE_WAITS))).toEqual(copies.map(([path]) => [`${path}:1  ${ahead}`]))
  })

  /** A made-up declaration in which the MCP server's key still waits: it is written with the earlier word. */
  const KEY_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['mcpKey'] })
  /** Lines that spell the MCP server's key with a word, each with the shape that the word stands in. */
  const keyed = (word: string): [line: string, form: string][] => [
    [`mcp__${word}__add_shape`, "a tool's name"],
    [`${word}___add_shape`, "a tool's name"],
    [`@${word}/add_shape`, "a tool's name"],
    [`tools: ['@${word}']`, "a tool's name"],
    [`${word}://catalogue`, "a resource's scheme"],
    [`entry.mcpServers.${word}`, "the MCP server's key"],
    [`mcp_servers.${word}.command`, "the MCP server's key"],
    [`gemini --allowed-mcp-server-names ${word} -p <prompt>`, "the MCP server's key"],
    [`claude mcp add ${word} -- node cli/bin.js mcp`, "the MCP server's key"],
    [`{ "mcpServers": { "${word}": { "command": "node" } } }`, "the MCP server's key"],
    [`{ mcpServers: { ${word}: MCP_SERVER } }`, "the MCP server's key"],
    [`{\n  "mcpServers": {\n    "${word}": {\n      "command": "node"`, "the MCP server's key"],
    [`.kiro/agents/${word}.json`, "an agent's profile"],
    [`kiro-cli chat --agent ${word} <prompt>`, "an agent's profile"],
  ]

  it('reads the MCP server’s key, a tool’s name, a resource’s scheme and an agent’s profile of today’s word and of an earlier one, each as one shape: the key behind mcpServers and mcp_servers with a dot, behind Gemini’s option and behind mcp add, and where an entry opens, on one line and over a line’s end', () => {
    const told = (word: string) => keyed(word).map(([line]) => read(line).map(({ shape, form, tech, left, ahead }) => ({ shape, form, tech, left, ahead })))
    const asShaped = (word: string, left: boolean) => keyed(word).map(([, form]) => [{ shape: 'a kept shape', form, tech: 'mcpKey', left, ahead: false }])
    expect(told('zorb')).toEqual(asShaped('zorb', false))
    expect(told('quib')).toEqual(asShaped('quib', true))
    // The declaration's own words, each in every one of those lines.
    expect(TECH.mcpKey.read.map((key) => keyed(key).map(([line]) => shapes(line)))).toEqual(TECH.mcpKey.read.map((key) => keyed(key).map(([, form]) => [['a kept shape', form]])))
  })

  it('fails each of the four that running code types, with either word, and an earlier one in a page, a comment and a test, and holds a copy to the earlier word while the form waits in notYet', () => {
    const four: [form: string, spelled: (word: string) => string][] = [
      ["a tool's name", (word) => `mcp__${word}__add_shape`],
      ["a resource's scheme", (word) => `${word}://catalogue`],
      ["the MCP server's key", (word) => `mcp_servers.${word}.command`],
      ["an agent's profile", (word) => `.kiro/agents/${word}.json`],
    ]
    for (const [form, spelled] of four) {
      const code = `const one = '${spelled('zorb')}'\nconst before = '${spelled('quib')}'\n`
      const typed = [1, 2].map((line) => `src/part.ts:${line}  ${form} typed in running code, and no list allows it: take it from src/name.mjs (\`TECH.mcpKey\`)`)
      expect(failed(code, 'src/part.ts'), form).toEqual(typed)
      expect(failed(code, 'src/part.ts', KEY_WAITS), form).toEqual(typed)
      const copies: [path: string, line: (word: string) => string][] = [
        ['docs/page.md', (word) => `An agent's program says \`${spelled(word)}\`.\n`],
        ['src/part.ts', (word) => `// Reads \`${spelled(word)}\`.\nexport const one = 1\n`],
        ['src/part.test.ts', (word) => `expect(said).toBe('${spelled(word)}')\n`],
      ]
      expect(copies.map(([path, line]) => failed(line('quib'), path)), form).toEqual(copies.map(([path]) => [`${path}:1  an earlier spelling of ${form}: \`npm run name\` turns it`]))
      expect(copies.map(([path, line]) => failed(line('zorb'), path)), form).toEqual(copies.map(() => []))
      expect(copies.map(([path, line]) => failed(line('quib'), path, KEY_WAITS)), form).toEqual(copies.map(() => []))
      const ahead = `${form} spelled with today's word, which src/name.mjs does not write that form with yet (\`notYet\` of \`TECH\` names it): a copy holds the word that is written`
      expect(copies.map(([path, line]) => failed(line('zorb'), path, KEY_WAITS)), form).toEqual(copies.map(([path]) => [`${path}:1  ${ahead}`]))
    }
  })

  it('takes for none of them a key of another object, a word behind another option, the host of a mail address and the host of a link', () => {
    const lines = (word: string) => [`{ servers: { ${word}: MCP_SERVER } }`, `{ "servers": { "${word}": { "command": "node" } } }`, `kiro-cli chat --model ${word} <prompt>`, `write to someone@${word}.example`, `see https://${word}.example/docs`]
    for (const word of ['zorb', 'quib']) expect(lines(word).flatMap((line) => read(line).filter((place) => place.tech === 'mcpKey')), word).toEqual([])
  })

  /** A made-up declaration in which the skill's name still waits: it is written with the earlier word. */
  const SKILL_WAITS = techForms({ word: 'zorb', earlier: ['quib'], notYet: ['skill'] })
  /** Lines that spell the skill's folder or the skill's name with a word, each with the shape that the word stands in and the file that the line is read in. */
  const skilled = (word: string): [line: string, form: string, path: string][] => [
    [`skills/${word}/SKILL.md`, "the skill's folder", 'docs/page.md'],
    [`claude (default): ~/.claude/skills/${word}`, "the skill's folder", 'docs/page.md'],
    [`or a folder: the skill goes into <folder>/${word} (for a project's own skills)`, "the skill's folder", 'docs/page.md'],
    [`/** The folder the skill ends up in: \`…/${word}\`. */`, "the skill's folder", 'cli/part.ts'],
    [`name: ${word}`, "the skill's name", 'docs/page.md'],
    [`---\nname: ${word}\ndescription: what the skill is for\n---\n`, "the skill's name", 'docs/page.md'],
    [`await writeFile(file, '---\\nname: ${word}\\ndescription: edited by hand\\n---\\n')`, "the skill's name", 'cli/part.test.ts'],
    [`expect(frontMatter).toMatch(/^name: ${word}$/m)`, "the skill's name", 'cli/part.test.ts'],
  ]

  it('reads the skill’s folder and the skill’s name of today’s word and of an earlier one, each as one shape: the folder behind skills/ and where a sentence says the folder that the skill goes into, the name behind name: where a line begins, in a page, in a string and in a pattern', () => {
    const told = (word: string) => skilled(word).map(([line, , path]) => read(line, path).map(({ shape, form, tech, left, ahead }) => ({ shape, form, tech, left, ahead })))
    const asShaped = (word: string, left: boolean) => skilled(word).map(([, form]) => [{ shape: 'a kept shape', form, tech: 'skill', left, ahead: false }])
    expect(told('zorb')).toEqual(asShaped('zorb', false))
    expect(told('quib')).toEqual(asShaped('quib', true))
    // The declaration's own words, each in every one of those lines.
    expect(TECH.skill.read.map((name) => skilled(name).map(([line, , path]) => shapes(line, path)))).toEqual(TECH.skill.read.map((name) => skilled(name).map(([, form]) => [['a kept shape', form]])))
  })

  it('fails each of the two that running code types, with either word, and an earlier one in a page, a comment and a test, and holds a copy to the earlier word while the form waits in notYet', () => {
    const two: [form: string, spelled: (word: string) => string][] = [
      ["the skill's folder", (word) => `skills/${word}/SKILL.md`],
      ["the skill's name", (word) => `---\\nname: ${word}\\n---`],
    ]
    for (const [form, spelled] of two) {
      const code = `const one = '${spelled('zorb')}'\nconst before = '${spelled('quib')}'\n`
      const typed = [1, 2].map((line) => `src/part.ts:${line}  ${form} typed in running code, and no list allows it: take it from src/name.mjs (\`TECH.skill\`)`)
      expect(failed(code, 'src/part.ts'), form).toEqual(typed)
      expect(failed(code, 'src/part.ts', SKILL_WAITS), form).toEqual(typed)
      const copies: [path: string, line: (word: string) => string][] = [
        ['docs/page.md', (word) => `The skill is found by \`${spelled(word)}\`.\n`],
        ['src/part.ts', (word) => `// Reads \`${spelled(word)}\`.\nexport const one = 1\n`],
        ['src/part.test.ts', (word) => `expect(said).toBe('${spelled(word)}')\n`],
      ]
      expect(copies.map(([path, line]) => failed(line('quib'), path)), form).toEqual(copies.map(([path]) => [`${path}:1  an earlier spelling of ${form}: \`npm run name\` turns it`]))
      expect(copies.map(([path, line]) => failed(line('zorb'), path)), form).toEqual(copies.map(() => []))
      expect(copies.map(([path, line]) => failed(line('quib'), path, SKILL_WAITS)), form).toEqual(copies.map(() => []))
      const ahead = `${form} spelled with today's word, which src/name.mjs does not write that form with yet (\`notYet\` of \`TECH\` names it): a copy holds the word that is written`
      expect(copies.map(([path, line]) => failed(line('zorb'), path, SKILL_WAITS)), form).toEqual(copies.map(([path]) => [`${path}:1  ${ahead}`]))
    }
  })

  it('takes for neither a word behind another folder’s name, a name behind another key, and name: inside a line', () => {
    const lines = (word: string) => [`plugins/${word}/SKILL.md`, `a folder of skills, in ${word}/SKILL.md`, `title: ${word}`, `nickname: ${word}`, `  name: ${word}`, `Its head says name: ${word}`, `{ name: ${word} }`]
    for (const word of ['zorb', 'quib']) expect(lines(word).flatMap((line) => read(line).filter((place) => place.tech === 'skill')), word).toEqual([])
  })
})

describe('the list of the small word by itself, and running code that types the name', () => {
  const FILE = 'src/ui/part.ts'
  const PAGE = 'docs/page.md'
  const BARE_WORDS = 'scripts/name-bare-words.tsv'
  /**
   * The product's first name, whose command is the small word of the spellings that stay: of that word alone a
   * row may say "the command" or "kept: ". The cases of this list are held for it, whatever today's name is: the
   * command that changes the name leaves this file, the guard's own, as it is.
   */
  const FIRST = nameForms({ display: 'Arch3D', article: 'an', command: 'arch3d' })
  /** A sentence with the display name and a line to type, as running code types them. */
  const TYPED = `const a = 'Start ${FIRST.display} now.'\nconst b = '${FIRST.npx} serve'\n`
  /** What the guard says of the name or the command typed on a line of running code. */
  const typedOn = (line: number, shape: 'the display name' | 'the command') => `${FILE}:${line}  ${shape} typed in running code, and no list allows it: take it from src/name.mjs (\`NAME\`)`
  const TYPED_FAILS = [typedOn(1, 'the display name'), typedOn(2, 'the command')]
  /** A line with the small word by itself, and the letters beside the word, as a row holds them. */
  const BARE = `const a = { name: '${FIRST.command}' }`
  const BESIDE = besideWord(BARE, BARE.indexOf(FIRST.command), FIRST.command.length)
  const KEPT = "kept: the health's name"
  /** A sentence that says the command by itself, as a page and a comment say it. */
  const SAID = `The \`${FIRST.command}\` command.`

  /** What the guard says of one file's text, where `read` gives the lists' texts by their paths. */
  const heldBy = (text: string, read: (path: string) => string | null, path = FILE) => {
    const lists = listsOf(read)
    const places = placesOf(path, text, ['serve'], lists.bare, [FIRST])
    return { places, lists, ...nameFailures({ places, halves: [], lists }) }
  }

  /** The same, with the list of bare words as its text. */
  const held = (text: string, bare = '', path = FILE) => heldBy(text, (asked) => (asked === BARE_WORDS ? bare : null), path)

  it('a place in running code that types the name fails: no row allows it', () => {
    expect(held(TYPED).failures).toEqual(TYPED_FAILS)
    // The list that once held a count for a file is not read: its row allows nothing.
    expect(heldBy(TYPED, (asked) => (asked === 'scripts/name-not-turned.tsv' ? `${FILE}\t1\t1\n` : null)).failures).toEqual(TYPED_FAILS)
    expect(held(`const STACK = '${FIRST.command}-demo-agent'\n`).failures).toEqual([typedOn(1, 'the command')])
    expect(held(`// ${FIRST.display}\nconst a = 'arch3d-solid:'\n`)).toMatchObject({ failures: [], said: [] })
    expect(held(TYPED, '', 'src/ui/part.test.ts')).toMatchObject({ failures: [], said: [] })
  })

  it('fails on the small word by itself in running code, in a comment of it, in a page and in a file that is neither, in a place that no row rules', () => {
    expect(held(`${BARE}\n`).failures).toEqual([expect.stringMatching(/^src\/ui\/part\.ts:1 {2}the small word by itself in running code: /)])
    expect(held(`// ${SAID}\n`).failures).toEqual([expect.stringMatching(/^src\/ui\/part\.ts:1 {2}the small word by itself in a comment: lay this row in /)])
    expect(held(`${SAID}\n`, '', PAGE).failures).toEqual([expect.stringMatching(/^docs\/page\.md:1 {2}the small word by itself in a page: lay this row in /)])
    expect(held(`.mark::after { content: '${FIRST.command}' }\n`, '', 'src/styles/part.css').failures).toEqual([expect.stringMatching(/^src\/styles\/part\.css:1 {2}the small word by itself in another file: lay this row in /)])
    // A test keeps its own letters, in its comments too.
    expect(held(`// ${SAID}\n`, '', 'src/ui/part.test.ts')).toMatchObject({ failures: [], said: [] })
  })

  it('rules a command that is a technical word kept as well: the health’s name is spelled with that word', () => {
    const today = nameForms({ display: 'Zorb', article: 'a', command: 'zorb' })
    const line = `The health answers { "name": "${today.command}" }.`
    const lists = listsOf((asked) => (asked === BARE_WORDS ? `${PAGE}\t${KEPT}\t${line}\n` : null))
    const read = (tech: ReturnType<typeof techForms>) => placesOf(PAGE, `${line}\n`, ['serve'], lists.bare, [today], tech).map(({ shape, form }) => [shape, form])
    expect(read(techForms({ word: 'zorb', earlier: ['quib'], notYet: [] }))).toEqual([['a kept shape', "the health's name"]])
    // A command that is no technical word and not the kept word stays the command, whatever its row says.
    expect(read(techForms({ word: 'kit', earlier: ['quib'], notYet: [] }))).toEqual([['the command', 'bare']])
  })

  it('rules the small word by itself in a comment as in a page: the command, or a spelling that stays', () => {
    const ruledAs = (ruling: string) => held(`// ${SAID}\n`, `${FILE}\t${ruling}\t// ${SAID}\n`)
    expect(ruledAs('the command')).toMatchObject({ places: [{ of: 'a comment', shape: 'the command', form: 'bare', ruling: 'the command' }], failures: [] })
    expect(ruledAs(KEPT)).toMatchObject({ places: [{ of: 'a comment', shape: 'a kept shape', form: "the health's name" }], failures: [] })
  })

  it.each<[ruling: string, shape: string, form: string]>([
    ['the command', 'the command', 'bare'],
    ['the name in small letters', 'the display name', 'in small letters'],
    [KEPT, 'a kept shape', "the health's name"],
  ])('gives a place of a page that is ruled "%s" its shape', (ruling, shape, form) => {
    const { places, failures } = held(`${BARE}\n`, `${PAGE}\t${ruling}\t${BARE}\n`, PAGE)
    expect(places.map((place) => [place.shape, place.form])).toEqual([[shape, form]])
    expect(failures).toEqual([])
  })

  it('rules a bare word of running code a spelling that stays, and nothing else: one that a row rules the command or the name is typed', () => {
    const failures = (ruling: string) => held(`${BARE}\n`, `${FILE}\t${ruling}\t${BARE}\n`).failures
    expect(failures(KEPT)).toEqual([])
    expect(failures('the command')).toEqual([typedOn(1, 'the command')])
    expect(failures('the name in small letters')).toEqual([typedOn(1, 'the display name')])
  })

  it('writes the list a row a line, by the letters beside the word, and drops a row that rules no line', () => {
    const { places, lists, said } = held(`${BARE}\n`, `${FILE}\t${KEPT}\t${BARE}\n${FILE}\t${KEPT}\tconst gone = '${FIRST.command}'\n`)
    expect(said).toEqual([`1 row of ${BARE_WORDS} rules no line any more: write the list anew with \`node scripts/name-guard.mjs --recount\`.`])
    expect(recounted({ places })).toEqual({ [BARE_WORDS]: `${FILE}\t${KEPT}\t${BESIDE}\n` })
    expect(lists.bare.get(FILE)?.size).toBe(2)
  })

  it('writes no row for a new place: the small word by itself fails until a person lays its row by hand, with its family', () => {
    const { places, failures } = held(`${BARE}\n`)
    expect(recounted({ places })).toEqual({ [BARE_WORDS]: '' })
    expect(failures).toEqual([expect.stringMatching(/ with its family in the place of the dots: src\/ui\/part\.ts\tkept: …\t/)])
    expect(failures[0].endsWith(`\t${BESIDE}`)).toBe(true)
    expect(held(`${BARE}\n`, `${FILE}\t${KEPT}\t${BESIDE}\n`)).toMatchObject({ failures: [], said: [] })
  })

  it('asks no row for the names that a manifest holds by their keys, and one for any other bare word of it', () => {
    const manifest = `{\n  "name": "${FIRST.command}",\n  "bin": {\n    "${FIRST.command}": "cli/bin.js"\n  },\n  "keywords": ["${FIRST.command}"]\n}\n`
    expect(held(manifest, '', 'package.json').failures).toEqual([expect.stringMatching(/^package\.json:6 {2}the small word by itself in another file: lay this row in /)])
    expect(held(manifest, '', 'package-lock.json').places.map(({ shape, form, text }) => [shape, form, text === undefined])).toEqual([['the command', 'bare', true], ['the command', 'bare', true], ['the command', 'bare', false]])
  })

  it('rules the small word after a dot in running code by a row, as the word by itself: a key made of the command and a mark that stays look alike', () => {
    const line = 'if (raw.arch3d !== MARK) return null'
    const row = (ruling: string) => `${FILE}\t${ruling}\t${besideWord(line, line.indexOf('arch3d'), 'arch3d'.length)}\n`
    expect(held(`${line}\n`).failures).toEqual([expect.stringMatching(/^src\/ui\/part\.ts:1 {2}the small word after a dot in running code: .* with its family in the place of the dots: src\/ui\/part\.ts\tkept: …\tif \(raw\.arch3d !== MARK\) r$/)])
    expect(held(`${line}\n`, row('kept: a format id or mark'))).toMatchObject({ places: [{ shape: 'a kept shape', form: 'a format id or mark' }], failures: [], said: [] })
    expect(held(`${line}\n`, row('the command')).failures).toEqual([typedOn(1, 'the command')])
    expect(held(`${line}\n`, row("kept: a property's name")).failures).toEqual([expect.stringContaining('names no family that the guard knows')])
    expect(held(`${line}\n`, '', 'src/ui/part.test.ts')).toMatchObject({ places: [{ shape: 'a kept shape', form: "a property's name" }], failures: [], said: [] })
  })

  it('takes after "kept: " a family that the guard knows, and fails by the row that names another', () => {
    expect(held(`${BARE}\n`, `${FILE}\tkept: whatever I like\t${BESIDE}\n`).failures).toEqual([expect.stringMatching(/^scripts\/name-bare-words\.tsv {2}the row of src\/ui\/part\.ts for ".*": "kept: whatever I like" names no family that the guard knows: after "kept: " write one of: /)])
  })

  it('offers and takes a row "kept: " for the kept word alone: the command of another word cannot be a spelling that outlives the name', () => {
    const names = [{ display: 'Newer', command: 'newer' }]
    const failures = (path: string, line: string, bare = '') => {
      const lists = listsOf((asked) => (asked === BARE_WORDS ? bare : null))
      return nameFailures({ places: placesOf(path, `${line}\n`, ['serve'], lists.bare, names), halves: [], lists }).failures
    }
    const rowOf = (path: string, line: string) => `${path}\tkept: the skill's name\t${besideWord(line, line.indexOf('newer'), 'newer'.length)}\n`
    const typed = "const a = { name: 'newer' }"
    const typedFails = [`${FILE}:1  the small word by itself in running code: take it from src/name.mjs: it is the command, and no spelling that outlives the name`]
    expect(failures(FILE, typed)).toEqual(typedFails)
    // A builder who lays the row that an earlier sentence of the guard offered silences nothing.
    expect(failures(FILE, typed, rowOf(FILE, typed))).toEqual(typedFails)
    const said = 'The `newer` command.'
    const saidFails = [`${PAGE}:1  the small word by itself in a page: lay this row in ${BARE_WORDS} with "the command" in the place of the dots: ${PAGE}\t…\t${said}`]
    expect(failures(PAGE, said)).toEqual(saidFails)
    expect(failures(PAGE, said, rowOf(PAGE, said))).toEqual(saidFails)
  })

  it('rules a place by the twelve letters beside its word, so that a turn elsewhere on the line breaks no row', () => {
    const line = (title: string) => `const a = { name: '${FIRST.command}', api: VERSION, title: ${title} }`
    const row = `${FILE}\t${KEPT}\t${besideWord(line("'One'"), line("'One'").indexOf(FIRST.command), FIRST.command.length)}\n`
    expect(row).toBe(`${FILE}\t${KEPT}\t= { name: '${FIRST.command}', api: VERS\n`)
    expect(held(`${line('FIRST.display')}\n`, row)).toMatchObject({ failures: [], said: [] })
    expect(held(`const a = { named: '${FIRST.command}', api: VERSION }\n`, row).failures).toEqual([expect.stringContaining(`lay this row in ${BARE_WORDS} with its family in the place of the dots: ${FILE}\tkept: …\t= { named: '${FIRST.command}', api: VERS`)])
  })

  describe('where the name is its own command, letter for letter', () => {
    const ONE_WORD = [{ display: 'zorb', command: 'zorb' }]
    const TEST = 'src/ui/part.test.ts'
    /** The name in the shape of a line to type (`skill` is one of the command's words here), and the command by itself in a sentence. */
    const NAMED = 'Install the zorb skill first.'
    const BY_ITSELF = 'Type zorb and wait.'
    const rowOf = (path: string, ruling: string, line: string) => `${path}\t${ruling}\t${besideWord(line, line.indexOf('zorb'), 'zorb'.length)}\n`
    const read = (path: string, line: string, bare = '') => placesOf(path, `${line}\n`, ['skill'], listsOf((asked) => (asked === BARE_WORDS ? bare : null)).bare, ONE_WORD)
    const shaped = (path: string, line: string, bare = '') => read(path, line, bare).map(({ shape, form }) => [shape, form])
    const failuresOf = (path: string, line: string, bare = '') => nameFailures({ places: read(path, line, bare), halves: [], lists: listsOf(() => null) }).failures

    it('a row rules any place of it, in a test too, and is read before the shape of the place', () => {
      expect(shaped(PAGE, NAMED)).toEqual([['the command', "before a command's word"]])
      expect(shaped(PAGE, NAMED, rowOf(PAGE, 'the name in small letters', NAMED))).toEqual([['the display name', 'in small letters']])
      expect(shaped(TEST, NAMED, rowOf(TEST, 'the name in small letters', NAMED))).toEqual([['the display name', 'in small letters']])
      expect(shaped(PAGE, BY_ITSELF)).toEqual([['the display name', '']])
      expect(shaped(PAGE, BY_ITSELF, rowOf(PAGE, 'the command', BY_ITSELF))).toEqual([['the command', 'bare']])
      expect(recounted({ places: read(TEST, NAMED, rowOf(TEST, 'the name in small letters', NAMED)) })).toEqual({ [BARE_WORDS]: rowOf(TEST, 'the name in small letters', NAMED) })
    })

    it('the word between two marks fails outside a test until a row says which of the two it is, or that nothing tells', () => {
      const marked = 'The `zorb` command.'
      expect(failuresOf(PAGE, marked)).toEqual([expect.stringMatching(/^docs\/page\.md:1 {2}the small word by itself in a page: lay this row in scripts\/name-bare-words\.tsv with "the command" or "the name in small letters" in the place of the dots /)])
      expect(failuresOf(TEST, marked)).toEqual([])
      expect(failuresOf(PAGE, marked, rowOf(PAGE, 'the command', marked))).toEqual([])
      expect(read(PAGE, marked, rowOf(PAGE, 'the name or the command', marked))).toMatchObject([{ shape: 'the command', form: 'bare', ruling: 'the name or the command' }])
      expect(failuresOf(PAGE, marked, rowOf(PAGE, 'the name or the command', marked))).toEqual([])
      expect(failuresOf(PAGE, 'Start zorb now.')).toEqual([])
    })

    it('running code that types the word fails, in a sentence, in a line to type and between two marks', () => {
      expect(failuresOf(FILE, "const a = 'Start zorb now.'")).toEqual([typedOn(1, 'the display name')])
      expect(failuresOf(FILE, "const a = 'npx zorb serve'")).toEqual([typedOn(1, 'the command')])
      expect(failuresOf(FILE, "const a = { name: 'zorb' }")).toEqual([expect.stringMatching(/^src\/ui\/part\.ts:1 {2}the small word by itself in running code: /)])
    })
  })
})

describe('the name’s two halves side by side', () => {
  /** A made-up name whose command has four letters: the shortest that can be cut with two letters on each side. */
  const names = [{ display: 'Quux', command: 'quux' }]
  const [head, tail] = ['qu', 'ux']
  const putTogether = (path: string, text: string) => putTogetherIn(path, text, names)

  it.each([`const a = '${head}' + '${tail}'`, `const a = ['${head.toUpperCase()}', '${tail}'].join('')`, `const a = \`${head}\${'${tail}'}\``])('are found in running code: %s', (text) => {
    expect(putTogether('src/ui/part.ts', `const before = 1\n${text}\n`)).toEqual([2])
  })

  it('are sought for today’s name where it has four letters or more, cut after two', () => {
    const typed = `const a = '${NAME.command.slice(0, 2)}' + '${NAME.command.slice(2)}'\n`
    expect(putTogetherIn('src/ui/part.ts', typed)).toEqual(NAME.command.length > 3 ? [1] : [])
  })

  it('are not sought for a word of three letters or fewer: no cut leaves two letters on each side', () => {
    expect(putTogetherIn('src/ui/part.ts', "const a = 'or' + 'b'\nconst b = 'o' + 'rb'\n", [{ display: 'Orb', command: 'orb' }])).toEqual([])
  })

  it.each<[what: string, path: string, text: string]>([
    ['in a comment', 'src/ui/part.ts', `// '${head}' + '${tail}'`],
    ['in a test', 'src/ui/part.test.ts', `const a = '${head}' + '${tail}'`],
    ['in a page', 'docs/page.md', `'${head}' + '${tail}'`],
    ['where the first half ends a longer word', 'src/ui/part.ts', `const a = ['se${head}', '${tail}']`],
    ['where plain words stand between them', 'src/ui/part.ts', `const a = '${head} and ${tail}'`],
  ])('are not sought %s', (_what, path, text) => {
    expect(putTogether(path, `${text}\n`)).toEqual([])
  })
})

describe('an earlier name of the product', () => {
  /** A name of today and one that the product had before it, both made up; then the same with today's letters for the earlier one. */
  const NEWER = { display: 'Newer', command: 'newer' }
  const names = [NEWER, { display: 'Olden', command: 'olden' }]
  const said = (text: string, path: string, sought = names) => nameFailures({ places: placesOf(path, text, ['serve'], new Map(), sought), halves: [], lists: listsOf(() => null) })

  it('fails in a copy, with the command that turns it', () => {
    expect(said('Start Olden with `npx olden serve`, not Newer.', 'docs/page.md')).toEqual({ failures: Array.from({ length: 2 }, () => 'docs/page.md:1  an earlier name of the product: `npm run name` turns what is left of it'), said: [] })
  })

  it('fails in running code, where the name is taken from the declaration', () => {
    expect(said("const a = 'Olden'", 'src/ui/part.ts').failures).toContain('src/ui/part.ts:1  an earlier name of the product in running code: take it from src/name.mjs')
  })

  it('is said, and fails nothing, where the kept word stands by itself in a test: it may be the old command or a spelling that stays; in a file that is no source it is ruled', () => {
    const afterToday = [NEWER, { display: 'Arch3D', command: 'arch3d' }]
    expect(said("expect(named()).toBe('arch3d')", 'src/part.test.ts', afterToday)).toEqual({ failures: [], said: [expect.stringMatching(/^1 place of tests holds the small word of an earlier name by itself\. /)] })
    expect(said('{ "mark": "arch3d" }', 'builtin/flow/shapes/part.json', afterToday)).toEqual({ failures: [expect.stringMatching(/^builtin\/flow\/shapes\/part\.json:1 {2}the small word by itself in another file: lay this row in /)], said: [] })
    expect(said("expect(named()).toBe('olden')", 'src/part.test.ts').failures).toEqual(['src/part.test.ts:1  an earlier name of the product: `npm run name` turns what is left of it'])
  })

  it('leaves the word of an earlier name that was its own command between two marks in a test, turns it where a row rules it one of the two, and turns it by its shape elsewhere', () => {
    const afterOneWord = [NEWER, { display: 'zorb', command: 'zorb' }]
    const line = "expect(named()).toBe('zorb')"
    const rowOf = (ruling: string) => `src/part.test.ts\t${ruling}\t${besideWord(line, line.indexOf('zorb'), 'zorb'.length)}\n`
    const places = (text: string, path: string, bare = '') => placesOf(path, text, ['serve'], listsOf((asked) => (asked === 'scripts/name-bare-words.tsv' ? bare : null)).bare, afterOneWord)
    expect(places(line, 'src/part.test.ts').map(writerTurns)).toEqual([false])
    expect(nameFailures({ places: places(line, 'src/part.test.ts'), halves: [], lists: listsOf(() => null) })).toEqual({ failures: [], said: [expect.stringMatching(/^1 place of tests holds the small word of an earlier name by itself\. /)] })
    expect(places(line, 'src/part.test.ts', rowOf('the command')).map((place) => [place.shape, writerTurns(place)])).toEqual([['the command', true]])
    expect(places(line, 'src/part.test.ts', rowOf('the name in small letters')).map((place) => [place.shape, writerTurns(place)])).toEqual([['the display name', true]])
    expect(places(line, 'src/part.test.ts', rowOf('the name or the command')).map(writerTurns)).toEqual([false])
    expect(places('Start zorb with `zorb serve`.', 'docs/page.md').map((place) => [place.shape, writerTurns(place)])).toEqual([['the display name', true], ['the command', true]])
  })

  it('asks, of two names with one command, the one that is that word itself first: its shapes and its rows tell the name from the command, where the other would take every place of the small word for its command', () => {
    // A name lost its capitals, and then the product got another name.
    const afterLowered = [NEWER, { display: 'Zorb', command: 'zorb' }, { display: 'zorb', command: 'zorb' }]
    const read = (text: string, path: string, sought: typeof afterLowered, bare = '') =>
      placesOf(path, text, ['serve'], listsOf((asked) => (asked === 'scripts/name-bare-words.tsv' ? bare : null)).bare, sought).map((place) => [place.shape, Boolean(place.earlier), writerTurns(place)])
    expect(read('Start zorb with `zorb serve`, as Zorb does.', 'docs/page.md', afterLowered)).toEqual([['the display name', true, true], ['the command', true, true], ['the display name', true, true]])
  })

  it.each<[what: string, longer: string, text: string]>([
    ['its last word', 'Zorb Works', 'Zorb works without one, and the page of Zorb\nworks says so.'],
    ['its first word', 'Local Zorb', 'A local Zorb is enough: start the local\nZorb here.'],
    ['its first and its last word at once', 'Local Zorb Works', 'A local Zorb works here: start the local\nZorb works there.'],
  ])('reads a name of several words that lost %s as the shorter name where that word stands beside it as an ordinary word: nothing fails there, and a later change turns the place', (_what, longer, text) => {
    const shorter = [{ display: 'Zorb', command: 'zorb' }, { display: longer, command: 'zorb' }]
    const read = (sought: typeof shorter) => placesOf('docs/page.md', text, ['serve'], new Map(), sought)
    expect(read(shorter).map(({ index, word, shape, earlier }) => [text.slice(index, index + word.length), shape, Boolean(earlier)])).toEqual(Array.from({ length: 2 }, () => ['Zorb', 'the display name', false]))
    expect(nameFailures({ places: read(shorter), halves: [], lists: listsOf(() => null) })).toEqual({ failures: [], said: [] })
    expect(read([NEWER, ...shorter]).map((place) => [place.word, writerTurns(place)])).toEqual([['Zorb', true], ['Zorb', true]])
  })

  it.each<[what: string, display: string]>([
    ['is a word of the command line', 'Zorb Serve'],
    ['begins one', 'Zorb Ser'],
  ])('reads a line to type as the command where the command and the word behind it spell the letters of a name of several words, whose second word %s: nothing fails, and a later change turns the command and leaves the word', (_what, display) => {
    const names = [{ display, command: 'zorb' }]
    const text = `Run \`zorb serve --port 0\`, or zorb\n  serve. ${display} draws.`
    const read = (sought: typeof names) => placesOf('docs/page.md', text, ['serve'], new Map(), sought)
    expect(read(names).map(({ word, shape, form }) => [word, shape, form])).toEqual([...Array.from({ length: 2 }, () => ['zorb', 'the command', "before a command's word"]), [display, 'the display name', '']])
    expect(nameFailures({ places: read(names), halves: [], lists: listsOf(() => null) })).toEqual({ failures: [], said: [] })
    expect(read([NEWER, ...names]).map((place) => [place.word, writerTurns(place)])).toEqual([['zorb', true], ['zorb', true], [display, true]])
  })

  it('reads the command so in every shape of a line to type: as a launcher, after npx, in a path of an installation, and where a comment’s line ends between the command and its word', () => {
    const names = [{ display: 'Zorb Serve', command: 'zorb' }]
    const read = (text: string, path: string) => placesOf(path, text, ['serve'], new Map(), names).map(({ word, shape, form }) => [word, shape, form])
    expect(read('Run `./zorb serve`, `npx zorb serve` or `/opt/zorb-1.0.0/zorb serve`.', 'docs/page.md')).toEqual([
      ['zorb', 'the command', 'as a launcher'],
      ['zorb', 'the command', 'after npx'],
      ['zorb', 'the command', 'before a version'],
      ['zorb', 'the command', 'in a made-up path of an installation'],
    ])
    expect(read('/**\n * The flags of "zorb\n * serve" give them.\n */\nexport const flags = 1\n', 'src/part.ts')).toEqual([['zorb', 'the command', 'bare']])
    // A word that is not typed with the command stays the name's: the letters of the name, in no shape.
    expect(read('Run `./zorb served`.', 'docs/page.md')).toEqual([['zorb', 'the command', 'as a launcher']])
    expect(placesOf('docs/page.md', 'Open `./zorb works`.', ['serve'], new Map(), [{ display: 'Zorb Works', command: 'zorb' }]).map(({ word, shape }) => [word, shape])).toEqual([['zorb works', 'no shape']])
  })

  it('reads a sentence that writes such a name in small letters before a word of the command line as a line to type too: nothing around the two words tells the one from the other', () => {
    expect(placesOf('docs/page.md', 'Then the zorb serve window opens.', ['serve'], new Map(), [{ display: 'Zorb Serve', command: 'zorb' }]).map(({ shape, form }) => [shape, form])).toEqual([['the command', "before a command's word"]])
  })

  it('finds a name of several words only where its last word ends: before more letters the same letters are not that name', () => {
    const names = [{ display: 'Zorb Works', command: 'zorb' }]
    expect(placesOf('docs/page.md', 'A Zorb Workshop, and Zorb Works.', [], new Map(), names).map(({ word, shape }) => [word, shape])).toEqual([['Zorb', 'no shape'], ['Zorb Works', 'the display name']])
  })

  it('takes for today’s command what an earlier name that was its own command says is the command, where today’s name has that command: the places of the name are the earlier name’s, and are turned', () => {
    // A name that is its own command was given a capital.
    const afterCapital = [{ display: 'Zorb', command: 'zorb' }, { display: 'zorb', command: 'zorb' }]
    const read = (text: string, path: string, bare = '') =>
      placesOf(path, text, ['serve'], listsOf((asked) => (asked === 'scripts/name-bare-words.tsv' ? bare : null)).bare, afterCapital).map((place) => [place.shape, Boolean(place.earlier), writerTurns(place)])
    expect(read('Start zorb with `zorb serve`, as Zorb does.', 'docs/page.md')).toEqual([['the display name', true, true], ['the command', false, false], ['the display name', false, false]])
    // A row is read before the hand-over: the name in the shape of a line to type is the earlier name's, the command by itself today's.
    const named = 'Install the zorb serve skill.'
    const rowOf = (path: string, ruling: string, line: string) => `${path}\t${ruling}\t${besideWord(line, line.indexOf('zorb'), 'zorb'.length)}\n`
    expect(read(named, 'docs/page.md')).toEqual([['the command', false, false]])
    expect(read(named, 'docs/page.md', rowOf('docs/page.md', 'the name in small letters', named))).toEqual([['the display name', true, true]])
    const typed = 'Type zorb and wait.'
    expect(read(typed, 'docs/page.md', rowOf('docs/page.md', 'the command', typed))).toEqual([['the command', false, false]])
    // Between two marks nothing tells: with no row, and with a row that says so, the word stays the earlier name's, and is left.
    const marked = "expect(named()).toBe('zorb')"
    expect(read(marked, 'src/part.test.ts')).toEqual([['the command', true, false]])
    expect(read(marked, 'src/part.test.ts', rowOf('src/part.test.ts', 'the name or the command', marked))).toEqual([['the command', true, false]])
    expect(nameFailures({ places: placesOf('src/part.test.ts', marked, ['serve'], new Map(), afterCapital), halves: [], lists: listsOf(() => null) })).toEqual({ failures: [], said: [expect.stringMatching(/^1 place of tests holds the small word of an earlier name by itself\. /)] })
  })

  it('says of the small word by itself, after a name that was its own command got a capital, that the command turns it into the name, and how a place that means the command is kept from that', () => {
    const afterCapital = [{ display: 'Zorb', command: 'zorb' }, { display: 'zorb', command: 'zorb' }]
    const failed = (text: string) => nameFailures({ places: placesOf('docs/page.md', text, ['serve'], new Map(), afterCapital), halves: [], lists: listsOf(() => null) }).failures
    expect(failed('Then zorb draws it.')).toEqual(['docs/page.md:1  an earlier name of the product: `npm run name` turns what is left of it, into the name: where the command is meant here, write it as a line to type has it, or lay its row ("the command") in scripts/name-bare-words.tsv first'])
    // Between two marks the row is asked for, and the reason is the earlier name's: today's name is not its own command.
    expect(failed('Type `zorb` and wait.')).toEqual([expect.stringContaining('in the place of the dots (an earlier name was its own command, and between two marks nothing tells which of the two stands here): docs/page.md\t…\t')])
  })

  it('says the kept word by itself in running code once, after the name has changed: with both of its ways out', () => {
    const afterToday = [NEWER, { display: 'Arch3D', command: 'arch3d' }]
    expect(said("const tool = 'arch3d'", 'src/ui/part.ts', afterToday).failures).toEqual([expect.stringMatching(/^src\/ui\/part\.ts:1 {2}the small word by itself in running code: where it is the command, take it from src\/name\.mjs; where it outlives the name, lay this row in /)])
  })

  it('says nothing of the command of an earlier name where it is a key of `bin` in a manifest: the copies’ check holds it there, and it keeps working', () => {
    const manifest = '{\n  "name": "newer",\n  "bin": {\n    "newer": "cli/bin.js",\n    "olden": "cli/bin.js"\n  }\n}\n'
    expect(said(manifest, 'package.json')).toEqual({ failures: [], said: [] })
    expect(placesOf('package.json', manifest, [], new Map(), names).map((place) => [place.word, place.held, writerTurns(place)])).toEqual([['newer', true, false], ['newer', true, false], ['olden', true, false]])
  })

  it('says nothing of the declaration, which holds the earlier names themselves', () => {
    expect(said("export const EARLIER = Object.freeze([\n  { display: 'Olden', article: 'an', command: 'olden' },\n])", 'src/name.mjs')).toEqual({ failures: [], said: [] })
  })

  it('lets a spelling that outlives the name stand after the name has changed', () => {
    expect(said('an export keyed arch3d-solid:1', 'docs/page.md', [NEWER, { display: 'Arch3D', command: 'arch3d' }])).toEqual({ failures: [], said: [] })
  })
})

describe('the links of the pages to their headings', () => {
  it.each<[heading: string, anchor: string]>([
    ['## Run it', 'run-it'],
    [`# The \`${NAME.command}\` command`, `the-${NAME.command}-command`],
    ['## Start it and check it: `start`, `doctor`', 'start-it-and-check-it-start-doctor'],
    ['### A recorded run (`run --import`)', 'a-recorded-run-run---import'],
    ['## What is [not](other.md) there yet?  ', 'what-is-not-there-yet'],
    ['## Élan_vital 2', 'élan_vital-2'],
  ])('make of the heading "%s" the anchor %s, as GitHub does', (heading, anchor) => {
    expect(anchorsOf(`${heading}\n`)).toEqual([anchor])
  })

  it('give a second heading of the same words -1, and take a line of a fenced block for no heading', () => {
    expect(anchorsOf('# One\n\n## Two\n\n```sh\n# not this\n```\n\n## Two\n')).toEqual(['one', 'two', 'two-1'])
  })

  it('fail where a link names a heading that its page does not have, on its own page or on another', () => {
    const pages = new Map([
      ['docs/one.md', '# One\n[own](#one) [none](#two) [other](two.md#three) [gone](two.md#four)\n[a site](https://example.com/#five) [no page of these](../README.md#six)\n'],
      ['docs/two.md', '# Three\n'],
    ])
    expect(linksToHeadings(pages)).toEqual({ sum: 4, broken: ['docs/one.md:2  the link to #two: docs/one.md has no heading with this anchor', 'docs/one.md:2  the link to two.md#four: docs/two.md has no heading with this anchor'] })
  })
})

/** A file of this checkout as text, or null where it is not there. */
const here = (path: string) => {
  try {
    return readFileSync(join(ROOT, path), 'utf8')
  } catch {
    return null
  }
}

/** This checkout's files, but for one whose text is changed. */
const withChanged = (changed: string, change: (text: string) => string | null) => (path: string) => (path === changed ? change(here(path) ?? '') : here(path))

/** The release workflow, as a path and as a pattern says it, and the line where it names the package that it publishes. */
const WORKFLOW = '.github/workflows/release.yml'
const WORKFLOW_SAID = WORKFLOW.replaceAll('.', '\\.')
const PACKAGE_LINE = (here(WORKFLOW) ?? '').split('\n').findIndex((line) => /^\s*PACKAGE:/.test(line)) + 1

describe('the copies that no build writes', () => {
  it('say what the declaration says', () => {
    expect(copyFailures(here)).toEqual([])
  })

  it.each<[what: string, path: string, change: (text: string) => string | null, failure: RegExp]>([
    ['the package’s name', 'package.json', (text) => text.replace(`"name": "${NAME.command}"`, '"name": "other"'), /^package\.json:2 {2}the package's name: write "[a-z0-9-]+", the command of src\/name\.mjs$/],
    ['a second key of `bin`', 'package.json', (text) => text.replace('"bin": {', '"bin": {\n    "other": "cli/bin.js",'), /^package\.json:\d+ {2}the keys of "bin": write "[a-z0-9-]+", the command of src\/name\.mjs, first, and after it (?:no other$|none but )/],
    ['the lock’s first name', 'package-lock.json', (text) => text.replace(`"name": "${NAME.command}"`, '"name": "other"'), /^package-lock\.json:2 {2}the package's name: write /],
    ['the lock’s second name', 'package-lock.json', (text) => text.replace(`      "name": "${NAME.command}"`, '      "name": "other"'), /^package-lock\.json:8 {2}the package's name: write /],
    ['the lock’s key of `bin`', 'package-lock.json', (text) => text.replace(`"${NAME.command}": "cli/bin.js"`, '"other": "cli/bin.js"'), /^package-lock\.json:\d+ {2}the keys of "bin": write /],
    ['the page’s title', 'index.html', (text) => text.replace(`<title>${NAME.display}</title>`, '<title>Other</title>'), /^index\.html:8 {2}the title: write \S/],
    ['the beginning of the page’s description', 'index.html', (text) => text.replace(`content="${NAME.display}`, 'content="Other'), /^index\.html:7 {2}the description: begin it with \S/],
    [
      'the skill’s name',
      `skills/${TECH.skill.written}/SKILL.md`,
      (text) => text.replace(/^name:.*$/m, 'name: other'),
      new RegExp(`^skills/${TECH.skill.written}/SKILL\\.md:\\d+ {2}the skill's name: write ${TECH.skill.written}, as src/name\\.mjs writes it \\(\`TECH\\.skill\`\\): agents know the skill by it, and its folder has that name$`),
    ],
    ['an import of the declaration', 'src/name.mjs', (text) => `import { other } from './other.mjs'\n${text}`, /^src\/name\.mjs:1 {2}an import: the declaration imports nothing/],
    ['a sentence of the declaration’s file that types the name', 'src/name.mjs', (text) => `${text}export const said = '${NAME.display} could not open the file.'\n`, /^src\/name\.mjs:\d+ {2}the name in letters beside its declaration: /],
    ['a comment of the declaration’s file that types the command', 'src/name.mjs', (text) => `// Start it with ${NAME.command} serve.\n${text}`, /^src\/name\.mjs:1 {2}the name in letters beside its declaration: /],
    ['a second place of the declaration’s file that types the name of the package at npm', 'src/name.mjs', (text) => `${text}export const again = '${NPM_PACKAGE}'\n`, /^src\/name\.mjs:\d+ {2}the name in letters beside its declaration: /],
    ['the name typed in the declaration’s types', 'src/name.d.mts', (text) => `${text}export const said: '${NAME.display} could not open the file.'\n`, /^src\/name\.d\.mts:\d+ {2}the name in letters beside its declaration: /],
    ['the release workflow’s package under another name', WORKFLOW, (text) => text.replace(`PACKAGE: '${NPM_PACKAGE}'`, "PACKAGE: '@other/thing'"), new RegExp(`^${WORKFLOW_SAID}:${PACKAGE_LINE} {2}the package's name at npm: write PACKAGE: '${NPM_PACKAGE}', the \`NPM_PACKAGE\` of src/name\\.mjs: `)],
    ['the release workflow’s package named as the command alone', WORKFLOW, (text) => text.replace(`PACKAGE: '${NPM_PACKAGE}'`, `PACKAGE: ${NAME.command}`), new RegExp(`^${WORKFLOW_SAID}:${PACKAGE_LINE} {2}the package's name at npm: write PACKAGE: '${NPM_PACKAGE}'`)],
    ['a release workflow without its line of the package', WORKFLOW, (text) => text.replace(/^[ \t]*PACKAGE:.*\n/m, ''), new RegExp(`^${WORKFLOW_SAID}:1 {2}the package's name at npm: write PACKAGE: '${NPM_PACKAGE}'`)],
    ['another scoped package after `npm install` in the README', 'README.md', (text) => text.replace(`npm install ${NPM_PACKAGE}`, 'npm install @other/thing'), new RegExp(`^README\\.md:\\d+ {2}the package after npm install: write ${NPM_PACKAGE}, the \`NPM_PACKAGE\` of src/name\\.mjs$`)],
    ['another scoped package after `npm install -g` in the README', 'README.md', (text) => text.replace(`npm install -g ${NPM_PACKAGE}`, 'npm install -g @other/thing'), new RegExp(`^README\\.md:\\d+ {2}the package after npm install: write ${NPM_PACKAGE}, `)],
    ['a copy that is gone', 'index.html', () => null, /^index\.html:1 {2}the file is not there/],
    ['a manifest that is no JSON', 'package.json', () => '{', /^package\.json:1 {2}the file cannot be read as what it is/],
    ['a manifest with a comma left before a closing brace, at the line where its reader stopped', 'package.json', () => '{\n  "bin": {\n    "one": "cli/bin.js",\n  }\n}\n', /^package\.json:4 {2}the file cannot be read as what it is/],
  ])('fail, with the file, the line and what to write, on %s', (_what, path, change, failure) => {
    expect(copyFailures(withChanged(path, change))).toEqual([expect.stringMatching(failure)])
  })

  it('take the command of an earlier name as a key of `bin` after today’s, where it keeps working, and no other word', () => {
    const names = [NAME, ...EARLIER, { command: 'olden' }]
    const withKey = (key: string) => withChanged('package.json', (text) => text.replace(`"${NAME.command}": "cli/bin.js"`, `"${NAME.command}": "cli/bin.js",\n    "${key}": "cli/bin.js"`))
    expect(copyFailures(here, names)).toEqual([])
    expect(copyFailures(withKey('olden'), names)).toEqual([])
    expect(copyFailures(withKey('other'), names)).toEqual([expect.stringMatching(/^package\.json:\d+ {2}the keys of "bin": write "[a-z0-9-]+", the command of src\/name\.mjs, first, and after it none but .*"olden": the command of an earlier name, which keeps working$/)])
    expect(copyFailures(withKey('olden'))).toEqual([expect.stringMatching(/^package\.json:\d+ {2}the keys of "bin": write /)])
  })
})

describe('the guard on the files that git tracks', () => {
  let walk: NamesWalked | NotWalked | undefined

  /** One walk for all the cases. Where there is no checkout to walk, the case is skipped and says why. */
  const walkedOrSkip = (context: TestContext): NamesWalked => {
    walk ??= walkNames()
    return 'skipped' in walk ? context.skip(walk.skipped) : walk
  }

  it('finds the name where it is declared, and gives every place a kind and a shape', (context) => {
    const { places, read } = walkedOrSkip(context)
    // Reading nothing is no pass: the walk read at least the declaration, the guard and this file.
    expect(read).toEqual(expect.arrayContaining(['src/name.mjs', 'scripts/name-guard.mjs', 'src/nameGuard.test.ts']))
    expect(places.filter((place) => place.kind === 'the declaration').length).toBeGreaterThan(0)
    expect(places.filter((place) => !['the declaration', 'code that runs', 'a copy', 'the allowed list'].includes(place.kind) || !['the display name', 'the command', "a heading's anchor", 'a kept shape', 'no shape'].includes(place.shape))).toEqual([])
  })

  it('holds every place of this checkout to the declaration, and its allowed list has no idle row: with the places of the changelog left out, the two rows that are there for it alone excuse nothing', (context) => {
    const walked = walkedOrSkip(context)
    expect(nameFailures(walked).failures).toEqual([])
    // A release writes the changelog anew, so the list is counted without that page: whatever it spells, the same two lines.
    expect(idleAllowed(walked.places.filter((place) => place.path !== 'docs/changelog.md'))).toEqual([
      expect.stringContaining('row "an earlier spelling in the changelog": it excuses nothing'),
      expect.stringContaining(`row "${HANDLES_EARLIER_NAME}", its spelling \`window.__arch3d\` still works: it excuses nothing`),
    ])
  })

  it('finds the debug handle’s earlier name in five places of the code of this checkout and in no other: where the app hangs it, twice where the server’s export looks for it, and in the two rows that hold those', (context) => {
    const places = walkedOrSkip(context).places.filter((place) => place.kind === 'the allowed list' && place.of === HANDLES_EARLIER_NAME && place.path !== 'docs/changelog.md')
    expect(places.map((place) => place.path).sort()).toEqual(['server/render.names.test.ts', 'server/render.ts', 'server/render.ts', 'src/app/boot.test.ts', 'src/app/boot.ts'])
  })

  it('finds keys of the browser in the copies of this checkout, each with today’s word, and none that running code types', (context) => {
    const keys = walkedOrSkip(context).places.filter((place) => place.tech === 'browserPrefix')
    const copies = keys.filter((place) => place.kind === 'a copy')
    expect(copies.length).toBeGreaterThan(0)
    expect(copies.filter((place) => place.word.toLowerCase() !== TECH.word).map(placeLine)).toEqual([])
    expect(keys.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('finds the MCP server’s key, the tools’ names and the resources’ scheme in the copies of this checkout, and none that running code types', (context) => {
    const places = walkedOrSkip(context).places.filter((place) => place.tech === 'mcpKey')
    for (const form of ["the MCP server's key", "a tool's name", "a resource's scheme"]) expect(places.filter((place) => place.form === form && place.kind === 'a copy').length, form).toBeGreaterThan(0)
    expect(places.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('finds the skill’s folder and the skill’s name in the copies of this checkout, each with today’s word, and none that running code types', (context) => {
    const places = walkedOrSkip(context).places.filter((place) => place.tech === 'skill')
    const copies = places.filter((place) => place.kind === 'a copy')
    for (const form of ["the skill's folder", "the skill's name"]) expect(copies.filter((place) => place.form === form).length, form).toBeGreaterThan(0)
    expect(copies.filter((place) => place.word.toLowerCase() !== TECH.word).map(placeLine)).toEqual([])
    expect(places.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('finds a drawing’s ending in the copies of this checkout, each with today’s word, and none that running code types', (context) => {
    const endings = walkedOrSkip(context).places.filter((place) => place.tech === 'drawing')
    const copies = endings.filter((place) => place.kind === 'a copy')
    expect(copies.length).toBeGreaterThan(0)
    expect(copies.filter((place) => place.word.toLowerCase() !== TECH.word).map(placeLine)).toEqual([])
    expect(endings.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('finds a variable’s name in the copies of this checkout, each with today’s word, and none that running code types', (context) => {
    const names = walkedOrSkip(context).places.filter((place) => place.tech === 'variable')
    const copies = names.filter((place) => place.kind === 'a copy')
    expect(copies.length).toBeGreaterThan(0)
    expect(copies.filter((place) => place.word.toLowerCase() !== TECH.word).map(placeLine)).toEqual([])
    expect(names.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('finds a starter’s mark file and a starter’s drawing in the copies of this checkout, each with the word that the form is written with, and none that running code types', (context) => {
    const places = walkedOrSkip(context).places.filter((place) => place.tech === 'starterMark')
    const written = TECH.notYet.includes('starterMark') ? TECH.earlier[0] : TECH.word
    for (const form of ["a starter's mark file", "a starter's drawing"]) {
      const copies = places.filter((place) => place.form === form && place.kind === 'a copy')
      expect(copies.length, form).toBeGreaterThan(0)
      expect(copies.filter((place) => place.word.toLowerCase() !== written).map(placeLine), form).toEqual([])
    }
    expect(places.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('finds a trace’s word and the page’s handle in the copies of this checkout, each with the word that its form is written with, and none that running code types', (context) => {
    const walked = walkedOrSkip(context).places
    for (const [key, form] of [['traceWord', "a trace's word"], ['pageHandle', "the page's handle"]] as const) {
      const places = walked.filter((place) => place.tech === key)
      const written = TECH.notYet.includes(key) ? TECH.earlier[0] : TECH.word
      const copies = places.filter((place) => place.kind === 'a copy')
      expect(copies.filter((place) => place.form === form).length, form).toBeGreaterThan(0)
      expect(copies.filter((place) => place.word.toLowerCase() !== written).map(placeLine), form).toEqual([])
      expect(places.filter((place) => place.kind === 'code that runs').map(placeLine), form).toEqual([])
    }
  })

  it('finds a run’s ending in the copies of this checkout, each with the word that the form is written with, and none that running code types', (context) => {
    const endings = walkedOrSkip(context).places.filter((place) => place.tech === 'run')
    const written = TECH.notYet.includes('run') ? TECH.earlier[0] : TECH.word
    const copies = endings.filter((place) => place.kind === 'a copy')
    expect(copies.length).toBeGreaterThan(0)
    expect(copies.filter((place) => place.word.toLowerCase() !== written).map(placeLine)).toEqual([])
    expect(endings.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('finds the note of start in the copies of this checkout, each with the word that the form is written with, and none that running code types', (context) => {
    const places = walkedOrSkip(context).places.filter((place) => place.tech === 'startNote')
    const written = TECH.notYet.includes('startNote') ? TECH.earlier[0] : TECH.word
    const copies = places.filter((place) => place.kind === 'a copy')
    expect(copies.length).toBeGreaterThan(0)
    expect(copies.filter((place) => place.word.toLowerCase() !== written).map(placeLine)).toEqual([])
    expect(places.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('finds an extension’s ending in the copies of this checkout, each with the word that the form is written with, and none that running code types', (context) => {
    const endings = walkedOrSkip(context).places.filter((place) => place.tech === 'extension')
    const written = TECH.notYet.includes('extension') ? TECH.earlier[0] : TECH.word
    const copies = endings.filter((place) => place.kind === 'a copy')
    expect(copies.length).toBeGreaterThan(0)
    expect(copies.filter((place) => place.word.toLowerCase() !== written).map(placeLine)).toEqual([])
    expect(endings.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('finds a pack’s small file in the copies of this checkout, each with the word that the form is written with, and none that running code types', (context) => {
    const names = walkedOrSkip(context).places.filter((place) => place.tech === 'packFile')
    const written = TECH.notYet.includes('packFile') ? TECH.earlier[0] : TECH.word
    const copies = names.filter((place) => place.kind === 'a copy')
    expect(copies.length).toBeGreaterThan(0)
    expect(copies.filter((place) => place.word.toLowerCase() !== written).map(placeLine)).toEqual([])
    expect(names.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('finds the names of the temporary folder in the copies of this checkout, each with the word that the form is written with, and none that running code types', (context) => {
    const names = walkedOrSkip(context).places.filter((place) => place.tech === 'temporary')
    const written = TECH.notYet.includes('temporary') ? TECH.earlier[0] : TECH.word
    const copies = names.filter((place) => place.kind === 'a copy')
    expect(copies.length).toBeGreaterThan(0)
    expect(copies.filter((place) => place.word.toLowerCase() !== written).map(placeLine)).toEqual([])
    expect(names.filter((place) => place.kind === 'code that runs').map(placeLine)).toEqual([])
  })

  it('names every tracked file of an extension with the ending that the declaration writes, a person’s own diagrams apart', (context) => {
    const files = walkedOrSkip(context).tracked.filter((path) => !path.startsWith('diagrams/') && TECH.extension.read.some((end) => path.endsWith(end)))
    expect(files.length).toBeGreaterThan(0)
    expect(files.filter((path) => !path.endsWith(TECH.extension.written))).toEqual([])
  })

  it('reads a file’s own name as a copy’s text: a pack’s small file, an example of an extension and a file under the skill’s folder that are named with an earlier word are named, each with its form; one named with today’s word, a drawing of an older build, a file named after the product and a file that is not published are not', () => {
    // The kept word is an earlier word of this declaration, so that a drawing of an older build is named with one.
    const madeUp = techForms({ word: 'zorb', earlier: ['quib', KEPT_WORD], notYet: [] })
    const [today, before] = [0, 1].map((nth) => ({ pack: madeUp.packFile.read[nth], end: madeUp.extension.read[nth], skill: madeUp.skill.read[nth] }))
    const named = (paths: string[]) => namesLeft(paths, undefined, madeUp).map(({ path, form, places }) => [path, form, places.map(({ word }) => word)])
    expect(named([`builtin/kiro/${before.pack}`, `src/extend/view/examples/costs${before.end}`, `skills/${before.skill}/references/cli.md`, `skills/${before.skill}/${before.pack}`])).toEqual([
      [`builtin/kiro/${before.pack}`, "a pack's small file", ['quib']],
      [`src/extend/view/examples/costs${before.end}`, "an extension's ending", ['quib']],
      [`skills/${before.skill}/references/cli.md`, "the skill's folder", ['quib']],
      [`skills/${before.skill}/${before.pack}`, "the skill's folder", ['quib', 'quib']],
    ])
    const notNamed = [
      `builtin/kiro/${today.pack}`,
      `src/extend/view/examples/costs${today.end}`,
      `skills/${today.skill}/SKILL.md`,
      `src/persistence/testing/old/tiny${madeUp.drawing.read[2]}`,
      'src/samples/factory/howArch3dIsBuilt.ts',
      `docs/how-${NAME.command}-is-built.md`,
      `docs/design/${before.pack}`,
    ]
    expect(named(notNamed)).toEqual([])
    // The same drawing in a folder that no row of the allowed list names.
    expect(named([`src/samples/tiny${madeUp.drawing.read[2]}`])).toEqual([[`src/samples/tiny${madeUp.drawing.read[2]}`, "a drawing's ending", [KEPT_WORD]]])
  })

  it('names no tracked file of this checkout with an earlier word, and no line that a hand turns', (context) => {
    const walked = walkedOrSkip(context)
    expect(namesLeft(walked.tracked)).toEqual([])
    expect(walked.places.filter(handTurns).map(placeLine)).toEqual([])
  })

  it('names no file of a person’s own diagrams: a drawing, a run, an extension, the note of start and a pack’s small file under diagrams/ that are named with an earlier word are not named, and the guard says nothing of them', () => {
    const madeUp = techForms({ word: 'zorb', earlier: ['quib'], notYet: [] })
    const [drawing, run, extension, startNote, packFile] = [madeUp.drawing, madeUp.run, madeUp.extension, madeUp.startNote, madeUp.packFile].map((form) => form.read[1])
    const own = [`diagrams/checkout${drawing}`, `diagrams/checkout${run}`, `diagrams/extensions/costs${extension}`, `diagrams/${startNote}`, `diagrams/packs/mine/${packFile}`]
    expect(namesLeft(own, undefined, madeUp)).toEqual([])
    expect(byHandFailures({ tracked: own, places: [] }, madeUp)).toEqual([])
    // The folder alone leaves them out: the same names under another folder are named.
    const elsewhere = own.map((path) => `docs/${path}`)
    expect(namesLeft(elsewhere, undefined, madeUp).map(({ path }) => path)).toEqual(elsewhere)
  })

  it('finds the heading of each link of this checkout’s pages', (context) => {
    const { links } = walkedOrSkip(context)
    expect(links.sum).toBeGreaterThan(0)
    expect(links.broken).toEqual([])
  })

  it('reads no file of the history', (context) => {
    const { places, read } = walkedOrSkip(context)
    expect([...read, ...places.map((place) => place.path)].filter(isHistory)).toEqual([])
  })

  it('reads no file of a made checkout that is not published: the name in a note or under the folder is no place', (context) => {
    const folder = mkdtempSync(join(tmpdir(), 'name-guard-'))
    try {
      mkdirSync(join(folder, 'docs', 'design'), { recursive: true })
      writeFileSync(join(folder, 'docs', 'design', 'paper.md'), `${NAME.display} was started with \`${NAME.npx} serve\`.\n`)
      writeFileSync(join(folder, 'HANDOVER.md'), `${NAME.display} as it stood.\n`)
      writeFileSync(join(folder, 'page.md'), `Draw with ${NAME.display}.\n`)
      const git = (...asked: string[]) => spawnSync('git', asked, { cwd: folder }).status === 0
      if (!git('init', '--quiet') || !git('add', '.')) context.skip('git made no checkout to walk')
      const walked = walkNames(folder) as NamesWalked
      expect(walked).toMatchObject({ read: ['page.md'], notPublished: ['HANDOVER.md', 'docs/design/paper.md'] })
      expect([...new Set(walked.places.map((place) => place.path))]).toEqual(['page.md'])
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  it('reads a file of a made checkout that is published elsewhere: the name in it is a place', (context) => {
    const folder = mkdtempSync(join(tmpdir(), 'name-guard-'))
    try {
      const [packs] = PUBLISHED_ELSEWHERE.filter((entry) => entry.endsWith('/'))
      mkdirSync(join(folder, packs), { recursive: true })
      writeFileSync(join(folder, packs, 'README.md'), `Draw with ${NAME.display}.\n`)
      const git = (...asked: string[]) => spawnSync('git', asked, { cwd: folder }).status === 0
      if (!git('init', '--quiet') || !git('add', '.')) context.skip('git made no checkout to walk')
      const walked = walkNames(folder) as NamesWalked
      expect(walked).toMatchObject({ read: [`${packs}README.md`], notPublished: [] })
      expect(walked.places.map((place) => place.path)).toEqual([`${packs}README.md`])
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  it('says of a made checkout a file that is named with an earlier word and a line that names one by its letters, each in one line with what to do, the names first', (context) => {
    const folder = mkdtempSync(join(tmpdir(), 'name-guard-'))
    try {
      const madeUp = techForms({ word: 'zorb', earlier: ['quib'], notYet: [] })
      const [, small] = madeUp.packFile.read
      mkdirSync(join(folder, 'builtin', 'kiro'), { recursive: true })
      mkdirSync(join(folder, 'src', 'art'), { recursive: true })
      writeFileSync(join(folder, 'src', 'art', 'shippedSets.ts'), globOf(small))
      writeFileSync(join(folder, 'builtin', 'kiro', small), '{}\n')
      const git = (...asked: string[]) => spawnSync('git', asked, { cwd: folder }).status === 0
      if (!git('init', '--quiet') || !git('add', '.')) context.skip('git made no checkout to walk')
      const walked = walkNames(folder, madeUp) as NamesWalked
      expect(byHandFailures(walked, madeUp)).toEqual([
        `builtin/kiro/${small}  a file named with an earlier spelling of a pack's small file: rename it (\`npm run name\` lists the line to type)`,
        "src/art/shippedSets.ts:1  an earlier spelling of a pack's small file in a line that names a file by its letters: change the word in this line when you rename the file",
      ])
      // What the guard says of a place it says of none of the two: the glob stands by its row, and the small file's text holds no word.
      expect(nameFailures(walked).failures).toEqual([])
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  it('reads no file of a person’s own diagrams: in a made checkout a drawing under diagrams/ whose text holds an earlier spelling and the name in no shape is no place and fails nothing, and the same text in a file outside that folder fails', (context) => {
    const folder = mkdtempSync(join(tmpdir(), 'name-guard-'))
    try {
      const madeUp = techForms({ word: 'zorb', earlier: ['quib'], notYet: [] })
      const [, before] = madeUp.drawing.read
      // A link to a drawing of an earlier ending, and the name inside a longer word.
      const drawing = `{ "nodes": [{ "label": "${NAME.display}s", "file": "billing${before}" }] }\n`
      for (const under of ['diagrams', 'docs']) mkdirSync(join(folder, under))
      writeFileSync(join(folder, 'diagrams', `checkout${before}`), drawing)
      writeFileSync(join(folder, 'docs', 'checkout.json'), drawing)
      const git = (...asked: string[]) => spawnSync('git', asked, { cwd: folder }).status === 0
      if (!git('init', '--quiet') || !git('add', '.')) context.skip('git made no checkout to walk')
      const walked = walkNames(folder, madeUp) as NamesWalked
      expect(walked).toMatchObject({ tracked: [`diagrams/checkout${before}`, 'docs/checkout.json'], read: ['docs/checkout.json'] })
      expect([...new Set(walked.places.map((place) => place.path))]).toEqual(['docs/checkout.json'])
      expect([...byHandFailures(walked, madeUp), ...nameFailures(walked).failures]).toEqual([
        'docs/checkout.json:1  the name stands here in no shape that the guard knows: in running code take it from src/name.mjs; in a page or a test write it as a sentence or a line to type has it',
        "docs/checkout.json:1  an earlier spelling of a drawing's ending: `npm run name` turns it",
      ])
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  it('reads every file of running code to its end, and every file of source as text', (context) => {
    const { unread, notText } = walkedOrSkip(context)
    expect([unread, notText]).toEqual([[], []])
  })

  it('says in its last lines the totals by kind and by shape', (context) => {
    const [byKind, byShape, links] = totals(walkedOrSkip(context))
    expect(links).toMatch(/^ {2}The pages hold [\d,]+ links to a heading of a page, and each finds its heading\.$/)
    expect(byKind).toMatch(/^ {2}By kind: {2}the declaration [\d,]+; code that runs [\d,]+; a copy [\d,]+ \(.*a comment [\d,]+.*\); the allowed list [\d,]+ \(.*\)\.$/)
    expect(byShape).toMatch(/^ {2}By shape, the allowed list apart: the display name [\d,]+.*; the command [\d,]+ \(.*\); a heading's anchor [\d,]+; a kept shape [\d,]+ \(.*\)\.$/)
  })

  it('fails, by its line, on a file of source that is no text and on one of running code that it could not read to its end', (context) => {
    const folder = mkdtempSync(join(tmpdir(), 'name-guard-'))
    try {
      writeFileSync(join(folder, 'nul.ts'), `// one\n// two \0\nconst a = '${NAME.display}'\n`)
      writeFileSync(join(folder, 'open.ts'), `const a = 1\nconst b = '${NAME.display}' /* never closed\n`)
      const git = (...asked: string[]) => spawnSync('git', asked, { cwd: folder }).status === 0
      if (!git('init', '--quiet') || !git('add', '.')) context.skip('git made no checkout to walk')
      const walked = walkNames(folder) as NamesWalked
      expect([walked.notText, walked.unread]).toEqual([[{ path: 'nul.ts', line: 2 }], [{ path: 'open.ts', line: 2 }]])
      expect(nameFailures(walked).failures.slice(0, 2)).toEqual([expect.stringMatching(/^nul\.ts:2 {2}a NUL in a file of source: /), expect.stringMatching(/^open\.ts:2 {2}what opens here \(a template, a comment or an element\) is not closed where the file ends/)])
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  it('reads the command line’s own command words where they are declared', () => {
    expect(commandWords()).toEqual(COMMANDS.map((command) => command.name).sort())
  })
})

describe('the guard as a command', () => {
  const guard = (...asked: string[]) => spawnSync(process.execPath, [GUARD, ...asked], { encoding: 'utf8' })

  it.each(['display', 'article', 'command'] as const)('prints one word for a shell tool: --get %s', (word) => {
    expect(guard('--get', word)).toMatchObject({ status: 0, stdout: `${NAME[word]}\n` })
  })

  it('fails on a word that it does not give, and on an option that it does not have', () => {
    expect(guard('--get', 'kept')).toMatchObject({ status: 1, stdout: '', stderr: 'name-guard: `--get` takes one of display, article, command.\n' })
    expect(guard('--write')).toMatchObject({ status: 1, stdout: '' })
  })

  it('ends 0 with the totals, or says why it walked nothing; where the changelog spells no earlier word it ends 1 and names the two rows of its list that are there for that page, and nothing else', () => {
    const { status, stdout, stderr } = guard()
    // A release writes the changelog anew, so this row does not hold that the page spells an earlier word.
    const named = stderr.split('\n').slice(1).filter((line) => line !== '')
    expect(named.filter((line) => !/row "an earlier spelling in the changelog": it excuses nothing|its spelling `window\.__arch3d` still works: it excuses nothing/.test(line))).toEqual([])
    expect(status).toBe(named.length === 0 ? 0 : 1)
    if (status === 0) expect(stdout).toMatch(/\n {2}By kind: {2}the declaration [\d,]+; code that runs [\d,]+; |^name-guard: skipped\. /)
  })
})
