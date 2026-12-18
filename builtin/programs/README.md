# Files and programs

The programs of one computer as shapes, from a script to a process and a timer, with the files they read and write.

**When to use it.** When a drawing shows what runs on one machine and which files it reads and writes. For services across machines, see Architecture; for
devices, Network.

**How the shapes go together.** A Timer or a System service starts a Script. A Script runs CLI tools, each a Process while it runs. A Process reads a Config
file and Environment variables, works on Data files and writes a Log file. A person types in a Terminal session.

- Pack `programs`: 10 shapes, all in the category Architecture (`superglass catalogue --group Architecture`).
- In the app: the Library, under Files and programs.
- From a terminal: `superglass catalogue --pack programs` prints this page.
- By id: `superglass add-shape <diagram> --concept programs-script`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "programs-script" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md),
  [Data platforms](../data-platforms/README.md), [Google Cloud services](../gcp/README.md), [Network](../network/README.md),
  [Open Factory Spec](../open-factory/README.md), [Threat modelling](../threat/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Script** (`programs-script`): Commands that run one after another, from a file or as typed.
  - Outline: rounded box. Also found in the app by: bash zsh.
- **System service** (`programs-system-service`): A program that the system starts and keeps running in the background.
  - Outline: hexagon. Also found in the app by: daemon systemd.
- **Config file** (`programs-config-file`): Settings that a program reads when it starts.
  - Outline: sticky note. Takes no part when a diagram runs. Also found in the app by: yaml toml.
- **Data file** (`programs-data-file`): A file of records that programs read and write.
  - Outline: sticky note. Takes no part when a diagram runs. Also found in the app by: csv.
- **Log file** (`programs-log-file`): Lines that a program writes as things happen, to be read later.
  - Outline: sticky note. Takes no part when a diagram runs.
- **Terminal session** (`programs-terminal-session`): An open terminal where commands are typed and their output is read.
  - Outline: box. Also found in the app by: tmux.
- **CLI tool** (`programs-cli-tool`): A program that is run by typing its name and options.
  - Outline: rounded box.
- **Process** (`programs-process`): One program while it is running.
  - Outline: box. Also found in the app by: pid.
- **Timer** (`programs-timer`): Starts a program when a set time has passed, once or again and again.
  - Outline: ellipse.
- **Environment variable** (`programs-environment-variable`): A named value that a program reads from where it runs.
  - Outline: box. Takes no part when a diagram runs. Also found in the app by: env.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
