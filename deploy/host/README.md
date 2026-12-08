# Host setup

Trespass shares the VPS with [Hausmeister](https://github.com/serkonda7/hausmeister)
(1 vCPU, 1 GB RAM, 2 GB swap).

- **No `bootstrap.sh`**: Hausmeister's runbook already set up the host (Docker,
  ufw, unattended-upgrades, swap, host Tailscale SSH as `hausmeister-host`).
- **No `tailscale-policy.hujson`**: the tailnet has one policy file, in the
  Hausmeister repo. Add the `tag:trespass` owner, grants and tests there
  (docs/infra-runbook.md §1).
- `ensure-swap.sh` is the same idempotent script as Hausmeister's; it only
  matters if the host somehow lost its swapfile.
- `update.sh`: one-command upgrade (docs/infra-runbook.md §7). Never run it at
  the same time as Hausmeister's: two image builds don't fit in 1 GB + swap.
- `install-timers.sh`: `trespass-*` units, staggered against Hausmeister's
  (backup 04:15 vs. 03:30, restore test on the 2nd vs. the 1st).
- Share only the `trespass` node with urbex friends, never `hausmeister`.
