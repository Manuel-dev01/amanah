"use client";

import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { api } from "@/lib/client/api";
import { memoFor, newShortCode } from "@/lib/intents/codes";
import {
  insidePiHost,
  piReady,
  withTimeout,
  type PiAuthResult,
  type PiScope,
  type PiShareFile,
} from "@/lib/pi/sdk";
import { signedXdrFrom } from "@/lib/pi/signed-xdr";
import { CopyButton } from "../copy-button";
import { Notice } from "../notice";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { useRecorder, type LogEntry } from "./use-recorder";

const QUICK = 20_000;
/** Long enough for a person to read and approve something in the wallet. */
const HUMAN = 115_000;
const WATCH_MS = 180_000;

const SCOPES: PiScope[] = [
  "username",
  "payments",
  "wallet_address",
  "roles",
  "in_app_notifications",
  "preferred_language",
];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Internal test page for the Day-1 spikes. English only, never linked. */
export function SpikeHarness({
  network,
  amount,
  sandbox,
  runId,
}: {
  network: "testnet" | "mainnet";
  amount: string;
  sandbox: boolean;
  runId: string;
}) {
  const { entries, log, step } = useRecorder(runId);
  const [running, setRunning] = useState<string | null>(null);
  const [buyer, setBuyer] = useState("");
  const [seller, setSeller] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [manual, setManual] = useState<{ memo: string; address: string } | null>(null);
  const auth = useRef<PiAuthResult | null>(null);

  async function run(name: string, work: () => Promise<void>) {
    setRunning(name);
    try {
      await work();
    } catch {
      // Already recorded by the step that failed.
    } finally {
      setRunning(null);
    }
  }

  const need = (value: string, what: string) => {
    if (!value.trim()) {
      const error = new Error(`Fill in "${what}" first`);
      log("setup", what, "error", error);
      throw error;
    }
    return value.trim();
  };

  /**
   * A raw SDK probe, not Amanah's sign-in: the token stays in memory for the
   * other tests, is never saved, and starts no session.
   */
  async function signIn(spike: string): Promise<string> {
    if (auth.current) return auth.current.accessToken;
    const pi = await piReady();
    const result = await step(spike, `authenticate (${SCOPES.join(", ")})`, () =>
      withTimeout(
        "Pi.authenticate",
        pi.authenticate(SCOPES, (payment) =>
          log(spike, "incomplete payment found", "info", payment),
        ),
        HUMAN,
      ),
    );
    auth.current = result;
    return result.accessToken;
  }

  async function watch(spike: string, account: string, memo: string, label: string) {
    const start = Date.now();
    return step(spike, label, async () => {
      let lookups = 0;
      while (Date.now() - start < WATCH_MS) {
        lookups++;
        const query = new URLSearchParams({ account, memo });
        const { payment } = await api<{ payment: { createdAt: string } | null }>(
          `/api/spikes/horizon?${query}`,
        ).catch(() => ({ payment: null }));
        if (payment) {
          return {
            secondsToDetect: (Date.now() - start) / 1000,
            secondsAfterLedgerClose: (Date.now() - Date.parse(payment.createdAt)) / 1000,
            lookups,
            payment,
          };
        }
        await wait(1500);
      }
      throw new Error(`No payment with memo ${memo} after ${WATCH_MS / 1000} s`);
    });
  }

  const s1 = () =>
    run("S1", async () => {
      const source = need(buyer, "Buyer wallet");
      const destination = need(seller, "Seller wallet");
      const memo = memoFor(newShortCode());
      await signIn("S1");
      const pi = await piReady();
      const { xdr } = await step("S1", "server builds the payment", () =>
        api<{ xdr: string }>("/api/spikes/payment-xdr", {
          method: "POST",
          json: { source, destination, memo },
        }),
      );
      const response = await step("S1", "Pi.Wallet.signTransaction", () =>
        withTimeout("signTransaction", pi.Wallet.signTransaction(xdr), HUMAN),
      );
      const signed = await step("S1", "find the signed XDR in the answer", async () => {
        const value = signedXdrFrom(response);
        if (!value) throw new Error("No signed XDR in the answer. Its shape is logged above.");
        return value;
      });
      await step("S1", "Pi.Wallet.submitTransaction", () =>
        withTimeout("submitTransaction", pi.Wallet.submitTransaction(signed), HUMAN),
      );
      await watch("S1", destination, memo, "found on Horizon");
    });

  const s2 = () =>
    run("S2", async () => {
      const accessToken = await signIn("S2");
      const pi = await piReady();
      const probe = (name: string, work: () => Promise<unknown>) =>
        step("S2", name, () => withTimeout(name, work(), QUICK)).catch(() => null);
      const wallets = await probe("Pi.Wallet.getUserMigratedWalletAddresses", () =>
        pi.Wallet.getUserMigratedWalletAddresses(),
      );
      await probe("Pi.Wallet.getUserWalletAddresses (undocumented)", () =>
        pi.Wallet.getUserWalletAddresses(),
      );
      await probe("server: /v2/me, /user_migrated_wallets, /user_wallets", () =>
        api("/api/spikes/me", { method: "POST", json: { accessToken } }),
      );
      const first = (wallets as { wallets?: { publicKey?: string }[] } | null)?.wallets?.[0];
      if (first?.publicKey && !buyer) setBuyer(first.publicKey);
    });

  const features = () =>
    run("S3a", async () => {
      const pi = await piReady();
      const probe = (name: string, work: () => Promise<unknown>) =>
        step("S3", name, () => withTimeout(name, work(), QUICK)).catch(() => null);
      await probe("Pi.getPiHostAppInfo", () => pi.getPiHostAppInfo());
      await probe("Pi.nativeFeaturesList", () => pi.nativeFeaturesList());
    });

  const scan = () =>
    run("S3b", async () => {
      const pi = await piReady();
      await step("S3", "Pi.scanQrCode (null means cancelled)", () =>
        withTimeout("scanQrCode", pi.scanQrCode(), HUMAN),
      );
    });

  const share = () =>
    run("S3c", async () => {
      const pi = await piReady();
      const options = await step("S3", "make a PNG", testCard);
      await step("S3", "Pi.shareFile", () =>
        withTimeout("shareFile", pi.shareFile(options), HUMAN),
      );
    });

  const s4 = () =>
    run("S4", async () => {
      const accessToken = await signIn("S4");
      await step("S4", "server sends a notification to you", () =>
        api("/api/spikes/notify", { method: "POST", json: { accessToken } }),
      );
    });

  const arrived = () =>
    log("S4", "tester saw the notification", "ok", { confirmedAt: new Date().toISOString() });

  const s5read = () =>
    run("S5a", async () => {
      const merchant = need(seller, "Seller wallet");
      const { Subscription } = (await piReady()).SmartContract;
      await step("S5", "getMerchantServices", () =>
        withTimeout("getMerchantServices", Subscription.getMerchantServices(merchant), 45_000),
      );
      await step("S5", "registerService (simulate, no signature)", () =>
        withTimeout(
          "registerService",
          Subscription.registerService(merchant, "Amanah Pro test", "1000000", "3600", "0", "1", {
            mode: "simulate",
          }),
          45_000,
        ),
      );
    });

  const s5subscribe = () =>
    run("S5b", async () => {
      const subscriber = need(buyer, "Buyer wallet");
      const service = need(serviceId, "Service ID");
      await signIn("S5");
      const pi = await piReady();
      const { Subscription } = pi.SmartContract;
      const submitted = await step("S5", "subscribe (opens Pi Wallet)", () =>
        withTimeout("subscribe", Subscription.subscribe(subscriber, service, true, "5"), HUMAN),
      );
      const hash = hashFrom(submitted);
      if (hash) {
        await step("S5", "pollTransaction", () =>
          withTimeout("pollTransaction", pi.SmartContract.pollTransaction(hash), 90_000),
        );
      }
      await step("S5", "isSubscriptionActive", () =>
        withTimeout(
          "isSubscriptionActive",
          Subscription.isSubscriptionActive(subscriber, service),
          45_000,
        ),
      );
    });

  const s5process = () =>
    run("S5c", async () => {
      const merchant = need(seller, "Seller wallet");
      const service = need(serviceId, "Service ID");
      await signIn("S5");
      const { Subscription } = (await piReady()).SmartContract;
      await step("S5", "process (signed by the merchant wallet)", () =>
        withTimeout("process", Subscription.process(merchant, service, 0, 20), HUMAN),
      );
    });

  const s6 = () =>
    run("S6", async () => {
      const address = need(seller, "Seller wallet");
      const memo = memoFor(newShortCode());
      setManual({ memo, address });
      await watch("S6", address, memo, "wallet payment with a typed memo found");
    });

  return (
    <div className="space-y-8">
      <Notice tone={network === "mainnet" ? "danger" : "info"}>
        <strong>
          {network === "mainnet" ? "MAINNET: this spends real Pi." : "Testnet: Test Pi only."}
        </strong>{" "}
        Each payment test sends {amount} Pi. SDK sandbox flag: {sandbox ? "on" : "off"}. Run {runId}
        .
      </Notice>
      <HostNotice />

      <section className="space-y-4">
        <Field
          label="Buyer wallet"
          value={buyer}
          onChange={setBuyer}
          hint="The wallet on this phone. S2 fills it in when it can."
        />
        <Field
          label="Seller wallet"
          value={seller}
          onChange={setSeller}
          hint="A second active test wallet. For S5, the merchant wallet."
        />
        <Field
          label="Service ID"
          value={serviceId}
          onChange={setServiceId}
          hint="S5 only. Shown after you register the plan in the Developer Portal."
        />
        <p className="text-muted-foreground text-sm">
          Public addresses only. Never type a passphrase here.
        </p>
      </section>

      <Spike id="S1" question="Does Pi Wallet sign a payment our server built?">
        <Run id="S1" running={running} onClick={s1}>{`Run S1 (sends ${amount} Pi)`}</Run>
      </Spike>
      <Spike
        id="S2"
        question="What does verified look like?"
        note="Run once with a KYC-verified account and once with one that isn't."
      >
        <Run id="S2" running={running} onClick={s2}>
          Run S2
        </Run>
      </Spike>
      <Spike
        id="S3"
        question="Do the camera and share sheet work?"
        note="For the scanner: run it once on a QR code, then once and close it."
      >
        <Run id="S3a" running={running} onClick={features}>
          List native features
        </Run>
        <Run id="S3b" running={running} onClick={scan}>
          Scan a QR code
        </Run>
        <Run id="S3c" running={running} onClick={share}>
          Share a PNG
        </Run>
      </Spike>
      <Spike
        id="S4"
        question="Do notifications arrive?"
        note="Close Pi Browser right after sending, then tap the notification when it comes."
      >
        <Run id="S4" running={running} onClick={s4}>
          Send me a notification
        </Run>
        <Run id="S4b" running={running} onClick={arrived}>
          It arrived
        </Run>
      </Spike>
      <Spike
        id="S5"
        question="Do subscriptions work? (Testnet only)"
        note="Register a plan in the Developer Portal first, so Pi Wallet shows our name."
      >
        <Run id="S5a" running={running} onClick={s5read}>
          Read and simulate
        </Run>
        <Run id="S5b" running={running} onClick={s5subscribe}>
          Subscribe
        </Run>
        <Run id="S5c" running={running} onClick={s5process}>
          Collect a renewal
        </Run>
      </Spike>
      <Spike
        id="S6"
        question="How fast do we see a payment?"
        note="Start, then send the payment from Pi Wallet by hand. It watches for 3 minutes."
      >
        <Run id="S6" running={running} onClick={s6}>
          Start watching
        </Run>
        {manual && (
          <dl className="bg-muted space-y-3 rounded-lg p-3">
            {[
              ["Amount", amount],
              ["Address", manual.address],
              ["Memo", manual.memo],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <dt className="text-muted-foreground text-sm">{label}</dt>
                  <dd className="font-mono text-sm break-all">{value}</dd>
                </div>
                <CopyButton text={value} label={label} />
              </div>
            ))}
          </dl>
        )}
      </Spike>

      <Log entries={entries} runId={runId} network={network} />
    </div>
  );
}

function Run({
  id,
  running,
  onClick,
  children,
}: {
  id: string;
  running: string | null;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button variant="secondary" disabled={running !== null} onClick={onClick} className="w-full">
      {running === id ? "Running…" : children}
    </Button>
  );
}

const noSubscription = () => () => {};

function HostNotice() {
  const inside = useSyncExternalStore(noSubscription, insidePiHost, () => true);
  if (inside) return null;
  return (
    <Notice tone="caution">
      This isn&apos;t Pi Browser, so every SDK test will time out. Open this page in Pi Browser.
    </Notice>
  );
}

function Field({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint: string;
}) {
  const id = label.toLowerCase().replaceAll(" ", "-");
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={`${id}-hint`}
        className="font-mono text-sm"
      />
      <p id={`${id}-hint`} className="text-muted-foreground text-sm">
        {hint}
      </p>
    </div>
  );
}

function Spike({
  id,
  question,
  note,
  children,
}: {
  id: string;
  question: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="bg-card space-y-3 rounded-xl p-4">
      <h2 className="font-bold">
        {id}: {question}
      </h2>
      {note && <p className="text-muted-foreground text-sm">{note}</p>}
      {children}
    </section>
  );
}

function Log({ entries, runId, network }: { entries: LogEntry[]; runId: string; network: string }) {
  const report = () =>
    [
      `Amanah spikes, run ${runId}, ${network}`,
      navigator.userAgent,
      ...entries.map(
        (e) =>
          `\n[${e.at}] ${e.spike} ${e.step}: ${e.outcome} (${e.durationMs} ms)\n${JSON.stringify(e.detail, null, 2)}`,
      ),
    ].join("\n");
  return (
    <section className="space-y-3" aria-live="polite">
      <h2 className="text-xl font-extrabold tracking-tight">Results</h2>
      {entries.length === 0 ? (
        <p className="text-muted-foreground">Nothing has run yet.</p>
      ) : (
        <>
          <CopyButton text={report()} label="Copy all results" />
          <ol className="space-y-2">
            {[...entries].reverse().map((e) => (
              <li key={e.key} className="bg-card rounded-lg p-3 text-sm">
                <p className="font-semibold">
                  <span className={e.outcome === "error" ? "text-destructive" : "text-primary"}>
                    {e.outcome.toUpperCase()}
                  </span>{" "}
                  {e.spike}: {e.step} ({e.durationMs} ms)
                </p>
                {e.saved === false && (
                  <p className="text-destructive">
                    Not saved to the server. Copy it before you leave.
                  </p>
                )}
                <pre className="mt-1 max-h-60 overflow-auto font-mono text-xs break-all whitespace-pre-wrap">
                  {JSON.stringify(e.detail, null, 2)}
                </pre>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

async function testCard(): Promise<PiShareFile> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 600;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  context.fillStyle = "#0a5c43";
  context.fillRect(0, 0, 600, 600);
  context.fillStyle = "#fff";
  context.font = "bold 56px sans-serif";
  context.fillText("Amanah share test", 50, 320);
  const file = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!file) throw new Error("The PNG could not be made");
  return { file, filename: "amanah-test.png", mimeType: "image/png", message: "Amanah share test" };
}

function hashFrom(value: unknown): string | null {
  if (typeof value === "string" && /^[0-9a-f]{64}$/i.test(value)) return value;
  if (value && typeof value === "object") {
    for (const key of ["hash", "txHash", "transactionHash", "txid"]) {
      const found = (value as Record<string, unknown>)[key];
      if (typeof found === "string") return found;
    }
  }
  return null;
}
