import { IdClaims } from '../models/auth.model';

/**
 * Reads the claims out of an ID token for display. The signature is NOT checked here: the token comes straight from
 * the gateway over TLS and nothing is authorised from it in the browser.
 *
 * @returns the claims, or null if the text is not a JWT with the claims the app needs
 */
export function decodeIdToken(jwt: string): IdClaims | null {
  const parts = jwt.trim().split('.');
  if (parts.length !== 3) {
    return null;
  }
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof claims.sub !== 'string' || typeof claims.email !== 'string') {
      return null;
    }
    return {
      sub: claims.sub,
      email: claims.email,
      email_verified: claims.email_verified === true,
      roles: Array.isArray(claims.roles) ? claims.roles.filter((r: unknown) => typeof r === 'string') : [],
      exp: typeof claims.exp === 'number' ? claims.exp : 0,
    };
  } catch {
    return null;
  }
}
