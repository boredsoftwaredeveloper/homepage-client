import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { button, click, settle, textOf } from './dom-testing';
import { GUEST_STORAGE_KEY, GuestLedger } from './guest-ledger';
import { HostContext } from './host-context';
import { Me, Overview } from './models';
import { Nav } from './nav';
import { Widget } from './widget';

describe('Widget: the note shown in guest mode', () => {
  let fixture: ComponentFixture<Widget>;

  async function render(signedIn: boolean): Promise<void> {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()] });
    fixture = TestBed.createComponent(Widget);
    fixture.componentRef.setInput('authMode', 'guest');
    fixture.componentRef.setInput('signedIn', signedIn);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const note = (): HTMLElement | null => fixture.nativeElement.shadowRoot.querySelector('.sw-guest-note');

  beforeEach(() => TestBed.resetTestingModule());

  it('asks a guest to sign in to keep what they add', async () => {
    await render(false);

    expect(note()!.textContent).toContain("You're using Hisab Barabar as a guest");
    expect(note()!.querySelector('button')!.textContent).toContain('Sign in');
  });

  it('sends the sign-in request to the host when the guest presses Sign in', async () => {
    await render(false);
    let requested = 0;
    fixture.componentInstance.signInRequested.subscribe(() => requested++);

    note()!.querySelector('button')!.click();

    expect(requested).toBe(1);
  });

  it('tells a signed-in person that saving is not switched on yet, without a Sign in button', async () => {
    await render(true);

    expect(note()!.textContent).toContain("You're signed in, but saving to your account isn't switched on yet");
    expect(note()!.textContent).not.toContain('Sign in to keep it');
    expect(note()!.querySelector('button')).toBeNull();
  });

  it('reads the signed-in attribute as text, the way a host page sets it', async () => {
    await render(false);

    fixture.componentRef.setInput('signedIn', 'true');
    fixture.detectChanges();
    expect(note()!.querySelector('button')).toBeNull();

    fixture.componentRef.setInput('signedIn', 'false');
    fixture.detectChanges();
    expect(note()!.querySelector('button')).not.toBeNull();
  });
});

describe('Widget: waking the calculator', () => {
  it('sends one empty ledger when a guest opens it; a new guest’s home screen needs no other call', async () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(Widget);
    fixture.componentRef.setInput('authMode', 'guest');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const http = TestBed.inject(HttpTestingController);
    const warm = http.expectOne('/api/guest/compute');
    expect(warm.request.body).toEqual({ selfRef: 'me', people: [], groups: [] });
    http.verify();
  });

  it('does not wake it for someone who is signed in', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(Widget);
    fixture.componentRef.setInput('authMode', 'cookie');
    fixture.detectChanges();
    await fixture.whenStable();

    TestBed.inject(HttpTestingController).expectNone('/api/guest/compute');
  });
});

const ACCOUNT: Me = { selfPersonId: 'account-self', label: 'Asha V', defaultCurrency: 'INR' };
const PARIS = { id: 'paris', name: 'Paris', currency: 'EUR', memberCount: 2, myBalanceMinor: 5000 };
const OVERVIEW: Overview = { me: ACCOUNT, groups: [PARIS], totals: [] };

/** A signed-in widget with its `me` and overview answered, in a tab that may hold guest data from before the sign-in. */
async function signedInWidget(): Promise<{ fixture: ComponentFixture<Widget>; http: HttpTestingController; root: ShadowRoot }> {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()] });
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(Widget);
  fixture.componentRef.setInput('authMode', 'cookie');
  await settle(fixture);
  http.expectOne('/api/me').flush(ACCOUNT);
  await settle(fixture);
  http.expectOne('/api/overview').flush(OVERVIEW);
  await settle(fixture);
  return { fixture, http, root: fixture.nativeElement.shadowRoot };
}

/** What the tab holds after a guest added a friend and a group, then signed in (the page reloaded). */
function guestTab(): void {
  sessionStorage.clear();
  const guest = new GuestLedger();
  guest.addGroup('Goa trip', 'INR', [guest.addPerson('Ben Kowalski', 'ben@example.com').ref]);
}

describe('Widget: guest data from before signing in', () => {
  const banner = (root: ShadowRoot): HTMLElement | null => root.querySelector('section.sw-guest-note');
  const held = (): number => JSON.parse(sessionStorage.getItem(GUEST_STORAGE_KEY) ?? '{"groups":[]}').groups.length;

  it('asks a signed-in person what to do with it, in numbers only', async () => {
    guestTab();
    const { root, http } = await signedInWidget();

    expect(textOf(banner(root))).toContain('You have guest data in this tab: 1 person, 1 group. Keep it in your account?');
    expect(textOf(banner(root))).not.toMatch(/Kowalski|ben@example|Goa trip/);
    expect(root.querySelector('p.sw-guest-note')).toBeNull(); // the guest's own note is for guests
    expect([...root.querySelectorAll('button')].map((b) => textOf(b))).toEqual(expect.arrayContaining(['Keep it', 'Discard it']));
    http.expectNone('/api/import');
  });

  it('says nothing to someone whose tab holds nothing', async () => {
    sessionStorage.clear();
    const { root } = await signedInWidget();

    expect(banner(root)).toBeNull();
  });

  it('keeps it: sends it, says what was added, empties the tab and reads the lists again from the account', async () => {
    guestTab();
    const { fixture, root, http } = await signedInWidget();

    click(button(root, 'Keep it'));
    await settle(fixture);
    http.expectOne('/api/import').flush({ peopleCreated: 1, groupsCreated: 1, expensesCreated: 0, settlementsCreated: 0 }, { status: 201, statusText: 'Created' });
    await settle(fixture);
    http.expectOne('/api/overview').flush({ ...OVERVIEW, groups: [{ ...PARIS, id: 'goa', name: 'Goa trip' }] });
    await settle(fixture);

    expect(textOf(root.querySelector('.sw-guest-note'))).toBe('Kept in your account: 1 person, 1 group.');
    expect(root.querySelector('section.sw-guest-note')).toBeNull();
    expect(textOf(root)).toContain('Goa trip');
    expect(held()).toBe(0);
  });

  it('says why when it cannot be kept, leaves the tab alone, and offers it again', async () => {
    guestTab();
    const { fixture, root, http } = await signedInWidget();

    click(button(root, 'Keep it'));
    await settle(fixture);
    http.expectOne('/api/import').flush({ message: 'Ben Kowalski' }, { status: 409, statusText: 'Conflict' });
    await settle(fixture);

    expect(textOf(root.querySelector('[role="alert"]'))).toContain('Your account has no room for all of this.');
    expect(textOf(banner(root))).not.toContain('Kowalski');
    expect(button(root, 'Keep it').disabled).toBe(false);
    expect(held()).toBe(1);
  });

  it('discards it without sending anything', async () => {
    guestTab();
    const { fixture, root, http } = await signedInWidget();

    click(button(root, 'Discard it'));
    await settle(fixture);

    expect(banner(root)).toBeNull();
    expect(held()).toBe(0);
    http.expectNone('/api/import');
  });

  it('does not offer it to a guest, who is still using it', async () => {
    guestTab();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(Widget);
    fixture.componentRef.setInput('authMode', 'guest');
    await settle(fixture);

    expect(fixture.nativeElement.shadowRoot.querySelector('section.sw-guest-note')).toBeNull();
    expect(textOf(fixture.nativeElement.shadowRoot)).not.toContain('Keep it in your account');
  });
});

describe('Widget: a change of mode', () => {
  /** What the person had open in the account: its `me` and groups, on the Home tab or on another. */
  async function inTheAccount(tab: 'home' | 'profile') {
    sessionStorage.clear();
    const signedIn = await signedInWidget();
    TestBed.inject(Nav).toTab(tab);
    await settle(signedIn.fixture);
    expect(textOf(signedIn.root)).toContain(tab === 'home' ? 'Paris' : 'Asha V');
    return signedIn;
  }

  function expectCleanGuestHome(root: ShadowRoot): void {
    expect(TestBed.inject(HostContext).me()?.label).toBe('You');
    expect(TestBed.inject(Nav).tab()).toBe('home');
    expect(textOf(root)).toContain('Welcome');
    expect(textOf(root)).not.toMatch(/Paris|Asha V/);
  }

  it('starts a new element, as the portal makes one per mode, from a clean Home and not from what the last one read', async () => {
    const { fixture, http } = await inTheAccount('profile');
    fixture.destroy();

    const next = TestBed.createComponent(Widget);
    next.componentRef.setInput('authMode', 'guest');
    await settle(next);

    expectCleanGuestHome(next.nativeElement.shadowRoot);
    http.expectOne('/api/guest/compute');
  });

  it('starts the same element over when its host changes the mode, even from a Home that is already showing', async () => {
    const { fixture, http } = await inTheAccount('home');

    fixture.componentRef.setInput('authMode', 'guest');
    await settle(fixture);

    expectCleanGuestHome(fixture.nativeElement.shadowRoot);
    http.expectOne('/api/guest/compute');
  });
});
