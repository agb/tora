import React, { useEffect, useState } from "react";
import {
  PopupActionResult,
  PopupResultData,
  PopupViewState,
  ToraPopupAPI,
} from "../core/types/PopupTypes";
import "./styles/popup.css";

declare global {
  interface Window {
    toraPopup: ToraPopupAPI;
  }
}

const PopupApp: React.FC = () => {
  const [result, setResult] = useState<PopupResultData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let mounted = true;
    const applyState = (state: PopupViewState | null) => {
      if (!mounted) return;
      if (!state) {
        setError("No translation result is available.");
        return;
      }
      if (state.status === "loading") {
        setResult(null);
        setError("");
      } else if (state.status === "success") {
        setResult(state.result);
        setError("");
      } else {
        setResult(null);
        setError(state.message);
      }
    };
    void window.toraPopup.getState().then(applyState);
    const unsubscribe = window.toraPopup.onState(applyState);

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const runAction = async (
    action: () => Promise<PopupActionResult>
  ): Promise<boolean> => {
    setBusy(true);
    setError("");
    try {
      const response = await action();
      if (!response.success) {
        setError(response.error || "The action could not be completed.");
      }
      return response.success;
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "The action could not be completed."
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async (): Promise<void> => {
    if (!result?.canApply || busy) return;
    const success = await runAction(() => window.toraPopup.accept(result.processed));
    if (!success) setResult({ ...result, canApply: false });
  };

  const handleCopy = async (): Promise<void> => {
    if (!result || busy) return;
    const success = await runAction(() => window.toraPopup.copy(result.processed));
    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    }
  };

  const handleClose = async (): Promise<void> => {
    if (busy) return;
    await runAction(() => window.toraPopup.close());
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        void handleClose();
      } else if (event.key === "Enter" && !event.shiftKey) {
        if (event.target instanceof HTMLButtonElement) return;
        event.preventDefault();
        if (result?.canApply) void handleAccept();
        else void handleCopy();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  return (
    <main className="popup-shell" aria-busy={busy}>
      <header className="popup-header">
        <span className="popup-wordmark">TORA</span>
        <button
          className="icon-button"
          type="button"
          aria-label="Close"
          onClick={() => void handleClose()}
          disabled={busy}
        >
          ×
        </button>
      </header>

      {!result && !error && <p className="popup-muted" role="status">Preparing result…</p>}

      {result && (
        <section className="translation" aria-label="Translation result">
          <p className="language-line">
            {result.sourceLanguage.toUpperCase()} → {result.targetLanguage.toUpperCase()}
          </p>
          <p className="original-text" dir="auto">{result.original}</p>
          <p className="result-text" dir="auto">{result.processed}</p>
        </section>
      )}

      {error && (
        <p className="popup-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <footer className="popup-actions">
          {result.canApply && (
            <button
              className="primary-button"
              type="button"
              onClick={() => void handleAccept()}
              disabled={busy}
            >
              Apply
            </button>
          )}
          <button
            className={result.canApply ? "secondary-button" : "primary-button"}
            type="button"
            onClick={() => void handleCopy()}
            disabled={busy}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </footer>
      )}
    </main>
  );
};

export default PopupApp;
