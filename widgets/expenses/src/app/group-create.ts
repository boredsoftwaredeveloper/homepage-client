import { Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { concatMap, from, map, switchMap, tap, toArray } from 'rxjs';
import { Api } from './api';
import { HostContext } from './host-context';
import { GroupDetail, MAX_NAME_LENGTH, Person as PersonRecord, PersonInput } from './models';
import { Modal } from './modal';
import { Person } from './person';
import { PersonFields, personInput } from './person-fields';
import { CURRENCIES, errorMessage } from './util';

@Component({
  selector: 'sw-group-create',
  imports: [FormsModule, Modal, Person, PersonFields],
  template: `
    <sw-modal title="New group" (closed)="closed.emit()">
      <form ngNoForm class="sw-form" (submit)="save($event)">
        <label class="sw-field">
          <span>Group name</span>
          <input class="sw-input" [ngModel]="name()" (ngModelChange)="name.set($event)" [attr.maxlength]="nameMax" placeholder="Goa trip, Flat 4B, Team lunch" />
        </label>

        <label class="sw-field">
          <span>Currency</span>
          <select class="sw-input" [ngModel]="currency()" (ngModelChange)="currency.set($event)">
            @for (c of currencies; track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select>
        </label>

        <fieldset class="sw-field sw-fieldset">
          <legend>Add people</legend>
          @if (known().length) {
            <ul class="sw-ledger sw-split-list">
              @for (p of known(); track p.id) {
                <li class="sw-split-row">
                  <label class="sw-check">
                    <input type="checkbox" [ngModel]="picked().has(p.id)" (ngModelChange)="pick(p.id, $event)" [attr.aria-label]="'Add ' + p.ref.name" />
                    <sw-person [user]="p.ref" [hint]="p.hint" />
                  </label>
                </li>
              }
            </ul>
          }
          @if (peopleError()) {
            <p class="sw-field-error" role="alert">{{ peopleError() }}</p>
          }
          <div (keydown.enter)="queueNew($event)">
            <sw-person-fields [(name)]="newName" [(email)]="newEmail" />
          </div>
          <div class="sw-actions">
            <button type="button" class="sw-btn" (click)="queueNew()">Add a new person</button>
          </div>
          @if (personError()) {
            <p class="sw-field-error" role="alert">{{ personError() }}</p>
          }
          @if (fresh().length) {
            <ul class="sw-chips">
              @for (f of fresh(); track f) {
                <li class="sw-chip">
                  {{ f.name }}
                  <button type="button" class="sw-chip-x" [attr.aria-label]="'Remove ' + f.name" (click)="unqueue(f)">✕</button>
                </li>
              }
            </ul>
          }
          <p class="sw-hint">You’re added automatically.</p>
        </fieldset>

        @if (error()) {
          <p class="sw-alert" role="alert">{{ error() }}</p>
        }
        <div class="sw-actions">
          <button type="button" class="sw-btn" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="sw-btn sw-btn-primary" [disabled]="saving()">{{ saving() ? 'Creating…' : 'Create group' }}</button>
        </div>
      </form>
    </sw-modal>
  `,
})
export class GroupCreate {
  private readonly api = inject(Api);
  private readonly ctx = inject(HostContext);

  readonly closed = output<void>();
  readonly created = output<GroupDetail>();

  readonly currencies = CURRENCIES;
  readonly nameMax = MAX_NAME_LENGTH;
  readonly name = signal('');
  readonly currency = signal(this.ctx.newGroupCurrency());
  private readonly people = signal<PersonRecord[]>([]);
  /** The people you already have, except yourself (you are added automatically). */
  readonly known = computed(() =>
    this.people()
      .filter((p) => !p.isSelf)
      .map((p) => ({ id: p.id, hint: p.emailMasked, ref: { personId: p.id, name: p.name } })),
  );
  readonly picked = signal<ReadonlySet<string>>(new Set());
  /** People typed in here that do not exist yet: they are created when the group is. */
  readonly fresh = signal<PersonInput[]>([]);
  readonly newName = signal('');
  readonly newEmail = signal('');
  readonly personError = signal<string | null>(null);
  readonly peopleError = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  constructor() {
    this.api.people().subscribe({
      next: (p) => this.people.set(p),
      error: (e) => this.peopleError.set(errorMessage(e)),
    });
  }

  pick(id: string, checked: boolean): void {
    this.picked.update((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** Adds the typed person to the new people. Returns false, saying why, when what is typed is not a person. */
  queueNew(event?: Event): boolean {
    event?.preventDefault();
    if (!this.newName().trim() && !this.newEmail().trim()) return true;
    const parsed = personInput(this.newName(), this.newEmail());
    if ('error' in parsed) {
      this.personError.set(parsed.error);
      return false;
    }
    this.fresh.update((list) => [...list, parsed.value]);
    this.newName.set('');
    this.newEmail.set('');
    this.personError.set(null);
    return true;
  }

  unqueue(person: PersonInput): void {
    this.fresh.update((list) => list.filter((p) => p !== person));
  }

  /** New people first, one after the other; then the group, with the owner added by the server. */
  save(event: Event): void {
    event.preventDefault();
    if (!this.queueNew()) return;
    const name = this.name().trim();
    if (!name) {
      this.error.set('Give the group a name.');
      return;
    }
    this.error.set(null);
    this.saving.set(true);
    from(this.fresh())
      .pipe(
        concatMap((input) => this.api.createPerson(input).pipe(map((person) => ({ input, person })))),
        // A person who was created is kept even if a later step fails, so trying again does not create them twice.
        tap(({ input, person }) => this.adopt(input, person)),
        toArray(),
        switchMap(() => this.api.createGroup({ name, currency: this.currency(), memberIds: [...this.picked()] })),
      )
      .subscribe({
        next: (g) => this.created.emit(g),
        error: (e) => {
          this.error.set(errorMessage(e));
          this.saving.set(false);
        },
      });
  }

  private adopt(input: PersonInput, person: PersonRecord): void {
    this.fresh.update((list) => list.filter((p) => p !== input));
    this.picked.update((current) => new Set(current).add(person.id));
    this.people.update((list) => [person, ...list]);
  }
}
