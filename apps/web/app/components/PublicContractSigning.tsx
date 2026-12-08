'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { ContractSignCompleted, ContractSignPending, ContractSignPreview } from '@nestyk/types';
import type { SupportedLocale, TranslationSchema } from '@nestyk/i18n';
import { fillTemplate } from '@nestyk/i18n/src/template';
import './public-contract-signing.css';

type Copy = TranslationSchema['agent']['contracts']['publicSign'];
const languages = { th: 'ไทย', en: 'English', zh: '中文', ja: '日本語' } as const;

export function PublicContractSigning({ token, locale, copy, owner, tenant }: {
  token: string;
  locale: SupportedLocale;
  copy: Copy;
  owner: string;
  tenant: string;
}) {
  const path = `/sign/${encodeURIComponent(token)}`;
  const endpoint = `/api/public/contract-sign/${encodeURIComponent(token)}`;
  const [preview, setPreview] = useState<ContractSignPreview | null>(null);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [attempt, setAttempt] = useState(0);

  function reload(message = '') {
    setPreview(null);
    setLoadError('');
    setSubmitError(message);
    setAttempt(value => value + 1);
  }

  function requestError(status: number, fallback: string) {
    if (status === 404) return copy.notFound;
    if (status === 410) return copy.expired;
    return fallback;
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: 'no-store', credentials: 'omit', signal: controller.signal })
      .then(async response => {
        if (!response.ok) {
          if (!controller.signal.aborted) setLoadError(
            response.status === 410 ? copy.expired : response.status === 404 ? copy.notFound : copy.loadFailed,
          );
          return;
        }
        const data: ContractSignPreview = await response.json();
        if (!controller.signal.aborted) setPreview(data);
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(copy.loadFailed); });
    return () => controller.abort();
  }, [endpoint, attempt, copy]);

  async function sign(signaturePng: string, readDocumentIds: string[]) {
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setSubmitError('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        cache: 'no-store',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signaturePng, readDocumentIds }),
      });
      if (response.ok) {
        const data: ContractSignCompleted = await response.json();
        setPreview(data);
      } else if (response.status === 404 || response.status === 410) {
        setPreview(null);
        setLoadError(requestError(response.status, copy.submitFailed));
      } else if (response.status === 409) {
        // A second window or the app may have signed first. Read the latest status.
        reload(copy.conflict);
      } else {
        const error = await response.json().catch(() => null);
        setSubmitError(error?.code === 'SIGN_DOCUMENTS_UNREAD' ? copy.documentsChanged : copy.submitFailed);
      }
    } catch {
      setSubmitError(copy.submitFailed);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  function dateTime(value: string) {
    return new Intl.DateTimeFormat(locale === 'th' ? 'th-TH-u-ca-gregory' : locale, {
      dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(value));
  }

  return (
    <main className="public-sign">
      <header className="public-sign-header">
        <h1>{copy.title}</h1>
        <nav aria-label={copy.language}>
          {Object.entries(languages).map(([lang, label]) => (
            <a key={lang} lang={lang} href={lang === 'th' ? path : `/${lang}${path}`}
              aria-current={lang === locale ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
      </header>
      {loadError ? (
        <section className="public-sign-card" role="alert">
          <p>{loadError}</p>
          <button type="button" onClick={() => reload()}>{copy.retry}</button>
        </section>
      ) : !preview ? (
        <p role="status">{copy.loading}</p>
      ) : preview.status === 'signed' ? (
        <section className="public-sign-card public-sign-done" role="status">
          <h2>{copy.done}</h2>
          {preview.contractNo && <p>{preview.contractNo}</p>}
          <p>{fillTemplate(copy.signedAt, { time: dateTime(preview.signedAt) })}</p>
        </section>
      ) : (
        <>
          <section className="public-sign-card">
            <h2>{copy.formKinds[preview.formKind]} {preview.contractNo}</h2>
            <p>{fillTemplate(copy.party, { party: preview.party === 'owner' ? owner : tenant })}</p>
            <p>{fillTemplate(copy.expires, { time: dateTime(preview.expiresAt) })}</p>
          </section>
          <ContractSignForm preview={preview} copy={copy} error={submitError} saving={saving} onSign={sign} />
          {(preview.signingBlockedReason || submitError) && <button type="button" disabled={saving} onClick={() => reload()}>{copy.retry}</button>}
        </>
      )}
    </main>
  );
}

export function ContractSignForm({ preview, copy, error, saving, onSign }: {
  preview: ContractSignPending;
  copy: Copy;
  error: string;
  saving: boolean;
  onSign: (signaturePng: string, readDocumentIds: string[]) => void | Promise<void>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<number | null>(null);
  const [opened, setOpened] = useState<string[]>([]);
  const [read, setRead] = useState<string[]>([]);
  const [hasSignature, setHasSignature] = useState(false);
  const blocked = preview.signingBlockedReason;
  const canSign = !blocked && !saving && hasSignature && preview.documents.length > 0
    && preview.documents.every(doc => read.includes(doc.id));

  function draw(event: React.PointerEvent<HTMLCanvasElement>, start: boolean) {
    if (saving || (start ? pointer.current !== null : pointer.current !== event.pointerId)) return;
    const canvas = event.currentTarget;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const bounds = canvas.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * (canvas.width / bounds.width);
    const y = (event.clientY - bounds.top) * (canvas.height / bounds.height);
    if (start) {
      pointer.current = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#211e1e';
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
      ctx.stroke();
      setHasSignature(true);
    }
  }

  function stopDrawing(event: React.PointerEvent<HTMLCanvasElement>) {
    if (pointer.current === event.pointerId) pointer.current = null;
  }

  function clear() {
    const canvas = canvasRef.current;
    if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  }

  function submit() {
    if (!canSign || !canvasRef.current || !window.confirm(copy.confirm)) return;
    return onSign(canvasRef.current.toDataURL('image/png'), read);
  }

  return (
    <>
      {preview.documents.length > 0 && (
        <section className="public-sign-card">
          <h2>{copy.documents}</h2>
          <p>{copy.readRequired}</p>
          <ul className="public-sign-documents">
            {preview.documents.map(doc => {
              const name = doc.name || copy.contract;
              return (
                <li key={doc.id}>
                  <strong>{name}</strong>
                  <a href={doc.url} target="_blank" rel="noopener noreferrer"
                    aria-label={`${copy.open} ${name}`}
                    onClick={() => setOpened(previous => previous.includes(doc.id) ? previous : [...previous, doc.id])}>
                    {copy.open}
                  </a>
                  <label>
                    <input type="checkbox" disabled={saving || !opened.includes(doc.id)} checked={read.includes(doc.id)}
                      aria-label={`${copy.read} ${name}`}
                      onChange={event => {
                        const checked = event.currentTarget.checked;
                        setRead(previous => checked ? [...previous, doc.id] : previous.filter(id => id !== doc.id));
                      }} />
                    {copy.read}
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {blocked ? <p className="public-sign-card" role="status">{copy[blocked]}</p> : (
        <section className="public-sign-card">
          <h2 id="contract-signature-label">{copy.signature}</h2>
          <canvas ref={canvasRef} aria-labelledby="contract-signature-label" width={720} height={280}
            onPointerDown={event => draw(event, true)}
            onPointerMove={event => draw(event, false)}
            onPointerUp={stopDrawing} onPointerCancel={stopDrawing} onLostPointerCapture={stopDrawing} />
          {error && <p className="public-sign-error" role="alert">{error}</p>}
          <div className="public-sign-actions">
            <button type="button" disabled={!hasSignature || saving} onClick={clear}>{copy.clear}</button>
            <button type="button" className="public-sign-primary" disabled={!canSign} onClick={submit}>
              {saving ? copy.saving : copy.sign}
            </button>
          </div>
        </section>
      )}
    </>
  );
}
