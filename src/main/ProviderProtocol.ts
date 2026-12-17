import type { KeyChanges, KeyStatus } from '../core/ProviderKeys';
import type { TextProcessingResult } from '../core/TextProcessor';
import type { AppConfig } from '../core/types/ConfigTypes';

export type ProviderRequest =
  | { action: 'init'; directory: string; fallbacks: KeyChanges; testEndpoint?: string }
  | { action: 'status' }
  | { action: 'update' | 'migrate'; changes: KeyChanges }
  | { action: 'process'; config: AppConfig; text: string };

export type ProviderResult = Pick<TextProcessingResult,
  'action' | 'processedText' | 'detectedLanguage' | 'reason'>;

export type ProviderResponse =
  | { action: 'ok' }
  | { action: 'status'; status: KeyStatus }
  | { action: 'process'; result: ProviderResult }
  | { action: 'error'; message: string };

export const VAULT_ERROR = 'Could not access the system keyring. Unlock it and try again.';
