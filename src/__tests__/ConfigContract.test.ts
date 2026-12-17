import * as fs from "node:fs";
import * as path from "node:path";
import { DEFAULT_CONFIG } from "../core/constants/DefaultConfig";
import { normalizeConfig, validateAppConfig } from "../utils/ConfigValidator";

describe("configuration contract", () => {
  it("keeps the shipped example, runtime defaults, and package version in sync", () => {
    const root = path.resolve(__dirname, "../..");
    const example = JSON.parse(
      fs.readFileSync(path.join(root, "config/app.config.json"), "utf8")
    );
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8")
    ) as { version: string };

    expect(validateAppConfig(example)).toBe(true);
    expect(example).toEqual(DEFAULT_CONFIG);
    expect(packageJson.version).toBe(DEFAULT_CONFIG.version);
  });

  it("rejects injected credentials and provider URLs and drops them during normalization", () => {
    const config = {
      ...DEFAULT_CONFIG,
      translationService: {
        ...DEFAULT_CONFIG.translationService,
        apiKey: "legacy-secret",
        apiKeys: { openai: "openai-secret" },
        endpoint: "https://example.invalid/",
      },
      grammarService: { ...DEFAULT_CONFIG.grammarService, apiKey: "grammar-secret" },
    };

    expect(validateAppConfig(config)).toBe(false);
    expect(normalizeConfig(config)).toEqual(DEFAULT_CONFIG);
    expect(validateAppConfig({
      ...DEFAULT_CONFIG, grammarService: { ...config.grammarService, endpoint: "https://example.invalid" },
    })).toBe(false);
  });
});
