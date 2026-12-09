# SyncBridge Node.js SDK

The libraries and tools to build, test and publish **SyncBridge modules**:
npm packages of components and apps that SyncBridge runs as workers, each
a Node.js process of its own, managed from SyncBridge Console.

[![NPM Version][npm-image]][npm-url]
[![NPM Downloads][downloads-image]][downloads-url]
[![CI Tests][ci-test-image]][ci-test-url]
[![Test Coverage][coveralls-image]][coveralls-url]

| Package | What it is |
| --- | --- |
| [`@syncbridge/common`](packages/common) | What a module is written against: `@App`, `@Component`, variables, log channels, `AppBase`, `ComponentBase` |
| [`@syncbridge/syncbuild`](packages/syncbuild) | `spm`: creates, builds, checks, packs, verifies and publishes a module |
| [`@syncbridge/testing`](packages/testing) | Tests a module's apps and components without SyncBridge, with any test runner |
| [`@syncbridge/runtime`](packages/runtime) | How SyncBridge installs a module and runs its apps in workers - the engine's own code, and `spm verify`'s |
| [`@syncbridge/plugin-api`](packages/plugin-api) | The API SyncBridge plugins (log targets and more) are written against |
| [`@syncbridge/pnpm-config`](packages/pnpm-config) | pnpm's config dependency for module repositories: SyncBridge's modules from the npm mirror |

## Getting started

```bash
npx @syncbridge/syncbuild init @acme/my-module
```

The modules SyncBridge ships are open source too, and the best examples:
[syncbridge-io/public-modules](https://github.com/syncbridge-io/public-modules).

## Development

```bash
pnpm install
pnpm run build   # rman build: every package into its build/
pnpm test        # type check, then mocha
pnpm run lint
```

Packages publish from their `build/` directory, never from the source tree.

## Releases

Versions come from [Conventional Commits](https://www.conventionalcommits.org)
on `main`: `fix:` a patch, `feat:` a minor, a breaking change a major.
`.github/workflows/release.yml` versions, publishes to npm by Trusted
Publishing - each version with its provenance - and makes the GitHub
Release.

## License

[MIT](LICENSE)

[npm-image]: https://img.shields.io/npm/v/@syncbridge/common.svg
[npm-url]: https://npmjs.org/package/@syncbridge/common
[downloads-image]: https://img.shields.io/npm/dm/@syncbridge/common.svg
[downloads-url]: https://npmjs.org/package/@syncbridge/common
[ci-test-image]: https://github.com/syncbridge-io/node-sdk/actions/workflows/test.yml/badge.svg
[ci-test-url]: https://github.com/syncbridge-io/node-sdk/actions/workflows/test.yml
[coveralls-image]: https://img.shields.io/coveralls/syncbridge-io/node-sdk/main.svg
[coveralls-url]: https://coveralls.io/r/syncbridge-io/node-sdk
