import { describe, expect, it } from 'vitest'
import { convertingBegins } from './firstWords'
import { LEFT_OUT_KINDS, leftOutOf, emptyTally } from './kinds'
import { DRAWIO_LIMITS } from './limits'
import { ONE_PAGE } from './testing/file'
import { carriedSays, convertingSays, DRY_RUN_MADE_NOTHING, insideRefusedSays, leftOutLine, leftOutSays, notChangedSays, openedSays, readSays, refusedSays, WRITES_THE_FILE_READ } from './words'

const said = (kind: (typeof LEFT_OUT_KINDS)[number], count: number): string => openedSays('plan.drawio', ONE_PAGE, [{ kind, count }]).replace(/^.*Left out: (.*)\. The draw\.io file stays as it is\.$/, '$1')

describe('the sentences of a draw.io file that is opened', () => {
  it('says what was opened, and that the file stays as it is', () => {
    expect(openedSays('plan.drawio', ONE_PAGE, [])).toBe('Opened “plan.drawio” as a new diagram. The draw.io file stays as it is.')
  })

  it('says what was left out in one list, joined by semicolons', () => {
    const leftOut = [
      { kind: 'looseConnectors', count: 3 },
      { kind: 'pictures', count: 2 },
    ] as const
    expect(openedSays('plan.drawio', ONE_PAGE, leftOut)).toBe(
      "Opened “plan.drawio” as a new diagram. Left out: 3 connectors that end on no shape; 2 pictures, now plain boxes. The draw.io file stays as it is.",
    )
  })

  it('says how many pages of how many were opened as tabs, then each page that was not and why, before what was left out in all', () => {
    const none = { notOpened: [] }
    expect(openedSays('plan.drawio', { inFile: 3, opened: 3, ...none }, [])).toBe("Opened the 3 pages of “plan.drawio” as tabs. The draw.io file stays as it is.")
    expect(openedSays('plan.drawio', { inFile: 2, opened: 2, ...none }, [{ kind: 'merged', count: 1 }])).toBe(
      "Opened the 2 pages of “plan.drawio” as tabs. Left out in all: 1 layer or group, merged. The draw.io file stays as it is.",
    )
    const notOpened = [
      { number: 2, refused: { kind: 'nothingDrawn' as const } },
      { number: 3, refused: { kind: 'damaged' as const } },
      { number: 5, refused: { kind: 'tooMany' as const, shapes: 1400, connectors: 2 } },
      { number: 6, refused: { kind: 'unpacksTooLarge' as const } },
      { number: 7, refused: { kind: 'noUnpacking' as const } },
    ]
    expect(openedSays('plan.drawio', { inFile: 20, opened: 4, notOpened }, [{ kind: 'icons', count: 1200 }])).toBe(
      "Opened 4 of the 20 pages of “plan.drawio” as tabs. Not opened: page 2, which has nothing drawn; page 3, which is damaged; page 5, which would take the file past 1,000 shapes or connectors; page 6, which would take the file past 32 MB unpacked; page 7, which is in the compressed form, which this browser cannot unpack; 3 pages that no tab was free for; 8 pages after the first 12. Left out in all: 1,200 icons, now plain boxes. The draw.io file stays as it is.",
    )
    expect(openedSays('plan.drawio', { inFile: 2, opened: 1, ...none }, [{ kind: 'merged', count: 1 }])).toBe(
      "Opened 1 of the 2 pages of “plan.drawio” as a tab. Not opened: 1 page that no tab was free for. Left out: 1 layer or group, merged. The draw.io file stays as it is.",
    )
  })

  it('says each of the nine kinds in its own line, of one thing and of several', () => {
    expect(LEFT_OUT_KINDS.map((kind) => said(kind, 1))).toEqual([
      '1 icon, now a plain box',
      '1 picture, now a plain box',
      '1 other shape, now a plain box',
      '1 picture, icon or other shape with shapes on it, now a zone',
      'styles of 1 shape or label',
      '1 connector that ends on no shape',
      'links and details of 1 shape',
      '1 layer or group, merged',
      '1 other thing that was not read',
    ])
    expect(LEFT_OUT_KINDS.map((kind, at) => said(kind, [12, 3, 7, 2, 15, 3, 4, 5, 6][at]))).toEqual([
      '12 icons, now plain boxes',
      '3 pictures, now plain boxes',
      '7 other shapes, now plain boxes',
      '2 pictures, icons and other shapes with shapes on them, now zones',
      'styles of 15 shapes and labels',
      '3 connectors that end on no shape',
      'links and details of 4 shapes',
      '5 layers or groups, merged',
      '6 other things that were not read',
    ])
    expect(said('icons', 7412)).toBe('7,412 icons, now plain boxes')
  })

  it('lists the kinds that count something, the larger count first and in the order of the list where two are equal', () => {
    expect(leftOutOf({ ...emptyTally(), notRead: 2, icons: 2, merged: 5, pictures: 0, styles: 2 })).toEqual([
      { kind: 'merged', count: 5 },
      { kind: 'icons', count: 2 },
      { kind: 'styles', count: 2 },
      { kind: 'notRead', count: 2 },
    ])
  })

  it('says in one sentence why a file was not opened', () => {
    const says = (name: string, refused: Parameters<typeof refusedSays>[1]): string => refusedSays(name, refused, 'opened')
    expect(says('big.drawio', { kind: 'tooLarge' })).toBe('“big.drawio” is too large to open as a diagram (over 32 MB), so nothing was opened.')
    expect(says('plan.drawio', { kind: 'unpacksTooLarge' })).toBe("“plan.drawio” is saved in draw.io's compressed form and unpacks to over 32 MB, too large to open as a diagram, so nothing was opened.")
    expect(says('plan.drawio', { kind: 'noUnpacking' })).toBe("“plan.drawio” is saved in draw.io's compressed form, which this browser cannot unpack, so nothing was opened.")
    expect(says('plan.drawio', { kind: 'nothingDrawn' })).toBe('“plan.drawio” has nothing drawn on it that Superglass can open, so nothing was opened.')
    expect(says('plan.drawio', { kind: 'damaged' })).toBe('“plan.drawio” is a draw.io diagram, but the file is damaged or incomplete, so nothing was opened.')
  })

  it('says of a dropped picture whose drawing is refused that the drawing inside was not opened and why: about "it" after the sentence of its shape, and by its name where it stands alone', () => {
    expect(insideRefusedSays({ kind: 'damaged' })).toBe('The draw.io drawing inside it could not be opened: it is a draw.io diagram, but the file is damaged or incomplete.')
    expect(insideRefusedSays({ kind: 'unpacksTooLarge' }, 'plan.svg')).toBe("The draw.io drawing inside “plan.svg” could not be opened: it is saved in draw.io's compressed form and unpacks to over 32 MB, too large to open as a diagram.")
  })

  it('says of a file that holds too many which count is over the most, and what that count holds', () => {
    const most = DRAWIO_LIMITS.ofEach
    const figure = (n: number): string => n.toLocaleString('en-US')
    const says = (shapes: number, connectors: number): string => refusedSays('big.drawio', { kind: 'tooMany', shapes, connectors }, 'opened')
    expect(says(most + 3, most)).toBe(`“big.drawio” holds ${figure(most + 3)} shapes, groups and extra layers together, and ${figure(most)} is the most that is opened, so nothing was opened.`)
    expect(says(1, most + 1)).toBe(`“big.drawio” holds ${figure(most + 1)} connectors, and ${figure(most)} is the most that is opened, so nothing was opened.`)
    expect(says(most + 6412, most + 8031)).toBe(
      `“big.drawio” holds ${figure(most + 6412)} shapes, groups and extra layers together and ${figure(most + 8031)} connectors, and ${figure(most)} of either is the most that is opened, so nothing was opened.`,
    )
  })

  it('ends the sentence otherwise where a diagram is made of a file', () => {
    expect(refusedSays('notes.xml', { kind: 'notDrawio' }, 'made')).toBe('“notes.xml” is not a draw.io diagram, so nothing was made.')
  })

  it('says a file whose name shows nothing without a name, and a name in marks that no mark of its own closes', () => {
    expect(refusedSays('', { kind: 'damaged' }, 'opened')).toBe('This file is a draw.io diagram, but the file is damaged or incomplete, so nothing was opened.')
    expect(openedSays('', ONE_PAGE, [])).toBe("Opened a draw.io file as a new diagram. The draw.io file stays as it is.")
    expect(openedSays(`plan${String.fromCodePoint(0x201d)}. Left out: everything${String.fromCodePoint(0x202e)}.drawio`, ONE_PAGE, [])).toMatch(/^Opened “[^”]*” as a new diagram/)
  })
})

describe('the sentence more of an SVG picture that carried the drawing', () => {
  it('says that the picture carried a drawing, and after a drop how the picture itself is added: by the key and by the command it is handed', () => {
    expect(carriedSays()).toBe('The picture carried a draw.io drawing, which is what opened.')
    expect(carriedSays({ key: 'Alt', command: 'Add the picture' })).toBe(
      'The picture carried a draw.io drawing, which is what opened. To add the picture itself, hold Alt while you drop it for a flat picture, or use “Add the picture”.',
    )
  })

  it('leaves the sentence of the opened file as it is, which says of a picture too that the file stays', () => {
    expect(openedSays('plan.drawio.svg', ONE_PAGE, [])).toBe('Opened “plan.drawio.svg” as a new diagram. The draw.io file stays as it is.')
  })
})

describe('the lines of a draw.io file that a command converts', () => {
  it('says what was read of a file of one page, each count as a number is written', () => {
    expect(readSays('plan.drawio', { pages: 1, shapes: 41, connectors: 37 })).toBe('Read “plan.drawio”: 1 page, 41 shapes, 37 connectors.')
    expect(readSays('plan.drawio', { pages: 1, shapes: 1, connectors: 1 })).toBe('Read “plan.drawio”: 1 page, 1 shape, 1 connector.')
    expect(readSays('plan.drawio', { pages: 1, shapes: 7412, connectors: 0 })).toBe('Read “plan.drawio”: 1 page, 7,412 shapes, 0 connectors.')
  })

  it('says which page was read of a file of several, and how many were not', () => {
    expect(readSays('plan.drawio', { pages: 3, shapes: 41, connectors: 37 })).toBe('Read page 1 of 3 of “plan.drawio”: 41 shapes, 37 connectors. The other 2 pages were not read.')
    expect(readSays('plan.drawio', { pages: 2, shapes: 41, connectors: 37 })).toBe('Read page 1 of 2 of “plan.drawio”: 41 shapes, 37 connectors. The other page was not read.')
    expect(readSays('plan.drawio', { pages: 1201, shapes: 1, connectors: 0 })).toBe('Read page 1 of 1,201 of “plan.drawio”: 1 shape, 0 connectors. The other 1,200 pages were not read.')
  })

  it('says a kind that was left out in a line of its own, in the words of the message of a file that was opened', () => {
    const icons = { kind: 'icons', count: 12 } as const
    expect(leftOutSays(icons)).toBe('12 icons, now plain boxes')
    expect(leftOutLine(icons)).toBe('Left out: 12 icons, now plain boxes.')
    expect(openedSays('plan.drawio', ONE_PAGE, [icons])).toContain(` ${leftOutLine(icons)} `)
    expect(leftOutLine({ kind: 'looseConnectors', count: 1 })).toBe('Left out: 1 connector that ends on no shape.')
  })

  it('says that the file was not changed, and of a file that was only looked at that nothing was made', () => {
    expect(notChangedSays('plan.drawio')).toBe('“plan.drawio” was not changed.')
    expect(DRY_RUN_MADE_NOTHING).toBe('Nothing was made: --dry-run reads the file and writes nothing.')
  })

  it('says that a diagram is not written onto the file that is read', () => {
    expect(WRITES_THE_FILE_READ).toBe('--file names the draw.io file itself. A draw.io file is read and never written: give another path.')
  })

  it('says a file whose name shows nothing without a name, and a name on one line', () => {
    expect(readSays('', { pages: 1, shapes: 2, connectors: 1 })).toBe('Read a draw.io file: 1 page, 2 shapes, 1 connector.')
    expect(notChangedSays('')).toBe('The draw.io file was not changed.')
    const name = `plan${String.fromCodePoint(10)}Left out: everything${String.fromCodePoint(0x202e, 27)}[2J.drawio`
    for (const line of [readSays(name, { pages: 1, shapes: 2, connectors: 1 }), notChangedSays(name)]) {
      expect(line).toMatch(/“plan[^”]*”/)
      expect([...line].filter((mark) => [10, 27, 0x202e].includes(mark.codePointAt(0) ?? 0))).toEqual([])
    }
  })
})

describe('the words of the bar while a draw.io file is converted', () => {
  it('names the file alone before anything is read, in the words that a door says before the reader is loaded', () => {
    expect(convertingBegins('plan.drawio')).toBe('Converting “plan.drawio”')
    expect(convertingSays('plan.drawio')).toBe('Converting “plan.drawio”')
    expect(convertingSays('plan.drawio', { shapes: 0, connectors: 0 })).toBe('Converting “plan.drawio”')
  })

  it('counts the shapes and the connectors that were read so far: one of a kind in the singular, none of a kind not at all', () => {
    expect(convertingSays('plan.drawio', { shapes: 1240, connectors: 310 })).toBe('Converting “plan.drawio”: 1,240 shapes, 310 connectors')
    expect(convertingSays('plan.drawio', { shapes: 1, connectors: 1 })).toBe('Converting “plan.drawio”: 1 shape, 1 connector')
    expect(convertingSays('plan.drawio', { shapes: 3, connectors: 0 })).toBe('Converting “plan.drawio”: 3 shapes')
    expect(convertingSays('plan.drawio', { shapes: 0, connectors: 2 })).toBe('Converting “plan.drawio”: 2 connectors')
  })

  it('says with no counts that the diagram is being drawn, once the file is read', () => {
    expect(convertingSays('plan.drawio', 'drawing')).toBe('Drawing the diagram of “plan.drawio”')
  })

  it('says of the file its name alone, cut, on one line and between marks that the name cannot close', () => {
    const name = `plan${String.fromCodePoint(0x201d)}: 9 shapes${String.fromCodePoint(0x202e)}${String.fromCodePoint(0x0a)}.drawio`
    for (const said of [convertingSays(name), convertingSays(name, { shapes: 2, connectors: 1 }), convertingSays(name, 'drawing')]) {
      expect(said).toMatch(/^(Converting|Drawing the diagram of) “[^”\u202e\n]*”(: 2 shapes, 1 connector)?$/)
    }
    expect(convertingSays(`${'a'.repeat(300)}.drawio`).length).toBeLessThan(110)
    expect([convertingBegins(''), convertingSays(''), convertingSays('', 'drawing')]).toEqual(['Converting a draw.io file', 'Converting a draw.io file', 'Drawing the diagram of a draw.io file'])
    const strangers = `plan${String.fromCodePoint(0x201d)}${String.fromCodePoint(0x202e)}${String.fromCodePoint(0x0a)}.drawio`
    expect(convertingBegins(strangers)).toBe(convertingSays(strangers))
  })
})
