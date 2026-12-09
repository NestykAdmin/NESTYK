import React from "react";
import { Text, View } from "react-native";
import { MobileButton, tokens, useMobileTheme } from "@nestyk/ui/native";
import type { AgentContract } from "@nestyk/types";
import { fillTemplate, useLocale } from "@nestyk/i18n";
import { localeTag } from "../lib/lead-format";
import { SlipReturnControl } from "./SlipReturnControl";
import { isFulfilledReservation } from "../lib/contract-status";

export function ReservationPaymentCard({
  contract,
  busy,
  onOpen,
  onUpload,
  onIssueReceipt,
  onCreateInvoice,
  onReturnSlip,
}: {
  contract: AgentContract;
  busy: boolean;
  onOpen: (kind: "invoice" | "receipt" | "payment-slip") => void;
  onUpload?: () => void;
  onIssueReceipt?: () => void;
  onCreateInvoice?: () => void;
  /** D11 (AC-3.4): the agent returns the tenant's slip with a reason. */
  onReturnSlip?: (reason: string) => Promise<boolean | void> | boolean | void;
}) {
  const { theme } = useMobileTheme();
  const { t, locale } = useLocale();
  const pc = t.contracts.payment;
  const payment = contract.reservationPayment;
  const closed = ["cancelled", "expired", "terminated"].includes(
    contract.status,
  );
  // Q14 (QA SIT 8 Dec 2026): a closed letter's unpaid invoice is cancelled with it, never "awaiting payment".
  const paymentStatus = contract.receiptUrl ? "paid" : contract.status === "cancelled" ? "cancelled" : payment?.status ?? "unpaid";
  const status = {
    unpaid: { label: pc.status.unpaid, color: "#92400E", background: "#FFFBEB" },
    submitted: { label: pc.status.submitted, color: "#1E3A8A", background: "#EFF6FF" },
    paid: { label: pc.status.paid, color: "#166534", background: "#F0FDF4" },
    cancelled: { label: pc.status.cancelled, color: "#475569", background: "#F1F5F9" },
  }[paymentStatus];
  const text = {
    color: theme.textSecondary,
    fontFamily: tokens.typography.native.body,
    fontSize: 14,
    lineHeight: 22,
  };
  return (
    <View
      style={{
        backgroundColor: theme.card,
        borderColor: theme.border,
        borderWidth: 1,
        borderRadius: 16,
        padding: 16,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <Text
          style={{
            color: theme.textHeading,
            fontFamily: tokens.typography.native.headingTh,
            fontSize: 18,
            lineHeight: 27,
          }}
        >
          {pc.title}
        </Text>
        <View style={{ borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: status.background }}>
          <Text
            accessibilityLabel={fillTemplate(pc.statusA11y, { status: status.label })}
            style={{ ...text, color: status.color, fontSize: 13 }}
          >
            {status.label}
          </Text>
        </View>
      </View>
      <Text style={text}>{fillTemplate(pc.linked, { no: contract.contractNo })}</Text>
      <Text style={text}>
        {fillTemplate(pc.total, {
          amount: `฿${(payment?.total ?? contract.reservationFee ?? 0).toLocaleString(
            localeTag(locale),
            { minimumFractionDigits: 2, maximumFractionDigits: 2 },
          )}`,
        })}
      </Text>
      {(paymentStatus === "paid" || paymentStatus === "submitted") && (
        <Text style={text}>
          {paymentStatus === "paid"
            ? pc.paidHint
            : pc.submittedHint}
        </Text>
      )}
      {closed && <Text style={text}>{isFulfilledReservation(contract) ? pc.fulfilled : pc.closed}</Text>}
      {paymentStatus === "unpaid" && !closed && payment?.slipReturnReason && (
        <Text style={{ ...text, color: "#991B1B" }}>
          {fillTemplate(t.contracts.slipReturn.returned, { reason: payment.slipReturnReason })}
        </Text>
      )}
      {contract.invoiceUrl ? (
        <MobileButton
          variant="outline"
          disabled={busy}
          onPress={() => onOpen("invoice")}
        >
          {pc.viewInvoice}
          {payment?.invoiceDocumentNo ? ` ${payment.invoiceDocumentNo}` : ""}
        </MobileButton>
      ) : onCreateInvoice && !closed ? (
        <MobileButton disabled={busy} onPress={onCreateInvoice}>
          {pc.createInvoice}
        </MobileButton>
      ) : (
        <Text style={text}>{pc.noInvoice}</Text>
      )}
      {contract.invoiceUrl &&
        !payment &&
        !contract.receiptUrl &&
        onCreateInvoice &&
        !closed && (
          <MobileButton disabled={busy} onPress={onCreateInvoice}>
            {pc.createLinkedInvoice}
          </MobileButton>
        )}
      {payment?.paymentSlipUrl && (
        <MobileButton
          variant="outline"
          disabled={busy}
          onPress={() => onOpen("payment-slip")}
        >
          {pc.viewSlip}
        </MobileButton>
      )}
      {onReturnSlip && paymentStatus === "submitted" && !closed && (
        // A new slip starts a new control: a reason typed for the earlier slip is not kept for it.
        <SlipReturnControl key={payment?.submittedAt ?? ""} busy={busy} onReturn={onReturnSlip} />
      )}
      {onUpload &&
        payment &&
        contract.invoiceUrl &&
        !contract.receiptUrl &&
        !closed && (
          <>
            <MobileButton disabled={busy} isLoading={busy} onPress={onUpload}>
              {payment?.status === "submitted"
                ? pc.reuploadSlip
                : pc.uploadSlip}
            </MobileButton>
            <Text style={text}>
              {pc.uploadHint}
            </Text>
          </>
        )}
      {contract.receiptUrl ? (
        <MobileButton
          variant="outline"
          disabled={busy}
          onPress={() => onOpen("receipt")}
        >
          {pc.viewReceipt}
          {payment?.receiptDocumentNo ? ` ${payment.receiptDocumentNo}` : ""}
        </MobileButton>
      ) : onIssueReceipt && payment && contract.invoiceUrl && !closed ? (
        <MobileButton disabled={busy} onPress={onIssueReceipt}>
          {pc.verify}
        </MobileButton>
      ) : null}
    </View>
  );
}