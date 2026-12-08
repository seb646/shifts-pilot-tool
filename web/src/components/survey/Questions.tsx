'use client'

import React from 'react'

import { questionAnchor } from '@/lib/survey/navigation'
import { SCALES } from '@/lib/survey/scales'
import { choiceOptions } from '@/lib/survey/tree'
import {
  answerKeyFor,
  type AnswerMap,
  type AnswerValue,
  type SurveyItem,
  type SurveyQuestion,
} from '@/lib/survey/types'

type OnChange = (answerKey: string, value: AnswerValue | null) => void

export type QuestionProps = {
  question: SurveyQuestion
  answers: AnswerMap
  /** Matrix rows to show (already filtered by their display conditions). */
  items: SurveyItem[]
  onChange: OnChange
  /** Position within the section as shown to participants (1, 2, 3…). */
  number?: number
}

const domId = (...parts: string[]) => parts.join('-').replace(/[^A-Za-z0-9_-]+/g, '-')

function Legend({ question, number }: { question: SurveyQuestion; number?: number }) {
  const showLabel = question.label && question.label !== question.prompt
  return (
    <legend className="question__legend">
      <span className="question__key">{number != null ? `${number}.` : question.key}</span>{' '}
      {/* A short prompt that is its own label ("Institution") reads as the label, in bold. */}
      {showLabel && <strong>{question.label}: </strong>}
      {showLabel ? question.prompt : <strong>{question.prompt}</strong>}
      {question.optional && <span className="question__optional"> (optional)</span>}
    </legend>
  )
}

/** All citations for a question, including those on its matrix rows, behind one toggle. */
function Sources({
  question,
  items,
  number,
}: {
  question: SurveyQuestion
  items: SurveyItem[]
  number?: number
}) {
  const own = question.citations ?? []
  const rows = items.filter((i) => i.citations?.length)
  if (!own.length && !rows.length) return null
  const cite = (c: { label: string; url?: string | null }, key: React.Key) => (
    <React.Fragment key={key}>
      {c.url ? (
        <a href={c.url} target="_blank" rel="noreferrer">
          {c.label}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      ) : (
        c.label
      )}
    </React.Fragment>
  )
  const join = (list: { label: string; url?: string | null }[]) =>
    list.flatMap((c, i) => (i ? ['; ', cite(c, i)] : [cite(c, i)]))
  return (
    <details className="sources">
      <summary>
        Sources<span className="visually-hidden"> for question {number ?? question.key}</span>
      </summary>
      <ul>
        {own.length > 0 && <li>{join(own)}</li>}
        {rows.map((item) => (
          <li key={item.key}>
            <span className="sources__row">{item.text.split(/,| e\.g\./)[0]}:</span>{' '}
            {join(item.citations!)}
          </li>
        ))}
      </ul>
    </details>
  )
}

function Help({ question, id }: { question: SurveyQuestion; id: string }) {
  if (!question.helpText) return null
  return (
    <p className="hint" id={id}>
      {question.helpText}
    </p>
  )
}

function RadioList({
  name,
  options,
  value,
  onChange,
}: {
  name: string
  options: { value: string; label: string }[]
  value: AnswerValue | undefined
  onChange: (v: string) => void
}) {
  return (
    <div className="choices">
      {options.map((o) => {
        const id = domId(name, o.value)
        return (
          <div className="choice" key={o.value}>
            <input
              type="radio"
              id={id}
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            <label htmlFor={id}>{o.label}</label>
          </div>
        )
      })}
    </div>
  )
}

function CheckboxList({
  name,
  options,
  value,
  onChange,
}: {
  name: string
  options: { value: string; label: string }[]
  value: AnswerValue | undefined
  onChange: (v: string[]) => void
}) {
  const selected = Array.isArray(value) ? value : []
  return (
    <div className="choices">
      {options.map((o) => {
        const id = domId(name, o.value)
        const checked = selected.includes(o.value)
        return (
          <div className="choice choice--checkbox" key={o.value}>
            <input
              type="checkbox"
              id={id}
              name={name}
              value={o.value}
              checked={checked}
              onChange={() => {
                const next = checked
                  ? selected.filter((v) => v !== o.value)
                  : [...selected, o.value]
                // Keep the option order stable regardless of click order.
                onChange(options.map((x) => x.value).filter((v) => next.includes(v)))
              }}
            />
            <label htmlFor={id}>{o.label}</label>
          </div>
        )
      })}
    </div>
  )
}

/**
 * A matrix: the scale across the top and rows down the side on wide screens, stacked on narrow
 * screens. Each row is its own labelled radio group, so screen readers announce the row text
 * with each choice; the visual column headings are hidden from assistive technology.
 */
function Matrix({ question, answers, items, onChange }: QuestionProps) {
  const options = SCALES[question.scale ?? 'withNA']
  return (
    <div className="matrix" style={{ '--matrix-cols': options.length } as React.CSSProperties}>
      <div className="matrix__head" aria-hidden="true">
        <span />
        {options.map((o) => (
          <span key={o.value}>{o.label}</span>
        ))}
      </div>
      {items.map((item) => {
        const key = answerKeyFor(question.key, item.key)
        const labelId = domId('row', key)
        return (
          <div className="matrix__row" role="radiogroup" aria-labelledby={labelId} key={item.key}>
            <span className="matrix__item" id={labelId}>
              {item.text}
            </span>
            {options.map((o) => {
              const id = domId(key, o.value)
              return (
                <span className="matrix__cell" key={o.value}>
                  <input
                    type="radio"
                    id={id}
                    name={key}
                    value={o.value}
                    checked={answers[key] === o.value}
                    onChange={() => onChange(key, o.value)}
                  />
                  <label htmlFor={id}>
                    <span className="matrix__label">{o.label}</span>
                  </label>
                </span>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

export function Question(props: QuestionProps) {
  const { question, answers, items, onChange, number } = props
  const helpId = domId('help', question.key)
  const value = answers[question.key]

  let body: React.ReactNode
  switch (question.type) {
    case 'single':
    case 'yesno':
      body = (
        <RadioList
          name={question.key}
          options={choiceOptions(question)}
          value={value}
          onChange={(v) => onChange(question.key, v)}
        />
      )
      break
    case 'multi':
      body = (
        <CheckboxList
          name={question.key}
          options={choiceOptions(question)}
          value={value}
          onChange={(v) => onChange(question.key, v)}
        />
      )
      break
    case 'likert':
      body = (
        <RadioList
          name={question.key}
          options={SCALES[question.scale ?? 'withNA']}
          value={value}
          onChange={(v) => onChange(question.key, v)}
        />
      )
      break
    case 'matrix':
      body = <Matrix {...props} />
      break
  }

  return (
    <div className={`question question--${question.type}`} id={questionAnchor(question.key)}>
      <fieldset aria-describedby={question.helpText ? helpId : undefined}>
        <Legend question={question} number={number} />
        <Help question={question} id={helpId} />
        {body}
      </fieldset>
      <Sources question={question} items={items} number={number} />
    </div>
  )
}
