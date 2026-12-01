import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Listing } from '../../src/types';
import type { BookingAction } from '../../src/utils/booking';

vi.mock('../../src/services/api', () => ({
  fetchAuctionHistory: vi.fn(async () => ({ indexedBlock: null, syncError: null, events: [] })),
}));
vi.mock('../../src/services/workspace', () => ({
  listDrafts: vi.fn(async () => []),
  saveDraft: vi.fn(),
  deleteDraft: vi.fn(),
  uploadPhoto: vi.fn(),
  reportSpace: vi.fn(async () => ({ reported: true })),
  getArrival: vi.fn(async () => ({ role: 'winner', checkIn: null, instructions: null })),
  saveArrival: vi.fn(async () => ({ saved: true })),
  checkInArrival: vi.fn(async () => ({ winner: '', checkedInAt: 0, blockNumber: 0 })),
  linkReplacement: vi.fn(),
}));

import { DetailModal } from '../../src/components/DetailModal';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OWNER = '0x00000000000000000000000000000000000000aa';
const WINNER = '0x00000000000000000000000000000000000000bb';
const DEPLOYMENT_A = { contractAddress: '0x00000000000000000000000000000000000000cc', chainId: 11155111 };
const DEPLOYMENT_B = { contractAddress: '0x00000000000000000000000000000000000000dd', chainId: 11155111 };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function listing(id: string, overrides: Partial<Listing> = {}): Listing {
  const now = Math.floor(Date.now() / 1000);
  return {
    id: id,
    title: 'Driveway',
    address: '1 Test St',
    neighborhood: 'Downtown',
    latitude: 30,
    longitude: -97,
    description: 'Level concrete driveway with good lighting.',
    image: 'https://example.com/a.jpg',
    kind: 'driveway',
    amenities: [],
    spaceId: '7',
    timeZone: 'America/Chicago',
    owner: OWNER,
    verification: 'verified',
    minBid: '0.05',
    highestBid: '0.01',
    highestBidder: WINNER,
    bidEnd: now - 60,
    parkingStart: now + 3600,
    parkingEnd: now + 7200,
    settled: true,
    cancelled: false,
    payoutClaimed: false,
    metadataHash: '0x' + '11'.repeat(32),
    booking: { protected: true, outcome: 'none', lateCancelled: false, noShowRecorded: false, disputeReporter: null },
    ...overrides,
  };
}

function renderDetail(
  l: Listing | null,
  deployment = DEPLOYMENT_A,
  onBookingAction?: (l: Listing, a: BookingAction, t?: string) => Promise<boolean>,
) {
  act(() =>
    root.render(
      <DetailModal
        listing={l}
        contractAddress={deployment.contractAddress}
        chainId={deployment.chainId}
        currentAddress={WINNER}
        signedIn
        onClose={() => {}}
        onOpenBid={() => {}}
        onSettle={() => {}}
        onCancel={() => {}}
        onClaimPayout={() => {}}
        onBookingAction={onBookingAction}
        isActionBusy={false}
      />
    )
  );
}

const q = <T extends Element>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};

const evidence = () => q<HTMLTextAreaElement>('textarea[aria-label="Review text"]');

const typeEvidence = (value: string) => {
  const el = evidence();
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

const clickReport = async () => {
  const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Report seller failure'));
  if (!btn) throw new Error('missing report seller failure button');
  // The button comes from querySelectorAll as Element; promote it for click().
  const reportBtn = btn as HTMLButtonElement;
  await act(async () => {
    reportBtn.click();
  });
};

describe('detail modal dispute evidence draft', () => {
  it('clears evidence typed for one listing when another listing opens', () => {
    renderDetail(listing('1'));
    typeEvidence('host never showed up; gate locked');
    expect(evidence().value).toBe('host never showed up; gate locked');

    renderDetail(listing('2'));
    expect(evidence().value).toBe('');
  });

  it('clears evidence when the same auction id appears on another deployment', () => {
    renderDetail(listing('1'));
    typeEvidence('host never showed up; gate locked');
    renderDetail(listing('1'), DEPLOYMENT_B);
    expect(evidence().value).toBe('');
  });

  it('keeps the draft across fresh snapshots of the same listing', () => {
    renderDetail(listing('1'));
    typeEvidence('host never showed up; gate locked');
    renderDetail(listing('1', { timeZone: 'UTC' }));
    expect(evidence().value).toBe('host never showed up; gate locked');
  });

  it('clears evidence when the dialog closes and reopens the same listing', () => {
    renderDetail(listing('1'));
    typeEvidence('host never showed up; gate locked');
    renderDetail(null);
    expect(document.querySelector('textarea[aria-label="Review text"]')).toBeNull();
    renderDetail(listing('1'));
    expect(evidence().value).toBe('');
  });

  it('clears the evidence only after a confirmed submission succeeds', async () => {
    const gate = Promise.withResolvers<boolean>();
    const submit = vi.fn(() => gate.promise);
    renderDetail(listing('1'), DEPLOYMENT_A, submit);
    typeEvidence('host never showed up; gate locked');
    await clickReport();
    await act(async () => {
      gate.resolve(true);
      await gate.promise;
    });
    expect(evidence().value).toBe('');
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }), 'reportSellerFailure', 'host never showed up; gate locked');
  });

  it('retains evidence when the submission fails or its outcome is unknown', async () => {
    const submit = vi.fn(async () => false);
    renderDetail(listing('1'), DEPLOYMENT_A, submit);
    typeEvidence('host never showed up; gate locked');
    await clickReport();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(evidence().value).toBe('host never showed up; gate locked');
  });

  it('retains a newer edit made while the submission is pending', async () => {
    const gate = Promise.withResolvers<boolean>();
    renderDetail(listing('1'), DEPLOYMENT_A, vi.fn(() => gate.promise));
    typeEvidence('first version of the evidence');
    await clickReport();
    typeEvidence('newer edited evidence');
    await act(async () => {
      gate.resolve(true);
      await gate.promise;
    });
    expect(evidence().value).toBe('newer edited evidence');
  });

  it('does not clear a different listing on a stale completion', async () => {
    const gate = Promise.withResolvers<boolean>();
    const submit = vi.fn(() => gate.promise);
    renderDetail(listing('1'), DEPLOYMENT_A, submit);
    typeEvidence('evidence for auction one');
    await clickReport();
    renderDetail(listing('2'), DEPLOYMENT_A, submit);
    typeEvidence('evidence for auction two');
    await act(async () => {
      gate.resolve(true);
      await gate.promise;
    });
    expect(evidence().value).toBe('evidence for auction two');
  });

  it('does not clear on a stale completion after reopening the same listing and re-entering the same text', async () => {
    const promises: Promise<boolean>[] = [];
    const resolvers: Array<(value: boolean) => void> = [];
    const submit = vi.fn(() => {
      const gate = Promise.withResolvers<boolean>();
      promises.push(gate.promise);
      resolvers.push(gate.resolve);
      return gate.promise;
    });
    renderDetail(listing('1'), DEPLOYMENT_A, submit);
    typeEvidence('host never showed up; gate locked');
    await clickReport();
    expect(promises).toHaveLength(1);

    // Close and reopen the same auction, then re-enter the identical text: the first submission is
    // stale, and its completion must not clear the draft the reopened session now owns.
    renderDetail(null);
    renderDetail(listing('1'), DEPLOYMENT_A, submit);
    typeEvidence('host never showed up; gate locked');
    await clickReport();
    expect(promises).toHaveLength(2);

    await act(async () => {
      resolvers[0](true);
      await promises[0];
    });
    expect(evidence().value).toBe('host never showed up; gate locked');

    await act(async () => {
      resolvers[1](true);
      await promises[1];
    });
    expect(evidence().value).toBe('');
  });

  it('retains evidence when the user restores the submitted text while the request is pending', async () => {
    const gate = Promise.withResolvers<boolean>();
    const submit = vi.fn(() => gate.promise);
    renderDetail(listing('1'), DEPLOYMENT_A, submit);
    typeEvidence('host never showed up; gate locked');
    await clickReport();
    typeEvidence('edited away from the draft');
    typeEvidence('host never showed up; gate locked');
    await act(async () => {
      gate.resolve(true);
      await gate.promise;
    });
    expect(evidence().value).toBe('host never showed up; gate locked');
  });
});
