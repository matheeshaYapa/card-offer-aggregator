import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, Trash2, Upload } from 'lucide-react'
import AdminPageHeader from '@/components/admin/AdminPageHeader'
import { getScrapeSourcesAdmin } from '@/lib/supabase/queries/admin-scrape'
import {
  createPageImport,
  deletePageImport,
  getPageImports,
} from '@/lib/supabase/queries/admin-page-imports'
import { savedPageProblem } from '@/utils/savedPage'
import { formatDate } from '@/utils/dateUtils'
import type { PageImport, PageImportStatus, ScrapeSource } from '@/types'

/** Banks whose site shows a CAPTCHA to automated visitors: read from saved pages. */
const SAVED_PAGE_BANKS = ['unionb.com']
const MAX_FILE_BYTES = 8 * 1024 * 1024

const STATUS_STYLE: Record<PageImportStatus, { label: string; className: string }> = {
  pending:   { label: 'Waiting for next run', className: 'bg-amber-100 text-amber-700' },
  processed: { label: 'Imported',             className: 'bg-emerald-100 text-emerald-700' },
  failed:    { label: 'Failed',               className: 'bg-red-100 text-red-600' },
}

interface FileResult {
  name: string
  ok: boolean
  message: string
}

export default function AdminPageImportsPage() {
  const [sources, setSources] = useState<ScrapeSource[]>([])
  const [imports, setImports] = useState<PageImport[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sourceId, setSourceId] = useState('')
  const [pageUrl, setPageUrl] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [uploading, setUploading] = useState(false)
  const [results, setResults] = useState<FileResult[]>([])
  const fileInput = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [allSources, recent] = await Promise.all([getScrapeSourcesAdmin(), getPageImports()])
      setSources(allSources)
      setImports(recent)
      setSourceId((current) => {
        if (current) return current
        const preferred = allSources.find((s) => SAVED_PAGE_BANKS.some((host) => s.source_url.includes(host)))
        return preferred?.id ?? allSources[0]?.id ?? ''
      })
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to load'
      setError(
        message.includes('page_imports')
          ? 'Page imports are not set up yet: run supabase/migrations/016_page_imports.sql in the Supabase SQL editor.'
          : message,
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const selectedSource = useMemo(() => sources.find((s) => s.id === sourceId), [sources, sourceId])

  async function handleUpload() {
    if (!sourceId || files.length === 0) return
    setUploading(true)
    const outcome: FileResult[] = []
    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        outcome.push({ name: file.name, ok: false, message: 'Larger than 8 MB. Save it as “Webpage, HTML only”.' })
        continue
      }
      const html = await file.text()
      const problem = savedPageProblem(html)
      if (problem) {
        outcome.push({ name: file.name, ok: false, message: problem })
        continue
      }
      try {
        await createPageImport({
          scrape_source_id: sourceId,
          file_name: file.name,
          page_url: files.length === 1 && pageUrl.trim() ? pageUrl.trim() : null,
          html,
        })
        outcome.push({ name: file.name, ok: true, message: 'Uploaded. It will be imported on the next scraper run.' })
      } catch (e) {
        outcome.push({ name: file.name, ok: false, message: e instanceof Error ? e.message : 'Upload failed' })
      }
    }
    setResults(outcome)
    setUploading(false)
    if (outcome.some((r) => r.ok)) {
      setFiles([])
      setPageUrl('')
      if (fileInput.current) fileInput.current.value = ''
      void load()
    }
  }

  async function handleDelete(item: PageImport) {
    try {
      await deletePageImport(item.id)
      setImports((list) => list.filter((i) => i.id !== item.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed')
    }
  }

  return (
    <div className="admin-page">
      <AdminPageHeader
        title="Import Saved Pages"
        subtitle="For bank sites that show a security check to the scraper"
        action={
          <button
            onClick={() => void load()}
            disabled={loading}
            className="admin-btn-ghost flex items-center gap-1.5 text-xs"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        }
      />

      {error && <div className="admin-error mb-4">{error}</div>}

      <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 mb-4 text-sm text-blue-800 space-y-1">
        <p><strong>How to import a bank’s offers</strong></p>
        <ol className="list-decimal pl-5 space-y-0.5">
          <li>
            Open the bank’s offers page in your own browser
            {selectedSource && (
              <>
                {' '}(<a href={selectedSource.source_url} target="_blank" rel="noopener noreferrer" className="underline">
                  {selectedSource.source_url.replace(/^https?:\/\//, '')}
                </a>)
              </>
            )}{' '}
            and complete the security check if one appears.
          </li>
          <li>When the offers are showing, scroll to the bottom so they all load, then press <kbd>Ctrl</kbd>+<kbd>S</kbd> and save as “Webpage, HTML only”. If the list has several pages, save each one.</li>
          <li>Upload the file(s) below. They are imported on the next scraper run; confident offers go live, the rest wait in <Link to="/admin/scraped-candidates" className="underline">Review Candidates</Link>.</li>
        </ol>
      </div>

      <div className="bg-white rounded-2xl border border-border p-4 mb-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="block text-xs font-medium text-muted mb-1">Bank source</span>
            <select
              className="admin-input w-full"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              disabled={loading}
            >
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}{s.is_active ? '' : ' (inactive)'}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="block text-xs font-medium text-muted mb-1">
              Page address <span className="font-normal">(optional; for a single offer’s page)</span>
            </span>
            <input
              className="admin-input w-full"
              type="url"
              placeholder="https://www.unionb.com/offer/…"
              value={pageUrl}
              onChange={(e) => setPageUrl(e.target.value)}
              disabled={files.length > 1}
            />
          </label>
        </div>
        <label className="block text-sm">
          <span className="block text-xs font-medium text-muted mb-1">Saved page file(s)</span>
          <input
            ref={fileInput}
            type="file"
            accept=".html,.htm,text/html"
            multiple
            onChange={(e) => { setFiles(Array.from(e.target.files ?? [])); setResults([]) }}
            className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm"
          />
        </label>
        <button
          onClick={() => void handleUpload()}
          disabled={uploading || !sourceId || files.length === 0}
          className="admin-btn-primary flex items-center gap-1.5"
        >
          <Upload size={14} />
          {uploading ? 'Uploading…' : `Upload ${files.length > 1 ? `${files.length} pages` : 'page'}`}
        </button>
        {results.length > 0 && (
          <ul className="text-sm space-y-1" aria-live="polite">
            {results.map((r) => (
              <li key={r.name} className={r.ok ? 'text-emerald-700' : 'text-red-600'}>
                <strong>{r.name}:</strong> {r.message}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-border overflow-hidden">
        {loading ? (
          <div className="py-12 flex justify-center">
            <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : imports.length === 0 ? (
          <p className="text-sm text-muted text-center py-12">No pages uploaded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead className="bg-slate-50 border-b border-border">
                <tr>
                  <th className="admin-th">File</th>
                  <th className="admin-th">Bank source</th>
                  <th className="admin-th">Uploaded</th>
                  <th className="admin-th">Status</th>
                  <th className="admin-th">Offers</th>
                  <th className="admin-th">Result</th>
                  <th className="admin-th" aria-label="Actions" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {imports.map((item) => {
                  const style = STATUS_STYLE[item.status]
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="admin-td font-medium text-content break-all">
                        {item.file_name ?? '—'}
                        {item.page_url && <p className="text-xs text-muted font-normal">{item.page_url}</p>}
                      </td>
                      <td className="admin-td text-xs">{item.scrape_source?.name ?? '—'}</td>
                      <td className="admin-td text-xs text-muted whitespace-nowrap">{formatDate(item.created_at)}</td>
                      <td className="admin-td">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${style.className}`}>
                          {style.label}
                        </span>
                      </td>
                      <td className="admin-td text-xs">
                        {item.offers_found == null ? '—' : `${item.offers_found} found, ${item.candidates_added ?? 0} new`}
                      </td>
                      <td className="admin-td text-xs text-muted max-w-[280px] whitespace-pre-wrap">
                        {item.message ?? ''}
                      </td>
                      <td className="admin-td">
                        {item.status === 'pending' && (
                          <button
                            onClick={() => void handleDelete(item)}
                            className="admin-icon-btn text-red-600"
                            aria-label={`Remove ${item.file_name ?? 'upload'}`}
                            title="Remove before it is imported"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
