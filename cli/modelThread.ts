/**
 * A MODEL FILE READ ON THE NODE SIDE, IN A THREAD OF ITS OWN. The readers of src/solid/model never run on the
 * thread of a command: this end starts one thread of Node for one file, hands it the bytes and nothing else, holds
 * what comes back as the page holds the answer of its worker, and ends the thread at the clock and after every
 * answer. When the promise settles no thread of it is left.
 *
 * The thread gets no argument, no option of node, an empty environment and no input, and what it writes is thrown
 * away. Its script (./modelReaderEntry.ts) is a file of its own of the built Node side.
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { readOf } from '../src/solid/model/answerHeld'
import type { ModelRead } from '../src/solid/model/index'
import type { Answer } from '../src/solid/model/jobs'
import { MODEL_LIMITS } from '../src/solid/model/limits'
import { packageRoot } from './paths'

const FAILED: ModelRead = { ok: false, why: 'failed' }

/**
 * What the engine of the thread may hold, in MB: its objects and strings (the heaviest file that this bound was
 * measured with, a glTF whose JSON is as long as one may be, needs 36), its short-lived ones, its code and its
 * stack. A thread that asks for more is ended by Node and the read has failed. The arrays in which a model lies
 * are not counted here: the bytes that are handed over and the counts of the readers bound those.
 */
const THREAD_MEMORY = { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32, codeRangeSizeMb: 32, stackSizeMb: 4 }

/** The script of the thread as a file `node` can run: beside this code in the built Node side, else in the build folder. */
function builtScript(): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url))
  for (const file of [path.join(here, 'modelReader.js'), path.join(packageRoot(), 'dist-server', 'modelReader.js')]) {
    if (existsSync(file)) return file
  }
  return null
}

/** What the thread said, held as the page holds it. A command has no browser and no signal to stop it: the two words of those have failed, and so has whatever is no answer. */
function held(said: unknown): ModelRead {
  if (typeof said !== 'object' || said === null) return FAILED
  const read = readOf(said as Answer, 0)
  return !read.ok && (read.why === 'no-worker' || read.why === 'stopped') ? FAILED : read
}

/** The bytes of the file and nothing beside them: a window of a larger buffer is copied out of it. */
function alone(bytes: Uint8Array): Uint8Array {
  return bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice()
}

/**
 * Reads the bytes of a model file as the page reads a dropped one: the stored form with what its head says, or
 * why there is none. `script`: the built script of the thread; `seconds`: the clock of the read.
 */
export function readModelInThread(bytes: Uint8Array, script: string | null = builtScript(), seconds: number = MODEL_LIMITS.secondsToRead): Promise<ModelRead> {
  if (script === null || !existsSync(script)) return Promise.resolve(FAILED)
  return new Promise((resolve) => {
    let thread: Worker
    try {
      thread = new Worker(script, { argv: [], execArgv: [], env: {}, stdin: false, stdout: true, stderr: true, resourceLimits: THREAD_MEMORY })
    } catch {
      resolve(FAILED)
      return
    }
    let ended = false
    /** Ends the read, once: the answer is given when the thread is gone. */
    const end = (read: ModelRead): void => {
      if (ended) return
      ended = true
      clearTimeout(clock)
      const gone = (): void => resolve(read)
      thread.terminate().then(gone, gone)
    }
    const clock = setTimeout(() => end({ ok: false, why: 'too-slow' }), 1000 * seconds)
    thread.stdout.resume()
    thread.stderr.resume()
    thread.on('message', (said: unknown) => end(held(said)))
    // A thread that throws, that dies of its memory or that ends itself gave no answer.
    thread.on('error', () => end(FAILED))
    thread.on('exit', () => end(FAILED))
    try {
      thread.postMessage(alone(bytes))
    } catch {
      end(FAILED)
    }
  })
}
