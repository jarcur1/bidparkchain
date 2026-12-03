import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const drafts = vi.hoisted(() => ({
  listDrafts: vi.fn(async () => []),
  saveDraft: vi.fn(async () => 5),
  deleteDraft: vi.fn(async () => ({ deleted: true as const })),
}));
vi.mock('../../src/services/workspace', async (original) => ({ ...(await original<object>()), ...drafts }));
vi.mock('../../src/context/SessionContext', () => ({
  useSession: () => ({ session: { address: '0x0000000000000000000000000000000000000001' } }),
}));
vi.mock('../../src/context/WalletContext', () => ({
  useWallet: () => ({ walletState: { address: '0x0000000000000000000000000000000000000001' }, wrongChain: false }),
}));

import { CreateListingModal } from '../../src/components/CreateListingModal';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

const AUTOSAVE_WAIT_MS = 2000;
const wait = () => act(async () => { await vi.advanceTimersByTimeAsync(AUTOSAVE_WAIT_MS); });
const field = <T extends HTMLInputElement | HTMLTextAreaElement>(sel: string) => document.querySelector<T>(sel)!;
const typeInto = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => act(() => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});

it('does not autosave a just-published listing as a new draft', async () => {
  const onSubmitCreate = vi.fn(async () => {});
  const show = (isOpen: boolean) => act(async () => root.render(
    <CreateListingModal isOpen={isOpen} onClose={() => {}} onSubmitCreate={onSubmitCreate}
      pendingRegistration={null} isSubmitting={false} />,
  ));
  await show(true);
  typeInto(field('#spot-title'), 'Test Driveway');
  typeInto(field('#spot-address'), '1 Test St, Austin, TX');
  typeInto(field('#spot-desc'), 'Level concrete driveway with good lighting.');
  await wait();
  expect(drafts.saveDraft).toHaveBeenCalledTimes(1);

  act(() => { document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  await act(async () => {
    [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Confirm and Deploy Auction'))!.click();
  });
  expect(onSubmitCreate).toHaveBeenCalledTimes(1);
  expect(drafts.deleteDraft).toHaveBeenCalledWith(5);

  // Past the autosave delay, with the form closed and again after it is reopened: no new draft.
  await show(false);
  await wait();
  await show(true);
  await wait();
  expect(drafts.saveDraft).toHaveBeenCalledTimes(1);
  expect(field('#spot-title').value).toBe('');
});
