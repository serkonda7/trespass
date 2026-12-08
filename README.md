# Trespass

Private log of abandoned places: map, journal, photos, history and trip
planning.

## Status

- **MVP**: passkey login, invites, roles, groups; locations with
  grants; self-hosted map tiles; visits and journal; photos; search; ZIP export.
- **v1.1**: history with archive.org sources, comments, equipment and packing
  templates, trips with route preview.
- **v1.3** (research inbox) was removed for now.
- **Next**: deploy next to Hausmeister ([docs/infra-runbook.md](docs/infra-runbook.md)), then v1.2.

## Infra

Same as [Hausmeister](https://github.com/serkonda7/hausmeister): Bun + TanStack
Start, SQLite, Better Auth, Tailscale sidecar + Caddy with the Tailscale HTTPS
certificate at `https://trespass.<tailnet>.ts.net` (MagicDNS, no public domain),
Litestream + restic to B2. Separate stack, tailnet node and bucket on the same
1 vCPU / 1 GB VPS. Setup: [docs/infra-runbook.md](docs/infra-runbook.md).

## Build

```sh
bun install && bun run lint:ci && bun run typecheck && bun run build
```

Layout and conventions: [AGENTS.md](AGENTS.md).


## Update

```sh
cd /opt/trespass/deploy
./host/update.sh
```

Pulls (fast-forward only, refuses a dirty tree), rebuilds the image, recreates the stack, runs `./check-tailnet.sh`. Before migrating, the app saves `data/db/app.sqlite.pre-migrate-<time>.bak` (newest three kept, not replicated by Litestream).

The host has 1 GB and a 2 GB swapfile (`sudo bash host/ensure-swap.sh`); without swap the build gets OOM-killed and looks hung. Never update Trespass and Hausmeister at the same time.


## Server operations

Run in `/opt/trespass/deploy`.


### Roll back

```sh
docker compose stop app worker
cp data/db/app.sqlite.pre-migrate-<time>.bak data/db/app.sqlite
rm -f data/db/app.sqlite-wal data/db/app.sqlite-shm
git checkout <old-sha>
./host/update.sh --skip-pull
```

Afterwards `git switch main` before the next update.


### Locked out

```sh
docker compose exec app bun run create-admin-invite --force   # also: --role member|guest, --hours N
```

Open the link, sign in, reset the old account under **Verwaltung → Benutzer**.


## First admin

No sign-up; accounts come only from invites.

1. Production: set the session secret and keep it in your password manager (changing it signs everyone out).
   ```sh
   sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 48)|" deploy/.env
   ```
2. Start the app. With no users, it logs a one-time admin invite (24 h, new on each restart):
   ```sh
   docker compose logs app | grep bootstrap
   ```
   Or: `bun run create-admin-invite` (local) / `docker compose exec app bun run create-admin-invite` (server).
3. Open the link, create the account. Invite others under **Verwaltung → Einladungen**.
