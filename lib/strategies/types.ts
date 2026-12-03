export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

export type Direction = "long" | "short";

export type Factor = { name: string; points: number; max: number; met: boolean };

export type Setup = {
  strategy: string;
  direction: Direction;
  /** "zone" = a price area to wait for; "reference" = the current market condition (no limit zone). */
  zoneType: "zone" | "reference";
  entryLow: number;
  entryHigh: number;
  stop: number;
  targets: number[];
  rewardRisk: number;
  score: number;
  factors: Factor[];
  reasons: string[];
  invalidation: string;
};

export type RiskSettings = { rewardRisk: number; stopBufferAtr: number; minScore: number };

export type StrategyResult =
  | { outcome: "setup"; setup: Setup; notes: string[] }
  | { outcome: "no_setup"; notes: string[] };

export type OptionDef =
  | { key: string; label: string; type: "select"; choices: { value: string; label: string }[]; default: string; help: string }
  | { key: string; label: string; type: "number"; min: number; max: number; step: number; default: number; help: string };

export type StrategyMeta = {
  slug: string;
  instructions: string;
  options: OptionDef[];
  minCandles: number;
  requiredData: string;
  supportsZones: boolean;
};

export type Settings = Record<string, string | number>;
