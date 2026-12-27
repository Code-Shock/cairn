# Upgrade from hosted Cairn 0.1.1

The local CLI runs the dashboard on your computer without a Cairn account. Your flows live in `.graphs/`. Run history and artifacts stay in `.graphs/.local/`. Installing the CLI leaves your hosted project unchanged.

## 1. Protect the original

Use a separate copy of your app. Back up the entire `.graphs/` directory, package manifest and lockfile, including untracked files. Keep the original workspace and hosted access until you verify the copy. Add `.graphs/.local/` to the copy's `.gitignore`. Keep private exports outside the repository.

## 2. Install the reviewed candidate

Use Node.js 22.13 or newer. Download the approved CLI archive and SHA256SUMS into a private directory. Compare the first command's output with the CLI entry in the approved checksums. Stop if they differ. Run these commands from your app copy, replacing the example path.

```bash
shasum -a 256 /path/to/cairn-cli-0.2.0-rc.1.tgz
npm install --save-dev /path/to/cairn-cli-0.2.0-rc.1.tgz
npx playwright install chromium
npx cairn --version
```

Expect `0.2.0-rc.1`. Use the project-local command to avoid a global copy of 0.1.1. Provision Chromium while online. Keep the temporary archive dependency out of shared commits.

## 3. Choose your starting point

**Already have YAML flows?** Keep your existing files. Check each flow's environment URLs and actions before running. If `.graphs/.config.yaml` is missing, run `npx cairn init --dev-url http://localhost:3000` with your app's local URL. Avoid overwriting existing configuration. YAML alone carries no hosted history.

**Need hosted runs or artifacts?** Ask the project owner for a verified Cairn project export. If you have only a hosted login, contact support@codeshock.dev for help obtaining an authorized snapshot. Keep the hosted project available. The CLI cannot download it directly or read a raw Firestore backup.

An owner with a compatible offline Cairn JSON snapshot can filter one project using the command below. Replace the example IDs and paths. The snapshot must include team membership, projects, flows and runs. Choose a new output filename.

```bash
npx cairn export ../private/snapshot.json ../private/project.json --owner user1 --team team1 --project project1
```

If you already received the project export, skip that command. Restore into a clean app copy, then compare the reported flow, run and artifact counts with the original.

```bash
npx cairn restore ../private/project.json
```

On a checksum error, request a fresh export. On a name or history collision, retry in a fresh copy. Keep snapshots and artifacts private even after filtering. Configure AI providers separately in the dashboard if needed. Team permissions, billing and provider keys do not transfer.

## 4. Verify and roll back

Start your local app. Replace `home` with a saved flow name. Confirm the flow points to your local app before running it.

```bash
npx cairn validate
npx cairn run home
npx cairn history
npx cairn dashboard
```

Inspect the steps and any restored artifacts. Stop the dashboard with Control-C and reopen it to confirm the history persists. If anything is missing, stop the local dashboard, retain the copy for diagnosis and return to the original workspace with its pinned 0.1.1 installation. Local edits do not sync back to the hosted project.
