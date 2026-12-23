import { Suspense } from 'react'
import { useUI } from '../../store/uiStore'
import { fetchedBody } from '../kit'

const { Body } = fetchedBody(() => import('./FactoryFoldersBody'))

/**
 * The window of "Open a factory folder". Mounted only while it is open, so every opening asks the server anew,
 * and its body is a chunk of its own that comes at the command's first run.
 */
export function FactoryFoldersDialog() {
  const open = useUI((s) => s.dialog === 'factoryFolders')
  return open ? (
    <Suspense fallback={null}>
      <Body />
    </Suspense>
  ) : null
}
