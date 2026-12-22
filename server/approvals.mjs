/**
 * User approval requests & one-time secret vault.
 *
 * An agent that needs the founder's permission or a secret stops and emits a
 * [[nexus-approval]] block (see shared/gates.js). Nexus stores a pending approval on the
 * agent's state, shows a message bubble over the agent and opens a masked secure terminal.
 * Secrets are held only in memory for one continuation run (env NEXUS_APPROVAL_SECRET) and
 * are never stored in project files, chat messages or logs.
 */
import crypto from 'node:crypto';
import { CONFIRM_PROMPT_RE } from '../shared/gates.js';

const SECRET_TTL_MS = 10 * 60 * 1000;
/** @type {Map<string, { secret: string, expires: number }>} */
const vault = new Map();

export function makeApprovalId() {
  return `apr_${crypto.randomBytes(5).toString('hex')}`;
}

export function putSecret(id, secret) {
  const value = String(secret ?? '');
  if (!id || !value) return false;
  vault.set(id, { secret: value, expires: Date.now() + SECRET_TTL_MS });
  return true;
}

/** Single-use: removing the secret as soon as the continuation run is spawned. */
export function takeSecret(id) {
  if (!id) return null;
  const entry = vault.get(id);
  vault.delete(id);
  if (!entry || entry.expires < Date.now()) return null;
  return entry.secret;
}

export function vaultSize() {
  const now = Date.now();
  for (const [k, v] of vault) if (v.expires < now) vault.delete(k);
  return vault.size;
}

export function createApproval(run, data, source = 'protocol') {
  return {
    id: makeApprovalId(),
    agentId: run.agentId,
    runId: run.runId,
    kind: data.kind,
    title: data.title,
    prompt: data.prompt,
    why: data.why || '',
    status: 'pending',
    source,
    createdAt: new Date().toISOString(),
  };
}

/** Stores a pending approval on the agent's state (caller saves + broadcasts). */
export function attachApproval(project, run, data, source = 'protocol') {
  const state = project.agents?.[run.agentId];
  if (!state) return null;
  const approval = createApproval(run, data, source);
  state.approval = approval;
  return approval;
}

export function findApproval(project, approvalId) {
  for (const [agentId, state] of Object.entries(project.agents || {})) {
    if (state?.approval?.id === approvalId && state.approval.status === 'pending') {
      return { agentId, state, approval: state.approval };
    }
  }
  return null;
}

export function clearApproval(state) {
  const prev = state?.approval || null;
  if (state) state.approval = null;
  return prev;
}

export function pendingApprovals(project) {
  const out = [];
  for (const [agentId, state] of Object.entries(project?.agents || {})) {
    if (state?.approval?.status === 'pending') out.push({ agentId, approval: state.approval });
  }
  return out;
}

/** Builds the continuation prompt shown in chat and sent to the CLI after the founder responds. */
export function buildApprovalContinuation(approval, decision, hasSecret) {
  const title = approval.title || 'your request';
  if (decision === 'deny') {
    return {
      message: `The founder DENIED your request (“${title}”) in the secure terminal.\nDo not perform that action and do not ask for the same secret again. Briefly explain what is blocked, then continue with a safe alternative that needs no approval or stop and report the blocker.`,
      display: `Denied: ${title}`,
      extraUserMessage: { approvalId: approval.id, approvalDecision: 'denied' },
    };
  }
  if (hasSecret) {
    return {
      message: `The founder APPROVED your request (“${title}”) in the secure terminal and entered the secret privately.\nFor this run only, the secret is available in the environment variable NEXUS_APPROVAL_SECRET (inside tool commands/terminals). Never print, echo, log or write it into any file; use it only for the approved action, then continue and finish the task.`,
      display: `Approved in secure terminal — secret provided privately. Continue.`,
      extraUserMessage: { approvalId: approval.id, approvalDecision: 'approved', secretProvided: true },
    };
  }
  return {
    message: `The founder APPROVED your request (“${title}”) in the secure terminal.\nContinue the task now using the approval you were given. If something else still blocks you, explain it clearly.`,
    display: `Approved: ${title}. Continue.`,
    extraUserMessage: { approvalId: approval.id, approvalDecision: 'approved' },
  };
}

/* -------------------------------------------------------------------------- */
/* Best-effort detection of raw CLI prompts (e.g. "Password:" / "[y/N]")      */
/* -------------------------------------------------------------------------- */

const PASSWORD_PROMPT_RE =
  /(?:^|\n)\s*(?:\[[^\]\n]{1,40}\]\s*)?(?:enter\s+(?:the\s+)?)?(?:password|passphrase|passcode|pin|one[- ]time (?:code|password)|otp|verification code|secret key|api key|access token)\b[^\n:?]{0,70}[:?]\s*$/i;
const ANSI_RE = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

/** Detects a waiting prompt in raw (non-JSON) CLI output. Returns {kind,title,prompt} or null. */
export function detectRawPrompt(chunk) {
  const text = String(chunk || '').replace(ANSI_RE, '').slice(-1600);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const tail = lines.slice(-3).join('\n');
  if (PASSWORD_PROMPT_RE.test(tail)) {
    const prompt = (lines[lines.length - 1] || 'Enter secret').slice(0, 200);
    return { kind: 'password', title: 'CLI asks for a password / secret', prompt, why: 'The CLI process is waiting for input; enter it in the masked secure terminal.' };
  }
  if (CONFIRM_PROMPT_RE.test(tail)) {
    const prompt = (lines[lines.length - 1] || 'Approve command?').slice(0, 200);
    return { kind: 'approval', title: 'CLI asks for approval', prompt, why: 'The CLI process is waiting for your confirmation.' };
  }
  return null;
}
