import { describe, expect, it } from 'vitest'
import { FILE_LIMITS } from './limits'
import { cleanName } from './table'
import { canvasPictureWords, fileWords, shapePictureWords, sizeWords } from './words'

const MB = 1024 * 1024

describe('the sentences over a limit, to the letter', () => {
  it('says a file over the store’s bound', () => {
    expect(fileWords.tooLarge('big.glb', Math.round(41.2 * MB))).toBe('"big.glb" is 41.2 MB. Superglass takes files up to 32 MB.')
  })

  it('says a file over the bound of a drawing with no server', () => {
    expect(fileWords.tooLargeInside('spec.pdf', Math.round(3.4 * MB))).toBe(
      '"spec.pdf" is 3.4 MB. Without the Superglass server a drawing keeps files up to 2 MB inside itself. Start the server to add larger ones: npx superglass start, in the folder where Superglass is installed',
    )
  })

  it('says “larger than” the bound of a file that is over it by less than its size says: a size that reads as the bound itself is no reason to refuse a file', () => {
    expect(fileWords.tooLarge('big.glb', FILE_LIMITS.file + 5).startsWith('"big.glb" is larger than 32 MB. ')).toBe(true)
    expect(fileWords.tooLargeInside('spec.pdf', FILE_LIMITS.inside + 5).startsWith('"spec.pdf" is larger than 2 MB. Without the ')).toBe(true)
    expect(fileWords.pictureTooLarge('photo.png', FILE_LIMITS.pictureBytes + 5)).toBe('"photo.png" is larger than 8 MB. A picture is at most 8 MB.')
    // Where the size reads otherwise than the bound, it is said itself.
    expect(fileWords.tooLargeInside('spec.pdf', Math.round(2.06 * MB)).startsWith('"spec.pdf" is 2.1 MB. ')).toBe(true)
  })

  it('says a name that someone else wrote as a message says any text: sixty units of it on one line, its controls written out', () => {
    const typed = `Pay\u009b2J\n${'x'.repeat(100)}.png`
    const said = [fileWords.tooLarge(typed, 41 * MB), fileWords.tooLargeInside(typed, 3 * MB), fileWords.pictureTooWide(typed, 9000, 'wide'), fileWords.pictureTooLarge(typed, 41 * MB), fileWords.sentNoSuchEntry(typed, [])]
    for (const sentence of said) {
      expect(sentence).toContain(`"Pay\\u009b2J\\n${'x'.repeat(53)}…"`)
      // oxlint-disable-next-line no-control-regex -- checking that no control character is said
      expect(sentence).not.toMatch(/[\u007f-\u009f\n]/)
    }
  })

  it('says of a file whose bytes would be more than a drawing keeps inside itself the bound, that the file was not added, and the way on', () => {
    expect(fileWords.insideFullNamed('notes.txt')).toBe('A drawing keeps at most 16 MB of files inside itself, so "notes.txt" was not added. Start the server to add more: npx superglass start, in the folder where Superglass is installed')
    expect(fileWords.insideFullMore(1)).toBe('A drawing keeps at most 16 MB of files inside itself, so 1 more file was not added. Start the server to add more: npx superglass start, in the folder where Superglass is installed')
    expect(fileWords.insideFullMore(4)).toBe('A drawing keeps at most 16 MB of files inside itself, so 4 more files were not added. Start the server to add more: npx superglass start, in the folder where Superglass is installed')
  })

  it('says the same of a file that comes with its bytes inside whatever the server, with another drawing as the way on', () => {
    expect(fileWords.insideFullKept('bell-icon.png')).toBe('A drawing keeps at most 16 MB of files inside itself, so "bell-icon.png" was not added. Add it to another drawing.')
  })

  it('says a drawing whose table of files is full by the name of the file that was not added: the number, and what a person can do', () => {
    expect(fileWords.tableFullNamed('second.json')).toBe('This drawing already holds 2,000 files, the most one drawing can hold, so "second.json" was not added. Add it to another drawing.')
  })

  it('says of a paste into such a drawing how many files did not come along', () => {
    expect(fileWords.pastedWithoutFiles(1)).toBe('This drawing already holds 2,000 files, the most one drawing can hold, so 1 file of what was pasted did not come along. Paste into another drawing to keep it.')
    expect(fileWords.pastedWithoutFiles(3)).toBe('This drawing already holds 2,000 files, the most one drawing can hold, so 3 files of what was pasted did not come along. Paste into another drawing to keep them.')
  })

  it('says of a paste how many files did not come along because their bytes would be more than a drawing keeps inside itself', () => {
    expect(fileWords.pastedPastInside(1)).toBe('A drawing keeps at most 16 MB of files inside itself, so 1 file of what was pasted did not come along. Paste into another drawing to keep it.')
    expect(fileWords.pastedPastInside(3)).toBe('A drawing keeps at most 16 MB of files inside itself, so 3 files of what was pasted did not come along. Paste into another drawing to keep them.')
  })

  it('says a full store with where its bound is set: in the page the server\'s option; on the command line the variable, or the server\'s option', () => {
    expect(fileWords.storeFull(FILE_LIMITS.store, 'page')).toBe(
      "This workspace's files are full (2 GB). Whoever runs the server can start it with more room: --max-files <MB>.",
    )
    expect(fileWords.storeFull(FILE_LIMITS.store, 'commandLine')).toBe(
      "This workspace's files are full (2 GB). More room: SUPERGLASS_MAX_FILES or the server's --max-files, in MB.",
    )
  })

  it('says a file the store does not hold by the first eight characters of its hash', () => {
    expect(fileWords.noSuchFile('0123456789abcdef'.repeat(4))).toBe('This workspace has no file 01234567….')
  })
})

describe('what a drop of many files is told once, with a count', () => {
  it('says how many more files a full table did not take, past the first that it named', () => {
    expect(fileWords.tableFullMore(1)).toBe('This drawing already holds 2,000 files, the most one drawing can hold, so 1 more file was not added. Add it to another drawing.')
    expect(fileWords.tableFullMore(197)).toBe('This drawing already holds 2,000 files, the most one drawing can hold, so 197 more files were not added. Add them to another drawing.')
  })

  it('says how many files the server did not take at its bound of a minute, and when to add them again', () => {
    expect(fileWords.tooManyOf(1)).toBe('1 file was not added: the Superglass server takes only so many in a minute. Add it again in a minute.')
    expect(fileWords.tooManyOf(140)).toBe('140 files were not added: the Superglass server takes only so many in a minute. Add them again in a minute.')
  })
})

describe('a file’s name in the sentences that keep their own quotation marks', () => {
  /** A name that a stranger chose, as the table keeps it: marks that turn the direction of the words after them inside. */
  const hard = cleanName(`invoice\u202egpj.exe\u202c\u2028${'a'.repeat(300)}.txt`)
  const clean = `invoicegpj.exe${'a'.repeat(104)}`

  it('is said without such marks of a file that the server did not take; a plain name reads as it did', () => {
    expect(fileWords.notSent('notes.txt')).toBe('"notes.txt" was not added: the Superglass server did not take it. Try again.')
    expect(fileWords.notSent(hard)).toBe(`"${clean}" was not added: the Superglass server did not take it. Try again.`)
  })

  it('is said without such marks on a shape that names a file that is no picture', () => {
    expect(fileWords.shownAsFile('spec.pdf', 'application/pdf')).toBe('spec.pdf (PDF)')
    expect(fileWords.shownAsFile(hard, 'text/plain')).toBe(`${clean} (text)`)
  })

  it('cannot close the straight marks that it stands between, of a file that the server did not take and of a picture that is not here: a straight mark in it is said as the single one', () => {
    expect(fileWords.notSent('first" second "third.txt')).toBe('"first\' second \'third.txt" was not added: the Superglass server did not take it. Try again.')
    expect(fileWords.notHereUsed(['first" second "third.png'], 0)).toBe('1 file is not here: "first\' second \'third.png". Its shape is drawn without a picture.')
  })

  it('is said as “file” where nothing of it shows', () => {
    expect(fileWords.notSent('\u202e')).toBe('"file" was not added: the Superglass server did not take it. Try again.')
  })
})

describe('what the hand that fills shapes with a picture says where it laid none', () => {
  const sentences = (name: string): string[] => Object.values(shapePictureWords).map((says) => says(name))
  const longestOf = (said: readonly string[]): string => said.reduce((longest, one) => (one.length > longest.length ? one : longest))

  it('says a name of 10,000 letters by its first 59 and an ellipsis in each sentence: the longest of them, to the letter', () => {
    const said = sentences(`${'n'.repeat(10_000)}.png`)
    for (const sentence of said) expect(sentence.startsWith(`"${'n'.repeat(59)}…" did not fill `)).toBe(true)
    expect(longestOf(said)).toBe(`"${'n'.repeat(59)}…" did not fill the shapes: the view moved to another diagram of this drawing meanwhile. Choose the picture again.`)
  })

  it('counts the sixty letters once the marks that show nothing are out, and says a name of sixty letters whole', () => {
    const sixty = `${'m'.repeat(56)}.png`
    for (const sentence of sentences(`${'\u202E'.repeat(100)}${sixty}`)) expect(sentence.startsWith(`"${sixty}" did not fill `)).toBe(true)
  })
})

describe('what the hand that chooses a picture for the canvas says where it laid none', () => {
  it('says a name of 10,000 letters by its first 59 and an ellipsis, and a name of sixty letters whole', () => {
    expect(canvasPictureWords.otherDrawing(`${'n'.repeat(10_000)}.png`)).toBe(`"${'n'.repeat(59)}…" was not set as the canvas picture: another drawing was opened meanwhile. Choose the picture again.`)
    const sixty = `${'m'.repeat(56)}.png`
    expect(canvasPictureWords.otherDrawing(sixty)).toBe(`"${sixty}" was not set as the canvas picture: another drawing was opened meanwhile. Choose the picture again.`)
  })
})

describe('what an export says of pictures that are not here', () => {
  it('names the first three and counts the others, each name without a mark that turns the direction of the words after it', () => {
    expect(fileWords.notHereUsed(['a.png', 'b.png', 'c.png'], 3)).toBe('3 files are not here: "a.png", "b.png", "c.png". Their small pictures were used.')
    expect(fileWords.notHereUsed(['a.png', 'b.png', 'c.png', 'd.png'], 4)).toBe('4 files are not here: "a.png", "b.png", "c.png" and 1 more. Their small pictures were used.')
    expect(fileWords.notHereUsed(Array.from({ length: 2000 }, (_, at) => `photo-${at}\u202egnp.exe`), 0)).toBe(
      '2,000 files are not here: "photo-0gnp.exe", "photo-1gnp.exe", "photo-2gnp.exe" and 1,997 more. Their shapes are drawn without a picture.',
    )
  })

  it('names one file and several, whose small pictures stand in', () => {
    expect(fileWords.notHereUsed(['photo.png'], 1)).toBe('1 file is not here: "photo.png". Its small picture was used.')
    expect(fileWords.notHereUsed(['a.png', 'b.png'], 2)).toBe('2 files are not here: "a.png", "b.png". Their small pictures were used.')
  })

  it('does not speak of a small picture that is not there', () => {
    expect(fileWords.notHereUsed(['photo.png'], 0)).toBe('1 file is not here: "photo.png". Its shape is drawn without a picture.')
    expect(fileWords.notHereUsed(['a.png', 'b.png'], 0)).toBe('2 files are not here: "a.png", "b.png". Their shapes are drawn without a picture.')
    expect(fileWords.notHereUsed(['a.png', 'b.png'], 1)).toBe('2 files are not here: "a.png", "b.png". Their small pictures were used where they have one.')
  })
})

describe('sizeWords', () => {
  it.each([
    [0, '0 bytes'],
    [1, '1 byte'],
    [1023, '1023 bytes'],
    [48 * 1024, '48 kB'],
    [5 * MB, '5 MB'],
    [5_150_938, '4.9 MB'],
    [2048 * MB, '2 GB'],
  ])('%i is %s', (bytes, said) => {
    expect(sizeWords(bytes)).toBe(said)
  })
})

describe('a picture that a drawing names for its canvas and that is not drawn', () => {
  it('is said in one sentence: its name in straight marks on one line, why, and that the canvas keeps its colour', () => {
    expect(fileWords.canvasNotDrawn('weave.png', 'not-here')).toBe('The canvas picture "weave.png" is not drawn: its file is not here. The canvas keeps its colour.')
    expect(fileWords.canvasNotDrawn('weave.png', 'no-picture')).toBe('The canvas picture "weave.png" is not drawn: its file is not a PNG, JPEG, GIF or WebP picture. The canvas keeps its colour.')
    expect(fileWords.canvasNotDrawn('weave.png', 'unread')).toBe('The canvas picture "weave.png" is not drawn: it cannot be read. The canvas keeps its colour.')
    // A name of two lines with a straight mark, by the numbers of its letters: one line, and the mark said as the single one.
    expect(fileWords.canvasNotDrawn(String.fromCharCode(97, 34, 10, 98), 'not-here')).toBe(`The canvas picture "a' b" is not drawn: its file is not here. The canvas keeps its colour.`)
  })
})
