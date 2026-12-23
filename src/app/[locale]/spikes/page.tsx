import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { SpikeHarness } from "@/components/spikes/harness";
import { pageLocale } from "@/i18n/page";
import { newShortCode } from "@/lib/intents/codes";
import { PI_NETWORK } from "@/lib/pi/network";
import { SPIKE_AMOUNT, spikesEnabled } from "@/lib/spikes/server";

export const metadata: Metadata = { title: "Spikes", robots: { index: false, follow: false } };

export default async function SpikesPage({ params }: PageProps<"/[locale]/spikes">) {
  await pageLocale(params);
  await connection();
  if (!spikesEnabled()) notFound();
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight">Spike harness</h1>
      <SpikeHarness
        runId={newShortCode()}
        network={PI_NETWORK}
        amount={SPIKE_AMOUNT}
        sandbox={process.env.NEXT_PUBLIC_PI_SANDBOX === "1"}
      />
    </>
  );
}
