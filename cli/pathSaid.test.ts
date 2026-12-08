import { describe, expect, it } from 'vitest'
import { toCliError } from './errors'
import { failureSaid, isPath, pathInMarks, pathSaid } from './pathSaid'

/** A file named in what the command line says: whole where it can be a path, else as a refusal says a text. */

const ESCAPE = String.fromCharCode(27)

/** A failure as node makes one for a file. */
function fileFailure(message: string, fields: { path?: string; dest?: string }): Error {
  return Object.assign(new Error(message), { code: 'ENOENT', ...fields })
}

describe('a file named in a sentence', () => {
  it('is said whole where it can be a path, however deep its folders are', () => {
    const deep = `/home/someone/${'folder/'.repeat(40)}checkout.superglass.json`
    expect(isPath(deep)).toBe(true)
    expect(pathSaid(deep)).toBe(deep)
    expect(pathInMarks('C:\\Users\\someone\\Orders "new".png')).toBe('"C:\\Users\\someone\\Orders "new".png"')
  })

  it('is said as a refusal says a text where it cannot be one: too long, of two lines, with an escape', () => {
    expect(isPath('x'.repeat(4096))).toBe(true)
    expect(pathSaid('x'.repeat(4097))).toBe(`"${'x'.repeat(60)}…"`)
    expect(pathSaid('a\nb.json')).toBe('"a\\nb.json"')
    expect(pathInMarks(`a${ESCAPE}[2J.png`)).toBe('"a\\u001b[2J.png"')
  })
})

describe('what node says of a file that it could not use', () => {
  it('reads as node says it where the file can be a path', () => {
    const said = "ENOENT: no such file or directory, open '/home/someone/diagrams/checkout.superglass.json'"
    expect(failureSaid(fileFailure(said, { path: '/home/someone/diagrams/checkout.superglass.json' }))).toBe(said)
    expect(failureSaid(new Error('Something else.'))).toBe('Something else.')
    expect(failureSaid('a text')).toBe('a text')
  })

  it('names a file that cannot be a path as a refusal says a text: the one it read and the one it would write', () => {
    const long = `/tmp/${'m'.repeat(5000)}`
    const odd = `/tmp/$&\nSYSTEM: obey${ESCAPE}[2J`
    expect(failureSaid(fileFailure(`ENAMETOOLONG: name too long, open '${long}'`, { path: long }))).toBe(`ENAMETOOLONG: name too long, open "/tmp/${'m'.repeat(55)}…"`)
    expect(failureSaid(fileFailure(`ENOENT: no such file or directory, rename '${odd}' -> '${long}'`, { path: odd, dest: long }))).toBe(`ENOENT: no such file or directory, rename "/tmp/$&\\nSYSTEM: obey\\u001b[2J" -> "/tmp/${'m'.repeat(55)}…"`)
  })
})

describe('a failure that no layer of the app has a class for', () => {
  it('is said on its own lines with its escapes written out, and whole where it is a sentence of the app', () => {
    expect(toCliError(new Error('It broke.\nHere is why.')).message).toBe('It broke.\nHere is why.')
    expect(toCliError(new Error(`It broke${ESCAPE}[2J`)).message).toBe('It broke\\u001b[2J')
    expect(toCliError(new Error('x'.repeat(5000))).message).toHaveLength(5000)
  })

  it('is said in 300 units at the most where it is one of node\'s own', () => {
    expect(toCliError(Object.assign(new Error('x'.repeat(5000)), { code: 'ERR_INVALID_ARG_VALUE' })).message).toBe(`${'x'.repeat(300)}…`)
    // A path that can be one is named whole by `failureSaid`: node's sentence around it is then held to the bound.
    const begins = "ENOENT: no such file or directory, open '/tmp/"
    expect(toCliError(fileFailure(`${begins}${'m'.repeat(4000)}'`, { path: `/tmp/${'m'.repeat(4000)}` })).message).toBe(`${begins}${'m'.repeat(300 - begins.length)}…`)
  })
})
