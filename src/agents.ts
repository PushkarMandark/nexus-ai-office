import {
  AGENTS as RAW_AGENTS,
  AGENT_MAP as RAW_AGENT_MAP,
  EFFORTS as RAW_EFFORTS,
  MODELS as RAW_MODELS,
  MODEL_MAP as RAW_MODEL_MAP,
  PROVIDERS as RAW_PROVIDERS,
  cliPreview as rawCliPreview,
  fallbackEffort as rawFallbackEffort,
} from '../shared/catalog.js';
import type { AgentDef, EffortDef, ModelDef, ProviderMeta } from './types';

export const AGENTS = RAW_AGENTS as AgentDef[];
export const AGENT_MAP = RAW_AGENT_MAP as Record<string, AgentDef>;
export const EFFORTS = RAW_EFFORTS as EffortDef[];
export const MODELS = RAW_MODELS as ModelDef[];
export const MODEL_MAP = RAW_MODEL_MAP as Record<string, ModelDef>;
export const PROVIDERS = RAW_PROVIDERS as Record<'codex' | 'claude' | 'opencode', ProviderMeta>;
export const PROVIDER_ORDER: Array<'codex' | 'claude' | 'opencode'> = ['codex', 'claude', 'opencode'];
export const cliPreview = rawCliPreview as (modelId: string, effort: string) => string;
export const fallbackEffort = rawFallbackEffort as (modelId: string, current?: string | null) => string;

/** CLI preview that also works for live-discovered models not present in the static catalog. */
export function cliPreviewModel(model: ModelDef | null | undefined, effort: string): string {
  if (!model) return '';
  if (model.provider === 'claude') return `claude -p --model ${model.modelArg} --effort ${effort}`;
  if (model.provider === 'opencode') return `opencode run --auto -m ${model.modelArg}${effort && effort !== 'default' ? `#${effort}` : ''}`;
  return `codex exec -m ${model.modelArg} -c model_reasoning_effort=${effort}`;
}

export function effortLabelOr(id: string): string {
  return EFFORTS.find((e) => e.id === id)?.label || id.charAt(0).toUpperCase() + id.slice(1);
}

export function getAgent(id: string): AgentDef | undefined {
  return AGENT_MAP[id];
}

export function effortLabel(id: string): string {
  return EFFORTS.find((e) => e.id === id)?.label || id;
}

export function providerModels(providerId: string): ModelDef[] {
  return MODELS.filter((m) => m.provider === providerId);
}
