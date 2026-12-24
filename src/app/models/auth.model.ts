/**
 * What the app knows about the signed-in user: the claims of the ID token the gateway hands out at `GET /session`.
 * Used for display only; the servers authorise from their own copy of the access token.
 */
export interface IdClaims {
  sub: string;
  email: string;
  email_verified: boolean;
  roles: string[];
  exp: number;
}
