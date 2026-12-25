import { CUSTOM_ELEMENTS_SCHEMA, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AppPopupComponent } from '../../components/app-popup/app-popup.component';
import { AuthService } from '../../services/auth.service';
import { ScriptLoaderService } from '../../services/script-loader.service';

export type ScriptState = 'loading' | 'ready' | 'failed';

/** `guest`: nobody signed in, data stays in the browser tab. `cookie`: signed in, saved through the gateway. */
export type WidgetMode = 'guest' | 'cookie';

/** Where `npm run build:widget` puts the widget bundle (served from the portal's own origin: the CSP allows 'self'). */
export const WIDGET_SCRIPT = '/widgets/expenses/main.js';

/**
 * Hisab Barabar: the expense splitter, a web component (`<split-expenses>`) built from widgets/expenses. It opens as a popup
 * over the Applications page (`/apps/hisab-barabar`). This component loads the script, picks how the widget authenticates, and
 * places the element. The widget follows the portal's design tokens and its `dark` class by itself.
 *
 * Not signed in: guest mode (nothing leaves the browser; gone when the session ends). Signed in: cookie mode, where the
 * widget calls the gateway with the same session cookie the rest of the portal uses, so the data is saved. Cookie mode
 * stays off (`persistSignedIn`) until the gateway route and labs-service are deployed.
 */
@Component({
  selector: 'app-expenses-page',
  standalone: true,
  imports: [AppPopupComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './expenses-page.component.html',
  styleUrl: './expenses-page.component.scss',
})
export class ExpensesPageComponent implements OnInit {
  private readonly loader = inject(ScriptLoaderService);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);

  readonly script = signal<ScriptState>('loading');
  readonly apiBase = environment.expenses.apiBase;

  /** Decided only once the first session check is back, so a signed-in person never sees a guest flash. */
  readonly mode = computed<WidgetMode | null>(() => {
    if (!this.auth.sessionChecked()) return null;
    return this.auth.isLoggedIn() && environment.expenses.persistSignedIn ? 'cookie' : 'guest';
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.script.set('loading');
    this.loader
      .load(WIDGET_SCRIPT)
      .then(() => this.script.set('ready'))
      .catch(() => this.script.set('failed'));
  }

  signIn(): void {
    void this.router.navigateByUrl('/login');
  }

  /** The API said the session is gone: fall back to guest mode rather than leaving a broken screen. */
  sessionEnded(): void {
    this.auth.sessionEnded();
  }
}
