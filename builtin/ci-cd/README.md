# CI/CD

A change's road from build to release: pipelines, the systems that run them, their steps, a registry and monitoring.

**When to use it.** When you follow a change from a commit to its users: what builds and checks it, how it is rolled out and how a bad release is undone. The
tests are in Tests.

**How the shapes go together.** A CI/CD system, general or named, runs the pipelines. A CI pipeline runs build, lint and security scan, then package puts the
result in the artifact registry. A deploy pipeline goes on to deploy and release. Rollback undoes a bad release.

- Pack `ci-cd`: 20 shapes, all in the category CI/CD (`superglass catalogue --group CI/CD`).
- In the app: the Library, under CI/CD.
- From a terminal: `superglass catalogue --pack ci-cd` prints this page.
- By id: `superglass add-shape <diagram> --concept cicd-system`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "cicd-system" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **CI/CD system** (`cicd-system`): Whatever runs your pipelines.
  - Outline: rounded box. Label: CI/CD. Ends as passed or failed when a diagram runs. Also found in the app by: pipeline.
- **GitHub Actions** (`github-actions`): Pipelines on GitHub Actions.
  - Outline: rounded box. Ends as passed or failed when a diagram runs. Also found in the app by: gha workflow.
- **GitLab CI** (`gitlab-ci`): Pipelines on GitLab CI/CD.
  - Outline: rounded box. Ends as passed or failed when a diagram runs.
- **Jenkins** (`jenkins`): Pipelines on Jenkins.
  - Outline: rounded box. Ends as passed or failed when a diagram runs.
- **Azure Pipelines** (`azure-pipelines`): Pipelines on Azure DevOps.
  - Outline: rounded box. Ends as passed or failed when a diagram runs.
- **AWS CodePipeline** (`codepipeline`): Pipelines on AWS CodePipeline and CodeBuild.
  - Outline: rounded box. Ends as passed or failed when a diagram runs. Also found in the app by: codebuild.
- **CI pipeline** (`ci-pipeline`): Builds, tests and checks every change.
  - Outline: rounded box. Ends as passed or failed when a diagram runs.
- **Deploy pipeline** (`cd-pipeline`): Takes a passing build through the environments to production.
  - Outline: rounded box. Also found in the app by: delivery release.
- **Build** (`build`): Compile and bundle the change.
  - Outline: rounded box. Also found in the app by: compile.
- **Lint** (`lint`): Style and static checks.
  - Outline: rounded box. Also found in the app by: eslint format.
- **Security scan** (`security-scan`): Dependency, secret and code scanning.
  - Outline: rounded box. Also found in the app by: sast dast.
- **Package** (`package`): Turn the build into an image or a release bundle.
  - Outline: rounded box. Also found in the app by: docker image container.
- **Artifact registry** (`artifact-registry`): Where images and packages are stored.
  - Outline: cylinder. Label: Registry. Also found in the app by: ecr docker npm.
- **Deploy** (`deploy`): Roll the change out to an environment.
  - Outline: rounded box. Also found in the app by: rollout ship.
- **Octopus Deploy** (`octopus-deploy`): Rolls a release out to its environments with Octopus Deploy.
  - Outline: rounded box.
- **Release** (`release`): The change is live for users.
  - Outline: parallelogram. Also found in the app by: launch ship.
- **Rollback** (`rollback`): Undo a bad release.
  - Outline: rounded box. Also found in the app by: revert.
- **Feature flag** (`feature-flag`): Turn a change on for some users without redeploying.
  - Outline: rounded box. Also found in the app by: toggle experiment.
- **Monitoring** (`monitoring`): Metrics, logs and alarms watching what runs.
  - Outline: box. Also found in the app by: observability dashboards alerts.
- **Datadog** (`datadog`): Metrics, logs and alarms on Datadog.
  - Outline: box.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
