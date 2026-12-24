import { describe, expect, it } from 'vitest'
import { NAME } from '../name.mjs'
import { isOtherProgram } from './tell'
import type { OtherProgramForm, Told } from './tell'
import { EXPORT_INSTEAD, exportInstead, FORMS_READ, heldNotRead, saidName, shapeNameOf, takenWords } from './words'
import type { Taken } from './words'

const APP = NAME.display
const FORMS: ReadonlyArray<readonly [form: OtherProgramForm, word: string]> = [
  ['fbx', 'FBX'],
  ['collada', 'Collada'],
  ['usd', 'USD'],
  ['blender', 'Blender'],
]
const first = (words: string): string => `${APP} does not read ${words} files: export an STL, an OBJ or a GLB instead.`

/** One file of another 3D program that stands as a file shape. */
const kept = (file: string, other: OtherProgramForm, where: Taken['kept'] = 'drawing'): Taken => ({ file, shape: shapeNameOf(file, 'File'), as: 'file', kept: where, other })

describe('what is said of a dropped file of another 3D program', () => {
  it('says of each form, in one sentence of eighty letters at the most, that it is not read and what to export instead', () => {
    expect(FORMS.map(([form]) => exportInstead([form]))).toEqual(FORMS.map(([, word]) => first(word)))
    expect(FORMS.map(([form]) => exportInstead([form]).length - APP.length)).toEqual([65, 69, 65, 69])
    expect(Math.max(...FORMS.map(([form]) => exportInstead([form]).length))).toBeLessThanOrEqual(80)
  })

  it('has a word for each form that the teller tells, and for no other', () => {
    const forms: readonly Told[] = ['fbx', 'collada', 'usd', 'blender', 'step', 'glb', 'unknown']
    expect(forms.filter(isOtherProgram)).toEqual(FORMS.map(([form]) => form))
  })

  it('names only forms that are read, and promises nothing', () => {
    expect(EXPORT_INSTEAD.map((form) => form.split(' ').at(-1)).filter((form) => !FORMS_READ.includes(form ?? ''))).toEqual([])
    expect(FORMS.map(([form]) => exportInstead([form])).filter((said) => [' yet', 'version', 'soon', 'later'].some((promise) => said.includes(promise)))).toEqual([])
  })

  it('stands first where one file came alone, before the sentence of its file shape, which is as of any file: on the server and inside the drawing', () => {
    for (const [form, word] of FORMS) {
      for (const where of ['server', 'drawing'] as const) {
        const one = kept(`crate.${form}`, form, where)
        expect(takenWords([one])).toBe(`${first(word)} ${takenWords([{ ...one, other: undefined }])}`)
      }
    }
    expect(takenWords([kept('crate.fbx', 'fbx', 'server')])).toBe(`${first('FBX')} “crate.fbx” was added as the file “Crate” and uploaded to the ${APP} server.`)
    expect(takenWords([kept('crate.blend', 'blender')])).toBe(`${first('Blender')} “crate.blend” was added as the file “Crate”, kept inside this drawing.`)
  })

  it('is said once among several files, after the count, of the forms that came, in one order', () => {
    const picture: Taken = { file: 'photo.png', shape: 'Photo', as: 'picture', kept: 'drawing' }
    const two = [kept('crate.blend', 'blender'), picture, kept('crate.usd', 'usd'), kept('lid.usdz', 'usd')]
    expect(takenWords(two)).toBe(`4 files were added as shapes. Kept inside this drawing: 3 files as they came and the page's copy of 1 picture. ${first('USD or Blender')}`)
    const all = [...FORMS].reverse().map(([form]) => kept(`crate.${form}`, form, 'server'))
    expect(takenWords(all)).toBe(`4 files were added as shapes and uploaded to the ${APP} server. ${first('FBX, Collada, USD or Blender')}`)
    expect(takenWords([picture, { ...picture, file: 'two.png' }])).not.toContain('export')
  })

  it('stands before a name as a stranger writes it: the saying stays one line, the name is said as every name of a file, and the sentence is whole before it', () => {
    // Each by its number: a mark that turns the direction of the text, breaks of lines, a letter of no width, quotation marks of every kind.
    const marks = [0x202e, 0x2066, 0x0a, 0x0d, 0x2028, 0x200b, 0x22, 0x27, 0x60, 0x2018, 0x2019, 0x201c, 0x201d, 0x201e, 0xab, 0xbb]
    const names = [...marks.map((mark) => `plan${String.fromCodePoint(mark)}of a crate`), 'n'.repeat(300)]
    const unseen = new RegExp(`[${[0x0a, 0x0d, 0x2028, 0x2029, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0x200b].map((mark) => `\\u{${mark.toString(16)}}`).join('')}]`, 'u')
    for (const [form, word] of FORMS) {
      for (const name of names) {
        const file = `${name}.${form}`
        const said = takenWords([kept(file, form)])
        expect(said).toBe(`${first(word)} ${saidName(file, 'A file')} was added as the file ${saidName(shapeNameOf(file, 'File'), '')}, kept inside this drawing.`)
        expect([unseen.test(said), said.includes('n'.repeat(41))]).toEqual([false, false])
      }
    }
    // Where the sentence has 79 letters, the first eighty of the saying hold no letter of the name.
    for (const name of names) expect(takenWords([kept(`${name}.blend`, 'blender')]).slice(0, 80)).toBe(`${first('Blender')} `)
  })

  it('says while such files are held that letting go adds them as files: one by the sentence of its form, several by one that names no form, in 109 letters at the most', () => {
    expect(FORMS.map(([form]) => heldNotRead(form))).toEqual(FORMS.map(([, word]) => `Drop to add it as a file. ${first(word)}`))
    expect(heldNotRead()).toBe(`Drop to add these as files. ${APP} does not read them: export an STL, an OBJ or a GLB instead.`)
    expect(Math.max(heldNotRead().length, ...FORMS.map(([form]) => heldNotRead(form).length))).toBeLessThanOrEqual(109)
  })
})
