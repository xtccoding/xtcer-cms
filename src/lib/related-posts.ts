import { listPostCandidates } from './store'
import type { Env } from '../types'

export interface RelatedPost {
  id: string
  title: string
  summary: string | null
  created_at: string
  views: number
  tags: string[]
  score: number
}

export async function getRelatedPosts(
  currentId: string,
  currentTags: string[],
  limit = 5,
  env?: Env,
): Promise<RelatedPost[]> {
  if (!currentTags || currentTags.length === 0) {
    const rows = await listPostCandidates(currentId, limit, env)
    return rows.map((p) => ({ ...p, tags: p.tags || [], score: 0 }))
  }

  const candidates = await listPostCandidates(currentId, 30, env)
  const tagSet = new Set(currentTags.map((t) => t.toLowerCase()))

  return candidates
    .map((p) => {
      const postTags = p.tags || []
      const overlap = postTags.filter((t: string) => tagSet.has(t.toLowerCase())).length
      const recency = 1 / (1 + (Date.now() - new Date(p.created_at).getTime()) / 86_400_000)
      const popularity = Math.log2((p.views || 0) + 2)
      const score = overlap * 10 + recency * 2 + popularity
      return { ...p, tags: postTags, score }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}
