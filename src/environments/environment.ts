/**
 * Environment configuration.
 *
 * The API Gateway URL is used for ALL backend calls — including auth.
 * The frontend never talks to Supabase directly.
 */
export const environment = {
  production: false,

  /** API Gateway base URL (no trailing slash) */
  apiGatewayUrl: 'http://localhost:8080',

  /** auth-service base URL (no trailing slash): hosts the login form post and the account API */
  authUrl: 'http://localhost:8083',

  /**
   * Hisab Barabar, the expense splitter widget (shown at /apps/hisab-barabar).
   * Not signed in, it works as a guest: data stays in the browser tab only. Signed in, and when `persistSignedIn` is
   * on, it talks to the API through the gateway with the session cookie, so the data is saved in the database.
   */
  expenses: {
    /** The gateway route to labs-service. */
    apiBase: 'http://localhost:8080/api/v1/expenses',
    persistSignedIn: true,
  },
};
