// Étapes de l'assistant de campagne (?etape=…), pilotables par URL.

export const CAMPAIGN_STEPS = ["message", "destinataires", "verifier"] as const;
export type CampaignStep = (typeof CAMPAIGN_STEPS)[number];

export const CAMPAIGN_STEP_LABEL: Record<CampaignStep, string> = {
  message: "Message",
  destinataires: "Destinataires",
  verifier: "Vérifier et programmer",
};

export function parseCampaignStep(v: string | string[] | undefined): CampaignStep {
  const s = Array.isArray(v) ? v[0] : v;
  return (CAMPAIGN_STEPS as readonly string[]).includes(s ?? "") ? (s as CampaignStep) : "message";
}
