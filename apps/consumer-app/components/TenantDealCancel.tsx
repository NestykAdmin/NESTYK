import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, Text, View } from "react-native";
import { localizedError, useLocale } from "@nestyk/i18n";
import { MobileButton, MobileInput, tokens, useMobileTheme } from "@nestyk/ui/native";
import type { AgentContract, AgentTenant } from "@nestyk/types";
import { cancelDeal, getDealCancellationPreview, recordDealRefund } from "../lib/agent-contracts-api";
import { cancelAgentBooking, getAgentTenant } from "../lib/agent-tenants-api";
import { bangkokDateKey } from "../lib/lease-term";
import { tenantDealCancelTarget } from "../lib/tenant-deal-cancel";
import { DealCancellationCard } from "./DealCancellationCard";
import { DesktopActions } from "./DesktopActions";
import { DetailCard } from "./TenantDetailParts";

/**
 * S41/Q12 (QA SIT 8 Dec 2026): cancel the deal from the tenant or the lead page, even before the booking letter.
 * With a letter or lease it is the contract's own deal cancellation (fault, evidence, money, refund); without one,
 * only a reason. `onChanged` reloads the page's tenant or lead.
 */
export function TenantDealCancel({ tenant, onChanged }: { tenant: AgentTenant; onChanged: () => void }) {
  const { t, locale } = useLocale();
  const { theme } = useMobileTheme();
  const d = t.agent.tenants.detail;
  const dc = t.contracts.dealCancel;
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const target = tenantDealCancelTarget(tenant);
  if (!target && !notice) return null;

  async function save(run: () => Promise<unknown>, done: string) {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await run();
      setNotice(done);
      setAsking(false);
      setReason("");
      onChanged();
      return true;
    } catch (e) {
      setError(localizedError(e, d.dealCancelFailed, locale));
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const contract: AgentContract | null = target?.kind === "contract" ? target.contract : null;
  return (
    <DetailCard>
      {contract ? (
        <DealCancellationCard
          key={`cancel:${contract.id}`}
          contract={contract}
          busy={busy}
          today={bangkokDateKey()}
          loadPreview={() => getDealCancellationPreview(contract.id)}
          onOpen={(url) => void Linking.openURL(url).catch(() => {})}
          onCancel={(input, evidence) => save(() => cancelDeal(contract.id, input, evidence), dc.done)}
          onRecordRefund={(refundedOn, proof) => save(() => recordDealRefund(contract.id, refundedOn, proof), dc.refundDone)}
        />
      ) : target?.kind === "booking" ? (
        <View style={s.form}>
          <Text style={[s.title, { color: theme.textHeading }]}>{d.dealCancelTitle}</Text>
          <Text style={[s.body, { color: theme.textSecondary }]}>{d.dealCancelNoLetterHint}</Text>
          {asking ? (
            <>
              <MobileInput
                label={d.dealCancelReason}
                value={reason}
                onChangeText={setReason}
                editable={!busy}
                maxLength={500}
                multiline
                required
              />
              <DesktopActions align="end">
                <MobileButton variant="outline" disabled={busy} onPress={() => { setAsking(false); setReason(""); }}>
                  {d.dealCancelKeep}
                </MobileButton>
                <MobileButton
                  disabled={busy || !reason.trim()}
                  onPress={() => void save(() => cancelAgentBooking(tenant.id, reason.trim()), d.dealCancelDone)}
                >
                  {d.dealCancelConfirm}
                </MobileButton>
              </DesktopActions>
            </>
          ) : (
            <MobileButton variant="outline" onPress={() => { setNotice(""); setError(""); setAsking(true); }}>
              {d.dealCancelTitle}
            </MobileButton>
          )}
        </View>
      ) : null}
      {!!notice && <Text style={[s.body, { color: "#166534" }]}>{notice}</Text>}
      {!!error && (
        <Text accessibilityRole="alert" style={[s.body, { color: "#991B1B" }]}>
          {error}
        </Text>
      )}
    </DetailCard>
  );
}

/** The lead page's way in: loads the booked lead's tenant, then the same cancellation as the tenant page. */
export function LeadDealCancel({ tenantId, onChanged }: { tenantId: number; onChanged: () => void }) {
  const { t, locale } = useLocale();
  const { theme } = useMobileTheme();
  const [tenant, setTenant] = useState<AgentTenant | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    getAgentTenant(tenantId)
      .then((row) => active && setTenant(row))
      .catch((e) => active && setError(localizedError(e, t.agent.tenants.detail.dealCancelLoadFailed, locale)));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, attempt]);
  if (error)
    return (
      <Text accessibilityRole="alert" style={[s.body, { color: "#991B1B" }]}>
        {error}
      </Text>
    );
  if (!tenant) return <ActivityIndicator size="small" color={theme.spinner} />;
  return (
    <TenantDealCancel
      tenant={tenant}
      onChanged={() => {
        setAttempt((n) => n + 1);
        onChanged();
      }}
    />
  );
}

const s = StyleSheet.create({
  form: { gap: 12 },
  title: { fontFamily: tokens.typography.native.headingTh, fontSize: 16, lineHeight: 24 },
  body: { fontFamily: tokens.typography.native.body, fontSize: 14, lineHeight: 22 },
});
