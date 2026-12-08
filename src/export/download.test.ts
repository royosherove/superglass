import { describe, expect, it } from 'vitest'
import { TECH } from '../name.mjs'
import { documentFileName, exportFileName, safeFileName } from './download'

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
    expect(safeFileName('report\u202egnp.exe')).toBe('report gnp.exe')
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
