import { app, utilityProcess, UtilityProcess } from 'electron';
import { join } from 'node:path';
import type { KeyChanges, KeyStatus } from '../core/ProviderKeys';
import type { AppConfig } from '../core/types/ConfigTypes';
import type { ProviderRequest, ProviderResponse, ProviderResult } from './ProviderProtocol';

const UNAVAILABLE = 'Provider process unavailable. Restart ToraText and try again.';

export function takeProviderEnvironment(env: Record<string, string | undefined>): KeyChanges {
  const keys = {
    openai: env.OPENAI_API_KEY,
    deepseek: env.DEEPSEEK_API_KEY,
    anthropic: env.ANTHROPIC_API_KEY,
    gemini: env.GEMINI_API_KEY,
    google: env.GOOGLE_TRANSLATE_API_KEY || env.GOOGLE_API_KEY,
  };
  for (const name of ['OPENAI', 'DEEPSEEK', 'ANTHROPIC', 'GEMINI', 'GOOGLE_TRANSLATE', 'GOOGLE']) {
    delete env[`${name}_API_KEY`];
  }
  return keys;
}

export class ProviderProcess {
  private readonly child: UtilityProcess;
  private sequence = 0;
  private stopped = false;
  private readonly pending = new Map<number, (reply: ProviderResponse) => void>();

  constructor() {
    const variables = [
      'HOME', 'USER', 'LANG', 'TMPDIR', 'XDG_RUNTIME_DIR', 'XDG_DATA_HOME', 'XDG_CONFIG_HOME',
      'DBUS_SESSION_BUS_ADDRESS', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA',
      'LOCALAPPDATA', 'NODE_ENV', 'TORA_DATA_DIR',
    ];
    const env: Record<string, string> = {};
    for (const name of variables) {
      const value = process.env[name];
      if (value !== undefined) env[name] = value;
    }
    this.child = utilityProcess.fork(join(__dirname, 'providerWorker.js'), [], {
      serviceName: 'ToraText providers',
      env,
      stdio: 'ignore',
    });
    this.child.on('message', ({ id, response }: { id: number; response: ProviderResponse }) => {
      this.pending.get(id)?.(response);
    });
    this.child.once('exit', () => {
      this.stopped = true;
      for (const finish of this.pending.values()) finish({ action: 'error', message: UNAVAILABLE });
    });
  }

  async initialize(directory: string, fallbacks: KeyChanges): Promise<void> {
    const testEndpoint = !app.isPackaged && process.env.NODE_ENV === 'test' && process.env.TORA_DATA_DIR
      ? process.env.TORA_TEST_ENDPOINT : undefined;
    if (testEndpoint && !/^http:\/\/127\.0\.0\.1:\d+\/$/.test(testEndpoint)) {
      throw new Error('Invalid test endpoint');
    }
    await this.send({ action: 'init', directory, fallbacks, testEndpoint });
  }

  async status(): Promise<KeyStatus> {
    const response = await this.send({ action: 'status' });
    if (response.action !== 'status') throw new Error(UNAVAILABLE);
    return response.status;
  }

  async update(changes: KeyChanges, migrate = false): Promise<void> {
    if (Object.keys(changes).length) {
      await this.send({ action: migrate ? 'migrate' : 'update', changes });
    }
  }

  async process(config: AppConfig, text: string): Promise<ProviderResult> {
    const response = await this.send({ action: 'process', config, text });
    if (response.action !== 'process') throw new Error(UNAVAILABLE);
    return response.result;
  }

  stop(): void {
    if (!this.stopped) this.child.kill();
  }

  private send(request: ProviderRequest): Promise<ProviderResponse> {
    return new Promise((resolve, reject) => {
      if (this.stopped) return reject(new Error(UNAVAILABLE));
      const id = ++this.sequence;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.stop();
        reject(new Error(UNAVAILABLE));
      }, request.action === 'process' ? 210000 : 30000);
      this.pending.set(id, response => {
        clearTimeout(timer);
        this.pending.delete(id);
        if (response.action === 'error') reject(new Error(response.message));
        else resolve(response);
      });
      try {
        this.child.postMessage({ id, request });
      } catch {
        this.pending.get(id)?.({ action: 'error', message: UNAVAILABLE });
      }
    });
  }
}
