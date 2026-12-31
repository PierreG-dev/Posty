import mongoose from "mongoose";
import { testImapConnection, testSmtpConnection, testTwentyConnection } from "@/modules/mailing/services/connection-tests";

// One-shot : lance les tests de connexion SMTP / IMAP / Twenty sur la
// configuration enregistrée et mémorise le résultat (checklist « Pour
// démarrer », onglets des réglages). Aucun mail n'est envoyé.
// Usage : npx tsx --env-file=.env scripts/check-connections.ts

async function main(): Promise<void> {
  const tests = [
    ["SMTP", testSmtpConnection],
    ["IMAP", testImapConnection],
    ["Twenty", testTwentyConnection],
  ] as const;
  for (const [name, run] of tests) {
    const r = await run();
    console.log(`${name.padEnd(6)} ${r.ok ? "OK    " : "ÉCHEC "} ${r.ok ? r.detail : r.error}`);
  }
  await mongoose.disconnect();
}

main().catch(async (err: unknown) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
