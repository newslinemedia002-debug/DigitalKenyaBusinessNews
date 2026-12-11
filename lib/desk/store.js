/**
 * Server-side data access for the newsroom — Supabase Postgres.
 *
 * Every page, route handler and the wire sync read and write through the four
 * functions at the bottom of this file, so the storage engine is a detail of
 * this module alone. Documents are plain JSON rows: dates are ISO-8601 strings
 * and `tags` is a text array, matching the shapes the rest of the app expects.
 *
 * Tables live in the `public` schema with a `dkbn_` prefix (see scripts/supabase-schema.sql):
 *   dkbn_articles        published, draft and wire stories
 *   dkbn_authors         public bylines, keyed by slug
 *   dkbn_users           desk accounts, including scrypt password hashes
 *   dkbn_newsletter_signups  email opt-ins
 *
 * Access is service-role only, from the server. No key reaches the browser.
 */
import { describeError, supabaseAdmin, supabaseConfigured } from '@/lib/supabase'

const TABLES = new Set(['articles', 'authors', 'users', 'newsletter_signups'])

/** PostgREST caps a response at 1000 rows by default, so read in pages. */
const PAGE_SIZE = 1000

function table(name) {
  if (!TABLES.has(name)) throw new Error(`Unknown collection: ${name}`)
  return `dkbn_${name}`
}

function client() {
  const db = supabaseAdmin()
  if (!db) {
    throw new Error(
      'No database credentials: set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local and restart the server.'
    )
  }
  return db
}

/** Where the credentials come from, for setup hints. Never the key itself. */
export function credentialPath() {
  return supabaseConfigured() ? 'SUPABASE_SERVICE_ROLE_KEY' : null
}

/** True when the server holds a working service-role key. */
export function hasAdminCredentials() {
  return supabaseConfigured()
}

/** Kept for callers that only want to know whether writes are possible. */
export function storeMode() {
  return supabaseConfigured() ? 'admin' : 'read-only'
}

export function canWrite() {
  return supabaseConfigured()
}

/** True when the desk has no database credentials yet. */
export function deskBlocked() {
  return !canWrite()
}

const OPERATORS = {
  '==': 'eq',
  '!=': 'neq',
  '<': 'lt',
  '<=': 'lte',
  '>': 'gt',
  '>=': 'gte',
  in: 'in',
  'not-in': 'not.in',
  like: 'like',
  'ilike': 'ilike',
}

function applyWhere(query, where) {
  const method = OPERATORS[where.op || '==']
  if (!method) throw new Error(`Unsupported filter operator: ${where.op}`)
  return query[method](where.field, where.value)
}

/** One clause, or a list of clauses that must all match. */
function applyWheres(query, where) {
  const clauses = Array.isArray(where) ? where : where ? [where] : []
  return clauses.reduce((current, clause) => applyWhere(current, clause), query)
}

/** How many rows match, without sending any of them. */
export async function countCollection(name, where = null) {
  const db = client()
  let query = db.from(table(name)).select('id', { count: 'exact', head: true })
  query = applyWheres(query, where)
  const { count, error } = await query
  if (error) throw new Error(`${name} count: ${describeError(error)}`)
  return count || 0
}

/** Every row in a collection, optionally filtered by one clause. */
export async function readCollection(name, where = null, { select = '*', orderBy = null, ascending = true, limit = null, offset = 0 } = {}) {
  const db = client()
  const rows = []
  const safeSelect = typeof select === 'string' && select.trim() ? select : '*'

  for (let from = offset || 0; ; from += PAGE_SIZE) {
    let query = db.from(table(name)).select(safeSelect)
    query = applyWheres(query, where)
    if (orderBy) query = query.order(orderBy, { ascending })
    const end = limit == null ? from + PAGE_SIZE - 1 : Math.min(from + PAGE_SIZE - 1, offset + limit - 1)
    if (end < from) break
    const { data, error } = await query.range(from, end)
    if (error) throw new Error(`${name}: ${describeError(error)}`)
    rows.push(...(data || []))
    if (!data || data.length < (end - from + 1) || (limit != null && rows.length >= limit)) break
  }

  return rows
}

/** One row selected by a known column; useful for public slug lookups. */
export async function readDocByField(name, field, value, select = '*') {
  if (!field || value == null || value === '') return null
  const db = client()
  const { data, error } = await db.from(table(name)).select(select).eq(field, value).maybeSingle()
  if (error) throw new Error(`${name}/${field}: ${describeError(error)}`)
  return data || null
}

/** One row by id, or null when it does not exist. */
export async function readDoc(name, id) {
  if (!id) return null
  const db = client()
  const { data, error } = await db.from(table(name)).select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(`${name}/${id}: ${describeError(error)}`)
  return data || null
}

/**
 * Insert or update one row.
 *
 * `merge: true` (the default) updates only the columns given, leaving the rest
 * of the row alone; `merge: false` is used when a caller writes a whole record
 * (a new story or account) and behaves the same way for a first insert.
 */
export async function writeDoc(name, id, data, { merge = true } = {}) {
  if (!hasAdminCredentials()) {
    throw new Error(
      'No database credentials: set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local and restart the server.'
    )
  }
  if (!id) throw new Error(`writeDoc(${name}) needs an id`)

  const payload = { id }
  for (const [key, value] of Object.entries(data || {})) {
    if (key === 'id' || value === undefined) continue
    payload[key] = value
  }

  const db = client()
  const { error } = await db
    .from(table(name))
    .upsert(payload, { onConflict: 'id', ignoreDuplicates: false })
  if (error) throw new Error(`${name}/${id}: ${describeError(error)}`)

  void merge
  return id
}

/** Delete one row; deleting something already gone is not an error. */
export async function deleteDoc(name, id) {
  if (!hasAdminCredentials()) {
    throw new Error(
      'No database credentials: set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local and restart the server.'
    )
  }
  const db = client()
  const { error } = await db.from(table(name)).delete().eq('id', id)
  if (error) throw new Error(`${name}/${id}: ${describeError(error)}`)
  return true
}
