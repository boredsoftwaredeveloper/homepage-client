import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Modal } from './modal';

describe('Modal', () => {
  let fixture: ComponentFixture<Modal>;
  let closed: number;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    fixture = TestBed.createComponent(Modal);
    fixture.componentRef.setInput('title', 'Add an expense');
    closed = 0;
    fixture.componentInstance.closed.subscribe(() => closed++);
    fixture.detectChanges();
  });

  const dialog = (): HTMLElement => fixture.nativeElement.querySelector('.sw-dialog');

  it('closes on Escape and keeps the key to itself, so a popup around the widget stays open', () => {
    const outside = vi.fn();
    fixture.nativeElement.addEventListener('keydown', outside);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    dialog().dispatchEvent(escape);

    expect(closed).toBe(1);
    expect(escape.defaultPrevented).toBe(true);
    expect(outside).not.toHaveBeenCalled();
  });

  it('closes from the close button and from the dim area, but not from a click inside the dialog', () => {
    fixture.nativeElement.querySelector('button[aria-label="Close"]').click();
    expect(closed).toBe(1);

    fixture.nativeElement.querySelector('.sw-backdrop').click();
    expect(closed).toBe(2);

    dialog().click();
    expect(closed).toBe(2);
  });
});
