# Google OAuth and Drive setup

Nothing in this repository contains Google credentials. A school administrator must create an
OAuth client and connect an account once per workspace. The app works fully offline until then.

## 1. Create the Google Cloud project

1. Sign in to <https://console.cloud.google.com/> with the school's Google account (a Workspace
   account is strongly preferred).
2. Create a project, e.g. `Don Bosco SMS`.
3. **APIs & Services → Library → Google Drive API → Enable.**
4. **APIs & Services → OAuth consent screen**
   - User type: **Internal** if the school uses Google Workspace (recommended; avoids public
     verification). Otherwise **External** and add test users while in testing.
   - App name, support email, developer contact.
   - Scopes: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/drive`.
   - The Drive scope is broad; explain in the consent text that the app manages the school's
     encrypted records folder. Workspace verification may be required for external apps.

## 2. Create the OAuth client

**APIs & Services → Credentials → Create credentials → OAuth client ID.**

### Browser / development preview (Web application)

- Authorized JavaScript origin: `http://127.0.0.1:1420`
- Authorized redirect URI: `http://127.0.0.1:1420/auth/callback`

The app computes the redirect URI as `<window.location.origin>/auth/callback`. It must match
exactly, including scheme, host and port. The Vite dev server uses `127.0.0.1`, not `localhost`, so
register the 127.0.0.1 variants.

### Desktop (Tauri)

The production desktop origin is not an `http://127.0.0.1` origin, and Google rejects embedded
WebViews for account sign-in. A desktop deployment therefore needs a **loopback OAuth bridge**: the
app opens the system browser at Google with a redirect to `http://127.0.0.1:<port>/auth/callback`,
receives the code on a short-lived local listener, and closes it. That bridge is **not included in
this build**; the current OAuth flow is implemented and tested for the browser workspace. See
`docs/STATUS.md` and `docs/LIMITATIONS.md`. Do not promise desktop Google sign-in until the loopback
adapter has been implemented and tested with a real client.

If you create a **Desktop app** client instead, Google allows loopback redirects with arbitrary
ports; that is the right client type once the bridge exists.

## 3. Configure the app

Either:

- put the client id in `.env` as `VITE_GOOGLE_CLIENT_ID=...apps.googleusercontent.com` and restart
  the dev server / rebuild, or
- enter it in **Settings → Google Drive → Google OAuth client ID** (stored in the school profile and
  synchronized), then restart the app.

Never put a client secret in the repository. If your client type requires a secret at the token
endpoint, it can be stored locally in the encrypted secrets file (`meta/secrets.json`) through
`setGoogleClientSecret`; it is not bundled, logged or synchronized. Client-side secrets are not
truly secret, which is why PKCE is used and the default client type should not require one.

## 4. Connect Drive

1. Complete first-run setup and sign in as Admin.
2. Open **Cloud sync** (or Settings → Google Drive) and press **Connect Google Drive**.
3. Choose the school Google account and grant access.
4. The app creates/uses a folder named `School Management` and its subfolders, then runs the first
   synchronization.

Each school record becomes one encrypted file at
`School Management/entities/<collection>/<record-uuid>.json`. Empty organisational folders
(`config`, `users`, `students`, `attendance`, `attachments`, `sync/events`, `audit-logs`, `backups`,
…) are created for discoverability, but the sync engine reads and writes `entities/*`.

## 5. Personal Drive vs Workspace Shared Drive

**My Drive (personal)**

- Files are owned by the connecting account. If that account leaves, ownership must be transferred.
- Quota belongs to the account.
- Fine for a small school with one administrator account, but not recommended for institutional data.

**Shared Drive (Workspace)**

1. Create a Shared Drive (e.g. `Don Bosco School Records`) and add only the administrators who need
   direct file access.
2. Copy the Shared Drive id from its URL (`https://drive.google.com/drive/folders/<DRIVE_ID>`).
3. In **Settings → Google Drive**, choose **Shared Drive** and paste the id, then connect.
4. The client sends `supportsAllDrives=true`, `includeItemsFromAllDrives=true` and `driveId`, and
   creates the folder tree inside the Shared Drive.

Shared Drives are owned by the organisation, survive staff turnover, and have Workspace audit
logging. Recommended for real student data. Remember that Drive permissions are not app roles: see
SECURITY.md.

## 6. Permissions and account approval

A successful Google login is not enough. The Google account must match an **active** user in
**Users**:

1. An Admin adds the staff member's Google email in **Users** (status Pending or Active) and grants
   permissions in **Permissions**.
2. The staff member signs in with Google; the app binds the Google `sub` to the account and stores
   the last sign-in time.
3. Suspending the account blocks sign-in immediately online and on the next sync for offline
   sessions.

If an unknown account tries to sign in, it is rejected. Add it in Users first.

## 7. Verification checklist

- [ ] Drive API enabled and consent screen configured.
- [ ] Redirect URI matches exactly.
- [ ] Sign-in succeeds in the browser workspace and the account appears as the current user.
- [ ] Connect Drive creates `School Management/entities/...` in the expected drive.
- [ ] A new student appears as an encrypted file; its content is not readable as plain JSON.
- [ ] A second device/workspace can sign in, connect to the same folder and pull records.
- [ ] Suspending the account and syncing signs the user out.
- [ ] Revoking the app's access in the Google account causes a clear "sign in again" error, not data
      loss.
