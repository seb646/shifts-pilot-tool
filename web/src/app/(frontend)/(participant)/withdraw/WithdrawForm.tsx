'use client'

import React, { useActionState } from 'react'

import { type FormState, withdrawAction } from '../../actions'
import { ErrorSummary } from '../../FormBits'

export function WithdrawForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(withdrawAction, {})
  return (
    <form action={action} noValidate>
      <ErrorSummary errors={state.errors} />
      <div className="checkbox checkbox--boxed">
        <input type="checkbox" id="confirm" name="confirm" value="yes" required />
        <label htmlFor="confirm">
          I understand that withdrawing removes my responses and results, and that I won’t be able
          to take the survey on this account.
        </label>
      </div>
      <button type="submit" className="button--danger" disabled={pending} aria-disabled={pending}>
        {pending ? 'Sending request…' : 'Withdraw from the study'}
      </button>
    </form>
  )
}
