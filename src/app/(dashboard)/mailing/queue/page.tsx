import {
  countQueue,
  countQueueGroupedByStatus,
  listQueue,
  type ListQueueQuery,
} from "@/modules/mailing/repositories/mail-queue-repo";
import { MAIL_QUEUE_STATUSES, type MailQueueStatus } from "@/modules/mailing/domain/mail-queue";
import { QueueClient, type SerializableEntry } from "./QueueClient";

export const metadata = { title: "File d'envoi" };

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

// Ordre d'affichage par onglet : la file d'attente dans l'ordre où elle
// partira, le reste du plus récent au plus ancien.
const SORT_BY_STATUS: Record<MailQueueStatus, NonNullable<ListQueueQuery["sort"]>> = {
  pending: "priority",
  sending: "updated",
  sent: "updated",
  failed: "updated",
  cancelled: "updated",
};

function parseStatus(v: string | undefined): MailQueueStatus {
  return (MAIL_QUEUE_STATUSES as readonly string[]).includes(v ?? "") ? (v as MailQueueStatus) : "pending";
}

export default async function MailingQueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const status = parseStatus(sp.status);
  const page = Math.max(Number(sp.page) || 1, 1);
  const q = sp.q?.trim() || undefined;
  const query: ListQueueQuery = { status, q };

  const [entries, total, counts] = await Promise.all([
    listQueue({ ...query, sort: SORT_BY_STATUS[status], limit: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE }),
    countQueue(query),
    countQueueGroupedByStatus(),
  ]);
  const serializable: SerializableEntry[] = entries.map((e) => ({
    ...e,
    createdAt: e.createdAt.toISOString(),
    sentAt: e.sentAt?.toISOString() ?? null,
    updatedAt: e.updatedAt.toISOString(),
  }));
  return (
    <QueueClient
      entries={serializable}
      status={status}
      q={q ?? ""}
      counts={counts}
      page={page}
      pages={Math.max(1, Math.ceil(total / PAGE_SIZE))}
      total={total}
    />
  );
}
