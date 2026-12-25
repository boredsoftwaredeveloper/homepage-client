import type { ComponentFixture } from '@angular/core/testing';

/** Small DOM helpers for the component specs: they act on the page the way a person does, so ngModel hears them. */

/** Types into an input, or picks an option of a select. */
export function type(el: Element | null, value: string): void {
  if (!el) throw new Error('There is no such field on the page.');
  const field = el as HTMLInputElement | HTMLSelectElement;
  field.value = value;
  field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

export function check(el: Element | null, checked = true): void {
  if (!el) throw new Error('There is no such checkbox on the page.');
  (el as HTMLInputElement).checked = checked;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

export function click(el: Element | null): void {
  if (!el) throw new Error('There is nothing to click on the page.');
  (el as HTMLElement).click();
}

/** The button whose text is exactly `text`. */
export function button(root: ParentNode, text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
  if (!found) throw new Error(`No button "${text}". The buttons are: ${[...root.querySelectorAll('button')].map((b) => `"${b.textContent?.trim()}"`).join(', ')}`);
  return found;
}

/** The text of the page, with the white space squeezed, for sentences that are split over several elements. */
export function textOf(root: ParentNode | null): string {
  return ((root as HTMLElement | null)?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** Lets signals, effects and microtasks settle, then renders. */
export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}
