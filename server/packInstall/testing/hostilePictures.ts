/**
 * FOR TESTS ALONE: pictures made from a good one by putting something that is no part of a drawing before it,
 * after it, between its elements, inside a tag or on its root, and two judges of what a file holds.
 */

/** An address that nothing listens on and no row asks: it stands in a picture as text. */
const AWAY = 'http://127.0.0.1:15989/x'
const NUL = String.fromCharCode(0)
const NO_BREAK_BLANK = String.fromCharCode(0xa0)
const LINE_PARTER = String.fromCharCode(0x2028)

/** What goes between or beside the elements. */
const BETWEEN: readonly (readonly [string, string])[] = [
  ['script', '<script>alert(1)</script>'],
  ['script in capitals', '<SCRIPT>alert(1)</SCRIPT>'],
  ['script with a prefix', '<svg:script>alert(1)</svg:script>'],
  ['link', '<a href="javascript:alert(1)"><rect width="4" height="4" fill="#000000"/></a>'],
  ['animate', '<animate attributeName="fill" values="#000;#fff" dur="1s"/>'],
  ['set', '<set attributeName="href" to="javascript:alert(1)"/>'],
  ['foreign object', '<foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><img src=x onerror=alert(1)></body></foreignObject>'],
  ['image', `<image href="${AWAY}.png" width="4" height="4"/>`],
  ['use', `<use href="${AWAY}.svg#a"/>`],
  ['style', `<style>@import url(${AWAY}.css);</style>`],
  ['frame', `<iframe src="${AWAY}"></iframe>`],
  ['comment', '<!-- <script>alert(1)</script> words of a stranger -->'],
  ['character data', '<![CDATA[<script>alert(1)</script>]]>'],
  ['style sheet instruction', `<?xml-stylesheet type="text/xsl" href="${AWAY}.xsl"?>`],
  ['words', 'words of a stranger'],
  ['references', '&lt;script&gt;alert(1)&lt;/script&gt;'],
  ['document type', '<!DOCTYPE svg [<!ENTITY x "y">]>'],
  ['tag left open', '<script'],
  ['element left open', '<path d="M0 0L4 4" fill="#000000" onload="alert(1)"'],
  ['attribute after a slash', '<path/onload=alert(1) d="M0 0L4 4" fill="#000000"/>'],
  ['attributes with no blank', '<path d="M0 0L4 4"fill="#000000"onload="alert(1)"/>'],
  ['second root', '<svg onload="alert(1)"><rect width="4" height="4" fill="#000000"/></svg>'],
  ['path with a prefix', '<x:path xmlns:x="http://www.w3.org/2000/svg" d="M0 0L4 4" fill="#000000" onload="alert(1)"/>'],
  ['name with a hyphen', '<path- d="M0 0L4 4" fill="#000000"/>'],
  ['name with a dot', '<rect.x width="4" height="4" fill="#000000" onload="alert(1)"/>'],
  ['name with a NUL', `<scr${NUL}ipt>alert(1)</scr${NUL}ipt>`],
  ['comment ended oddly', '<!-- --!><script>alert(1)</script> -->'],
  ['comment with no inside', '<!--><script>alert(1)</script>-->'],
  ['two instructions', '<?x ?><script>alert(1)</script><?y ?>'],
]

/** What is added inside the tag of a good element. */
const INSIDE: readonly (readonly [string, string])[] = [
  ['onload', ' onload="alert(1)"'],
  ['onclick in single marks', " onclick='alert(1)'"],
  ['style with an address', ` style="fill:url(${AWAY})"`],
  ['href', ' href="javascript:alert(1)"'],
  ['xlink', ` xlink:href="${AWAY}"`],
  ['filter', ' filter="url(#f)"'],
  ['fill with an address', ` fill="url(${AWAY}#g)"`],
  ['fill that closes its mark', ` fill='#000000" onload="alert(1)'`],
  ['path data that closes its mark', ` d='M0 0L4 4" onload="alert(1)'`],
  ['fill with a reference', ' fill="#000000&quot; onload=&quot;alert(1)"'],
  ['fill by a word', ' fill="red"'],
  ['stroke that ends its tag', ' stroke="#000000"/><script>alert(1)</script><path d="M0 0'],
  ['role with references', ' data-role="body&quot;&gt;&lt;script&gt;"'],
  ['raise with references', ' data-raise="1&#34; onload=&#34;alert(1)"'],
  ['raise with words', ' data-raise="1 onload=alert(1)"'],
  ['opacity with words', ' opacity="0.5 onload=alert(1)"'],
  ['width with words', ' stroke-width="2 onload=alert(1)"'],
  ['no marks', ' fill=#000000 onload=alert(1)'],
  ['fill twice', ` fill="#000000" fill="url(${AWAY})"`],
  ['line with references', ' data-line="canvas&quot; onload=&quot;x"'],
  ['cap with references', ' stroke-linecap="butt&quot; x=&quot;"'],
  ['rule with references', ' fill-rule="evenodd&quot; x=&quot;"'],
  ['id with references', ' id="a&quot; onload=&quot;alert(1)"'],
  ['role', ' role="img" aria-hidden="true" data-name="words of a stranger"'],
  ['no-break blank', `${NO_BREAK_BLANK}onload="alert(1)"`],
  ['line parter', `${LINE_PARTER}onload="alert(1)"`],
  ['tab and line feed', '\t\nonload\n=\n"alert(1)"'],
  ['letters in path data', ' d="M0 0L4 4 javascript:alert(1)"'],
  ['long exponent', ' d="M0 0L1e999 4"'],
  ['greater sign in a value', ' data-name="a>b" onload="alert(1)"'],
]

/** What is added to the root. */
const ON_ROOT: readonly (readonly [string, string])[] = [
  ['onload', ' onload="alert(1)"'],
  ['label that closes its mark', ` data-label='face" onload="alert(1)'`],
  ['height with a reference', ' data-height="5&quot; onload=&quot;x"'],
  ['box that closes its mark', ` viewBox='0 0 104 104" onload="alert(1)'`],
  ['xlink', ' xmlns:xlink="http://www.w3.org/1999/xlink"'],
  ['style', ` style="background:url(${AWAY})"`],
  ['height with words', ' data-height="24 onload=alert(1)"'],
  ['label with references', ' data-label="face&quot; x=&quot;y"'],
]

export interface HostilePicture {
  /** What was done to the good picture. */
  how: string
  svg: string
}

/**
 * Two hundred pictures made from `good`, a picture as the app writes it out with a path on its second line: the
 * same ones at every call.
 */
export function hostilePictures(good: string): HostilePicture[] {
  const lines = good.split('\n')
  const between = (at: number): HostilePicture[] => BETWEEN.map(([how, text]) => ({ how: `${how} before line ${at}`, svg: [...lines.slice(0, at), text, ...lines.slice(at)].join('\n') }))
  const made: HostilePicture[] = [
    ...BETWEEN.flatMap(([how, text]) => [{ how: `${how} before the root`, svg: text + good }, { how: `${how} after the root`, svg: good + text }]),
    ...ON_ROOT.flatMap(([how, text]) => [{ how: `${how} last on the root`, svg: good.replace(/>/, `${text}>`) }, { how: `${how} first on the root`, svg: good.replace('<svg ', `<svg${text} `) }]),
    ...INSIDE.flatMap(([how, text]) => [
      { how: `${how} last in a tag`, svg: lines.map((line, at) => (at === 2 ? line.replace(/\/>$/, `${text}/>`) : line)).join('\n') },
      { how: `${how} first in a tag`, svg: lines.map((line, at) => (at === 2 ? line.replace(/^ {2}<path/, `  <path${text}`) : line)).join('\n') },
    ]),
    ...between(3),
    ...between(1),
    ...between(5),
  ]
  return made.slice(0, 200)
}

const ROOT_LINE = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 [0-9.]+ [0-9.]+"(?: data-height="[0-9.]+")?(?: data-label="face")?>$/
const ELEMENT_LINE = /^ {2}<(?:path|rect|circle|ellipse|polygon|polyline|line)((?: [a-z0-9-]+="[#A-Za-z0-9 ,.+-]*")+)\/>$/
const WRITTEN_NAMES = new Set(['d', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'opacity', 'data-role', 'data-raise', 'data-line'])
const PATH_VALUE = /^[MmLlHhVvCcSsQqTtAaZz0-9 ,.eE+-]*$/
const OTHER_VALUE = /^(?:none|round|butt|square|miter|bevel|evenodd|body|accent|mark|canvas|#[0-9a-f]{6}|#[0-9a-f]{3}|[0-9 ,.eE+-]*)$/

/**
 * What in a text is not a picture as the app writes one out, by a reading that is not the app's: a root line, a
 * line for each element with listed attributes and plain values, the end. Null where it is that and nothing else.
 */
export function notAsWrittenOut(written: string): string | null {
  const lines = written.split('\n')
  if (lines.at(-1) !== '' || lines.at(-2) !== '</svg>') return 'no end'
  if (!ROOT_LINE.test(lines[0])) return `root: ${lines[0].slice(0, 120)}`
  for (const line of lines.slice(1, -2)) {
    const element = ELEMENT_LINE.exec(line)
    if (!element) return `line: ${line.slice(0, 160)}`
    for (const [, name, value] of element[1].matchAll(/ ([a-z0-9-]+)="([^"]*)"/g)) {
      if (!WRITTEN_NAMES.has(name)) return `name: ${name}`
      if (!(name === 'd' ? PATH_VALUE : OTHER_VALUE).test(value)) return `value: ${name}=${value.slice(0, 80)}`
    }
  }
  return null
}

/**
 * What a picture's text holds that runs, asks a place or is no part of a drawing; null where it holds none. The
 * names of the two namespaces of a picture are no address, and the declaration of XML, a comment of plain words
 * and the words of a title are inert.
 */
export function holdsMoreThanADrawing(text: string): string | null {
  const plain = text
    .replace(/^<\?xml version="1\.[0-9]"(?: encoding="UTF-8")?(?: standalone="(?:yes|no)")?\?>/, '')
    .replace(/<!--[^<>]*?-->/g, '')
    .replace(/<(title|desc)>[^<>]*<\/\1>/g, '')
    .replace(' xmlns="http://www.w3.org/2000/svg"', '')
    .replace(' xmlns:xlink="http://www.w3.org/1999/xlink"', '')
  if (/[\s"'/]on[a-z]+\s*=/i.test(plain)) return 'an event attribute'
  if (/<[a-z:]*script/i.test(plain)) return 'a script'
  if (/<(?:[a-z]+:)?(?:iframe|frame|foreignObject|object|embed)/i.test(plain)) return 'a frame'
  if ((plain.match(/<svg[\s>]/gi) ?? []).length !== 1) return 'a second root'
  if (/<[?!]/.test(plain)) return 'an instruction'
  return /[a-z][a-z0-9+.-]*:[^ ;"]*\/|url\((?!#[\w.-]+\))|\/\/|&/i.test(plain) ? 'an address' : null
}
