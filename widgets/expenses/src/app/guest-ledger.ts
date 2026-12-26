import { HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import {
  ExpenseInput,
  GuestOwed,
  MAX_DESCRIPTION_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_NAME_LENGTH,
  Me,
  SettlementInput,
  SplitType,
} from './models';
import { computeRequest } from './guest-calculator';
import { MAX_AMOUNT_MINOR } from './money';
import { DATE_WINDOW, EMAIL_RE } from './util';

/** The old engine's key (`sw-guest-v1`) is ignored: its data has another shape and is not carried over. */
export const GUEST_STORAGE_KEY = 'sw-guest-v2';

/** What a guest can hold (the contract's x-limits.guest). The ledger says so itself instead of letting the server refuse. */
export const GUEST_LIMITS = {
  people: 15,
  groups: 5,
  membersPerGroup: 15,
  expenses: 150,
  settlements: 75,
  bodyBytes: 131_072,
} as const;

const STALE = 'This was changed after you read it. Reload and try again.';
const REASONS = { 400: 'Bad Request', 404: 'Not Found', 409: 'Conflict' } as const;

/** A failure shaped like the server's: an HTTP error carrying the contract's error body, so screens treat it the same. */
export function ledgerError(status: keyof typeof REASONS, message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, statusText: REASONS[status], error: { status, error: REASONS[status], message } });
}

function bad(message: string): never {
  throw ledgerError(400, message);
}
function notFound(message: string): never {
  throw ledgerError(404, message);
}
function conflict(message: string): never {
  throw ledgerError(409, message);
}

export interface GuestPerson {
  /** The label the calculators know the person by. A random UUID. */
  ref: string;
  name: string;
  /** Kept for a later sign-in. Never sent to the calculators, and shown masked. */
  email?: string;
  /** Order of creation (the ledger version when it was added), for newest-first lists. */
  seq: number;
}

export interface GuestGroupRecord {
  ref: string;
  name: string;
  currency: string;
  memberRefs: string[];
  version: number;
  seq: number;
}

export interface GuestSplitRecord {
  ref: string;
  /** What was typed: null for EQUAL, minor units for EXACT, basis points for PERCENT, a count for SHARES. */
  value: number | null;
  /** What the calculator said this person owes. */
  owedMinor: number;
}

export interface GuestExpenseRecord {
  ref: string;
  groupRef: string;
  description: string;
  amountMinor: number;
  paidByRef: string;
  splitType: SplitType;
  date: string;
  version: number;
  seq: number;
  createdAt: string;
  splits: GuestSplitRecord[];
}

export interface GuestSettlementRecord {
  ref: string;
  groupRef: string;
  fromRef: string;
  toRef: string;
  amountMinor: number;
  date: string;
  seq: number;
  createdAt: string;
}

export interface GuestState {
  /** Goes up with every change. The calculator's answer for a version is kept until the version moves. */
  version: number;
  selfRef: string;
  defaultCurrency: string | null;
  /** Includes the guest's own person (`selfRef`), whose name is the label. */
  people: GuestPerson[];
  groups: GuestGroupRecord[];
  expenses: GuestExpenseRecord[];
  settlements: GuestSettlementRecord[];
}

const newRef = (): string => crypto.randomUUID();

function freshState(version: number): GuestState {
  const selfRef = newRef();
  return {
    version,
    selfRef,
    defaultCurrency: null,
    people: [{ ref: selfRef, name: 'You', seq: 0 }],
    groups: [],
    expenses: [],
    settlements: [],
  };
}

function looksLikeLedger(value: unknown): value is GuestState {
  const s = value as Partial<GuestState> | null;
  return (
    !!s &&
    typeof s.version === 'number' &&
    typeof s.selfRef === 'string' &&
    Array.isArray(s.people) &&
    s.people.some((p) => p.ref === s.selfRef) &&
    Array.isArray(s.groups) &&
    Array.isArray(s.expenses) &&
    Array.isArray(s.settlements)
  );
}

// ---- Rules the contract states for text, so a guest gets the server's answers ---------------------------------------

const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F]/;

function plainText(value: unknown, max: number, blank: string, tooLong: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) bad(blank);
  if (text.length > max) bad(tooLong);
  if (CONTROL_CHARACTERS.test(text)) bad('That contains characters that can’t be used.');
  return text;
}

const personName = (v: unknown): string =>
  plainText(v, MAX_NAME_LENGTH, 'Give the person a name.', `A name can have up to ${MAX_NAME_LENGTH} characters.`);
const groupName = (v: unknown): string =>
  plainText(v, MAX_NAME_LENGTH, 'Give the group a name.', `A group name can have up to ${MAX_NAME_LENGTH} characters.`);
const description = (v: unknown): string =>
  plainText(v, MAX_DESCRIPTION_LENGTH, 'Add a description.', `A description can have up to ${MAX_DESCRIPTION_LENGTH} characters.`);

/** No email (undefined, null or blank) is fine; one that is typed has to be an address. */
function optionalEmail(value: string | null | undefined): string | undefined {
  const text = (value ?? '').trim();
  if (!text) return undefined;
  if (text.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(text)) bad(`“${text}” isn’t a valid email address.`);
  return text;
}

function currencyCode(value: unknown): string {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return /^[A-Z]{3}$/.test(code) ? code : bad('Use a three-letter currency code, like USD.');
}

function validDate(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value) {
      return value >= DATE_WINDOW.min && value <= DATE_WINDOW.max
        ? value
        : bad(`Pick a date from ${DATE_WINDOW.min} to ${DATE_WINDOW.max}.`);
    }
  }
  return bad('Pick a valid date.');
}

const newestFirst = <T extends { date: string; seq: number }>(a: T, b: T): number => b.date.localeCompare(a.date) || b.seq - a.seq;

// ---- Lookups inside one state -----------------------------------------------------------------------------------------

const selfOf = (s: GuestState): GuestPerson => s.people.find((p) => p.ref === s.selfRef) as GuestPerson;

function personIn(s: GuestState, ref: string): GuestPerson {
  return s.people.find((p) => p.ref === ref) ?? notFound('That person doesn’t exist.');
}

function groupIn(s: GuestState, ref: string): GuestGroupRecord {
  return s.groups.find((g) => g.ref === ref) ?? notFound('That group doesn’t exist.');
}

function expenseIn(s: GuestState, groupRef: string, ref: string): GuestExpenseRecord {
  return s.expenses.find((e) => e.ref === ref && e.groupRef === groupRef) ?? notFound('That expense doesn’t exist.');
}

const groupHasMoney = (s: GuestState, groupRef: string): boolean =>
  s.expenses.some((e) => e.groupRef === groupRef) || s.settlements.some((x) => x.groupRef === groupRef);

/** An expense's own rules, checked against one state: its group, who is in it, the amount, the date. */
function checkedExpense(s: GuestState, groupRef: string, input: ExpenseInput): { description: string; date: string } {
  const group = groupIn(s, groupRef);
  const text = description(input.description);
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) bad('The amount must be greater than zero.');
  if (input.amountMinor > MAX_AMOUNT_MINOR) bad('That amount is too large.');
  const date = validDate(input.date);
  if (input.splits.length === 0) bad('Choose at least one person to split with.');
  const inGroup = (ref: string): void => {
    personIn(s, ref);
    if (!group.memberRefs.includes(ref)) bad('Everyone in an expense has to be a member of the group.');
  };
  inGroup(input.paidByPersonId);
  const seen = new Set<string>();
  for (const split of input.splits) {
    inGroup(split.personId);
    if (seen.has(split.personId)) bad('Each person can appear only once in the split.');
    seen.add(split.personId);
    if (split.value != null && !Number.isInteger(split.value)) bad('Amounts, percentages and shares are whole numbers.');
  }
  return { description: text, date };
}

/** What each participant owes, in the order of the split, as the calculator answered it. */
function owedInOrder(input: ExpenseInput, owed: GuestOwed[]): number[] {
  const byRef = new Map(owed.map((o) => [o.ref, o.owedMinor]));
  return input.splits.map((s) => byRef.get(s.personId) ?? bad('The calculator did not answer for everyone in the expense.'));
}

function expenseRoom(s: GuestState): void {
  if (s.expenses.length >= GUEST_LIMITS.expenses) conflict(`A guest can add up to ${GUEST_LIMITS.expenses} expenses.`);
}

/**
 * The guest's own ledger, in this browser tab only (sessionStorage): people, groups, expenses and payments, as the v1
 * contract describes them. It only stores, checks the caps and returns what it holds. Every number (what each person
 * owes, balances, debts) is the calculators' job, so nothing here adds up or divides money.
 */
@Injectable({ providedIn: 'root' })
export class GuestLedger {
  private state: GuestState = this.load();

  /** The ledger as stored. Read it; change it only through the methods below. */
  get data(): Readonly<GuestState> {
    return this.state;
  }

  hasMoney(): boolean {
    return this.state.expenses.length > 0 || this.state.settlements.length > 0;
  }

  groupHasMoney(groupRef: string): boolean {
    return groupHasMoney(this.state, groupRef);
  }

  /** Forgets everything. The version keeps counting up, so no old answer of the calculator can match the new ledger. */
  reset(): void {
    this.state = freshState(this.state.version + 1);
    this.save();
  }

  // ---- me ---------------------------------------------------------------------------------------------------------------

  me(): Me {
    return { selfPersonId: this.state.selfRef, label: selfOf(this.state).name, defaultCurrency: this.state.defaultCurrency };
  }

  updateMe(label: string, defaultCurrency: string): Me {
    const name = personName(label);
    const currency = currencyCode(defaultCurrency);
    this.change((draft) => {
      selfOf(draft).name = name;
      draft.defaultCurrency = currency;
    });
    return this.me();
  }

  // ---- people -----------------------------------------------------------------------------------------------------------

  addPerson(name: string, email?: string | null): GuestPerson {
    const clean = personName(name);
    const address = optionalEmail(email);
    return this.change((draft) => {
      if (draft.people.length >= GUEST_LIMITS.people) conflict(`A guest can have up to ${GUEST_LIMITS.people} people, you included.`);
      const person: GuestPerson = { ref: newRef(), name: clean, seq: draft.version };
      if (address) person.email = address;
      draft.people.push(person);
      return person;
    });
  }

  /** `email` left out keeps the stored address, null removes it, an address replaces it. */
  updatePerson(ref: string, name: string, email?: string | null): GuestPerson {
    const clean = personName(name);
    const address = optionalEmail(email);
    return this.change((draft) => {
      const person = personIn(draft, ref);
      if (ref === draft.selfRef) conflict('Change your own name in Profile.');
      person.name = clean;
      if (email !== undefined) {
        if (address) person.email = address;
        else delete person.email;
      }
      return person;
    });
  }

  deletePerson(ref: string): void {
    this.change((draft) => {
      personIn(draft, ref);
      if (ref === draft.selfRef) conflict('You can’t delete yourself.');
      if (draft.groups.some((g) => g.memberRefs.includes(ref))) conflict('Remove them from their groups first.');
      draft.people = draft.people.filter((p) => p.ref !== ref);
    });
  }

  // ---- groups -----------------------------------------------------------------------------------------------------------

  group(ref: string): GuestGroupRecord {
    return groupIn(this.state, ref);
  }

  /** The guest's own person is always a member, first. */
  addGroup(name: string, currency: string, memberRefs: string[]): GuestGroupRecord {
    const clean = groupName(name);
    const code = currencyCode(currency);
    return this.change((draft) => {
      if (draft.groups.length >= GUEST_LIMITS.groups) conflict(`A guest can have up to ${GUEST_LIMITS.groups} groups.`);
      const members = [draft.selfRef];
      for (const ref of memberRefs) {
        personIn(draft, ref);
        if (!members.includes(ref)) members.push(ref);
      }
      if (members.length > GUEST_LIMITS.membersPerGroup) conflict(`A group holds up to ${GUEST_LIMITS.membersPerGroup} people for a guest.`);
      const group: GuestGroupRecord = { ref: newRef(), name: clean, currency: code, memberRefs: members, version: 0, seq: draft.version };
      draft.groups.push(group);
      return group;
    });
  }

  updateGroup(ref: string, name: string, currency: string, version: number): GuestGroupRecord {
    const clean = groupName(name);
    const code = currencyCode(currency);
    return this.change((draft) => {
      const group = groupIn(draft, ref);
      if (group.version !== version) conflict(STALE);
      if (code !== group.currency && groupHasMoney(draft, ref)) {
        conflict('The currency can’t change once the group has expenses or payments. Create a new group instead.');
      }
      group.name = clean;
      group.currency = code;
      group.version += 1;
      return group;
    });
  }

  /** With its expenses and payments. Whether that is allowed (settled up, or forced) is for the caller to decide. */
  deleteGroup(ref: string): void {
    this.change((draft) => {
      groupIn(draft, ref);
      draft.expenses = draft.expenses.filter((e) => e.groupRef !== ref);
      draft.settlements = draft.settlements.filter((s) => s.groupRef !== ref);
      draft.groups = draft.groups.filter((g) => g.ref !== ref);
    });
  }

  /** Adding someone who is already in changes nothing. */
  addMember(groupRef: string, personRef: string): GuestGroupRecord {
    return this.change((draft) => {
      const group = groupIn(draft, groupRef);
      personIn(draft, personRef);
      if (!group.memberRefs.includes(personRef)) {
        if (group.memberRefs.length >= GUEST_LIMITS.membersPerGroup) {
          conflict(`A group holds up to ${GUEST_LIMITS.membersPerGroup} people for a guest.`);
        }
        group.memberRefs.push(personRef);
      }
      return group;
    });
  }

  removeMember(groupRef: string, personRef: string): void {
    this.change((draft) => {
      const group = groupIn(draft, groupRef);
      if (!group.memberRefs.includes(personRef)) notFound('That person isn’t in this group.');
      const involved =
        draft.expenses.some((e) => e.groupRef === groupRef && (e.paidByRef === personRef || e.splits.some((s) => s.ref === personRef))) ||
        draft.settlements.some((s) => s.groupRef === groupRef && (s.fromRef === personRef || s.toRef === personRef));
      if (involved) conflict('They still have expenses or payments in this group.');
      group.memberRefs = group.memberRefs.filter((ref) => ref !== personRef);
    });
  }

  // ---- expenses ---------------------------------------------------------------------------------------------------------

  /** Newest first. */
  expenses(groupRef: string): GuestExpenseRecord[] {
    groupIn(this.state, groupRef);
    return this.state.expenses.filter((e) => e.groupRef === groupRef).sort(newestFirst);
  }

  /**
   * Throws what saving this expense would throw, without changing anything, so a calculator call is not spent on one that
   * cannot be saved. `replacing` is the expense being edited: an edit does not need room for one more.
   */
  checkExpense(groupRef: string, input: ExpenseInput, replacing?: string): void {
    checkedExpense(this.state, groupRef, input);
    if (replacing === undefined) expenseRoom(this.state);
  }

  addExpense(groupRef: string, input: ExpenseInput, owed: GuestOwed[]): GuestExpenseRecord {
    return this.change((draft) => {
      const checked = checkedExpense(draft, groupRef, input);
      expenseRoom(draft);
      const amounts = owedInOrder(input, owed);
      const expense: GuestExpenseRecord = {
        ref: newRef(),
        groupRef,
        description: checked.description,
        amountMinor: input.amountMinor,
        paidByRef: input.paidByPersonId,
        splitType: input.splitType,
        date: checked.date,
        version: 0,
        seq: draft.version,
        createdAt: new Date().toISOString(),
        splits: input.splits.map((s, i) => ({ ref: s.personId, value: s.value ?? null, owedMinor: amounts[i] })),
      };
      draft.expenses.push(expense);
      return expense;
    });
  }

  updateExpense(groupRef: string, ref: string, input: ExpenseInput, owed: GuestOwed[], version: number): GuestExpenseRecord {
    return this.change((draft) => {
      const expense = expenseIn(draft, groupRef, ref);
      if (expense.version !== version) conflict(STALE);
      const checked = checkedExpense(draft, groupRef, input);
      const amounts = owedInOrder(input, owed);
      expense.description = checked.description;
      expense.amountMinor = input.amountMinor;
      expense.paidByRef = input.paidByPersonId;
      expense.splitType = input.splitType;
      expense.date = checked.date;
      expense.splits = input.splits.map((s, i) => ({ ref: s.personId, value: s.value ?? null, owedMinor: amounts[i] }));
      expense.version += 1;
      return expense;
    });
  }

  /** Throws the way updateExpense would for a stale version, so the caller can stop before asking the calculator. */
  checkExpenseVersion(groupRef: string, ref: string, version: number): void {
    if (expenseIn(this.state, groupRef, ref).version !== version) conflict(STALE);
  }

  deleteExpense(groupRef: string, ref: string): void {
    this.change((draft) => {
      expenseIn(draft, groupRef, ref);
      draft.expenses = draft.expenses.filter((e) => !(e.ref === ref && e.groupRef === groupRef));
    });
  }

  // ---- payments ---------------------------------------------------------------------------------------------------------

  /** Newest first. */
  settlements(groupRef: string): GuestSettlementRecord[] {
    groupIn(this.state, groupRef);
    return this.state.settlements.filter((s) => s.groupRef === groupRef).sort(newestFirst);
  }

  addSettlement(groupRef: string, input: SettlementInput): GuestSettlementRecord {
    return this.change((draft) => {
      const group = groupIn(draft, groupRef);
      for (const ref of [input.fromPersonId, input.toPersonId]) {
        personIn(draft, ref);
        if (!group.memberRefs.includes(ref)) bad('Both people have to be members of the group.');
      }
      if (input.fromPersonId === input.toPersonId) bad('Choose two different people.');
      if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) bad('The amount must be greater than zero.');
      if (input.amountMinor > MAX_AMOUNT_MINOR) bad('That amount is too large.');
      const date = validDate(input.date);
      if (draft.settlements.length >= GUEST_LIMITS.settlements) conflict(`A guest can record up to ${GUEST_LIMITS.settlements} payments.`);
      const settlement: GuestSettlementRecord = {
        ref: newRef(),
        groupRef,
        fromRef: input.fromPersonId,
        toRef: input.toPersonId,
        amountMinor: input.amountMinor,
        date,
        seq: draft.version,
        createdAt: new Date().toISOString(),
      };
      draft.settlements.push(settlement);
      return settlement;
    });
  }

  // ---- storage ----------------------------------------------------------------------------------------------------------

  /**
   * Applies one change to a copy, so a change that fails part-way leaves the ledger as it was, and keeps it only if the
   * calculator would still accept the ledger (a request is capped at 128 KB, which wide expenses can reach first).
   */
  private change<T>(mutate: (draft: GuestState) => T): T {
    const draft = JSON.parse(JSON.stringify(this.state)) as GuestState;
    draft.version += 1;
    const result = mutate(draft);
    const size = JSON.stringify(computeRequest(draft)).length;
    if (size > GUEST_LIMITS.bodyBytes && size > JSON.stringify(computeRequest(this.state)).length) {
      conflict('This guest ledger has grown too large. Delete something to add more.');
    }
    this.state = draft;
    this.save();
    return result;
  }

  private load(): GuestState {
    try {
      const raw = sessionStorage.getItem(GUEST_STORAGE_KEY);
      if (raw) {
        const stored: unknown = JSON.parse(raw);
        if (looksLikeLedger(stored)) return stored;
      }
    } catch {
      /* storage blocked or unreadable: start empty; the data then lives only for this page view */
    }
    return freshState(0);
  }

  private save(): void {
    try {
      sessionStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      /* storage blocked or full: the data stays in memory for this page view */
    }
  }
}
