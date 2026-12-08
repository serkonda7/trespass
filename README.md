# Trespass

Private log of abandoned places: map, journal, photos, history and trip
planning. Design: [DESIGN.md](DESIGN.md).

## Status

- **MVP** (DESIGN §12): passkey login, invites, roles, groups; locations with
  grants; self-hosted map tiles; visits and journal; photos; search; ZIP export.
- **v1.1**: history with archive.org sources, comments, equipment and packing
  templates, trips with route preview.
- **v1.3** (research inbox) was removed for now.
- **Next**: Phase 0 on the VPS ([docs/infra-runbook.md](docs/infra-runbook.md)), then v1.2.

## Infra

Same as [Hausmeister](https://github.com/serkonda7/hausmeister): Bun + TanStack
Start, SQLite, Better Auth, Tailscale sidecar + Caddy DNS-01 via deSEC,
Litestream + restic to B2. Separate stack, subdomain and tailnet node on the
same VPS.

## Build

```sh
bun install && bun run check && bun run build
```

Layout and conventions: [AGENTS.md](AGENTS.md).
