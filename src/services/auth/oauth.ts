import { base64UrlEncode, randomToken } from '@/lib/id';
import { subtle } from '@/services/crypto/crypto';

/**
 * Google OAuth 2.0 for a public desktop client.
 *
 * Security notes:
 *  - PKCE (S256) is mandatory and the verifier never leaves this device except
 *    in the token exchange.
 *  - No client secret is embedded in the application or committed to source.
 *  - State is random and verified on callback.
 *  - Tokens are stored encrypted (see token-store.ts), never in localStorage.
 *
 * Google may require a "client secret" for some installed-app client types.
 * If the token endpoint rejects the exchange, the deployment can provide the
 * secret through the encrypted settings store; it is never compiled in.
 */

export const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
export const GOOGLE_USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';
export const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';

export const DEFAULT_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive',
];

export interface OAuthClientConfig {
  clientId: string;
  redirectUri: string;
  scopes: string[];
  /** Optional deployment-provided secret from secure storage; never bundled. */
  clientSecret?: string | null;
}

export interface GoogleUserInfo {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
  picture?: string;
}

export interface OAuthTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope: string;
  token_type: string;
  id_token?: string;
}

const PKCE_STORAGE = 'sms.oauth.pkce.v1';
const STATE_STORAGE = 'sms.oauth.state.v1';

export async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomToken(48);
  const digest = await subtle().digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64UrlEncode(new Uint8Array(digest)) };
}

export function defaultRedirectUri(): string {
  if (typeof window === 'undefined') return 'http://127.0.0.1:1420/auth/callback';
  return `${window.location.origin}/auth/callback`;
}

export async function buildAuthorizationUrl(
  config: OAuthClientConfig,
  state: string,
): Promise<{ url: string; verifier: string }> {
  const { verifier, challenge } = await createPkcePair();
  try {
    sessionStorage.setItem(PKCE_STORAGE, verifier);
    sessionStorage.setItem(STATE_STORAGE, state);
  } catch {
    throw new Error('Browser storage is unavailable; cannot start secure sign-in.');
  }
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: config.scopes.join(' '),
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
  });
  return { url: `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`, verifier };
}

export function consumePkceState(state: string): string {
  let storedState: string | null = null;
  let verifier: string | null = null;
  try {
    storedState = sessionStorage.getItem(STATE_STORAGE);
    verifier = sessionStorage.getItem(PKCE_STORAGE);
    sessionStorage.removeItem(STATE_STORAGE);
    sessionStorage.removeItem(PKCE_STORAGE);
  } catch {
    throw new Error('Browser storage is unavailable.');
  }
  if (!verifier || !storedState || storedState !== state) {
    throw new Error('Sign-in state did not match. Start again from the app.');
  }
  return verifier;
}

export async function exchangeCode(
  config: OAuthClientConfig,
  code: string,
  verifier: string,
): Promise<OAuthTokenResponse> {
  const body = new URLSearchParams({
    client_id: config.clientId,
    code,
    code_verifier: verifier,
    grant_type: 'authorization_code',
    redirect_uri: config.redirectUri,
  });
  if (config.clientSecret) body.set('client_secret', config.clientSecret);
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as { error?: string; error_description?: string };
    throw new Error(describeTokenError(error.error, error.error_description, response.status));
  }
  return (await response.json()) as OAuthTokenResponse;
}

/** Turn Google's terse token errors into something an administrator can act on. */
export function describeTokenError(code?: string, description?: string, status?: number): string {
  if (description?.includes('client_secret is missing') || code === 'client_secret_missing') {
    return 'Google Client Secret is missing. Your Google Cloud OAuth client is set as a "Web application", which requires a client secret. Please add VITE_GOOGLE_CLIENT_SECRET to your .env file, or change your client type to "Single-page application" in Google Cloud Console.';
  }
  switch (code) {
    case 'invalid_client':
      return 'Google rejected the OAuth client. The client ID was deleted or the client secret is missing or wrong. Update VITE_GOOGLE_CLIENT_ID (and the client secret in Settings → Cloud sync), then sign in again.';
    case 'deleted_client':
      return 'This Google OAuth client was deleted. Create a new client in Google Cloud Console and update the client ID.';
    case 'redirect_uri_mismatch':
      return `The redirect URI ${defaultRedirectUri()} is not registered on the Google OAuth client. Add it under "Authorized redirect URIs".`;
    case 'invalid_grant':
      return 'The Google sign-in code expired or was already used. Please sign in again.';
    default:
      return (
        description ??
        code ??
        `Google sign-in failed (${status ?? 'unknown'}). Check the OAuth client configuration.`
      );
  }
}

export async function refreshAccessToken(
  config: OAuthClientConfig,
  refreshToken: string,
): Promise<OAuthTokenResponse> {
  const body = new URLSearchParams({
    client_id: config.clientId,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  if (config.clientSecret) body.set('client_secret', config.clientSecret);
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok) throw new Error('Google session expired. Sign in again.');
  return (await response.json()) as OAuthTokenResponse;
}

export async function fetchUserInfo(accessToken: string): Promise<GoogleUserInfo> {
  const response = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error('Unable to read the Google account profile.');
  const data = (await response.json()) as GoogleUserInfo;
  if (!data.email || !data.sub) throw new Error('Google did not return an email address.');
  return data;
}

export async function revokeToken(token: string): Promise<void> {
  await fetch(`${GOOGLE_REVOKE_ENDPOINT}?token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  }).catch(() => undefined);
}

