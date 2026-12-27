# CI/CD

A change's road from build to release: pipelines, the systems that run them, their steps, a registry and monitoring.

**When to use it.** When you follow a change from a commit to its users: what builds and checks it, how it is rolled out and how a bad release is undone. The
tests are in Tests.

**How the shapes go together.** A CI/CD system, general or named, runs the pipelines. A CI pipeline runs build, lint and security scan, then package puts the
result in the artifact registry. A deploy pipeline goes on to deploy and release. Rollback undoes a bad release.

- Pack `ci-cd`: 20 shapes, all in the category CI/CD (`superglass catalogue --group CI/CD`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under CI/CD.
- In the advanced UI: the Library, under CI/CD.
- From a terminal: `superglass catalogue --pack ci-cd` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept cicd-system`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"cicd-system"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "ci-cd"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- Packs with shapes of the same category: [Azure services](../azure/README.md), [Google Cloud services](../gcp/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **CI/CD system** (`cicd-system`): Whatever runs your pipelines.
  - Outline: rounded box. Label: CI/CD. Ends as passed or failed when a diagram runs. Also found by: pipeline.
- **GitHub Actions** (`github-actions`): Pipelines on GitHub Actions.
  - Outline: rounded box. Ends as passed or failed when a diagram runs. Also found by: gha workflow.
- **GitLab CI** (`gitlab-ci`): Pipelines on GitLab CI/CD.
  - Outline: rounded box. Ends as passed or failed when a diagram runs.
- **Jenkins** (`jenkins`): Pipelines on Jenkins.
  - Outline: rounded box. Ends as passed or failed when a diagram runs.
- **Azure Pipelines** (`azure-pipelines`): Pipelines on Azure DevOps.
  - Outline: rounded box. Ends as passed or failed when a diagram runs.
- **AWS CodePipeline** (`codepipeline`): Pipelines on AWS CodePipeline and CodeBuild.
  - Outline: rounded box. Ends as passed or failed when a diagram runs. Also found by: codebuild.
- **CI pipeline** (`ci-pipeline`): Builds, tests and checks every change.
  - Outline: rounded box. Ends as passed or failed when a diagram runs.
- **Deploy pipeline** (`cd-pipeline`): Takes a passing build through the environments to production.
  - Outline: rounded box. Also found by: delivery release.
- **Build** (`build`): Compile and bundle the change.
  - Outline: rounded box. Also found by: compile.
- **Lint** (`lint`): Style and static checks.
  - Outline: rounded box. Also found by: eslint format.
- **Security scan** (`security-scan`): Dependency, secret and code scanning.
  - Outline: rounded box. Also found by: sast dast.
- **Package** (`package`): Turn the build into an image or a release bundle.
  - Outline: rounded box. Also found by: docker image container.
- **Artifact registry** (`artifact-registry`): Where images and packages are stored.
  - Outline: cylinder. Label: Registry. Also found by: ecr docker npm.
- **Deploy** (`deploy`): Roll the change out to an environment.
  - Outline: rounded box. Also found by: rollout ship.
- **Octopus Deploy** (`octopus-deploy`): Rolls a release out to its environments with Octopus Deploy.
  - Outline: rounded box.
- **Release** (`release`): The change is live for users.
  - Outline: parallelogram. Also found by: launch ship.
- **Rollback** (`rollback`): Undo a bad release.
  - Outline: rounded box. Also found by: revert.
- **Feature flag** (`feature-flag`): Turn a change on for some users without redeploying.
  - Outline: rounded box. Also found by: toggle experiment.
- **Monitoring** (`monitoring`): Metrics, logs and alarms watching what runs.
  - Outline: box. Also found by: observability dashboards alerts.
- **Datadog** (`datadog`): Metrics, logs and alarms on Datadog.
  - Outline: box.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
