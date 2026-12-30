import { describe, expect, it, vi } from 'vitest'
import { MOST_FILES_OF_A_DROP } from '../../drop/plan'
import type { Told } from '../../drop/tell'
import { TECH } from '../../name.mjs'
import { FILE_EXTENSION } from '../../persistence/fileName'
import { HISTORY_LIMIT } from '../../store/docStore'
import { addingWords, cascade, classifyFile, describeDrag, dragHint, firstOfDrop, flatFallbackMessage, leftOutMessage, mayStand, noDiagramsOf, planDrop, skippedMessage, stoppedMessage, withFileShapes, withRest } from './dropFiles'
import type { FileLike } from './dropFiles'

const png = { name: 'logo.png', type: 'image/png' }
const jpg = { name: 'photo.JPG', type: '' }
const svg = { name: 'robot.svg', type: 'image/svg+xml' }
const doc = { name: 'checkout.superglass.json', type: 'application/json' }
const pdf = { name: 'notes.pdf', type: 'application/pdf' }
/** The ending of a drawing's file that is read and not written: only a file that is there can have it. */
const OTHER = TECH.drawing.read.find((end) => end !== TECH.drawing.written) ?? TECH.drawing.written

describe('classifyFile', () => {
  it('knows pictures by type or, failing that, by name', () => {
    expect(classifyFile(png)).toBe('image')
    expect(classifyFile(jpg)).toBe('image')
    expect(classifyFile({ name: 'scan', type: 'image/webp' })).toBe('image')
  })

  it('tells an SVG from other pictures, by type or by name', () => {
    expect(classifyFile(svg)).toBe('artwork')
    expect(classifyFile({ name: 'diagram', type: 'image/svg+xml' })).toBe('artwork')
    expect(classifyFile({ name: 'Icon.SVG', type: '' })).toBe('artwork')
    // The type has the last word when it names another kind of picture.
    expect(classifyFile({ name: 'mislabelled.svg', type: 'image/png' })).toBe('image')
  })

  it('takes an SVG that was told to carry a draw.io drawing as the picture it is, whatever its type and its name say', () => {
    expect(classifyFile(svg, false, 'svg-drawio')).toBe('artwork')
    expect(classifyFile({ name: 'plan.drawio', type: 'application/json' }, true, 'svg-drawio')).toBe('artwork')
  })

  it('knows diagram files by name or type', () => {
    expect(classifyFile(doc)).toBe('document')
    expect(classifyFile({ name: 'plain.json', type: '' })).toBe('document')
    expect(classifyFile({ name: 'export', type: 'application/json' })).toBe('document')
  })

  it('turns everything else away', () => {
    expect(classifyFile(pdf)).toBe('other')
    expect(classifyFile({ name: 'README', type: '' })).toBe('other')
  })
})

describe('planDrop', () => {
  it('adds every picture in the order it was dropped and skips the rest', () => {
    const plan = planDrop([png, pdf, svg, jpg])
    expect(plan.document).toBeNull()
    expect(plan.pictures).toEqual([
      { file: png, as: 'image' },
      { file: svg, as: 'artwork' },
      { file: jpg, as: 'image' },
    ])
    expect(plan.skipped).toEqual([pdf])
  })

  it('keeps SVG files flat when asked to', () => {
    const plan = planDrop([svg, png], { flat: true })
    expect(plan.pictures).toEqual([
      { file: svg, as: 'image' },
      { file: png, as: 'image' },
    ])
  })

  it('opens a diagram instead of adding pictures to the one it replaces', () => {
    const plan = planDrop([png, doc, svg])
    expect(plan.document).toBe(doc)
    expect(plan.pictures).toEqual([])
    expect(plan.skipped).toEqual([png, svg])
  })

  it('plans the first of several diagrams, for a drop whose diagrams are not opened each in its turn', () => {
    const other = { name: 'second.json', type: 'application/json' }
    const plan = planDrop([doc, other])
    expect(plan.document).toBe(doc)
    expect(plan.skipped).toEqual([other])
  })
})

describe('messages', () => {
  it('says nothing when every file was used', () => {
    expect(skippedMessage(planDrop([png, jpg, svg]))).toBeNull()
    expect(skippedMessage(planDrop([doc]))).toBeNull()
  })

  it('adds a file no shape is drawn from as a file shape, in the order of the drop', () => {
    const plan = withFileShapes(planDrop([pdf, png, pdf]), [pdf, png, pdf])
    expect(plan.pictures.map((p) => p.as)).toEqual(['file', 'image', 'file'])
    expect(plan.skipped).toEqual([])
    expect(skippedMessage(plan)).toBeNull()
  })

  it('leaves out a file over the 32 MB the store holds, with its size, and takes one of 32 MB', () => {
    const disk = { name: 'disk.iso', type: '', size: 41 * 1024 * 1024 }
    const fits = { ...disk, size: 32 * 1024 * 1024 }
    expect(skippedMessage(withFileShapes(planDrop([disk]), [disk]))).toBe('"disk.iso" is 41 MB. Superglass takes files up to 32 MB.')
    expect(skippedMessage(withFileShapes(planDrop([disk]), [disk]), (file) => (file === disk ? 'This file is a copy of a disk.' : undefined))).toBe('This file is a copy of a disk. "disk.iso" is 41 MB. Superglass takes files up to 32 MB.')
    expect(withFileShapes(planDrop([fits]), [fits]).pictures).toEqual([{ file: fits, as: 'file' }])
  })

  it('says of an empty file that it is empty, the empty ones together, and promises no next version', () => {
    const empty = { name: 'notes.txt', type: 'text/plain', size: 0 }
    const disk = { name: 'disk.iso', type: '', size: 41 * 1024 * 1024 }
    const left = (files: FileLike[]) => skippedMessage(withFileShapes(planDrop(files), files))
    expect(left([empty])).toBe('“notes.txt” is empty, so nothing was added.')
    expect(left([{ ...empty, name: `first\nsecond ${'a'.repeat(60)}.txt` }])).toBe(`“first second ${'a'.repeat(26)}…” is empty, so nothing was added.`)
    expect(left([{ ...empty, name: '\u202e \u200b' }])).toBe('That file is empty, so nothing was added.')
    const said = left([empty, pdf, disk, empty])
    expect(said).toBe('"disk.iso" is 41 MB. Superglass takes files up to 32 MB. 2 files are empty, so nothing was added.')
    expect(said).not.toMatch(/next version|\byet\b/)
  })

  it('does not blame pictures that were left out because a diagram was opened, and adds no file shape to a drawing that goes', () => {
    expect(skippedMessage(planDrop([doc, png]))).toBe('Only the diagram was opened. “logo.png” was left out.')
    expect(withFileShapes(planDrop([doc, png, pdf]), [doc, png, pdf]).pictures).toEqual([])
  })

  it('says why an SVG was added flat after all', () => {
    expect(flatFallbackMessage(svg, 'empty')).toBe('“robot.svg” has no shapes to build from, so it was added as a flat picture.')
    expect(flatFallbackMessage(svg, 'too-big')).toMatch(/too big.*flat picture/)
  })
})

describe('drag hint', () => {
  const file = (type: string) => ({ kind: 'file', type })

  it('tells what is being dragged from the little the browser reveals', () => {
    expect(describeDrag([file('image/png'), file('image/jpeg')])).toBe('images')
    expect(describeDrag([file('image/svg+xml')])).toBe('artwork')
    expect(describeDrag([file('image/svg+xml'), file('image/svg+xml')])).toBe('artwork')
    expect(describeDrag([file('image/svg+xml'), file('image/png')])).toBe('pictures')
    expect(describeDrag([file('application/json')])).toBe('document')
    expect(describeDrag([file('image/png'), file('application/pdf')])).toBe('files')
    expect(describeDrag([file('')])).toBe('files')
    expect(describeDrag([])).toBe('files')
    expect(describeDrag([{ kind: 'string', type: 'text/plain' }])).toBe('files')
  })

  it('words the hint for what will happen', () => {
    expect(dragHint('images', 1)).toBe('Drop to add the image here')
    expect(dragHint('images', 3)).toBe('Drop to add 3 images here')
    expect(dragHint('document', 1)).toBe('Drop to open this diagram, or to add a shape written as parts, or any other JSON as a file')
    expect(dragHint('document', 1, false, true, ['application/json'])).toBe('Drop to open this diagram, or a recorded run, or to add a shape written as parts, or any other JSON as a file')
    expect(dragHint('files', 2)).toBe('Drop to add as shapes (pictures, SVG drawings, 3D models, shapes written as parts; any other file as a file)')
  })

  it('says of a held file whose type the browser does not give (an STL, an OBJ) all it may be, a 3D model first', () => {
    const untyped = [{ kind: 'file', type: '' }]
    expect(dragHint(describeDrag(untyped), 1, false, false, [''])).toBe('Drop to add this 3D model or file, or to open a diagram')
    // In AI factory such a file is asked as a recorded run first.
    expect(dragHint(describeDrag(untyped, true), 1, false, true, [''])).toBe('Drop to add this 3D model or file, or to open a diagram or a recorded run')
    expect(dragHint(describeDrag([...untyped, ...untyped], true), 2, false, true, ['', ''])).toBe('Drop to add these 3D models or files, or to open diagrams or a recorded run')
    // Beside a JSON file the hint is the JSON file's, as before.
    const beside = [...untyped, { kind: 'file', type: 'application/json' }]
    expect(dragHint(describeDrag(beside, true), 2, false, true, ['', 'application/json'])).toBe('Drop to open this diagram, or a recorded run, or to add a shape written as parts, or any other JSON as a file')
    expect(dragHint(describeDrag(beside), 2, false, false, ['', 'application/json'])).toBe('Drop to open this diagram, or to add a shape written as parts, or any other JSON as a file')
  })

  it('says of held files no shape is drawn from that they are added as files, before they are let go', () => {
    expect(dragHint('files', 1, false, false, ['model/stl'])).toBe('Drop to add this 3D model')
    expect(dragHint('files', 1, false, true, ['application/pdf'])).toBe('Drop to add this file as a shape that holds it')
    expect(dragHint('files', 2, false, false, ['image/png', 'application/pdf'])).toBe('Drop to add as shapes (pictures, SVG drawings, 3D models, shapes written as parts; any other file as a file)')
  })

  it('says of several held files that say they are JSON that diagrams open, and of one beside a picture that this one does', () => {
    const JSON_TYPE = 'application/json'
    const held = (types: string[], traces = false): string => dragHint(describeDrag(types.map((type) => ({ kind: 'file', type })), traces), types.length, false, traces, types)
    expect(held([JSON_TYPE, JSON_TYPE, JSON_TYPE])).toBe('Drop to open diagrams, or to add a shape written as parts, or any other JSON as a file')
    expect(held([JSON_TYPE, JSON_TYPE], true)).toBe('Drop to open diagrams, or a recorded run, or to add a shape written as parts, or any other JSON as a file')
    expect(held([JSON_TYPE, 'image/png'])).toBe('Drop to open this diagram, or to add a shape written as parts, or any other JSON as a file')
  })

  it('says that an SVG becomes a shape, and what Alt does about it', () => {
    expect(dragHint('artwork', 1)).toBe('Drop to make a shape from this SVG, or hold Alt for a flat picture')
    expect(dragHint('artwork', 2)).toBe('Drop to make 2 shapes from these SVGs, or hold Alt for flat pictures')
    expect(dragHint('artwork', 1, true)).toBe('Drop to add the SVG here as a flat picture')
    expect(dragHint('artwork', 2, true)).toBe('Drop to add 2 SVGs here as flat pictures')
    expect(dragHint('pictures', 3)).toMatch(/3 pictures.*SVGs become shapes.*Alt/)
    expect(dragHint('pictures', 3, true)).toMatch(/3 pictures.*flat/)
    // Alt changes nothing for pictures that are flat anyway.
    expect(dragHint('images', 2, true)).toBe(dragHint('images', 2))
  })
})

describe('whether held files may stand as shapes where they are let go', () => {
  it('a file that does not say it is JSON may, whatever is held beside it', () => {
    for (const types of [[''], ['model/stl'], ['image/png'], ['application/pdf'], ['application/json', '']]) expect(mayStand(types)).toBe(true)
  })

  it('files that all say JSON may not: a diagram or a recorded run is opened, and parts are known once they are let go', () => {
    expect(mayStand(['application/json'])).toBe(false)
    expect(mayStand(['application/json', 'application/json'], true)).toBe(false)
    expect(mayStand([])).toBe(false)
  })

  it('JSON lines are a recorded run in the AI factory interface alone', () => {
    expect(mayStand(['application/x-ndjson'])).toBe(true)
    expect(mayStand(['application/x-ndjson'], true)).toBe(false)
  })
})

describe('a drop of more files than one drop adds', () => {
  const many = (count: number): FileLike[] => Array.from({ length: count }, (_, at) => ({ name: `note-${at + 1}.txt`, type: 'text/plain', size: 9 }))

  it('adds as many files as the history keeps steps of Undo: a drop within the bound can be undone whole', () => {
    expect(MOST_FILES_OF_A_DROP).toBe(HISTORY_LIMIT)
  })

  it('is taken by its first 200 files, in the order they came; a drop within the bound is taken whole', () => {
    const files = many(237)
    expect(firstOfDrop(files)).toEqual({ first: files.slice(0, 200), rest: files.slice(200) })
    expect(firstOfDrop(files.slice(0, 200))).toEqual({ first: files.slice(0, 200), rest: [] })
    expect(firstOfDrop([])).toEqual({ first: [], rest: [] })
  })

  it('says in one sentence how many files were left out, and to add those again', () => {
    expect(leftOutMessage(37)).toBe('Only the first 200 files are taken at once. 37 were left out: add those again.')
    expect(leftOutMessage(1)).toBe('Only the first 200 files are taken at once. 1 was left out: add it again.')
    expect(leftOutMessage(4800)).toBe('Only the first 200 files are taken at once. 4,800 were left out: add those again.')
    expect(leftOutMessage(0)).toBeNull()
  })

  it('hands a 3D model among its first files the whole drop: the model may read a file past them as a part of itself', () => {
    const [model, materials] = [{ name: 'part.obj', type: '', size: 80 }, { name: 'part.mtl', type: '', size: 20 }]
    const whole = [model, ...many(200), materials]
    const { first } = firstOfDrop(whole)
    expect(planDrop(first, { beside: whole }).pictures).toEqual([{ file: model, as: 'model', beside: whole }])
    expect(planDrop(first).pictures).toEqual([{ file: model, as: 'model', beside: first }])
  })

  it('with a diagram among its first files has the diagram\'s sentence count every other file that came', () => {
    const [doc, ...files] = [{ name: 'a.json', type: 'application/json' }, ...many(236)]
    const { first, rest } = firstOfDrop([doc, ...files])
    const plan = withRest(planDrop(first), rest)
    expect(plan.skipped).toEqual(files)
    expect(skippedMessage(plan)).toBe('Only the diagram was opened. The other 236 files were left out.')
  })

  it('with no diagram keeps the files past the first out of the plan: they are said apart', () => {
    const { first, rest } = firstOfDrop(many(237))
    const plan = withFileShapes(planDrop(first), first)
    expect(withRest(plan, rest)).toBe(plan)
  })
})

describe('a drop that Esc ends', () => {
  it('says how many of the files that came were added', () => {
    expect(stoppedMessage(12, 200)).toBe('Stopped: 12 of 200 files were added.')
    expect(stoppedMessage(1, 60)).toBe('Stopped: 1 of 60 files was added.')
    expect(stoppedMessage(0, 2400)).toBe('Stopped: 0 of 2,400 files were added.')
  })

  it('says the key in the line of what is being added, for a drop of more than ten files', () => {
    expect(addingWords(60)).toBe('Adding 60 files. Esc stops.')
    expect(addingWords(11)).toBe('Adding 11 files. Esc stops.')
    expect(addingWords(10)).toBeNull()
    expect(addingWords(1)).toBeNull()
  })
})

describe('cascade', () => {
  it('fans several pictures out from the drop point', () => {
    expect(cascade({ x: 10, z: 20 }, 0, 40)).toEqual({ x: 10, z: 20 })
    expect(cascade({ x: 10, z: 20 }, 2, 40)).toEqual({ x: 90, z: 100 })
  })
})

describe('a trace file, in the AI factory interface (docs/traces.md)', () => {
  const lines = { name: 'two-agents-hand-off.otlp.jsonl', type: '' }
  const ndjson = { name: 'collector.NDJSON', type: '' }

  it('takes a file of JSON lines like a JSON file: what it is, is told from what is in it once it is let go', () => {
    expect(classifyFile(lines, true)).toBe('document')
    expect(classifyFile(ndjson, true)).toBe('document')
    expect(classifyFile(doc, true)).toBe('document')
    // A picture is a picture in both interfaces, and a file with another ending is still asked last.
    expect(classifyFile(png, true)).toBe('image')
    expect(classifyFile(svg, true)).toBe('artwork')
    expect(classifyFile(pdf, true)).toBe('other')
    expect(classifyFile({ name: 'trace', type: '' }, true)).toBe('other')
    const plan = planDrop([png, lines], { traces: true })
    expect(plan.document).toBe(lines)
    expect(plan.skipped).toEqual([png])
  })

  it('says of a held JSON file that it may be a diagram or a recorded run', () => {
    expect(dragHint('document', 1, false, true)).toBe('Drop to open this diagram, or a recorded run, or to add a shape written as parts, or any other JSON as a file')
    // Every other hint is the same in both interfaces, where no type is given for the files.
    for (const content of ['images', 'artwork', 'pictures', 'files'] as const) {
      expect(dragHint(content, 2, false, true)).toBe(dragHint(content, 2))
      expect(dragHint(content, 1, true, true)).toBe(dragHint(content, 1, true))
    }
  })

  it('a held file that says it is JSON lines may be a diagram or a recorded run, also beside a file of no kind: the hint says both', () => {
    const file = (type: string) => ({ kind: 'file', type })
    expect(describeDrag([file('application/x-ndjson')], true)).toBe('document')
    expect(describeDrag([file('application/x-ndjson'), file('')], true)).toBe('document')
    expect(describeDrag([file('application/json')], true)).toBe('document')
    // Files that all say nothing of their kind may as well be 3D models: their hint says all they may be.
    expect(describeDrag([file('')], true)).toBe('files')
    expect(describeDrag([file(''), file('')], true)).toBe('files')
    // A kind the browser does say stays what it is, and so does every picture.
    expect(describeDrag([file('application/pdf')], true)).toBe('files')
    expect(describeDrag([file('text/plain')], true)).toBe('files')
    expect(describeDrag([file('image/png')], true)).toBe('images')
    expect(describeDrag([file('image/png'), file('')], true)).toBe('files')
    expect(describeDrag([], true)).toBe('files')
    // In Basic a file of no known kind says what it always said.
    expect(describeDrag([file('')])).toBe('files')
    expect(describeDrag([file('application/x-ndjson')])).toBe('files')
  })

  it('takes no trace in Basic: a file of JSON lines is no diagram there, and is kept as a file like any other', () => {
    expect(classifyFile(lines)).toBe('other')
    expect(classifyFile(ndjson)).toBe('other')
    expect(dragHint('document', 1)).toBe('Drop to open this diagram, or to add a shape written as parts, or any other JSON as a file')
    const plan = planDrop([lines])
    expect(plan.document).toBeNull()
    expect(plan.skipped).toEqual([lines])
    expect(withFileShapes(plan, [lines]).pictures).toEqual([{ file: lines, as: 'file' }])
  })
})

describe('a file told by what is in it, once it is let go (src/drop/tell.ts)', () => {
  const told = (...pairs: Array<[FileLike, Told]>) => new Map(pairs)

  it('believes the bytes before the type and the name', () => {
    expect(classifyFile({ name: 'drawing.svg', type: 'image/svg+xml' }, false, 'picture')).toBe('image')
    expect(classifyFile({ name: 'photo.png', type: 'image/png' }, false, 'svg')).toBe('artwork')
    expect(classifyFile({ name: 'notes.txt', type: 'text/plain' }, false, 'diagram')).toBe('document')
    expect(classifyFile({ name: 'lego.json', type: 'application/json' }, false, 'step')).toBe('other')
  })

  it('asks the type and the name where the bytes do not tell: a JSON is a diagram by them until its whole text says that it is none', () => {
    expect(classifyFile(doc, false, 'unknown')).toBe('document')
    expect(classifyFile(png, false, 'unknown')).toBe('image')
    expect(classifyFile(pdf, false, 'unknown')).toBe('other')
    expect(classifyFile(doc, false, 'no-diagram')).toBe('other')
    expect(classifyFile({ name: 'events.jsonl', type: '' }, true, 'no-diagram')).toBe('other')
  })

  it('adds a file of parts as a figure among the pictures, in the order of the drop', () => {
    const lego = { name: 'lego-person.shape.json', type: 'application/json' }
    const plan = planDrop([png, lego, svg], { told: told([lego, 'parts'], [png, 'picture'], [svg, 'svg']) })
    expect(plan.document).toBeNull()
    expect(plan.pictures).toEqual([
      { file: png, as: 'image' },
      { file: lego, as: 'figure' },
      { file: svg, as: 'artwork' },
    ])
  })

  it('keeps a figure a figure with Alt held: only an SVG is made flat', () => {
    const lego = { name: 'lego.shape.json', type: '' }
    expect(planDrop([lego, svg], { flat: true, told: told([lego, 'parts'], [svg, 'svg']) }).pictures.map((p) => p.as)).toEqual(['figure', 'image'])
  })

  it('opens a diagram whatever it is named, and keeps a file that is told and not drawn as a file', () => {
    const renamed = { name: 'backup.txt', type: 'text/plain' }
    const step = { name: 'part.step', type: '', size: 24_812 }
    expect(planDrop([renamed], { told: told([renamed, 'diagram']) }).document).toBe(renamed)
    const plan = planDrop([step], { told: told([step, 'step']) })
    expect(plan.skipped).toEqual([step])
    expect(withFileShapes(plan, [step]).pictures).toEqual([{ file: step, as: 'file' }])
  })

  it('keeps a CAD file as a file, whatever type it came with', () => {
    const step = { name: 'bracket.step', type: 'image/png', size: 1_204 }
    const plan = planDrop([step], { told: told([step, 'step']) })
    expect(plan.skipped).toEqual([step])
    expect(withFileShapes(plan, [step]).pictures).toEqual([{ file: step, as: 'file' }])
  })

  it('plans an STL as a 3D model that stands, among the shapes of the drop, so that nobody asks whether it is a recorded run', () => {
    const part = { name: 'part.stl', type: '', size: 11_257_784 }
    const plan = planDrop([part], { traces: true, told: told([part, 'stl']) })
    expect(plan).toEqual({ document: null, pictures: [{ file: part, as: 'model' }], skipped: [] })
    expect(withFileShapes(plan, [part]).pictures).toEqual([{ file: part, as: 'model' }])
  })

  it('hands a model the other files of its drop, each of which stays a file of its own in the plan', () => {
    const [part, notes, sheet] = [{ name: 'part.stl', type: '', size: 684 }, { name: 'notes.pdf', type: 'application/pdf', size: 900 }, { name: 'sheet.png', type: 'image/png', size: 70 }]
    const plan = planDrop([part, notes, sheet], { told: told([part, 'stl'], [sheet, 'picture']) })
    expect(plan.pictures).toEqual([
      { file: part, as: 'model', beside: [part, notes, sheet] },
      { file: sheet, as: 'image' },
    ])
    expect(plan.skipped).toEqual([notes])
  })

  it('makes one list for a drop, however many models it holds: each is handed the files of the drop as they were given', () => {
    const files = Array.from({ length: 1000 }, (_, n) => ({ name: `part${n}.stl`, type: '', size: 684 }))
    const plan = planDrop(files, { told: new Map(files.map((file) => [file, 'stl' as const])) })
    expect(plan.pictures).toHaveLength(1000)
    expect(new Set(plan.pictures.map((picture) => picture.beside))).toEqual(new Set([files]))
    expect(plan.pictures[999].beside).toBe(files)
  })

  it('makes the files that are kept as files after the last model of the drop, which may read one of them as a part of itself', () => {
    const [materials, part, sheet, notes, second] = ['part.mtl', 'part.stl', 'sheet.png', 'notes.pdf', 'second.stl'].map((name) => ({ name, type: name.endsWith('.png') ? 'image/png' : '', size: 684 }))
    const dropped = [materials, part, sheet, notes, second]
    const plan = withFileShapes(planDrop(dropped, { told: told([part, 'stl'], [second, 'stl'], [sheet, 'picture']) }), dropped)
    expect(plan.pictures.map(({ file, as }) => [file.name, as])).toEqual([
      ['part.stl', 'model'],
      ['sheet.png', 'image'],
      ['second.stl', 'model'],
      ['part.mtl', 'file'],
      ['notes.pdf', 'file'],
    ])
  })

  it('keeps those files in the order of the drop among themselves, wherever the models stand between them', () => {
    const [first, part, second, third] = ['a.pdf', 'part.stl', 'b.pdf', 'c.pdf'].map((name) => ({ name, type: '', size: 684 }))
    const dropped = [first, part, second, third]
    const plan = withFileShapes(planDrop(dropped, { told: told([part, 'stl']) }), dropped)
    expect(plan.pictures.map(({ file }) => file.name)).toEqual(['part.stl', 'a.pdf', 'b.pdf', 'c.pdf'])
  })

  it('makes a drop that holds no model in the order of the drop, as it always was', () => {
    const [first, sheet, second, third] = ['a.pdf', 'sheet.png', 'b.pdf', 'c.pdf'].map((name) => ({ name, type: name.endsWith('.png') ? 'image/png' : '', size: 684 }))
    const dropped = [first, sheet, second, third]
    const plan = withFileShapes(planDrop(dropped, { told: told([sheet, 'picture']) }), dropped)
    expect(plan.pictures.map(({ file }) => file.name)).toEqual(['a.pdf', 'sheet.png', 'b.pdf', 'c.pdf'])
  })

  it('leaves the files in the order of the drop where no model is read: with Alt held a model is a file among them', () => {
    const [notes, part] = [{ name: 'notes.pdf', type: 'application/pdf', size: 900 }, { name: 'part.stl', type: '', size: 684 }]
    const plan = withFileShapes(planDrop([notes, part], { flat: true, told: told([part, 'stl']) }), [notes, part])
    expect(plan.pictures).toEqual([{ file: notes, as: 'file' }, { file: part, as: 'file' }])
  })

  it('keeps an STL as the file it is with Alt held, and takes one that could not be read by its ending', () => {
    const part = { name: 'part.stl', type: '', size: 684 }
    expect(planDrop([part], { flat: true, told: told([part, 'stl']) }).pictures).toEqual([{ file: part, as: 'file' }])
    expect(classifyFile(part)).toBe('model')
    expect(classifyFile({ name: 'lego.obj', type: '' })).toBe('model')
    expect(classifyFile({ name: 'part.amf', type: '' })).toBe('model')
  })

  it('leaves an empty picture out, by its size', () => {
    const empty = { name: 'photo.png', type: 'image/png', size: 0 }
    const plan = planDrop([empty], { told: told([empty, 'empty']) })
    expect(plan.pictures).toEqual([])
    expect(skippedMessage(plan)).toBe('“photo.png” is empty, so nothing was added.')
  })
})

describe('a file that only its type or its name call a diagram, asked of its whole text before it is opened (src/drop/noDiagram.ts)', () => {
  const told = (...pairs: Array<[FileLike, Told]>) => new Map(pairs)
  const pkg = { name: 'package.json', type: 'application/json', size: 412 }
  /** In place of the reader of diagrams: says of these files that they are none, and keeps which files it was asked of. */
  function asker(...none: FileLike[]) {
    const asked: FileLike[] = []
    const isNoDiagram = async (file: FileLike): Promise<boolean> => {
      asked.push(file)
      return new Set(none).has(file)
    }
    return { asked, isNoDiagram }
  }

  it('one that is none is kept as a file, and the pictures that came with it are added, in the order of the drop', async () => {
    const files = [pkg, png]
    const { asked, isNoDiagram } = asker(pkg)
    expect(await noDiagramsOf(files, { told: told([pkg, 'unknown'], [png, 'picture']) }, isNoDiagram)).toEqual([pkg])
    expect(asked).toEqual([pkg])
    const plan = withFileShapes(planDrop(files, { told: told([pkg, 'no-diagram'], [png, 'picture']) }), files)
    expect(plan).toEqual({ document: null, pictures: [{ file: pkg, as: 'file' }, { file: png, as: 'image' }], skipped: [] })
    expect(skippedMessage(plan)).toBeNull()
  })

  it('a diagram whose first bytes do not tell is asked, is not none, and is opened as before', async () => {
    const odd = { name: 'checkout.json', type: 'application/json', size: 20_000 }
    const { asked, isNoDiagram } = asker()
    expect(await noDiagramsOf([odd, png], { told: told([odd, 'unknown']) }, isNoDiagram)).toEqual([])
    expect(asked).toEqual([odd])
    expect(planDrop([odd, png], { told: told([odd, 'unknown']) }).document).toBe(odd)
  })

  it('a diagram by its bytes is not asked, and no file after it is', async () => {
    const { asked, isNoDiagram } = asker(pkg)
    expect(await noDiagramsOf([doc, pkg], { told: told([doc, 'diagram'], [pkg, 'unknown']) }, isNoDiagram)).toEqual([])
    expect(asked).toEqual([])
  })

  it('a file under the ending of a saved diagram is not asked, whatever its capitals: the opener has it, broken or not', async () => {
    const own = { name: `checkout${FILE_EXTENSION}`, type: 'application/json', size: 412 }
    const shouted = { ...own, name: own.name.toUpperCase() }
    const { asked, isNoDiagram } = asker(own, shouted)
    expect(await noDiagramsOf([own], { told: told([own, 'unknown']) }, isNoDiagram)).toEqual([])
    expect(await noDiagramsOf([shouted, pkg], { told: told([shouted, 'unknown']) }, isNoDiagram)).toEqual([])
    expect(asked).toEqual([])
    expect(planDrop([own], { told: told([own, 'unknown']) }).document).toBe(own)
  })

  it('a file under the ending that is not written is not asked either, whatever its capitals', async () => {
    const own = { name: `checkout${OTHER}`, type: 'application/json', size: 412 }
    const shouted = { ...own, name: own.name.toUpperCase() }
    const { asked, isNoDiagram } = asker(own, shouted)
    expect(await noDiagramsOf([own], { told: told([own, 'unknown']) }, isNoDiagram)).toEqual([])
    expect(await noDiagramsOf([shouted, pkg], { told: told([shouted, 'unknown']) }, isNoDiagram)).toEqual([])
    expect(asked).toEqual([])
    expect(planDrop([own], { told: told([own, 'unknown']) }).document).toBe(own)
  })

  /** The two halves of the ending of a saved diagram: a second copy's mark stands between them. */
  const [MARK, LAST] = [FILE_EXTENSION.slice(0, FILE_EXTENSION.lastIndexOf('.')), FILE_EXTENSION.slice(FILE_EXTENSION.lastIndexOf('.'))]

  it.each([' (1)', ' (12)', ' copy', ' copy 2', ' 2', '-1', ' - Copy', ' - Copy (2)', ' (1) (1)', ' COPY'])(
    'the name that a browser or a file manager gives a second copy of a saved diagram, with “%s” before its last ending, is not asked either',
    async (copy) => {
      const second = { name: `checkout${MARK}${copy}${LAST}`, type: 'application/json', size: 412 }
      const shouted = { ...second, name: second.name.toUpperCase() }
      const alone = { ...second, name: `${MARK}${copy}${LAST}` }
      const { asked, isNoDiagram } = asker(second, shouted, alone)
      for (const file of [second, shouted, alone]) expect(await noDiagramsOf([file, pkg], { told: told([file, 'unknown']) }, isNoDiagram)).toEqual([])
      expect(asked).toEqual([])
    },
  )

  it.each([
    'package (1).json',
    'package copy.json',
    'package 2.json',
    'package-1.json',
    `${MARK.slice(1)}${LAST}`,
    `${MARK.slice(1)} (1)${LAST}`,
    `my${MARK}x${LAST}`,
    `my${MARK}x (1)${LAST}`,
    `checkout${FILE_EXTENSION}${LAST}`,
    `checkout${MARK} final${LAST}`,
    `checkout${MARK} (one)${LAST}`,
    `checkout${MARK}(1)${LAST}`,
    `checkout${MARK} copy two${LAST}`,
    `checkout${MARK} (1).txt.json`,
  ])('a plain name, “%s”, is asked like any other JSON: nothing but the mark of a copy may stand between the two halves of the ending', async (name) => {
    const plain = { name, type: 'application/json', size: 412 }
    const { asked, isNoDiagram } = asker(plain)
    expect(await noDiagramsOf([plain], { told: told([plain, 'unknown']) }, isNoDiagram)).toEqual([plain])
    expect(asked).toEqual([plain])
  })

  it('a name that repeats the mark of a copy many times and is no saved diagram’s is asked at once: the pattern reads each mark one way', async () => {
    const many = { name: `checkout${MARK}${' copy 1'.repeat(24)}!${LAST}`, type: 'application/json', size: 412 }
    const { asked, isNoDiagram } = asker(many)
    const began = performance.now()
    expect(await noDiagramsOf([many], { told: told([many, 'unknown']) }, isNoDiagram)).toEqual([many])
    // By the clock: the pattern runs inside the engine of the language, where a test cannot count.
    expect(performance.now() - began).toBeLessThan(1_000)
    expect(asked).toEqual([many])
  })

  it('a name of any length is asked of the pattern by its last 1,024 units alone', async () => {
    const long = { name: `${`${MARK} 1`.repeat(200_000)}${LAST}`, type: 'application/json', size: 412 }
    const tested = vi.spyOn(RegExp.prototype, 'test')
    const none = await noDiagramsOf([long], { told: told([long, 'unknown']) }, asker(long).isNoDiagram)
    const ofCopies = tested.mock.calls.filter((_, at) => String(tested.mock.contexts[at]).includes('copy')).map(([text]) => String(text).length)
    tested.mockRestore()
    expect(none).toEqual([])
    // One asking for each ending that is read, up to the one that the name has: each of the name's last units and no more.
    expect(ofCopies).toEqual(TECH.drawing.read.slice(0, TECH.drawing.read.indexOf(FILE_EXTENSION) + 1).map(() => 1024))
  })

  it('a JSON past the 32 MB of a kept file is not asked: the opener has it as before, which opens a diagram of that size', async () => {
    const large = { name: 'large.json', type: 'application/json', size: 32 * 1024 * 1024 + 1 }
    const fits = { ...large, size: 32 * 1024 * 1024 }
    const { asked, isNoDiagram } = asker(large, fits)
    expect(await noDiagramsOf([large], { told: told([large, 'unknown']) }, isNoDiagram)).toEqual([])
    expect(asked).toEqual([])
    expect(planDrop([large], { told: told([large, 'unknown']) }).document).toBe(large)
    expect(await noDiagramsOf([fits], { told: told([fits, 'unknown']) }, isNoDiagram)).toEqual([fits])
  })

  it('each such file is asked in its turn, up to the one that is opened: what stands after a diagram is left out as before', async () => {
    const [first, second, third] = ['first.json', 'second.json', 'third.json'].map((name) => ({ name, type: 'application/json', size: 100 }))
    const files = [png, first, second, third]
    const { asked, isNoDiagram } = asker(first, third)
    expect(await noDiagramsOf(files, {}, isNoDiagram)).toEqual([first])
    expect(asked).toEqual([first, second])
    const plan = planDrop(files, { told: told([first, 'no-diagram']) })
    expect(plan.document).toBe(second)
    expect(skippedMessage(plan)).toBe('Only the diagram was opened. The other 3 files were left out.')
  })

  it('asks each file once, however many are none', async () => {
    const files = Array.from({ length: 2000 }, (_, n) => ({ name: `data${n}.json`, type: 'application/json', size: 100 }))
    const { asked, isNoDiagram } = asker(...files)
    expect(await noDiagramsOf(files, {}, isNoDiagram)).toEqual(files)
    expect(asked).toEqual(files)
  })

  it('in AI factory a file of JSON lines is asked as well; in Basic it never was a diagram', async () => {
    const lines = { name: 'events.jsonl', type: '', size: 300 }
    const { asked, isNoDiagram } = asker(lines)
    expect(await noDiagramsOf([lines], { traces: true }, isNoDiagram)).toEqual([lines])
    expect(await noDiagramsOf([lines], {}, isNoDiagram)).toEqual([])
    expect(asked).toEqual([lines])
    expect(withFileShapes(planDrop([lines], { traces: true, told: told([lines, 'no-diagram']) }), [lines]).pictures).toEqual([{ file: lines, as: 'file' }])
  })
})

describe('a draw.io file that is let go, told by its first bytes', () => {
  const told = (...pairs: Array<[FileLike, Told]>) => new Map(pairs)
  const plan = { name: 'plan.drawio', type: '', size: 900 }
  const saved = { name: `checkout${FILE_EXTENSION}`, type: 'application/json', size: 4_000 }
  const picture = { name: 'photo.png', type: 'image/png', size: 2_000 }
  const never = async (): Promise<boolean> => {
    throw new Error('the whole text was asked')
  }

  it('is the diagram that is opened: alone, among pictures, and under a name that ends in .xml', () => {
    const named = { name: 'plan.xml', type: 'text/xml', size: 900 }
    expect(planDrop([plan], { told: told([plan, 'drawio']) })).toEqual({ document: plan, pictures: [], skipped: [] })
    expect(planDrop([picture, plan], { told: told([plan, 'drawio'], [picture, 'picture']) })).toEqual({ document: plan, pictures: [], skipped: [picture] })
    expect(planDrop([named], { told: told([named, 'drawio']) }).document).toBe(named)
  })

  it('is opened in AI factory as in Basic', () => {
    expect(planDrop([plan], { told: told([plan, 'drawio']), traces: true }).document).toBe(plan)
  })

  it('with a saved diagram in the same drop, the first of the two is opened and the other is left out', () => {
    const both = told([plan, 'drawio'], [saved, 'diagram'])
    expect(planDrop([plan, saved], { told: both })).toEqual({ document: plan, pictures: [], skipped: [saved] })
    expect(planDrop([saved, plan], { told: both })).toEqual({ document: saved, pictures: [], skipped: [plan] })
  })

  it('is never asked of its whole text, and no file after it is', async () => {
    const pkg = { name: 'package.json', type: 'application/json', size: 412 }
    expect(await noDiagramsOf([plan, pkg], { told: told([plan, 'drawio'], [pkg, 'unknown']) }, never)).toEqual([])
  })

  it('with Alt held is kept in the drawing as the file it is, as a 3D model is', async () => {
    const options = { flat: true, told: told([plan, 'drawio'], [picture, 'picture']) }
    expect(withFileShapes(planDrop([plan, picture], options), [plan, picture])).toEqual({ document: null, pictures: [{ file: plan, as: 'file' }, { file: picture, as: 'image' }], skipped: [] })
    expect(await noDiagramsOf([plan], options, never)).toEqual([])
  })

  it('is told by its bytes alone: a name that ends in .drawio opens nothing by itself, and a picture or artwork named so stays what it is', () => {
    const named = { name: 'plan.drawio', type: '', size: 900 }
    expect(planDrop([named], { told: told([named, 'unknown']) }).document).toBeNull()
    expect(classifyFile({ name: 'plan.drawio.svg', type: 'image/svg+xml' }, false, 'svg')).toBe('artwork')
    expect(classifyFile({ name: 'plan.drawio.png', type: 'image/png' }, false, 'picture')).toBe('image')
  })
})
