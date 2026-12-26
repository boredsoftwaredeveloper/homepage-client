/**
 * The wire shapes of the Hisab Barabar API v1 (labs-service docs/api/hisab-barabar-v1.openapi.yaml): UUID string ids,
 * money as integers in minor units (`*Minor`), percent in basis points, PUT only, keyset-paged lists.
 */

/** The text lengths the contract allows. */
export const MAX_NAME_LENGTH = 60;
export const MAX_DESCRIPTION_LENGTH = 100;
export const MAX_EMAIL_LENGTH = 254;

export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENT' | 'SHARES';

/** The owner's ledger preferences. Never account identity. */
export interface Me {
  selfPersonId: string;
  /** The name of the owner's own person record. */
  label: string;
  /** Null until they choose one; then the portal's default-currency applies. */
  defaultCurrency: string | null;
}

/** PUT /me replaces both fields. */
export interface MeUpdate {
  label: string;
  defaultCurrency: string;
}

export interface Person {
  id: string;
  name: string;
  /** First character of the local part, three asterisks, then the domain. The full address is never returned. */
  emailMasked?: string;
  isSelf: boolean;
}

/** Leave `email` out to keep the stored address, send null to remove it, send an address to set or replace it. */
export interface PersonInput {
  name: string;
  email?: string | null;
}

/** A person as other records show them: an id and a name, never an email. */
export interface PersonRef {
  personId: string;
  name: string;
}

export interface Page<T> {
  items: T[];
  nextBefore: string | null;
}

export interface GroupSummary {
  id: string;
  name: string;
  currency: string;
  memberCount: number;
  /** Positive: you are owed. Negative: you owe. */
  myBalanceMinor: number;
}

export interface GroupDetail extends GroupSummary {
  /** Send it back when editing: a stale one is 409. */
  version: number;
  members: PersonRef[];
}

export interface GroupCreate {
  name: string;
  currency: string;
  /** People to add besides the owner's own person, which is always added. */
  memberIds?: string[];
}

export interface GroupUpdate {
  name: string;
  /** Only accepted while the group has no expenses and no payments. */
  currency: string;
  version: number;
}

export interface SplitInput {
  personId: string;
  /** EQUAL: null. EXACT: minor units owed. PERCENT: basis points. SHARES: a share count. */
  value: number | null;
}

export interface ExpenseSplit extends SplitInput {
  owedMinor: number;
}

export interface ExpenseInput {
  description: string;
  amountMinor: number;
  paidByPersonId: string;
  splitType: SplitType;
  date: string; // yyyy-MM-dd
  splits: SplitInput[];
}

export interface ExpenseUpdate extends ExpenseInput {
  version: number;
}

export interface Expense {
  id: string;
  version: number;
  description: string;
  amountMinor: number;
  paidByPersonId: string;
  splitType: SplitType;
  date: string;
  splits: ExpenseSplit[];
}

export interface SettlementInput {
  /** Who paid. */
  fromPersonId: string;
  /** Who received the payment. */
  toPersonId: string;
  amountMinor: number;
  date: string;
}

export interface Settlement extends SettlementInput {
  id: string;
}

/** `fromPersonId` pays `toPersonId` `amountMinor`. */
export interface Transfer {
  fromPersonId: string;
  toPersonId: string;
  amountMinor: number;
}

export interface MemberBalance {
  personId: string;
  /** Positive: is owed. Negative: owes. */
  netMinor: number;
}

export interface GroupBalances {
  currency: string;
  balances: MemberBalance[];
  /** The fewest payments that settle the group. */
  simplified: Transfer[];
  /** Who owes whom if nothing is simplified. */
  original: Transfer[];
}

export interface ActivityItem {
  type: 'EXPENSE' | 'PAYMENT';
  id: string;
  groupId: string;
  groupName: string;
  currency: string;
  /** Expenses only. */
  description: string | null;
  amountMinor: number;
  /** The person who paid (the expense's payer, or who made the payment). */
  paidBy: PersonRef;
  /** Payments only: who received it. */
  to: PersonRef | null;
  date: string;
  createdAt: string;
  /** Expenses only: positive you lent, negative you owe, null you were not involved. */
  myPositionMinor: number | null;
}

export interface CurrencyNet {
  currency: string;
  netMinor: number;
}

export interface PersonBalance {
  personId: string;
  byCurrency: CurrencyNet[];
}

export interface PeopleBalances {
  people: PersonBalance[];
}

export interface CurrencyTotal {
  currency: string;
  owedToMeMinor: number;
  iOweMinor: number;
}

export interface Overview {
  me: Me;
  groups: GroupSummary[];
  totals: CurrencyTotal[];
}

// ---- POST /import: a whole ledger (a guest's, after signing in) as one LedgerExport v1 document ----

/** A person in the document. */
export interface LedgerPerson {
  /** Only a key inside the document: the server generates its own ids. */
  id: string;
  name: string;
  /** True for the owner's own person, which an import does not create again (its name is ignored). At most one is marked. */
  isSelf: boolean;
  /** Only when one was typed. The server never sends a full address back. */
  email?: string;
}

export interface LedgerGroup {
  name: string;
  currency: string;
  /** Ids from `people`, each once. */
  memberIds: string[];
  /** In the order they were created: the server keeps it. */
  expenses: ExpenseInput[];
  settlements: SettlementInput[];
}

/** What POST /import takes. No `owedMinor` and no `version`: the server works every amount out again. */
export interface LedgerExport {
  format: 'LedgerExport';
  formatVersion: 1;
  people: LedgerPerson[];
  groups: LedgerGroup[];
}

/** What an import added. */
export interface ImportResult {
  peopleCreated: number;
  groupsCreated: number;
  expensesCreated: number;
  settlementsCreated: number;
}

// ---- The two anonymous calculators (POST /guest/split, POST /guest/compute): refs, currencies and integers only ----

export interface GuestSplitInput {
  ref: string;
  value: number | null;
}

export interface GuestSplitRequest {
  currency: string;
  amountMinor: number;
  splitType: SplitType;
  splits: GuestSplitInput[];
}

export interface GuestOwed {
  ref: string;
  owedMinor: number;
}

export interface GuestSplitResponse {
  owed: GuestOwed[];
}

export interface GuestExpense {
  paidByRef: string;
  amountMinor: number;
  splits: GuestOwed[];
}

export interface GuestSettlement {
  fromRef: string;
  toRef: string;
  amountMinor: number;
}

export interface GuestGroup {
  ref: string;
  currency: string;
  memberRefs: string[];
  expenses: GuestExpense[];
  settlements: GuestSettlement[];
}

export interface GuestComputeRequest {
  selfRef: string;
  people: { ref: string }[];
  groups: GuestGroup[];
}

export interface GuestTransfer {
  fromRef: string;
  toRef: string;
  amountMinor: number;
}

export interface GuestGroupResult {
  ref: string;
  balances: { ref: string; netMinor: number }[];
  simplified: GuestTransfer[];
  original: GuestTransfer[];
}

export interface GuestPersonResult {
  ref: string;
  byCurrency: CurrencyNet[];
}

export interface GuestComputeResponse {
  groups: GuestGroupResult[];
  people: GuestPersonResult[];
  totals: CurrencyTotal[];
}
