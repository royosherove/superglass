import { describe, expect, it } from 'vitest'
import { ADDRESS_LIMITS, ADDRESS_SAYS, readPackAddress } from './address'

describe('where packs are installed from, as it was typed', () => {
  it.each(['/home/me/shapes', '~', '~/shapes', './uml', '../uml', '.', '.\\examples\\er', '\\shapes\\uml', 'C:\\shapes\\uml', 'c:/shapes/uml'])('reads %s as a folder of this computer, as it was typed', (typed) => {
    expect(readPackAddress(typed)).toEqual({ folder: typed })
  })

  it.each(['hello', 'examples/packs/hello', 'owner/repo', 'https://github.com/owner/repo', 'git@github.com:owner/repo', 'file:///home/me', '', ' ./uml', '1:/shapes'])('refuses %s, which does not begin as a folder does, and says how a folder is written', (typed) => {
    expect(readPackAddress(typed)).toEqual({ refused: ADDRESS_SAYS.noFolder })
    expect(ADDRESS_SAYS.noFolder).toBe("Start the folder's path with ./, / or ~, such as ./shapes/uml.")
  })

  it('refuses a folder of another computer', () => {
    expect(readPackAddress('\\\\server\\share\\uml')).toEqual({ refused: ADDRESS_SAYS.share })
    expect(ADDRESS_SAYS.share).toBe('Superglass reads folders of this computer. Copy that folder here first.')
  })

  it('refuses a path that is longer than a system takes, or is not on one line, before it reads it', () => {
    const longest = `/${'m'.repeat(ADDRESS_LIMITS.path - 1)}`
    expect(readPackAddress(longest)).toEqual({ folder: longest })
    for (const typed of [`${longest}m`, './a\nb', './a\u0000b', './a\u001b[2J', './a\u2028b', './a\u202eb']) expect(readPackAddress(typed)).toEqual({ refused: ADDRESS_SAYS.long })
    expect(ADDRESS_SAYS.long).toBe("Write the folder's path on one line of 4,096 characters at the most, without characters that are not seen.")
  })
})
