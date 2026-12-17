import { KeyChanges, KeyName } from '../core/ProviderKeys';
import { ConfiguredTextProcessor, MissingProviderKey } from '../services/ConfiguredTextProcessor';
import { ProviderVault, systemVault } from '../services/ProviderVault';
import { validateAppConfig } from '../utils/ConfigValidator';
import { ProviderRequest, ProviderResponse, VAULT_ERROR } from './ProviderProtocol';

let vault: ProviderVault;
let fallbacks: KeyChanges;
let testEndpoint: string | undefined;

async function handle(request: ProviderRequest): Promise<ProviderResponse> {
  switch (request.action) {
    case 'init':
      vault = systemVault(request.directory);
      fallbacks = request.fallbacks;
      testEndpoint = request.testEndpoint;
      return { action: 'ok' };
    case 'status':
      return { action: 'status', status: vault.status(fallbacks) };
    case 'migrate':
    case 'update':
      vault.update(request.changes, request.action === 'migrate');
      return { action: 'ok' };
    case 'process': {
      if (!validateAppConfig(request.config) || typeof request.text !== 'string') {
        return { action: 'error', message: 'Invalid processing request' };
      }
      const used: string[] = [];
      const readKey = (name: KeyName): string | undefined => {
        const key = vault.read(name) ?? fallbacks[name];
        if (key) used.push(key);
        return key ?? undefined;
      };
      const processor = new ConfiguredTextProcessor(readKey, testEndpoint);
      const { action, processedText, detectedLanguage, reason } =
        await processor.process(request.config, request.text);
      if (used.some(key => processedText.includes(key))) {
        return { action: 'error', message: 'Invalid provider response' };
      }
      return { action: 'process', result: { action, processedText, detectedLanguage, reason } };
    }
  }
}

process.parentPort.on('message', async ({ data }: { data: { id: number; request: ProviderRequest } }) => {
  let response: ProviderResponse;
  try {
    response = await handle(data.request);
  } catch (error) {
    response = { action: 'error', message: error instanceof MissingProviderKey ? error.message : VAULT_ERROR };
  }
  process.parentPort.postMessage({ id: data.id, response });
});
