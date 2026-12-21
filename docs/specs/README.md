# Specs

- `architecture/` — System overview, data model, tech stack, API rules
- `features/` — One feature spec per domain
- `domain-specs.md` — Declarative domain specs: format, invariants, harness and gate
- `openapi.yaml` — The API contract (curated)

## Domain specs

Pure domain rules under `src/backend/app/domain/` are covered by executable YAML specs
in `src/backend/specs/domain/` (cases + invariants) and enforced by
`src/backend/scripts/spec_gate.py`. See [`domain-specs.md`](domain-specs.md) for the
schema, examples, invariant catalog and how to run the harness/gate. These are
separate from the product-level `features/*.spec.yaml` files.

## Two OpenAPI files, two jobs

| File | What it is | Committed | Used by |
|------|------------|-----------|---------|
| `openapi.yaml` | **Curated** contract. Hand-maintained 3.0.3 spec with stable `operationId`s. | yes | humans, `test_openapi_contract.py` |
| `openapi.generated.yaml` | **Raw** export: everything FastAPI infers from the code, 3.1.0, ~179 paths. | no (gitignored) | nobody — a diagnostic |

The curated file is the source of truth for the API contract. It is a curated subset:
it documents the endpoints the frontend consumes, with hand-chosen `operationId`s and
response shapes that stay stable while the backend evolves. The frontend's hand-written
API layer (`src/frontend/src/api/client.ts`) is written against it; there is no codegen
step (#534). `export_openapi.py` cannot produce the curated file and must never overwrite
it — the script refuses to write to it without `--force`.

The code and `features/*.spec.yaml` are the truth for behavior. Where the
curated file and the code disagree, the code wins and the curated file is wrong.

## Regenerating the raw export

From the repo root:

```bash
python src/backend/scripts/export_openapi.py
```

From the dev container (`docs/specs` is mounted at `/app/docs/specs`, see
`podman-compose.yml`):

```bash
podman exec -u root creditcardanalyzer_backend_dev_1 \
  /app/docker-entrypoint.sh python /app/scripts/export_openapi.py
```

That mount is what gives the script its default destination in the container:
it looks for the nearest ancestor holding `docs/specs`, which is the mounted
directory. Two wrinkles in that command, both real:

- Go through `docker-entrypoint.sh`. A bare `podman exec` runs without the
  secrets it loads from `/run/secrets`, and importing the app then fails on the
  missing `SECRET_KEY`.
- Run as root. `podman-compose.yml` runs the app as uid 1000, which under
  rootless podman is an unmapped id that cannot write to the bind mounts; root
  is the host user, so the file lands owned by you.

Outside a checkout, or with no `docs/specs` reachable, pass `--output`.

## Known drift

The raw export and the curated file are not the same thing and are not kept in
lockstep on purpose. As of 2026-10-24 the raw export is 3.1.0 with 181 paths
and 87 schemas, while the curated file is 3.0.3 with 88 paths and 51 schemas.
Only the `analysis` section has been aligned
against the real routes (`POST /analysis/stream`, `GET /analysis/history`,
`DELETE /analysis/history/{hist_id}`) — see #451. Everything else in the
curated file is unreviewed, and `POST /analysis/summarize` is still
undocumented there.

When you touch an endpoint the frontend uses, update the curated file and the
hand-written client in `src/frontend/src/api/client.ts`. The gate
`src/backend/tests/test_openapi_contract.py` checks the curated file against
FastAPI's raw export; it does not require a codegen step.
