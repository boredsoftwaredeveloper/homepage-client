import { Observable, of, switchMap } from 'rxjs';
import {
  ActivityItem,
  Expense,
  ExpenseInput,
  ExpenseUpdate,
  GroupBalances,
  GroupCreate,
  GroupDetail,
  GroupUpdate,
  GuestSplitRequest,
  GuestSplitResponse,
  Me,
  MeUpdate,
  Overview,
  Page,
  PeopleBalances,
  Person,
  PersonInput,
  Settlement,
  SettlementInput,
} from './contract';

/** How many items a "Show more" list asks for at a time (the contract's default). */
export const PAGE_SIZE = 50;

/** The largest page the server returns: the size used when every item is wanted. */
export const MAX_PAGE_SIZE = 200;

/**
 * Every operation the screens use. The signed-in backend (HTTP, the owner's account) and the guest backend (the browser's
 * own ledger plus the two calculators) both implement it, so the compiler keeps the two modes the same shape.
 * Lists that can be long are paged: `before` is the `nextBefore` of the previous page.
 */
export interface LedgerBackend {
  me(): Observable<Me>;
  updateMe(body: MeUpdate): Observable<Me>;
  overview(): Observable<Overview>;

  /** Every person, all pages. */
  people(): Observable<Person[]>;
  createPerson(body: PersonInput): Observable<Person>;
  updatePerson(personId: string, body: PersonInput): Observable<Person>;
  deletePerson(personId: string): Observable<void>;
  peopleBalances(): Observable<PeopleBalances>;

  createGroup(body: GroupCreate): Observable<GroupDetail>;
  group(groupId: string): Observable<GroupDetail>;
  updateGroup(groupId: string, body: GroupUpdate): Observable<GroupDetail>;
  /** Without `force` a group that is not settled up answers 409. */
  deleteGroup(groupId: string, force?: boolean): Observable<void>;
  addMember(groupId: string, personId: string): Observable<GroupDetail>;
  removeMember(groupId: string, personId: string): Observable<void>;
  balances(groupId: string): Observable<GroupBalances>;

  expenses(groupId: string, before?: string): Observable<Page<Expense>>;
  createExpense(groupId: string, body: ExpenseInput): Observable<Expense>;
  updateExpense(groupId: string, expenseId: string, body: ExpenseUpdate): Observable<Expense>;
  deleteExpense(groupId: string, expenseId: string): Observable<void>;

  settlements(groupId: string, before?: string): Observable<Page<Settlement>>;
  createSettlement(groupId: string, body: SettlementInput): Observable<Settlement>;

  activity(before?: string): Observable<Page<ActivityItem>>;

  /** The owed amount of every participant of one expense, worked out by the server. Nothing is stored. */
  split(body: GuestSplitRequest): Observable<GuestSplitResponse>;
}

/** Follows `nextBefore` until the last page, or until `maxPages` pages have been read. */
export function loadAll<T>(fetchPage: (before?: string) => Observable<Page<T>>, maxPages = 10): Observable<T[]> {
  const from = (before: string | undefined, pagesLeft: number, loaded: T[]): Observable<T[]> =>
    fetchPage(before).pipe(
      switchMap((page) => {
        const all = loaded.concat(page.items);
        return page.nextBefore && pagesLeft > 1 ? from(page.nextBefore, pagesLeft - 1, all) : of(all);
      }),
    );
  return from(undefined, maxPages, []);
}

/** Strips trailing slashes without a backtracking regex. */
function trimTrailingSlashes(s: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === '/') end--;
  return s.slice(0, end);
}

/** The API base the host page gave us, plus a path that starts with a slash. */
export function apiUrl(apiBaseUrl: string, path: string): string {
  return trimTrailingSlashes(apiBaseUrl) + path;
}
