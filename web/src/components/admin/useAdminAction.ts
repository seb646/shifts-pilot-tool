'use client'

import { toast } from '@payloadcms/ui'
import { useState } from 'react'

type Result = { ok?: boolean; id?: number; message?: string; problems?: string[] }

/** Calls one of the admin endpoints (POST /api/<collection>/<id>/<action>) and reports the result. */
export function useAdminAction() {
  const [busy, setBusy] = useState(false)

  const run = async (url: string, success: string): Promise<Result | null> => {
    setBusy(true)
    try {
      const res = await fetch(url, { method: 'POST', credentials: 'include' })
      const body = (await res.json().catch(() => ({}))) as Result
      if (!res.ok || body.ok === false) {
        const detail = body.problems?.length ? `\n• ${body.problems.slice(0, 8).join('\n• ')}` : ''
        toast.error(`${body.message ?? 'Something went wrong.'}${detail}`, { duration: 12000 })
        return null
      }
      toast.success(success)
      return body
    } catch {
      toast.error('Couldn’t reach the server. Check your connection and try again.')
      return null
    } finally {
      setBusy(false)
    }
  }

  return { busy, run }
}
