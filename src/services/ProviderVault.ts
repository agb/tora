import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { Entry } from '@napi-rs/keyring';
import { KEY_NAMES, KeyChanges, KeyName, KeyStatus, validKeyChanges } from '../core/ProviderKeys';

interface Credential {
  getPassword(): string | null;
  setPassword(value: string): void;
  deleteCredential(): boolean;
}

export function systemVault(directory: string): ProviderVault {
  const profile = createHash('sha256').update(resolve(directory)).digest('hex');
  return new ProviderVault(name => new Entry(`com.toratext.app.${profile}`, name, {
    // Never fall back to the Linux session-only kernel keyring.
    linux: { store: 'secret-service' },
  }));
}

export class ProviderVault {
  constructor(private readonly entry: (name: KeyName) => Credential) {}

  read(name: KeyName): string | null {
    return this.entry(name).getPassword();
  }

  status(fallbacks: KeyChanges): KeyStatus {
    const status: KeyStatus = {};
    for (const name of KEY_NAMES) {
      if (this.read(name)) status[name] = 'saved';
      else if (fallbacks[name]) status[name] = 'environment';
    }
    return status;
  }

  update(changes: KeyChanges, migrate = false): void {
    if (!validKeyChanges(changes)) throw new Error('Invalid credential update');
    const undo: Array<() => void> = [];
    try {
      for (const name of KEY_NAMES) {
        const value = changes[name];
        if (value === undefined) continue;
        const entry = this.entry(name);
        const previous = entry.getPassword();
        if (previous === value) continue;
        if (migrate && previous !== null) throw new Error('Credential conflict');
        undo.push(() => this.write(entry, previous));
        this.write(entry, value);
      }
    } catch {
      for (const restore of undo.reverse()) {
        try { restore(); } catch { /* The keyring may have locked mid-update. */ }
      }
      throw new Error('Could not update the system keyring');
    }
  }

  private write(entry: Credential, value: string | null): void {
    if (value === null) entry.deleteCredential();
    else entry.setPassword(value);
    if (entry.getPassword() !== value) throw new Error('Credential verification failed');
  }
}
