# Startup and blank-page recovery

The original archive included a root layout with no dashboard route and did not mount the App component that performs first-run boot, unlock, and sign-in transitions. This release restores route definitions and the startup flow.

## Run

Requires Node 20.19+ or 22.12+ and npm:

```bash
npm install
npm run dev
```

Open the local URL shown by Vite (normally http://127.0.0.1:1420/).

To verify the production build:

```bash
npm run build
npm run preview
```

If the page remains empty, inspect DevTools Console, browser storage permissions and any missing dependency/build errors. The routing fix was statically reviewed but a runtime browser test was not performed in this environment.

## Google OAuth

The deleted_client (401) error requires replacing the deleted Google OAuth client ID in Google Cloud and application Settings or VITE_GOOGLE_CLIENT_ID. This archive deliberately does not include `.env` or live credentials. Put your valid ID in a local `.env` based on `.env.example`; never include client secrets in the frontend bundle.

## Files changed

- src/app/routes.tsx: restored dashboard and management child routes and auth-aware startup.
- src/app/router.tsx: directly configures the typed routes.
- src/app/page-loading.tsx: loading state for lazy-loaded pages.
- src/main.tsx: outer render error boundary.
- public/school-crest.png: supplied school emblem.

Your existing school database and application modules have not been intentionally reset or replaced.
