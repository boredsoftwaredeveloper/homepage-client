export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENT' | 'SHARES';

export interface UserDto {
  id: number;
  email: string;
  displayName: string | null;
  /** false while the person has been added by email but has never opened the app. */
  registered: boolean;
}

export interface GroupSummary {
  id: number;
  name: string;
  currency: string;
  memberCount: number;
  /** Positive: you are owed. Negative: you owe. */
  myBalance: number;
}

export interface GroupDetail {
  id: number;
  name: string;
  currency: string;
  members: UserDto[];
  /** Only they can delete the group or remove other people. */
  createdBy: UserDto;
}

export interface UpdateGroupRequest {
  name?: string;
  /** Only accepted while the group has no expenses or payments. */
  currency?: string;
}

export interface ExpenseSplitDto {
  user: UserDto;
  owed: number;
}

export interface ExpenseDto {
  id: number;
  description: string;
  amount: number;
  paidBy: UserDto;
  createdBy: UserDto;
  splitType: SplitType;
  date: string; // yyyy-MM-dd
  splits: ExpenseSplitDto[];
}

export interface SettlementDto {
  id: number;
  from: UserDto;
  to: UserDto;
  amount: number;
  date: string;
}

export interface BalanceEntry {
  user: UserDto;
  net: number;
}

export interface Transfer {
  from: UserDto;
  to: UserDto;
  amount: number;
}

export interface BalancesDto {
  currency: string;
  balances: BalanceEntry[];
  /** Minimal set of payments that settles the group. */
  simplified: Transfer[];
  /** Who owes whom if nothing is simplified (net per pair of people). */
  original: Transfer[];
}

export interface CreateGroupRequest {
  name: string;
  currency: string;
  memberEmails: string[];
}

export interface SplitInput {
  email: string;
  /** EQUAL: ignored. EXACT: amount. PERCENT: percentage. SHARES: share count. */
  value: number | null;
}

export interface CreateExpenseRequest {
  description: string;
  amount: number;
  paidByEmail: string;
  splitType: SplitType;
  date: string;
  splits: SplitInput[];
}

export interface CreateSettlementRequest {
  fromEmail: string;
  toEmail: string;
  amount: number;
  date: string;
}

/** The signed-in person: a UserDto plus the settings only they see. */
export interface Me extends UserDto {
  /** Null until they choose one; then the portal's default-currency applies. */
  defaultCurrency: string | null;
}

export interface UpdateMeRequest {
  /** Omit to leave unchanged. Blank hands the name back to the portal's sign-in. */
  displayName?: string;
  defaultCurrency?: string;
}

export interface FriendBalance {
  currency: string;
  /** Positive: they owe you. Negative: you owe them. */
  net: number;
}

export interface FriendGroup {
  groupId: number;
  groupName: string;
  currency: string;
  net: number;
}

export interface Friend {
  user: UserDto;
  balances: FriendBalance[];
  groups: FriendGroup[];
}

export interface Activity {
  type: 'EXPENSE' | 'PAYMENT';
  id: number;
  groupId: number;
  groupName: string;
  currency: string;
  /** Expenses only. */
  description: string | null;
  amount: number;
  /** Who recorded it. */
  actor: UserDto;
  /** The person who paid (the expense's payer, or the person who made the payment). */
  paidBy: UserDto;
  /** Payments only: who received it. */
  to: UserDto | null;
  date: string; // yyyy-MM-dd
  createdAt: string;
  /** Expenses only: positive you lent, negative you owe, null you weren't involved. */
  myPosition: number | null;
}
