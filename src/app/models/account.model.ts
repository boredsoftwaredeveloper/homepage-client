/**
 * Payloads of the auth-service account API. These are the credential boundary only: the email and password go in,
 * nothing about the user comes back (identity lives in the signed token, never in a JSON body).
 */

/** What `GET /api/csrf` returns: the token and the names to send it under. */
export interface CsrfToken {
  headerName: string;
  parameterName: string;
  token: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
}

export interface ResendVerificationRequest {
  email: string;
}

export interface VerifyEmailRequest {
  token: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  password: string;
}
