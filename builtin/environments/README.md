# Environments

Where software and agents run: the environments from dev to production, and the computers that agents work on.

**When to use it.** When you want to show where a change runs on its way to its users, or which computer an agent works on. For a sandbox, see Tools.

**How the shapes go together.** A change goes from the dev environment through preview and staging to production. A warm pool is a zone that holds cloud
computers started ahead of need. A checkpoint is a saved image of a computer, to resume or roll back from.

- Pack `environments`: 8 shapes, all in the category Environments (`superglass catalogue --group Environments`). `--group` lists a whole category, from every
  pack.
- In the simple UI: the button "Shape…", under Environments.
- In the advanced UI: the Library, under Environments.
- From a terminal: `superglass catalogue --pack environments` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept dev-environment`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"dev-environment"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "environments"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Azure services](../azure/README.md), [Google Cloud services](../gcp/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Checkpoint and Warm pool has the same outline: box.

- **Dev environment** (`dev-environment`): Where changes are built and tried first.
  - Label: Dev. Also found by: development local.
- **Preview environment** (`preview-environment`): A short-lived environment for one change.
  - Label: Preview. Also found by: ephemeral review.
- **Staging** (`staging`): A rehearsal copy of production.
  - Also found by: preprod uat.
- **Production** (`production`): The live system your users rely on.
  - Also found by: prod live.
- **Cloud computer** (`computer`): A machine an agent works on. There are only so many.
  - Also found by: vm instance devbox.
- **Checkpoint** (`checkpoint`): A saved machine image, to clone, suspend, resume, fork or roll back from.
  - Outline: cylinder. Also found by: snapshot restore.
- **Warm pool** (`warm-pool`): Computers started ahead of demand.
  - Outline: zone, which holds other shapes. Also found by: prewarmed standby.
- **Local computer** (`local-computer`): A person's own machine that an agent may use. It works only while it is on.
  - Also found by: laptop desktop.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
