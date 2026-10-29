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
