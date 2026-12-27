## Description
<!-- What does this PR do? Why? -->

## Related
<!-- Link to issue and/or spec -->
- Closes #<issue-number>
- Spec: `docs/specs/features/<feature>.spec.yaml`

## Issue Status
- [ ] Linked issue(s) will be auto-updated by CI (no manual action needed)

## Type
- [ ] New feature (full spec)
- [ ] Enhancement (lite spec)
- [ ] Bug fix (bugfix spec)
- [ ] Refactor
- [ ] Documentation only
- [ ] Infrastructure/CI

## Spec
- [ ] Spec file exists: `docs/specs/features/<feature>.spec.yaml`
- [ ] Spec type matches change type (full/lite/bugfix)
- [ ] Spec status is correct (`implemented` or `in-progress`)
- [ ] `github_issue` field links to originating issue (if applicable)
- [ ] Requirements match implementation
- [ ] Domain declared + spec added/updated (if pure domain logic changed: `src/backend/app/domain/` + `src/backend/specs/domain/`)

## Documentation
- [ ] `docs/<feature>.md` created/updated (if applicable)
- [ ] `docs/Roadmap.md` updated OR `python scripts/generate_roadmap.py` run
- [ ] `docs/Data-Model.md` updated (if entities/relations changed)
- [ ] `docs/specs/openapi.yaml` updated + `src/api/client.ts` updated by hand (if endpoints changed)
- [ ] `docs/_Sidebar.md` updated (if new page added)
- [ ] `docs/Features.md` updated (if new feature)

## Testing
- [ ] Changes were explained before implementation (Human in the Loop)
- [ ] `npm run typecheck` passes (frontend)
- [ ] `npm run lint` passes (frontend)
- [ ] `ruff check app/ tests/` passes (backend)
- [ ] Manual testing completed

## Side Effects (mandatory)
- [ ] Modified files reviewed for adjacent/related issues
- [ ] State management: mutations update query cache (not fire-and-forget)
- [ ] Cross-device sync: server-side state persisted (not just localStorage)
- [ ] New model columns have migration scripts registered in deploy.yml

## OAuth/SSO (if applicable)
- [ ] `prompt` parameter configured (select_account, consent, or none)
- [ ] `access_type` matches use case (offline only if refresh token needed AND used)
- [ ] TypeScript type definition includes all used parameters
- [ ] Consent screen behavior tested (first login + repeat login)
- [ ] Refresh token stored AND used (if applicable)

## Deployment
- [ ] Migration script is idempotent (if applicable)
- [ ] Rebuild required? Backend: yes/no, Frontend: yes/no
- [ ] Environment variables documented (if new)

## Screenshots
<!-- If UI changes, include before/after -->
