import { useEffect, useRef, useState } from 'react';
import {
  SHORTCUT_TEST_MS, ShortcutConfigKey, ShortcutReport, ShortcutsConfig, ShortcutState,
} from '../../core/types/ConfigTypes';
import ShortcutRecorder, { ShortcutSaveResult } from './ShortcutRecorder';

const rows: [ShortcutConfigKey, string][] = [
  ['triggerTranslation', 'Translate selected text'],
  ['toggleMonitoring', 'Toggle monitoring'],
  ['toggleWindow', 'Show or hide'],
];

const labels: Record<ShortcutState, string> = {
  registered: 'Registered', approved: 'Approved by GNOME', unavailable: 'Not registered',
  'not-approved': 'Not approved', remapped: 'Different keys in GNOME',
  unconfirmed: 'Not verified', disabled: 'Disabled',
};

interface Props {
  shortcuts: ShortcutsConfig;
  onSave(key: ShortcutConfigKey, value: string): Promise<ShortcutSaveResult>;
}

export default function ShortcutSettings({ shortcuts, onSave }: Props) {
  const [report, setReport] = useState<ShortcutReport>();
  const [repairing, setRepairing] = useState(false);
  const [repaired, setRepaired] = useState(false);
  const [testing, setTesting] = useState(false);
  const [received, setReceived] = useState<Set<ShortcutConfigKey>>();
  const [failed, setFailed] = useState(false);
  const sequence = useRef(0);

  const refresh = async (repair = false) => {
    const id = ++sequence.current;
    const api = window.toratext.shortcuts;
    try {
      const next = await (repair ? api.repair() : api.status());
      if (id === sequence.current) {
        setReport(next);
        setFailed(false);
      }
    } catch {
      if (id === sequence.current) {
        setReport(undefined);
        setFailed(true);
      }
    }
  };

  useEffect(() => {
    setReport(undefined);
    setRepaired(false);
    setTesting(false);
    setReceived(undefined);
    const check = () => { void refresh(); };
    check();
    window.addEventListener('focus', check);
    const interval = window.setInterval(() => {
      if (document.hasFocus()) check();
    }, 4000);
    return () => {
      sequence.current++;
      window.removeEventListener('focus', check);
      window.clearInterval(interval);
    };
  }, [shortcuts.triggerTranslation, shortcuts.toggleMonitoring, shortcuts.toggleWindow]);

  useEffect(() => {
    if (!testing) return;
    const api = window.toratext;
    const off = api.on('shortcut-received', key => {
      setReceived(keys => new Set(keys).add(key));
    });
    void api.shortcuts.test(true).catch(() => {
      setTesting(false);
      setFailed(true);
    });
    const timer = window.setTimeout(() => setTesting(false), SHORTCUT_TEST_MS);
    return () => {
      off();
      window.clearTimeout(timer);
      void api.shortcuts.test(false);
    };
  }, [testing]);

  const repair = async () => {
    setRepairing(true);
    setReceived(undefined);
    await refresh(true);
    setRepairing(false);
    setRepaired(true);
  };

  const values = Object.values(report?.states ?? {});
  const needsApproval = values.includes('not-approved') || values.includes('remapped');
  const hint = testing ? 'Press each shortcut within 15 seconds. Actions are paused during the test.'
    : repairing ? 'Registering shortcuts again. Approve any system prompt.'
    : failed ? 'Could not verify shortcuts. Try Repair.'
    : needsApproval ? 'Approve the system prompt or review ToraText in GNOME Settings → Keyboard.'
    : values.includes('unavailable') ? 'Try Repair. If a shortcut is already taken, change its keys.'
    : values.includes('unconfirmed') ? 'Your desktop could not confirm the bindings. Use Test to check them.'
    : repaired ? 'Registration checked again. Use Test to confirm key presses.' : '';

  return (
    <section aria-labelledby="shortcuts-heading">
      <div className="shortcut-tools">
        <h2 id="shortcuts-heading">Shortcuts</h2>
        <button className="quiet" type="button" disabled={repairing}
          onClick={() => { if (!testing) setReceived(new Set()); setTesting(!testing); }}>
          {testing ? 'Stop test' : 'Test'}
        </button>
        <button className="quiet" type="button" disabled={repairing || testing}
          onClick={() => void repair()}>Repair</button>
      </div>
      <p className="shortcut-hint" role="status">{hint}</p>
      {rows.map(([key, label]) => {
        const state = report?.states[key];
        const status = state ? labels[state] : failed ? labels.unconfirmed : 'Checking…';
        const press = received?.has(key) ? 'Received' : testing ? 'Waiting' : 'Not received';
        return (
          <ShortcutRecorder key={key} label={label} value={shortcuts[key]}
            disabled={testing || repairing}
            status={received && shortcuts[key] ? `${status} · ${press}` : status}
            onSave={value => onSave(key, value)} />
        );
      })}
    </section>
  );
}
