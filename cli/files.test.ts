import { execFileSync, spawn } from 'node:child_process'
import { constants, existsSync } from 'node:fs'
import { access, appendFile, chmod, link, mkdir, mkdtemp, open, readdir, readFile, rename, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { DEFAULT_MAX_BODY } from '../server'
import { shapesNamed, shapesUnderTheBound } from '../src/api/testing/large'
import { createDocument } from '../src/model/defaults'
import { FILE_LIMITS } from '../src/files/limits'
import { LIMITS, serializeDocument } from '../src/model/validate'
import { CliError, EXIT } from './errors'
import { awaitedWriter, bytesOf, cameOf, PIPE_WITHIN, readDiagramFile, readSource, textOf, whatComes, writeDiagramFile } from './files'
import type { PipeBound, Taken } from './files'
import type { Io } from './io'
import { textUpTo } from './io'
import { run } from './run'

/**
 * A file named to the command line is looked at before it is read, and read no further than its bound.
 * Whoever runs a command names the file: a folder, a device, or a file of any size: nothing of those is read.
 * What is read comes through one reader that counts its bytes: a file, a pipe and standard input alike.
 */

/** What a case hands in: a source that stands where a file is opened, and what becomes of a file between the look at it and the read. */
const made = vi.hoisted(() => ({ source: undefined as AsyncIterable<Buffer> | undefined, opened: 0, afterTheLook: undefined as (() => Promise<void>) | undefined }))

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  const createReadStream = (...given: Parameters<typeof real.createReadStream>): unknown => {
    made.opened += 1
    return made.source ?? real.createReadStream(...given)
  }
  return { ...real, createReadStream }
})

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>()
  const stat = async (file: string): Promise<unknown> => {
    const found = await real.stat(file)
    await made.afterTheLook?.()
    return found
  }
  return { ...real, stat }
})

/** A reader of a few bytes, so that a case meets the bound with a small file. */
const TEN_BYTES = { most: 10, what: 'a file', tooLargeFor: 'to read' }

/** What became of a reading: its refusal, or an error that says it was read. */
const refusalOf = (reading: Promise<unknown>): Promise<Error> =>
  reading.then(
    () => new Error('it was read'),
    (error: Error) => error,
  )

let root: string
let stdin = ''
const io = (): Io => ({ out: () => {}, err: () => {}, outBytes: () => {}, readStdin: async () => stdin, env: {}, cwd: root, home: root })

/** A file of `bytes` bytes that takes no room on the disk: it is a hole from its first byte to its last. */
async function hollow(name: string, bytes: number): Promise<string> {
  const file = path.join(root, name)
  await writeFile(file, '')
  await truncate(file, bytes)
  return file
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-files-'))
})

beforeEach(() => {
  made.source = undefined
  made.opened = 0
  made.afterTheLook = undefined
})

describe('a list of operations or of actions given as a file', () => {
  it('is read to the byte, with its byte order mark and its line ends as they are', async () => {
    const text = '﻿[{"op":"rename","name":"Café"}]\r\n'
    await writeFile(path.join(root, 'ops.json'), text)
    expect(await readSource(io(), 'ops.json')).toEqual({ text, label: path.join(root, 'ops.json') })
  })

  it('is not read where a folder stands, and the sentence says so', async () => {
    await expect(readSource(io(), '.')).rejects.toMatchObject({ message: `${root} is a folder, not a file.`, exit: EXIT.notFound })
    expect(made.opened).toBe(0)
  })

  it.skipIf(process.platform === 'win32')('is not read where a device stands: only a plain file is', async () => {
    await expect(readSource(io(), '/dev/null')).rejects.toMatchObject({ message: '/dev/null is a device, not a file.', exit: EXIT.notFound })
    expect(made.opened).toBe(0)
  })

  it('is refused before a byte of it is read where it holds one byte more than the server takes as one request', async () => {
    const most = await hollow('most.json', DEFAULT_MAX_BODY)
    const more = await hollow('more.json', DEFAULT_MAX_BODY + 1)
    await expect(readSource(io(), more)).rejects.toMatchObject({ message: `${more} is too large to read: it holds more than 64 MB.`, exit: EXIT.refused })
    expect(made.opened).toBe(0)
    expect((await readSource(io(), most)).text).toHaveLength(DEFAULT_MAX_BODY)
  })

  it('is read to the letter where a letter of two bytes falls on the seam of two chunks', async () => {
    const text = `a${'é'.repeat(70_000)}\r\n`
    await writeFile(path.join(root, 'seam.json'), text)
    expect((await readSource(io(), 'seam.json')).text).toBe(text)
  })

  it('is refused at its bound where it never ends, whatever the look said of its size: no chunk is asked for past the bound', async () => {
    const file = path.join(root, 'endless.json')
    await writeFile(file, 'small')
    let given = 0
    async function* endless(): AsyncGenerator<Buffer> {
      for (;;) {
        given += 1
        yield Buffer.alloc(4, 'a')
      }
    }
    made.source = endless()
    const refused = await refusalOf(textOf(file, TEN_BYTES))
    expect(refused).toMatchObject({ exit: EXIT.refused })
    expect(refused.message.startsWith(`${file} is too large to read: it holds more than `)).toBe(true)
    expect(given).toBe(3)
  })

  it('is refused at its bound where it grew after it was looked at', async () => {
    const file = path.join(root, 'grows.json')
    await writeFile(file, '12345678')
    made.afterTheLook = () => appendFile(file, 'x'.repeat(5000))
    const refused = await refusalOf(textOf(file, TEN_BYTES))
    expect(refused).toMatchObject({ exit: EXIT.refused })
    expect(refused.message.startsWith(`${file} is too large to read: it holds more than `)).toBe(true)
  })

  it.skipIf(!existsSync('/proc/self/status'))('is read whole, under its bound, where the system says no size of it', async () => {
    const text = await textOf('/proc/self/status', { ...TEN_BYTES, most: 1024 * 1024 })
    expect(text.startsWith('Name:')).toBe(true)
    expect(text.endsWith('\n')).toBe(true)
  })
})

/** A pipe with a name, made in the case's own folder: whoever opens one end waits for the other. */
function pipe(name: string): string {
  const file = path.join(root, name)
  execFileSync('mkfifo', [file])
  return file
}

describe.skipIf(process.platform === 'win32')('a list given through a pipe', () => {
  it('is read to the byte as it comes, as standard input is', async () => {
    const through = pipe('through')
    const text = '[{"op":"rename","name":"Café"}]\n'
    const writing = open(through, 'w').then(async (end) => {
      await end.write(text)
      await end.close()
    })
    expect(await readSource(io(), through)).toEqual({ text, label: through })
    await writing
  })

  it('is refused once more than the bound has come, and is asked for no more: whoever writes cannot send the rest', async () => {
    const through = pipe('too-much')
    const chunk = Buffer.alloc(64 * 1024, 'a')
    const chunks = 64
    let sent = 0
    const writing = open(through, 'w').then(async (end) => {
      try {
        for (; sent < chunks; sent += 1) await end.write(chunk)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EPIPE') throw error
      } finally {
        await end.close()
      }
    })
    const refused = await refusalOf(textOf(through, TEN_BYTES))
    await writing
    expect(refused).toMatchObject({ exit: EXIT.refused })
    expect(refused.message.startsWith(`${through} is too large to read: it holds more than `)).toBe(true)
    expect(sent).toBeLessThan(chunks)
  })

  it('is measured by the bytes that came, not by the text they make: eight bytes that are no text are within a bound of ten', async () => {
    const through = pipe('no-text')
    const writing = open(through, 'w').then(async (end) => {
      await end.write(Buffer.alloc(8, 0xff))
      await end.close()
    })
    expect(await textOf(through, TEN_BYTES)).toBe('\ufffd'.repeat(8))
    await writing
  })
})

describe.skipIf(process.platform === 'win32')('a pipe whose reader names a time', () => {
  /** A file to store, read for a twentieth of a second where it is a pipe. */
  const SOON: Taken = { most: 1024, what: 'a file', tooLargeFor: 'to store', pipeWithin: 50 }
  const notWritten = (through: string, seconds: number) => ({ exit: EXIT.notFound, message: `${through} is a pipe that nobody finished writing to within ${seconds} seconds, not a file.` })

  it('is refused in one sentence, as a device is, where nobody writes to it', async () => {
    const through = pipe('nobody')
    expect(await refusalOf(bytesOf(through, SOON))).toMatchObject(notWritten(through, 0.05))
  })

  it('is refused the same way where a writer sends a byte and does not end: the whole read is bound, not the wait for its first byte', async () => {
    const through = pipe('held')
    // The writer waits for the reader first, so that it meets it however late the reader comes.
    const opening = open(through, 'w')
    const reading = refusalOf(bytesOf(through, { ...SOON, pipeWithin: 200 }))
    const end = await opening
    try {
      await end.write('a')
      expect(await reading).toMatchObject(notWritten(through, 0.2))
    } finally {
      await end.close()
    }
  })

  it('hands on what was written to its end within the time, to the byte', async () => {
    const through = pipe('ended')
    const writing = open(through, 'w').then(async (end) => {
      await end.write('name: ci\n')
      await end.close()
    })
    expect((await bytesOf(through, { ...SOON, pipeWithin: 5000 })).toString('utf8')).toBe('name: ci\n')
    await writing
  })

  it('is the time that the page of the command line says for the commands that store a file', async () => {
    const page = await readFile(path.join(import.meta.dirname, '../docs/cli.md'), 'utf8')
    expect(page).toContain(`read a pipe for ${PIPE_WITHIN / 1000} seconds at the most`)
  })
})

describe('a pipe whose reader bounds its silence', () => {
  const SILENCE: PipeBound = { most: PIPE_WITHIN, silence: true }
  const GIVEN_UP = new CliError('given up', EXIT.notFound)

  /** A clock that the row steps: a wait moves it on and takes no time. */
  const stepped = () => {
    let at = 0
    return {
      now: () => at,
      wait: async (thousandths: number) => {
        at += thousandths
      },
    }
  }

  /** What a pipe hands at each asking while a writer holds it: a letter at each second of `writes`, its end at the second `ends`, or never. */
  const writer = (clock: { now: () => number }, writes: readonly number[], ends?: number) => {
    let sent = 0
    return async (): Promise<Buffer | null> => {
      const seconds = clock.now() / 1000
      if (sent < writes.length && seconds >= writes[sent]) {
        sent += 1
        return Buffer.from([96 + sent])
      }
      return ends !== undefined && seconds >= ends ? Buffer.alloc(0) : null
    }
  }

  /** What came of a reading, and what it failed with. */
  async function read(chunks: AsyncIterable<Buffer>): Promise<{ text: string; failure: unknown }> {
    const came: Buffer[] = []
    try {
      for await (const chunk of chunks) came.push(chunk)
      return { text: Buffer.concat(came).toString('utf8'), failure: undefined }
    } catch (failure) {
      return { text: Buffer.concat(came).toString('utf8'), failure }
    }
  }

  const EVERY_TEN_SECONDS = [10, 20, 30, 40, 50, 60, 70]

  it('reads to its end a writer that writes a byte every ten seconds for seventy seconds', async () => {
    const clock = stepped()
    expect(await read(whatComes(writer(clock, EVERY_TEN_SECONDS, 70), () => false, SILENCE, () => GIVEN_UP, clock))).toEqual({ text: 'abcdefg', failure: undefined })
    expect(clock.now()).toBeGreaterThanOrEqual(70_000)
  })

  it('gives up a writer whose next byte is thirty-one seconds away, thirty seconds after its last byte', async () => {
    const clock = stepped()
    expect(await read(whatComes(writer(clock, [20, 51], 51), () => false, SILENCE, () => GIVEN_UP, clock))).toEqual({ text: 'a', failure: GIVEN_UP })
    expect(clock.now()).toBe(50_000)
  })

  it('gives up after thirty seconds a pipe that nobody writes to: the wait for the first byte is bound too', async () => {
    const clock = stepped()
    expect(await read(whatComes(async () => Buffer.alloc(0), () => false, SILENCE, () => GIVEN_UP, clock))).toEqual({ text: '', failure: GIVEN_UP })
    expect(clock.now()).toBe(PIPE_WITHIN)
  })

  it('is not the bound of a reader that names a time for the whole reading: that one gives the same writer up at thirty seconds', async () => {
    const clock = stepped()
    expect(await read(whatComes(writer(clock, EVERY_TEN_SECONDS, 70), () => false, { most: PIPE_WITHIN, silence: false }, () => GIVEN_UP, clock))).toEqual({ text: 'ab', failure: GIVEN_UP })
    expect(clock.now()).toBe(PIPE_WITHIN)
  })

  it.skipIf(process.platform === 'win32')('is the bound of a list that a command reads from a file, said in one sentence where nobody writes', async () => {
    const through = pipe('silent')
    expect(await refusalOf(readSource({ ...io(), pipeWithin: 50 }, through))).toMatchObject({ exit: EXIT.notFound, message: `${through} is a pipe that nobody wrote to for 0.05 seconds, not a file.` })
  })

  it.skipIf(process.platform === 'win32')('is the bound of a pipe that this user may read and not write, in the same sentence', async (context) => {
    const through = pipe('read-only')
    await chmod(through, 0o444)
    // Whatever becomes of the row, the pipe is opened to write once at its end: no opening stays in the system waiting for a writer.
    onTestFinished(async () => {
      await chmod(through, 0o644)
      await (await open(through, constants.O_WRONLY | constants.O_NONBLOCK).catch(() => undefined))?.close()
    })
    // The row asks the system itself, not the command's own asking: whoever may write every file (root) proves nothing here.
    const mayWriteItAnyway = await access(through, constants.W_OK).then(
      () => true,
      () => false,
    )
    if (mayWriteItAnyway) context.skip()
    expect(await refusalOf(readSource({ ...io(), pipeWithin: 50 }, through))).toMatchObject({ exit: EXIT.notFound, message: `${through} is a pipe that nobody wrote to for 0.05 seconds, not a file.` })
  })

  it.skipIf(process.platform === 'win32')('reads an empty list at once from a writer that opened the pipe and closed it with no byte', async () => {
    const through = pipe('closed-with-no-byte')
    const writer = spawn('sh', ['-c', ': > "$1"', 'sh', through], { stdio: 'ignore', timeout: 20_000 })
    const left = new Promise((resolve) => writer.once('exit', resolve))
    expect(await readSource({ ...io(), pipeWithin: 5_000 }, through)).toMatchObject({ text: '' })
    expect(await left).toBe(0)
  })

  it.skipIf(process.platform === 'win32')('ends its wait for a writer with each pipe that it gives up: more pipes than the process has readers of files', async () => {
    for (let silent = 0; silent < 8; silent++) {
      expect(await refusalOf(readSource({ ...io(), pipeWithin: 20 }, pipe(`silent-${silent}`)))).toMatchObject({ exit: EXIT.notFound })
    }
    const through = pipe('written-after')
    const [read, writer] = await Promise.all([readSource({ ...io(), pipeWithin: 5_000 }, through), open(through, 'w').then(async (opened) => (await opened.writeFile('[]'), opened.close()))])
    expect([read.text, writer]).toEqual(['[]', undefined])
  })

  it('is the time that the page of the command line says for the commands that read a list', async () => {
    const page = await readFile(path.join(import.meta.dirname, '../docs/cli.md'), 'utf8')
    expect(page).toContain(`give up a pipe that nobody wrote to for ${PIPE_WITHIN / 1000} seconds`)
  })
})

describe('the wait for a writer of a pipe', () => {
  const turn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

  /**
   * A pipe as the system keeps it, with no file: an opening to read answers while a writer holds the pipe, or
   * once a writer opens it after the opening has reached the system. Here the opening to read reaches the
   * system late: a turn after the first writer has opened, when every step that needs no file has been taken.
   */
  function pipeReachedLate() {
    const said: string[] = []
    const awoken: (() => void)[] = []
    let writers = 0
    let writerOpened = (): void => undefined
    const aWriterOpened = new Promise<void>((resolve) => (writerOpened = resolve))
    const opening = (who: string, left: () => void) => ({
      close: async () => {
        left()
        said.push(`${who} closes`)
      },
    })
    const toWrite = async () => {
      writers += 1
      said.push('the own writer opens')
      awoken.splice(0).forEach((wake) => wake())
      writerOpened()
      return opening('the own writer', () => (writers -= 1))
    }
    const toRead = async () => {
      await aWriterOpened
      await turn()
      if (writers === 0) await new Promise<void>((resolve) => awoken.push(resolve))
      said.push('the awaited opening answers')
      return opening('the awaited opening', () => undefined)
    }
    return { said, opens: (_file: string, flags: number) => (flags & constants.O_WRONLY ? toWrite() : toRead()) }
  }

  it('ends where the awaited opening reaches the system after the own writer has opened: the own writer is held until it has answered, and closes last', async () => {
    const pipe = pipeReachedLate()
    void awaitedWriter('/srv/lists/late', pipe.opens, async () => true)
      .then((writer) => writer.ended())
      .then(() => pipe.said.push('the wait has ended'))
    for (let turns = 0; turns < 4; turns++) await turn()
    expect(pipe.said).toEqual(['the own writer opens', 'the awaited opening answers', 'the awaited opening closes', 'the own writer closes', 'the wait has ended'])
  })

  it('asks again with its own writer where the awaited opening has not reached the system yet', async () => {
    const pipe = pipeReachedLate()
    let refused = 0
    const opens: typeof pipe.opens = (file, flags) => (flags & constants.O_WRONLY && refused < 2 ? ((refused += 1), Promise.reject(Object.assign(new Error('no reader'), { code: 'ENXIO' }))) : pipe.opens(file, flags))
    await (await awaitedWriter('/srv/lists/later', opens, async () => true)).ended()
    expect([refused, pipe.said]).toEqual([2, ['the own writer opens', 'the awaited opening answers', 'the awaited opening closes', 'the own writer closes']])
  })

  /** What a wait does with a pipe, step by step: the asking whether the pipe may be written, then each opening as it is begun. */
  function stepsOf(pipeMayBeWritten: boolean) {
    const pipe = pipeReachedLate()
    const steps: string[] = []
    const asks = async (file: string) => {
      steps.push(`asks whether ${file} may be written`)
      return pipeMayBeWritten
    }
    const opens = (file: string, flags: number) => {
      steps.push(flags & constants.O_WRONLY ? 'opens to write' : 'opens to read')
      return pipe.opens(file, flags)
    }
    return { steps, asks, opens }
  }

  it('begins no opening of a pipe that may not be written: no writer came, and the wait ends at once', async () => {
    const pipe = stepsOf(false)
    const writer = await awaitedWriter('/srv/lists/read-only', pipe.opens, pipe.asks)
    await writer.ended()
    expect([writer.came(), pipe.steps]).toEqual([false, ['asks whether /srv/lists/read-only may be written']])
  })

  it('asks once whether a pipe may be written, before the opening that waits and before its own writer', async () => {
    const pipe = stepsOf(true)
    const writer = await awaitedWriter('/srv/lists/written', pipe.opens, pipe.asks)
    await writer.ended()
    expect(pipe.steps).toEqual(['asks whether /srv/lists/written may be written', 'opens to read', 'opens to write'])
  })
})

describe.skipIf(process.platform !== 'linux')('a pipe whose name comes to hold another file while it is awaited', () => {
  it('is given up at its bound as every pipe that nobody writes to', async () => {
    const file = pipe('swapped')
    // The pipe under a second name: where the wait would not end, a writer that comes by it ends it.
    const kept = `${file}-kept`
    await link(file, kept)
    onTestFinished(async () => {
      const end = await open(kept, constants.O_WRONLY | constants.O_NONBLOCK).catch(() => undefined)
      await end?.close()
    })
    await writeFile(`${file}-next`, 'rye')
    const refused = refusalOf(textOf(file, { ...TEN_BYTES, pipeWithin: 400 }))
    await new Promise((resolve) => setTimeout(resolve, 150))
    await rename(`${file}-next`, file)
    expect((await refused).message).toBe(`${file} is a pipe that nobody finished writing to within 0.4 seconds, not a file.`)
    expect(await readFile(file, 'utf8')).toBe('rye')
  })
})

describe('a list given on standard input', () => {
  it('is read as it comes', async () => {
    stdin = '[{"op":"rename","name":"Typed"}]'
    expect(await readSource(io(), '-')).toEqual({ text: stdin, label: 'Standard input' })
  })

  /** Standard input as the process reads it: chunks of a megabyte, through the one reader, as many as are asked for. */
  function coming(chunk: Buffer, chunks: number): { io: Io; asked: Array<number | undefined>; given: () => number } {
    const asked: Array<number | undefined> = []
    let given = 0
    async function* source(): AsyncGenerator<Buffer> {
      for (; given < chunks; given += 1) yield chunk
    }
    const readStdin: Io['readStdin'] = (most) => {
      asked.push(most)
      return textUpTo(source(), most)
    }
    return { io: { ...io(), readStdin }, asked, given: () => given }
  }

  it('is asked for no further once it holds more than the server takes as one request, and is refused', async () => {
    const megabyte = Buffer.alloc(1024 * 1024, 'a')
    const endless = coming(megabyte, Number.POSITIVE_INFINITY)
    await expect(readSource(endless.io, '-')).rejects.toMatchObject({ message: 'Standard input is too large to read: it holds more than 64 MB.', exit: EXIT.refused })
    expect(endless.asked).toEqual([DEFAULT_MAX_BODY])
    expect(endless.given()).toBe(DEFAULT_MAX_BODY / megabyte.length)
  })

  it('is measured by the bytes that came: 22 MB that are no text are read, though the text they make is longer than the bound', async () => {
    const noText = coming(Buffer.alloc(1024 * 1024, 0xff), 22)
    expect((await readSource(noText.io, '-')).text).toHaveLength(22 * 1024 * 1024)
  })

  it('fails at the chunk that takes it past its bound: no chunk after it is asked for', async () => {
    let given = 0
    async function* chunks(): AsyncGenerator<Buffer> {
      for (;;) {
        given += 1
        yield Buffer.from('four')
      }
    }
    await expect(textUpTo(chunks(), 10)).rejects.toThrow()
    expect(given).toBe(3)
  })

  it('is read whole where no bound is asked', async () => {
    async function* chunks(): AsyncGenerator<Buffer> {
      yield Buffer.from('Caf')
      yield Buffer.from('é')
    }
    expect(await textUpTo(chunks())).toBe('Café')
  })
})

describe('a diagram\'s file', () => {
  it('is read as before', async () => {
    const file = path.join(root, 'plain.superglass.json')
    await writeFile(file, serializeDocument(createDocument('Plain')))
    expect((await readDiagramFile(file)).document.name).toBe('Plain')
  })

  it('is not read where a folder or a device stands', async () => {
    await expect(readDiagramFile(root)).rejects.toMatchObject({ message: `${root} is a folder, not a diagram file.`, exit: EXIT.notFound })
    if (process.platform !== 'win32') await expect(readDiagramFile('/dev/null')).rejects.toMatchObject({ message: '/dev/null is a device, not a diagram file.', exit: EXIT.notFound })
    expect(made.opened).toBe(0)
  })

  it('is refused before a byte of it is read where no text within the model\'s bound can be so long: three bytes for each of its characters', async () => {
    const more = await hollow('more.superglass.json', LIMITS.text * 3 + 1)
    await expect(readDiagramFile(more)).rejects.toMatchObject({ message: `${more} is too large to be a Superglass diagram: it holds more than 300 MB.`, exit: EXIT.refused })
    expect(made.opened).toBe(0)
  })

  it('says that there is none where there is none', async () => {
    await expect(readDiagramFile(path.join(root, 'nothing.superglass.json'))).rejects.toMatchObject({ message: `There is no file at ${path.join(root, 'nothing.superglass.json')}.`, exit: EXIT.notFound })
  })
})

describe('a drawing that is written to a file by its path', () => {
  it('is written whole where its file is as long as a drawing file may be, or shorter', async () => {
    const file = path.join(root, 'made', 'written.superglass.json')
    await writeDiagramFile(file, createDocument('Written'))
    expect((await readDiagramFile(file)).document.name).toBe('Written')
    expect(await readdir(path.dirname(file))).toEqual(['written.superglass.json'])
  })

  it('is refused where its file would be longer: a file that stands is what it was, and no folder and no other file is made', async () => {
    const folder = path.join(root, 'long')
    const stands = path.join(folder, 'stands.superglass.json')
    await mkdir(folder)
    await writeFile(stands, 'what the file held')
    const tooLong = shapesNamed(shapesUnderTheBound() + 2)
    const refusal = {
      message: expect.stringMatching(/^This drawing would be more than [\d,]+ characters long as its file is written, and a drawing file holds 104,857,600 at the most, so it was not saved\. Use shorter texts, /),
      exit: EXIT.refused,
    }

    await expect(writeDiagramFile(stands, tooLong)).rejects.toMatchObject(refusal)
    await expect(writeDiagramFile(path.join(folder, 'new.superglass.json'), tooLong)).rejects.toMatchObject(refusal)
    await expect(writeDiagramFile(path.join(folder, 'deeper', 'new.superglass.json'), tooLong)).rejects.toMatchObject(refusal)

    expect(await readdir(folder)).toEqual(['stands.superglass.json'])
    expect(await readFile(stands, 'utf8')).toBe('what the file held')
  })
})

describe('the bytes of a file that is stored', () => {
  it('are read as they are, a byte that is no text among them', async () => {
    const file = path.join(root, 'bytes.bin')
    await writeFile(file, Buffer.from([0xff, 0x00, 0x61]))
    expect(await bytesOf(file, TEN_BYTES)).toEqual(Buffer.from([0xff, 0x00, 0x61]))
  })

  it('are not read where a folder stands', async () => {
    await expect(bytesOf(root, TEN_BYTES)).rejects.toMatchObject({ message: `${root} is a folder, not a file.`, exit: EXIT.notFound })
    expect(made.opened).toBe(0)
  })

  it.skipIf(process.platform === 'win32')('are not read where a device stands', async () => {
    await expect(bytesOf('/dev/null', TEN_BYTES)).rejects.toMatchObject({ message: '/dev/null is a device, not a file.', exit: EXIT.notFound })
    expect(made.opened).toBe(0)
  })

  it('are refused at the bound where the file grew after it was looked at', async () => {
    const file = path.join(root, 'grows.bin')
    await writeFile(file, '12345678')
    made.afterTheLook = () => appendFile(file, 'x'.repeat(5000))
    await expect(bytesOf(file, TEN_BYTES)).rejects.toMatchObject({ message: `${file} is too large to read: it holds more than ${10 / 1024 / 1024} MB.`, exit: EXIT.refused })
  })

  it.skipIf(!existsSync('/proc/self/status'))('are read whole, under the bound, where the system says no size of the file', async () => {
    const bytes = await bytesOf('/proc/self/status', { ...TEN_BYTES, most: 1024 * 1024 })
    expect(bytes.subarray(0, 5).toString('utf8')).toBe('Name:')
  })
})

/** One command line in the cases' folder, with no server to find: what it printed, on each stream. */
async function arch3d(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const code = await run(args, { ...io(), out: (text) => out.push(text), err: (text) => err.push(text), env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' } })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

describe('a file named to "files add" or to "pattern make --reference"', () => {
  const MB = 1024 * 1024
  const REFERENCE = ['pattern', 'make', '--reference']

  /** A source that never ends: one chunk of eight megabytes, again and again; `given` says how many were asked for. */
  function endless(): { source: AsyncGenerator<Buffer>; given: () => number } {
    const chunk = Buffer.alloc(8 * MB)
    let given = 0
    async function* source(): AsyncGenerator<Buffer> {
      for (;;) {
        given += 1
        yield chunk
      }
    }
    return { source: source(), given: () => given }
  }

  it('is refused at the bound of a stored file where it never ends, whatever the look said of its size: four chunks fill 32 MB, and the fifth is the last that is asked for', async () => {
    await writeFile(path.join(root, 'endless.bin'), 'small')
    const coming = endless()
    made.source = coming.source
    const ran = await arch3d(['files', 'add', 'endless.bin'])
    expect(ran).toMatchObject({ code: EXIT.refused, out: '' })
    expect(ran.err).toContain('"endless.bin" is larger than 32 MB. Superglass takes files up to 32 MB.')
    expect(coming.given()).toBe(5)
  })

  it('is refused at the bound of a reference where it never ends: eight chunks fill 64 MB, and the ninth is the last that is asked for', async () => {
    await writeFile(path.join(root, 'endless.json'), 'small')
    const coming = endless()
    made.source = coming.source
    const ran = await arch3d([...REFERENCE, 'endless.json'])
    expect(ran).toMatchObject({ code: EXIT.refused, out: '' })
    expect(ran.err).toContain(`${path.join(root, 'endless.json')} is too large to be a reference: it holds more than 64 MB.`)
    expect(coming.given()).toBe(9)
  })

  it('is refused at its bound where it grew after it was looked at', async () => {
    const stored = path.join(root, 'grew.bin')
    await writeFile(stored, 'small')
    made.afterTheLook = () => truncate(stored, FILE_LIMITS.file + 1)
    const added = await arch3d(['files', 'add', 'grew.bin'])
    expect(added.code).toBe(EXIT.refused)
    expect(added.err).toContain('"grew.bin" is larger than 32 MB. Superglass takes files up to 32 MB.')

    const reference = path.join(root, 'grew.json')
    await writeFile(reference, 'small')
    made.afterTheLook = () => truncate(reference, DEFAULT_MAX_BODY + 1)
    const read = await arch3d([...REFERENCE, 'grew.json'])
    expect(read.code).toBe(EXIT.refused)
    expect(read.err).toContain(`${reference} is too large to be a reference: it holds more than 64 MB.`)
  })

  it.skipIf(process.platform === 'win32')('is stored as it comes where it is a pipe, as a text that a command reads is', async () => {
    const through = pipe('to-store')
    const writing = open(through, 'w').then(async (end) => {
      await end.write(Buffer.from([0xff, 0x00, 0x61]))
      await end.close()
    })
    const ran = await arch3d(['files', 'add', 'to-store'])
    await writing
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out).toContain('New: "to-store", ')
    expect(ran.out).toContain('(3 bytes)')
  })

  it('is not read where a folder or a device stands, and the sentence says which', async () => {
    expect((await arch3d(['files', 'add', '.'])).err).toContain(`${root} is a folder, not a file.`)
    expect((await arch3d([...REFERENCE, '.'])).err).toContain(`${root} is a folder, not a reference.`)
    if (process.platform !== 'win32') expect((await arch3d(['files', 'add', '/dev/null'])).err).toContain('/dev/null is a device, not a file.')
    expect(made.opened).toBe(0)
  })
})

describe('what one asking of a pipe brought', () => {
  it('holds the bytes that came and not the room that was held out for them', () => {
    const room = Buffer.alloc(64 * 1024, 7)
    const came = cameOf(room, 3)
    expect([...came]).toEqual([7, 7, 7])
    expect(came.buffer).not.toBe(room.buffer)
    room.fill(9)
    expect([...came]).toEqual([7, 7, 7])
    expect(cameOf(room, 0).length).toBe(0)
  })
})
