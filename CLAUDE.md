# Frontend conventions

## Knowledge base articles (Batch 3 item 3, 17 Dec 2026)

**Standing rule:** any prompt that adds or renames a page must also add or update its article in both JSON copies:

1. `apps/kb/seed/kb_articles.json` in the backend repo (`prashant00026/meta3.0`)
2. `scripts/kb_articles.snapshot.json` in this repo (used by `npm run verify:kb`)

After every backend deploy that touches the seed, run:
```
python manage.py kb_seed --dry-run
```
If it shows no changes, the seed is in sync. If it shows changes, re-run without `--dry-run`.

`npm run verify:kb` checks:
- all `related` slugs exist
- all article paths match a route in `App.jsx`
- all sidebar row paths are covered by at least one article

This script runs as part of `npm run verify` (the full verify chain).
