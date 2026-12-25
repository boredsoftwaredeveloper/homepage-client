import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../services/auth.service';
import { ScriptLoaderService } from '../../services/script-loader.service';
import { ExpensesPageComponent, WIDGET_SCRIPT } from './expenses-page.component';

describe('ExpensesPageComponent', () => {
  const original = { ...environment.expenses };
  let load: jasmine.Spy;
  let fixture: ComponentFixture<ExpensesPageComponent>;

  function create(enabled: boolean, query: Record<string, string> = {}): ExpensesPageComponent {
    environment.expenses.enabled = enabled;
    TestBed.configureTestingModule({
      imports: [ExpensesPageComponent],
      providers: [
        provideRouter([]),
        { provide: ScriptLoaderService, useValue: { load } },
        { provide: AuthService, useValue: { isLoggedIn: () => false, email: () => null, logout: () => Promise.resolve() } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    });
    fixture = TestBed.createComponent(ExpensesPageComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  const el = (): HTMLElement => fixture.nativeElement;

  beforeEach(() => {
    load = jasmine.createSpy('load').and.resolveTo();
  });

  afterEach(() => Object.assign(environment.expenses, original));

  it('switched off: says it is not open and never loads the widget', () => {
    const page = create(false);

    expect(page.state()).toBe('off');
    expect(load).not.toHaveBeenCalled();
    expect(el().textContent).toContain("isn't open yet");
    expect(el().querySelector('split-expenses')).toBeNull();
  });

  it('switched on: loads the widget script and then shows the element', async () => {
    create(true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(load).toHaveBeenCalledWith(WIDGET_SCRIPT);
    expect(el().querySelector('split-expenses')).not.toBeNull();
  });

  it('shows a retry when the script cannot be loaded, and retries', async () => {
    load.and.rejectWith(new Error('nope'));
    const page = create(true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(page.state()).toBe('failed');
    expect(el().querySelector('[role="alert"]')).not.toBeNull();

    load.and.resolveTo();
    page.load();
    await fixture.whenStable();
    expect(page.state()).toBe('ready');
  });

  it('dev login: asks for a token for the ?as= person', async () => {
    environment.expenses.devTokenUrl = 'http://dev.test/dev/token';
    const fetchSpy = spyOn(window, 'fetch').and.resolveTo(new Response(JSON.stringify({ token: 't1' })));
    const page = create(true, { as: 'bob@example.com' });

    expect(await page.tokenProvider!()).toBe('t1');
    expect(fetchSpy).toHaveBeenCalledWith('http://dev.test/dev/token?email=bob%40example.com');
  });

  it('no dev login configured: gives the widget no token provider', () => {
    environment.expenses.devTokenUrl = '';

    expect(create(true).tokenProvider).toBeNull();
  });
});
