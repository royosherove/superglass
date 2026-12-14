// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { agent } from './agent'
import { box, composer, eachCaseOnAPageOfItsOwn, hint, host, posted, press, pressReturn, showComposer, type } from './testing/picturesPage'
import { FILES_WAIT, LOOKING_FOR_FILES, notInFolder, removeFile } from './words'

/** The files that wait above the message box (./FilesAbove.tsx), in the page: the chips, their x, the one sentence, and Enter. */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../commands/images', async (original) => ({ ...(await original<typeof import('../../commands/images')>()), encode: vi.fn() }))

eachCaseOnAPageOfItsOwn()

const FOLDER = '/Users/you/code/shop'
const PAGE = `${FOLDER}/site/index.html`
const PHOTO = `${FOLDER}/photo.png`
const strip = () => host.querySelector<HTMLElement>('.agent__files')
const chips = () => [...host.querySelectorAll<HTMLElement>('[data-agent-file]')]
const names = () => chips().map((chip) => chip.querySelector('.agent__file-name')?.textContent)
const xs = () => chips().map((chip) => chip.querySelector<HTMLButtonElement>('button')!)
const said = () => host.querySelector('.agent__files-said .k-status__text')?.textContent ?? null
/** A chat on a server that takes files, its folder chosen, with these files waiting. */
function waiting(paths: string[], sentence: string | null = null): void {
  act(() => {
    agent.store.setState({ takesFolders: true, takesFiles: true, folders: { checkout: { folder: FOLDER } } })
    agent.layFiles('checkout', paths, sentence)
  })
}

afterEach(() => agent.store.setState({ takesFolders: false, takesFiles: false, folders: {}, files: {}, fileTrouble: {}, lookingForFiles: {} }))

describe('the files that wait above the message box', () => {
  it('with no file and no sentence nothing is laid: the foot of the chat is what it was', () => {
    showComposer()
    const before = composer().innerHTML
    waiting([PAGE])
    act(() => agent.removeFile(PAGE))
    expect(strip()).toBeNull()
    expect(composer().innerHTML).toBe(before)
  })

  it('each is a chip of its name and an x, in a list that says what they are; a screen reader is told where each lies', () => {
    showComposer()
    waiting([PAGE, PHOTO])
    expect(strip()?.querySelector('ul')?.getAttribute('aria-label')).toBe(FILES_WAIT)
    expect(names()).toEqual(['index.html', 'photo.png'])
    expect(xs().map((x) => x.getAttribute('aria-label'))).toEqual([removeFile('index.html'), removeFile('photo.png')])
    expect(chips()[0].textContent).toBe(`index.htmlat ${PAGE}`)
    expect(strip()?.nextElementSibling?.contains(box()) || strip()?.nextElementSibling === box()).toBe(true)
  })

  it('a name is shown as text, whatever it holds', () => {
    showComposer()
    const marked = '<img src=x onerror=alert(1)>.html'
    waiting([`${FOLDER}/${marked}`])
    expect(names()).toEqual([marked])
    expect(strip()?.querySelector('img')).toBeNull()
  })

  it('the x takes its chip off and gives the keyboard to the message box', async () => {
    showComposer()
    waiting([PAGE, PHOTO])
    await press(xs()[0])
    expect(names()).toEqual(['photo.png'])
    expect(document.activeElement).toBe(box())
  })

  it('one sentence stands with them, and "Put away" takes it off and leaves the chips', async () => {
    showComposer()
    waiting([PAGE], notInFolder(['notes.md']))
    expect(said()).toBe(notInFolder(['notes.md']))
    await press([...strip()!.querySelectorAll('button')].find((button) => button.textContent === 'Put away'))
    expect([said(), names()]).toEqual([null, ['index.html']])
    expect(document.activeElement).toBe(box())
  })

  it('with files and no words the line under the box says what to do, and Enter sends nothing', async () => {
    showComposer()
    waiting([PAGE])
    expect(hint()).toBe('Say what to do with the file.')
    await pressReturn()
    expect(posted).not.toHaveBeenCalled()
    waiting([PHOTO])
    expect(hint()).toBe('Say what to do with the files.')
  })

  it('nothing is sent while the server looks for the files, and the line says so', async () => {
    showComposer()
    waiting([PAGE])
    act(() => agent.lookForFiles('checkout', true))
    type('Draw this page')
    expect(hint()).toBe(LOOKING_FOR_FILES)
    await pressReturn()
    expect(posted).not.toHaveBeenCalled()
  })

  it('Enter with words sends the message with the paths and the folder, and no chip stands', async () => {
    showComposer()
    waiting([PAGE, PHOTO])
    type('Draw what these show')
    await pressReturn()
    expect(posted).toHaveBeenCalledTimes(1)
    expect(posted.mock.calls[0][1]).toMatchObject({ message: 'Draw what these show', folder: FOLDER, files: [PAGE, PHOTO] })
    expect(strip()).toBeNull()
  })
})
