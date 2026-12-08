import { RuleEngine } from "@gm-bangkok/sdk";
import bundle from "virtual:rule-bundle";

let engine: Promise<RuleEngine> | undefined;

// RuleEngine exposes evaluate, citation and the verified bundle info.
export function loadRules() {
  if (!engine) {
    engine = fetch(new URL(bundle.url, document.baseURI)).then(async (response) => {
      if (!response.ok) throw new Error(`Rule bundle unavailable (HTTP ${response.status}).`);
      return new RuleEngine({ bundleJson: await response.text(), expectedSha256: bundle.sha256 });
    });
  }
  return engine;
}
