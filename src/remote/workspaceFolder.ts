import { folderNow, pageFolder } from './health'

/**
 * The folder of the workspace that the Superglass server behind the page keeps, as the server names it when the
 * page asks who it is (./health.ts). What the browser remembers of one workspace is kept apart from what it
 * remembers of another by this name. Null where no Superglass server names one. Never rejects.
 */
export const workspaceFolder = (): Promise<string | null> => pageFolder()

/** The same folder as the page knows it at this moment, with no request: null until a Superglass server has named one. */
export const workspaceFolderNow = (): string | null => folderNow()
