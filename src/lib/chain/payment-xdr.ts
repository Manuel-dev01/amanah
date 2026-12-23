import "server-only";
import { Account, Asset, Memo, Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { normalizeAmount } from "@/lib/money";
import { network as currentNetwork, type NetworkConfig } from "@/lib/pi/network";
import { baseFee, HorizonError, loadSequence } from "./horizon";

export class PaymentBuildError extends Error {
  constructor(
    readonly code: "invalid_wallet" | "same_wallet" | "wallet_not_active",
    readonly side: "source" | "destination",
  ) {
    super(`${code}: ${side}`);
    this.name = "PaymentBuildError";
  }
}

export const isWalletAddress = (value: string) => StrKey.isValidEd25519PublicKey(value);

interface PaymentParams {
  source: string;
  destination: string;
  amount: string;
  memo: string;
}

/** Pure construction, separated from Horizon so it can be tested offline. */
export function buildPaymentXdr(
  params: PaymentParams & { sequence: string; fee: string },
  net: NetworkConfig = currentNetwork,
): string {
  return new TransactionBuilder(new Account(params.source, params.sequence), {
    fee: params.fee,
    networkPassphrase: net.passphrase,
  })
    .addOperation(
      Operation.payment({
        destination: params.destination,
        asset: Asset.native(),
        amount: normalizeAmount(params.amount),
      }),
    )
    .addMemo(Memo.text(params.memo))
    .setTimeout(180)
    .build()
    .toXDR();
}

/**
 * Path A: an unsigned buyer-to-seller payment for the buyer to sign in their
 * own Pi Wallet. Amanah never holds a key or the funds.
 */
export async function preparePayment(
  params: PaymentParams,
  net: NetworkConfig = currentNetwork,
): Promise<string> {
  if (!isWalletAddress(params.source)) throw new PaymentBuildError("invalid_wallet", "source");
  if (!isWalletAddress(params.destination)) {
    throw new PaymentBuildError("invalid_wallet", "destination");
  }
  if (params.source === params.destination) {
    throw new PaymentBuildError("same_wallet", "destination");
  }
  const active = (account: string, side: "source" | "destination") =>
    loadSequence(account, net).catch((error) => {
      if (error instanceof HorizonError && error.status === 404) {
        throw new PaymentBuildError("wallet_not_active", side);
      }
      throw error;
    });
  const [sequence, , fee] = await Promise.all([
    active(params.source, "source"),
    active(params.destination, "destination"),
    baseFee(net),
  ]);
  return buildPaymentXdr({ ...params, sequence, fee }, net);
}
