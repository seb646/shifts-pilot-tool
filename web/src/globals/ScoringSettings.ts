import type { GlobalConfig, PayloadHandler } from 'payload'

import { isAdmin, isAdminOrResearcher, userIsAdmin } from '@/access'
import { writeAudit } from '@/hooks/audit'
import { recomputeAllScores } from '@/lib/scoring/store'

const recomputeHandler: PayloadHandler = async (req) => {
  if (!userIsAdmin(req.user as never))
    return Response.json(
      { ok: false, message: 'Only admins can recompute scores.' },
      { status: 403 },
    )
  const count = await recomputeAllScores(req.payload, req)
  return Response.json({ ok: true, count })
}

/** Scoring options from the Build Plan's "Decisions" (both await the SHIFTS team's sign-off). */
export const ScoringSettings: GlobalConfig = {
  slug: 'scoring-settings',
  label: 'Scoring settings',
  admin: {
    group: 'Survey content',
    description:
      'Changing these doesn’t change stored scores by itself: save, then click “Recompute all scores”.',
    components: {
      elements: { beforeDocumentControls: ['/components/admin/RecomputeScores#RecomputeScores'] },
    },
  },
  access: { read: isAdminOrResearcher, update: isAdmin },
  hooks: {
    afterChange: [
      async ({ doc, previousDoc, req }) => {
        const changed = (['scaleMode', 'matrixScoring'] as const).filter(
          (k) => doc[k] !== previousDoc?.[k],
        )
        if (!changed.length) return doc
        await writeAudit(req, {
          action: 'scoring-settings.update',
          targetCollection: 'scoring-settings',
          targetId: 'global',
          details: Object.fromEntries(
            changed.map((k) => [k, { from: previousDoc?.[k], to: doc[k] }]),
          ),
        })
        return doc
      },
    ],
  },
  endpoints: [{ path: '/recompute', method: 'post', handler: recomputeHandler }],
  fields: [
    {
      name: 'scaleMode',
      type: 'select',
      required: true,
      defaultValue: 'spec',
      options: [
        {
          label: 'Spec: sum ÷ (5 × questions), so the lowest possible score is 20%',
          value: 'spec',
        },
        {
          label: 'Rescaled: (mean − 1) ÷ 4, so “I don’t do this currently” is 0%',
          value: 'rescaled',
        },
      ],
      admin: {
        description:
          'Under “Spec”, a section reaches Beginning only if every answer is “I don’t do this currently”. Open question for the SHIFTS team.',
      },
    },
    {
      name: 'matrixScoring',
      type: 'select',
      required: true,
      defaultValue: 'mean',
      options: [
        {
          label: 'Mean: a matrix counts as one question, scored as the mean of its rows',
          value: 'mean',
        },
        { label: 'Per row: each matrix row counts as its own question', value: 'perRow' },
      ],
      admin: {
        description:
          'Unsure and Not applicable rows are always left out. Strengths and growth items always use rows individually.',
      },
    },
  ],
}
