import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useInbox, type InboxState } from '../../src/components/Inbox';
import { useVerifications, type VerificationState } from '../../src/components/Verification';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const A = '0x00000000000000000000000000000000000000a1';
const B = '0x00000000000000000000000000000000000000b2';
const index = { indexedBlock: 1, headBlock: 1, lagBlocks: 0, lastSyncAt: 1, lastSyncError: null };
const inboxOf = (id: string) => ({ items: [{ id, kind: 'won', auctionId: '7', title: 'Garage', read: false }], unread: 1, index });

/** Every request waits here until the test answers it, in the order the requests were made. */
let pending: { route: string; answer: (status: number, body: unknown) => Promise<void> }[];
let inbox: InboxState;
let verifications: VerificationState;
let host: HTMLDivElement;
let root: Root;

function Probe({ account }: { account: string | null }) {
  inbox = useInbox(account, 3_600_000);
  verifications = useVerifications(account);
  return null;
}
const signIn = (account: string | null) => act(async () => root.render(<Probe account={account} />));
const take = (route: string) => pending.splice(pending.findIndex((p) => p.route === route), 1)[0];

beforeEach(() => {
  pending = [];
  vi.stubGlobal('fetch', vi.fn((route: string) => new Promise<Response>((resolve) => {
    pending.push({
      route,
      answer: (status, body) => act(async () => resolve(new Response(JSON.stringify(body), { status }))),
    });
  })));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('drops an inbox response that arrives after the account changed', async () => {
  await signIn(A);
  const forA = take('/api/inbox');
  await signIn(B);
  await forA.answer(200, inboxOf('for-a'));
  expect(inbox.data).toBeNull();
  await take('/api/inbox').answer(200, inboxOf('for-b'));
  expect(inbox.data?.items[0].id).toBe('for-b');

  // A late failure or a late answer to the previous account's action is dropped too.
  void inbox.markRead(['for-b']);
  const late = take('/api/inbox/read');
  await signIn(A);
  await late.answer(500, { error: 'Previous account failed' });
  expect(inbox).toMatchObject({ data: null, error: null });
  await signIn(null);
  await take('/api/inbox').answer(200, inboxOf('for-a'));
  expect(inbox.data).toBeNull();
});

it('drops a verification response, and its moderator flag, that arrives after the account changed', async () => {
  await signIn(A);
  const forA = take('/api/verifications/mine');
  await signIn(B);
  await forA.answer(200, { moderator: true, verifications: [{ spaceId: '1', status: 'approved', updatedAt: 1, audit: [] }] });
  expect(verifications).toMatchObject({ moderator: false, verifications: [], error: null });
  await take('/api/verifications/mine').answer(200, { moderator: false, verifications: [] });
  expect(verifications.moderator).toBe(false);

  await signIn(A);
  await take('/api/verifications/mine').answer(200, { moderator: true, verifications: [] });
  expect(verifications.moderator).toBe(true);
});
