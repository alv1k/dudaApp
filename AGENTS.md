# AI Agent Guidelines & Repository Workflow

## Branching & Release Policy
Whenever writing or committing code in this repository, strictly adhere to the following Git workflow:

1. **Never commit or push directly to `main`**:
   - `main` is production-only and should only receive code merged from `dev` via Pull Request.
2. **Branching Model**:
   - Always create new branches from `dev` (e.g. `feature/<name>`, `fix/<name>`, `chore/<name>`).
   - Open a Pull Request targeting `dev` (`feature/* -> dev`).
   - Merge `dev` into `main` via Pull Request (`dev -> main`) only when ready for release.
3. **Tags & Releases**:
   - Tag releases (`v1.0.X`) strictly on `main`. Pushing a `v*` tag triggers the Android APK CI/CD build.
4. **Validation**:
   - For mobile changes, verify with `npx tsc --noEmit` before proposing commits.
   - For server changes, verify python syntax and tests.
