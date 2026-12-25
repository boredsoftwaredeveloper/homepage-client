export const environment = {
  production: true,
  apiGatewayUrl: 'https://api.boredsoftwaredeveloper.xyz',
  authUrl: 'https://auth.boredsoftwaredeveloper.xyz',
  /** Off until the widget has its cookie sign-in mode (the gateway keeps tokens server-side). */
  expenses: {
    enabled: false,
    apiBase: 'https://api.boredsoftwaredeveloper.xyz/api/v1/expenses',
    devTokenUrl: '',
  },
};
