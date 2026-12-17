import { KeyboardEvent, useId, useState } from 'react';
import {
  captureShortcut,
  formatShortcut,
} from '../../core/ShortcutAccelerator';
import '../styles/shortcut-recorder.css';

export interface ShortcutSaveResult {
  success: boolean;
  error?: string;
}

interface ShortcutRecorderProps {
  compact?: boolean;
  status?: string;
  disabled?: boolean;
  label: string;
  onSave: (accelerator: string) => Promise<ShortcutSaveResult>;
  value: string;
}

export default function ShortcutRecorder({
  compact = false,
  status,
  disabled,
  label,
  onSave,
  value,
}: ShortcutRecorderProps) {
  const statusId = useId();
  const registrationId = useId();
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const displayValue = formatShortcut(
    value,
    navigator.userAgent.includes('Mac') ? 'darwin' : 'other',
  );

  const handleKeyDown = async (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!recording || event.repeat) return;
    event.preventDefault();
    event.stopPropagation();

    const result = captureShortcut(event);
    if (result.status === 'pending') {
      setMessage('Add a letter, number, or function key.');
      return;
    }
    if (result.status === 'cancelled') {
      setRecording(false);
      setMessage('Change cancelled.');
      return;
    }
    if (result.status === 'invalid') {
      setMessage(result.message);
      return;
    }

    setRecording(false);
    setSaving(true);
    setMessage('Saving shortcut.');
    try {
      const response = await onSave(result.accelerator);
      setMessage(response.success ? 'Shortcut saved.' : response.error || 'Could not save shortcut.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save shortcut.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`shortcut-recorder${compact ? ' is-compact' : ''}`}>
      <span className={compact ? 'visually-hidden' : 'shortcut-label'}>
        {label}
        {status && <span className="shortcut-state" id={registrationId}>{status}</span>}
      </span>
      <button
        className="shortcut-button"
        type="button"
        aria-describedby={status ? `${registrationId} ${statusId}` : statusId}
        aria-label={`${label}: ${recording ? 'press new shortcut' : displayValue}`}
        aria-pressed={recording}
        disabled={disabled || saving}
        onBlur={() => {
          if (recording) {
            setRecording(false);
            setMessage('Change cancelled.');
          }
        }}
        onClick={() => {
          if (!recording) {
            setRecording(true);
            setMessage('Press the new shortcut. Escape cancels.');
          }
        }}
        onKeyDown={(event) => void handleKeyDown(event)}
      >
        <kbd>{recording ? 'Press keys…' : saving ? 'Saving…' : displayValue}</kbd>
        <span aria-hidden="true">{recording ? 'Listening' : 'Change'}</span>
      </button>
      <span className="shortcut-message" id={statusId} role="status">{message}</span>
    </div>
  );
}
