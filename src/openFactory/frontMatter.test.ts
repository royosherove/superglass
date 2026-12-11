import { describe, expect, it } from 'vitest'
import { splitFrontMatter } from './frontMatter'

describe('a file that begins with its settings between two lines of three dashes', () => {
  it('gives the settings and the text after them, each as it stands', () => {
    expect(splitFrontMatter('---\nworkerRole: foreman\n\n# a comment\n---\nYou are the foreman.\n---\nnot a fence any more\n')).toEqual({ settings: 'workerRole: foreman\n\n# a comment\n', body: 'You are the foreman.\n---\nnot a fence any more\n' })
  })

  it('takes settings that are empty, a text that is empty, blanks after a fence, CR LF and a byte order mark', () => {
    expect(splitFrontMatter('---\n---\n')).toEqual({ settings: '', body: '' })
    expect(splitFrontMatter('---\n---')).toEqual({ settings: '', body: '' })
    expect(splitFrontMatter('\ufeff---  \r\na: 1\r\n--- \r\nbody\r\n')).toEqual({ settings: 'a: 1\r\n', body: 'body\r\n' })
  })

  it('says that a file does not begin with a fence, and that its settings are never closed', () => {
    expect(splitFrontMatter('You are the foreman.\n---\n')).toBe('noOpeningFence')
    expect(splitFrontMatter('')).toBe('noOpeningFence')
    expect(splitFrontMatter(' ---\n---\n')).toBe('noOpeningFence')
    expect(splitFrontMatter('---\nworkerRole: foreman\n----\n ---\n')).toBe('noClosingFence')
  })

  it('takes spaces and tabs after a fence and no other blank: three dashes and a no-break space are a line of text', () => {
    expect(splitFrontMatter('---\u00a0\nworkerRole: foreman\n---\n')).toBe('noOpeningFence')
    expect(splitFrontMatter('---\nworkerRole: custom\n---\u00a0\nworkerRole: foreman\n--- \t\nbody')).toEqual({ settings: 'workerRole: custom\n---\u00a0\nworkerRole: foreman\n', body: 'body' })
    expect(splitFrontMatter('---\nworkerRole: foreman\n---\u2028\n')).toBe('noClosingFence')
  })
})
