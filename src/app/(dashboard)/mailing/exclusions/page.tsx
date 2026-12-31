import { Ban } from "lucide-react";
import { listSuppressions } from "@/modules/mailing/repositories/suppressions-repo";
import { SuppressionsEditor } from "@/modules/mailing/ui/suppressions-editor";

export const metadata = { title: "Ne plus contacter" };

export const dynamic = "force-dynamic";

export default async function ExclusionsPage() {
  const list = await listSuppressions();
  return (
    <div className="p-8 space-y-6 max-w-4xl">
      <header className="space-y-1">
        <div className="flex items-center gap-3">
          <Ban size={22} strokeWidth={1.5} className="text-accent" />
          <h1 className="text-xl font-semibold">Ne plus contacter</h1>
        </div>
        <p className="text-sm text-fg-muted max-w-2xl">
          Adresses et domaines qui ne reçoivent plus aucun mail : ni séquence, ni campagne. Vérifié au moment de
          programmer un mail ET juste avant chaque envoi — un mail déjà programmé est annulé. À utiliser quand une école
          demande à ne plus être sollicitée (obligation en prospection B2B), ou pour exclure un domaine entier.
        </p>
      </header>
      <SuppressionsEditor
        initial={list.map((s) => ({
          _id: s._id,
          kind: s.kind,
          value: s.value,
          reason: s.reason,
          schools: s.companyIds.length,
          createdAt: s.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
