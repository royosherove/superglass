import { describe, expect, it, vi } from 'vitest'
import { unitsWithName } from '../testing/nameUnits'
import { coarserWords, coloursNamedTwiceWords, readWithWords } from './modelWords'
import { cutName, drawnPictureName, firstOf, markWord, nameOnOneLine, notAsDrawn, saidAlone, saidName, shapeNameOf, takenWords, uploadedWithNoShape } from './words'
import type { Taken } from './words'

describe('the name of a shape made from a file', () => {
  it('is the name of the file as words, without its path and its ending', () => {
    expect(shapeNameOf('my-bicycle.svg')).toBe('My bicycle')
    expect(shapeNameOf('team_photo.PNG')).toBe('Team photo')
    expect(shapeNameOf('C:\\pictures\\Logo.SVG')).toBe('Logo')
    expect(shapeNameOf('../../x.pdf')).toBe('X')
  })

  it('is the word of the kind where the name of the file leaves nothing: a name always', () => {
    expect(shapeNameOf('.svg')).toBe('Drawing')
    expect(shapeNameOf('---.png')).toBe('Picture')
  })

  it('names what has no file name at all after none (a pasted drawing)', () => {
    expect(shapeNameOf('')).toBe('')
    expect(shapeNameOf('_', 'Figure')).toBe('Figure')
  })

  it('is 40 characters at the most, the last of them an ellipsis', () => {
    const name = shapeNameOf(`${'a-very-long-name-'.repeat(5)}.png`)
    expect(name).toHaveLength(40)
    expect(name.endsWith('…')).toBe(true)
  })

  it('keeps a line break and every other control character out', () => {
    expect(shapeNameOf('two\nlines.png')).toBe('Two lines')
    expect(shapeNameOf('a\nb\u0007c.png')).toBe('A b c')
    expect(shapeNameOf('a folder\nwith a break/x.png')).toBe('X')
  })
})

describe('a file’s name where a sentence says it', () => {
  it('stands as it is where it is short, and is cut at 40 characters with an ellipsis where it is longer, as a shape’s name is', () => {
    expect(cutName('scribble.svg')).toBe('scribble.svg')
    expect(cutName(`${'a'.repeat(60)}.svg`)).toBe(`${'a'.repeat(39)}…`)
  })

  it('is said by 80 characters where it is the one file that its sentence names, as the opener’s and Save’s: twice what any other sentence says of a name', () => {
    expect(saidAlone(`${'a'.repeat(76)}.txt`, 'the file')).toBe(`“${'a'.repeat(76)}.txt”`)
    expect(saidAlone(`${'a'.repeat(77)}.txt`, 'the file')).toBe(`“${'a'.repeat(77)}.t…”`)
    expect(saidAlone('\u202e', 'the file')).toBe('the file')
  })

  it('is read from its beginning, 1,024 units at the most', () => {
    expect(firstOf(`first${'a'.repeat(2000)}`)).toBe(`first${'a'.repeat(1019)}`)
  })

  it('stands in quotation marks on one line: a run of line breaks, tabs and separators of lines or of paragraphs is one blank', () => {
    expect(saidName('first\nsecond.svg', 'That file')).toBe('“first second.svg”')
    expect(saidName('first\u2028second\u2029third.svg', 'That file')).toBe('“first second third.svg”')
    expect(saidName('first\r\n\u2028\tsecond.svg', 'That file')).toBe('“first second.svg”')
  })

  it('loses the marks that turn the direction of the words after it', () => {
    expect(saidName('invoice\u202Egvs.exe.svg', 'That file')).toBe('“invoicegvs.exe.svg”')
  })

  it.each([
    ['the blank of no width', '\u200b'],
    ['the word joiner', '\u2060'],
    ['the byte-order mark', '\ufeff'],
    ['the soft hyphen', '\u00ad'],
    ['an invisible operator', '\u2062'],
    ['a format mark that is no longer used', '\u206a'],
    ['an annotation mark', '\ufffa'],
    ['the Mongolian vowel separator', '\u180e'],
    ['the joiner of marks that stand on a letter', '\u034f'],
    ['a tag letter', '\u{e0041}'],
    ['a filler letter', '\u3164'],
    ['the mark that stands for an object', '\ufffc'],
  ])('loses %s, which shows nothing and which no script needs', (_, mark) => {
    expect(nameOnOneLine(`first${mark}second${mark}.txt`)).toBe('firstsecond.txt')
  })

  it('keeps a joiner between two that show, where the letters of a script or the parts of a joined picture need it, and loses it elsewhere', () => {
    const [nonJoiner, joiner, selector] = ['\u200c', '\u200d', '\ufe0f']
    // A Persian word, two Indic consonants joined, and a picture made of two with a selector before the joiner.
    const needed = [`\u0645\u06cc${nonJoiner}\u062e\u0648\u0627\u0647\u0645`, `\u0915\u094d${joiner}\u0937`, `\ud83c\udff3${selector}${joiner}\ud83c\udf08`]
    for (const word of needed) expect(nameOnOneLine(`${word}.txt`)).toBe(`${word}.txt`)
    expect(nameOnOneLine(`${joiner}first${joiner} ${nonJoiner}second${joiner}${joiner}third.txt${nonJoiner}`)).toBe('first secondthird.txt')
  })

  it('keeps a selector right behind one that shows, whose form it chooses, and loses it elsewhere', () => {
    expect(nameOnOneLine('\u2764\ufe0f.txt')).toBe('\u2764\ufe0f.txt')
    expect(nameOnOneLine('\ufe0ffirst \ufe0fsecond\ufe0f\ufe0f.txt')).toBe('first second\ufe0f.txt')
  })

  it('says a run of blanks of any width as one blank, the Braille blank among them: a name pushes none of itself out of sight', () => {
    expect(nameOnOneLine('first\u00a0\u2003 \u3000\u2800second   third.txt')).toBe('first second third.txt')
  })

  it('asks whether a name shows anything of what is said of it, before the ellipsis of a cut: marks that stand on no letter are not said as marks around an ellipsis', () => {
    expect(saidName(`${'\u0301'.repeat(60)}later.txt`, 'That file')).toBe('That file')
    expect(saidName(`${'\u200b'.repeat(41)}later.txt`, 'That file')).toBe('“later.txt”')
  })

  it('cannot close the quotation marks that it stands between: a mark in it that closes a quotation, or opens one anew, is said as the single mark', () => {
    expect(saidName('first” second “third.svg', 'That file')).toBe('“first’ second ‘third.svg”')
  })

  it('is cut with no half of a pair before the ellipsis, at the 40 characters and at the 1,024 units', () => {
    const face = '\ud83d\ude00'
    expect(saidName(face.repeat(300), 'That file')).toBe(`“${face.repeat(19)}…”`)
    expect(firstOf(`a${face.repeat(600)}`)).toBe(`a${face.repeat(511)}`)
  })

  it.each([
    ['is empty', ''],
    ['is blanks alone', ' \u00a0\u3000 '],
    ['is line breaks alone', '\n\r\n\u2028'],
    ['is marks of direction alone', '\u202e\u200f\u2066'],
    ['is marks of no width alone', '\u200b\u200b\ufeff\u2060'],
    ['is filler letters alone', '\u3164\u115f\u1160\uffa0'],
    ['is Braille blanks alone', '\u2800\u2800'],
    ['is the mark that stands for an object alone', '\ufffc'],
    ['is tag letters alone', '\u{e0041}\u{e0042}\u{e007f}'],
  ])('gives way to what the sentence says instead where it %s', (_, name) => {
    expect(saidName(name, 'That picture')).toBe('That picture')
  })
})

describe('the one sentence that says what a drop added', () => {
  const gear: Taken = { file: 'gear24.svg', shape: 'Gear24', as: 'shape' }
  const photo: Taken = { file: 'team-photo.png', shape: 'Team photo', as: 'picture', kept: 'server' }
  const paper: Taken = { file: 'spec.pdf', shape: 'Spec', as: 'file', kept: 'drawing' }
  const step: Taken = { file: 'part.step', shape: 'Part', as: 'file', kept: 'server', cad: true }

  it('names one file and the shape it became, and where its bytes are where a store holds them', () => {
    expect(takenWords([gear])).toBe('“gear24.svg” was added as the shape “Gear24”.')
    expect(takenWords([photo])).toBe('“team-photo.png” was added as the picture “Team photo”, and the page\'s copy of it was uploaded to the Superglass server.')
    expect(takenWords([paper])).toBe('“spec.pdf” was added as the file “Spec”, kept inside this drawing.')
  })

  it('says of a CAD file, plainly, that Superglass does not draw such files yet and keeps it as a file', () => {
    const bracket: Taken = { file: 'bracket.step', shape: 'Bracket', as: 'file', kept: 'drawing', cad: true }
    expect(takenWords([bracket])).toBe('“bracket.step” was added as the file “Bracket”, kept inside this drawing. Superglass does not draw CAD files (STEP, IGES) yet: it is kept as a file.')
    expect(takenWords([paper, bracket])).toBe('2 files were added as shapes, kept inside this drawing. Superglass does not draw CAD files (STEP, IGES) yet: a CAD file is kept as a file.')
    expect(takenWords([step, bracket])).toBe('2 files were added as shapes, 1 of them uploaded to the Superglass server. Superglass does not draw CAD files (STEP, IGES) yet: a CAD file is kept as a file.')
  })

  it('says of a JSON file that was asked and is no diagram that Superglass found none to open, and that it is kept as a file', () => {
    const pkg: Taken = { file: 'package.json', shape: 'Package', as: 'file', kept: 'drawing', noDiagram: true }
    expect(takenWords([pkg])).toBe('“package.json” was added as the file “Package”, kept inside this drawing. Superglass found no diagram to open: it is kept as a file.')
    expect(takenWords([{ ...pkg, kept: 'server' }])).toBe('“package.json” was added as the file “Package” and uploaded to the Superglass server. Superglass found no diagram to open: it is kept as a file.')
    expect(takenWords([pkg, { ...pkg, file: 'data.json' }, paper])).toBe('3 files were added as shapes, kept inside this drawing. Superglass found no diagram to open: a JSON file that is no diagram is kept as a file.')
    expect(takenWords([{ ...pkg, kept: 'server' }, step])).toBe(
      '2 files were added as shapes and uploaded to the Superglass server. Superglass does not draw CAD files (STEP, IGES) yet: a CAD file is kept as a file. Superglass found no diagram to open: a JSON file that is no diagram is kept as a file.',
    )
    expect(takenWords([paper])).not.toContain('diagram')
  })

  it('says of a file that reached the server and got no shape that it was uploaded, and what to do where the layer said no: a full table has said it in its own sentence', () => {
    expect(uploadedWithNoShape('notes.txt', true)).toBe('“notes.txt” was already uploaded to the Superglass server, and no shape was added for it.')
    expect(uploadedWithNoShape('notes.txt')).toBe('“notes.txt” was already uploaded to the Superglass server, and no shape was added for it. Add the file again once the layer takes shapes.')
    expect(uploadedWithNoShape('\u202e')).toMatch(/^A file was already uploaded/)
  })

  it('says of a picture and of a 3D model what left the page: a copy that the page made, a small form that the page made, and not the file that was let go', () => {
    expect(uploadedWithNoShape('holiday.png', false, 'copy')).toBe('A copy of “holiday.png” that this page made was already uploaded to the Superglass server, and no shape was added for it. Add the file again once the layer takes shapes.')
    expect(uploadedWithNoShape('part.stl', true, 'form')).toBe('A small form of “part.stl” that this page made was already uploaded to the Superglass server, and no shape was added for it.')
    expect(uploadedWithNoShape('\u202e', true, 'copy')).toBe('A copy of a picture that this page made was already uploaded to the Superglass server, and no shape was added for it.')
  })

  it('says first what a file is where that is why it was kept and it came alone, and after its name among several files', () => {
    const plan: Taken = { file: 'plan.old', shape: 'Plan', as: 'file', kept: 'drawing', said: 'It is an old chart, so it was kept as a file.', what: 'This file is an old chart, so it was kept as a file.' }
    expect(takenWords([plan])).toBe('This file is an old chart, so it was kept as a file. “plan.old” was added as the file “Plan”, kept inside this drawing.')
    expect(takenWords([gear, plan])).toBe('2 files were added as shapes, 1 of them kept inside this drawing. “plan.old”: It is an old chart, so it was kept as a file.')
  })

  it('says of a 3D model that stands that it is one, and after it what the reader said of it', () => {
    const part: Taken = { file: 'part.stl', shape: 'Part', as: 'model', kept: 'drawing' }
    expect(takenWords([part])).toBe('“part.stl” was added as the 3D model “Part”, and a small form of it is kept inside this drawing.')
    expect(takenWords([{ ...part, kept: 'server', said: 'It has 225,154 triangles: Superglass draws it with 98,400.' }])).toBe(
      '“part.stl” was added as the 3D model “Part”, and a small form of it was uploaded to the Superglass server. It has 225,154 triangles: Superglass draws it with 98,400.',
    )
    expect(takenWords([gear, { ...part, said: 'It has 225,154 triangles: Superglass draws it with 98,400.' }])).toBe(
      '2 files were added as shapes. Kept inside this drawing: a small form of 1 3D model. “part.stl”: It has 225,154 triangles: Superglass draws it with 98,400.',
    )
  })

  it('counts several files, and how many of them were uploaded where each went as it came', () => {
    expect(takenWords([gear, { ...gear, file: 'b.svg' }])).toBe('2 files were added as shapes.')
    expect(takenWords([step, { ...paper, kept: 'server' }])).toBe('2 files were added as shapes and uploaded to the Superglass server. Superglass does not draw CAD files (STEP, IGES) yet: a CAD file is kept as a file.')
    expect(takenWords([gear, step, paper])).toBe('3 files were added as shapes, 1 of them uploaded to the Superglass server. Superglass does not draw CAD files (STEP, IGES) yet: a CAD file is kept as a file.')
  })

  it('says "uploaded" and "kept" only of what was: of a picture the page\'s copy, of a 3D model a small form, each counted beside the files that went as they came', () => {
    const part: Taken = { file: 'part.stl', shape: 'Part', as: 'model', kept: 'server' }
    const sent: Taken = { ...paper, kept: 'server' }
    expect(takenWords([sent, sent, photo, photo, part])).toBe('5 files were added as shapes. Uploaded to the Superglass server: 2 files as they came, the page\'s copy of 2 pictures and a small form of 1 3D model.')
    expect(takenWords([photo, step])).toBe('2 files were added as shapes. Uploaded to the Superglass server: 1 file as it came and the page\'s copy of 1 picture. Superglass does not draw CAD files (STEP, IGES) yet: a CAD file is kept as a file.')
    expect(takenWords([gear, photo, paper])).toBe('3 files were added as shapes. Uploaded to the Superglass server: the page\'s copy of 1 picture.')
    expect(takenWords([paper, paper, paper, paper, { ...part, kept: 'drawing' }])).toBe('5 files were added as shapes. Kept inside this drawing: 4 files as they came and a small form of 1 3D model.')
  })

  it('says of several files with no server where they are, as one file\'s sentence does', () => {
    expect(takenWords([paper, { ...paper, file: 'notes.txt' }])).toBe('2 files were added as shapes, kept inside this drawing.')
    expect(takenWords([gear, paper])).toBe('2 files were added as shapes, 1 of them kept inside this drawing.')
  })
})

describe('the names that the sentence of what was added says', () => {
  /** A name that a stranger chose: a mark that turns the direction of the words after it, the mark that ends its reach, a separator of lines, and 300 letters. */
  const hard = `invoice\u202egpj.exe\u202c\u2028${'a'.repeat(300)}.txt`
  const hardSaid = `“invoicegpj.exe ${'a'.repeat(24)}…”`
  const coarser = (file: string): Taken => ({ file, shape: 'Part', as: 'model', kept: 'drawing', said: 'It has 24 triangles: Superglass draws it with 12.' })
  const models = (count: number, name = (at: number): string => `part-${at}.stl`): Taken[] => Array.from({ length: count }, (_, at) => coarser(name(at + 1)))
  const remark = (at: number): string => ` “part-${at}.stl”: It has 24 triangles: Superglass draws it with 12.`

  it('says one file by the beginning of its name, cut as a shape’s name is, on one line and with no mark that turns the direction of the words after it; its shape’s name the same way', () => {
    expect(takenWords([{ file: hard, shape: 'Invoice\u202egpj', as: 'file', kept: 'drawing' }])).toBe(`${hardSaid} was added as the file “Invoicegpj”, kept inside this drawing.`)
  })

  it('keeps one pair of quotation marks around a file’s name and one around its shape’s, where both names hold a mark that closes a quotation and one that opens one anew', () => {
    expect(takenWords([{ file: 'first” second “third.txt', shape: 'First” second “third', as: 'file', kept: 'drawing' }])).toBe(
      '“first’ second ‘third.txt” was added as the file “First’ second ‘third”, kept inside this drawing.',
    )
  })

  it('says “A file” of a file whose name shows nothing, and leaves the name of a shape out where it shows nothing', () => {
    expect(takenWords([{ file: '\u202e\u2028', shape: '\u202e', as: 'file', kept: 'drawing' }])).toBe('A file was added as the file, kept inside this drawing.')
  })

  it('says a file that has something said about it the same way among several files', () => {
    expect(takenWords([{ file: 'gear24.svg', shape: 'Gear24', as: 'shape' }, coarser(hard)])).toBe(`2 files were added as shapes. Kept inside this drawing: a small form of 1 3D model. ${hardSaid}: It has 24 triangles: Superglass draws it with 12.`)
  })

  it('names the first three files that have something said about them and counts the others: of one, three, four and 200 such files', () => {
    expect(takenWords(models(1))).toBe('“part-1.stl” was added as the 3D model “Part”, and a small form of it is kept inside this drawing. It has 24 triangles: Superglass draws it with 12.')
    expect(takenWords(models(3))).toBe(`3 files were added as shapes. Kept inside this drawing: a small form of 3 3D models.${remark(1)}${remark(2)}${remark(3)}`)
    expect(takenWords(models(4))).toBe(`4 files were added as shapes. Kept inside this drawing: a small form of 4 3D models.${remark(1)}${remark(2)}${remark(3)} And 1 more file has something said about it that is left out here.`)
    expect(takenWords(models(200))).toBe(`200 files were added as shapes. Kept inside this drawing: a small form of 200 3D models.${remark(1)}${remark(2)}${remark(3)} And 197 more files have something said about them that is left out here.`)
  })

  it('counts past the first three only the files that have something said about them', () => {
    const quiet: Taken = { file: 'notes.txt', shape: 'Notes', as: 'file', kept: 'drawing' }
    expect(takenWords([...models(4), quiet, quiet])).toBe(`6 files were added as shapes. Kept inside this drawing: 2 files as they came and a small form of 4 3D models.${remark(1)}${remark(2)}${remark(3)} And 1 more file has something said about it that is left out here.`)
  })

  it('is at its longest 2,081 units and the product’s name six times: 200 files of the three kinds that a store holds something of, both kinds that are kept as files among them, each with all said that a model can say, whatever the length of a name and the count of a model’s parts', () => {
    const long = 'n'.repeat(5000)
    const most = [coarserWords(2_000_000, 100_000), readWithWords(Array.from({ length: 5000 }, () => long)), coloursNamedTwiceWords('c'.repeat(60))].join(' ')
    const wordy = (as: Taken['as'], more: Partial<Taken> = {}): Taken => ({ file: long, shape: 'Part', as, kept: 'server', said: most, ...more })
    const several = (count: number, as: Taken['as']): Taken[] => Array.from({ length: count }, () => wordy(as))
    const sentence = takenWords([...several(100, 'model'), ...several(50, 'picture'), ...several(48, 'file'), wordy('file', { cad: true }), wordy('file', { noDiagram: true })])
    // The name stands where the files were uploaded, in why a CAD file and a JSON file that is no diagram are kept as files, and in what is said of each of the three files that are named.
    expect(sentence).toHaveLength(unitsWithName(2081, 6))
  })

  it('says the shape that an SVG became, where it is not as it was drawn, by its name as a sentence says a name', () => {
    expect(notAsDrawn('My bicycle')).toBe('“My bicycle” is not exactly as it was drawn.')
    expect(notAsDrawn('Invoice\u202egpj')).toBe('“Invoicegpj” is not exactly as it was drawn.')
    expect(notAsDrawn('\u202e')).toBe('This shape is not exactly as it was drawn.')
  })

  it('is one line with no mark that nobody sees where a sentence has its own cut and its own quotation marks: the name’s first 1,024 units, whole', () => {
    expect(nameOnOneLine('notes.txt')).toBe('notes.txt')
    expect(nameOnOneLine(hard)).toBe(`invoicegpj.exe ${'a'.repeat(300)}.txt`)
    expect(nameOnOneLine(`\u202e${'b'.repeat(2000)}`)).toBe('b'.repeat(1023))
  })

  it('is as long for 200 models of 245 letters each as for 150: 413 units and the product’s name three times', () => {
    const long = (at: number): string => `${at}-${'m'.repeat(240)}.stl`
    // The name stands in what is said of each of the three models that are named.
    const units = unitsWithName(413, 3)
    expect(takenWords(models(150, long))).toHaveLength(units)
    expect(takenWords(models(200, long))).toHaveLength(units)
  })
})

describe('the word on the page of a file shape', () => {
  it('is the ending of the file\'s name in capitals, and FILE where it has none', () => {
    expect(markWord('spec.pdf')).toBe('PDF')
    expect(markWord('part.STEP')).toBe('STEP')
    expect(markWord('lego.3mf')).toBe('3MF')
    expect(markWord('scene.blend')).toBe('BLEND')
    expect(markWord('README')).toBe('FILE')
    expect(markWord('archive.backup')).toBe('FILE')
  })
})

describe('the name a dropped picture is stored under', () => {
  it('ends in what its bytes are once the page has drawn it anew', () => {
    expect(drawnPictureName('swatch.bmp', 'image/jpeg')).toBe('swatch.jpg')
    expect(drawnPictureName('evening-sky.svg', 'image/png')).toBe('evening-sky.png')
    expect(drawnPictureName('banner.png', 'image/webp')).toBe('banner.webp')
    expect(drawnPictureName('photo', 'image/jpeg')).toBe('photo.jpg')
  })

  it('is the file\'s own name where its ending already says so', () => {
    expect(drawnPictureName('Team Photo.JPEG', 'image/jpeg')).toBe('Team Photo.JPEG')
    expect(drawnPictureName('bell-icon.png', 'image/png')).toBe('bell-icon.png')
  })
})

describe('a name of any length', () => {
  it('is handed to a pattern by its last 1,024 units alone, where its ending and its last part lie: a name of 8,000,001 units and more gives its shape a name, its page a word and its picture a name', () => {
    const long = `${'.3mf'.repeat(2_000_000)}x`
    const asked = vi.spyOn(RegExp.prototype, 'exec')
    const [shape, word, picture] = [shapeNameOf(`${long}/my-bicycle.svg`), markWord(`${long}.pdf`), drawnPictureName(`${long}.bmp`, 'image/jpeg')]
    const longest = Math.max(...asked.mock.calls.map(([text]) => String(text).length))
    asked.mockRestore()
    expect([shape, word, picture.length, picture.slice(-5)]).toEqual(['My bicycle', 'PDF', long.length + 4, 'x.jpg'])
    expect(longest).toBe(1024)
  })
})
