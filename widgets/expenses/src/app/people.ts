import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from './api';
import { GroupsStore } from './groups-store';
import { Modal } from './modal';
import { CurrencyNet, Person as PersonRecord } from './models';
import { MoneyPipe } from './money.pipe';
import { Person } from './person';
import { PersonFields, personInput } from './person-fields';
import { errorMessage } from './util';

type Filter = 'all' | 'owe' | 'owed' | 'settled';

/** The people you split with, and where each of them stands. */
@Component({
  selector: 'sw-people',
  imports: [MoneyPipe, Person, PersonFields, Modal, FormsModule],
  template: `
    <div class="sw-bar">
      <h1 class="sw-title">People</h1>
      <button type="button" class="sw-btn sw-btn-primary" (click)="openAdd()">+ Add person</button>
    </div>

    @if (error()) {
      <p class="sw-alert" role="alert">{{ error() }} <button type="button" class="sw-link" (click)="load()">Try again</button></p>
    }
    @if (balanceError()) {
      <p class="sw-alert" role="alert">{{ balanceError() }} <button type="button" class="sw-link" (click)="loadBalances()">Try again</button></p>
    }

    @if (rows(); as all) {
      @if (all.length === 0) {
        <div class="sw-empty">
          <p class="sw-empty-title">No people yet</p>
          <p class="sw-muted">Add the people you split with, then put them in groups. What you owe each other shows up here.</p>
          <button type="button" class="sw-btn sw-btn-primary" (click)="openAdd()">Add a person</button>
        </div>
      } @else {
        @if (store.totals().length) {
          <div class="sw-cards">
            @for (t of store.totals(); track t.currency) {
              <div class="sw-card sw-card-pos"><span class="sw-card-label">You are owed · {{ t.currency }}</span><span class="sw-card-value sw-num">{{ t.owedToMeMinor | money: t.currency }}</span></div>
              <div class="sw-card" [class.sw-card-neg]="t.iOweMinor > 0"><span class="sw-card-label">You owe · {{ t.currency }}</span><span class="sw-card-value sw-num">{{ t.iOweMinor | money: t.currency }}</span></div>
            }
          </div>
        }

        <input class="sw-input sw-search" type="search" placeholder="Search people" aria-label="Search people" [ngModel]="query()" (ngModelChange)="query.set($event)" />
        <div class="sw-seg sw-filter" role="group" aria-label="Filter people">
          @for (f of filters; track f.id) {
            <button type="button" class="sw-seg-btn" [class.sw-on]="filter() === f.id" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">{{ f.label }}</button>
          }
        </div>

        @if (visible().length === 0) {
          <div class="sw-empty sw-empty-tight"><p class="sw-muted">No one matches.</p></div>
        } @else {
          <ul class="sw-ledger">
            @for (r of visible(); track r.person.id) {
              <li class="sw-member">
                <sw-person [user]="r.ref" [hint]="r.person.emailMasked" />
                <span class="sw-row-side">
                  @for (b of r.owing; track b.currency) {
                    @if (b.netMinor > 0) {
                      <span class="sw-pill sw-pill-pos">is owed {{ b.netMinor | money: b.currency }}</span>
                    } @else {
                      <span class="sw-pill sw-pill-neg">owes {{ b.netMinor | money: b.currency }}</span>
                    }
                  } @empty {
                    @if (balancesLoaded()) {
                      <span class="sw-muted">settled up</span>
                    }
                  }
                </span>
                <span>
                  <button type="button" class="sw-link sw-link-gap" (click)="openEdit(r.person)">Edit</button>
                  <button type="button" class="sw-link sw-link-danger" (click)="confirming.set(r.person.id); rowError.set(null)">Delete</button>
                </span>
                @if (confirming() === r.person.id) {
                  <span class="sw-confirm" role="alert">
                    Delete {{ r.person.name }}?
                    <button type="button" class="sw-btn sw-btn-danger" (click)="remove(r.person)">Delete</button>
                    <button type="button" class="sw-btn" (click)="confirming.set(null)">Keep</button>
                  </span>
                }
              </li>
            }
          </ul>
          @if (rowError()) {
            <p class="sw-field-error" role="alert">{{ rowError() }}</p>
          }
        }
      }
    } @else if (!error()) {
      <p class="sw-muted" role="status">Loading people…</p>
    }

    @if (adding() || editing()) {
      <sw-modal [title]="editing() ? 'Edit person' : 'Add a person'" (closed)="closeForm()">
        <form ngNoForm class="sw-form" (submit)="save($event)">
          <sw-person-fields [(name)]="draftName" [(email)]="draftEmail" [emailHint]="editing()?.emailMasked ?? ''" />
          @if (editing()?.emailMasked) {
            <label class="sw-check">
              <input type="checkbox" [ngModel]="removeEmail()" (ngModelChange)="removeEmail.set($event)" />
              <span>Remove their email</span>
            </label>
          }
          <p class="sw-hint">{{ editing() ? 'Leave the email empty to keep the one on file.' : 'The email is optional, and it is always shown masked.' }}</p>
          @if (formError()) {
            <p class="sw-alert" role="alert">{{ formError() }}</p>
          }
          <div class="sw-actions">
            <button type="button" class="sw-btn" (click)="closeForm()">Cancel</button>
            <button type="submit" class="sw-btn sw-btn-primary" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save' }}</button>
          </div>
        </form>
      </sw-modal>
    }
  `,
})
export class People {
  private readonly api = inject(Api);
  readonly store = inject(GroupsStore);

  private readonly people = signal<PersonRecord[] | null>(null);
  private readonly balances = signal<ReadonlyMap<string, CurrencyNet[]> | null>(null);
  /** False until the server's numbers are in, so a row is not called "settled up" before anyone knows. */
  readonly balancesLoaded = computed(() => this.balances() !== null);
  readonly error = signal<string | null>(null);
  readonly balanceError = signal<string | null>(null);
  readonly query = signal('');
  readonly filter = signal<Filter>('all');
  readonly filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'owe', label: 'Owe' },
    { id: 'owed', label: 'Owed' },
    { id: 'settled', label: 'Settled' },
  ];

  readonly confirming = signal<string | null>(null);
  readonly rowError = signal<string | null>(null);

  readonly adding = signal(false);
  readonly editing = signal<PersonRecord | null>(null);
  readonly draftName = signal('');
  readonly draftEmail = signal('');
  readonly removeEmail = signal(false);
  readonly formError = signal<string | null>(null);
  readonly saving = signal(false);

  /** Everyone but you, each with their net per currency (zero left out), as the server worked it out: negative owes, positive is owed. */
  readonly rows = computed(() => {
    const people = this.people();
    if (!people) return null;
    const balances = this.balances();
    return people
      .filter((p) => !p.isSelf)
      .map((p) => {
        const nets = balances?.get(p.id) ?? [];
        return { person: p, ref: { personId: p.id, name: p.name }, nets, owing: nets.filter((n) => n.netMinor !== 0) };
      });
  });

  readonly visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    const flt = this.filter();
    return (this.rows() ?? []).filter((r) => {
      const match =
        flt === 'all' ||
        (flt === 'owed' && r.nets.some((n) => n.netMinor > 0)) ||
        (flt === 'owe' && r.nets.some((n) => n.netMinor < 0)) ||
        (flt === 'settled' && r.nets.every((n) => n.netMinor === 0));
      return match && (!q || r.person.name.toLowerCase().includes(q) || (r.person.emailMasked ?? '').toLowerCase().includes(q));
    });
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.error.set(null);
    this.api.people().subscribe({
      next: (p) => this.people.set(p),
      error: (e) => this.error.set(errorMessage(e)),
    });
    this.loadBalances();
    this.store.ensureLoaded();
  }

  /** What you owe each other needs the server's numbers, so it can fail while the list itself loads. */
  loadBalances(): void {
    this.balanceError.set(null);
    this.api.peopleBalances().subscribe({
      next: (r) => this.balances.set(new Map(r.people.map((p) => [p.personId, p.byCurrency]))),
      error: (e) => this.balanceError.set(errorMessage(e)),
    });
  }

  openAdd(): void {
    this.draftName.set('');
    this.draftEmail.set('');
    this.removeEmail.set(false);
    this.formError.set(null);
    this.adding.set(true);
  }

  openEdit(person: PersonRecord): void {
    this.draftName.set(person.name);
    this.draftEmail.set('');
    this.removeEmail.set(false);
    this.formError.set(null);
    this.editing.set(person);
  }

  closeForm(): void {
    this.adding.set(false);
    this.editing.set(null);
  }

  /** An empty email keeps the one on file when editing; "Remove their email" sends null. */
  save(event: Event): void {
    event.preventDefault();
    const parsed = personInput(this.draftName(), this.draftEmail());
    if ('error' in parsed) {
      this.formError.set(parsed.error);
      return;
    }
    this.formError.set(null);
    this.saving.set(true);
    const editing = this.editing();
    const call = editing
      ? this.api.updatePerson(editing.id, this.removeEmail() ? { name: parsed.value.name, email: null } : parsed.value)
      : this.api.createPerson(parsed.value);
    call.subscribe({
      next: () => {
        this.saving.set(false);
        this.closeForm();
        this.load();
      },
      error: (e) => {
        this.saving.set(false);
        this.formError.set(errorMessage(e));
      },
    });
  }

  remove(person: PersonRecord): void {
    this.api.deletePerson(person.id).subscribe({
      next: () => {
        this.confirming.set(null);
        this.load();
      },
      error: (e) => {
        this.confirming.set(null);
        this.rowError.set(errorMessage(e));
      },
    });
  }
}
