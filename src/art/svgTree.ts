/*
 * A small XML tree for the reader of pictures (readSvg.ts), for where there is no browser: the command line, the
 * server, a tool of an agent. It holds what that reader asks of an element, under the names a browser gives it, so
 * the reader is one and does not know which of the two it was handed.
 *
 * WHO MAY CALL IT: whoever has counted the text first (`brokenBound` of textCount.ts). It takes a text that is
 * well-formed XML, in one walk from left to right with no call for each level, and null for every other text, as a
 * browser's XML parser does. The text is a stranger's:
 *   - no address is followed: a DOCTYPE's SYSTEM and PUBLIC are passed over, and an entity that is kept elsewhere
 *     never reaches this walk, since the count refuses it;
 *   - an entity stands for plain text alone, and all of them together may add `MOST_ADDED` letters to a picture;
 *   - nothing in it runs: a script is an element like another, with its text.
 */

import { without } from './parse'

/** What the reader asks of any node: a browser's own nodes are such nodes as they are. */
export interface SvgNode {
  readonly nodeType: number
  readonly nodeValue: string | null
  readonly parentNode: SvgNode | null
  readonly firstChild: SvgNode | null
  readonly nextSibling: SvgNode | null
}

/** What the reader asks of an element. */
export interface SvgElement extends SvgNode {
  readonly localName: string
  readonly parentElement: SvgElement | null
  readonly childNodes: ArrayLike<SvgNode>
  readonly children: ArrayLike<SvgElement>
  readonly childElementCount: number
  readonly attributes: { readonly length: number }
  getAttribute(name: string): string | null
  getAttributeNS(namespace: string, name: string): string | null
  getAttributeNames(): string[]
}

/** A picture as a parser hands it to the reader: its top element, and every element of it, the top one first, in the order of the text. */
export interface SvgTree {
  root: SvgElement
  elements: readonly SvgElement[]
}

/** The letters that the entities of one text may add to it, all together. A drawing tool's add some hundreds. */
export const MOST_ADDED = 20_000

/** Kinds of node, by the numbers the DOM gives them. */
const ELEMENT_NODE = 1
const TEXT_NODE = 3
const CDATA_NODE = 4
const DOCUMENT_NODE = 9

const XMLNS = 'http://www.w3.org/2000/xmlns/'
const XML = 'http://www.w3.org/XML/1998/namespace'

/** The prefixes that one element declares, with those around it: a name is looked for from the inside out. */
interface Declared {
  prefixes: ReadonlyMap<string, string>
  around: Declared | null
}

function namespaceOf(prefix: string, declared: Declared | null): string | undefined {
  if (prefix === 'xml') return XML
  if (prefix === 'xmlns') return XMLNS
  for (let at = declared; at !== null; at = at.around) {
    const found = at.prefixes.get(prefix)
    if (found !== undefined) return found
  }
  return undefined
}

class TreeNode implements SvgNode {
  parentNode: TreeNode | null = null
  firstChild: TreeNode | null = null
  nextSibling: TreeNode | null = null
  private last: TreeNode | null = null
  readonly nodeType: number
  readonly nodeValue: string | null

  constructor(nodeType: number, nodeValue: string | null = null) {
    this.nodeType = nodeType
    this.nodeValue = nodeValue
  }

  add(node: TreeNode): void {
    node.parentNode = this
    if (this.last) this.last.nextSibling = node
    else this.firstChild = node
    this.last = node
  }
}

class TreeElement extends TreeNode implements SvgElement {
  readonly children: TreeElement[] = []
  readonly localName: string
  /** The name as it is written, with its prefix: what the end tag has to say. */
  readonly written: string
  readonly said: ReadonlyMap<string, string>
  readonly declared: Declared | null

  constructor(written: string, said: ReadonlyMap<string, string>, declared: Declared | null) {
    super(ELEMENT_NODE)
    this.written = written
    this.localName = written.slice(written.indexOf(':') + 1)
    this.said = said
    this.declared = declared
  }

  get parentElement(): TreeElement | null {
    return this.parentNode instanceof TreeElement ? this.parentNode : null
  }

  get childNodes(): SvgNode[] {
    const nodes: SvgNode[] = []
    for (let node = this.firstChild; node; node = node.nextSibling) nodes.push(node)
    return nodes
  }

  get childElementCount(): number {
    return this.children.length
  }

  get attributes(): { readonly length: number } {
    return { length: this.said.size }
  }

  getAttribute(name: string): string | null {
    return this.said.get(name) ?? null
  }

  getAttributeNS(namespace: string, name: string): string | null {
    for (const [written, value] of this.said) {
      const colon = written.indexOf(':')
      if (colon > 0 && written.slice(colon + 1) === name && namespaceOf(written.slice(0, colon), this.declared) === namespace) return value
    }
    return null
  }

  getAttributeNames(): string[] {
    return [...this.said.keys()]
  }
}

/* ------------------------------------------------------------- the text */

/** Thrown where a text is not XML: caught by `treeOf`, and by nothing else. */
class NotXml extends Error {}

function refuse(): never {
  throw new NotXml()
}

/** A character that XML has no place for, in a text of any kind. */
// oxlint-disable-next-line no-control-regex -- control characters are exactly what a text is refused for
const NEVER = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/

/** A name, with one prefix at the most. Every letter of it can be read by one part of the expression only. */
const LETTER = 'A-Z_a-z\\u00c0-\\u00d6\\u00d8-\\u00f6\\u00f8-\\u02ff\\u0370-\\u037d\\u037f-\\u1fff\\u200c\\u200d\\u2070-\\u218f\\u2c00-\\u2fef\\u3001-\\ud7ff\\uf900-\\ufdcf\\ufdf0-\\ufffd\\ud800-\\udfff'
const PART = `[${LETTER}][-.0-9\\u00b7\\u0300-\\u036f\\u203f\\u2040${LETTER}]*`
const NAME = new RegExp(`${PART}(?::${PART})?`, 'y')
const BLANKS = /[ \t\n]*/y
const ENTITY_NAMED = /<!ENTITY[ \t\n]+([^ \t\n"'<>%&;]+)[ \t\n]+(?:"([^"]*)"|'([^']*)')/g

const KNOWN: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** The character that a number names, or a refusal where XML has none under it. */
function numbered(said: string): string {
  const hex = said.startsWith('x')
  const digits = hex ? said.slice(1) : said
  if (!(hex ? /^[0-9a-f]{1,8}$/i : /^\d{1,10}$/).test(digits)) return refuse()
  const code = Number.parseInt(digits, hex ? 16 : 10)
  if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return refuse()
  const character = String.fromCodePoint(code)
  return NEVER.test(character) ? refuse() : character
}

/** One walk over one text. */
class Walk {
  private at = 0
  private added = 0
  private readonly entities = new Map<string, string>()
  private readonly text: string
  readonly elements: TreeElement[] = []
  readonly top = new TreeNode(DOCUMENT_NODE)

  constructor(text: string) {
    this.text = text
  }

  /** Steps over what the expression, which begins where it is told to, finds here. */
  private step(expression: RegExp): string {
    expression.lastIndex = this.at
    const found = expression.exec(this.text)?.[0] ?? ''
    this.at += found.length
    return found
  }

  /** What stands here up to the next `closer`, and the step past it. */
  private upTo(closer: string): string {
    const end = this.text.indexOf(closer, this.at)
    if (end < 0) return refuse()
    const stretch = this.text.slice(this.at, end)
    this.at = end + closer.length
    return stretch
  }

  private name(): string {
    return this.step(NAME) || refuse()
  }

  /** A stretch of text with what its references stand for. */
  private plain(stretch: string): string {
    let from = stretch.indexOf('&')
    if (from < 0) return stretch
    let out = stretch.slice(0, from)
    while (from >= 0) {
      const end = stretch.indexOf(';', from)
      if (end < 0) return refuse()
      const said = stretch.slice(from + 1, end)
      out += said.startsWith('#') ? numbered(said.slice(1)) : this.named(said)
      from = stretch.indexOf('&', end)
      out += stretch.slice(end + 1, from < 0 ? undefined : from)
    }
    return out
  }

  /** What a name stands for: one of XML's five, or a plain text of the DOCTYPE while the text may still grow. */
  private named(name: string): string {
    if (Object.hasOwn(KNOWN, name)) return KNOWN[name]
    const value = this.entities.get(name)
    if (value === undefined) return refuse()
    this.added += value.length
    return this.added > MOST_ADDED ? refuse() : value
  }

  private attributes(): Map<string, string> {
    const said = new Map<string, string>()
    for (;;) {
      const apart = this.step(BLANKS) !== ''
      const next = this.text[this.at]
      if (next === '>' || next === '/') return said
      // Two attributes are kept apart by a blank, and none is said twice.
      if (!apart) return refuse()
      const name = this.name()
      this.step(BLANKS)
      if (this.text[this.at] !== '=') return refuse()
      this.at += 1
      this.step(BLANKS)
      const quote = this.text[this.at]
      if (quote !== '"' && quote !== "'") return refuse()
      this.at += 1
      const value = this.upTo(quote)
      if (said.has(name) || value.includes('<')) return refuse()
      said.set(name, this.plain(value.replace(/[\t\n]/g, ' ')))
    }
  }

  /** The start tag after its "<": the element, and whether it ends itself. */
  private element(around: TreeNode): { el: TreeElement; ends: boolean } {
    const written = this.name()
    const said = this.attributes()
    const outer = around instanceof TreeElement ? around.declared : null
    const own = new Map<string, string>()
    for (const [name, value] of said) if (name.startsWith('xmlns:')) own.set(name.slice(6), value)
    const declared = own.size > 0 ? { prefixes: own, around: outer } : outer
    const prefixed = (name: string): boolean => {
      const colon = name.indexOf(':')
      return colon < 0 || namespaceOf(name.slice(0, colon), declared) !== undefined
    }
    if (!prefixed(written) || ![...said.keys()].every(prefixed)) return refuse()
    const el = new TreeElement(written, said, declared)
    around.add(el)
    if (around instanceof TreeElement) around.children.push(el)
    this.elements.push(el)
    const ends = this.text[this.at] === '/'
    if (ends) this.at += 1
    if (this.text[this.at] !== '>') return refuse()
    this.at += 1
    return { el, ends }
  }

  /** A comment, after its "<!--". */
  private comment(): void {
    this.upTo('--')
    if (this.text[this.at] !== '>') return refuse()
    this.at += 1
  }

  /** An instruction, after its "<?". The one named xml stands at the very start of a text. */
  private instruction(): void {
    const first = this.at === 2
    const name = this.name()
    if (name.toLowerCase() === 'xml' && !first) return refuse()
    this.upTo('?>')
  }

  /**
   * The document type, after its "<!DOCTYPE". Its names for plain texts are kept, the first of a name. What else it
   * may hold the count of the text has refused, so nothing of it is left out in silence.
   */
  private documentType(): void {
    const from = this.at
    let between = false
    for (; this.at < this.text.length; this.at += 1) {
      const unit = this.text[this.at]
      if (unit === '"' || unit === "'") {
        this.at += 1
        this.upTo(unit)
        this.at -= 1
      } else if (between && this.text.startsWith('<!--', this.at)) {
        this.at += 4
        this.upTo('-->')
        this.at -= 1
      } else if (between && this.text.startsWith('<?', this.at)) {
        this.at += 2
        this.upTo('?>')
        this.at -= 1
      } else if (unit === '[') between = true
      else if (unit === ']') between = false
      else if (unit === '>' && !between) break
    }
    if (this.at >= this.text.length) return refuse()
    const said = without(this.text.slice(from, this.at), /<!--/g, '-->')
    this.at += 1
    for (const [, name, quoted, single] of said.matchAll(ENTITY_NAMED)) {
      const value = quoted ?? single
      if (!this.entities.has(name)) this.entities.set(name, value)
    }
  }

  /** The whole text: what stands before the top element, the element, what stands after it. */
  document(): void {
    let within: TreeNode = this.top
    let root = false
    let typed = false
    while (this.at < this.text.length) {
      const open = this.text.indexOf('<', this.at)
      const stretch = this.text.slice(this.at, open < 0 ? undefined : open)
      this.at = open < 0 ? this.text.length : open
      if (within === this.top) {
        if (/[^ \t\n]/.test(stretch)) return refuse()
      } else if (stretch !== '') {
        if (stretch.includes(']]>')) return refuse()
        within.add(new TreeNode(TEXT_NODE, this.plain(stretch)))
      }
      if (open < 0) break
      this.at += 1
      if (this.text.startsWith('!--', this.at)) {
        this.at += 3
        this.comment()
      } else if (this.text.startsWith('![CDATA[', this.at)) {
        if (within === this.top) return refuse()
        this.at += 8
        within.add(new TreeNode(CDATA_NODE, this.upTo(']]>')))
      } else if (this.text.startsWith('!DOCTYPE', this.at)) {
        if (root || typed) return refuse()
        typed = true
        this.at += 8
        this.documentType()
      } else if (this.text[this.at] === '?') {
        this.at += 1
        this.instruction()
      } else if (this.text[this.at] === '/') {
        this.at += 1
        if (!(within instanceof TreeElement) || this.name() !== within.written) return refuse()
        this.step(BLANKS)
        if (this.text[this.at] !== '>') return refuse()
        this.at += 1
        within = within.parentNode as TreeNode
      } else {
        // One element stands at the top, and no more.
        if (within === this.top && root) return refuse()
        root = true
        const { el, ends } = this.element(within)
        if (!ends) within = el
      }
    }
    if (!root || within !== this.top) return refuse()
  }
}

/** The picture of a text that is XML; null for every other text, and where its top element is no `<svg>`. */
export function treeOf(text: string): SvgTree | null {
  // A line ends in one way for whoever reads XML.
  const lines = text.replace(/\r\n?/g, '\n')
  if (NEVER.test(lines)) return null
  const walk = new Walk(lines)
  try {
    walk.document()
  } catch (error) {
    if (error instanceof NotXml) return null
    throw error
  }
  const [root] = walk.elements
  return root.localName.toLowerCase() === 'svg' ? { root, elements: walk.elements } : null
}
