import { describe, expect, it } from 'vitest'
import { SCRIPT_LINE_BESIDE as OF_THE_BUILD } from '../build/firstPage'
import { NOTICES_FILE as HANDED_ON } from '../build/viewerNotices.ts'
import { NOTICES_FILE, SCRIPT_LINE_BESIDE } from './besideNames'
import { VIEWER_ADDRESS, VIEWER_FILE } from './blockAddress.mjs'
import { SCRIPT_LINE } from './makeBlock'

describe('the names of a page with the viewer beside it', () => {
  it('the script line is the line of every block with the name of the file alone as its address', () => {
    expect(SCRIPT_LINE_BESIDE).toBe(SCRIPT_LINE.replace(VIEWER_ADDRESS, VIEWER_FILE))
    expect(SCRIPT_LINE_BESIDE).not.toMatch(/:|\/\//)
  })

  it('the licences file is plain text, named after the viewer, and no other file of the viewer', () => {
    expect(NOTICES_FILE).toMatch(/^viewer\.[a-z]+\.txt$/)
    expect(NOTICES_FILE).not.toBe(VIEWER_FILE)
  })

  it('the build hands both out as the block says them', () => {
    expect(OF_THE_BUILD).toBe(SCRIPT_LINE_BESIDE)
    expect(HANDED_ON).toBe(NOTICES_FILE)
  })
})
