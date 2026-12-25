import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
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
