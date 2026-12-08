# Infrastructure runbook

Result: `https://trespass.<tailnet>.ts.net` with a trusted certificate, reachable only over Tailscale (me + friends the node is shared with, not the family), with tested backups. It runs next to [Hausmeister](https://github.com/serkonda7/hausmeister) on the same VPS (1 vCPU, 1 GB RAM).

Same model as Hausmeister: no public domain and no public DNS record. The name comes from Tailscale's **MagicDNS** and resolves only on tailnet devices; the certificate is a Let's Encrypt certificate that the Tailscale sidecar obtains for the `*.ts.net` name. Trespass has its **own** sidecar (node `trespass`), Caddy, backups and B2 bucket; only the host and the tailnet are shared.

**Requires** Hausmeister's runbook done on this VPS (§1–6 there: Docker, ufw, swap, MagicDNS + HTTPS certificates, host Tailscale SSH as `hausmeister-host`). Steps that are identical link there. 🧑 = manual step in a web UI.

---

## 1. Tailscale 🧑

MagicDNS and HTTPS certificates are already on (Hausmeister §1.3). The tailnet DNS name is part of the URL and of every passkey; don't rename it.

1. _Access controls_: the tailnet has **one** policy file, `deploy/host/tailscale-policy.hujson` in the Hausmeister repo. Add Trespass there, replace the example logins, paste, save. The tests must pass.
   ```jsonc
   "groups": {
     // ... group:family as before
     "group:urbex": ["you@example.org"], // tailnet members who use Trespass
   },
   "tagOwners": {
     // ... tag:hausmeister as before
     "tag:trespass": ["autogroup:admin"],
   },
   "grants": [
     // ... Hausmeister's grants as before
     // Trespass: HTTPS (+HTTP/3) only, for urbex members and friends the node is shared with.
     // autogroup:shared only reaches nodes actually shared with that person (sharing is per node).
     { "src": ["group:urbex"], "dst": ["tag:trespass"], "ip": ["tcp:443", "udp:443"] },
     { "src": ["autogroup:shared"], "dst": ["tag:trespass"], "ip": ["tcp:443", "udp:443"] },
   ],
   "tests": [
     // ... Hausmeister's tests as before
     { "src": "you@example.org", "accept": ["tag:trespass:443"], "deny": ["tag:trespass:22"] },
     { "src": "parent2@example.org", "deny": ["tag:trespass:443"] }, // family without urbex
   ],
   ```
2. _Settings → Keys → Generate auth key_: **not** reusable, **pre-approved**, tag `tag:trespass`, expiry 1 day. Needed in step 3.
3. _Machines_: if an old node already holds the name `trespass`, delete it, or the sidecar becomes `trespass-1`.

## 2. VPS

1. Over Tailscale SSH (`ssh admin@hausmeister-host`), check the room left next to Hausmeister:
   ```sh
   free -h; cat /proc/swaps; nproc; df -h /opt
   docker stats --no-stream            # Hausmeister's current use
   ```
   - **Swap**: the 2 GB `/swapfile` must be active (Hausmeister's `bootstrap.sh` created it; if not: `sudo bash /opt/hausmeister/deploy/host/ensure-swap.sh`). Without it the image build gets OOM-killed and `docker compose build` looks hung.
   - **Disk**: year-one photos + tiles (world z0–6 plus the regions, measured in §6) + two app images and their build caches. If tight, put `data/uploads` and `data/tiles` on an extra volume.
2. Clone the code:
   ```sh
   sudo install -d -o admin -g admin /opt/trespass
   git clone https://github.com/serkonda7/trespass.git /opt/trespass
   ```

### Memory on a 1 GB host

Both stacks run side by side; Trespass caps every container (`mem_limit` in `deploy/compose.yaml`) so that a photo or tile job pushes its own container into swap rather than starving Hausmeister:

| Service | `mem_limit` | Peaks |
| --- | --- | --- |
| tailscale, caddy, litestream | 96m each | — |
| app | 384m | uploads (up to 110 MB per request) |
| worker | 512m | sharp photo derivatives, `pmtiles extract` |
| restic (nightly, one-shot) | 256m | `check --read-data-subset` |

Builds are the real peak (bun install, vite build). Rules:

- Never build both projects at the same time (`./host/update.sh` here and in `/opt/hausmeister`).
- The Dockerfile already bounds bun's parallel downloads, caches tarballs across builds and runs the production install after the vite build, not in parallel with it.
- 1 vCPU: a full build takes several minutes; the running apps stay up but slow down meanwhile.

## 3. Object storage and stack

1. 🧑 Backblaze B2: a **new private** bucket (e.g. `example-trespass`, encryption on, lifecycle "Keep prior versions … **30** days", as Hausmeister §3.1). Never reuse Hausmeister's bucket.
2. 🧑 _Application Keys_: a read/write key for **this bucket only**. keyID → `S3_ACCESS_KEY_ID`, applicationKey → `S3_SECRET_ACCESS_KEY`.
3. VPS, as admin:
   ```sh
   cd /opt/trespass/deploy
   cp .env.example .env && cp .env.backup.example .env.backup && chmod 600 .env .env.backup
   sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 48)|" .env
   sed -i "s|^RESTIC_PASSWORD=.*|RESTIC_PASSWORD=$(openssl rand -base64 32)|" .env.backup
   nano .env          # DOMAIN=trespass.<tailnet DNS name>, TS_AUTHKEY
   nano .env.backup   # S3_* (leave RESTIC_REPOSITORY and AWS_* as they are)
   mkdir -p data/db data/uploads data/tiles data/cache ts-state && sudo chown -R 1000:1000 data
   docker compose --progress plain build app   # app and worker share this image
   docker compose up -d
   ```
   Store `AUTH_SECRET` and `RESTIC_PASSWORD` in your password manager, separately from Hausmeister's.
4. Remove `TS_AUTHKEY` from `.env` (the identity now lives in `ts-state/`):
   ```sh
   sed -i 's|^TS_AUTHKEY=.*|TS_AUTHKEY=|' .env
   ```
5. First admin: README → First admin (`docker compose logs app | grep bootstrap`).

## 4. Check name and certificate

VPS, in `/opt/trespass/deploy`:

```sh
./check-tailnet.sh
```

It must be all green. It reads the node's MagicDNS name from the sidecar, checks that MagicDNS and HTTPS certificates are on and that `DOMAIN` matches, then fetches `/health` through Caddy with certificate verification. The first request can take up to a minute while Tailscale obtains the certificate; renewal is automatic. If `DOMAIN` was wrong, fix it in `.env` and run `docker compose up -d`. Run Hausmeister's `./check-tailnet.sh` too: both sidecars must be up as two nodes with different 100.x addresses.

On a phone with Tailscale on, `https://trespass.<tailnet>.ts.net` shows the sign-in page with a valid lock. With Tailscale off it must not load (the name doesn't even resolve).

Friends who get the node shared into their own tailnet need MagicDNS on in their tailnet (Android: _Tailscale → Settings → Use Tailscale DNS_ on); the name stays `trespass.<your tailnet>.ts.net`. Certificate names are published in the Certificate Transparency logs, so the name becomes publicly known (not reachable).

## 5. Backups and restore test

VPS, in `/opt/trespass/deploy`:

```sh
sudo host/install-timers.sh               # nightly restic 04:15, restore test on the 2nd
sudo systemctl start trespass-backup      # first run creates the restic repo
./restore-test.sh                         # must end with "RESTORE TEST OK"
systemctl list-timers 'hausmeister-*' 'trespass-*'
```

The timers are staggered against Hausmeister's (03:30 / the 1st) so the two backup and restore runs never share the 1 GB.

Store `.env`, `.env.backup` and a copy of `ts-state/` in your password manager or an encrypted backup. `ts-state/` holds the node identity and with it the name: if it is lost, the sidecar must be re-added with a new auth key and the old node deleted first (step 1.3), or the URL changes and every passkey with it.

**B2 free tier**: the Class C cap (2,500/day) is per account, and both stacks' Litestream count against it. `deploy/litestream.yml` uses Hausmeister's wide intervals (sync 15m, compaction 5m/1h/24h, L0 checks hourly). After a day, check _Caps & Alerts → Class C → Today_; if the two together come near 2,500, raise `sync-interval` (e.g. `30m`) in one or both.

## 6. Smoke tests (once)

### Runtime checks

In the production image:

```sh
docker compose exec app bun -e '<checks>'
```

| Check | Expected |
| --- | --- |
| SQLite version ≥ 3.45, FTS5 `trigram remove_diacritics` works | required |
| R\*Tree module available | nice to have |
| `sharp` loads; HEIC decode | HEIC: note yes or no |
| `exifr` reads GPS from a sample JPEG | required |
| `pmtiles` CLI present in the worker image | required |
| Offline time-zone lookup for (35.68, 139.69) → `Asia/Tokyo` | required |

### Tiles

1. Note the newest Protomaps daily build date.
2. Worker container: extract **world z0–6**, note the size and `docker stats` of the worker meanwhile.
3. Extract **two 20 × 20 km boxes at z7–15** (urban, rural). Sizes set the default `tile_budget_mb`.
4. Load all three into `data/tiles/tiles.sqlite`.
5. The map renders `/tiles/{z}/{x}/{y}.mvt` with self-hosted glyphs and sprites. Dev tools: **no third-party requests**.

### Isolation

1. Share node `trespass` with one friend (_Machines → trespass → Share_).
2. Friend: `trespass.<tailnet>.ts.net` loads, `hausmeister.<tailnet>.ts.net` **does not**.
3. Family (`group:family`, not in `group:urbex`): Hausmeister loads, Trespass **does not**.
4. Outside: `nmap -Pn <VPS public IP>` shows nothing open.
5. Record the share list; review quarterly.

---

## 7. Updates

`/opt/trespass` is a git checkout: the dev machine pushes, the VPS pulls. On the VPS, in `/opt/trespass/deploy`:

```sh
./host/update.sh
```

It refuses a dirty tree, pulls the current branch fast-forward only, rebuilds the app image (app and worker), recreates the stack and ends with `./check-tailnet.sh`. Migrations run at startup and write `data/db/app.sqlite.pre-migrate-<time>.bak` first (README → Roll back). It warns when no swap is active. Don't run it while Hausmeister's `update.sh` is building.

**Roll back**: README → Roll back.

If the directory was filled with rsync rather than cloned, convert it once. Ignored files (`.env`, `.env.backup`, `data/`, `ts-state/`) stay in place:

```sh
cd /opt/trespass
git init -b main
git remote add origin https://github.com/serkonda7/trespass.git
git fetch --depth=1 origin main
git reset --hard FETCH_HEAD
git branch -u origin/main
git clean -nd        # review; then `git clean -fd` drops files the copy left behind
```

---

## Done when

- [ ] `./check-tailnet.sh` is all green here, and Hausmeister's is still green
- [ ] `https://trespass.<tailnet>.ts.net` shows the sign-in page and, after login, the map with a trusted certificate, from tailnet devices only
- [ ] The isolation test (§6) passes in all directions
- [ ] The runtime checks (§6) are recorded; tile sizes are measured and `tile_budget_mb` is decided
- [ ] `docker compose logs litestream` replicates to the **new** bucket without errors
- [ ] `./restore-test.sh` passes; `systemctl list-timers 'hausmeister-*' 'trespass-*'` lists all four timers
- [ ] `free -h` after a day of use: both stacks idle with swap mostly unused
- [ ] Secrets are in the password manager, separately from Hausmeister's
