import { describe, expect, it } from 'vitest'
import { droppedFiles } from './carried'

/** A drop as a browser hands it over: the files, and for each an item that may say whether it is a folder. */
const file = (name: string): File => ({ name }) as File
const drop = (files: File[], items: object[]): DataTransfer => ({ files, items }) as unknown as DataTransfer
const saying = (isDirectory: boolean | null) => ({ kind: 'file', webkitGetAsEntry: () => (isDirectory === null ? null : { isDirectory }) })
const [NOTES, SRC] = [file('notes.md'), file('src')]

describe('the files of a drop', () => {
  it('are those that the browser does not name a folder, and the folders are counted', () => {
    expect(droppedFiles(drop([SRC, NOTES], [saying(true), saying(false)]))).toEqual({ files: [NOTES], folders: 1 })
  })

  it('are all of them where the browser says nothing of what each is', () => {
    expect(droppedFiles(drop([SRC, NOTES], [saying(null), saying(null)]))).toEqual({ files: [SRC, NOTES], folders: 0 })
  })

  it('are all of them in a browser whose items cannot be asked what they are', () => {
    expect(droppedFiles(drop([SRC, NOTES], [{ kind: 'file' }, { kind: 'file' }]))).toEqual({ files: [SRC, NOTES], folders: 0 })
  })

  it('are all of them where the browser lists fewer items than files, and a text that came along names none', () => {
    expect(droppedFiles(drop([SRC, NOTES], [{ kind: 'string' }, saying(true)]))).toEqual({ files: [NOTES], folders: 1 })
    expect(droppedFiles(drop([NOTES, SRC], [saying(false)]))).toEqual({ files: [NOTES, SRC], folders: 0 })
  })

  it('are none where the drag carried nothing', () => {
    expect(droppedFiles(null)).toEqual({ files: [], folders: 0 })
  })
})
