export const environment = {
  production: true,
  apiGatewayUrl: 'https://api.boredsoftwaredeveloper.xyz',
  authUrl: 'https://auth.boredsoftwaredeveloper.xyz',
  /** See environment.ts. `persistSignedIn` is on, so a signed-in person's groups are saved. Off, everyone is a guest again; what was saved stays in the account. */
  expenses: {
    apiBase: 'https://api.boredsoftwaredeveloper.xyz/api/v1/expenses',
    persistSignedIn: true,
  },
};
