"use client";

import * as React from "react";
import { CheckCircle2, CircleX, Info, X } from "lucide-react";
import { Button, Dialog } from "./primitives";
import { cn } from "./cn";

// Remplace window.confirm / window.alert : même API à base de Promise, mais
// cohérente avec le design system et non bloquante.
//
//   const { confirm, toast } = useFeedback();
//   if (!(await confirm({ title: "Annuler ?", message: "…", danger: true }))) return;
//   toast({ tone: "success", text: "Annulé" });

export interface ConfirmOptions {
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  tone: ToastTone;
  text: string;
}

interface FeedbackApi {
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  toast: (t: { tone?: ToastTone; text: string }) => void;
}

const FeedbackContext = React.createContext<FeedbackApi | null>(null);

export function useFeedback(): FeedbackApi {
  const ctx = React.useContext(FeedbackContext);
  if (!ctx) throw new Error("useFeedback() hors de <FeedbackProvider>");
  return ctx;
}

// Les erreurs restent jusqu'à fermeture : un humain distrait ou un agent
// navigateur qui lit la page après coup ne doit pas les manquer.
const TOAST_MS = 8000;

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = React.useState<null | (ConfirmOptions & { resolve: (v: boolean) => void })>(null);
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const nextId = React.useRef(1);

  const confirm = React.useCallback(
    (opts: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...opts, resolve })),
    [],
  );

  const dismiss = React.useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);

  const toast = React.useCallback(
    ({ tone = "info", text }: { tone?: ToastTone; text: string }) => {
      const id = nextId.current++;
      setToasts((ts) => [...ts.slice(-3), { id, tone, text }]);
      if (tone !== "error") window.setTimeout(() => dismiss(id), TOAST_MS);
    },
    [dismiss],
  );

  const close = React.useCallback(
    (value: boolean) => {
      setPending((p) => {
        p?.resolve(value);
        return null;
      });
    },
    [],
  );

  const api = React.useMemo(() => ({ confirm, toast }), [confirm, toast]);

  return (
    <FeedbackContext.Provider value={api}>
      {children}

      <Dialog
        open={pending !== null}
        onClose={() => close(false)}
        title={pending?.title ?? ""}
        footer={
          <>
            <Button variant="ghost" onClick={() => close(false)}>
              {pending?.cancelLabel ?? "Annuler"}
            </Button>
            <Button variant={pending?.danger ? "danger" : "primary"} onClick={() => close(true)} autoFocus>
              {pending?.confirmLabel ?? "Confirmer"}
            </Button>
          </>
        }
      >
        {pending?.message ? <div className="text-sm text-fg-muted">{pending.message}</div> : null}
      </Dialog>

      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80" aria-live="polite" aria-label="Notifications">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            data-tone={t.tone}
            className={cn(
              "flex items-start gap-2 rounded-md border px-3 py-2 text-sm shadow-lg bg-surface",
              t.tone === "success" && "border-published/40 text-published",
              t.tone === "error" && "border-failed/40 text-failed",
              t.tone === "info" && "border-border text-fg",
            )}
          >
            {t.tone === "success" ? (
              <CheckCircle2 size={16} strokeWidth={1.5} className="shrink-0 mt-0.5" />
            ) : t.tone === "error" ? (
              <CircleX size={16} strokeWidth={1.5} className="shrink-0 mt-0.5" />
            ) : (
              <Info size={16} strokeWidth={1.5} className="shrink-0 mt-0.5" />
            )}
            <span className="flex-1 break-words">{t.text}</span>
            <button type="button" onClick={() => dismiss(t.id)} className="text-fg-muted hover:text-fg" aria-label="Fermer la notification">
              <X size={14} strokeWidth={1.5} />
            </button>
          </div>
        ))}
      </div>
    </FeedbackContext.Provider>
  );
}
