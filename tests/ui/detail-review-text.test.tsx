import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DetailModal } from '../../src/components/DetailModal';
import type { Listing } from '../../src/types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ME = '0x00000000000000000000000000000000000000a1';
const now = Math.floor(Date.now() / 1000);
const EVIDENCE = 'The gate was locked and nobody answered.';

// A settled protected win inside the report window: the winner may report a seller failure.
const listing = (id: string): Listing => ({
  id, owner: '0x00000000000000000000000000000000000000c3', minBid: '0.05', highestBid: '0.08',
  highestBidder: ME, bidEnd: now - 7200, parkingStart: now - 3600, parkingEnd: now + 3600,
  settled: true, cancelled: false, payoutClaimed: false, metadataHash: `0x${id.repeat(64)}`,
  title: `Spot ${id}`, address: `${id} Demo St`, neighborhood: 'Demo', latitude: 0, longitude: 0,
  description: 'A demo spot.', image: '/x.jpg', kind: 'driveway', amenities: [], spaceId: id,
  booking: { protected: true, outcome: 'none', lateCancelled: false, noShowRecorded: false, disputeReporter: null },
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const field = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Review text"]')!;
const type = (text: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), text);
  field().dispatchEvent(new Event('input', { bubbles: true }));
});
const report = () => act(async () => {
  [...document.querySelectorAll('button')].find((b) => b.textContent === 'Report seller failure')!.click();
});
const show = (l: Listing, onBookingAction: (l: Listing, a: string, text?: string) => Promise<boolean>) =>
  act(async () => root.render(
    <DetailModal listing={l} currentAddress={ME} signedIn onClose={() => {}} onOpenBid={() => {}} onSettle={() => {}}
      onCancel={() => {}} onClaimPayout={() => {}} onBookingAction={onBookingAction} isActionBusy={false} />,
  ));

it('does not carry evidence typed for one listing over to the next', async () => {
  const action = vi.fn(async () => true);
  await show(listing('1'), action);
  type(EVIDENCE);
  expect(field().value).toBe(EVIDENCE);
  await show(listing('2'), action);
  expect(field().value).toBe('');
});

it('clears the evidence once a submission succeeds and keeps it when one fails', async () => {
  const action = vi.fn(async () => false);
  await show(listing('1'), action);
  type(EVIDENCE);
  await report();
  expect(action).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }), 'reportSellerFailure', EVIDENCE);
  expect(field().value).toBe(EVIDENCE);
  action.mockResolvedValue(true);
  await report();
  expect(field().value).toBe('');
});
