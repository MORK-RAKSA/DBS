# Building the desktop application

The frontend builds with Node. The desktop shell adds Tauri 2 and Rust. The Rust shell was **not
compiled in the environment where this project was generated** (no Rust toolchain), so treat the
first desktop build as a verification step and report any compiler error rather than assuming it
works.

## Prerequisites

Common:

- Node.js 20+ and npm (lockfile is `package-lock.json`);
- Rust 1.77.2+ via <https://rustup.rs>;
- Tauri CLI (installed as a dev dependency, use `npm run tauri`).

### Windows x64 and ARM64

- Windows 10/11, Visual Studio 2022 Build Tools with **Desktop development with C++**
  (MSVC v143, Windows 10/11 SDK).
- WebView2: Windows 11 includes it. For Windows 10 the installer is configured with
  `webviewInstallMode: offlineInstaller`, which embeds Microsoft's Evergreen standalone installer so
  installation works without internet. This increases installer size; run the build once with
  network access so Tauri can fetch the installer.
- Targets:
  - x64: `rustup target add x86_64-pc-windows-msvc`
  - ARM64: `rustup target add aarch64-pc-windows-msvc`

```powershell
npm ci
npm run tauri build -- --target x86_64-pc-windows-msvc
npm run tauri build -- --target aarch64-pc-windows-msvc
```

Artifacts are under `src-tauri/target/<target>/release/bundle/` (`nsis/*.exe`, `msi/*.msi`).

Cross-compiling ARM64 from an x64 machine is not supported for MSI without extra tooling; build on
an ARM64 Windows machine or CI runner.

### macOS Intel and Apple Silicon

- macOS 11+, Xcode Command Line Tools (`xcode-select --install`).
- Targets:
  - Apple Silicon: `aarch64-apple-darwin`
  - Intel: `x86_64-apple-darwin`
  - Universal: `universal-apple-darwin` (builds both; larger binary)

```bash
npm ci
npm run tauri build -- --target aarch64-apple-darwin
npm run tauri build -- --target x86_64-apple-darwin
```

Artifacts: `src-tauri/target/<target>/release/bundle/dmg/*.dmg` and `macos/*.app`.

Unsigned apps trigger Gatekeeper warnings. For distribution, sign with a Developer ID certificate
and notarize (`APPLE_CERTIFICATE`, `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_PASSWORD` environment
variables supported by Tauri). Windows installers should be signed with an Authenticode certificate
to avoid SmartScreen warnings. Do not commit certificates or installer binaries.

## Development

```bash
npm install
npm run tauri dev      # starts Vite and the desktop window
npm run dev            # browser preview only (no native keychain/filesystem)
```

The browser preview uses OPFS and session-scoped keys; the desktop build uses the Rust file store
and can cache the data key in the OS keychain.

## Icons

Icons in `src-tauri/icons/` were generated with `npx tauri icon src-tauri/icon-source.png`. Replace
`icon-source.png` with the school's approved logo (1024×1024 PNG) and regenerate.

## Configuration notes

- `src-tauri/tauri.conf.json`: product name, identifier `kh.edu.donbosco.teukthla.sms`, bundle
  targets, CSP, WebView2 mode, macOS minimum version.
- `src-tauri/capabilities/default.json`: minimal permissions (`core`, opener, dialog, notification).
- CSP allows Google endpoints for OAuth and `blob:` for local previews; keep it tight when changing.
- The Google client id is **not** compiled in unless `VITE_GOOGLE_CLIENT_ID` is set at build time;
  prefer entering it in Settings so the installer is not tied to one OAuth client.

## CI outline

1. `npm ci`
2. `npm run typecheck`
3. `npm test`
4. `npm run build`
5. `npm run tauri build -- --target <target>` on the matching runner
6. Store artifacts in the release system, not in git.

## Troubleshooting

- `react-is` resolution error: `npm ci` must install it (Recharts peer); it is in package.json.
- WebView2 missing: install the Evergreen runtime or use the offline installer bundle.
- Blank window in production: check the CSP and that assets are under `dist/`.
- OAuth in desktop: see GOOGLE_DRIVE_SETUP.md; the loopback bridge is not included yet.
- Rust errors after a Tauri upgrade: keep the CLI and crate versions in the same minor range.

## Signed desktop updates

The GitHub workflow builds signed Windows x64 NSIS and MSI installers and a universal macOS app
for stable version tags such as `v1.1.0`. Use a version newer than every installer already
distributed to clients. The tag sets the version embedded in the app and update manifest.
A source push alone does not produce an installable update.

1. Generate the updater key pair with `npm run tauri signer generate -- -w /secure/path/school-updater.key`.
   Keep a secured backup of the private key and password. Every subsequent release must use the
   same key so existing clients can verify it.
2. Set the source repository Actions variable `TAURI_UPDATER_PUBLIC_KEY` to the contents of the
   public key file. Set the Actions secret `TAURI_SIGNING_PRIVATE_KEY` to the private key contents
   and set `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if the key has a password.
3. The updater must be able to download assets without GitHub credentials. If the source repo
   is private, set `DESKTOP_RELEASE_REPO` to a public, initialized release-only repository
   (`owner/repo`). Set `DESKTOP_RELEASE_TOKEN` to a token with Contents write access to that
   repository only. If its release branch is named something other than `main`, set
   `DESKTOP_RELEASE_REF` to that branch.
4. After both build jobs succeed, inspect the draft's `latest.json` and signed assets for Windows
   NSIS and MSI and for Intel and Apple Silicon macOS. Publish the draft as the latest stable
   release when ready. Clients check at launch, when connectivity returns, hourly, and on demand.

Clients with an older build that has no updater need one in-place upgrade with the matching
installer. Use the same Windows installer family (NSIS or MSI), or replace the app in Applications
on macOS. Once running an updater-enabled release, clients can choose **Update** in the desktop
header. The browser build continues to use browser-local storage.

Keep `kh.edu.donbosco.teukthla.sms`, the `school-data` directory under Tauri's app-data path,
and the `school-management` keychain service stable. The installer replaces the application
bundle while the workspace and credential stay in their platform data locations.

The Tauri update signature verifies the downloaded package with the embedded public key.
OS signing and macOS notarization are separate. To enable Developer ID signing and notarization
in CI, set `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_ID`,
`APPLE_PASSWORD` (app-specific password), and `APPLE_TEAM_ID` as Actions secrets.
