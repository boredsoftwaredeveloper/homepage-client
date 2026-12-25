import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

/** Loads a same-origin script once and remembers the result, so revisiting a page does not add a second tag. */
@Injectable({ providedIn: 'root' })
export class ScriptLoaderService {
  private readonly document = inject(DOCUMENT);
  private readonly loaded = new Map<string, Promise<void>>();

  load(src: string): Promise<void> {
    const existing = this.loaded.get(src);
    if (existing) return existing;

    const promise = new Promise<void>((resolve, reject) => {
      const script = this.document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        // Forget the failure so a retry (or a later visit) tries again.
        this.loaded.delete(src);
        reject(new Error(`Could not load ${src}`));
      };
      this.document.head.appendChild(script);
    });
    this.loaded.set(src, promise);
    return promise;
  }
}
