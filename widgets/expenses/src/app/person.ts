import { Component, computed, inject, input } from '@angular/core';
import { HostContext } from './host-context';
import { PersonRef } from './models';
import { hueOf, initials, who } from './util';

@Component({
  selector: 'sw-person',
  template: `
    <span class="sw-avatar" [style.--h]="hue()" aria-hidden="true">{{ initials() }}</span>
    @if (!compact()) {
      <span class="sw-person-name">{{ label() }}</span>
      @if (hint()) {
        <span class="sw-muted sw-member-email">{{ hint() }}</span>
      }
    }
  `,
})
export class Person {
  private readonly ctx = inject(HostContext);
  readonly user = input.required<PersonRef>();
  /** The person's masked email, when they have one. */
  readonly hint = input<string | undefined>();
  readonly compact = input(false);

  readonly initials = computed(() => initials(this.user()));
  readonly hue = computed(() => hueOf(this.user().personId));
  readonly label = computed(() => who(this.user(), this.ctx.me()));
}

