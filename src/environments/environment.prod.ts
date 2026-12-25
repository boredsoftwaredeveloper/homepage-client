export const environment = {
  production: true,
  apiGatewayUrl: 'https://api.boredsoftwaredeveloper.xyz',
  authUrl: 'https://auth.boredsoftwaredeveloper.xyz',
  /** See environment.ts. `persistSignedIn` goes on once the gateway route and labs-service are deployed. */
  expenses: {
    apiBase: 'https://api.boredsoftwaredeveloper.xyz/api/v1/expenses',
    persistSignedIn: false,
  },
};
