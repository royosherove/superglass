# Environments

Where software and agents run: the environments from dev to production, and the computers that agents work on.

**When to use it.** When you want to show where a change runs on its way to its users, or which computer an agent works on. For a sandbox, see Tools.

**How the shapes go together.** A change goes from the dev environment through preview and staging to production. A warm pool is a zone that holds cloud
computers started ahead of need. A checkpoint is a saved image of a computer, to resume or roll back from.

- Pack `environments`: 8 shapes, all in the category Environments (`superglass catalogue --group Environments`).
- In the app: the Library, under Environments.
- From a terminal: `superglass catalogue --pack environments` prints this page.
- By id: `superglass add-shape <diagram> --concept dev-environment`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "dev-environment" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Google Cloud services](../gcp/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Checkpoint and Warm pool has the same outline: box.

- **Dev environment** (`dev-environment`): Where changes are built and tried first.
  - Label: Dev. Also found in the app by: development local.
- **Preview environment** (`preview-environment`): A short-lived environment for one change.
  - Label: Preview. Also found in the app by: ephemeral review.
- **Staging** (`staging`): A rehearsal copy of production.
  - Also found in the app by: preprod uat.
- **Production** (`production`): The live system your users rely on.
  - Also found in the app by: prod live.
- **Cloud computer** (`computer`): A machine an agent works on. There are only so many.
  - Also found in the app by: vm instance devbox.
- **Checkpoint** (`checkpoint`): A saved machine image, to clone, suspend, resume, fork or roll back from.
  - Outline: cylinder. Also found in the app by: snapshot restore.
- **Warm pool** (`warm-pool`): Computers started ahead of demand.
  - Outline: zone, which holds other shapes. Also found in the app by: prewarmed standby.
- **Local computer** (`local-computer`): A person's own machine that an agent may use. It works only while it is on.
  - Also found in the app by: laptop desktop.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
