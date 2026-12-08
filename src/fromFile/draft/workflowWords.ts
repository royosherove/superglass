/**
 * THE ONE TABLE of which concept of the catalogue is which word of a CI workflow (GitHub Actions' `on:`). The
 * words are fixed by the form, so a shape made by this table is sure and not judged. Whoever writes a workflow
 * file from a drawing reads the same table the other way.
 */
export const WORKFLOW_STARTS: Readonly<Record<string, string>> = {
  push: 'code-push',
  pull_request: 'pr-event',
  schedule: 'schedule',
  workflow_dispatch: 'manual-run',
  repository_dispatch: 'webhook',
}
