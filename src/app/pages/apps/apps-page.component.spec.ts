import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '../../services/auth.service';
import { LabsWarmupService } from '../../services/labs-warmup.service';
import { AppsPageComponent } from './apps-page.component';

@Component({ standalone: true, template: '<p class="open-app">An app</p>' })
class OpenAppStub {}

describe('AppsPageComponent', () => {
  let fixture: ComponentFixture<AppsPageComponent>;
  let warm: jasmine.Spy;

  beforeEach(() => {
    warm = jasmine.createSpy('warm');
    TestBed.configureTestingModule({
      imports: [AppsPageComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isLoggedIn: signal(false), email: () => null, logout: () => Promise.resolve() } },
        { provide: LabsWarmupService, useValue: { warm } },
      ],
    });
    fixture = TestBed.createComponent(AppsPageComponent);
    fixture.detectChanges();
  });

  const el = (): HTMLElement => fixture.nativeElement;

  it('lists Hisab Barabar as an app you can open', () => {
    const live = el().querySelector<HTMLAnchorElement>('a.card.live')!;

    expect(live.textContent).toContain('Hisab Barabar');
    expect(live.getAttribute('href')).toBe('/apps/hisab-barabar');
  });

  it('lists the upcoming apps as coming soon, not as links', () => {
    const soon = Array.from(el().querySelectorAll('.card.soon'));

    expect(soon.length).toBeGreaterThanOrEqual(2);
    for (const card of soon) {
      expect(card.tagName).toBe('DIV');
      expect(card.textContent).toContain('Coming soon');
    }
  });

  for (const type of ['pointerenter', 'focusin', 'touchstart']) {
    it(`wakes labs-service when the Hisab Barabar card gets ${type}`, () => {
      el().querySelector('a.card.live')!.dispatchEvent(new Event(type));

      expect(warm).toHaveBeenCalledTimes(1);
    });
  }

  it('does not wake it for the apps that are only announced', () => {
    for (const card of Array.from(el().querySelectorAll('.card.soon'))) {
      for (const type of ['pointerenter', 'focusin', 'touchstart']) card.dispatchEvent(new Event(type));
    }

    expect(warm).not.toHaveBeenCalled();
  });
});

describe('AppsPageComponent with an app open', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'apps', component: AppsPageComponent, children: [{ path: 'hisab-barabar', component: OpenAppStub }] }]),
        { provide: AuthService, useValue: { isLoggedIn: signal(false), email: () => null, logout: () => Promise.resolve() } },
        { provide: LabsWarmupService, useValue: { warm: () => undefined } },
      ],
    });
  });

  it('shows the open app in the router outlet while the list stays on the page behind it', async () => {
    const harness = await RouterTestingHarness.create('/apps/hisab-barabar');
    const page: HTMLElement = harness.routeNativeElement!;

    expect(page.querySelector('.open-app')).not.toBeNull();
    expect(page.querySelector('a.card.live')).not.toBeNull();
  });

  it('shows no app when the address is just /apps', async () => {
    const harness = await RouterTestingHarness.create('/apps');

    expect(harness.routeNativeElement!.querySelector('.open-app')).toBeNull();
  });
});
