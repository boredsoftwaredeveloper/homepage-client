import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../services/auth.service';
import { ScriptLoaderService } from '../../services/script-loader.service';
import { ExpensesPageComponent, WIDGET_SCRIPT } from './expenses-page.component';

describe('ExpensesPageComponent', () => {
  const original = { ...environment.expenses };
  const checked = signal(true);
  const loggedIn = signal(false);
  let sessionEnded: jasmine.Spy;
  let load: jasmine.Spy;
  let fixture: ComponentFixture<ExpensesPageComponent>;

  function create(): ExpensesPageComponent {
    TestBed.configureTestingModule({
      imports: [ExpensesPageComponent],
      providers: [
        provideRouter([]),
        { provide: ScriptLoaderService, useValue: { load } },
        {
          provide: AuthService,
          useValue: { sessionChecked: checked, isLoggedIn: loggedIn, sessionEnded },
        },
      ],
    });
    fixture = TestBed.createComponent(ExpensesPageComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  const widget = (): HTMLElement | null => fixture.nativeElement.querySelector('split-expenses');

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    checked.set(true);
    loggedIn.set(false);
    load = jasmine.createSpy('load').and.resolveTo();
    sessionEnded = jasmine.createSpy('sessionEnded');
    environment.expenses.persistSignedIn = true;
  });

  afterEach(() => Object.assign(environment.expenses, original));

  it('shows Hisab Barabar in a popup over the Applications page, and closing goes back to it', async () => {
    create();
    const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    await settle();

    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.open).toBeTrue();
    expect(dialog.querySelector('h2')!.textContent).toContain('Hisab Barabar');
    expect(dialog.querySelector('split-expenses')).not.toBeNull();

    dialog.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
    expect(navigate).toHaveBeenCalledWith('/apps');
  });

  it('loads the widget script, then shows the widget in guest mode when nobody is signed in', async () => {
    create();
    await settle();

    expect(load).toHaveBeenCalledWith(WIDGET_SCRIPT);
    expect(widget()!.getAttribute('auth-mode')).toBe('guest');
    expect(widget()!.getAttribute('api-base-url')).toBe(environment.expenses.apiBase);
    expect(widget()!.getAttribute('signed-in')).toBe('false');
  });

  it('signed in: the widget uses the session cookie so the data is saved', async () => {
    loggedIn.set(true);
    create();
    await settle();

    expect(widget()!.getAttribute('auth-mode')).toBe('cookie');
  });

  it('signed in but saving not switched on yet: still a guest, so nothing hits a backend that is not there', async () => {
    environment.expenses.persistSignedIn = false;
    loggedIn.set(true);
    create();
    await settle();

    expect(widget()!.getAttribute('auth-mode')).toBe('guest');
    expect(widget()!.getAttribute('signed-in')).toBe('true');
  });

  it('keeps the same widget when the person signs in while it is open, and tells it', async () => {
    environment.expenses.persistSignedIn = false;
    create();
    await settle();
    const before = widget();
    expect(before!.getAttribute('signed-in')).toBe('false');

    loggedIn.set(true);
    await settle();

    expect(widget()).toBe(before);
    expect(widget()!.getAttribute('signed-in')).toBe('true');
  });

  it('waits for the first session check, so a signed-in person never sees a guest flash', async () => {
    checked.set(false);
    const page = create();
    await settle();

    expect(page.mode()).toBeNull();
    expect(widget()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Loading Hisab Barabar');

    checked.set(true);
    await settle();
    expect(widget()).not.toBeNull();
  });

  it('shows a retry when the script cannot be loaded, and retries', async () => {
    load.and.rejectWith(new Error('nope'));
    const page = create();
    await settle();

    expect(page.script()).toBe('failed');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();

    load.and.resolveTo();
    page.load();
    await settle();
    expect(page.script()).toBe('ready');
  });

  it('opens the sign-in when the widget asks, and drops to guest when the API says the session is gone', async () => {
    const page = create();
    const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    await settle();

    widget()!.dispatchEvent(new CustomEvent('signInRequested'));
    expect(navigate).toHaveBeenCalledWith('/login');

    widget()!.dispatchEvent(new CustomEvent('authError'));
    expect(sessionEnded).toHaveBeenCalled();
    expect(page.mode()).toBe('guest');
  });
});
