import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocale } from '@nestyk/i18n';
import { MobileIcon, MobileInput, tokens, useMobileTheme } from '@nestyk/ui/native';
import { interpolate } from '@nestyk/feature-listing';
import { StatusBadge } from '../agent-web/ui/StatusBadge';
import type { StatusIntent } from '../agent-web/ui/statusIntent';
import { SELF_OWNER_LOCALE_TAG } from '../../lib/self-owner-dashboard';
import {
  countSelfOwnerRooms,
  filterSelfOwnerRooms,
  groupSelfOwnerContracts,
  isFulfilledReservation,
  isRentContract,
  applySelfOwnerSignatures,
  selfOwnerContractStore,
  selfOwnerToday,
  type SelfOwnerContract,
  type SelfOwnerContractFilter,
  type SelfOwnerContractStatus,
  type SelfOwnerRoomContracts,
  type SelfOwnerSignResult,
} from '../../lib/self-owner-contracts';
import { contractDetailView, contractParty, contractStatusLabel } from './contract-detail-rows';
import { MobileSelfOwnerPager } from './MobileSelfOwnerPager';
import { MobileSkeletonCards } from './MobileSkeletonCards';
import { MobileLoadError } from './MobileLoadError';
import { SELF_OWNER_ROOMS_PAGE_SIZE, clampPage } from '../../lib/self-owner-rooms';
import type { SelfOwnerContractsPageProps } from './SelfOwnerContractsPage.types';
import { MobileSelfOwnerContractSigning } from './MobileSelfOwnerContractSigning';
import { MobileSelfOwnerContractSignFlow } from './MobileSelfOwnerContractSignFlow';
import { SelfOwnerContractDocument } from './SelfOwnerContractDocument';
import { selfOwnerDocumentLoader, selfOwnerHasDocument } from './document-loader';
import { TabTransition } from '../TabTransition';
import { useStepSlide } from './useStepSlide';

const FILTERS: SelfOwnerContractFilter[] = ['all', 'awaiting_signature', 'processing', 'ending_soon', 'active', 'ended'];
const STATUS_INTENT: Record<SelfOwnerContractStatus, StatusIntent> = { active: 'done', ending_soon: 'attn', awaiting_signature: 'prog', processing: 'prog', ended: 'neutral' };
const { subtle } = tokens.colors;

function useFormat() {
  const { t, locale } = useLocale();
  const tag = SELF_OWNER_LOCALE_TAG[locale as keyof typeof SELF_OWNER_LOCALE_TAG] ?? SELF_OWNER_LOCALE_TAG.th;
  const money = (amount: number) => t.agent.listings.rentAmount.replace('{price}', amount.toLocaleString(tag));
  const day = (ymd: string) =>
    new Date(`${ymd}T00:00:00+07:00`).toLocaleDateString(tag, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
  return { money, day };
}

/**
 * All contracts of one room on the phone (contract kinds, Jom 24 Nov 2026): the list, newest first; a contract opens
 * its read-only details with a back button to the list. The owner cannot change or sign anything.
 */
export function MobileSelfOwnerRoomContracts({
  room,
  all,
  onClose,
  onSign,
  isDemoPreview = true,
  loadDocument = selfOwnerDocumentLoader,
  initialContractId = null,
  initialSigning = false,
  initialView,
  now,
}: {
  room: SelfOwnerRoomContracts;
  /** Every contract, to find the one a renewal renews. */
  all: SelfOwnerContract[];
  onClose: () => void;
  /** The owner signs a contract awaiting signatures; `ok: false` keeps the sign page open with its message. */
  onSign: (contractId: string, signaturePng: string) => Promise<SelfOwnerSignResult> | SelfOwnerSignResult | void;
  /** Demo contracts: sample-file and "not saved" notes, the bundled sample files; the API has neither. */
  isDemoPreview?: boolean;
  /** The URL of a contract's file (a fresh one on every call). */
  loadDocument?: (contractId: string) => Promise<string>;
  initialContractId?: string | null;
  /** Opens the sign page of the initial contract (tests). */
  initialSigning?: boolean;
  /** Opens the initial contract's file (tests). */
  initialView?: 'document';
  /** "Today" for the progress bar; defaults to now. */
  now?: Date;
}) {
  const { t } = useLocale();
  const { theme } = useMobileTheme();
  const so = t.selfOwnerContracts;
  const fmt = useFormat();
  const ink = theme.screenTitle;
  const muted = theme.textSecondary;
  const [selectedId, setSelectedId] = useState<string | null>(initialContractId);
  const open = selectedId ? room.contracts.find((c) => c.id === selectedId) ?? null : null;
  // The separate sign page (option B, Jom 25 Nov 2026) replaces the detail in this modal; no scrolling while the
  // signature pad is open, so drawing does not move the page.
  const [mode, setModeState] = useState<'detail' | 'sign' | 'document'>(initialSigning ? 'sign' : initialView ?? 'detail');
  const [padOpen, setPadOpen] = useState(false);
  const setMode = (next: 'detail' | 'sign' | 'document') => {
    setPadOpen(false);
    setModeState(next);
  };
  const setSigning = (next: boolean) => setMode(next ? 'sign' : 'detail');
  const hasFile = open ? selfOwnerHasDocument(open.id, isDemoPreview) : false;
  const signing = mode === 'sign';
  const reading = mode === 'document' && hasFile;
  // The file fills the modal (reading it, or the sign page's first step); the modal itself does not scroll then.
  const fileFills = reading || (signing && hasFile && !padOpen);
  // The list, a contract, then its file or sign page: the whole screen, header included, slides in from the side it
  // comes from, like moving to another page in a phone app (Jom 25 Nov 2026).
  const slide = useStepSlide(!open ? 0 : mode === 'detail' ? 1 : 2);
  const screenKey = open ? `${mode}:${open.id}` : 'list';
  const pick = (id: string | null) => {
    setSigning(false);
    setSelectedId(id);
  };
  const period = (c: SelfOwnerContract) => interpolate(so.period, { start: fmt.day(c.startDate), end: fmt.day(c.endDate) });
  const status = (c: SelfOwnerContract) => (
    <View style={styles.row}>
      <StatusBadge label={isFulfilledReservation(c) ? so.fulfilled : contractStatusLabel(c, so)} intent={STATUS_INTENT[c.status]} wrap={c.awaitingLeaseReview} />
      {c.daysLeft !== undefined ? <Text style={[styles.small, { color: muted }]}>{interpolate(so.daysLeft, { n: c.daysLeft })}</Text> : null}
    </View>
  );

  return (
    <View style={[styles.sheet, { backgroundColor: theme.background }]}>
      <TabTransition key={screenKey} direction={slide}>
        <View style={[styles.sheetHeader, { borderBottomColor: theme.border }]}>
          {open ? (
            <Pressable testID="soc-back" accessibilityRole="button" accessibilityLabel={so.back} onPress={() => (signing || reading ? setMode('detail') : pick(null))} hitSlop={8}>
              <MobileIcon name="chevron-left" size={20} color={ink} />
            </Pressable>
          ) : null}
          <Text style={[styles.title, { color: ink }]} numberOfLines={1}>
            {open ? (signing ? so.signAction : reading ? so.viewDocument : so.kind[open.kind]) : interpolate(so.roomContractsTitle, { room: room.roomTitle })}
          </Text>
          <Pressable
            testID="soc-close"
            accessibilityRole="button"
            accessibilityLabel={t.agent.dashboard.webWorkspace.close}
            onPress={onClose}
            hitSlop={8}
          >
            <MobileIcon name="close" size={20} color={ink} />
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={[styles.sheetBody, fileFills ? styles.fillBody : null]}
          scrollEnabled={!padOpen && !fileFills}
        >
          {open && reading ? (
            <>
              {isDemoPreview ? (
                <View style={[styles.row, { backgroundColor: subtle.brandBg, borderRadius: 8, padding: 8 }]}>
                  <MobileIcon name="info" size={14} color={subtle.warningFg} />
                  <Text style={[styles.small, styles.flex, { color: subtle.warningFg }]}>{so.sampleDocument}</Text>
                </View>
              ) : null}
              <SelfOwnerContractDocument load={() => loadDocument(open.id)} fill />
            </>
          ) : open && signing ? (
            <MobileSelfOwnerContractSignFlow
              key={open.id}
              contract={open}
              all={all}
              fmt={fmt}
              today={selfOwnerToday(now)}
              onSign={onSign}
              isDemoPreview={isDemoPreview}
              loadDocument={loadDocument}
              onDone={() => setSigning(false)}
              onStepChange={(step) => setPadOpen(step === 'sign')}
            />
          ) : open ? (
            (() => {
              // Layout A (Jom 24 Nov 2026): period and progress, the other party, money tiles, then the rest.
              const view = contractDetailView(open, all, so, fmt, selfOwnerToday(now));
              return (
                <>
                  <View style={styles.row}>
                    <View style={[styles.kind, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                      <Text style={[styles.small, { color: ink }]}>{so.kind[open.kind]}</Text>
                    </View>
                    <StatusBadge label={isFulfilledReservation(open) ? so.fulfilled : contractStatusLabel(open, so)} intent={STATUS_INTENT[open.status]} wrap={open.awaitingLeaseReview} />
                  </View>
                  <View>
                    <Text style={[styles.period, { color: ink }]}>{view.period}</Text>
                    <Text style={[styles.small, { color: muted }]}>{view.room}</Text>
                  </View>
                  {view.progress ? (
                    <View testID="soc-progress" accessibilityRole="progressbar" accessibilityLabel={view.progressLabel} accessibilityValue={{ min: 1, max: view.progress.months, now: view.progress.month }}>
                      <View style={[styles.track, { backgroundColor: theme.border }]}>
                        <View style={[styles.bar, { width: `${Math.round(view.progress.ratio * 100)}%` }]} />
                      </View>
                      <View style={[styles.row, styles.between]}>
                        <Text style={[styles.small, { color: muted }]}>{view.progressLabel}</Text>
                        <Text style={[styles.small, { color: muted }]}>{interpolate(so.daysLeft, { n: view.progress.daysLeft })}</Text>
                      </View>
                    </View>
                  ) : null}
                  <View style={[styles.party, { borderColor: theme.border }]}>
                    <View style={styles.avatar}>
                      <Text style={[styles.body, { color: tokens.colors.icon.brand }]}>{view.party.initial}</Text>
                    </View>
                    <View style={styles.flex}>
                      <Text style={[styles.body, { color: ink }]} numberOfLines={2}>{view.party.name}</Text>
                      <Text style={[styles.small, { color: muted }]}>{view.party.role}</Text>
                    </View>
                    {view.party.phone ? <Text style={[styles.small, { color: muted }]}>{view.party.phone}</Text> : null}
                  </View>
                  <View style={styles.tiles}>
                    {view.tiles.map((tile) => (
                      <View key={tile.label} testID={`soc-tile-${tile.label}`} style={[styles.tile, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                        <Text style={[styles.small, { color: muted }]}>{tile.label}</Text>
                        <Text style={[styles.tileValue, { color: ink }]}>{tile.value}</Text>
                        {tile.note ? <Text style={[styles.small, { color: muted }]}>{tile.note}</Text> : null}
                      </View>
                    ))}
                  </View>
                  {view.extra.map(([term, value]) => (
                    <View key={term} style={[styles.row, styles.between]}>
                      <Text style={[styles.small, { color: muted }]}>{term}</Text>
                      <Text style={[styles.body, { color: ink }]}>{value}</Text>
                    </View>
                  ))}
                  {view.renewsFrom ? (
                    <Pressable
                      testID="soc-renews-from"
                      accessibilityRole="button"
                      accessibilityLabel={view.renewsFrom.label}
                      onPress={() => pick(view.renewsFrom!.id)}
                      style={[styles.outline, styles.row, { borderColor: theme.border }]}
                    >
                      <MobileIcon name="files" size={16} color={muted} />
                      <Text style={[styles.small, styles.flex, { color: ink }]}>{view.renewsFrom.label}</Text>
                      <MobileIcon name="chevron-right" size={16} color={muted} />
                    </Pressable>
                  ) : null}
                  {/* Who signs, last before the note; "ลงนามสัญญา" opens the sign page (Jom 25 Nov 2026, option B). */}
                  <MobileSelfOwnerContractSigning contract={open} day={fmt.day} onStart={() => setSigning(true)} />
                  <View style={styles.row}>
                    <MobileIcon name="lock" size={14} color={muted} />
                    <Text style={[styles.small, styles.flex, { color: muted }]}>{so.readOnlyNote}</Text>
                  </View>
                  <Pressable
                    testID="soc-document"
                    accessibilityRole="button"
                    accessibilityLabel={!hasFile ? `${so.viewDocument}, ${so.noDocument}` : so.viewDocument}
                    accessibilityState={{ disabled: !hasFile }}
                    disabled={!hasFile}
                    onPress={() => setMode('document')}
                    style={[styles.outline, styles.row, { borderColor: theme.border, opacity: !hasFile ? 0.5 : 1 }]}
                  >
                    <MobileIcon name="file-text" size={16} color={ink} />
                    <Text style={[styles.small, { color: ink }]}>{so.viewDocument}</Text>
                  </Pressable>
                </>
              );
            })()
          ) : (
            <>
              <Text style={[styles.small, { color: muted }]}>{room.project}</Text>
              {room.contracts.map((c) => (
                <Pressable
                  key={c.id}
                  testID={`soc-contract-${c.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${so.viewDetail} ${so.kind[c.kind]} ${period(c)}`}
                  onPress={() => pick(c.id)}
                  style={({ pressed }: { pressed: boolean }) => [styles.card, { borderColor: theme.border, backgroundColor: theme.surface }, pressed ? styles.pressed : null]}
                >
                  <View style={styles.row}>
                    <Text style={[styles.body, styles.flex, { color: ink }]} numberOfLines={1}>{so.kind[c.kind]}</Text>
                    <MobileIcon name="chevron-right" size={16} color={muted} />
                  </View>
                  <Text style={[styles.small, { color: muted }]}>{period(c)}</Text>
                  {contractParty(c) ? <Text style={[styles.small, { color: muted }]} numberOfLines={1}>{contractParty(c)}</Text> : null}
                  {status(c)}
                </Pressable>
              ))}
              <Text style={[styles.small, { color: muted }]}>{so.readOnlyNote}</Text>
            </>
          )}
        </ScrollView>
      </TabTransition>
    </View>
  );
}

/**
 * Self owner contracts on the phone (UI round, 24 Nov 2026, ClickUp z8rcteng6e): search, status chips with counts and
 * one card per room (contract kinds, Jom 24 Nov 2026); a card opens all the room's contracts. Demo data until NESTYK
 * admin creates contracts.
 */
export function MobileSelfOwnerContractsScreen({ contracts, isDemoPreview, initialFilter = 'all', initialQuery = '', initialPage = 1, status = 'demo', onRetry, initialSignedOn }: SelfOwnerContractsPageProps) {
  // Counts, the result count and the pager only once the contracts are in (Jom 25 Nov 2026).
  const ready = status !== 'loading' && status !== 'error';
  const { t } = useLocale();
  const { theme } = useMobileTheme();
  const so = t.selfOwnerContracts;
  const rooms = t.selfOwnerRooms;
  const shared = t.selfOwnerDashboard;
  const { money, day } = useFormat();
  const ink = theme.screenTitle;
  const muted = theme.textSecondary;
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<SelfOwnerContractFilter>(initialFilter);
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState(initialPage);
  // The owner's signatures of this session (demo, Jom 25 Nov 2026): the card, the room's list and the detail follow them.
  const [signedOn, setSignedOn] = useState<Record<string, string>>(() => initialSignedOn ?? {});
  const withSignatures = useMemo(() => applySelfOwnerSignatures(contracts, signedOn, selfOwnerToday()), [contracts, signedOn]);
  // Demo: the signature is kept on this screen only. Connected: the API signs, the store holds the answer; any failure
  // comes back as `ok: false` with a message the sign page shows (a technical English message becomes the Thai one).
  const sign = async (contractId: string, signaturePng: string): Promise<SelfOwnerSignResult> => {
    if (isDemoPreview) {
      setSignedOn((previous) => ({ ...previous, [contractId]: selfOwnerToday() }));
      return { ok: true };
    }
    return selfOwnerContractStore.sign(contractId, signaturePng, so.signFailed);
  };
  const roomList = useMemo(() => groupSelfOwnerContracts(withSignatures), [withSignatures]);
  const counts = useMemo(() => countSelfOwnerRooms(roomList), [roomList]);
  const results = useMemo(() => filterSelfOwnerRooms(roomList, query, filter), [roomList, query, filter]);
  // Ten rooms a page, like "my rooms" (Jom 25 Nov 2026); a search or filter starts again from page 1.
  const pages = Math.max(1, Math.ceil(results.length / SELF_OWNER_ROOMS_PAGE_SIZE));
  const current = clampPage(page, results.length);
  const shown = results.slice((current - 1) * SELF_OWNER_ROOMS_PAGE_SIZE, current * SELF_OWNER_ROOMS_PAGE_SIZE);
  const open = selected ? roomList.find((room) => room.roomId === selected) ?? null : null;
  const small = [styles.small, { color: muted }];

  const list = () => {
    if (status === 'loading') return <MobileSkeletonCards count={4} />;
    if (status === 'error') return <MobileLoadError onRetry={onRetry} retryTestID="soc-retry" />;
    if (contracts.length === 0) return <Text style={small}>{so.empty}</Text>;
    if (shown.length === 0) {
      return (
        <View style={styles.empty}>
          <Text style={small}>{rooms.noMatch}</Text>
          <Pressable
            testID="soc-clear"
            accessibilityRole="button"
            onPress={() => {
              setQuery('');
              setFilter('all');
              setPage(1);
            }}
            style={[styles.outline, { borderColor: theme.border }]}
          >
            <Text style={[styles.small, { color: ink }]}>{rooms.clearFilters}</Text>
          </Pressable>
        </View>
      );
    }
    // One card per room with its current contract (contract kinds, Jom 24 Nov 2026); a card opens all its contracts.
    return shown.map((r) => {
      const c = r.current;
      const rent = isRentContract(c);
      const tenant = rent && c.tenantName ? c.tenantName : '-';
      return (
        <Pressable
          key={r.roomId}
          testID={`soc-card-${r.roomId}`}
          accessibilityRole="button"
          accessibilityLabel={`${so.viewDetail} ${r.roomTitle}`}
          onPress={() => setSelected(r.roomId)}
          style={({ pressed }: { pressed: boolean }) => [styles.card, { borderColor: theme.border, backgroundColor: theme.surface }, pressed ? styles.pressed : null]}
        >
          <View style={styles.row}>
            <Text style={[styles.body, styles.flex, { color: ink }]} numberOfLines={1}>{r.roomTitle}</Text>
            <StatusBadge label={contractStatusLabel(c, so)} intent={STATUS_INTENT[c.status]} wrap={c.awaitingLeaseReview} />
          </View>
          <Text style={small} numberOfLines={1}>{`${tenant} · ${r.project}`}</Text>
          <View style={styles.row}>
            <Text style={[small, styles.flex]}>{`${so.kind[c.kind]} · ${interpolate(so.period, { start: day(c.startDate), end: day(c.endDate) })}`}</Text>
            <Text style={[styles.body, { color: ink }]}>{rent ? money(c.monthlyRent) : '-'}</Text>
          </View>
          <View style={styles.row}>
            <Text style={[small, styles.flex]}>{interpolate(so.contractCount, { n: r.contracts.length })}</Text>
            {c.daysLeft !== undefined ? <Text style={[styles.small, { color: subtle.warningFg }]}>{interpolate(so.daysLeft, { n: c.daysLeft })}</Text> : null}
          </View>
        </Pressable>
      );
    });
  };

  return (
    <View style={styles.root}>
      {isDemoPreview ? (
        <View testID="soc-demo" style={[styles.demo, { backgroundColor: subtle.brandBg, borderColor: tokens.colors.icon.brand }]}>
          <MobileIcon name="info" size={14} color={subtle.warningFg} />
          <Text style={[styles.small, styles.flex, { color: subtle.warningFg }]}>{shared.demoNote}</Text>
        </View>
      ) : null}
      <MobileInput value={query} placeholder={so.searchPlaceholder} accessibilityLabel={so.searchPlaceholder} onChangeText={(text) => {
          setQuery(text);
          setPage(1);
        }} returnKeyType="search" />
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={so.filterLabel}>
        {FILTERS.map((key) => {
          const on = filter === key;
          return (
            <Pressable
              key={key}
              testID={`soc-filter-${key}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => {
                setFilter(key);
                setPage(1);
              }}
              style={[styles.chip, { borderColor: on ? ink : theme.border, backgroundColor: on ? ink : theme.surface }]}
            >
              <Text style={[styles.small, { color: on ? theme.surface : ink }]}>{key === 'all' ? so.filterAll : so.status[key]}</Text>
              {ready ? <Text style={[styles.small, { color: on ? theme.surface : muted }]}>{String(counts[key])}</Text> : null}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.list}>{list()}</View>
      {ready ? <MobileSelfOwnerPager current={current} pages={pages} onPage={(next) => setPage(clampPage(next, results.length))} testIDPrefix="soc-page" /> : null}
      <Modal visible={!!open} animationType="slide" onRequestClose={() => setSelected(null)}>
        {open ? <MobileSelfOwnerRoomContracts room={open} all={withSignatures} onClose={() => setSelected(null)} onSign={sign} isDemoPreview={isDemoPreview} /> : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12, paddingBottom: 24 },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  demo: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1 },
  list: { gap: 10 },
  card: { gap: 6, padding: 14, borderRadius: 14, borderWidth: 1 },
  pressed: { opacity: 0.85 },
  empty: { alignItems: 'flex-start', gap: 10 },
  outline: { minHeight: 40, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 10, borderWidth: 1 },
  sheet: { flex: 1 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingTop: 56, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  sheetBody: { gap: 12, padding: 16, paddingBottom: 40 },
  fillBody: { flexGrow: 1 },
  field: { gap: 2, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  between: { justifyContent: 'space-between' },
  kind: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth },
  period: { fontFamily: tokens.typography.native.bodyBold, fontSize: 18, lineHeight: 26 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginBottom: 4 },
  bar: { height: 6, borderRadius: 3, backgroundColor: tokens.colors.icon.brand },
  party: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: subtle.brandBg },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: '30%', minWidth: 96, gap: 2, padding: 10, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  tileValue: { fontFamily: tokens.typography.native.bodyBold, fontSize: 16, lineHeight: 22 },
  title: { fontFamily: tokens.typography.native.bodyBold, fontSize: 18, lineHeight: 26, flex: 1 },
  body: { fontFamily: tokens.typography.native.body, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: tokens.typography.native.body, fontSize: 13, lineHeight: 19 },
});
