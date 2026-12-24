import { describe, expect, it, vi } from 'vitest'
import { loadedWith } from '../testing/imports'
import { coarserWords, coloursNamedTwiceWords, keptAsFileWords, modelNeedsDiagramWords, modelOutsideWords, modelStandsWords, notAddedWords, oneColourWords, readingWords, readWithWords, refusalNamed } from './modelWords'

describe('the sentences of a dropped 3D model', () => {
  it('says at once that the file is being read, by its name', () => {
    expect(readingWords('part.stl')).toBe('Reading “part.stl”…')
  })

  it('gives both counts of a model that is drawn coarser than its file', () => {
    expect(coarserWords(225_154, 98_400)).toBe('It has 225,154 triangles: Superglass draws it with 98,400.')
  })

  it('names the files of the drop that a model was read with, and says that no shape was made of them', () => {
    expect(readWithWords(['part.mtl'])).toBe('It was read with “part.mtl”, which is a part of it and no shape of its own.')
    expect(readWithWords(['part.bin', 'skin.bin'])).toBe('It was read with “part.bin”, “skin.bin”, which are parts of it and no shapes of their own.')
  })

  it('names the first three files that a model was read with and counts the others: 5,000 parts make a sentence of 104 units', () => {
    const parts = (count: number): string[] => Array.from({ length: count }, (_, at) => `skin-${at + 1}.png`)
    expect(readWithWords(parts(3))).toBe('It was read with “skin-1.png”, “skin-2.png”, “skin-3.png”, which are parts of it and no shapes of their own.')
    expect(readWithWords(parts(4))).toBe('It was read with “skin-1.png”, “skin-2.png”, “skin-3.png” and 1 more, which are parts of it and no shapes of their own.')
    expect(readWithWords(parts(5000))).toBe('It was read with “skin-1.png”, “skin-2.png”, “skin-3.png” and 4,997 more, which are parts of it and no shapes of their own.')
  })

  it('says which file to drop with a model that stands in one colour for want of it', () => {
    expect(oneColourWords('part.mtl')).toBe('It is drawn in one colour: drop “part.mtl” with it for its colours.')
  })

  it('says a name that a model asked for as the text it is, between quotation marks: a stranger wrote it', () => {
    expect(oneColourWords('<img src=x onerror=alert(1)>')).toBe('It is drawn in one colour: drop “<img src=x onerror=alert(1)>” with it for its colours.')
  })

  it.each([
    ['not-binary-stl', undefined, 'It could not be read as a 3D model (it looked like an STL file and is not one): it is kept as a file.'],
    ['too-many', 3_100_000, 'It has 3,100,000 triangles. Superglass reads models up to 2,000,000: it is kept as a file.'],
    ['too-many', undefined, 'It is larger than a model Superglass reads (95.4 MB and 2,000,000 triangles at the most): it is kept as a file.'],
    ['cut-short', undefined, 'It could not be read as a 3D model (it ends in the middle of a triangle): it is kept as a file.'],
    ['empty', undefined, 'It could not be read as a 3D model (there is nothing in it to draw): it is kept as a file.'],
    ['not-finite', undefined, 'It could not be read as a 3D model (one of its corners is not a number): it is kept as a file.'],
    ['not-obj', undefined, 'It could not be read as a 3D model (it looked like an OBJ file and is not one that Superglass can read): it is kept as a file.'],
    ['too-fine', 1_900_000, 'It has 1,900,000 triangles and could not be made coarse enough to draw: it is kept as a file.'],
    ['not-3mf', undefined, 'It could not be read as a 3D model (it looked like a 3MF file and is not one that Superglass can read): it is kept as a file.'],
    ['too-large', undefined, 'It holds more than Superglass reads of one 3D model: it is kept as a file.'],
    ['no-faces', undefined, 'It is a cloud of points with no faces to draw: it is kept as a file.'],
    ['not-ply', undefined, 'It could not be read as a 3D model (it begins as a PLY file, but its header or its faces are damaged): it is kept as a file.'],
    ['packed', undefined, 'It is packed with Draco or meshopt, which Superglass does not read: it is kept as a file.'],
    ['elsewhere', undefined, 'It keeps its shapes in a separate file, which Superglass does not read: it is kept as a file.'],
    ['not-amf', undefined, 'It could not be read as a 3D model (it looked like an AMF file and is not one that Superglass can read): it is kept as a file.'],
    ['too-slow', undefined, 'Reading it took longer than 10 seconds and was stopped: it is kept as a file.'],
    ['no-worker', undefined, 'This browser cannot read 3D models: it is kept as a file.'],
    ['stopped', undefined, 'It could not be read as a 3D model: it is kept as a file.'],
    ['failed', undefined, 'It could not be read as a 3D model: it is kept as a file.'],
  ] as const)('says why a model that was not read (%s) is kept as a file, in one sentence that promises nothing', (why, had, said) => {
    expect(keptAsFileWords(why, had)).toBe(said)
    expect(said).not.toMatch(/next version|\byet\b/)
  })

  it.each(['not-binary-stl', 'cut-short'] as const)('a file named as an OBJ or an AMF that no reader took is none that can be read, whatever the STL reader, the last one asked, made of it: %s', (refusal) => {
    expect(refusalNamed('notes.obj', refusal)).toBe('not-obj')
    expect(refusalNamed('NOTES.OBJ', refusal)).toBe('not-obj')
    expect(refusalNamed('part.amf', refusal)).toBe('not-amf')
    expect(refusalNamed('PART.AMF', refusal)).toBe('not-amf')
  })

  it.each(['part.stl', 'part.obj.stl', 'part.amf.stl', 'obj', 'part.objx', 'part.3mf', 'part.gltf', 'part'])('a file named %s keeps the refusal that its reader gave', (file) => {
    expect(refusalNamed(file, 'not-binary-stl')).toBe('not-binary-stl')
    expect(refusalNamed(file, 'cut-short')).toBe('cut-short')
  })

  it.each(['empty', 'not-finite', 'too-many', 'too-large', 'too-slow', 'no-worker', 'stopped', 'failed', 'not-obj', 'packed'] as const)('a file named as an OBJ or an AMF keeps every other refusal: %s', (refusal) => {
    expect(refusalNamed('part.obj', refusal)).toBe(refusal)
    expect(refusalNamed('part.amf', refusal)).toBe(refusal)
  })

  it('bytes that begin as a zip and are named as an AMF read the sentence of an AMF: a zip that holds no AMF is the 3MF reader\'s to refuse, whatever it is named', () => {
    expect(refusalNamed('part.amf', 'not-3mf')).toBe('not-amf')
    expect(refusalNamed('PART.AMF', 'not-3mf')).toBe('not-amf')
    expect(keptAsFileWords(refusalNamed('part.amf', 'not-3mf'))).toBe('It could not be read as a 3D model (it looked like an AMF file and is not one that Superglass can read): it is kept as a file.')
    for (const name of ['part.3mf', 'part.obj', 'part.stl', 'part']) expect(refusalNamed(name, 'not-3mf')).toBe('not-3mf')
  })

  it('names the file that a model keeps its shapes in where that file did not come, as the text it is, and says what became of the model and what to do', () => {
    expect(keptAsFileWords('elsewhere', undefined, 'part.bin')).toBe('It keeps its shapes in “part.bin”, which was not dropped with it: it is kept as a file. Drop the two together.')
    expect(keptAsFileWords('elsewhere', undefined, '…of a long name.bin')).toBe('It keeps its shapes in “…of a long name.bin”, which was not dropped with it: it is kept as a file. Drop the two together.')
    expect(keptAsFileWords('elsewhere', undefined, '<img src=x onerror=alert(1)>.bin')).toBe(
      'It keeps its shapes in “<img src=x onerror=alert(1)>.bin”, which was not dropped with it: it is kept as a file. Drop the two together.',
    )
    expect(notAddedWords('part.gltf', 'elsewhere', undefined, 'part.bin')).toBe(
      '“part.gltf” was not added as a 3D model. It keeps its shapes in “part.bin”, which was not dropped with it: nothing was added. Drop the two together.',
    )
  })

  it('says of a name that two of the dropped files have that they have it, and which to do: not to drop a file that came', () => {
    expect(keptAsFileWords('named-twice', undefined, 'scene.bin')).toBe('It keeps its shapes in “scene.bin”, and two of the dropped files have that name, capitals aside: it is kept as a file. Drop it again with the right one alone.')
    expect(notAddedWords('part.gltf', 'named-twice', undefined, 'scene.bin')).toBe(
      '“part.gltf” was not added as a 3D model. It keeps its shapes in “scene.bin”, and two of the dropped files have that name, capitals aside: nothing was added. Drop it again with the right one alone.',
    )
    expect(keptAsFileWords('named-twice')).toBe('It keeps its shapes in a separate file, and two of the dropped files have the name of that file, capitals aside: it is kept as a file.')
    expect(coloursNamedTwiceWords('part.mtl')).toBe('It is drawn in one colour: two of the dropped files are named “part.mtl”, capitals aside. Drop it again with the right one alone for its colours.')
  })

  it('names a file that did not come only where the model\'s shapes are in it: any other reason is said as it is', () => {
    expect(keptAsFileWords('not-obj', undefined, 'part.mtl')).toBe('It could not be read as a 3D model (it looked like an OBJ file and is not one that Superglass can read): it is kept as a file.')
  })

  it('says the model\'s own reason, and that nothing was added, where the store cannot hold the file either', () => {
    expect(notAddedWords('big.stl', 'too-many', 3_100_000)).toBe('“big.stl” was not added as a 3D model. It has 3,100,000 triangles. Superglass reads models up to 2,000,000: nothing was added.')
    expect(notAddedWords('part.stl', 'cut-short')).toBe('“part.stl” was not added as a 3D model. It could not be read as a 3D model (it ends in the middle of a triangle): nothing was added.')
    expect(notAddedWords('notes.stl', 'not-binary-stl')).toBe('“notes.stl” was not added as a 3D model. It could not be read as a 3D model (it looked like an STL file and is not one): nothing was added.')
    expect(notAddedWords('huge.stl', 'too-many')).toBe('“huge.stl” was not added as a 3D model. It is larger than a model Superglass reads (95.4 MB and 2,000,000 triangles at the most): nothing was added.')
  })
})

describe('a dropped file\'s own name in the sentences of a model', () => {
  const said = (name: string): string[] => [readingWords(name), readWithWords([name]), notAddedWords(name, 'failed')].map((sentence) => sentence.slice(sentence.indexOf('“') + 1, sentence.indexOf('”')))

  it.each([
    ['a name in Hebrew keeps its letters', 'דגם של גשר.stl', 'דגם של גשר.stl'],
    ['a name with an umlaut keeps it', 'Träger (neu).stl', 'Träger (neu).stl'],
    ['a control character is left out, and a line break and a tab are one blank: the name stands on one line', 'a\u0007 part\r\nof\ttwo.stl', 'a part of two.stl'],
    ['a mark that turns the direction of the text after it is left out', 'model\u202Eltsfdp.stl', 'modelltsfdp.stl'],
    ['a name of 60 units is said whole', `${'a'.repeat(56)}.stl`, `${'a'.repeat(56)}.stl`],
    ['a longer one by its last 60 units, where its ending is, after the sign of a cut', `${'a'.repeat(57)}.stl`, `…${'a'.repeat(56)}.stl`],
    ['a cut never leaves half of a letter of two units', `${'😀'.repeat(40)}.gltf`, `…${'😀'.repeat(27)}.gltf`],
    ['a mark that closes a quotation, or opens one anew, is said as the single mark: the name cannot close the marks that it stands between', 'first” second “third.stl', 'first’ second ‘third.stl'],
  ])('%s', (_, name, heard) => {
    expect(said(name)).toEqual([heard, heard, heard])
  })

  it('a name of 100,000 units is said by its last 60, and no pattern is handed more than its last 1,024', () => {
    const asked = vi.spyOn(RegExp.prototype, 'exec')
    const heard = said(`${'x\n'.repeat(49_998)}.stl`)
    const longest = Math.max(...asked.mock.calls.map(([text]) => String(text).length))
    asked.mockRestore()
    expect(heard).toEqual(Array(3).fill(`…${'x '.repeat(28)}.stl`))
    expect(longest).toBe(1024)
  })
})

describe('what the sentences of a model load', () => {
  it('neither the index of the readers nor the end of the page: a command says these sentences and carries no worker of a page', () => {
    const loaded = loadedWith('src/drop/modelWords.ts').files
    expect(loaded).toContain('src/solid/model/limits.ts')
    expect(loaded).not.toContain('src/solid/model/index.ts')
    expect(loaded).not.toContain('src/solid/model/client.ts')
  })
})

describe('the sentences of a command that is handed a 3D model file', () => {
  it('says of a model with no diagram what it is and what to type', () => {
    expect(modelNeedsDiagramWords('crane.stl')).toBe('“crane.stl” is a 3D model, which is kept with a diagram and not by itself. Add --diagram <diagram> to stand it in one.')
  })

  it('names the file and the folder of a model that lies outside it, the folder on one line, and says to copy the file there', () => {
    expect(modelOutsideWords('crane.stl', '/srv/yard')).toBe('“crane.stl” was not added as a 3D model. A model file is read only from the folder of its diagram (/srv/yard) or from a folder inside it: copy the file there, then add it again.')
    expect(modelOutsideWords('crane.stl', `/srv/a${String.fromCharCode(10)}yard`)).toContain('(/srv/a yard)')
  })

  it('says that a model stands, with its triangles, and with both counts where it is drawn coarser than its file', () => {
    expect(modelStandsWords(98_400, 98_400)).toBe('It stands as a 3D model of 98,400 triangles.')
    expect(modelStandsWords(1, 1)).toBe('It stands as a 3D model of 1 triangle.')
    expect(modelStandsWords(225_154, 98_400)).toBe('It stands as a 3D model. It has 225,154 triangles: Superglass draws it with 98,400.')
  })
})
