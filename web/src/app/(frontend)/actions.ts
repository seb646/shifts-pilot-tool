'use server'

import config from '@payload-config'
import { login, logout } from '@payloadcms/next/auth'
import { redirect } from 'next/navigation'

import { type FieldErrors, requestWithdrawal, signupParticipant } from '@/lib/accounts'
import { LIMITS, minutes, rateLimiter } from '@/lib/rateLimit'
import { clientIp, getCurrentUser, getPayloadClient, homeFor } from '@/lib/session'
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

  await login({ collection: 'users', config, username: result.username, password: input.password })
  redirect('/survey')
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
  redirect(homeFor(user))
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
