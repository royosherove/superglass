/**
 * The script of the thread that reads a model file for the command line: a shell around one function, as the
 * worker of the page is. Loaded as anything but a thread it has no port and does nothing.
 */
import { parentPort } from 'node:worker_threads'
import { readModelsOn } from './modelReaderScript'

if (parentPort) readModelsOn(parentPort, globalThis)
