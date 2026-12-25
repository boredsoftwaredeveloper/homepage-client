import { Injectable, signal } from '@angular/core';

export type Tab = 'home' | 'activity' | 'groups' | 'friends' | 'profile';

/**
 * In-widget navigation. We deliberately avoid the Angular Router so the widget
 * never touches the host page's URL or history.
 */
@Injectable({ providedIn: 'root' })
export class Nav {
  readonly tab = signal<Tab>('home');
  /** The group open in the Groups tab, or null for the list on its own. */
  readonly groupId = signal<number | null>(null);

  toTab(tab: Tab): void {
    this.tab.set(tab);
    if (tab !== 'groups') this.groupId.set(null);
  }

  toGroups(): void {
    this.tab.set('groups');
    this.groupId.set(null);
  }

  toGroup(id: number): void {
    this.tab.set('groups');
    this.groupId.set(id);
  }
}
