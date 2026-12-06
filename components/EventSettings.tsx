'use client';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { RulesPicker, SignOffPicker } from '@/components/Scorer';
import { Pill } from '@/components/ui';
import { saveEventSettings, type Board } from '@/lib/client';
import { PHASES, rulesSentence, rulesText } from '@/lib/phase';
import type { MatchRules } from '@/lib/scoring';
import type { SignOffMode } from '@/lib/store';
import type { Phase } from '@/lib/types';

const SIGNOFF_TEXT: Record<SignOffMode, string> = { off: 'Ref accepts results', players: 'Players accept results', admin: 'Organiser accepts results' };

/**
 * One compact line with the event's rules and who accepts results. Organisers tap it open to change
 * them: the whole event, any stage that plays differently (e.g. first to 4, best of 3 for the grand
 * final), and who accepts results. Refs only see the summary.
 */
export function EventSettings({ ev, onSaved, flash }: { ev: Board; onSaved: () => Promise<void>; flash: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const editable = ev.canAssign;
  const bracketRules = ev.rulesFrom === 'bracket';
  // Only offer stages this event actually has.
  const phases = PHASES.filter((p) => ev.matches.some((m) => m.phase === p.key));
  const overrides = phases.filter((p) => ev.stageRules?.[p.key]);

  async function save(body: Parameters<typeof saveEventSettings>[1], msg: string) {
    setBusy(true);
    try {
      await saveEventSettings(ev.key, body);
      flash(`Saved for every ref: ${msg}`);
      await onSaved();
    } catch (e) {
      flash((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const setStage = (phase: Phase, r: MatchRules | null, label: string) =>
    save(r ? { phase, ...r } : { phase, clear: true }, r ? `${label} ${rulesSentence(r)}` : `${label} same as the event`);

  return (
    <section className="card">
      <button
        type="button"
        onClick={() => editable && setOpen((o) => !o)}
        aria-expanded={editable ? open : undefined}
        className={`flex w-full min-h-12 flex-wrap items-center gap-2 p-3 text-left ${editable ? '' : 'cursor-default'}`}
      >
        <Pill big tone="primary">{rulesText(ev.rules)}</Pill>
        {overrides.map((p) => (
          <Pill big key={p.key}>{p.label}: {rulesText(ev.stageRules[p.key]!).replace('First to ', 'to ')}</Pill>
        ))}
        <span className="text-[13px] text-muted">{SIGNOFF_TEXT[ev.signOff] ?? SIGNOFF_TEXT.off}</span>
        {editable && (
          <span className="ml-auto flex items-center gap-1 text-[13px] font-semibold text-accent">
            {open ? 'Close' : 'Change'} <ChevronDown size={16} className={`transition ${open ? 'rotate-180' : ''}`} />
          </span>
        )}
      </button>

      {open && editable && (
        <div className={`space-y-4 border-t border-border p-3 ${busy ? 'pointer-events-none opacity-60' : ''}`}>
          {bracketRules ? (
            <p className="text-[13px] text-muted">Match rules come from the Clash Engine bracket.</p>
          ) : (
            <>
              <Row title="Whole event">
                <RulesPicker value={ev.rules} onChange={(r) => save(r, rulesSentence(r))} />
              </Row>
              {phases.length > 1 && phases.map((p) => {
                const own = ev.stageRules?.[p.key];
                return (
                  <Row key={p.key} title={p.label}>
                    {own ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <RulesPicker value={own} onChange={(r) => setStage(p.key, r, p.label)} />
                        <button type="button" onClick={() => setStage(p.key, null, p.label)} className="btn btn-ghost min-h-10 text-[13px]">Same as event</button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-[13px] text-muted">Same as the event</span>
                        <button type="button" disabled={!ev.canSaveSettings} onClick={() => setStage(p.key, ev.rules, p.label)} className="btn btn-ghost min-h-10 text-[13px]">
                          Set different rules
                        </button>
                      </div>
                    )}
                  </Row>
                );
              })}
            </>
          )}
          <Row title="Results">
            {ev.canSaveSettings ? (
              <SignOffPicker value={ev.signOff ?? 'off'} onChange={(v) => save({ signOff: v }, SIGNOFF_TEXT[v].toLowerCase())} />
            ) : (
              <p className="text-[13px] text-muted">Who accepts results can be set per event once the database update is in.</p>
            )}
          </Row>
          <p className="text-[13px] text-muted">Matches already being scored switch over on the ref&apos;s phone within about 20 seconds.</p>
        </div>
      )}
    </section>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="label !text-[13px]">{title}</p>
      {children}
    </div>
  );
}
