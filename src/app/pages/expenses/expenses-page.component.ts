import { CUSTOM_ELEMENTS_SCHEMA, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { environment } from '../../../environments/environment';
import { HeaderComponent } from '../../components/header/header.component';
import { AuthService } from '../../services/auth.service';
import { ScriptLoaderService } from '../../services/script-loader.service';

export type ExpensesState = 'off' | 'loading' | 'ready' | 'failed';

/** Where `npm run build:widget` puts the widget bundle (served from the portal's own origin: the CSP allows 'self'). */
export const WIDGET_SCRIPT = '/widgets/expenses/main.js';

/**
 * Barabar: the expense splitter, a web component (`<split-expenses>`) built from widgets/expenses. This page only loads
 * the script and places the element; the widget follows the portal's design tokens and its `dark` class by itself.
 *
 * Sign-in: the gateway keeps tokens server-side, so the widget cannot be handed a bearer token yet (cookie mode is still
 * to be built). Until then the page is on in development only, where labs-service's dev login stands in.
 */
@Component({
  selector: 'app-expenses-page',
  standalone: true,
  imports: [HeaderComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './expenses-page.component.html',
  styleUrl: './expenses-page.component.scss',
})
export class ExpensesPageComponent implements OnInit {
  private readonly loader = inject(ScriptLoaderService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);

  readonly state = signal<ExpensesState>(environment.expenses.enabled ? 'loading' : 'off');
  readonly apiBase = environment.expenses.apiBase;

  /** The widget calls this whenever it needs a token. Only exists where a dev login is configured. */
  readonly tokenProvider = environment.expenses.devTokenUrl ? () => this.devToken() : null;

  ngOnInit(): void {
    if (this.state() === 'off') return;
    this.load();
  }

  load(): void {
    this.state.set('loading');
    this.loader
      .load(WIDGET_SCRIPT)
      .then(() => this.state.set('ready'))
      .catch(() => this.state.set('failed'));
  }

  private async devToken(): Promise<string> {
    // Signed in (once auth-service runs locally) wins; `?as=` picks a person for testing; the default is a fixture.
    const email = this.auth.email() ?? this.route.snapshot.queryParamMap.get('as') ?? 'alice@example.com';
    const response = await fetch(`${environment.expenses.devTokenUrl}?email=${encodeURIComponent(email)}`);
    if (!response.ok) throw new Error('The dev login is not available');
    return (await response.json()).token as string;
  }
}
