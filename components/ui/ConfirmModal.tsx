"use client";

import { Spinner } from "./Spinner";

export function ConfirmModal({
  isOpen,
  title,
  description,
  confirmText = "Confirm",
  cancelText = "Cancel",
  isDanger = false,
  loading = false,
  onConfirm,
  onClose,
}: {
  isOpen: boolean;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  isDanger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4">
      <div className="bg-white w-full sm:max-w-sm rounded-3xl p-6 shadow-2xl">
        <h3 className="font-display font-700 text-xl text-char mb-2">{title}</h3>
        <p className="text-sm text-char/70 leading-relaxed mb-6">{description}</p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="flex-1 py-3 px-4 rounded-full border border-char/15 font-medium text-sm text-char hover:bg-char/5 transition active:scale-95 disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`flex-1 py-3 px-4 rounded-full font-semibold text-sm text-white flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-50 ${
              isDanger ? "bg-chili hover:bg-chili/90" : "bg-ink hover:bg-ink/90"
            }`}
          >
            {loading && <Spinner className="w-4 h-4" />}
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
