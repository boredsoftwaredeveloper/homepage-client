import { AfterViewInit, Component, ElementRef, OnDestroy, inject, input, viewChild } from '@angular/core';
import { Router } from '@angular/router';

/**
 * The popup an application from the Applications page opens in. It is a native `<dialog>` shown with `showModal()`, so
 * the browser traps focus, makes the page behind inert and sends Escape here as a `cancel` event. Closing is a
 * navigation back to `closeTo`: the URL always says what is on screen, and Back closes the popup.
 *
 * Clicking the dim area does not close it, because that would throw away a half-filled form.
 */
@Component({
  selector: 'app-popup',
  standalone: true,
  templateUrl: './app-popup.component.html',
  styleUrl: './app-popup.component.scss',
})
export class AppPopupComponent implements AfterViewInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private dialogElement: HTMLDialogElement | null = null;
  private opener: HTMLElement | null = null;

  /** The popup's title, also its accessible name. */
  readonly label = input.required<string>();
  /** Where closing goes. */
  readonly closeTo = input('/apps');

  ngAfterViewInit(): void {
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.dialogElement = this.dialog().nativeElement;
    if (!this.dialogElement.open) {
      this.dialogElement.showModal();
    }
  }

  ngOnDestroy(): void {
    this.dialogElement?.close();
    // Angular removes the element before this runs, so the browser cannot hand focus back by itself.
    if (this.opener?.isConnected) {
      this.opener.focus();
    }
  }

  /** Escape: the router closes the popup, so the browser must not. */
  onCancel(event: Event): void {
    event.preventDefault();
    this.close();
  }

  close(): void {
    void this.router.navigateByUrl(this.closeTo());
  }
}
