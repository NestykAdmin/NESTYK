import React, { useEffect, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { localizedError, useLocale } from '@nestyk/i18n';
import type { SelfOwnerDealNextAction, SelfOwnerDealOverview } from '@nestyk/types';
import {
  getSelfOwnerDealOverview,
  markAgentLeadInProgress,
  markAgentLeadLost,
} from '../../lib/agent-leads-api';
import { guestWebBase } from '../../lib/app-routes';
import { formatDateTime, formatLeadCode, formatMoveIn, localeTag } from '../../lib/lead-format';
import { formatPhoneDisplay, phoneDialString } from '../../lib/phone';
import { LeadStatusBadge } from '../AgentLeadDetailBody';
import { AdminDealViewingDialog } from './AdminDealViewingDialog';
import type { AdminSelfOwnerDealPageProps } from './AdminSelfOwnerDealPage.types';
import { StatusBadge } from './ui/StatusBadge';
import { WebCard } from './ui/WebCard';
import { WebDialog } from './ui/WebDialog';
import { WebSkeleton, WebState } from './ui/WebState';
import './admin-self-owner-deal.css';

type DealViewing = SelfOwnerDealOverview['viewings'][number];
type DealPerson = Pick<SelfOwnerDealOverview['owner'], 'name' | 'phone' | 'email'>;

function DealFacts({ rows }: { rows: Array<[label: string, value: string | null]> }) {
  const visible = rows.filter(([, value]) => value != null && value !== '');
  return visible.length ? (
    <dl className="asd-facts">
      {visible.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  ) : null;
}

function DealPersonDetails({ person, showEmail = true }: { person: DealPerson; showEmail?: boolean }) {
  const dial = phoneDialString(person.phone ?? '');
  return (
    <div className="asd-person">
      <strong>{person.name}</strong>
      {dial ? <a href={`tel:${dial}`}>{formatPhoneDisplay(person.phone ?? '')}</a> : null}
      {showEmail && person.email ? <a href={`mailto:${person.email}`}>{person.email}</a> : null}
    </div>
  );
}

export function AdminSelfOwnerDealPage({
  lead, menuRequest, onLeadChange, onOpenInfo, onAction,
}: AdminSelfOwnerDealPageProps) {
  const { t, locale } = useLocale();
  const copy = t.adminWeb.dealOverview;
  const leadCopy = t.agent.leads;
  const viewingCopy = leadCopy.viewing;
  const [overview, setOverview] = useState<SelfOwnerDealOverview | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [viewingDialog, setViewingDialog] = useState<{ viewing: DealViewing | null } | null>(null);
  const [menu, setMenu] = useState<'actions' | 'lost' | null>(null);
  const [menuError, setMenuError] = useState('');
  const [notice, setNotice] = useState('');
  const [lostReason, setLostReason] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const seenMenu = useRef(menuRequest);

  useEffect(() => {
    if (seenMenu.current === menuRequest) return;
    seenMenu.current = menuRequest;
    setMenuError('');
    setMenu('actions');
  }, [menuRequest]);

  useEffect(() => {
    let current = true;
    getSelfOwnerDealOverview(lead.id).then(
      (data) => { if (current) setOverview(data); },
      (error) => { if (current) setLoadError(localizedError(error, copy.loadError, locale)); },
    );
    return () => { current = false; };
  }, [lead.id, attempt, copy.loadError, locale]);

  const reload = () => {
    setLoadError('');
    setOverview(null);
    setAttempt((value) => value + 1);
  };
  const changeStatus = async (status: 'inprogress' | 'lost') => {
    if (statusBusy) return;
    const reason = lostReason.trim();
    if (status === 'lost' && !reason) {
      setMenuError(leadCopy.lostReasonRequired);
      return;
    }
    setStatusBusy(true);
    setMenuError('');
    try {
      const updated = status === 'lost'
        ? await markAgentLeadLost(lead.id, reason)
        : await markAgentLeadInProgress(lead.id);
      onLeadChange(updated);
      setMenu(null);
      reload();
    } catch (error) {
      setMenuError(localizedError(error, leadCopy.saveError, locale));
    } finally {
      setStatusBusy(false);
    }
  };

  const phone = overview?.lead.phone ?? lead.phone;
  const dial = phoneDialString(phone ?? '');
  const status = overview?.lead.status ?? lead.status;
  const tags = localeTag(locale);
  const currency = new Intl.NumberFormat(tags, { style: 'currency', currency: 'THB', maximumFractionDigits: 2, minimumFractionDigits: 0 });
  const numbers = new Intl.NumberFormat(tags);
  const money = (value: number | null) => value == null ? null : currency.format(value);
  const count = (value: number | null) => value == null ? null : numbers.format(value);
  const months = (value: number | null) => value == null ? null : copy.months.replace('{count}', numbers.format(value));
  const publicBase = guestWebBase(process.env.EXPO_PUBLIC_GUEST_WEB_URL) ?? '';
  const parties = new Intl.ListFormat(tags);
  const actorName = (name: string | null | undefined) => name ?? copy.actorMissing;

  const renderOverview = ({ room, owner, tenant, offer, documents, steps, next, viewings, request, actors }: SelfOwnerDealOverview) => {
    const runAction = (action: SelfOwnerDealNextAction) => {
      if (action.kind === 'schedule_viewing') {
        setViewingDialog({ viewing: viewings.find((viewing) => viewing.status === 'scheduled') ?? null });
      } else {
        onAction(action, room);
      }
    };
    const nextLabel = next && (
      'formKind' in next
        ? copy.actions[next.kind].replace('{document}', copy.documentKinds[next.formKind])
        : copy.actions[next.kind]
    );
    const closed = steps.some((step) => step.reason === 'deal_closed');

    return (
      <>
        <WebCard title={copy.progress} testID="admin-deal-progress">
          <DealFacts rows={[
            [copy.dealCreator, actorName(actors?.dealCreator)],
            [copy.requestHandler, actorName(actors?.requestHandler)],
          ]} />
          <ol className="asd-steps">
            {steps.map((step) => (
              <li key={step.key} data-state={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
                <span className="asd-step-marker" aria-hidden="true">{step.state === 'done' ? '✓' : ''}</span>
                <strong>{copy.steps[step.key]}</strong>
                <span className="asd-muted">{step.reason ? copy.reasons[step.reason] : copy.states[step.state]}</span>
              </li>
            ))}
          </ol>
          <div className="asd-next">
            {next ? (
              <>
                <div><h3>{copy.next}</h3><p>{copy.actionHints[next.kind]}</p></div>
                <button type="button" className="awu-btn awu-btn-primary" onClick={() => runAction(next)}>{nextLabel}</button>
              </>
            ) : <strong>{closed ? copy.reasons.deal_closed : copy.done}</strong>}
          </div>
        </WebCard>

        <div className="asd-columns">
          <div className="asd-stack">
            <WebCard title={copy.room} testID="admin-deal-room" actions={room.published ? (
              <a className="awu-btn" href={`${publicBase}${room.publicPath}`} target="_blank" rel="noopener noreferrer">{copy.viewListing}</a>
            ) : undefined}>
              <div className="asd-room">
                {room.coverUrl ? <img src={room.coverUrl} alt="" loading="lazy" /> : null}
                <div><h3>{room.project}</h3>{room.title ? <p className="asd-muted">{room.title}</p> : null}</div>
              </div>
              <DealFacts rows={[
                [copy.roomNumber, room.roomNumber],
                [copy.monthlyRent, money(room.monthlyRent)],
                [copy.deposit, months(room.depositMonths)],
                [copy.advanceRent, months(room.advanceRentMonths)],
                [copy.size, room.sizeSqm == null ? null : copy.area.replace('{value}', numbers.format(room.sizeSqm))],
                [copy.floor, room.floor],
                [copy.building, room.building],
                [copy.bedrooms, count(room.bedrooms)],
                [copy.bathrooms, count(room.bathrooms)],
                [copy.availableFrom, formatMoveIn(room.availableFrom, locale)],
                [copy.water, money(room.waterRatePerUnit)],
                [copy.electricity, money(room.electricRatePerUnit)],
              ]} />
            </WebCard>

            <WebCard title={copy.documents} testID="admin-deal-documents">
              <ul className="asd-list">
                {documents.filter(({ kind, contract }) => kind !== 'renewal' || contract).map(({ kind, contract }) => {
                  const signed = [
                    contract?.ownerSignedAt && copy.owner,
                    contract?.tenantSignedAt && copy.tenant,
                    contract?.agentSignedAt && t.common.appName,
                  ].filter((value): value is string => Boolean(value));
                  const label = copy.documentKinds[kind];
                  return (
                    <li key={kind} className="asd-row">
                      <div>
                        <strong className="asd-document-name">{label}</strong>
                        {contract ? (
                          <>
                            <span className="asd-document-meta">{contract.contractNo} · {copy.contractStatuses[contract.status]}</span>
                            <span className="asd-muted">{signed.length ? copy.signedBy.replace('{parties}', parties.format(signed)) : copy.noSignatures}</span>
                            <DealFacts rows={[[copy.documentCreator, actorName(actors?.documentCreators[kind])]]} />
                          </>
                        ) : <span className="asd-muted">{copy.documentMissing}</span>}
                      </div>
                      {contract && tenant ? (
                        <button type="button" className="awu-btn" aria-label={copy.actions.open_document.replace('{document}', label)}
                          onClick={() => runAction({ kind: 'open_document', tenantId: tenant.id, formKind: kind, contractId: contract.id })}>
                          {copy.openDocument}
                        </button>
                      ) : next?.kind === 'create_document' && next.formKind === kind ? (
                        <button type="button" className="awu-btn" aria-label={copy.actions.create_document.replace('{document}', label)}
                          onClick={() => runAction(next)}>{copy.createDocument}</button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </WebCard>

            <WebCard title={copy.viewings} testID="admin-deal-viewings" actions={next?.kind === 'schedule_viewing' ? (
              <button type="button" className="awu-btn" onClick={() => runAction(next)}>{viewingCopy.book}</button>
            ) : undefined}>
              {/* QA Aof 2 Dec 2026: the time the tenant asked for, until an admin confirms it in the request queue. */}
              {request && !['scheduled', 'viewed', 'cancelled', 'closed'].includes(request.status) ? (
                <div className="asd-row asd-request" data-testid="admin-deal-requested-time">
                  <div>
                    <strong>{copy.requestedTime.replace('{time}', formatDateTime(request.preferredAt, locale) ?? '')}</strong>
                    <span className="asd-muted">{copy.requestUnconfirmed}</span>
                  </div>
                </div>
              ) : null}
              {viewings.length ? (
                <ul className="asd-list">
                  {viewings.map((viewing) => {
                    const scheduled = viewing.status === 'scheduled';
                    const date = formatDateTime(viewing.scheduledAt, locale);
                    const label = viewing.status === 'scheduled'
                      ? new Date(viewing.scheduledAt).getTime() > Date.now() ? 'upcoming' : 'overdue'
                      : viewing.status;
                    return (
                      <li key={viewing.id} className="asd-row">
                        <div>
                          <time dateTime={viewing.scheduledAt}>{date}</time>
                          <span className="asd-muted">{viewingCopy.statuses[label]}</span>
                          {viewing.note ? <p>{viewing.note}</p> : null}
                        </div>
                        {scheduled && status !== 'booked' && status !== 'lost' ? (
                          <button type="button" className="awu-btn" aria-label={[viewingCopy.editTitle, date].join(' ')}
                            onClick={() => setViewingDialog({ viewing })}>{viewingCopy.editTitle}</button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="asd-muted">{copy.noViewings}</p>}
            </WebCard>
          </div>

          <div className="asd-stack">
            <WebCard title={offer?.status === 'confirmed' ? copy.confirmedOffer : copy.offer} testID="admin-deal-offer">
              {offer ? (
                <>
                  <div><StatusBadge label={copy.offerStatuses[offer.status]} intent={offer.status === 'confirmed' ? 'done' : 'neutral'} /></div>
                  <DealFacts rows={[
                    [copy.monthlyRent, money(offer.monthlyRent)],
                    [copy.term, months(offer.termMonths)],
                    [copy.startDate, formatMoveIn(offer.startDate, locale)],
                    [copy.deposit, money(offer.depositAmount)],
                    [copy.offerCreator, actorName(actors?.offerCreator)],
                    [copy.offerConfirmationRecorder, offer.confirmedAt ? actorName(actors?.offerConfirmationRecorder) : null],
                  ]} />
                </>
              ) : <p className="asd-muted">{copy.noOffer}</p>}
            </WebCard>
            <WebCard title={copy.owner} testID="admin-deal-owner"><DealPersonDetails person={owner} /></WebCard>
            <WebCard title={copy.tenant} testID="admin-deal-tenant">
              {tenant ? (
                <>
                  <DealPersonDetails person={tenant} showEmail={false} />
                  <DealFacts rows={[
                    [copy.email, tenant.email ? `✓ ${tenant.email}` : copy.missing],
                    [copy.identityNumber, tenant.hasIdentityNumber ? `✓ ${copy.present}` : copy.missing],
                    [copy.bookingCreator, actorName(actors?.bookingCreator)],
                  ]} />
                </>
              ) : <p className="asd-muted">{copy.tenantMissing}</p>}
            </WebCard>
          </div>
        </div>

        {viewingDialog ? (
          <AdminDealViewingDialog
            leadId={lead.id}
            roomId={room.id}
            viewing={viewingDialog.viewing}
            onClose={() => setViewingDialog(null)}
            onSaved={() => {
              setViewingDialog(null);
              reload();
            }}
          />
        ) : null}
      </>
    );
  };

  return (
    <div className="asd-page" data-testid="admin-self-owner-deal">
      <header className="asd-head">
        <div>
          <h1>{lead.name}</h1>
          <div className="asd-head-meta"><span>{formatLeadCode(lead)}</span><LeadStatusBadge status={status} /></div>
        </div>
        <div className="asd-actions">
          {dial ? <a className="awu-btn" href={`tel:${dial}`}>{leadCopy.callPhone}</a> : null}
          <button type="button" className="awu-btn" onClick={onOpenInfo}>{leadCopy.viewFullInfo}</button>
        </div>
      </header>
      {notice ? <p role="status">{notice}</p> : null}
      {loadError ? <WebState kind="error" title={copy.loadError} description={loadError === copy.loadError ? undefined : loadError} onRetry={reload} />
        : overview ? renderOverview(overview) : <WebSkeleton rows={3} columns={2} />}

      <WebDialog
        open={menu != null}
        size="sm"
        title={menu === 'lost' ? leadCopy.markLost : leadCopy.moreActions}
        onClose={() => { if (!statusBusy) setMenu(null); }}
      >
        {menu === 'lost' ? (
          <div className="asd-stack">
            <label className="asd-stack">
              {leadCopy.lostReasonHint}
              <textarea value={lostReason} maxLength={500} rows={3} disabled={statusBusy}
                placeholder={leadCopy.lostReasonPlaceholder} onChange={(event) => setLostReason(event.target.value)} />
            </label>
            <div className="asd-actions">
              <button type="button" className="awu-btn" disabled={statusBusy} onClick={() => { setMenuError(''); setMenu('actions'); }}>{t.common.cancel}</button>
              <button type="button" className="awu-btn awu-btn-primary" disabled={statusBusy}
                onClick={() => void changeStatus('lost')}>{leadCopy.confirmLost}</button>
            </div>
          </div>
        ) : (
          <div className="asd-actions">
            {status === 'new' || status === 'lost' ? (
              <button type="button" className="awu-btn" disabled={statusBusy} onClick={() => void changeStatus('inprogress')}>{leadCopy.markInProgress}</button>
            ) : null}
            {status === 'new' || status === 'inprogress' ? (
              <button type="button" className="awu-btn" disabled={statusBusy} onClick={() => {
                setLostReason(lead.lostReason ?? '');
                setMenuError('');
                setMenu('lost');
              }}>{leadCopy.markLost}</button>
            ) : null}
            {dial ? (
              <button type="button" className="awu-btn" disabled={statusBusy} onClick={() => {
                void Clipboard.setStringAsync(formatPhoneDisplay(phone ?? '')).then(() => {
                  setNotice(copy.copied);
                  setMenu(null);
                }).catch((error) => setMenuError(localizedError(error, t.common.errorGeneric, locale)));
              }}>{leadCopy.copyPhone}</button>
            ) : null}
          </div>
        )}
        {menuError ? <p role="alert" className="asd-error">{menuError}</p> : null}
      </WebDialog>
    </div>
  );
}
