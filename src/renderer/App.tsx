import { useEffect, useRef, useState } from 'react';
import ShortcutRecorder, { ShortcutSaveResult } from './components/ShortcutRecorder';
import './styles/index.css';

interface Activity {
  action: string;
  detectedLanguage: string;
  targetLanguage: string;
  processed: string;
  original: string;
  timestamp: number;
}

type AppStatus = 'idle' | 'active' | 'processing' | 'error';

const STATUS_LABELS: Record<AppStatus, string> = {
  idle: 'Off',
  active: 'Watching',
  processing: 'Working',
  error: 'Error',
};

export default function App() {
  const [isMonitoring, setIsMonitoring] = useState(false);
  const monitoringRef = useRef(false);
  const [status, setStatus] = useState<AppStatus>('idle');
  const [activities, setActivities] = useState<Activity[]>([]);
  const [triggerShortcut, setTriggerShortcut] = useState('CmdOrCtrl+Alt+C');

  const updateMonitoring = (enabled: boolean) => {
    monitoringRef.current = enabled;
    setIsMonitoring(enabled);
    setStatus(enabled ? 'active' : 'idle');
  };

  useEffect(() => {
    let errorTimer: ReturnType<typeof setTimeout> | undefined;

    void window.toratext.clipboard.getStatus().then(({ isRunning }) => {
      updateMonitoring(isRunning);
    });
    void window.toratext.config.get().then((value) => {
      setTriggerShortcut(value.shortcuts.triggerTranslation);
    });

    const disposeStatus = window.toratext.on('clipboard-status-changed', (enabled) => {
      updateMonitoring(Boolean(enabled));
    });
    const disposeStarted = window.toratext.on('processing-started', () => {
      setStatus('processing');
    });
    const disposeComplete = window.toratext.on('processing-complete', (data) => {
      setStatus(monitoringRef.current ? 'active' : 'idle');
      const activity: Activity = data;
      if (activity.action !== 'skipped') {
        setActivities((current) => [activity, ...current].slice(0, 6));
      }
    });
    const disposeError = window.toratext.on('processing-error', () => {
      setStatus('error');
      clearTimeout(errorTimer);
      errorTimer = setTimeout(() => {
        setStatus(monitoringRef.current ? 'active' : 'idle');
      }, 3000);
    });
    const disposeConfig = window.toratext.on('config-changed', (value) => {
      setTriggerShortcut(value.shortcuts.triggerTranslation);
    });

    return () => {
      clearTimeout(errorTimer);
      disposeStatus();
      disposeStarted();
      disposeComplete();
      disposeError();
      disposeConfig();
    };
  }, []);

  const toggleMonitoring = async () => {
    const result = await window.toratext.clipboard.toggle();
    updateMonitoring(result.isRunning);
  };

  const saveTranslationShortcut = async (accelerator: string): Promise<ShortcutSaveResult> => {
    const result = await window.toratext.shortcuts.update('triggerTranslation', accelerator);
    setTriggerShortcut(result.config.shortcuts.triggerTranslation);
    return { success: result.success, error: result.error };
  };

  return (
    <main className="shell">
      <header className="topbar">
        <span className="wordmark">TORA</span>
        <nav aria-label="Window controls">
          <button className="text-button" onClick={() => window.toratext.window.openSettings()}>
            Settings
          </button>
          <button className="text-button" onClick={() => window.toratext.window.hide()}>
            Hide
          </button>
        </nav>
      </header>

      <section className="hero" aria-labelledby="status-heading">
        <div>
          <p className="eyebrow">Clipboard</p>
          <h1 id="status-heading">{STATUS_LABELS[status]}</h1>
        </div>
        <button
          className={`switch ${isMonitoring ? 'is-on' : ''}`}
          type="button"
          role="switch"
          aria-checked={isMonitoring}
          aria-label="Clipboard monitoring"
          onClick={toggleMonitoring}
        >
          <span />
        </button>
      </section>

      <section className="shortcut-guide" aria-labelledby="shortcut-guide-heading">
        <div>
          <h2 id="shortcut-guide-heading">Translate anywhere</h2>
          <p>Select text in any app, then press this shortcut.</p>
        </div>
        <ShortcutRecorder
          compact
          label="Translation shortcut"
          value={triggerShortcut}
          onSave={saveTranslationShortcut}
        />
      </section>

      <section className="activity" aria-labelledby="activity-heading">
        <div className="section-heading">
          <h2 id="activity-heading">Recent</h2>
          {activities.length > 0 && (
            <button className="text-button" onClick={() => setActivities([])}>Clear</button>
          )}
        </div>

        {activities.length === 0 ? (
          <p className="empty">Your translations from this session will appear here.</p>
        ) : (
          <ol className="activity-list">
            {activities.map((item) => (
              <li key={`${item.timestamp}-${item.original}`}>
                <div className="activity-meta">
                  <span>{item.action}</span>
                  <span>{item.detectedLanguage || 'auto'} → {item.targetLanguage}</span>
                </div>
                <p>{item.processed || item.original}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

    </main>
  );
}
