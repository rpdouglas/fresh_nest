# 0048. Keep developing here until Fresh Nest is ready; re-clone into it later

- Date: 2026-11-27
- Decided by: Owner
- Status: In force (changes [0047](0047-merged-into-fresh-nest.md): the freeze is paused)

## Decision

1. **This repository is not frozen.** Changes of every kind, features included, continue to be made and merged here, under the same rules as before (one pull request per change, checks, docs in the same pull request).
2. **The move to `rpdouglas/fresh_nest` still goes ahead, by re-cloning.** When `fresh_nest` is ready, this repository is cloned into it again from the `live` tag, so changes made here in the meantime are carried over and none are lost. Nothing is built twice.
3. **The rest of 0047 stands**: the destination (`ops.freshnestco.ca`), the one sales pipeline, the sunset after the pay gate. The read-only switch (`OPS_READ_ONLY`) stays off until the cutover is scheduled, and its steps are in `operations.md`.

## Why

`fresh_nest` is not ready to take FNC Landing yet. Freezing this repo would stop fixes to the site people use every day for no benefit, since it will be re-cloned anyway.

## What it means for a change made here

Nothing special: it is a normal change here. The `live` tag is what is cloned, so a change reaches `fresh_nest` only once it is merged and the tag is moved by a deploy.
