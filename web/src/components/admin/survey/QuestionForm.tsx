'use client'

import { toast } from '@payloadcms/ui'
import Link from 'next/link'
import React, { useEffect, useMemo, useState } from 'react'

import { conditionErrors } from '@/lib/survey/conditions'
import { describeCondition, type OptionLabels } from '@/lib/survey/describeCondition'

import type { EditorCitation, EditorItem, EditorQuestion, EditorSection } from './SurveyEditor'

const TYPES: { value: EditorQuestion['type']; label: string }[] = [
  { value: 'likert', label: 'Rating (one)' },
  { value: 'matrix', label: 'Matrix (one rating per row)' },
  { value: 'single', label: 'Single choice' },
  { value: 'multi', label: 'Multiple choice' },
  { value: 'yesno', label: 'Yes / No' },
]

type Props = {
  question: EditorQuestion
  isNew: boolean
  section: EditorSection
  labels: OptionLabels
  editable: boolean
  onDirty: (dirty: boolean) => void
  onSaved: (id: number) => void
  onCancel: () => void
}

type PayloadErrors = { errors?: { message?: string; data?: { errors?: { path?: string; message?: string }[] } }[] }

/** Every readable message in a Payload REST error, field errors first. */
function errorMessages(body: PayloadErrors & { message?: string }): string[] {
  const out: string[] = []
  for (const err of body.errors ?? []) {
    const fields = err.data?.errors ?? []
    if (fields.length) out.push(...fields.map((f) => (f.path ? `${f.path}: ${f.message}` : (f.message ?? ''))))
    else if (err.message) out.push(err.message)
  }
  if (!out.length) out.push(body.message ?? 'Couldn’t save the question.')
  return out
}

/** Moves an array entry one place up or down. */
function move<T>(list: T[], index: number, by: -1 | 1): T[] {
  const to = index + by
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  ;[next[index], next[to]] = [next[to], next[index]]
  return next
}

const pretty = (value: unknown) => (value == null ? '' : JSON.stringify(value, null, 2))

/** The question being edited in the survey editor. Saves through the REST API. */
export function QuestionForm({ question, isNew, section, labels, editable, onDirty, onSaved, onCancel }: Props) {
  const [q, setQ] = useState<EditorQuestion>(question)
  const [conditionMode, setConditionMode] = useState<'always' | 'when'>(question.displayCondition ? 'when' : 'always')
  const [conditionText, setConditionText] = useState(pretty(question.displayCondition))
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [dirty, setDirty] = useState(false)

  useEffect(() => onDirty(dirty), [dirty, onDirty])
  // Warn before closing the tab with unsaved edits.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const set = <K extends keyof EditorQuestion>(key: K, value: EditorQuestion[K]) => {
    setQ((prev) => ({ ...prev, [key]: value }))
    setDirty(true)
  }
  const setItem = (index: number, patch: Partial<EditorItem>) =>
    set('items', q.items.map((it, i) => (i === index ? { ...it, ...patch } : it)))
  const setOption = (index: number, patch: Partial<EditorQuestion['options'][number]>) =>
    set('options', q.options.map((o, i) => (i === index ? { ...o, ...patch } : o)))
  const setCitation = (index: number, patch: Partial<EditorCitation>) =>
    set('citations', q.citations.map((c, i) => (i === index ? { ...c, ...patch } : c)))

  // The condition as typed: parsed, checked and described as you type.
  const condition = useMemo(() => {
    if (conditionMode === 'always' || !conditionText.trim()) return { value: null, problems: [] as string[] }
    try {
      const value = JSON.parse(conditionText) as unknown
      return { value, problems: conditionErrors(value) }
    } catch {
      return { value: undefined, problems: ['This isn’t valid JSON yet.'] }
    }
  }, [conditionMode, conditionText])
  const summary = condition.problems.length ? null : describeCondition(condition.value, labels)

  const hasScale = q.type === 'likert' || q.type === 'matrix'
  const hasOptions = q.type === 'single' || q.type === 'multi'

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (condition.problems.length) {
      setErrors(condition.problems.map((p) => `Display condition: ${p}`))
      return
    }
    setBusy(true)
    setErrors([])
    const body = {
      ...(isNew ? { section: q.section, order: q.order } : {}),
      key: q.key.trim(),
      type: q.type,
      scale: hasScale ? (q.scale ?? 'withNA') : null,
      subsection: q.subsection || null,
      label: q.label?.trim() || null,
      prompt: q.prompt,
      helpText: q.helpText?.trim() || null,
      options: q.options,
      items: q.items,
      displayCondition: condition.value ?? null,
      citations: q.citations.filter((c) => c.label.trim()),
      optional: q.optional,
      archived: q.archived,
    }
    try {
      const res = await fetch(isNew ? '/api/survey-questions' : `/api/survey-questions/${q.id}`, {
        method: isNew ? 'POST' : 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        const messages = errorMessages(json)
        setErrors(messages)
        toast.error(messages[0])
        return
      }
      setDirty(false)
      toast.success(isNew ? `Question ${body.key} added.` : `Question ${body.key} saved.`)
      onSaved(json.doc?.id ?? q.id)
    } catch {
      toast.error('Couldn’t reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="shifts-card survey-editor__form" onSubmit={save} aria-labelledby="question-heading">
      <div className="survey-editor__form-head">
        <h2 id="question-heading">
          {isNew ? `New question in ${section.numeral ? `${section.numeral}. ` : ''}${section.title}` : `${question.key} ${question.label ?? ''}`}
        </h2>
        {!isNew && (
          <Link href={`/admin/collections/survey-questions/${question.id}`}>Open in the standard form</Link>
        )}
      </div>

      {errors.length > 0 && (
        <div className="survey-editor__errors" role="alert">
          <strong>Not saved:</strong>
          <ul>
            {errors.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      <fieldset disabled={!editable || busy} className="survey-editor__fieldset">
        <div className="survey-editor__grid">
          <label className="survey-editor__field survey-editor__field--key">
            Key
            <input value={q.key} onChange={(e) => set('key', e.target.value)} required spellCheck={false} />
          </label>
          <label className="survey-editor__field">
            Type
            <select value={q.type} onChange={(e) => set('type', e.target.value as EditorQuestion['type'])}>
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          {hasScale && (
            <label className="survey-editor__field">
              Answer scale
              <select value={q.scale ?? 'withNA'} onChange={(e) => set('scale', e.target.value as 'withNA' | 'noNA')}>
                <option value="withNA">With “Not applicable”</option>
                <option value="noNA">Without “Not applicable”</option>
              </select>
            </label>
          )}
          {section.subsections.length > 0 && (
            <label className="survey-editor__field">
              Subsection
              <select value={q.subsection ?? ''} onChange={(e) => set('subsection', e.target.value || null)}>
                <option value="">None</option>
                {section.subsections.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <label className="survey-editor__field">
          Title
          <input value={q.label ?? ''} onChange={(e) => set('label', e.target.value)} />
          <span className="survey-editor__hint">Short name shown in bold before the prompt, e.g. “Recruitment”.</span>
        </label>
        <label className="survey-editor__field">
          Prompt
          <textarea rows={3} value={q.prompt} onChange={(e) => set('prompt', e.target.value)} required />
        </label>
        <label className="survey-editor__field">
          Help text
          <textarea rows={2} value={q.helpText ?? ''} onChange={(e) => set('helpText', e.target.value)} />
          <span className="survey-editor__hint">Optional hint shown under the prompt.</span>
        </label>

        {hasOptions && (
          <fieldset className="survey-editor__group">
            <legend>Answer options</legend>
            <p className="survey-editor__hint">
              Values are stored and used in display conditions; don’t change them once published.
            </p>
            <ol className="survey-editor__rows">
              {q.options.map((o, i) => (
                <li key={o.id ?? `new-${i}`} className="survey-editor__row survey-editor__row--option">
                  <input aria-label={`Option ${i + 1} value`} value={o.value} onChange={(e) => setOption(i, { value: e.target.value })} spellCheck={false} />
                  <input aria-label={`Option ${i + 1} label`} value={o.label} onChange={(e) => setOption(i, { label: e.target.value })} />
                  <RowButtons
                    name={`option ${i + 1}`}
                    onUp={i > 0 ? () => set('options', move(q.options, i, -1)) : undefined}
                    onDown={i < q.options.length - 1 ? () => set('options', move(q.options, i, 1)) : undefined}
                    onRemove={() => set('options', q.options.filter((_, j) => j !== i))}
                  />
                </li>
              ))}
            </ol>
            <button type="button" className="survey-editor__link" onClick={() => set('options', [...q.options, { value: '', label: '' }])}>
              + Add option
            </button>
          </fieldset>
        )}

        {q.type === 'matrix' && (
          <fieldset className="survey-editor__group">
            <legend>Matrix rows</legend>
            <p className="survey-editor__hint">
              Each row is rated on the scale. Rows with answers can be archived but not removed.
            </p>
            <ol className="survey-editor__rows">
              {q.items.map((it, i) => (
                <li key={it.id ?? `new-${i}`} className={`survey-editor__row${it.archived ? ' is-archived' : ''}`}>
                  <span className="survey-editor__row-prefix" aria-hidden="true">
                    {q.key}
                  </span>
                  <input
                    aria-label={`Row ${i + 1} key`}
                    className="survey-editor__row-key"
                    value={it.key}
                    onChange={(e) => setItem(i, { key: e.target.value })}
                    spellCheck={false}
                  />
                  <textarea
                    aria-label={`Row ${i + 1} text`}
                    rows={1}
                    value={it.text}
                    onChange={(e) => setItem(i, { text: e.target.value })}
                  />
                  <label className="survey-editor__check">
                    <input type="checkbox" checked={it.archived} onChange={(e) => setItem(i, { archived: e.target.checked })} /> Archived
                  </label>
                  <RowButtons
                    name={`row ${it.key || i + 1}`}
                    onUp={i > 0 ? () => set('items', move(q.items, i, -1)) : undefined}
                    onDown={i < q.items.length - 1 ? () => set('items', move(q.items, i, 1)) : undefined}
                    onRemove={() => set('items', q.items.filter((_, j) => j !== i))}
                  />
                  {(it.displayCondition != null || it.citations.length > 0) && (
                    <p className="survey-editor__row-note">
                      {it.displayCondition != null && <>Shown when {describeCondition(it.displayCondition, labels)}. </>}
                      {it.citations.length > 0 && <>Citations: {it.citations.map((c) => c.label).join(', ')}. </>}
                      Edit these in the standard form.
                    </p>
                  )}
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="survey-editor__link"
              onClick={() =>
                set('items', [
                  ...q.items,
                  {
                    key: String.fromCharCode(97 + (q.items.length % 26)),
                    text: '',
                    archived: false,
                    displayCondition: null,
                    citations: [],
                  },
                ])
              }
            >
              + Add row
            </button>
          </fieldset>
        )}

        <fieldset className="survey-editor__group">
          <legend>Display condition</legend>
          <div className="survey-editor__radios">
            <label className="survey-editor__check">
              <input
                type="radio"
                name="condition-mode"
                checked={conditionMode === 'always'}
                onChange={() => {
                  setConditionMode('always')
                  setDirty(true)
                }}
              />{' '}
              Always show
            </label>
            <label className="survey-editor__check">
              <input
                type="radio"
                name="condition-mode"
                checked={conditionMode === 'when'}
                onChange={() => {
                  setConditionMode('when')
                  setDirty(true)
                }}
              />{' '}
              Only when…
            </label>
          </div>
          {conditionMode === 'when' && (
            <>
              <textarea
                aria-label="Condition (JSON)"
                className="survey-editor__json"
                rows={4}
                value={conditionText}
                onChange={(e) => {
                  setConditionText(e.target.value)
                  setDirty(true)
                }}
                placeholder={'{"any":[{"question":"I.3","in":["yes","unsure"]}]}'}
                spellCheck={false}
              />
              {condition.problems.length > 0 ? (
                <p className="survey-editor__hint survey-editor__hint--error">{condition.problems.join(' ')}</p>
              ) : summary ? (
                <p className="survey-editor__summary">Shown when {summary}.</p>
              ) : (
                <p className="survey-editor__hint">
                  e.g. {'{"question":"I.3","in":["yes","unsure"]}'} or {'{"any":[…]}'} / {'{"all":[…]}'}.
                </p>
              )}
            </>
          )}
        </fieldset>

        <fieldset className="survey-editor__group">
          <legend>Citations</legend>
          <p className="survey-editor__hint">Shown behind a “Sources” toggle. Add a URL for public links.</p>
          <ol className="survey-editor__rows">
            {q.citations.map((c, i) => (
              <li key={c.id ?? `new-${i}`} className="survey-editor__row survey-editor__row--option">
                <input aria-label={`Citation ${i + 1} label`} value={c.label} onChange={(e) => setCitation(i, { label: e.target.value })} placeholder="Miller 2025" />
                <input aria-label={`Citation ${i + 1} URL`} value={c.url ?? ''} onChange={(e) => setCitation(i, { url: e.target.value || null })} placeholder="https://" />
                <RowButtons name={`citation ${i + 1}`} onRemove={() => set('citations', q.citations.filter((_, j) => j !== i))} />
              </li>
            ))}
          </ol>
          <button type="button" className="survey-editor__link" onClick={() => set('citations', [...q.citations, { label: '', url: null }])}>
            + Add citation
          </button>
        </fieldset>

        <div className="survey-editor__radios">
          <label className="survey-editor__check">
            <input type="checkbox" checked={q.optional} onChange={(e) => set('optional', e.target.checked)} /> Optional
            <span className="survey-editor__hint">Participants may submit without answering</span>
          </label>
          {!isNew && (
            <label className="survey-editor__check">
              <input type="checkbox" checked={q.archived} onChange={(e) => set('archived', e.target.checked)} /> Archived
              <span className="survey-editor__hint">Hidden from participants; answers are kept</span>
            </label>
          )}
        </div>
      </fieldset>

      {editable && (
        <div className="survey-editor__foot">
          <span className="survey-editor__hint" aria-live="polite">
            {dirty ? 'Unsaved changes' : isNew ? '' : 'All changes saved'}
          </span>
          <div className="survey-editor__foot-actions">
            {isNew && (
              <button type="button" className="shifts-btn" onClick={onCancel}>
                Cancel
              </button>
            )}
            <button type="submit" className="shifts-btn shifts-btn--primary" disabled={busy || (!dirty && !isNew)}>
              {busy ? 'Saving…' : isNew ? 'Add question' : 'Save question'}
            </button>
          </div>
        </div>
      )}
    </form>
  )
}

/** Up, down and remove for one row of a list in the form. */
function RowButtons({ name, onUp, onDown, onRemove }: { name: string; onUp?: () => void; onDown?: () => void; onRemove: () => void }) {
  return (
    <span className="survey-editor__row-buttons">
      {(onUp || onDown) && (
        <>
          <button type="button" onClick={onUp} disabled={!onUp} aria-label={`Move ${name} up`}>
            ↑
          </button>
          <button type="button" onClick={onDown} disabled={!onDown} aria-label={`Move ${name} down`}>
            ↓
          </button>
        </>
      )}
      <button type="button" onClick={onRemove} aria-label={`Remove ${name}`}>
        Remove
      </button>
    </span>
  )
}
