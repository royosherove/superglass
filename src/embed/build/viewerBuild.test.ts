import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { parseDocument } from '../../model/validate'
import { VIEWER_FILE } from '../block/blockAddress.mjs'
import { marks } from '../block/blockTestkit'
import { readBlock } from '../block/readBlock'
import { SCRIPT_LINE } from '../block/makeBlock'
import { bytesOfData } from './dataRequests.ts'
import { firstPage, SCRIPT_LINE_BESIDE } from './firstPage'
import diagram from './firstPageDiagram.json'
import { defineWorkerModule } from './pageThreadModules.ts'
import { asciiWhole, refusedIn, writtenForAScript } from './stageText.ts'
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
    const text = styleModule(sheet, (address) => (asked.push(address), 'QUJD'), '/opt/laid.ts')
    expect(asked).toEqual(['./files/a.woff2'])
    expect(text.split('\n')).toEqual([
      'import { layFace, layStyle } from "/opt/laid.ts"',
      'layFace({"family":"A Face","bytes":"QUJD","style":"italic","weight":"500","unicodeRange":"U+0000-00FF,U+0131"})',
      'layStyle(".tag { color: red; }")',
    ])
  })

  it('stops at a rule that asks for a file that is no face', () => {
    expect(() => styleModule('.a { background: url(./a.png); }', () => '', '/opt/laid.ts')).toThrow('no face')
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

  it('says in one line what is not built yet, and asks for nothing but the file beside it', () => {
    expect(body.querySelector('.note')?.textContent).toBe('Not built yet: a switch between 2D and 3D, zooming with the mouse wheel, and use on a phone.')
    expect(page).not.toMatch(/https?:|\bsrc="(?!viewer\.min\.js")|href=|@import|url\(/)
  })
})
