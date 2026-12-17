import { TextProcessor, TextProcessingResult } from "../core/TextProcessor";
import { AppConfig } from "../core/types/ConfigTypes";
import { LanguageDetectionResult } from "../core/types/LanguageTypes";
import { ModelTranslationService } from "./ModelTranslationService";
import { KeyName, PROVIDERS, usesModelCorrection } from "../core/ProviderKeys";
import { TranslationServiceFactory } from "./TranslationServiceFactory";
import { LanguageToolService } from "./LanguageToolService";
import { isCodeText, isMostlyUrls } from "../utils/TextPreprocessor";

export class MissingProviderKey extends Error {}

/** Never cache an adapter or key beyond the operation that uses it. */
export class ConfiguredTextProcessor {
  constructor(
    private readonly readKey: (name: KeyName) => string | undefined,
    private readonly testEndpoint?: string,
  ) {}

  public async process(
    config: AppConfig,
    text: string
  ): Promise<TextProcessingResult> {
    const skipReason = ConfiguredTextProcessor.getSkipReason(config, text);
    if (skipReason) {
      return this.createSkippedResult(text, skipReason);
    }

    const processor = await this.getProcessor(config);
    return processor.processText(text);
  }

  public static getSkipReason(config: AppConfig, text: string): string | undefined {
    const trimmed = text.trim();
    if (!trimmed) return "Empty input";
    if (trimmed.length < config.clipboard.minTextLength) return "Text too short";
    if (trimmed.length > config.clipboard.maxTextLength) return "Text too long";
    if (isCodeText(trimmed)) return "Text appears to be code";
    if (isMostlyUrls(trimmed)) return "Text is mostly URLs";
    return undefined;
  }

  public async detectLanguage(
    config: AppConfig,
    text: string
  ): Promise<LanguageDetectionResult> {
    const processor = await this.getProcessor(config);
    return processor.detectLanguage(text);
  }

  private createSkippedResult(text: string, reason: string): TextProcessingResult {
    return {
      originalText: text,
      processedText: text,
      detectedLanguage: "unknown",
      confidence: 0,
      action: "skipped",
      reason,
    };
  }

  private async getProcessor(config: AppConfig): Promise<TextProcessor> {
    const translationService = this.createTranslationService(config);
    let correctionService;
    if (config.grammarService.enabled) {
      if (usesModelCorrection(config.targetLanguage)) {
        if (translationService instanceof ModelTranslationService) correctionService = translationService;
      } else {
        correctionService = new LanguageToolService({
          endpoint: this.testEndpoint ?? config.grammarService.endpoint,
          apiKey: this.readKey("languagetool"),
        });
      }
    }

    const processor = new TextProcessor(
      {
        targetLanguage: config.targetLanguage,
        minTextLength: config.clipboard.minTextLength,
        maxTextLength: config.clipboard.maxTextLength,
        skipCode: true,
        skipUrls: true,
        enableTranslation: config.translationService.enabled,
        enableGrammarCorrection: config.grammarService.enabled,
        confidenceThreshold: config.languageDetection.confidenceThreshold,
        whitelist: config.languageDetection.whitelist,
        blacklist: config.languageDetection.blacklist,
      },
      translationService,
      correctionService
    );

    await processor.initialize();
    return processor;
  }

  private createTranslationService(config: AppConfig) {
    if (!config.translationService.enabled) {
      return undefined;
    }

    const provider = config.translationService.provider;
    const { key, label } = PROVIDERS[provider];
    const apiKey = this.readKey(key);
    if (!apiKey) throw new MissingProviderKey(`${label} API key is not configured`);

    return TranslationServiceFactory.create(provider, { apiKey, endpoint: this.testEndpoint });
  }
}
