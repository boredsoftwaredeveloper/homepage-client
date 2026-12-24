import { HttpErrorResponse } from '@angular/common/http';

/** A short, user-facing sentence for a failed account-API call. Never echoes anything but the server's own message. */
export function accountErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 429) {
      return 'Too many attempts. Wait a bit and try again.';
    }
    if (error.status === 400) {
      const message = (error.error as { message?: unknown } | null)?.message;
      if (typeof message === 'string' && message.trim().length > 0) {
        return message;
      }
    }
    if (error.status === 0) {
      return 'Cannot reach the server. Check your connection and try again.';
    }
  }
  return 'Something went wrong. Please try again.';
}
