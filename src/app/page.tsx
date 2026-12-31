import { Suspense } from "react";
import { connection } from "next/server";
import { DashboardClient } from "@/components/dashboard-client";
import { getPublicHealthPayload } from "@/lib/health-service";

async function LiveDashboard() {
  await connection();
  const payload = await getPublicHealthPayload(30);
  return <DashboardClient initialData={payload} />;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-6xl px-4 py-12 text-sm text-zinc-400">
          Loading dashboard...
        </div>
      }
    >
      <LiveDashboard />
    </Suspense>
  );
}
