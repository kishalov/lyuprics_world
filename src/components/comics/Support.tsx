"use client";

/* «Поддержать авторов»: перевод по номеру телефона (СБП), на карту или по ссылке.
   Деньги идут напрямую, сайт их не видит — поэтому «Я поддержал(а)» просто
   запоминается в браузере, чтобы больше не напоминать. */

import { useEffect, useState } from "react";
import { hasSupport, prettyCard, prettyPhone, type SupportInfo } from "@/lib/comic-format";

const KEY = "lyupriki:supported";
/** Сколько дней не напоминать тому, кто уже поддержал */
const QUIET_DAYS = 60;

export function supportedRecently(): boolean {
  try {
    const t = Number(localStorage.getItem(KEY) || 0);
    return Date.now() - t < QUIET_DAYS * 864e5;
  } catch {
    return false;
  }
}

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1800);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      className={"sup-copy" + (done ? " done" : "")}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          // старые браузеры: через скрытое поле
          const t = document.createElement("textarea");
          t.value = text;
          document.body.appendChild(t);
          t.select();
          document.execCommand("copy");
          t.remove();
        }
        setDone(true);
      }}
      aria-label={`Скопировать ${label}`}
    >
      {done ? "Скопировано ✓" : "Скопировать"}
    </button>
  );
}

export default function Support({
  info,
  onContinue,
  continueLabel = "Читать дальше",
  compact,
}: {
  info: SupportInfo;
  onContinue?: () => void;
  continueLabel?: string;
  /** без заголовка — для панели */
  compact?: boolean;
}) {
  const [thanks, setThanks] = useState(false);
  if (!hasSupport(info)) return null;
  const phone = info.phone.replace(/[^\d+]/g, "");
  const card = info.card.replace(/\D/g, "");
  const sums = info.amounts.length ? info.amounts : info.min ? [info.min] : [];

  return (
    <div className={"sup" + (compact ? " compact" : "")}>
      {!compact && (
        <div className="sup-head">
          <span className="sup-heart" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 20.5s-7.5-4.6-9.3-9.4C1.4 7.6 3.6 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.6 0 5.8 3.6 4.5 7.1-1.8 4.8-9.3 9.4-9.3 9.4z" />
            </svg>
          </span>
          <b>Поддержать авторов</b>
        </div>
      )}
      <p className="sup-text">{info.text}</p>
      {(info.min > 0 || sums.length > 0) && (
        <p className="sup-sums">
          {info.min > 0 && <span>от {info.min.toLocaleString("ru")} ₽</span>}
          {sums
            .filter((s) => s !== info.min || !info.min)
            .map((s) => (
              <i key={s}>{s.toLocaleString("ru")} ₽</i>
            ))}
          {info.min > 0 && sums.length > 0 && <small>или сколько захочется</small>}
        </p>
      )}

      <div className="sup-ways">
        {info.phone && (
          <div className="sup-way">
            <span className="sup-label">По номеру телефона{info.bank ? ` · ${info.bank}` : " · СБП"}</span>
            <span className="sup-value">
              <a href={`tel:${phone}`}>{prettyPhone(info.phone)}</a>
              <Copy text={phone} label="номер телефона" />
            </span>
          </div>
        )}
        {info.card && (
          <div className="sup-way">
            <span className="sup-label">На карту</span>
            <span className="sup-value">
              <code>{prettyCard(info.card)}</code>
              <Copy text={card} label="номер карты" />
            </span>
          </div>
        )}
        {info.recipient && <p className="sup-recipient">Получатель: {info.recipient}</p>}
        {info.link && (
          <a className="sup-link" href={info.link} target="_blank" rel="noopener">
            Перевести по ссылке ↗
          </a>
        )}
      </div>

      <div className="sup-actions">
        {thanks ? (
          <span className="sup-thanks">Спасибо! Это правда очень помогает ♥</span>
        ) : (
          <button
            type="button"
            className="sup-btn"
            onClick={() => {
              try {
                localStorage.setItem(KEY, String(Date.now()));
              } catch {}
              setThanks(true);
            }}
          >
            Я поддержал(а) ♥
          </button>
        )}
        {onContinue && (
          <button type="button" className="sup-btn primary" onClick={onContinue}>
            {continueLabel} →
          </button>
        )}
      </div>
    </div>
  );
}
