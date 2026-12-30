import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { parseDocument } from '../../model/validate'
import { BLOCK_CONTRACT, VIEWER_FILE } from '../block/blockAddress.mjs'
import { marks } from '../block/blockTestkit'
import { readBlock } from '../block/readBlock'
import { SCRIPT_LINE } from '../block/makeBlock'
import { bytesOfData } from './dataRequests.ts'
import { FIRST_PAGE_FILE, FIRST_PAGE_FOLDER, firstPage, SCRIPT_LINE_BESIDE } from './firstPage'
import diagram from './firstPageDiagram.json'
import { defineWorkerModule } from './pageThreadModules.ts'
import { asciiWhole, notForHandingOut, refusedIn, singleQuoted, writtenForAScript } from './stageText.ts'
import { styleModule } from './styleText.ts'
import { LATE_PARTS, latePart, SWAPPED_OUT } from './viewerCuts.ts'

const sourceOf = (file: string): string => readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')
const [LESS, BANG] = [marks(0x3c), marks(0x21)]

describe('what the build of the viewer cuts', () => {
  it('says of a late part what its table says, a family by its folder, and nothing of a part that is not named', () => {
    expect(latePart('src/persistence/files.ts', '../drawio')).toBe('cut')
    expect(latePart('src/art/official/loader.ts', './rest')).toBe('kept')
    expect(latePart('src/tutorials/doors.ts', './lessons/anyLesson.ts')).toBe('cut')
    expect(latePart('src/tutorials/doors.ts', './elsewhere.ts')).toBeUndefined()
    expect(latePart('src/persistence/files.ts', '../drawio/more')).toBeUndefined()
  })

  it('keeps the 3D export that the small model of a diagram inside a shape asks for, and cuts the writer of a model file that the export asks for', () => {
    expect(latePart('src/scene/miniature/make.ts', '../../export/glb')).toBe('kept')
    expect(latePart('src/export/glb.ts', 'three/examples/jsm/exporters/GLTFExporter.js')).toBe('cut')
  })

  it('cuts the fonts that the export asks for before it paints the words of a model file in the monospace font', () => {
    expect(latePart('src/export/glb.ts', './glbMonoFonts')).toBe('cut')
  })

  it('names for every late part a file that stands and asks for it', () => {
    for (const named of Object.keys(LATE_PARTS)) {
      const [asks, part] = named.split(' -> ')
      expect(sourceOf(asks), named).toContain(part.replace(/\.ts$/, ''))
    }
  })

  it.each(Object.entries(SWAPPED_OUT).filter(([swapped]) => swapped.startsWith('src/')))('lays for %s a stand-in with the same doors', async (swapped, standIn) => {
    const doors = async (file: string): Promise<string[]> => Object.keys(await import(/* @vite-ignore */ `../../../${file}`)).sort()
    expect(await doors(standIn)).toEqual(await doors(swapped))
  })

  it('lays for the package of the text library every door that the library takes from it', () => {
    const taken = /import \{([^}]*)\} from 'troika-worker-utils'/.exec(sourceOf('node_modules/troika-three-text/dist/troika-three-text.esm.js'))?.[1].split(',').map((name) => name.trim())
    expect(taken).toEqual(['defineWorkerModule', 'terminateWorker'])
    expect(sourceOf(SWAPPED_OUT['troika-worker-utils'])).toMatch(/export function defineWorkerModule[\s\S]*export function terminateWorker/)
  })
})

describe('a module of the text library on the thread of the page', () => {
  it('works out what it depends on once and calls what its start answers', async () => {
    let starts = 0
    const below = defineWorkerModule({ init: () => (starts++, (n: unknown) => Number(n) + 1) })
    const above = defineWorkerModule({ dependencies: [below, 10], init: (add, by) => async (n: unknown) => Number(await (add as (n: unknown) => unknown)(n)) * Number(by) })
    expect(await above(1)).toBe(20)
    expect(await above.onMainThread(2)).toBe(30)
    expect(starts).toBe(1)
  })

  it('refuses a module whose start answers nothing to call', async () => {
    await expect(defineWorkerModule({ init: () => 1 })()).rejects.toThrow('no function')
  })
})

describe('a request inside the frame', () => {
  it('reads the bytes of a data address and nothing of any other address', () => {
    expect([...new Uint8Array(bytesOfData('data:font/woff;base64,AAEC')!)]).toEqual([0, 1, 2])
    expect(bytesOfData('https://host.example/a.woff')).toBeUndefined()
    expect(bytesOfData('data:text/plain,abc')).toBeUndefined()
  })
})

describe('a style sheet as a module of the build', () => {
  const sheet = `/* a face */\n@font-face {\n  font-family: 'A Face';\n  font-style: italic;\n  font-display: swap;\n  font-weight: 500;\n  src: url(./files/a.woff2) format('woff2'), url(./files/a.woff) format('woff');\n  unicode-range: U+0000-00FF,U+0131;\n}\n.tag { color: red; }\n`

  it('lays each face with the bytes of its first file and the other rules as they stand', () => {
    const asked: string[] = []
    const text = styleModule(sheet, (address) => (asked.push(address), { bytes: 'QUJD' }), '/opt/laid.ts')
    expect(asked).toEqual(['./files/a.woff2'])
    expect(text.split('\n')).toEqual([
      'import { layFace, layStyle } from "/opt/laid.ts"',
      'layFace({"family":"A Face","style":"italic","weight":"500","unicodeRange":"U+0000-00FF,U+0131","bytes":"QUJD"})',
      'layStyle(".tag { color: red; }")',
    ])
  })

  it('takes the file of a face from the module that the stage has it by, where the build says one', () => {
    expect(styleModule(sheet, () => ({ module: '/opt/a.woff?url' }), '/opt/laid.ts').split('\n').slice(0, 3)).toEqual([
      'import { layFace, layStyle } from "/opt/laid.ts"',
      'import file0 from "/opt/a.woff?url"',
      'layFace({ ...{"family":"A Face","style":"italic","weight":"500","unicodeRange":"U+0000-00FF,U+0131"}, bytes: file0 })',
    ])
  })

  it('stops at a rule that asks for a file that is no face', () => {
    expect(() => styleModule('.a { background: url(./a.png); }', () => ({ bytes: '' }), '/opt/laid.ts')).toThrow('no face')
  })
})

describe('the text of the stage', () => {
  it('writes the end of a script element and the start of a comment so that neither stands, and the text means the same', () => {
    const stage = `var a="${LESS}/script>",b=/${LESS}${BANG}--/g,c="${LESS}/SCRIPT ${LESS}b>"`
    const written = writtenForAScript(stage)
    expect(written).not.toMatch(new RegExp(`${LESS}/script|${LESS}${BANG}--`, 'i'))
    const said = (text: string): unknown => new Function(`${text};return [a,b.source,c]`)()
    expect(said(written)).toEqual([`${LESS}/script>`, `\\x3C${BANG}--`, `${LESS}/SCRIPT ${LESS}b>`])
    expect(new RegExp((said(written) as string[])[1]).test(`${LESS}${BANG}--`)).toBe(true)
  })

  it('writes every letter beyond ASCII by its number', () => {
    const text = JSON.stringify(`a${marks(0xe9, 0x2028, 0x1f600, 0x7f)}b`)
    expect(asciiWhole(text)).toMatch(/^[\x20-\x7e]*$/)
    expect(JSON.parse(asciiWhole(text))).toBe(JSON.parse(text))
  })

  describe('between single quotation marks', () => {
    /** The text that the written form means where a script holds it, as the viewer's file holds the stage. */
    const readBack = (text: string): string => new Function(`return ${asciiWhole(singleQuoted(text))}`)()
    /** The first place where two texts differ, -1 for the same text. */
    const firstDifference = (one: string, other: string): number => (one === other ? -1 : [...Array(Math.max(one.length, other.length)).keys()].findIndex((at) => one[at] !== other[at]))

    it('reads back as itself with every mark that ends or turns a text, and stands in plain ASCII on one line', () => {
      const text = `a${marks(0x22, 0x27, 0x5c, 0x22, 0x5c, 0x27, 0x60, 0x24, 0x7b, 0x7d, 0x0a, 0x09, 0x0d, 0x00)}7${marks(0x7f, 0x2028, 0x2029, 0xe9, 0x1f600)}${writtenForAScript(`${LESS}/script>`)}b${marks(0x5c)}`
      expect(asciiWhole(singleQuoted(text))).toMatch(/^[\x20-\x7e]*$/)
      expect(readBack(text)).toBe(text)
    })

    it('reads back every code unit as itself, the lone halves of a pair among them', () => {
      const every = Array.from({ length: 0x10000 }, (_, unit) => String.fromCharCode(unit)).join('')
      const read = readBack(every)
      expect([read.length, firstDifference(read, every)]).toEqual([0x10000, -1])
    })

    it('writes a double quotation mark as one letter, where JSON writes two', () => {
      const text = marks(0x22).repeat(1000)
      expect([singleQuoted(text).length, JSON.stringify(text).length]).toEqual([1002, 2002])
    })

    it('is how the build lays the stage in the file of the viewer, and no longer as JSON', () => {
      const build = sourceOf('scripts/build-viewer.mjs')
      expect(build).toContain('script:${singleQuoted(laid.script)}')
      expect(build).not.toContain('JSON.stringify(laid)')
    })
  })

  it.each([
    ['a worker', 'x=new Worker(u)'],
    ['a worker', 'x=new SharedWorker (u)'],
    ['a blob address', 'URL.createObjectURL(b)'],
    ['parts that a worker reads', 'importScripts(u)'],
    ['a text run as code', 'eval (t)'],
    ['a text run as code', 'new Function(t)'],
    ['WebAssembly', 'WebAssembly.instantiate(b)'],
    ['a style element made while the page runs', 'document.createElement(`style`)'],
    ['a style written as the text of an attribute', 'e.setAttribute("style",t)'],
    ['a peer connection', 'new RTCPeerConnection(c)'],
    ['a peer connection', 'new webkitRTCPeerConnection(c)'],
    ['the address of its own window turned', 'window.location.replace(n)'],
    ['the address of its own window turned', 'location.assign(n)'],
    ['the address of its own window turned', 'e.location.href=n'],
    ['the address of its own window turned', 'window.location =n'],
  ])('finds %s in a built text', (what, built) => {
    expect(refusedIn(built)).toEqual([what])
  })

  it('finds nothing in a text that may stand', () => {
    expect(refusedIn('var worker=1;medieval(t);e.style.cssText=t;document.createElement(`div`);e.location.href===n;`layout(location = 0) out`;window.location.href')).toEqual([])
  })
})

describe('a file for the pages of others', () => {
  const pathOf = (...parts: string[]): string => ['', ...parts].join('/')

  it.each([
    ['the development form of the interface library', 'n.jsxDEV(a,{},void 0,!1,{fileName:f},this)'],
    ['the development form of the interface library', 'console.info("Download the React DevTools")'],
    ['a folder of a person', `var f="${pathOf('home', 'someone', 'app', 'a.tsx')}"`],
    ['a folder of a person', `var f="${pathOf('Users', 'someone', 'app', 'a.tsx')}"`],
    ['a folder of a person', `var f="${pathOf('root', 'app', 'a.tsx')}"`],
    ['a folder of a person', String.raw`var f="C:\\Users\\someone\\a.tsx"`],
    ['a letter that is not plain ASCII', `var a="${marks(0xe9)}"`],
    ['a letter that is not plain ASCII', `var a=1;${marks(0x0d)}`],
    ['the folder that it was built in', 'var f="/srv/checkout/src/a.tsx"'],
  ])('finds %s in a built file', (what, built) => {
    expect(notForHandingOut(built, '/srv/checkout')).toEqual([what])
  })

  it('finds nothing in a file that may go out', () => {
    expect(notForHandingOut('var jsx=n.jsx,home="home/",users="Users",at="/srv/elsewhere";\n', '/srv/checkout')).toEqual([])
  })
})

describe('the first page', () => {
  const page = firstPage(diagram)
  const body = new JSDOM(page).window.document.body

  it('holds one block whose diagram the validator takes without a repair', () => {
    const blocks = body.querySelectorAll('div[class]')
    expect(blocks).toHaveLength(1)
    const read = readBlock(blocks[0].getAttribute(blocks[0].getAttributeNames().find((name) => name !== 'class')!))
    if ('refused' in read) throw new Error(read.refused)
    expect(parseDocument(read.diagram)).toMatchObject({ repairs: 0, kept: [] })
    expect(read.diagram).toEqual(diagram)
  })

  it('names the file beside it in a script line that is the line of every block but for its address', () => {
    expect(SCRIPT_LINE_BESIDE).toBe(SCRIPT_LINE.replace(/src="[^"]*"/, `src="${VIEWER_FILE}"`))
    expect(VIEWER_FILE).toMatch(/^[A-Za-z0-9.-]+$/)
    const scripts = body.querySelectorAll('script')
    expect(scripts).toHaveLength(1)
    expect([scripts[0].getAttribute('src'), scripts[0].async, scripts[0].textContent]).toEqual([VIEWER_FILE, true, ''])
  })

  it('stands in a folder that the package does not carry and the server of the app does not answer from, while the package carries the file of the viewer', () => {
    const within = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`)
    const carried: string[] = JSON.parse(sourceOf('package.json')).files
    const answered = /const appDir = path\.resolve\(options\.appDir \?\? path\.join\([^']*'\.\.', '([^']+)'\)\)/.exec(sourceOf('server/app.ts'))?.[1]
    expect(answered).toBe('dist')
    const page = `${FIRST_PAGE_FOLDER}/${FIRST_PAGE_FILE}`
    expect([...carried, answered!].filter((folder) => within(page, folder) || within(folder, FIRST_PAGE_FOLDER))).toEqual([])
    expect(carried.some((folder) => within(`dist/${BLOCK_CONTRACT}/${VIEWER_FILE}`, folder))).toBe(true)
    expect(sourceOf('scripts/build-viewer.mjs')).not.toContain('report.html')
  })

  it('says in one line what is not built yet, and asks for nothing but the file beside it', () => {
    expect(body.querySelector('.note')?.textContent).toBe('Not built yet: a switch between 2D and 3D, zooming with the mouse wheel, and use on a phone.')
    expect(page).not.toMatch(/https?:|\bsrc="(?!viewer\.min\.js")|href=|@import|url\(/)
  })
})
