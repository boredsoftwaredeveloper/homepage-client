import { createApplication } from '@angular/platform-browser';
import { createCustomElement } from '@angular/elements';
import { appConfig } from './app/app.config';
import { Widget } from './app/widget';

/**
 * Registers <split-expenses>. The host page only needs to load this script;
 * Angular, styles and templates are all inside the bundle.
 */
(async () => {
  const app = await createApplication(appConfig);
  if (!customElements.get('split-expenses')) {
    customElements.define('split-expenses', createCustomElement(Widget, { injector: app.injector }));
  }
})().catch((err) => console.error('Could not start the expense splitter', err));
