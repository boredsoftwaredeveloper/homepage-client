import { Injectable } from '@angular/core';

/** Top-level navigation behind a seam, because `window.location.assign` cannot be replaced in tests. */
@Injectable({ providedIn: 'root' })
export class BrowserNavigation {
  assign(url: string): void {
    window.location.assign(url);
  }
}
