'use server'

import config from '@payload-config'
import { login, logout } from '@payloadcms/next/auth'
import { redirect } from 'next/navigation'

import {
  type FieldErrors,
  MIN_PASSWORD_LENGTH,
  requestWithdrawal,
  signupParticipant,
  suggestUsername,
  validateSignupInput,
} from '@/lib/accounts'
import { LIMITS, minutes, rateLimiter } from '@/lib/rateLimit'
import { clientIp, getCurrentUser, getPayloadClient, homeFor } from '@/lib/session'
import { startResponse } from '@/lib/survey/responses'
import type { User } from '@/payload-types'

export type FormState = {
  errors?: FieldErrors
  values?: { code?: string; username?: string }
}

const str = (form: FormData, key: string) => {
  const value = form.get(key)
  return typeof value === 'string' ? value : ''
}

export async function signupAction(_prev: FormState, form: FormData): Promise<FormState> {
  const input = {
    code: str(form, 'code'),
    username: str(form, 'username'),
    password: str(form, 'password'),
    confirmPassword: str(form, 'confirmPassword'),
  }
  const values = { code: input.code, username: input.username }

  if (form.get('consent') !== 'yes') {
    return {
      values,
      errors: {
        ...validateSignupInput(input),
        consent: 'Tick the box to confirm you’ve read the consent form and agree to take part.',
      },
    }
  }

  const ip = await clientIp()
  const limited = rateLimiter.hitAll([
    [`signup:ip:${ip}`, LIMITS.signupPerIp],
    [`signup:code:${input.code.trim().toUpperCase()}`, LIMITS.signupPerCode],
  ])
  if (!limited.allowed) {
    return {
      values,
      errors: {
        form: `Too many signup attempts. Please wait ${minutes(limited.retryAfterMs)} minutes and try again.`,
      },
    }
  }

  const payload = await getPayloadClient()
  const result = await signupParticipant(payload, input)
  if (!result.ok) return { values, errors: result.errors }

  // Joining is the survey's first step, so the response starts now and the participant goes
  // straight to the first section (no separate "start" page).
  await startResponse(payload, result.user)
  await login({ collection: 'users', config, username: result.username, password: input.password })
  redirect('/survey')
}

/** A free anonymous username ("shifts-2137") for the signup form's "Generate one" button. */
export async function suggestUsernameAction(): Promise<string | null> {
  const ip = await clientIp()
  if (!rateLimiter.hit(`suggest:ip:${ip}`, LIMITS.suggestPerIp).allowed) return null
  return suggestUsername(await getPayloadClient())
}

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const username = str(form, 'username').trim().toLowerCase()
  const password = str(form, 'password')
  const values = { username }

  if (!username || !password) {
    return {
      values,
      errors: {
        ...(!username && { username: 'Enter your username.' }),
        ...(!password && { password: 'Enter your password.' }),
      },
    }
  }

  const ip = await clientIp()
  const limited = rateLimiter.hitAll([
    [`login:ip:${ip}`, LIMITS.loginPerIp],
    [`login:user:${username}`, LIMITS.loginPerUsername],
  ])
  if (!limited.allowed) {
    return {
      values,
      errors: {
        form: `Too many sign-in attempts. Please wait ${minutes(limited.retryAfterMs)} minutes and try again.`,
      },
    }
  }

  let user: User
  try {
    const result = await login({ collection: 'users', config, username, password })
    user = result.user as User
  } catch (err) {
    const locked = err instanceof Error && /locked/i.test(err.message)
    return {
      values,
      errors: {
        form: locked
          ? 'This account is temporarily locked after several failed attempts. Try again in 15 minutes, or ask the research team to unlock it.'
          : 'That username and password don’t match. Check them and try again.',
      },
    }
  }

  rateLimiter.reset(`login:user:${username}`)
  const home = homeFor(user)
  // Participants returning mid-survey see where they left off before jumping back in.
  redirect(home === '/survey' ? '/survey?welcome=1' : home)
}

export async function logoutAction() {
  await logout({ config })
  redirect('/login?signedOut=1')
}

export async function withdrawAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'participant') redirect('/login')
  if (form.get('confirm') !== 'yes') {
    return { errors: { form: 'Tick the box to confirm that you want to withdraw.' } }
  }
  const payload = await getPayloadClient()
  await requestWithdrawal(payload, user.id)
  redirect('/withdraw?done=1')
}

/**
 * First sign-in after an admin set a temporary password (or created the account in bulk):
 * the participant chooses their own password, and is signed in again with it.
 */
export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const password = str(form, 'password')
  const confirmPassword = str(form, 'confirmPassword')
  const errors: FieldErrors = {}
  if (password.length < MIN_PASSWORD_LENGTH)
    errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`
  else if (password !== confirmPassword) errors.confirmPassword = 'The two passwords don’t match.'
  if (Object.keys(errors).length) return { errors }

  const payload = await getPayloadClient()
  await payload.update({
    collection: 'users',
    id: user.id,
    data: { password, mustChangePassword: false },
    overrideAccess: true,
    context: { skipAudit: true },
  })
  await login({ collection: 'users', config, username: user.username, password })
  redirect(homeFor({ ...user, mustChangePassword: false }))
}
