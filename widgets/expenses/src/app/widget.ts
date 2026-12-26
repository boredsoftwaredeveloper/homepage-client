import { Component, ViewEncapsulation, booleanAttribute, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Api } from './api';
import { Activity } from './activity';
import { GroupDetail } from './group-detail';
import { GroupList } from './group-list';
import { GroupsStore } from './groups-store';
import { GuestCalculator } from './guest-calculator';
import { countsText } from './guest-export';
import { GuestHandoff } from './guest-handoff';
import { Home } from './home';
import { People } from './people';
import { Profile } from './profile';
import { Theme } from './theme';
import { AuthMode, HostContext, TokenProvider } from './host-context';
import { Nav, Tab } from './nav';
import { errorMessage } from './util';

/**
 * Root component, exposed to the host page as <split-expenses>.
 *
 *   api-base-url      Where the backend lives, e.g. "/services/splits/api". Default "/api".
 *   token             A bearer token (simple case).
 *   auth-mode         "token" (default: the host hands over a bearer token), "cookie" (the host and the API share a session
 *                     cookie, as behind the portal's gateway) or "guest" (not signed in: data lives in this browser tab only
 *                     and is gone when the session ends).
 *   signed-in         "true" when the person is signed in to the host but saving is not available yet: only changes the guest-mode note.
 *   (signInRequested) DOM event fired by the guest-mode banner's "Sign in" button, so the host can open its sign-in.
 *   tokenProvider     Property only. () => string | Promise<string>. Preferred: called per request, so refreshes just work.
 *   default-currency  ISO code pre-selected for new groups. Default "USD".
 *   theme             "light", "dark" or "auto" (follow the OS). Default "auto". A person's own choice in Profile wins.
 *   (authError)       DOM event fired when the API returns 401, so the host can re-authenticate.
 */
@Component({
  selector: 'sw-widget',
  imports: [GroupList, GroupDetail, Home, Profile, Activity, People],
  // One hand-off per element: a popup opened again starts from the tab's guest data as it is.
  providers: [GuestHandoff],
  styleUrl: './widget.scss',
  // Shadow DOM: the host page's CSS can't reach in, and ours can't leak out. Colour and font choices are
  // exposed as --sw-* custom properties, which do cross the boundary, so the host can still theme the widget.
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <div class="sw-root" [attr.data-theme]="themes.resolved()">
      @if (!ctx.ready()) {
        <p class="sw-muted sw-pad" role="status">Waiting for you to sign in…</p>
      } @else if (ctx.me()) {
        <div class="sw-shell" [class.sw-detail-open]="nav.groupId() !== null">
          <nav class="sw-nav" aria-label="Main">
            @for (item of items; track item.id) {
              <button type="button" class="sw-nav-item" [class.sw-on]="nav.tab() === item.id" [attr.aria-current]="nav.tab() === item.id ? 'page' : null" (click)="item.id === 'groups' ? nav.toGroups() : nav.toTab(item.id)">
                <svg class="sw-nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  @switch (item.id) {
                    @case ('home') { <path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v10h13V10" /> }
                    @case ('activity') { <path d="M3 12h4l3-7 4 14 3-7h4" /> }
                    @case ('people') { <circle cx="10" cy="8.5" r="3.4" /><path d="M3.5 19.5c.5-3.6 3.2-5.5 6.5-5.5s6 1.9 6.5 5.5" /><path d="M19 8v6M16 11h6" /> }
                    @case ('groups') { <circle cx="9" cy="8.5" r="3.2" /><path d="M2.8 19.5c.4-3.3 3-5 6.2-5s5.8 1.7 6.2 5" /><circle cx="17" cy="9.5" r="2.4" /><path d="M16.5 14.6c2.6.1 4.3 1.6 4.7 4.4" /> }
                    @case ('profile') { <circle cx="12" cy="12" r="9" /><circle cx="12" cy="10" r="3" /><path d="M6.5 18.2c1.2-2.2 3.1-3.2 5.5-3.2s4.3 1 5.5 3.2" /> }
                  }
                </svg>
                <span>{{ item.label }}</span>
              </button>
            }
          </nav>

          <main class="sw-main">
            @if (ctx.mode() === 'guest') {
              <p class="sw-guest-note" role="note">
                @if (signedIn()) {
                  You're signed in, but saving to your account isn't switched on yet. What you add stays in this browser tab and is erased when the session ends.
                } @else {
                  You're using Hisab Barabar as a guest. What you add stays in this browser tab and is erased when the session ends.
                  <button type="button" class="sw-link" (click)="signInRequested.emit()">Sign in</button> to keep it.
                }
              </p>
            }
            @if (ctx.mode() === 'cookie') {
              @if (handoff.pending(); as guest) {
                <section class="sw-guest-note" aria-label="Guest data in this tab">
                  <p>You have guest data in this tab: {{ countsText(guest) }}. Keep it in your account?</p>
                  @if (handoff.failure(); as why) {
                    <p class="sw-field-error" role="alert">{{ why }}</p>
                  }
                  <div class="sw-actions sw-actions-start">
                    <button type="button" class="sw-btn sw-btn-primary" [disabled]="handoff.working()" (click)="handoff.keep()">{{ handoff.working() ? 'Keeping…' : 'Keep it' }}</button>
                    <button type="button" class="sw-btn" [disabled]="handoff.working()" (click)="handoff.discard()">Discard it</button>
                  </div>
                </section>
              } @else if (handoff.kept(); as kept) {
                <p class="sw-guest-note" role="status">{{ kept }}</p>
              }
            }
            <!-- A new screen per mode, so a change of mode never leaves the other ledger's lists on screen. -->
            @for (mode of [ctx.mode()]; track mode) {
              @switch (nav.tab()) {
                @case ('home') { <sw-home /> }
                @case ('activity') { <sw-activity /> }
                @case ('people') { <sw-people /> }
                @case ('profile') { <sw-profile /> }
                @default {
                  <div class="sw-split">
                    <section class="sw-pane-list" aria-label="Groups"><sw-group-list /></section>
                    <section class="sw-pane-detail" aria-label="Group">
                      @if (nav.groupId() !== null) {
                        @for (id of [nav.groupId()]; track id) {
                          <sw-group-detail [groupId]="id!" />
                        }
                      } @else {
                        <div class="sw-empty sw-pane-empty">
                          <p class="sw-empty-title">Select a group</p>
                          <p class="sw-muted">Pick a group on the left to see its expenses and balances.</p>
                        </div>
                      }
                    </section>
                  </div>
                }
              }
            }
          </main>
        </div>
      } @else if (meError()) {
        <p class="sw-alert sw-pad" role="alert">
          {{ meError() }} <button type="button" class="sw-link" (click)="loadMe()">Try again</button>
        </p>
      } @else {
        <p class="sw-muted sw-pad" role="status">Loading…</p>
      }
    </div>
  `,
})
export class Widget {
  readonly ctx = inject(HostContext);
  readonly nav = inject(Nav);
  readonly handoff = inject(GuestHandoff);
  readonly countsText = countsText;
  private readonly api = inject(Api);
  private readonly store = inject(GroupsStore);
  private readonly calculator = inject(GuestCalculator);
  readonly themes = inject(Theme);

  readonly apiBaseUrl = input('/api');
  readonly token = input<string | null>(null);
  readonly tokenProvider = input<TokenProvider | null>(null);
  readonly defaultCurrency = input('USD');
  readonly theme = input<'light' | 'dark' | 'auto'>('auto');
  readonly authMode = input<AuthMode>('token');
  readonly signedIn = input(false, { transform: booleanAttribute });
  readonly authError = output<void>();
  readonly signInRequested = output<void>();

  readonly meError = signal<string | null>(null);

  readonly items: { id: Tab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'activity', label: 'Activity' },
    { id: 'groups', label: 'Groups' },
    { id: 'people', label: 'People' },
    { id: 'profile', label: 'Profile' },
  ];

  constructor() {
    effect(() => {
      this.ctx.apiBaseUrl.set(this.apiBaseUrl());
      this.ctx.staticToken.set(this.token());
      this.ctx.provider.set(this.tokenProvider());
      this.ctx.defaultCurrency.set(this.defaultCurrency());
      this.switchMode(this.authMode());
      this.themes.fromHost.set(this.theme());
    });

    // Once we have a way to authenticate, ask the backend who we are (again after a change of mode, which forgot it).
    effect(() => {
      if (this.ctx.ready() && !this.ctx.me()) untracked(() => this.loadMe());
    });

    // A guest's numbers come from the calculators, which can be cold: wake them as soon as the widget is up.
    effect(() => {
      if (this.ctx.ready() && this.ctx.mode() === 'guest') untracked(() => this.calculator.warm());
    });

    this.ctx.authError.pipe(takeUntilDestroyed()).subscribe(() => this.authError.emit());
  }

  loadMe(): void {
    if (this.ctx.me()) return;
    this.meError.set(null);
    this.api.me().subscribe({
      next: (me) => this.ctx.me.set(me),
      error: (e) => this.meError.set(errorMessage(e)),
    });
  }

  /** A different mode is a different ledger (the account's, or this tab's): nothing read from the old one stays. */
  private switchMode(mode: AuthMode): void {
    if (untracked(this.ctx.mode) !== mode) {
      this.store.reset();
      this.ctx.me.set(null);
      this.nav.toTab('home');
    }
    this.ctx.mode.set(mode);
  }
}
