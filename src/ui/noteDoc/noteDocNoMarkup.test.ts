import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../../testing/imports'

/**
 * The words of a sticky note come from anyone: a paste, a file, an agent. They reach the page as text nodes and
 * the stage as glyphs, and in no other way: no file that draws a note hands a text to the browser as markup.
 */

const ROOT = path.resolve(__dirname, '../../..')
/** Where a note is drawn: its dialog, and its place on the stage once it has one. */
const FOLDERS = ['src/ui/noteDoc', 'src/scene/noteDoc']
const MAKES_MARKUP = /\b(?:dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|outerHTML|setHTMLUnsafe|setHTML|DOMParser|createContextualFragment|parseFromString|srcdoc|execCommand)\b|document\.write/

/**
 * Four spellings more that hand a text to the browser as something to run or to fetch, each with lines that it
 * refuses. A bracket names a property where it stands against a name, a bracket or a parenthesis, with or without
 * the mark that says "it is there" or the two that say "if it is there": a list is none.
 * An address is set on an element of the page, whose name begins with a small letter: a component of the app is
 * none. WHAT THIS ROW CANNOT SEE: a name that is put together in another statement and handed on (`el[name]`),
 * a bracket set apart from its name by a space, an element whose name is held in a name of the code,
 * a name made of character codes, a text that reaches the page through a file outside these folders, an address
 * in a style sheet (no style sheet is read), and a window, a request or an import that is opened by a text.
 * The fence itself is the browser case that lists the elements of the look after a paste and a drop.
 */
const SPELLINGS: ReadonlyArray<readonly [name: string, refused: RegExp, lines: readonly string[]]> = [
  [
    'a property named by a bracket with a text that is put together',
    /(?<=[\w$\])]!?|\?\.)\[(?:[^\]\n]*['"`]\s*\+|[^\]\n]*\+\s*['"`]|\s*`[^`\n]*\$\{)/,
    ["el['inner' + 'HTML'] = text", 'el[prefix + "HTML"] = text', "el['outer' +\n 'HTML']", 'el[`inner${kind}`] = text', "items[0]['inner' + 'HTML'] = text", "look()['src' + 'doc'] = text", "this.$el['on' + name] = text", "el?.['insertAdjacent' + 'HTML']('beforeend', text)", "el!['inner' + 'HTML'] = text", "look()!['src' + 'doc'] = text"],
  ],
  ['an attribute that begins with on, set by its name', /setAttribute(?:NS)?\(\s*(?:null\s*,\s*)?['"`]on/i, ["el.setAttribute('onclick', text)", 'el.setAttributeNS(null, "onLoad", text)']],
  [
    'an address that an element fetches, set from a text',
    /<[a-z][\w-]*\b(?:[^<>]|=>)*?\bsrc(?:Set|set)?\s*=\s*\{|\.src(?:set)?\s*=(?!=)|setAttribute(?:NS)?\(\s*(?:null\s*,\s*)?['"`]src/,
    ['<img src={text} />', '<iframe srcSet={text} />', '<img\n  alt=""\n  src={text}\n/>', '<img onLoad={() => seen()} src={text} />', '<source srcset={text} />', 'picture.src = text', "el.setAttribute('src', text)"],
  ],
  ['a function made of a text', /\bnew\s+Function\b|\bFunction\s*\(|\beval\s*\(/, ['new Function(text)()', 'new\n Function("a", text)', 'Function(text)()', 'eval(text)']],
]

describe('the files that draw a sticky note', () => {
  const files = FOLDERS.filter((folder) => existsSync(path.resolve(ROOT, folder))).flatMap(sourcesOf)
  const holding = (refused: RegExp): string[] => files.filter((file) => refused.test(readFileSync(path.resolve(ROOT, file), 'utf8')))

  it('make no markup of a text: none sets the markup of an element, parses a text as a page, or runs a command of the browser on it', () => {
    expect(files).toContain('src/ui/noteDoc/NoteDocBody.tsx')
    expect(files).toContain('src/ui/noteDoc/asLooks/NoteLooksSurface.tsx')
    expect(holding(MAKES_MARKUP)).toEqual([])
  })

  it.each(SPELLINGS)('hold no %s', (_name, refused, lines) => {
    for (const line of lines) expect(refused.test(line), line).toBe(true)
    expect(holding(refused)).toEqual([])
  })

  it('still let the ways of code that such files are written in pass', () => {
    const plain = [
      "const [first, ...rest] = text.split('\\n')",
      'lines[line + 1]',
      "list['length']",
      'const src = text',
      'if (a.src === b.src) return',
      'onPaste={onPaste}',
      'functionOf(text)',
      // A list that begins with a text put together, or holds one: how the app writes its sentences.
      "return [`${barred.why}: it is shown, not selected.`, barred.cure].filter(Boolean).join(' ')",
      'for (const name of [`quiet:${chatId}`, `stop:${chatId}`]) clearTimer(name)',
      "const said = [name, count + ' more']",
      "say(['one' + more, 'two'])",
      "if (!['one' + more, 'two'].includes(name)) return",
      "const said = many ? ['one' + more] : []",
      // A picture drawn through a component of the app, which holds the rule of what is fetched.
      '<Picture src={block.src} alt={block.alt} />',
      '<Explanation\n  blocks={blocks}\n  src={source}\n/>',
    ]
    for (const [, refused] of SPELLINGS) for (const line of plain) expect(refused.test(line), line).toBe(false)
  })
})
