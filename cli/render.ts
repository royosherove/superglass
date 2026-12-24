import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Exporter, isExportFormat, startServer } from '../server'
import type { ExportedFile, ExportRequestOptions } from '../server'
import type { ArchDocument } from '../src/model/types'
import { TECH } from '../src/name.mjs'
import { appDir } from './paths'

/**
 * Exporting a document that is not in a running server's workspace: a file, or a workspace folder nobody is
 * serving.
 *
 * JSON, SVG and PowerPoint are made right here. Everything else is rendered by the web app in headless
 * Chromium, which needs the app served somewhere: a server is started on a free port for the one export and
 * stopped again. It needs the built app (`npm run build`) and Chromium (`doctor` gives the line that adds it);
 * the exporter says which is missing.
 */
export async function exportLocally(document: ArchDocument, format: string, options: ExportRequestOptions = {}): Promise<ExportedFile> {
  if (!isExportFormat(format) || !Exporter.needsBrowser(format, options) || options.what === 'recording') {
    // An unknown format is refused by the exporter itself, with the list of the ones there are; and so is a kept
    // recording, the list of them and a film of one alike: a server keeps them, and no server is started for one.
    return new Exporter({ appUrl: () => null, alone: true }).export(document, format, options)
  }
  // The server's workspace is a folder of this export's own: made for this user alone, under a name that nobody
  // can lay beforehand, so the server reads nothing that another account put in the system's temporary folder.
  // Nothing is written into it (the document is handed to the exporter directly), and it goes with the export.
  const dir = await mkdtemp(path.join(tmpdir(), `${TECH.temporary.written}-render-`))
  try {
    // The export asks no agent for anything, so its server is started with none: while the export runs, no
    // other program of this computer can have an agent started through this server.
    const running = await startServer({ port: 0, dir, watch: false, appDir: appDir(), agents: false })
    try {
      return await running.exporter.export(document, format, options)
    } finally {
      await running.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}
