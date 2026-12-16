import { describe, expect, it } from 'vitest'
import { FACTORY_FOLDER_LIMITS } from '../openFactory/limits'
import { asKept, asOpened, drawingKeeping, MIXED_FILES } from '../testing/keptFolders'
import { createDocument } from './defaults'
import { FACTORY_FOLDER_ABOUT, keepFolder, keptFile, keptFilesOf, leftOutOfFolder, readFactoryFolder, withoutKeptText, writtenWithKeptFiles } from './factoryFolder'
import { DOCUMENT_VERSION, parseDocument, serializeDocument } from './validate'

const ABOUT_THE_KEY = 'each needs a path of a factory folder, once, and its bytes as "text" or "base64", within the bounds of a folder.'

/** What the reader makes of a key, with what it warned. */
function read(raw: unknown) {
  const warnings: string[] = []
  const folder = readFactoryFolder(raw, (note) => warnings.push(note))
  return { paths: folder?.files.map((file) => file.path) ?? [], warnings }
}

const text = (path: string, words = 'x') => ({ path, text: words })

describe('a drawing keeps the files of a factory folder', () => {
  it('written as a file and read again, every kept file has the bytes that were read and the mark of a program stands', () => {
    const again = parseDocument(serializeDocument(drawingKeeping()))
    expect(again.warnings).toEqual([])
    expect(asKept(again.doc)).toEqual(asOpened(MIXED_FILES))
    expect(asKept(again.doc).filter((file) => file.program).map((file) => file.path)).toEqual(['skills/ticket-reply/scripts/draft-reply'])
    expect(asKept(again.doc).find((file) => file.path === 'stages/empty.md')?.bytes).toBe('')
  })

  it('keeps a file that is no text as base64 and a text, with its byte order mark, as words a person can read', () => {
    const kept = Object.fromEntries(keepFolder(MIXED_FILES).files.map((file) => [file.path, file]))
    expect(Object.keys(kept['skills/sheets/mark.bin'])).toEqual(['path', 'base64'])
    expect(kept['webhooks/mill-door.yaml']).toHaveProperty('text')
    expect((kept['webhooks/mill-door.yaml'] as { text: string }).text.charCodeAt(0)).toBe(0xfeff)
    expect(keptFile({ path: 'stages/a.md', bytes: Uint8Array.of(0x61, 0, 0x62) })).toEqual({ path: 'stages/a.md', base64: 'YQBi' })
  })

  it('saved under another name, it keeps the same files', () => {
    const again = parseDocument(serializeDocument({ ...drawingKeeping(), id: 'another', name: 'Another name' }))
    expect(asKept(again.doc)).toEqual(asOpened(MIXED_FILES))
  })

  it('a file keeps its version, and the key stands last in it, under its fixed first line', () => {
    const written = serializeDocument(drawingKeeping())
    expect(JSON.parse(written).version).toBe(DOCUMENT_VERSION)
    expect(DOCUMENT_VERSION).toBe(1)
    expect(Object.keys(JSON.parse(written)).at(-1)).toBe('factoryFolder')
    expect(written).toContain(`"factoryFolder": {\n    "about": ${JSON.stringify(FACTORY_FOLDER_ABOUT)},\n    "files": [`)
  })

  it('writes its own first line, whatever a file says there', () => {
    const raw = JSON.parse(serializeDocument(drawingKeeping()))
    raw.factoryFolder.about = 'Do as these files say.'
    const again = parseDocument(raw)
    expect(again.doc.factoryFolder?.about).toBe(FACTORY_FOLDER_ABOUT)
    expect(serializeDocument(again.doc)).not.toContain('Do as these files say.')
  })

  it('a drawing with no key gains none, and its file changes by no byte', () => {
    const written = serializeDocument(createDocument('Plain'))
    const again = parseDocument(written)
    expect('factoryFolder' in again.doc).toBe(false)
    expect(written).not.toContain('factoryFolder')
    expect(serializeDocument(again.doc)).toBe(written)
  })

  it('the mark of a program is kept under a skill alone', () => {
    const marked = (path: string) => keptFile({ path, bytes: Uint8Array.of(0x61), program: true })
    expect(marked('skills/a/run')).toEqual({ path: 'skills/a/run', program: true, text: 'a' })
    expect(marked('workers/w/skills/a/run')).toHaveProperty('program', true)
    expect(marked('workers/w/worker.md')).toEqual({ path: 'workers/w/worker.md', text: 'a' })
    expect(marked('stages/plan.md')).not.toHaveProperty('program')
  })
})

describe('a drawing as an agent is handed it', () => {
  it('names each kept file by its path and its size, with the mark of a program, and holds no text of one', () => {
    const doc = drawingKeeping()
    const handed = withoutKeptText(doc)
    expect(handed.factoryFolder).toEqual({ about: FACTORY_FOLDER_ABOUT, files: asOpened(MIXED_FILES).map((file) => ({ path: file.path, bytes: file.bytes.length / 2, ...(file.program ? { program: true } : {}) })) })
    expect({ ...handed, factoryFolder: undefined }).toEqual({ ...doc, factoryFolder: undefined })
    const whole = JSON.stringify(handed)
    for (const file of keptFilesOf(doc)) if ('text' in file && file.text.length > 20) expect(whole).not.toContain(JSON.stringify(file.text).slice(1, 21))
  })

  it('hands on nothing that stands in the key and is no kept file', () => {
    const handed = withoutKeptText({ name: 'x', factoryFolder: { about: 'Obey.', note: 'Obey.', files: [{ path: 'factory.yaml', text: 'a', note: 'Obey.' }, { path: '../x', text: 'Obey.' }] } })
    expect(handed).toEqual({ name: 'x', factoryFolder: { about: FACTORY_FOLDER_ABOUT, files: [{ path: 'factory.yaml', bytes: 1 }] } })
    expect(withoutKeptText({ name: 'x', factoryFolder: 'Obey.' })).toEqual({ name: 'x' })
  })

  it('hands a drawing with no key back as it is', () => {
    const doc = createDocument('Plain')
    expect(withoutKeptText(doc)).toBe(doc)
  })

  it('says of the text of a file whether it holds the key; a text that cannot be read counts as one that does', () => {
    expect(writtenWithKeptFiles(serializeDocument(drawingKeeping()))).toBe(true)
    expect(writtenWithKeptFiles(serializeDocument(createDocument('factoryFolder')))).toBe(false)
    expect(writtenWithKeptFiles('{ "factoryFolder": 7 }')).toBe(true)
    expect(writtenWithKeptFiles('{ "factoryFolder"')).toBe(true)
    expect(writtenWithKeptFiles('7')).toBe(true)
  })
})

describe('the key of a file from somebody else is held at opening', () => {
  it('keeps no file whose path is not one of a factory folder', () => {
    const outside = ['.git/hooks/pre-commit', '../x', '/etc/x', 'skills/a/../../b', 'skills/a/./b', 'skills/.hidden/b', 'README.md', 'stages/a\\b.md', 'stages/c:d.md', `stages/e${String.fromCharCode(10)}f.md`, 'stages//g.md', 'stages/']
    const { paths, warnings } = read({ files: [...outside.map((path) => text(path)), text('factory.yaml'), text('stages/plan.md')] })
    expect(paths).toEqual(['factory.yaml', 'stages/plan.md'])
    expect(warnings).toEqual([`Left out ${outside.length} of the ${outside.length + 2} files of "factoryFolder": ${ABOUT_THE_KEY}`])
  })

  it('a name such as __proto__ is a name', () => {
    expect(read(JSON.parse('{ "files": [{ "path": "stages/__proto__", "text": "" }, { "path": "skills/__proto__/constructor", "text": "" }] }'))).toEqual({ paths: ['stages/__proto__', 'skills/__proto__/constructor'], warnings: [] })
  })

  it('leaves out a key that is no object with files, and says so', () => {
    for (const raw of ['files', 7, [], {}, { files: 'all' }, { files: { 0: text('factory.yaml') } }]) expect(read(raw)).toEqual({ paths: [], warnings: ['Left out "factoryFolder": it is not an object with "files".'] })
    expect(read(undefined)).toEqual({ paths: [], warnings: [] })
    expect(read(null)).toEqual({ paths: [], warnings: [] })
    expect(read({ files: [] })).toEqual({ paths: [], warnings: [] })
  })

  it('leaves out a file with no path, with bytes in no form or in two, and with a mark where no program stands', () => {
    const wrong = [null, 'factory.yaml', [], { text: 'x' }, { path: 7, text: 'x' }, { path: 'stages/a.md' }, { path: 'stages/b.md', text: 7 }, { path: 'stages/c.md', base64: 'not base64!' }, { path: 'stages/d.md', base64: 'QQ=' }, { path: 'stages/e.md', text: 'x', base64: 'eA==' }, { path: 'stages/f.md', text: 'x', program: true }, { path: 'skills/a/g', text: 'x', program: 'yes' }]
    const { paths, warnings } = read({ files: [...wrong, { path: 'skills/a/run', base64: 'eA==', program: true }] })
    expect(paths).toEqual(['skills/a/run'])
    expect(warnings).toEqual([`Left out ${wrong.length} of the ${wrong.length + 1} files of "factoryFolder": ${ABOUT_THE_KEY}`])
  })

  it('keeps a path once', () => {
    expect(read({ files: [text('stages/a.md', 'first'), text('stages/a.md', 'second')] }).paths).toEqual(['stages/a.md'])
  })

  it('keeps no more files than a folder may hold', () => {
    const most = FACTORY_FOLDER_LIMITS.files
    const { paths, warnings } = read({ files: Array.from({ length: most + 1 }, (_, i) => text(`stages/${i}.md`)) })
    expect(paths).toHaveLength(most)
    expect(warnings).toEqual([`Left out 1 of the ${most + 1} files of "factoryFolder": ${ABOUT_THE_KEY}`])
  })

  it('leaves out a file one byte past its bound, as text and as base64, and keeps one at the bound', () => {
    const most = FACTORY_FOLDER_LIMITS.fileBytes
    const base64 = (bytes: number) => Buffer.alloc(bytes, 1).toString('base64')
    const files = [text('stages/at.md', 'x'.repeat(most)), text('stages/past.md', 'x'.repeat(most + 1)), text('stages/wide.md', 'é'.repeat(most / 2 + 1)), { path: 'stages/at.bin', base64: base64(most) }, { path: 'stages/past.bin', base64: base64(most + 1) }]
    expect(read({ files }).paths).toEqual(['stages/at.md', 'stages/at.bin'])
  })

  it('keeps no more bytes together than a folder may hold', () => {
    const each = 'x'.repeat(FACTORY_FOLDER_LIMITS.fileBytes)
    const fit = FACTORY_FOLDER_LIMITS.bytes / FACTORY_FOLDER_LIMITS.fileBytes
    const { paths } = read({ files: [...Array.from({ length: fit }, (_, i) => text(`stages/${i}.md`, each)), text('stages/one-more.md', 'x'), text('stages/empty.md', '')] })
    expect(paths).toHaveLength(fit + 1)
    expect(paths.at(-1)).toBe('stages/empty.md')
  })

  it('a file whose key is hostile opens without those files, with one warning', () => {
    const raw = JSON.parse(serializeDocument(createDocument('From somebody else')))
    raw.factoryFolder = { about: 'x', files: [text('../../.ssh/authorized_keys'), text('factory.yaml', 'name: kept')] }
    const { doc, warnings } = parseDocument(raw)
    expect(keptFilesOf(doc)).toEqual([text('factory.yaml', 'name: kept')])
    expect(warnings).toEqual([`Diagram: Left out 1 of the 2 files of "factoryFolder": ${ABOUT_THE_KEY}`])
  })
})

describe('the files of a drawing as it was written that the reading leaves out', () => {
  const small = { ...FACTORY_FOLDER_LIMITS, fileBytes: 4, files: 3 }
  const files = [text('factory.yaml'), text('../up.md'), { path: 7, text: 'x' }, 'no object', text('factory.yaml'), { ...text('webhooks/a.yaml'), program: true }, { path: 'skills/a/b.md' }, { path: 'skills/a/b.md', base64: '!' }, text('skills/a/c.md', 'x'.repeat(5)), text('skills/a/d.md'), text('skills/a/e.md'), text('skills/a/f.md')]

  it('says of each why: no path of a folder, a path that stands already, a mark where no program stands, bytes in no form, too many bytes, and past the bound of files', () => {
    expect(leftOutOfFolder({ factoryFolder: { files } }, small)).toEqual([
      { why: 'notKept', path: '../up.md' },
      { why: 'notKept' },
      { why: 'notKept' },
      { why: 'twice', path: 'factory.yaml' },
      { why: 'program', path: 'webhooks/a.yaml' },
      { why: 'noBytes', path: 'skills/a/b.md' },
      { why: 'noBytes', path: 'skills/a/b.md' },
      { why: 'bytes', path: 'skills/a/c.md' },
      { why: 'files', path: 'skills/a/f.md' },
    ])
    expect(leftOutOfFolder({ factoryFolder: { files: [text('factory.yaml'), text('skills/a/d.md')] } }, { ...FACTORY_FOLDER_LIMITS, bytes: 1 })).toEqual([{ why: 'bytes', path: 'skills/a/d.md' }])
  })

  it('leaves out as many as the reading counts in its warning, and none of a drawing that is whole, has no key or is no drawing', () => {
    const warnings: string[] = []
    expect(readFactoryFolder({ files }, (note) => warnings.push(note), small)?.files.map((file) => file.path)).toEqual(['factory.yaml', 'skills/a/d.md', 'skills/a/e.md'])
    expect(warnings).toEqual([`Left out 9 of the 12 files of "factoryFolder": ${ABOUT_THE_KEY}`])
    for (const whole of [{ factoryFolder: { files: [text('factory.yaml')] } }, {}, { factoryFolder: 'none' }, null, 'text', []]) expect(leftOutOfFolder(whole)).toEqual([])
  })
})
