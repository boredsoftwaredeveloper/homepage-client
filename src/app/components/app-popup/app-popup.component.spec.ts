import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AppPopupComponent } from './app-popup.component';

@Component({
  standalone: true,
  imports: [AppPopupComponent],
  template: `
    <app-popup label="Hisab Barabar" [closeTo]="closeTo">
      <p class="inner">The app</p>
    </app-popup>
  `,
})
class HostComponent {
  closeTo = '/apps';
}

describe('AppPopupComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let navigate: jasmine.Spy;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
  });

  function open(): void {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  }

  const dialog = (): HTMLDialogElement => fixture.nativeElement.querySelector('dialog');

  it('opens as a modal dialog named after its label, with the app inside', () => {
    open();

    expect(dialog().open).toBeTrue();
    expect(dialog().matches(':modal')).toBeTrue();
    const title = dialog().querySelector('h2')!;
    expect(title.textContent).toContain('Hisab Barabar');
    expect(dialog().getAttribute('aria-labelledby')).toBe(title.id);
    expect(dialog().querySelector('.body .inner')).not.toBeNull();
  });

  it('closes by going back to the page behind it', () => {
    open();

    dialog().querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();

    expect(navigate).toHaveBeenCalledWith('/apps');
  });

  it('closes somewhere else when it is told to', () => {
    open();
    fixture.componentInstance.closeTo = '/elsewhere';
    fixture.changeDetectorRef.detectChanges();

    dialog().querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();

    expect(navigate).toHaveBeenCalledWith('/elsewhere');
  });

  it('hands Escape to the router instead of letting the browser close the dialog', () => {
    open();
    const cancel = new Event('cancel', { cancelable: true });

    dialog().dispatchEvent(cancel);

    expect(cancel.defaultPrevented).toBeTrue();
    expect(navigate).toHaveBeenCalledWith('/apps');
  });

  it('stays open when the dim area is clicked, so a half-filled form is not lost', () => {
    open();

    dialog().click();

    expect(navigate).not.toHaveBeenCalled();
    expect(dialog().open).toBeTrue();
  });

  it('closes the dialog and gives focus back to what opened it when it goes away', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    try {
      open();
      const shown = dialog();
      expect(document.activeElement).not.toBe(opener);

      fixture.destroy();

      expect(shown.open).toBeFalse();
      expect(document.activeElement).toBe(opener);
    } finally {
      opener.remove();
    }
  });
});
