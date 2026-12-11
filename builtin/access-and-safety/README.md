# Access and safety

What keeps agents in bounds: access rules, secrets, the way out to the network, an audit log, a budget, a kill switch.

- Pack `access-and-safety`: 7 shapes, all in the category Access and safety (`superglass catalogue --group "Access and safety"`).
- In the app: the Library, under Access and safety.
- By id: `superglass add-shape <diagram> --concept access-policy`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "access-policy" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Access policy** (`access-policy`): Who, or which agent, may read or write which folders and call which tools.
  - Outline: hexagon. Ends as allowed or denied when a diagram runs. Also found in the app by: permissions iam acl rbac authz rules.
- **Secrets** (`secret`): Keys and passwords kept as files in the tree.
  - Outline: sticky note. Also found in the app by: credentials tokens env.
- **Credential vault** (`credential-vault`): Holds secrets outside the sandbox and adds them to outgoing calls.
  - Outline: cylinder. Also found in the app by: kms.
- **Egress gateway** (`egress-gateway`): The only way out of a sandbox to the network: everything is refused unless allowed.
  - Outline: hexagon. Ends as allowed or denied when a diagram runs. Also found in the app by: firewall allowlist outbound.
- **Audit log** (`audit-log`): The record of who did what, and on whose authority.
  - Outline: box. Also found in the app by: trail history compliance.
- **Budget** (`budget`): A limit on what everything in its zone may spend.
  - Outline: box. Also found in the app by: cost tokens money.
- **Kill switch** (`kill-switch`): A way for a person to stop an agent, a branch or the whole line at once.
  - Outline: hexagon. Also found in the app by: halt abort emergency pause off.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
