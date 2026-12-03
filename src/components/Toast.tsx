import React, { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastMessage } from '../types';
import { shortenAddress } from '../utils/formatters';
import { webProfile } from '../utils/networkProfile';
import { getActiveDialogElement, subscribeActiveDialog } from './Dialog';
interface ToastProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
  explorerUrl?: string | null;
}

export const Toast: React.FC<ToastProps> = ({ toasts, onDismiss, explorerUrl }) => {
  // While a dialog is open the application shell is inert, so the notification live region and its
  // dismiss controls are portalled into the top dialog's own focus scope: new toast text stays
  // announced and the controls stay operable without unlocking the inert background or lower
  // dialogs. With no dialog open the region renders in place, as in the app shell.
  const activeDialog = useSyncExternalStore(subscribeActiveDialog, getActiveDialogElement);

  useEffect(() => {
    if (toasts.length === 0) return;
    const latest = toasts[toasts.length - 1];
    const timer = setTimeout(() => {
      onDismiss(latest.id);
    }, 6000);
    return () => clearTimeout(timer);
  }, [toasts, onDismiss]);

  const handleDismiss = (id: string) => {
    // The focused dismiss button unmounts when removed, which would drop focus to <body>.
    // Inside a dialog, park focus on the dialog element first so the modal focus context survives.
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('.toast-close-btn')) {
      activeDialog?.focus();
    }
    onDismiss(id);
  };

  const region = (
    <div className="toast-container" role="region" aria-label="Notifications">
      {/* Persistent polite live region: it stays mounted (and empty) across toast changes so that
          new message text is announced by mutation, not by creating a populated status. */}
      <div className="toast-live-region" aria-live="polite">
        {toasts.map((toast) => (
          <span key={toast.id} className="toast-announcement">
            {toast.title}
            {toast.message ? `: ${toast.message}` : ''}
            {toast.txHash ? ` (tx ${shortenAddress(toast.txHash, 8)})` : ''}
          </span>
        ))}
      </div>

      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';

        return (
          <div
            key={toast.id}
            className={`toast-item toast-${toast.type}`}
          >
            <div className="toast-icon-col">
              {isSuccess && <CheckCircle2 size={18} className="toast-icon success" />}
              {isError && <AlertCircle size={18} className="toast-icon error" />}
              {!isSuccess && !isError && <Info size={18} className="toast-icon info" />}
            </div>

            <div className="toast-content-col">
              <strong className="toast-title">{toast.title}</strong>
              {toast.message && <p className="toast-desc">{toast.message}</p>}
              {toast.txHash && (
                <div className="toast-tx-hash">
                  <span>Tx Hash:</span>
                  {explorerUrl && explorerUrl === webProfile.explorerUrl && /^0x[0-9a-fA-F]{64}$/.test(toast.txHash) ? (
                    <a href={`${explorerUrl}/tx/${toast.txHash}`} target="_blank" rel="noopener noreferrer">
                      <code>{shortenAddress(toast.txHash, 8)}</code>
                    </a>
                  ) : <code>{shortenAddress(toast.txHash, 8)}</code>}
                </div>
              )}
            </div>

            <button
              type="button"
              className="toast-close-btn"
              onClick={() => handleDismiss(toast.id)}
              aria-label="Dismiss toast"
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );

  return activeDialog ? createPortal(region, activeDialog) : region;
};
