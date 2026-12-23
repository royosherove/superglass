import { pageIsMarked } from '../../api/wire.mjs'
import type { CommandDef } from '../../commands/meta'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { OPEN_FOLDER_TITLE } from './factoryFolderWords'

/**
 * "Open a factory folder (Open Factory Spec)…": the window that lists the factory folders of the workspace and
 * draws one as a file that a person opens. It has no chord, and it is in no list of commands yet: a row of the File menu is its
 * door. The window and the asking come with the first press.
 */

export const FILE_OPEN_FACTORY_FOLDER = 'file.openFactoryFolder'

/** True where a server of the app stands behind the page: the page reached one, or one handed the page out and marked it. */
const serverBehind = (): boolean => useRemote.getState().connected || (typeof document !== 'undefined' && pageIsMarked(document, 'server'))

export function factoryFolderCommands(): CommandDef[] {
  return [{ id: FILE_OPEN_FACTORY_FOLDER, title: OPEN_FOLDER_TITLE, group: 'File', hidden: true, enabled: serverBehind, run: () => useUI.getState().openDialog('factoryFolders') }]
}
