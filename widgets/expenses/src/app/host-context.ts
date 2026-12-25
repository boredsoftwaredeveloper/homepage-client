import { Injectable, computed, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { Me } from './models';

export type TokenProvider = () => string | Promise<string>;

/**
 * Everything the host page tells the widget: where the API lives and how to get
 * the signed-in user's token. The widget never handles credentials itself.
 */
@Injectable({ providedIn: 'root' })
export class HostContext {
  readonly apiBaseUrl = signal('/api');
  readonly staticToken = signal<string | null>(null);
  readonly provider = signal<TokenProvider | null>(null);
  readonly defaultCurrency = signal('USD');

  /** The signed-in user as the backend sees them. */
  readonly me = signal<Me | null>(null);

  /** Currency pre-selected for a new group: the person's own choice, else the portal's. */
  readonly newGroupCurrency = computed(() => this.me()?.defaultCurrency || this.defaultCurrency());

  /** Emits when the API rejects the token, so the host can re-authenticate. */
  readonly authError = new Subject<void>();

  readonly ready = computed(() => !!this.provider() || !!this.staticToken());

  async getToken(): Promise<string | null> {
    const provider = this.provider();
    if (provider) return (await provider()) || null;
    return this.staticToken();
  }
}
