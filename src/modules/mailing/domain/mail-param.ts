import type { SequenceStep } from "./mail-templates";

// Paramètre d'URL `?mail=` partagé par /mailing/sequence (mail affiché) et
// /mailing/test (mail à tester) : lisible par un humain comme par un agent.

export const MAIL_PARAMS = ["premier", "relance1", "relance2"] as const;
export type MailParam = (typeof MAIL_PARAMS)[number];

export function stepFromMailParam(v: string | string[] | undefined): SequenceStep | null {
  const s = Array.isArray(v) ? v[0] : v;
  const i = (MAIL_PARAMS as readonly string[]).indexOf(s ?? "");
  return i === 0 || i === 1 || i === 2 ? i : null;
}

export function mailParamFromStep(step: SequenceStep): MailParam {
  return MAIL_PARAMS[step];
}
