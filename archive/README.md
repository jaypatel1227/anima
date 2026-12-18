# Archive — not used by the app

These files are historical one-off helpers kept for reference only. They are
not imported by the app, built, typechecked, or deployed.

- `importData.ts` — former `convex/importData.ts`: internal mutations for the
  one-off Strong workout / SWT weigh-in history import. The unused
  `sessionByExternalId` query was removed before archiving.
- `import-history.mjs` — former `scripts/import-history.mjs`: CLI wrapper that
  parsed the Strong/SWT exports and called `importData:importBatch`. It will not
  run as-is because those Convex functions are no longer deployed.
- `exerciseLog-backfill.ts` — former `backfill` / `backfillStats` internal
  mutations from `convex/exerciseLog.ts` used to rebuild the derived
  `exerciseLog`, `exerciseNames`, and `sessionStats` tables.

The optional import-related fields in `convex/schema.ts` (`weights.source`,
`workouts.source`, `workouts.externalId`, `workouts.startedAt`,
`workouts.durationSec`, `sessionStats.durationSec`, and set `tag`) are kept so
existing database rows and the code above still make sense; the active app
never writes them. Remove them only after a data migration on a deployed
database.
