/**
 * Chooses the passages a generation call is given, from reranked candidates
 * (Build Plan, "Citation selection"):
 *  - candidates below the minimum rerank score are dropped, even if fewer than `max` remain;
 *  - a document already used in another area of the same report is penalized;
 *  - at most `perDocument` passages from one document;
 *  - up to `max` passages, best first.
 */

export type Candidate = {
  chunkId: number
  documentId: number
  /** Rerank relevance, 0–1. */
  score: number
}

export type SelectOptions = {
  max: number
  perDocument: number
  minScore: number
  /** Documents already given to another area in this report. */
  usedElsewhere: Set<number>
  /** Multiplier for documents in `usedElsewhere` (e.g. 0.85). */
  repeatPenalty: number
}

export function selectPassages<T extends Candidate>(
  candidates: T[],
  options: SelectOptions,
): (T & { adjusted: number })[] {
  const seen = new Set<number>()
  const adjusted = candidates
    .filter((c) => {
      if (seen.has(c.chunkId)) return false
      seen.add(c.chunkId)
      return true
    })
    .map((c) => ({
      ...c,
      adjusted: options.usedElsewhere.has(c.documentId) ? c.score * options.repeatPenalty : c.score,
    }))
    // The threshold is on relevance itself; the penalty only changes order.
    .filter((c) => c.score >= options.minScore)
    .sort((a, b) => b.adjusted - a.adjusted)
  const perDoc = new Map<number, number>()
  const out: (T & { adjusted: number })[] = []
  for (const c of adjusted) {
    if (out.length >= options.max) break
    const n = perDoc.get(c.documentId) ?? 0
    if (n >= options.perDocument) continue
    perDoc.set(c.documentId, n + 1)
    out.push(c)
  }
  return out
}
