import { describe, expect, it, vi } from 'vitest'
import { BEFORE, carrier, FILE_VALUE, pictureOf, SIZE } from '../drawio/testing/carrier'
import type { ImportFormat } from '../import/format'
import type { NeverRead } from '../import/neverRead'
import { formatRow, headsOf } from '../import/testing/rows'
import { tell, TELL_BYTES, toldByName, toldByNameAmong } from './tell'
import type { Lists } from './tell'

const bytes = (...parts: Array<string | number[]>): Uint8Array =>
  Uint8Array.from(parts.flatMap((part) => (typeof part === 'string' ? Array.from(part, (letter) => letter.charCodeAt(0)) : part)))
const text = (value: string): Uint8Array => new TextEncoder().encode(value)

/** A format that its head tells, by its first word, and its ending where the head tells nothing. */
const chart = formatRow('chart', { head: (said) => said.startsWith('chart '), toldAlso: ['.chartlib'] })
/** A format whose name tells nothing. */
const quiet = formatRow('quiet', { nameTells: false })
/** A zipped format: a zip whose name ends as the format's files do. */
const pack = formatRow('pack', { nameTells: false, plainText: false, zip: (head, lowerName) => head.startsWith('PK') && lowerName.endsWith('.pack') })

const never = (word: string, tells: Partial<NeverRead>): NeverRead => ({ word, endings: [], why: 'is a file that is not read', ...tells })

const among = (formats: readonly ImportFormat[], neverRead: readonly NeverRead[] = []): Lists => ({ formats, neverRead })
const ROWS = among([chart, quiet, pack])
/** Tells a whole small file among rows of the test's own. */
const told = (head: Uint8Array, name = '', lists = ROWS): string => tell(head, head.length, name, lists)

const zip = (...inside: Array<string | number[]>): Uint8Array => bytes('PK\x03\x04', new Array(26).fill(0), ...inside)

describe('a format of the list is told by its head, and by its ending where the head is text that tells nothing', () => {
  it('is told by its head, whatever its name says', () => {
    expect(told(text('chart of the release\na to b'), 'notes.txt')).toBe('chart')
    expect(told(bytes([0xef, 0xbb, 0xbf], '\n\n  chart a'), '')).toBe('chart')
  })

  it('is told by its ending where the head is text, in either case of letters, also by an ending that only tells', () => {
    expect(told(text('a to b'), 'plan.chart')).toBe('chart')
    expect(told(text('a to b'), 'PLAN.CHART')).toBe('chart')
    expect(told(text('a to b'), 'shelf.chartlib')).toBe('chart')
    expect(told(text('a to b'), 'plan.chart.txt')).toBe('unknown')
  })

  it('is NEVER told by its ending where the head holds a zero byte', () => {
    expect(told(bytes('a to b', [0], 'c'), 'plan.chart')).toBe('unknown')
  })

  it('is told by its ending behind a byte order mark of UTF-16, whose text holds zero bytes', () => {
    expect(told(bytes([0xff, 0xfe], 'a\x00 \x00b\x00'), 'plan.chart')).toBe('chart')
    expect(told(bytes([0xfe, 0xff], '\x00a\x00 \x00b'), 'plan.chart')).toBe('chart')
    expect(told(bytes([0xff, 0xfe], 'a\x00 \x00b\x00'), 'plan.txt')).toBe('unknown')
  })

  it('is told before the weak guesses of text: the word solid, and the lines of an OBJ', () => {
    const solid = text('solid lines mean a call\n')
    const corners = text('v 1 2 3\nv 1 2 4\nf 1 2 3\n')
    expect([told(solid, 'plan.chart'), told(corners, 'plan.chart')]).toEqual(['chart', 'chart'])
    expect([told(solid, 'plan.txt'), told(corners, 'plan.txt')]).toEqual(['stl', 'obj'])
  })

  it('is never told of a recorded run or of a trace, by its head or by its ending: they are told as with no format in the list', () => {
    /** A format that its head tells by a key and a word anywhere in it, and its ending. */
    const marked = formatRow('marked', { head: (said) => said.includes('"kind": "marked"') })
    const run = text('{"format":"superglass-run","source":"recorded","kind": "marked"}')
    const trace = text('{"resourceSpans": [{"attributes": {"kind": "marked"}}]}')
    for (const record of [run, trace]) {
      for (const name of ['day.json', 'day', 'day.marked']) expect(told(record, name, among([marked]))).toBe(told(record, name, among([])))
    }
    expect(told(text('{"kind": "marked", "shapes": []}'), 'day.json', among([marked]))).toBe('marked')
    expect(told(text('a to b'), 'day.marked', among([marked]))).toBe('marked')
  })

  it('is told AFTER the sure marks of text: a diagram, an SVG, a glTF and a STEP file that carry its ending stay what they are', () => {
    expect(told(text('{"format":"superglass","version":7,"nodes":{}}'), 'plan.chart')).toBe('diagram')
    expect(told(text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'), 'plan.chart')).toBe('svg')
    expect(told(text('{"asset":{"version":"2.0","generator":"x"},"scenes":[]}'), 'plan.chart')).toBe('gltf')
    expect(told(text("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('a bracket'),'2;1');\n"), 'plan.chart')).toBe('step')
    expect(told(text('<mxfile><diagram/></mxfile>'), 'plan.chart')).toBe('drawio')
  })

  it('is not told by a name that its row says tells nothing', () => {
    expect(told(text('a to b'), 'plan.quiet')).toBe('unknown')
    expect(toldByNameAmong('plan.quiet', ROWS)).toBe('unknown')
  })

  it('fails the rule of the list where two heads say yes to one text, and the teller then takes the first of the list', () => {
    const twin = formatRow('twin', { head: (said) => said.startsWith('chart') })
    const one = text('chart a')
    expect(headsOf(one, [chart, quiet])).toEqual(['chart'])
    expect(headsOf(one, [twin, chart])).toEqual(['twin', 'chart'])
    expect(told(one, '', among([twin, chart]))).toBe('twin')
  })

  it('hands a head that was cut as not whole, and a small file as whole', () => {
    const whole: boolean[] = []
    const asks = among([formatRow('asks', { head: (_said, all) => whole.push(all) > 0 })])
    tell(text('a'), 1, '', asks)
    tell(text('a'.repeat(TELL_BYTES)), 5000, '', asks)
    expect(whole).toEqual([true, false])
  })
})

describe('a zipped format is told by its row, between the sure marks of a zip and the ending of a 3MF', () => {
  it('is told by the name of the zip, and a 3MF by its mark under that name', () => {
    expect(tell(zip('[Content_Types].xml'), 4096, 'Plan.PACK', ROWS)).toBe('pack')
    expect(tell(zip('3D/3dmodel.model'), 4096, 'plan.pack', ROWS)).toBe('3mf')
    expect(tell(bytes('PK\x03\x04', new Array(22).fill(0), [8, 0, 0, 0], 'part.amf'), 4096, 'plan.pack', ROWS)).toBe('amf')
    expect(tell(zip('[Content_Types].xml'), 4096, 'lego.3mf', ROWS)).toBe('3mf')
    expect(tell(zip('[Content_Types].xml'), 4096, 'report.zip', ROWS)).toBe('unknown')
  })

  it('is no zipped format where the bytes are no zip: a text under that name is the text it is', () => {
    expect(told(text('a to b'), 'notes.pack')).toBe('unknown')
  })

  it('is not told by the ending of a text format: a zip holds zero bytes', () => {
    expect(tell(zip('[Content_Types].xml'), 4096, 'plan.chart', ROWS)).toBe('unknown')
  })
})

describe('a file that is told and never read', () => {
  const old = never('oldPack', { bytes: (head, lowerName) => head[0] === 0xd0 && head[1] === 0xcf && lowerName.endsWith('.old') })
  const zipped = never('zipped', { bytes: (head, lowerName) => head[0] === 0x50 && lowerName.endsWith('.zipped') })
  const cloud = never('cloud', { head: (said) => said.startsWith('<cloud') })
  const backup = never('backup', { name: (lowerName) => lowerName.endsWith('.bak') })
  const lists = among([chart], [old, zipped, cloud, backup])

  it('is told by bytes with a name, and the same bytes under another name tell nothing', () => {
    const compound = bytes([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])
    expect(tell(compound, 4096, 'Plan.OLD', lists)).toBe('oldPack')
    expect(tell(compound, 4096, 'plan.bin', lists)).toBe('unknown')
    expect(tell(zip('x'), 4096, 'plan.zipped', lists)).toBe('zipped')
    expect(tell(zip('x'), 4096, 'plan.zip', lists)).toBe('unknown')
    expect(tell(zip('x'), 4096, 'plan.zipped.3mf', lists)).toBe('3mf')
  })

  it('is told by a head, after the sure marks of text and the heads of the formats', () => {
    expect(told(text('<cloud><page/></cloud>'), 'plan.txt', lists)).toBe('cloud')
    expect(told(text('<svg xmlns="http://www.w3.org/2000/svg"><cloud/></svg>'), 'plan.txt', lists)).toBe('svg')
    expect(told(text('<cloudy'), 'plan.chart', among([formatRow('chart', { head: (said) => said.startsWith('<cloud') })], [cloud]))).toBe('chart')
  })

  it('is told by a name alone, after the names of today, with bytes or with none', () => {
    expect(told(bytes('a', [0], 'b'), 'Plan.BAK', lists)).toBe('backup')
    expect(toldByNameAmong('Plan.BAK', lists)).toBe('backup')
    expect(toldByNameAmong('plan.bak.svg', lists)).toBe('svg')
    expect(told(text('chart a'), 'plan.bak', lists)).toBe('chart')
  })
})

describe('the name alone, where no byte is at hand', () => {
  it('learns the endings that tell a format, before the names of today', () => {
    expect(toldByNameAmong('plan.chart', ROWS)).toBe('chart')
    expect(toldByNameAmong('shelf.CHARTLIB', ROWS)).toBe('chart')
    expect(toldByNameAmong('plan.svg', among([formatRow('drawn', { endings: ['.svg'] })]))).toBe('drawn')
    expect(toldByNameAmong('plan.obj', ROWS)).toBe('obj')
  })

  it('tells nothing of a draw.io file, whose ending tells nothing', () => {
    expect([toldByName('plan.drawio'), toldByName('plan.dio'), toldByName('plan.xml')]).toEqual(['unknown', 'unknown', 'unknown'])
  })
})

/** What the teller says and how many searches of a string it made on the way: its work, whatever the machine. */
function toldWithWork(head: Uint8Array, name: string, lists: Lists): { said: string; searches: number } {
  const text = String.prototype
  const spies = [vi.spyOn(text, 'indexOf'), vi.spyOn(text, 'startsWith'), vi.spyOn(text, 'endsWith'), vi.spyOn(text, 'slice'), vi.spyOn(text, 'includes'), vi.spyOn(text, 'split')]
  try {
    const said = tell(head, 8 * TELL_BYTES, name, lists)
    return { said, searches: spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0) }
  } finally {
    for (const spy of spies) spy.mockRestore()
  }
}

describe('a stranger wrote the file and its name', () => {
  it('asks only the end of a name of a megabyte', () => {
    const lowered = vi.spyOn(String.prototype, 'toLowerCase')
    const ended = vi.spyOn(String.prototype, 'endsWith')
    const said = [told(text('a to b'), `${'a'.repeat(1 << 20)}.CHART`), toldByNameAmong(`${'.chart'.repeat(200_000)}x`, ROWS)]
    const longest = Math.max(...[...lowered.mock.contexts, ...ended.mock.contexts].map((asked) => String(asked).length))
    lowered.mockRestore()
    ended.mockRestore()
    expect(said).toEqual(['chart', 'unknown'])
    expect(longest).toBeLessThanOrEqual(TELL_BYTES)
  })

  it('tells a head that is one comment of 1,024 bytes by its name alone', () => {
    const comment = text(`<!--${'x'.repeat(TELL_BYTES - 4)}`)
    expect(tell(comment, 5000, 'plan.chart', ROWS)).toBe('chart')
    expect(tell(comment, 5000, 'plan.txt', ROWS)).toBe('unknown')
  })

  it('tells a head that was cut in the middle of a letter of UTF-8', () => {
    expect(tell(bytes('chart caf', [0xc3]), 5000, '', ROWS)).toBe('chart')
    expect(tell(bytes('a to caf', [0xc3]), 5000, 'plan.chart', ROWS)).toBe('chart')
    expect(tell(bytes([0xe2, 0x82]), 5000, '', ROWS)).toBe('unknown')
  })

  it('never throws: a row that throws tells nothing, and the rows after it are still asked', () => {
    const thrown = (): never => {
      throw new Error('a row that fails')
    }
    const failing = among(
      [formatRow('broken', { head: thrown, zip: thrown }), chart, pack],
      [never('brokenBytes', { bytes: thrown }), never('brokenHead', { head: thrown }), never('brokenName', { name: thrown })],
    )
    expect(told(text('chart a'), 'x.txt', failing)).toBe('chart')
    expect(told(text('a to b'), 'x.txt', failing)).toBe('unknown')
    expect(tell(zip('x'), 4096, 'plan.pack', failing)).toBe('pack')
    expect(toldByNameAmong('x.txt', failing)).toBe('unknown')
  })

  it.each([
    ['declarations', (n: number) => '<?a?>'.repeat(n / 5)],
    ['comments', (n: number) => '<!---->'.repeat(n / 7)],
    ['one comment that never ends', (n: number) => `<!--${'-'.repeat(n - 4)}`],
    ['quotes of a JSON', (n: number) => `{${'"'.repeat(n - 1)}`],
    ['short lines of an OBJ', (n: number) => 'v 1 2 3\n'.repeat(n / 8)],
    ['blank lines', (n: number) => '\n'.repeat(n)],
    ['quotes in the tag of an SVG', (n: number) => `<svg ${'"'.repeat(n - 5)}`],
    ['equal signs in the tag of an SVG', (n: number) => `<svg ${'='.repeat(n - 5)}`],
    ['the attribute content of an SVG with empty values', (n: number) => `<svg${' content=""'.repeat((n - 4) / 11)}`],
  ])('tells the worst head of %s in work that grows with its bytes alone', (_, worst) => {
    const work = (n: number): number => toldWithWork(text(worst(n)), 'plan.txt', ROWS).searches
    // Four times the bytes may cost four times the work and a little: never the square of it.
    expect(work(TELL_BYTES)).toBeLessThan(6 * work(TELL_BYTES / 4) + 64)
  })
})

describe('the bytes and the name of the caller', () => {
  it('hands a row of the files that are never read a copy of the head: what the row writes there is not written into the file, and no byte past the head lies behind it', () => {
    const seen: number[][] = []
    const scribbles = never('scribbled', {
      bytes: (head) => {
        seen.push([head.length, head.buffer.byteLength])
        head[0] = 0x58
        return false
      },
    })
    for (const file of [text(`hello ${'world '.repeat(800)}`), zip('a'.repeat(5000))]) {
      const before = Array.from(file)
      tell(file, file.length, 'a.txt', among([], [scribbles]))
      expect(Array.from(file)).toEqual(before)
    }
    expect(seen).toEqual([
      [TELL_BYTES, TELL_BYTES],
      [TELL_BYTES, TELL_BYTES],
    ])
  })

  it('tells a file under a name that is no text as it tells one with no name: the bytes where they are sure, else nothing', () => {
    const png = bytes('\x89PNG\r\n\x1a\n')
    for (const name of [null, 5, {}, []]) {
      expect(tell(png, png.length, name as unknown as string), String(name)).toBe('picture')
      expect(told(text('a to b'), name as unknown as string), String(name)).toBe('unknown')
      expect(toldByName(name as unknown as string), String(name)).toBe('unknown')
    }
  })
})

describe('an SVG picture that carries a draw.io drawing', () => {
  const WORD = 'svg-drawio'
  const saidOf = (picture: string, name = 'budget.svg'): string => told(text(picture), name)

  it('is said by a word of its own: the first bytes as draw.io writes them, in either quote, of a file and of one page', () => {
    expect(saidOf(carrier(FILE_VALUE))).toBe(WORD)
    expect(saidOf(carrier(FILE_VALUE.replaceAll('&quot;', '"'), "'"))).toBe(WORD)
    expect(saidOf(carrier('&lt;mxGraphModel&gt;&lt;root/&gt;&lt;/mxGraphModel&gt;'))).toBe(WORD)
    expect(saidOf(carrier('&lt;mxfile/&gt;'))).toBe(WORD)
    expect(saidOf(carrier('&lt;mxfile\n host=&quot;hand&quot;/&gt;'))).toBe(WORD)
  })

  it('is said whatever the name is, behind a byte order mark, and with nothing before the element', () => {
    expect(['budget.txt', 'budget.drawio', 'budget.chart', ''].map((name) => saidOf(carrier(FILE_VALUE), name))).toEqual([WORD, WORD, WORD, WORD])
    expect(told(bytes([0xef, 0xbb, 0xbf], carrier(FILE_VALUE)), 'budget.svg')).toBe(WORD)
    expect(saidOf(carrier(FILE_VALUE, '"', ''))).toBe(WORD)
  })

  it.each([
    ['the words stand in the value of another attribute', pictureOf(`${SIZE} data-kept=' content="${FILE_VALUE}" '`)],
    ['they stand in a comment before the element', pictureOf(SIZE, `<!-- <svg content="${FILE_VALUE}"> -->\n`)],
    ['they stand in a doctype before the element', pictureOf(SIZE, `<!DOCTYPE svg SYSTEM "<svg content='${FILE_VALUE}'">\n`)],
    ['they stand in an element after the tag', pictureOf(SIZE, BEFORE, `<g content="${FILE_VALUE}"/>`)],
    ['they stand in a text after the tag', pictureOf(SIZE, BEFORE, ` content="${FILE_VALUE}" `)],
    ['the attribute stands behind a prefix', pictureOf(`${SIZE} a:content="${FILE_VALUE}"`)],
    ['its name is the end of a longer name', pictureOf(`${SIZE} xcontent="${FILE_VALUE}"`)],
    ['its name goes on', pictureOf(`${SIZE} contents="${FILE_VALUE}"`)],
    ['its name is in other letters', pictureOf(`${SIZE} Content="${FILE_VALUE}"`)],
    ['no white space stands before it', pictureOf(`width="8"content="${FILE_VALUE}"`)],
    ['its value is in no quotes', pictureOf(`${SIZE} content=${FILE_VALUE}`)],
    ['its value begins with a blank', carrier(` ${FILE_VALUE}`)],
    ['its value begins with a numbered escape', carrier(FILE_VALUE.replace('&lt;', '&#60;'))],
    ['its value begins with a tag that is not escaped', carrier(FILE_VALUE.replace('&lt;', '<'))],
    ['the first word of its value goes on', carrier(FILE_VALUE.replace('mxfile', 'mxfiles'))],
    ['the first word of its value is another', carrier(FILE_VALUE.replace('mxfile', 'svg'))],
    ['the first word of its value ends at a mark that is not escaped', carrier('&lt;mxfile>&lt;/mxfile>')],
    ['its value ends with its first word', carrier('&lt;mxfile')],
    ['its value is empty', carrier('')],
    ['a doctype with a bracketed part stands before the element', carrier(FILE_VALUE, '"', '<!DOCTYPE svg [<!ENTITY made "by hand">]>\n')],
    ['the element is named in capital letters', carrier(FILE_VALUE).replace('<svg ', '<SVG ')],
  ])('is an SVG as any other where %s', (_, picture) => {
    expect(saidOf(picture)).toBe('svg')
  })

  it('is said of a head that is cut inside the value, from the byte that ends the first word of the value on', () => {
    const picture = text(carrier(`${FILE_VALUE}${'&lt;mxCell/&gt;'.repeat(100)}`))
    const wordEnds = carrier(FILE_VALUE).indexOf('&lt;mxfile') + '&lt;mxfile'.length
    expect(picture.length).toBeGreaterThan(TELL_BYTES)
    const saidAt = (cut: number): string => tell(picture.subarray(0, cut), picture.length, 'budget.svg', ROWS)
    const said = Array.from({ length: TELL_BYTES + 1 }, (_, cut) => saidAt(cut))
    expect(said.findIndex((word) => word === WORD)).toBe(wordEnds + 1)
    expect(said.slice(wordEnds + 1).every((word) => word === WORD)).toBe(true)
    expect(new Set(said.slice(0, wordEnds + 1))).toEqual(new Set(['svg']))
  })

  it('is not said where the attribute begins past the head: a long style before it leaves the file a picture', () => {
    const picture = text(pictureOf(`${SIZE} style="${'stroke:none;'.repeat(80)}" content="${FILE_VALUE}"`))
    expect(pictureOf(SIZE).length + 8 + 12 * 80).toBeGreaterThan(TELL_BYTES)
    expect(tell(picture, picture.length, 'budget.svg', ROWS)).toBe('svg')
    expect(tell(picture, picture.length, '', ROWS)).toBe('svg')
  })

  it('is not said under the ending of a file that is never read, as svg is not', () => {
    const lists = among([chart], [never('locked', { endings: ['.locked'] })])
    expect(told(text(carrier(FILE_VALUE)), 'budget.locked', lists)).toBe('unknown')
    expect(told(text(pictureOf(SIZE)), 'budget.locked', lists)).toBe('unknown')
    expect(told(text(carrier(FILE_VALUE)), 'budget.svg', lists)).toBe(WORD)
  })

  it('never throws over the heads cut at every byte of a picture, and of one that is damaged in its tag or before it', () => {
    const whole = carrier(FILE_VALUE)
    const damaged = [whole, whole.replace('content="', 'content='), whole.replace('<svg ', '<svg " '), whole.replace('-->', '--'), whole.replace('?>', '')]
    const said = new Set<string>()
    for (const picture of damaged) {
      const all = text(picture)
      for (let cut = 1; cut <= all.length; cut++) said.add(tell(all.subarray(0, cut), all.length, '', ROWS))
    }
    expect([...said].sort()).toEqual(['svg', WORD, 'unknown'])
  })
})
