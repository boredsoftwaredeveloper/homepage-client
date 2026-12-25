import { HttpErrorResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Api } from './api';
import { button, click, settle, textOf, type } from './dom-testing';
import { GroupSettings } from './group-settings';
import { GroupDetail, GroupUpdate } from './models';

const GOA: GroupDetail = {
  id: 'goa',
  name: 'Goa trip',
  currency: 'INR',
  memberCount: 3,
  myBalanceMinor: 0,
  version: 2,
  members: [{ personId: 'asha', name: 'Asha' }],
};

const failure = (status: number, message: string) => throwError(() => new HttpErrorResponse({ status, error: { message } }));

function setup(opts: { hasMoney?: boolean; over?: Record<string, unknown> } = {}) {
  const api = {
    updateGroup: vi.fn((_id: string, body: GroupUpdate) => of({ ...GOA, name: body.name, currency: body.currency, version: body.version + 1 })),
    group: vi.fn((_id: string) => of({ ...GOA, name: 'Renamed elsewhere', version: 4 })),
    deleteGroup: vi.fn((_id: string, _force: boolean) => of(undefined)),
    ...opts.over,
  };
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), { provide: Api, useValue: api }] });
  const fixture = TestBed.createComponent(GroupSettings);
  fixture.componentRef.setInput('group', GOA);
  fixture.componentRef.setInput('hasMoney', opts.hasMoney ?? false);
  const changed = vi.fn();
  const gone = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  fixture.componentInstance.gone.subscribe(gone);
  return { api, fixture, el: fixture.nativeElement as HTMLElement, changed, gone };
}

const nameField = (el: HTMLElement) => el.querySelector('input.sw-input') as HTMLInputElement;
const confirmBox = (el: HTMLElement) => el.querySelector('.sw-confirm') as HTMLElement;

describe('GroupSettings', () => {
  it('replaces the name and currency, sending the version it read, and passes the updated group on', async () => {
    const { api, fixture, el, changed } = setup();
    await settle(fixture);

    type(nameField(el), '  Goa trip 2026 ');
    click(button(el, 'Save changes'));
    await settle(fixture);

    expect(api.updateGroup).toHaveBeenCalledWith('goa', { name: 'Goa trip 2026', currency: 'INR', version: 2 });
    expect(changed.mock.calls[0][0]).toMatchObject({ name: 'Goa trip 2026', version: 3 });
    expect(textOf(el)).toContain('Saved.');
    expect(nameField(el).getAttribute('maxlength')).toBe('60');
  });

  it('sends nothing when nothing was changed', async () => {
    const { api, fixture, el } = setup();
    await settle(fixture);

    click(button(el, 'Save changes'));
    await settle(fixture);

    expect(api.updateGroup).not.toHaveBeenCalled();
    expect(textOf(el)).toContain('Saved.');
  });

  it('fixes the currency once the group has expenses or payments', async () => {
    const { fixture, el } = setup({ hasMoney: true });
    await settle(fixture);

    expect((el.querySelector('select') as HTMLSelectElement).disabled).toBe(true);
    expect(textOf(el)).toContain('The currency is fixed once the group has expenses or payments.');
  });

  it('says so when the group was changed elsewhere, reads it again, and keeps what was typed for the next try', async () => {
    const updateGroup = vi
      .fn()
      .mockReturnValueOnce(failure(409, 'This was changed after you read it. Reload and try again.'))
      .mockImplementation((_id: string, body: GroupUpdate) => of({ ...GOA, name: body.name, version: body.version + 1 }));
    const { api, fixture, el, changed } = setup({ over: { updateGroup } });
    await settle(fixture);
    type(nameField(el), 'My name');

    click(button(el, 'Save changes'));
    await settle(fixture);

    expect(textOf(el)).toContain('This was changed after you read it. Reload and try again.');
    expect(api.group).toHaveBeenCalledWith('goa');
    expect(changed).toHaveBeenCalledOnce();
    expect(changed.mock.calls[0][0].version).toBe(4);
    expect(nameField(el).value).toBe('My name');

    fixture.componentRef.setInput('group', changed.mock.calls[0][0]); // what the group screen does with it
    click(button(el, 'Save changes'));
    await settle(fixture);
    expect(updateGroup).toHaveBeenLastCalledWith('goa', { name: 'My name', currency: 'INR', version: 4 });
  });

  it('deletes after asking, and asks a second time, naming the problem, when the group is not settled up', async () => {
    const deleteGroup = vi.fn().mockReturnValueOnce(failure(409, 'This group isn’t settled up. Delete it anyway to erase who owes what.')).mockReturnValue(of(undefined));
    const { fixture, el, gone } = setup({ over: { deleteGroup } });
    await settle(fixture);

    click(button(el, 'Delete group'));
    await settle(fixture);
    expect(textOf(confirmBox(el))).toContain('Delete “Goa trip”?');
    expect(deleteGroup).not.toHaveBeenCalled();

    click(button(confirmBox(el), 'Delete group'));
    await settle(fixture);
    expect(deleteGroup).toHaveBeenLastCalledWith('goa', false);
    expect(textOf(confirmBox(el))).toContain('It isn’t settled up. Delete it anyway');
    expect(gone).not.toHaveBeenCalled();

    click(button(confirmBox(el), 'Delete anyway'));
    await settle(fixture);
    expect(deleteGroup).toHaveBeenLastCalledWith('goa', true);
    expect(gone).toHaveBeenCalledOnce();
  });

  it('shows any other reason a group cannot be deleted, without offering to force it', async () => {
    const { fixture, el, gone } = setup({ over: { deleteGroup: vi.fn(() => failure(404, 'That group doesn’t exist.')) } });
    await settle(fixture);

    click(button(el, 'Delete group'));
    await settle(fixture);
    click(button(confirmBox(el), 'Delete group'));
    await settle(fixture);

    expect(textOf(el)).toContain('That group doesn’t exist.');
    expect(textOf(el)).not.toContain('Delete anyway');
    expect(gone).not.toHaveBeenCalled();
  });

  it('has no way to leave a group: there is only one person who owns it', async () => {
    const { fixture, el } = setup();
    await settle(fixture);

    expect(textOf(el)).not.toContain('Leave');
  });
});
