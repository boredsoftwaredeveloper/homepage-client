import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { AppsPageComponent } from './apps-page.component';

describe('AppsPageComponent', () => {
  let fixture: ComponentFixture<AppsPageComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AppsPageComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isLoggedIn: signal(false), email: () => null, logout: () => Promise.resolve() } },
      ],
    });
    fixture = TestBed.createComponent(AppsPageComponent);
    fixture.detectChanges();
  });

  const el = (): HTMLElement => fixture.nativeElement;

  it('lists Barabar as an app you can open', () => {
    const live = el().querySelector<HTMLAnchorElement>('a.card.live')!;

    expect(live.textContent).toContain('Barabar');
    expect(live.getAttribute('href')).toBe('/apps/barabar');
  });

  it('lists the upcoming apps as coming soon, not as links', () => {
    const soon = Array.from(el().querySelectorAll('.card.soon'));

    expect(soon.length).toBeGreaterThanOrEqual(2);
    for (const card of soon) {
      expect(card.tagName).toBe('DIV');
      expect(card.textContent).toContain('Coming soon');
    }
  });
});
