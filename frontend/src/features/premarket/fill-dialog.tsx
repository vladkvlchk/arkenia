"use client";

import { useState } from "react";
import { maxUint256, parseUnits } from "viem";
import { usePublicClient } from "wagmi";
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  NumberInput,
  TokenAmount,
  useToast,
} from "@/shared/ui";
import { useWallet } from "@/shared/lib/mock-wallet";
import { fmtCount } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { ApiOrder } from "@/lib/api/client";
import { usePremarket, type Order } from "@/lib/hooks/premarket";
import { useToken, useTokenActions } from "@/lib/hooks/campaign";
import { confirmTransaction } from "@/lib/tx/confirm";
import { failureToast } from "@/lib/tx/failure";

type Addr = `0x${string}`;

interface FillDialogProps {
  campaign: Addr;
  /** The order to take, or null while the dialog is closed. */
  order: ApiOrder | null;
  /** Viewer's shares in this cohort — the ceiling when taking a bid. */
  yourShares: number;
  onClose: () => void;
  /** Called after a confirmed fill so the parent can mask indexer lag. */
  onFilled: (orderId: string, shares: number) => void;
}

/**
 * Takes one resting order on-chain via fillOrder, partially or in full. Taking
 * an ask pays the maker USDC (allowance preflight); taking a bid hands over
 * cohort shares. Opened from the list of resting orders, and from the order
 * ticket when the price typed there could be had right away.
 */
export function FillDialog({ campaign, order, yourShares, onClose, onFilled }: FillDialogProps) {
  const wallet = useWallet();
  const { toast } = useToast();
  const publicClient = usePublicClient();
  const premarket = usePremarket(campaign);
  const { approve } = useTokenActions();
  const { allowance } = useToken(wallet.address as Addr | undefined, campaign);

  const [amount, setAmount] = useState("");
  const [filling, setFilling] = useState(false);
  const [step, setStep] = useState<string | null>(null);

  // Another order starts from an empty amount: the one typed was meant for a different price.
  const [shownId, setShownId] = useState(order?.id);
  if (order?.id !== shownId) {
    setShownId(order?.id);
    setAmount("");
  }

  const connected = wallet.status === "connected";
  const parsed = parseFloat(amount) || 0;
  const takingAsk = order?.side === "ask"; // you buy shares, pay USDC
  const cap = order ? (takingAsk ? order.remaining : Math.min(order.remaining, yourShares)) : 0;
  const cost = order ? parsed * order.price : 0;

  const amountError =
    order && parsed > cap
      ? takingAsk
        ? `Only ${fmtCount(order.remaining, "share")} ${order.remaining === 1 ? "remains" : "remain"} in this order`
        : `You can sell at most ${fmtCount(cap, "share")}`
      : undefined;
  const valid = connected && order !== null && parsed > 0 && !amountError;

  async function fill() {
    if (!valid || !order) return;
    setFilling(true);
    try {
      const fillShares = parseUnits(parsed.toFixed(6), 6);
      if (takingAsk) {
        // Paying the maker in USDC — make sure the contract can pull it from you.
        const needed = parseUnits((cost * 1.001).toFixed(6), 6); // headroom for ceil rounding
        if (allowance < needed) {
          setStep(`Approving ${TOKEN_SYMBOL}…`);
          await confirmTransaction(publicClient, await approve(campaign, maxUint256), "Approval");
        }
      }

      setStep("Filling on-chain…");
      const o = order.fill.order;
      const struct: Order = {
        maker: o.maker,
        isSell: o.isSell,
        cohortId: BigInt(o.cohortId),
        shareAmount: BigInt(o.shareAmount),
        usdcAmount: BigInt(o.usdcAmount),
        nonce: BigInt(o.nonce),
        deadline: BigInt(o.deadline),
      };
      const txHash = await confirmTransaction(
        publicClient,
        await premarket.fillOrder(struct, order.fill.signature, fillShares)
      );

      onFilled(order.id, parsed);
      onClose();
      toast({
        title: takingAsk ? "Shares bought" : "Shares sold",
        description: `${fmtCount(parsed, "share")} of Cohort #${order.cohortIndex} at ${order.price.toFixed(3)} ${TOKEN_SYMBOL}.`,
        intent: "success",
        txHash,
      });
    } catch (e) {
      toast(failureToast(takingAsk ? "Purchase" : "Sale", e));
    } finally {
      setFilling(false);
      setStep(null);
    }
  }

  return (
    <Dialog open={order !== null} onOpenChange={(v) => !v && !filling && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {takingAsk ? "Buy" : "Sell"} shares of Cohort #{order?.cohortIndex}
          </DialogTitle>
          <DialogDescription>
            Settles on-chain against the maker's signed order at{" "}
            {order?.price.toFixed(3)} {TOKEN_SYMBOL} per share.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <NumberInput
            label="Shares"
            value={amount}
            onChange={setAmount}
            placeholder="0"
            balance={cap}
            balanceLabel={takingAsk ? "Available" : "You can sell"}
            balancePrecision="auto"
            error={amountError}
          />
          <div className="flex items-baseline justify-between border-t border-line pt-3 text-[13px]">
            <span className="text-ink-muted">{takingAsk ? "You pay ≈" : "You receive ≈"}</span>
            <TokenAmount value={cost} className="text-ink" />
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" disabled={filling} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!valid} loading={filling} onClick={fill}>
            {step ?? (takingAsk ? "Buy shares" : "Sell shares")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
