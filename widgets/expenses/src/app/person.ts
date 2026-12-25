import { Component, computed, inject, input } from '@angular/core';
import { HostContext } from './host-context';
import { UserDto } from './models';
import { displayName, hueOf, initials } from './util';

@Component({
  selector: 'sw-person',
  template: `
    <span class="sw-avatar" [style.--h]="hue()" aria-hidden="true">{{ initials() }}</span>
    @if (!compact()) {
      <span class="sw-person-name">{{ label() }}</span>
      @if (!user().registered) {
        <span class="sw-tag" title="Added by email. They’ll see this group when they open the app.">invited</span>
      }
    }
  `,
})
export class Person {
  private readonly ctx = inject(HostContext);
  readonly user = input.required<UserDto>();
  readonly compact = input(false);

  readonly initials = computed(() => initials(this.user()));
  readonly hue = computed(() => hueOf(this.user().email));
  readonly label = computed(() => {
    const me = this.ctx.me();
    return me && me.id === this.user().id ? 'You' : displayName(this.user());
  });
}

