import { Suspense } from "react";
import { connection } from "next/server";
import { StatusHero } from "@/components/status-hero";
import { DEFAULT_LABELS, STATUS_STATES, type LiveStatus } from "@/lib/status";

async function Gallery() {
  await connection();
  const now = new Date().toISOString();
  return (
    <>
      {STATUS_STATES.map((state) => {
        const status: LiveStatus = {
          state,
          label: DEFAULT_LABELS[state],
          detail: "Preview of this state",
          since: now,
          source: "default",
          updatedAt: now,
          stale: false,
          next: null,
        };
        return <StatusHero key={state} initial={status} timezone="Asia/Kolkata" />;
      })}
    </>
  );
}

export default function PreviewPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-8">
      <h1 className="text-lg font-semibold text-zinc-100">Status gallery</h1>
      <Suspense fallback={null}>
        <Gallery />
      </Suspense>
    </div>
  );
}
