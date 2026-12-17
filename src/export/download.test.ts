import { describe, expect, it } from 'vitest'
import { OBEYED } from '../api/fields'
import { subDiagramsOf } from '../model/diagrams'
import { scenariosOf } from '../model/factory'
import { TECH } from '../name.mjs'
import { loadSample, SAMPLES } from '../samples'
import { documentFileName, exportFileName, nameAsOf, safeFileName } from './download'

/** A text made of code points: no file holds a character that nobody sees. */
const unseen = (...points: number[]): string => String.fromCodePoint(...points)

describe('safeFileName', () => {
  it('keeps an ordinary name as it is', () => {
    expect(safeFileName('Kitchen sink')).toBe('Kitchen sink')
    expect(safeFileName('Checkout flow v2')).toBe('Checkout flow v2')
    expect(safeFileName('re-design (final)')).toBe('re-design (final)')
  })

  it('keeps letters from other scripts', () => {
    expect(safeFileName('Übersicht – Zahlungen')).toBe('Übersicht – Zahlungen')
    expect(safeFileName('支付架构')).toBe('支付架构')
  })

  it('turns characters no file system accepts into spaces', () => {
    expect(safeFileName('Payments: v2/draft')).toBe('Payments v2 draft')
    expect(safeFileName('a<b>c|d"e*f\\g?')).toBe('a b c d e f g')
  })

  it('collapses white space, line breaks and control characters', () => {
    expect(safeFileName('  two\n\tlines\u0000 here  ')).toBe('two lines here')
  })

  it('removes invisible direction overrides that could disguise the extension', () => {
    expect(safeFileName('report\u202egnp.exe')).toBe('reportgnp.exe')
  })

  it.each([
    ['a blank filler', unseen(0x3164)],
    ['a variation selector', unseen(0xfe00)],
    ['the selector of an emoji', unseen(0xfe0f)],
    ['a filler, a selector and a space of no width', unseen(0x3164, 0xfe00, 0x200b)],
    ['an accent with no letter under it', unseen(0x301)],
    ['a joiner of no width', unseen(0x200d)],
  ])('names a drawing called by %s alone as an unnamed one', (_what, name) => {
    expect(safeFileName(name)).toBe('Untitled diagram')
  })

  it('leaves a direction mark or a space of no width between letters out, with no blank in its place', () => {
    expect(safeFileName(`re${unseen(0x202e)}view${unseen(0x200b)}er`)).toBe('reviewer')
  })

  it('leaves out every invisible character of the app\'s list and every variation selector', () => {
    const leftOut = new RegExp(`${OBEYED.source}|\\p{Variation_Selector}`, 'u')
    const stays: string[] = []
    for (let point = 0; point <= 0x10ffff; point += 1) {
      const mark = String.fromCodePoint(point)
      if (!leftOut.test(mark)) continue
      if (safeFileName(mark) !== 'Untitled diagram' || safeFileName(`a${mark}b`) !== 'ab') stays.push(`U+${point.toString(16)}`)
    }
    expect(stays).toEqual([])
  })

  it('keeps the selector that draws an emoji in colour behind its pictograph, and no selector elsewhere', () => {
    expect(safeFileName(`${unseen(0x2699, 0xfe0f)} Settings`)).toBe(`${unseen(0x2699, 0xfe0f)} Settings`)
    expect(safeFileName(`${unseen(0x2699, 0xfe0f, 0xfe0f)} Settings`)).toBe(`${unseen(0x2699, 0xfe0f)} Settings`)
    expect(safeFileName(`S${unseen(0xfe0f)}ettings${unseen(0xfe0e)}`)).toBe('Settings')
  })

  it('leaves out a half of a pair that stands alone, so that two halves parted by a character that is left out do not join into one that nobody sees', () => {
    for (const between of [0x200b, 0xfe0f, 0x202e, 0x7f, 0xad]) {
      expect(safeFileName(`x${String.fromCharCode(0xdb40)}${unseen(between)}${String.fromCharCode(0xdc41)}y`), between.toString(16)).toBe('xy')
    }
    const hidden = [...'run x.sh'].map((letter) => 0xe0000 + letter.charCodeAt(0)).map((tag) => unseen(tag))
    const parted = hidden.map((tag) => `${tag[0]}${unseen(0x200b)}${tag[1]}`).join('')
    expect(safeFileName(`Plan${parted}`)).toBe('Plan')
    expect(safeFileName(`a${String.fromCharCode(0xd83d)}`)).toBe('a')
  })

  it('keeps a name of an emoji alone or of signs alone: a person sees it', () => {
    expect(safeFileName(unseen(0x1f680))).toBe(unseen(0x1f680))
    expect(safeFileName('+++')).toBe('+++')
  })

  it('finds no such character in the name of an example, of its diagrams inside or of its scenarios, so their files keep their names', () => {
    const names = SAMPLES.flatMap(({ id }) => {
      const doc = loadSample(id)
      if (!doc) throw new Error(`There is no example "${id}".`)
      return [doc.name, ...Object.values(subDiagramsOf(doc)).map((diagram) => diagram.name), ...scenariosOf(doc).map((scenario) => scenario.name)]
    })
    expect(names.filter((name) => name.replace(OBEYED, '') !== name || /\p{Variation_Selector}/u.test(name) || !/[\p{L}\p{N}\p{S}\p{P}]/u.test(name))).toEqual([])
  })

  it('never starts with a dot or ends with a dot or a space', () => {
    expect(safeFileName('.hidden')).toBe('hidden')
    expect(safeFileName('trailing. ')).toBe('trailing')
    expect(safeFileName('...')).toBe('Untitled diagram')
  })

  it('falls back when nothing usable is left', () => {
    expect(safeFileName('')).toBe('Untitled diagram')
    expect(safeFileName('   ')).toBe('Untitled diagram')
    expect(safeFileName('///')).toBe('Untitled diagram')
    expect(safeFileName('', 'untitled')).toBe('untitled')
  })

  it('drops the extension of the file a diagram was opened from', () => {
    expect(safeFileName('Orders.superglass.json')).toBe('Orders')
    expect(safeFileName('Orders.JSON')).toBe('Orders')
    expect(safeFileName('Orders.v2')).toBe('Orders.v2')
  })

  it('drops either ending of a drawing’s file, whatever its capitals, and gives a name of either ending no second one', () => {
    for (const end of TECH.drawing.read) {
      expect([`Orders${end}`, `Orders${end.toUpperCase()}`].map((name) => safeFileName(name))).toEqual(['Orders', 'Orders'])
      expect(exportFileName(`Orders${end}`, TECH.drawing.written)).toBe(`Orders${TECH.drawing.written}`)
    }
  })

  it('steps around names Windows reserves for devices', () => {
    expect(safeFileName('con')).toBe('con diagram')
    expect(safeFileName('LPT1')).toBe('LPT1 diagram')
    expect(safeFileName('nul.backup')).toBe('Diagram nul.backup')
    expect(safeFileName('console')).toBe('console')
  })

  it('limits the length without cutting a character in half', () => {
    expect(safeFileName('x'.repeat(300))).toHaveLength(80)
    const emoji = safeFileName('😀'.repeat(200))
    expect(Array.from(emoji)).toHaveLength(80)
    // Half a surrogate pair cannot be encoded: this throws if the cut landed inside a character.
    expect(() => encodeURIComponent(emoji)).not.toThrow()
  })
})

describe('exportFileName', () => {
  it('adds the extension, simple or compound', () => {
    expect(exportFileName('Kitchen sink', 'png')).toBe('Kitchen sink.png')
    expect(exportFileName('Kitchen sink', 'superglass.json')).toBe('Kitchen sink.superglass.json')
    expect(exportFileName('Kitchen sink', '.glb')).toBe('Kitchen sink.glb')
  })

  it('names an untitled diagram', () => {
    expect(exportFileName('', 'pdf')).toBe('Untitled diagram.pdf')
  })

  it('does not double the extension of a diagram named after its file', () => {
    expect(exportFileName('Orders.superglass.json', 'superglass.json')).toBe('Orders.superglass.json')
    expect(exportFileName('Orders.superglass.json', 'png')).toBe('Orders.png')
  })
})

describe('exportFileName, of a name that is long in bytes', () => {
  const bytes = (name: string): number => new TextEncoder().encode(name).length

  it('is 255 bytes at the most with its extension: a name of 80 letters of four bytes each is cut at a whole letter', () => {
    const face = String.fromCodePoint(0x1f600)
    for (const ending of ['svg', 'superglass.json']) {
      const name = exportFileName(face.repeat(200), ending)
      expect(bytes(name)).toBeLessThanOrEqual(255)
      expect(bytes(name)).toBeGreaterThan(250)
      expect(name).toBe(`${face.repeat(Math.floor((255 - ending.length - 1) / 4))}.${ending}`)
    }
  })

  it('leaves a name that fits as it is', () => {
    const han = String.fromCodePoint(0x56fe).repeat(80)
    expect(exportFileName(han, 'svg')).toBe(`${han}.svg`)
  })
})

describe('nameAsOf', () => {
  /** A phase of this name, with an id that no name here is. */
  const named = (name: string): { id: string; name: string } => ({ id: 'p_2', name })
  const file = (drawing: string, phase: string, ending = 'png'): string => exportFileName(nameAsOf(drawing, named(phase)), ending)
  const bytes = (name: string): number => new TextEncoder().encode(name).length

  it('names a file of a drawing as of a phase after both', () => {
    expect(file('Ticket to pull request in three phases', 'Pilot')).toBe('Ticket to pull request in three phases, as of Pilot.png')
    expect(nameAsOf('Shop', named('Pilot'))).toBe('Shop, as of Pilot')
  })

  it('a name that fits is the two names joined, as they are written: a file name is made of it afterwards', () => {
    const drawing = 'x'.repeat(67)
    expect(nameAsOf(drawing, named('Pilot'))).toBe(`${drawing}, as of Pilot`)
    expect(file(drawing, 'Pilot')).toBe(`${drawing}, as of Pilot.png`)
  })

  it('where the two are longer than a name may be, the name of the drawing gives way and the phase stays whole', () => {
    expect(file('x'.repeat(68), 'Pilot')).toBe(`${'x'.repeat(67)}, as of Pilot.png`)
    const phase = 'p'.repeat(40)
    expect(file('x'.repeat(300), phase)).toBe(`${'x'.repeat(32)}, as of ${phase}.png`)
    expect(file(`${'x'.repeat(30)} . ${'y'.repeat(60)}`, phase)).toBe(`${'x'.repeat(30)}, as of ${phase}.png`)
  })

  it('cuts the name of the drawing at a whole letter', () => {
    const name = file(String.fromCodePoint(0x1f600).repeat(90), 'Pilot')
    expect(() => encodeURIComponent(name)).not.toThrow()
    expect(bytes(name)).toBeLessThanOrEqual(255)
    expect(Array.from(name).length).toBeGreaterThan(50)
    expect(name.endsWith(', as of Pilot.png')).toBe(true)
  })

  it('a phase named in marks that a file name cannot hold is said in the letters that are left, whole', () => {
    // A slash, a colon, a direction override, a line break, an angle bracket and a question mark around the letters.
    const hostile = `${String.fromCodePoint(0x2f, 0x3a)}Pi${String.fromCodePoint(0x202e, 0x0a)}lot${String.fromCodePoint(0x3c, 0x3f)}`
    expect(file('Shop', hostile)).toBe('Shop, as of Pi lot.png')
    expect(file('x'.repeat(200), hostile)).toBe(`${'x'.repeat(66)}, as of Pi lot.png`)
    const marksAlone = String.fromCodePoint(0x2f, 0x5c, 0x3a, 0x2a)
    expect(file('Shop', marksAlone)).toBe('Shop, as of p_2.png')
  })

  it('a phase whose name leaves nothing in the name of a file is said there by its id: dots alone, the ending of a drawing’s file', () => {
    for (const name of ['..', '.', ' . ', '.json', '.JSON', ...TECH.drawing.read]) expect(file('Plain', name), name).toBe('Plain, as of p_2.png')
    expect(file('Plain', 'v2.json')).toBe('Plain, as of v2.png')
    expect(file('Plain', '.hidden')).toBe('Plain, as of .hidden.png')
  })

  it('the whole name of the file is 255 bytes at the most: the name of the drawing gives way at a whole letter and the phase stays whole', () => {
    const face = String.fromCodePoint(0x1f600)
    const han = String.fromCodePoint(0x56fe)
    for (const [drawing, phase] of [[face.repeat(200), face.repeat(20)], [face.repeat(52), han.repeat(40)], [han.repeat(120), 'Pilot'], ['x'.repeat(300), han.repeat(40)]]) {
      for (const ending of ['svg', 'pptx', 'superglass.json']) {
        const name = file(drawing, phase, ending)
        expect(bytes(name), name).toBeLessThanOrEqual(255)
        expect(name.endsWith(`, as of ${phase}.${ending}`), name).toBe(true)
        expect(() => encodeURIComponent(name)).not.toThrow()
        expect(Array.from(name)[0]).toBe(Array.from(drawing)[0])
      }
    }
  })
})

describe('documentFileName', () => {
  const bytes = (name: string): number => new TextEncoder().encode(name).length

  it('names the design document of a drawing after it', () => {
    expect(documentFileName('Ticket line', 'md')).toBe('Ticket line - design document.md')
    expect(documentFileName('x'.repeat(300), 'html')).toBe(`${'x'.repeat(80)} - design document.html`)
  })

  it.each(['md', 'html'] as const)('fits a file\'s name in bytes for a drawing named in letters of three bytes: as %s', (extension) => {
    const name = documentFileName('支'.repeat(80), extension)
    expect(bytes(name)).toBeLessThanOrEqual(255)
    expect(name).toMatch(new RegExp(`^支+ - design document\\.${extension}$`))
  })

  it('cuts at a whole letter, and gives both files of one drawing the same name before the extension', () => {
    const md = documentFileName('😀'.repeat(80), 'md')
    expect(() => encodeURIComponent(md)).not.toThrow()
    expect(documentFileName('😀'.repeat(80), 'html')).toBe(md.replace(/md$/, 'html'))
  })

  it('leaves no blank and no dot where the name was cut', () => {
    expect(documentFileName(`${'支'.repeat(76)} . 支支支支`, 'md')).toBe(`${'支'.repeat(76)} - design document.md`)
  })
})
