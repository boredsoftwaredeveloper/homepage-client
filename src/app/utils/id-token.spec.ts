import { decodeIdToken } from './id-token';

function jwt(claims: object): string {
  const encode = (value: object) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  return `${encode({ alg: 'ES256' })}.${encode(claims)}.signature`;
}

describe('decodeIdToken', () => {
  it('reads the claims the page displays', () => {
    const claims = decodeIdToken(
      jwt({ sub: 'u-1', email: 'me@example.com', email_verified: true, roles: ['OWNER', 'USER'], exp: 99 }),
    );

    expect(claims).toEqual({ sub: 'u-1', email: 'me@example.com', email_verified: true, roles: ['OWNER', 'USER'], exp: 99 });
  });

  it('copes with base64url and non-ASCII characters', () => {
    const claims = decodeIdToken(jwt({ sub: 'u-1', email: 'zoë?>~@example.com', roles: [] }));

    expect(claims?.email).toBe('zoë?>~@example.com');
  });

  it('keeps only string roles and defaults the rest', () => {
    const claims = decodeIdToken(jwt({ sub: 'u-1', email: 'a@b.co', roles: ['USER', 5, null] }));

    expect(claims).toEqual({ sub: 'u-1', email: 'a@b.co', email_verified: false, roles: ['USER'], exp: 0 });
  });

  it('rejects anything that is not a JWT with a subject and an email', () => {
    expect(decodeIdToken('')).toBeNull();
    expect(decodeIdToken('<html>nope</html>')).toBeNull();
    expect(decodeIdToken('a.b.c')).toBeNull();
    expect(decodeIdToken(jwt({ sub: 'u-1' }))).toBeNull();
    expect(decodeIdToken(jwt({ email: 'a@b.co' }))).toBeNull();
  });
});
