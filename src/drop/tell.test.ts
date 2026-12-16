import { describe, expect, it, vi } from 'vitest'
import { marksRead } from '../model/formatMarks'
import { beginsObj } from '../solid/model/obj'
import { isCad, pictureType, tell, TELL_BYTES, toldByName, type Told } from './tell'

const bytes = (...parts: Array<string | number[]>): Uint8Array =>
  Uint8Array.from(parts.flatMap((part) => (typeof part === 'string' ? Array.from(part, (letter) => letter.charCodeAt(0)) : part)))
const text = (value: string): Uint8Array => new TextEncoder().encode(value)
/** Tells a whole small file: its bytes are its head. */
const told = (head: Uint8Array, name = '') => tell(head, head.length, name)

/** What the teller says of a small file, and how many string searches it made on the way: its work, whatever the machine. */
function toldWithWork(head: Uint8Array): { said: Told; searches: number } {
  const spies = [vi.spyOn(String.prototype, 'indexOf'), vi.spyOn(String.prototype, 'startsWith'), vi.spyOn(String.prototype, 'slice')]
  try {
    const said = told(head)
    return { said, searches: spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0) }
  } finally {
    for (const spy of spies) spy.mockRestore()
  }
}

describe('what a file is, by its first bytes', () => {
  it('knows a picture by its signature, whatever its name says', () => {
    expect(told(bytes('\x89PNG\r\n\x1a\n', [0, 0, 0, 13]), 'notes.txt')).toBe('picture')
    expect(told(bytes([0xff, 0xd8, 0xff, 0xe0]), 'photo')).toBe('picture')
    expect(told(bytes('GIF89a', [1, 0, 1, 0]))).toBe('picture')
    expect(told(bytes('RIFF', [36, 0, 0, 0], 'WEBPVP8 '))).toBe('picture')
    expect(told(bytes([0, 0, 0, 28], 'ftypavif', [0, 0, 0, 0]))).toBe('picture')
    expect(told(bytes('BM', [70, 0, 0, 0], [0, 0, 0, 0], [54, 0, 0, 0]))).toBe('picture')
  })

  it('names the type of a picture by its signature, and none for other bytes', () => {
    expect(pictureType(bytes('\x89PNG\r\n\x1a\n'))).toBe('image/png')
    expect(pictureType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(pictureType(bytes('RIFF', [36, 0, 0, 0], 'WEBPVP8 '))).toBe('image/webp')
    expect(pictureType(text('<svg viewBox="0 0 1 1"/>'))).toBeNull()
  })

  it('knows an icon file as a picture', () => {
    const ico = bytes([0, 0, 1, 0, 1, 0], [64, 64, 0, 0, 1, 0, 32, 0], [0, 4, 0, 0], [22, 0, 0, 0])
    expect(told(ico, 'favicon.ico')).toBe('picture')
    expect(told(ico)).toBe('picture')
  })

  it('knows an SVG by its element, with or without a prolog', () => {
    expect(told(text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'))).toBe('svg')
    expect(told(text('\uFEFF<?xml version="1.0"?>\n<!-- drawn by hand -->\n<svg\n width="4">'), 'x.txt')).toBe('svg')
    expect(told(text('<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg width="4">'), 'x.txt')).toBe('svg')
    expect(told(text('<html><body>svg</body></html>'))).toBe('unknown')
  })

  it('takes a page that holds an svg element for no SVG', () => {
    expect(told(text('<!doctype html><html><body><svg></svg></body></html>'), 'page.html')).toBe('unknown')
    expect(told(text('<div><svg viewBox="0 0 1 1"/></div>'))).toBe('unknown')
  })

  it('knows an SVG whose doctype holds a closing bracket inside its bracketed part', () => {
    expect(told(text('<!DOCTYPE svg [<!ENTITY note "a]b">]>\n<svg width="4">'))).toBe('svg')
    expect(told(text('<!DOCTYPE svg [<!ENTITY end "]>">]><svg width="4">'))).toBe('svg')
    expect(told(text('<!DOCTYPE svg [<!ENTITY note "a]b">\n<svg width="4">'))).toBe('unknown')
  })

  it.each(['<??>', '<!---->', '<!DOCTYPE[]>'])('tells a head made of %s over and over, which is no SVG, in work that grows with its length alone', (thing) => {
    const { said, searches } = toldWithWork(text(thing.repeat(Math.floor(TELL_BYTES / thing.length))))
    expect(said).toBe('unknown')
    expect(searches).toBeLessThan(4 * TELL_BYTES)
  })

  it('knows a shape written as parts, a diagram and a glTF by the head of their JSON', () => {
    expect(told(text('{\n  "superglass": "shape/1",\n  "name": "Lego person",\n  "parts": []}'), 'lego.json')).toBe('parts')
    expect(told(text('{"format":"superglass","version":7,"nodes":{}}'), 'lego.shape.json')).toBe('diagram')
    expect(told(text('{"asset":{"version":"2.0","generator":"x"},"scenes":[]}'), 'car.json')).toBe('gltf')
    expect(told(text('{"resourceSpans":[]}'), 'trace.json')).toBe('unknown')
  })

  it('knows a shape written as parts and a diagram by the head of their JSON under either word', () => {
    for (const key of marksRead('parts')) expect(told(text(`{\n  "${key}": "shape/1",\n  "name": "Lego person",\n  "parts": []}`), 'lego.json')).toBe('parts')
    for (const mark of marksRead('drawing')) expect(told(text(`{"format":"${mark}","version":7,"nodes":{}}`), 'lego.shape.json')).toBe('diagram')
    // Another key in front of the form tells nothing.
    expect(told(text('{\n  "form": "shape/1",\n  "parts": []}'), 'lego.json')).toBe('unknown')
  })

  it('knows a GLB by its mark and its version', () => {
    expect(told(bytes('glTF', [2, 0, 0, 0], [20, 0, 0, 0]), 'lego.bin')).toBe('glb')
  })

  it('knows a binary STL by its size alone: 84 bytes and 50 a triangle', () => {
    const head = new Uint8Array(84)
    head[80] = 2
    expect(tell(head, 84 + 50 * 2, 'part')).toBe('stl')
    expect(tell(head, 84 + 50 * 2 + 1, 'part')).toBe('unknown')
    // One that begins with the word of a text STL is still told by its size.
    head.set(text('solid made by a slicer'))
    expect(tell(head, 184)).toBe('stl')
  })

  it('takes a file that ends in .stl for an STL where its bytes do not tell: one whose count is not what its length bears out', () => {
    const head = new Uint8Array(84)
    head[80] = 2
    expect(tell(head, 84 + 50 * 2 + 1, 'part.stl')).toBe('stl')
    expect(tell(head, 84 + 50 * 2 + 1, 'PART.STL')).toBe('stl')
    expect(toldByName('part.stl')).toBe('stl')
  })

  it('knows a PLY by its first line, the word alone, however the line ends', () => {
    expect(told(text('ply\nformat ascii 1.0\n'))).toBe('ply')
    expect(told(text('ply\r\nformat binary_little_endian 1.0\r\n'))).toBe('ply')
    expect(told(text('ply\rformat ascii 1.0\r'))).toBe('ply')
    expect(told(text('plywood is a word\n'))).toBe('unknown')
    expect(told(text('ply format ascii 1.0\n'))).toBe('unknown')
  })

  it('knows an AMF by how it begins, plain or zipped, and by the ending of its name where its beginning does not tell', () => {
    expect(told(text('<?xml version="1.0"?>\n<amf unit="millimeter">'), 'part.amf')).toBe('amf')
    expect(told(bytes('PK\x03\x04', new Array(26).fill(0), 'part.amf'), 'Part.AMF')).toBe('amf')
    expect(told(text('<?xml version="1.0"?>\n<amf unit="millimeter">'), 'part.xml')).toBe('amf')
    expect(told(text('\ufeff<?xml version="1.0"?>\n<!-- made by a program -->\n<amf>'))).toBe('amf')
    expect(told(text('<amf/>'))).toBe('amf')
    // A zip whose first file is named as an AMF: the name's length stands in bytes 26 and 27 of its head.
    expect(told(bytes('PK\x03\x04', new Array(22).fill(0), [8, 0, 0, 0], 'Part.AMF'), 'archive.zip')).toBe('amf')
  })

  it('takes no other XML for an AMF: one whose first element is another, or begins so, or that never ends what stands before it', () => {
    expect(told(text('<?xml version="1.0"?>\n<amfx unit="millimeter">'))).toBe('unknown')
    expect(told(text('<?xml version="1.0"?>\n<model><amf/></model>'))).toBe('unknown')
    expect(told(text('<?xml version="1.0"\n<amf>'))).toBe('unknown')
    expect(told(text('<!-- <amf> '))).toBe('unknown')
    expect(told(bytes('PK\x03\x04', new Array(22).fill(0), [8, 0, 0, 0], 'part.txt'), 'archive.zip')).toBe('unknown')
  })

  it('knows a draw.io file by its first element, the file with its pages or one page, also after a byte order mark, a declaration and a comment', () => {
    expect(told(text('<mxfile host="app"><diagram>'))).toBe('drawio')
    expect(told(text('<mxGraphModel><root>'))).toBe('drawio')
    expect(told(bytes([0xef, 0xbb, 0xbf], '<?xml version="1.0" encoding="UTF-8"?>\n<!-- made by hand -->\n<mxfile>'))).toBe('drawio')
    expect(told(text('<mxfile/>'), 'plan.json')).toBe('drawio')
  })

  it('takes no other XML for a draw.io file: an element that only begins so, one in other letters, one after a document type, one inside another and one past the first bytes', () => {
    expect(told(text('<mxfilex>'))).toBe('unknown')
    expect(told(text('<MXFILE>'))).toBe('unknown')
    expect(told(text('<mxfile'))).toBe('unknown')
    expect(told(text('<!DOCTYPE mxfile><mxfile>'))).toBe('unknown')
    expect(told(text('<model><mxfile/></model>'))).toBe('unknown')
    const late = text(`<!--${' '.repeat(TELL_BYTES)}--><mxfile>`)
    expect(tell(late.subarray(0, TELL_BYTES), late.length)).toBe('unknown')
    // The name learns no ending: where the bytes do not tell, such a file is what it was.
    expect(told(text('boxes and arrows'), 'plan.drawio')).toBe('unknown')
  })

  it('still knows an SVG that holds the word of a draw.io file, and an AMF', () => {
    expect(told(text('<svg xmlns="http://www.w3.org/2000/svg"><mxfile/></svg>'))).toBe('svg')
    expect(told(text('<?xml version="1.0"?><amf unit="millimeter"><mxfile/></amf>'))).toBe('amf')
  })

  it('tells a head of declarations before a draw.io file in work that grows with its length alone', () => {
    const { said, searches } = toldWithWork(text(`${'<?a?>'.repeat(200)}<mxfile>`))
    expect(said).toBe('drawio')
    expect(searches).toBeLessThan(4 * TELL_BYTES)
  })

  it('knows a text STL by its first word', () => {
    expect(told(text('solid lego\n facet normal 0 0 1\n'))).toBe('stl')
    expect(told(text('solidarity is a word\n'))).toBe('unknown')
  })

  it('knows an OBJ by its lines, of which corners come first', () => {
    expect(told(text('# made by hand\nmtllib lego.mtl\no leg\nv 0 0 0\nv 1.5 0 -2e-3\nv 0 1 0\nf 1 2 3\n'))).toBe('obj')
    expect(told(text('v is a letter\nand this is a text\n'))).toBe('unknown')
    // A head that was cut in the middle of a line is judged by its whole lines.
    const long = text(`v 0 0 0\n${'v 1 2 3\n'.repeat(200)}`)
    expect(tell(long.subarray(0, TELL_BYTES), long.length)).toBe('obj')
  })

  it('knows a 3MF by the name of its model inside the zip, or by its ending where that lies further in', () => {
    expect(told(bytes('PK\x03\x04', new Array(26).fill(0), '3D/3dmodel.model'), 'x.zip')).toBe('3mf')
    expect(told(bytes('PK\x03\x04', new Array(26).fill(0), '[Content_Types].xml'), 'lego.3mf')).toBe('3mf')
    expect(told(bytes('PK\x03\x04', new Array(26).fill(0), 'report.docx'), 'report.zip')).toBe('unknown')
  })

  it('knows a STEP file by its first words', () => {
    expect(told(text("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('a bracket'),'2;1');\n"), 'bracket.txt')).toBe('step')
    expect(told(text('ISO-10303-21 is the standard such a file follows\n'))).toBe('unknown')
    expect(told(text('see ISO-10303-21;\n'))).toBe('unknown')
  })

  it('knows an IGES file by its first line: 80 characters, an S in column 73 and the number 1 after it', () => {
    const line = (words: string, section: string, number: string, end = '\n'): string => `${words.padEnd(72)}${section}${number.padStart(7)}${end}`
    const file = (first: string): Uint8Array => text(`${first}${line('1H,,1H;,4HSLOT', 'G', '1')}`)
    expect(told(file(line('a slot, drawn by hand', 'S', '1')), 'slot.txt')).toBe('iges')
    expect(told(file(line('', 'S', '0000001', '\r\n')))).toBe('iges')
    expect(told(file(line('a slot, drawn by hand', 'G', '1')))).toBe('unknown')
    expect(told(file(line('a slot, drawn by hand', 'S', '2')))).toBe('unknown')
    expect(told(file(`${'a line of 79 characters'.padEnd(71)}S${'1'.padStart(7)}\n`))).toBe('unknown')
    expect(told(file(line('two short lines\nin its first 80 characters', 'S', '1')))).toBe('unknown')
  })

  it('says an empty file is empty, whatever its name', () => {
    expect(tell(new Uint8Array(0), 0, 'photo.png')).toBe('empty')
  })
})

describe('a name breaks a tie, and only a tie', () => {
  it('speaks where the bytes do not tell', () => {
    expect(told(text('<!-- a long licence -->'), 'logo.svg')).toBe('svg')
    expect(told(text('not a picture at all'), 'scan.JPG')).toBe('picture')
    expect(told(text('{ "name": "Bicycle" }'), 'bicycle.shape.json')).toBe('parts')
    expect(told(text('# only comments so far\n'), 'lego.obj')).toBe('obj')
    expect(told(text('a pdf, a text, anything'), 'notes.pdf')).toBe('unknown')
  })

  it('is silent where the bytes tell: a type that lies does not win', () => {
    expect(told(bytes('\x89PNG\r\n\x1a\n'), 'drawing.svg')).toBe('picture')
    expect(told(text('<svg viewBox="0 0 1 1"></svg>'), 'photo.png')).toBe('svg')
    expect(told(bytes('glTF', [2, 0, 0, 0]), 'model.obj')).toBe('glb')
  })

  it('reads the endings of a CAD file where its bytes do not tell, and no name that only looks like one', () => {
    expect(told(text('a part whose first bytes say nothing'), 'bracket.step')).toBe('step')
    expect(toldByName('BRACKET.STP')).toBe('step')
    expect(toldByName('plate.iges')).toBe('iges')
    expect(toldByName('Plate.IGS')).toBe('iges')
    for (const name of ['step', 'misstep', 'first.steps', 'bracket.step.txt', 'pigs']) expect(toldByName(name)).toBe('unknown')
    expect(told(text('<svg viewBox="0 0 1 1"></svg>'), 'drawing.step')).toBe('svg')
  })

  it('reads the endings it knows', () => {
    expect(toldByName('Icon.SVG')).toBe('svg')
    expect(toldByName('favicon.ico')).toBe('picture')
    expect(toldByName('car.gltf')).toBe('gltf')
    expect(toldByName('part.amf')).toBe('amf')
    expect(toldByName('README')).toBe('unknown')
    expect(toldByName('plain.json')).toBe('unknown')
  })

  it('asks no pattern of a name, which a stranger wrote: its end is held against the endings that are known, in either case of letters', () => {
    const asked = [vi.spyOn(RegExp.prototype, 'test'), vi.spyOn(RegExp.prototype, 'exec')]
    const told = ['Icon.SVG', 'photo.JPeG', 'scan.jpg', 'thing.Shape.JSON', 'part.AMF', 'part.obj', 'part.Stl', 'BRACKET.STP', 'my.svg.txt', 'svg'].map(toldByName)
    const patterns = asked.map((spy) => spy.mock.calls.length)
    asked.forEach((spy) => spy.mockRestore())
    expect(told).toEqual(['svg', 'picture', 'picture', 'parts', 'amf', 'obj', 'stl', 'step', 'unknown', 'unknown'])
    expect(patterns).toEqual([0, 0])
  })

  it('asks no pattern of the name of a zip either: the ending that says a 3MF is held against the end of the name, in either case of letters', () => {
    const zip = bytes('PK\x03\x04', new Array(26).fill(0), '[Content_Types].xml')
    const asked = [vi.spyOn(RegExp.prototype, 'test'), vi.spyOn(RegExp.prototype, 'exec')]
    const forms = ['lego.3mf', 'LEGO.3MF', 'lego.3mf.zip', `${'.3mf'.repeat(2000)}x`].map((name) => tell(zip, 4096, name))
    const patterns = asked.map((spy) => spy.mock.calls.length)
    asked.forEach((spy) => spy.mockRestore())
    expect(forms).toEqual(['3mf', '3mf', 'unknown', 'unknown'])
    expect(patterns).toEqual([0, 0])
  })
})

describe('a told file that is a CAD file', () => {
  it('is a STEP or an IGES file', () => {
    for (const form of ['step', 'iges'] as const) expect(isCad(form)).toBe(true)
    for (const other of ['stl', 'glb', 'svg', 'unknown'] as const) expect(isCad(other)).toBe(false)
    expect(isCad(undefined)).toBe(false)
  })
})

describe('the page and the reader of models tell an OBJ by its first lines alike', () => {
  const FACED = 'f 1 2 3\nv 0 0 0\nv 1 0 0\nv 0 1 0\n'
  const SHEET = 'v 0 0 0\nv 4 0 0\nv 4 2 0\nf 1 2 3\n'

  /** A text, and whether its first lines are an OBJ's: this table is the one place that holds the two tellers to one answer. */
  it.each<[string, string, boolean]>([
    ['a first line `l` that goes on after a backslash', `l 1 2 \\\n3 4\n${SHEET}`, true],
    ['a first line `vt` that goes on, where CR LF ends a line', `vt 0.5 \\\r\n0.5\r\n${SHEET}`, true],
    ['a first line `g` that goes on', `g a part \\\nof two lines\n${SHEET}`, true],
    ['a line that goes on twice', `l 1 2 \\\n3 4 \\\n5 6\n${SHEET}`, true],
    ['a remark that ends in a backslash, which does not go on', `# from C:\\models\\\n${SHEET}`, true],
    ['a line of no word of an OBJ after a remark that ends in a backslash: a remark does not go on', `# from C:\\models\\\nnot a word of it\n${SHEET}`, false],
    ['lines of one backslash after a face and three vertices', `${FACED}${'\\\n'.repeat(400)}`, false],
    ['the same, longer than the first bytes that are looked at', `${FACED}${'\\\n'.repeat(4000)}`, false],
    ['the same where CR LF ends a line', `${FACED}${'\\\r\n'.repeat(300)}`, false],
    ['lines of blanks and a backslash', `${FACED}${'  \\\n'.repeat(250)}`, false],
    ['lines of two backslashes', `${FACED}${'\\\\\n'.repeat(300)}`, false],
    ['lines of a letter that is no word of an OBJ and a backslash', `${FACED}${'x\\\n'.repeat(300)}`, false],
    ['a word and its backslash with no blank between them', `${FACED}g\\\nof two lines\n`, false],
    ['lines of one backslash after a line `g` that goes on, whose own they are', `${FACED}g \\\n${'\\\n'.repeat(400)}`, true],
  ])('%s', async (_, text, obj) => {
    const head = new TextEncoder().encode(text)
    expect([tell(head.subarray(0, TELL_BYTES), head.length) === 'obj', await beginsObj(new Blob([text]))]).toEqual([obj, obj])
  })
})
