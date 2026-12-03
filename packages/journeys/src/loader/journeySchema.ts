/** Journey file types and validation. Pure: no file system, no DOM. */

export interface SelectStep {
  select: string;
}

export type ExpectKind = 'text' | 'testId' | 'spoken';

export interface ExpectStep {
  expect: { text: string } | { testId: string } | { spoken: string };
}

export type Step = SelectStep | ExpectStep;

export interface Journey {
  name: string;
  app: string;
  maxPresses: number;
  steps: Step[];
  /** Optional. localStorage entries (key to string value) set before the page loads. */
  storage?: Record<string, string>;
}

export type FieldPath = string;

export interface ValidationResult {
  valid: boolean;
  /** First invalid field, in the fixed check order. Present only when invalid. */
  firstInvalidField?: FieldPath;
}

export const EXPECT_KINDS: readonly ExpectKind[] = ['text', 'testId', 'spoken'];

const ok: ValidationResult = { valid: true };
const bad = (field: FieldPath): ValidationResult => ({ valid: false, firstInvalidField: field });

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

/** Checks one step. `index` is used to name the field, e.g. `steps[2].expect`. */
export function validateStep(value: unknown, index: number): ValidationResult {
  const at = `steps[${index}]`;
  if (!isPlainObject(value)) return bad(at);
  const keys = Object.keys(value);
  if (keys.length !== 1) return bad(at);
  const key = keys[0]!;
  if (key === 'select') {
    return isNonEmptyString(value.select) ? ok : bad(`${at}.select`);
  }
  if (key === 'expect') {
    const e = value.expect;
    if (!isPlainObject(e)) return bad(`${at}.expect`);
    const ekeys = Object.keys(e);
    if (ekeys.length !== 1) return bad(`${at}.expect`);
    const kind = ekeys[0]!;
    if (!(EXPECT_KINDS as readonly string[]).includes(kind)) return bad(`${at}.expect`);
    return isNonEmptyString(e[kind]) ? ok : bad(`${at}.expect.${kind}`);
  }
  return bad(at);
}

/** Checks a whole journey. Order: name, app, maxPresses, steps, then each step. */
export function validateJourney(value: unknown): ValidationResult {
  if (!isPlainObject(value)) return bad('(root)');
  if (!isNonEmptyString(value.name)) return bad('name');
  if (typeof value.app !== 'string') return bad('app');
  const max = value.maxPresses;
  if (typeof max !== 'number' || !Number.isInteger(max) || max <= 0) return bad('maxPresses');
  if (!Array.isArray(value.steps) || value.steps.length === 0) return bad('steps');
  for (let i = 0; i < value.steps.length; i++) {
    const r = validateStep(value.steps[i], i);
    if (!r.valid) return r;
  }
  if (value.storage !== undefined) {
    if (!isPlainObject(value.storage)) return bad('storage');
    for (const [k, v] of Object.entries(value.storage)) {
      if (typeof v !== 'string') return bad(`storage.${k}`);
    }
  }
  return ok;
}

export function isSelectStep(step: Step): step is SelectStep {
  return 'select' in step;
}

/** The kind and value of an expect step. */
export function expectationOf(step: ExpectStep): { kind: ExpectKind; value: string } {
  const e = step.expect as Record<string, string>;
  const kind = EXPECT_KINDS.find((k) => k in e)!;
  return { kind, value: e[kind]! };
}