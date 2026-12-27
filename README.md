# Cairn

This repository contains generated source snapshots. Code Shock maintains Cairn in one development repository. See [Contributing](CONTRIBUTING.md) to send feedback or patches.

Using 0.1.1? [Upgrade from hosted Cairn](docs/upgrade.md).

## Build from source

Use Node 22.13+ and pnpm 10.34.4. Extract the source archive to an empty
directory and run these commands from its root.

```sh
pnpm install --frozen-lockfile
pnpm --filter @cairntools/cli test
cd cli
node scripts/build-bundle.mjs
node scripts/check-notices.mjs
pnpm pack
```

In an empty app directory run `npm install -D /path/to/cairntools-cli-0.2.0.tgz` using the archive you built. Continue from the Chromium installation step in [the CLI guide](cli/README.md). See [the quickstart](docs/quickstart.md)
for a complete flow and [the reference](docs/cli-reference.md) for options.
The CLI and dashboard are built together. No external repository or hosted
Cairn service is required. Internet access is required to provision dependencies
and browsers. See [contribution instructions](CONTRIBUTING.md) for patches.

Code Shock modified the original runner entry point for this distribution
to exclude the legacy hosted reporter. Manifests contain only local product
build inputs. The package includes the third-party attribution inventory.
