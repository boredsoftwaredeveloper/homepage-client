import { AfterViewInit, Component, ElementRef, input, output, viewChild } from '@angular/core';

@Component({
  selector: 'sw-modal',
  template: `
    <div class="sw-backdrop" (click)="onBackdrop($event)">
      <div
        #dialog
        class="sw-dialog"
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        [attr.aria-label]="title()"
        (keydown.escape)="onEscape($event)"
      >
        <header class="sw-dialog-head">
          <h2 class="sw-dialog-title">{{ title() }}</h2>
          <button type="button" class="sw-icon-btn" aria-label="Close" (click)="closed.emit()">✕</button>
        </header>
        <div class="sw-dialog-body"><ng-content /></div>
      </div>
    </div>
  `,
})
export class Modal implements AfterViewInit {
  readonly title = input.required<string>();
  readonly closed = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLElement>>('dialog');

  ngAfterViewInit(): void {
    const el = this.dialog().nativeElement;
    // Prefer the first field so people can start typing straight away.
    (el.querySelector<HTMLElement>('input, select, textarea') ?? el).focus();
  }

  onBackdrop(e: MouseEvent): void {
    if (e.target === e.currentTarget) this.closed.emit();
  }

  /** Escape closes this dialog only: the widget can sit inside a popup of its host page, which must stay open. */
  onEscape(e: Event): void {
    e.preventDefault();
    e.stopPropagation();
    this.closed.emit();
  }
}
