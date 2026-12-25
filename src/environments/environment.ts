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
   * The expenses widget (Barabar). `enabled` turns the /apps/barabar page on. Until the widget has its cookie sign-in
   * mode it cannot sign in through the gateway, so the page is on in development only.
   */
  expenses: {
    enabled: true,
    /** labs-service expenses API */
    apiBase: 'http://localhost:8084/api/v1/expenses',
    /**
     * Optional dev login for a labs-service build that still serves GET /dev/token (it was removed from master in
     * favour of real tokens from auth-service). Empty: the widget gets no token and shows its sign-in error.
     */
    devTokenUrl: '',
  },
};
