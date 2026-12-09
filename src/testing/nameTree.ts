import { besideWord } from '../../scripts/name-guard.mjs'
import { declaredIn, WRAP } from '../../scripts/name-write.mjs'
import { techForms, type NameForms, type TechWords } from '../name.mjs'

/** The small word that outlives a name. While it is the command too, the command that changes the name cannot tell the two in a test, and says that it left the word. */
export const KEPT_WORD = 'arch3d'

/** What stands between the brackets of a list of words in a declaration's text. */
const quoted = (words: readonly string[]) => words.map((word) => `'${word}'`).join(', ')

/** A declaration's text with other technical words: a made tree declares them so, since the command that changes the name reads them there and writes none. */
export const withTechnicalWords = (declaration: string, { word, earlier, notYet }: TechWords) =>
  declaration.replace(/\bTECH = techForms\(\{[^}]*\}\)/, `TECH = techForms({\n  word: '${word}',\n  earlier: [${quoted(earlier)}],\n  notYet: [${quoted(notYet)}],\n})`)

/** What one line of the made page says after the name, before it is filled up to the wrap. */
const FILLS = ' fills this line up to the place where a page is wrapped'

/** A heading's anchor as GitHub makes it of plain words: small letters, a dash for each space. */
const anchored = (words: string) => words.toLowerCase().replace(/ /g, '-')

/**
 * A small made tree of a repository, by path: what the command that changes the name is tried on. `name` is the
 * name that its copies say, `was` the name that it was made with.
 * `declaration` is the text of its src/name.mjs. The spellings that outlive a name are typed here as letters,
 * and so is the small word by itself in a test: the command leaves it, whatever the name. A comment of its
 * running code says the small word twice: once as the command and once as a spelling that stays, each by a row.
 * A row rules that word by itself only while a name of the declaration has it as its command. Where none has,
 * the tree writes its three places of the word by itself in shapes that need no row (a mark inside a file, the
 * mark of a run), so that it holds to its own declaration whatever the checkout's name is.
 * Where `name` is its own command, letter for letter, the list holds the row that the command lays for it: the
 * page's description says the name before a colon, in the shape of a failure's prefix.
 * The last line of its guide is as long as a page is wrapped while it says `was`: any longer name pushes it
 * past the wrap, whatever `was` is. The `bin` of its two package files holds the command and, after it, the
 * commands of the earlier names of its declaration, the newest first: an old command keeps working.
 * Three small files of its own say the folder in a person's home and no name: a page, running code with a
 * comment, and a test. They spell the folder with `techWord`: the technical word of the tree's own declaration,
 * where none is handed in, so that a tree may spell an earlier word and be turned.
 */
export function madeTree(name: NameForms, was: NameForms, declaration: string, techWord?: string): Record<string, string> {
  const declared = declaredIn(declaration)
  const home = techForms({ word: techWord ?? declared.tech.word, earlier: [], notYet: [] }).homeFolder.written
  const ruled = [declared.now, ...declared.earlier].some(({ command }) => command === KEPT_WORD)
  const guide = [
    `# Running ${name.display}`,
    '',
    `Start ${name.withArticle} server with \`${name.npx} serve\`, or \`${name.command} serve --port 0\` after \`npm link\`.`,
    `${name.withCapitalArticle} extension is a file, \`costs.arch3d-ext.json\`, marked \`arch3d-run\`; \`--port\` names the port.`,
    `The \`${name.command}\` command says \`${name.failure}no such diagram\` where it finds none.`,
    `An agent finds runs by \`${ruled ? '{ "format": "arch3d" }' : '"format": "arch3d-run"'}\`, and the app in \`/opt/${name.command}/cli/bin.js\`.`,
    `${name.display}${FILLS}${'.'.repeat(Math.max(0, WRAP - was.display.length - FILLS.length))}`,
    '',
  ]
  const page = guide.join('\n')
  const part = [
    "import { NAME } from './name.mjs'",
    '',
    `// The title of ${name.withArticle} window; the port comes from --port, and a run's file is marked arch3d-run.`,
    `// The \`${name.command}\` command opens one.`,
    ruled ? `// A skill that is named \`${KEPT_WORD}\` stays so.` : `// A run that is marked \`${KEPT_WORD}-run\` stays so.`,
    `export const title = (drawing: string) => \`\${drawing} – \${NAME.display}\``,
    '',
  ].join('\n')
  /** The row's text for a word of a text that stands by itself: the letters beside it, found by a piece of its line. */
  const beside = (text: string, word: string, piece: string) => besideWord(text, text.indexOf(piece) + piece.indexOf(word), word.length)
  const old = declared.earlier.map(({ command }) => command).reverse()
  const commands = [name.command, ...old.filter((command) => command !== name.command)]
  const manifest = { name: name.command, version: '1.0.0', bin: Object.fromEntries(commands.map((command) => [command, 'cli/bin.js'])) }
  const html = `<!doctype html>\n<html>\n  <head>\n    <meta name="description" content="${name.display}: draw it, then walk around it." />\n    <title>${name.display}</title>\n  </head>\n</html>\n`
  return {
    'src/name.mjs': declaration,
    'package.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'package-lock.json': `${JSON.stringify({ name: name.command, version: '1.0.0', lockfileVersion: 3, packages: { '': manifest } }, null, 2)}\n`,
    'index.html': html,
    'cli/commands/serve.ts': "export const serve = {\n  name: 'serve',\n  group: 'run',\n}\n",
    'docs/guide.md': page,
    'docs/more.md': `# More\n\nSee [how to run it](guide.md#running-${anchored(name.display)}), and [this page](#more).\n`,
    'src/part.ts': part,
    'docs/home.md': `# Where the diagrams are\n\nA person's diagrams are kept in \`~/${home}\`.\n`,
    'src/home.ts': `// A person's diagrams are kept in ~/${home}.\nconst kept = true\n`,
    'src/home.test.ts': `it('finds the folder', () => {\n  expect(folderIn('/home/ada')).toBe('/home/ada/${home}')\n})\n`,
    'src/part.test.ts': `it('says the name', () => {\n  expect(title('Checkout')).toBe('Checkout – ${name.display}')\n  expect(${ruled ? "skillName()).toBe('arch3d')" : "markOf(run)).toBe('arch3d-run')"}\n})\n`,
    'scripts/name-bare-words.tsv': [
      ...(ruled ? [`docs/guide.md\tkept: a format id or mark\t${beside(page, 'arch3d', '"arch3d" }')}`] : []),
      `docs/guide.md\tthe command\t${beside(page, name.command, `\`${name.command}\` command`)}`,
      ...(name.display === name.command ? [`index.html\tthe name in small letters\t${beside(html, name.display, `${name.display}: draw`)}`] : []),
      ...(ruled ? [`src/part.ts\tkept: the skill's name\t${beside(part, KEPT_WORD, `named \`${KEPT_WORD}\``)}`] : []),
      `src/part.ts\tthe command\t${beside(part, name.command, `\`${name.command}\` command`)}`,
    ]
      .map((row) => `${row}\n`)
      .join(''),
  }
}
