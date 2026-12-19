# Releasing VolleyReplay3D

Packaging follows the Kinetika scheme: installers from GitHub Actions,
tag = version, draft release reviewed before publishing.

## Version

The version lives in three places and must agree, checked by
`app/scripts/check-version.mjs` in CI and in the release workflow:

- `app/package.json`
- `app/src-tauri/tauri.conf.json`
- `app/src-tauri/Cargo.toml`

## Release steps

1. Bump the version in the three files above.
2. Write `docs/releases/v<version>.md`.
3. Commit and push to `main`; CI must be green (web tests/typecheck/build
   plus a desktop `cargo check`).
4. Tag and push: `git tag v<version> && git push origin v<version>`.
5. The Release workflow builds Windows (NSIS + MSI), macOS Apple Silicon
   and Intel (DMG, ad-hoc signed), Linux (deb, rpm, AppImage) and attaches
   them to a **draft** GitHub Release.
6. Review the draft, fix the notes, publish.

## Not yet

- Auto-update (Tauri updater): needs a minisign key pair and secrets,
  reusing the Kinetika/volleyreportxls key is an option for the maintainer.
- Python sidecar: until decided, desktop processing needs Python 3 and a
  repository checkout with the `partite/<name>/` layout.
- Code signing/notarization on macOS and Windows.
