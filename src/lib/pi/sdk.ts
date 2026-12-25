/**
 * Typed access to the Pi SDK (sdk.minepi.com/pi-sdk.js, read 2026-12-22).
 * Covers what Amanah and the spikes use, including calls missing from the docs.
 */
export type PiScope =
  | "username"
  | "payments"
  | "wallet_address"
  | "in_app_notifications"
  | "preferred_language"
  | "roles"
  | "platform";

export interface PiAuthResult {
  accessToken: string;
  user: { uid: string; username?: string; [key: string]: unknown };
}

export interface PiShareFile {
  file: Blob | string;
  filename: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  title?: string;
  message?: string;
}

interface ExecuteOptions {
  mode?: "simulate" | "submit";
}

export interface PiSubscriptionApi {
  registerService(
    merchant: string,
    name: string,
    priceStroops: string,
    periodSeconds: string,
    trialSeconds: string,
    approvePeriods: string,
    options?: ExecuteOptions,
  ): Promise<unknown>;
  subscribe(
    subscriber: string,
    serviceId: string,
    autoRenew: boolean,
    periods: string,
    options?: ExecuteOptions,
  ): Promise<unknown>;
  process(
    merchant: string,
    serviceId: string,
    offset: number,
    limit: number,
    options?: ExecuteOptions,
  ): Promise<unknown>;
  getMerchantServices(merchant: string, options?: ExecuteOptions): Promise<unknown>;
  extendSubscription(
    subscriber: string,
    subId: string,
    periods: string,
    options?: ExecuteOptions,
  ): Promise<unknown>;
  cancel(subscriber: string, subId: string, options?: ExecuteOptions): Promise<unknown>;
  isSubscriptionActive(subscriber: string, serviceId: string): Promise<unknown>;
}

export interface PiPaymentCallbacks {
  onReadyForServerApproval: (paymentId: string) => void;
  onReadyForServerCompletion: (paymentId: string, txid: string) => void;
  onCancel: (paymentId: string) => void;
  /** `payment` is there when an earlier one is still unfinished. */
  onError: (error: Error, payment?: unknown) => void;
}

export interface PiSdk {
  init(config: { version: "2.0"; sandbox?: boolean }): Promise<void> | void;
  authenticate(
    scopes: PiScope[],
    onIncompletePaymentFound: (payment: unknown) => void,
  ): Promise<PiAuthResult>;
  /** Opens Pi's own payment screen. The callbacks can each run more than once. */
  createPayment(
    payment: { amount: number; memo: string; metadata: object },
    callbacks: PiPaymentCallbacks,
  ): unknown;
  nativeFeaturesList(): Promise<string[]>;
  /** Resolves with the scanned text, or null. */
  scanQrCode(config?: unknown): Promise<string | null>;
  shareFile(options: PiShareFile): Promise<void>;
  openShareDialog(title: string, message: string): unknown;
  copyText(text: string): Promise<unknown>;
  /** PiNet only. Rejects everywhere else. */
  showDownloadPiBrowserModal(): Promise<void>;
  getPiHostAppInfo(): Promise<{ hostApp?: string }>;
  Wallet: {
    signTransaction(xdr: string): Promise<unknown>;
    submitTransaction(xdr: string): Promise<unknown>;
    getUserMigratedWalletAddresses(): Promise<{ wallets: { publicKey: string }[] }>;
    getUserWalletAddresses(): Promise<{ wallets: { publicKey: string }[] }>;
  };
  SmartContract: {
    Subscription: PiSubscriptionApi;
    pollTransaction(hash: string): Promise<{ status: string }>;
  };
}

declare global {
  interface Window {
    Pi?: PiSdk;
  }
}

const PI_SDK_URL = "https://sdk.minepi.com/pi-sdk.js";

/**
 * Pi Browser, the Sandbox and PiNet all load the app in a frame. In a plain
 * browser tab nothing answers the SDK's messages, so its calls hang for two
 * minutes. Check this first.
 */
export function insidePiHost(): boolean {
  if (typeof window === "undefined") return false;
  return window.parent !== window || /PiBrowser/i.test(navigator.userAgent);
}

/**
 * Whether Pi sign-in can work here: Pi Browser or the Sandbox, but not PiNet,
 * which shows the app to people who don't have Pi Browser yet.
 */
export function insidePiApp(): boolean {
  if (typeof window === "undefined") return false;
  if (/PiBrowser/i.test(navigator.userAgent)) return true;
  if (window.parent === window) return false;
  const origins = window.location.ancestorOrigins;
  const embedder = origins && origins.length > 0 ? origins[0] : document.referrer;
  return !/^https:\/\/([^/]+\.)?pinet\.com(\/|$)/.test(embedder);
}

/**
 * The same question as `insidePiApp`, as text the home page runs before React
 * loads. Written out by hand: the server's own copy of that function is compiled
 * for the server, where the answer is always no. A test keeps the two in step.
 */
export const INSIDE_PI_APP_TEXT = `(function(){
if(/PiBrowser/i.test(navigator.userAgent))return true;
if(window.parent===window)return false;
var o=window.location.ancestorOrigins,e=o&&o.length>0?o[0]:document.referrer;
return !/^https:\\/\\/([^/]+\\.)?pinet\\.com(\\/|$)/.test(e)
})()`;

/**
 * The Sandbox only answers when the SDK runs in sandbox mode, and Pi Browser
 * only when it doesn't. Going by who embeds us lets one server do both.
 */
export function insideSandbox(): boolean {
  if (process.env.NEXT_PUBLIC_PI_SANDBOX === "1") return true;
  const embedder = window.location.ancestorOrigins?.[0] ?? document.referrer;
  return /^https:\/\/sandbox\.minepi\.com(\/|$)/.test(embedder);
}

export class PiTimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label} did not answer within ${Math.round(ms / 1000)} s`);
    this.name = "PiTimeoutError";
  }
}

export function withTimeout<T>(label: string, work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new PiTimeoutError(label, ms)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

let markReady: (sdk: PiSdk) => void;
let markFailed: (error: Error) => void;
let ready: Promise<PiSdk>;
function waitAgain() {
  ready = new Promise<PiSdk>((resolve, reject) => {
    markReady = resolve;
    markFailed = reject;
  });
  ready.catch(() => {}); // Each caller handles its own failure.
}
waitAgain();

/** Resolves once the script has loaded and `Pi.init` has been called. */
export function piReady(ms = 20_000): Promise<PiSdk> {
  loadPi(); // Again, if the script didn't load the first time.
  return withTimeout("Pi SDK", ready, ms);
}

let started = false;

function startPi() {
  if (started || !window.Pi) return;
  started = true;
  const sandbox = insideSandbox();
  try {
    // Not awaited: in a plain browser it never settles, and calls queue anyway.
    Promise.resolve(window.Pi.init({ version: "2.0", sandbox })).catch((error) =>
      console.warn("[pi] init failed", error),
    );
    markReady(window.Pi);
  } catch (error) {
    markFailed(error instanceof Error ? error : new Error(String(error)));
  }
}

let requested = false;

/**
 * Called by the root layout on every page, so Pi counts the visit. The script is
 * 290 KB to download. A <Script> tag would fetch it ahead of our own code, which
 * holds up a slow phone for a second or more, so it's added once the app is up.
 */
export function loadPi() {
  if (requested) return;
  requested = true;
  const add = (retriesLeft: number) => {
    const script = document.createElement("script");
    script.src = PI_SDK_URL;
    script.onload = startPi;
    script.onerror = () => {
      script.remove();
      if (retriesLeft > 0) setTimeout(add, 2_000, retriesLeft - 1);
      else {
        markFailed(new Error("The Pi SDK script did not load"));
        // The next thing that needs Pi can try from the start.
        requested = false;
        waitAgain();
      }
    };
    document.head.append(script);
  };
  add(2);
}
