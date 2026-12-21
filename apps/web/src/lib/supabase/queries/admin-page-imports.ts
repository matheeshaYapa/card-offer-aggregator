import { supabase } from '../client'
import type { PageImport } from '@/types'

const LIST_COLUMNS =
  'id, scrape_source_id, file_name, page_url, status, offers_found, candidates_added, message, created_at, processed_at, scrape_source:scrape_sources(id, name, source_url)'

export async function getPageImports(limit = 50): Promise<PageImport[]> {
  const { data, error } = await supabase
    .from('page_imports')
    .select(LIST_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []) as unknown as PageImport[]
}

export interface PageImportInput {
  scrape_source_id: string
  file_name: string
  page_url: string | null
  html: string
}

export async function createPageImport(input: PageImportInput): Promise<void> {
  const { error } = await supabase.from('page_imports').insert(input)
  if (error) throw error
}

export async function deletePageImport(id: string): Promise<void> {
  const { error } = await supabase.from('page_imports').delete().eq('id', id)
  if (error) throw error
}
