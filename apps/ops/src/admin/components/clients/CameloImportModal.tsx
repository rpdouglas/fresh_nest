import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, RefreshCw } from 'lucide-react'
import { importCameloMasterData, type ImportCameloMasterResponse } from '../../lib/masterRecords'
import { AdminDialog } from '../ui/AdminDialog'

interface CameloImportModalProps {
  open: boolean
  onClose: () => void
  onImported: () => void
}

export function CameloImportModal({ open, onClose, onImported }: CameloImportModalProps) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState<'dry' | 'live' | null>(null)
  const [preview, setPreview] = useState<ImportCameloMasterResponse | null>(null)
  const [result, setResult] = useState<ImportCameloMasterResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  const runDryRun = async () => {
    setBusy('dry')
    setError(null)
    setResult(null)
    try {
      const r = await importCameloMasterData(true)
      setPreview(r)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('masterRecords.clients.loadError'))
    } finally {
      setBusy(null)
    }
  }

  const runLiveImport = async () => {
    setBusy('live')
    setError(null)
    try {
      const r = await importCameloMasterData(false)
      setResult(r)
      setPreview(r)
      onImported()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('masterRecords.clients.loadError'))
    } finally {
      setBusy(null)
    }
  }

  const handleClose = () => {
    if (busy) return
    setPreview(null)
    setResult(null)
    setError(null)
    onClose()
  }

  return (
    <AdminDialog
      open={open}
      onClose={handleClose}
      labelledBy="camelo-import-title"
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-charcoal/50 p-4"
      panelClassName="relative my-8 w-full max-w-2xl rounded border border-sand bg-white shadow-xl"
    >
      <div className="flex flex-col gap-5 p-6">
        <div>
          <h2 id="camelo-import-title" className="font-sub text-2xl text-charcoal">
            {t('masterRecords.clients.importModal.title')}
          </h2>
          <p className="mt-1 font-body text-base text-text-muted">
            {t('masterRecords.clients.importModal.description')}
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded border border-red-300 bg-red-50 px-4 py-3 font-body text-base text-red-800">
            {error}
          </div>
        )}

        {result && (
          <div
            role="status"
            data-testid="camelo-import-done"
            className="rounded border border-emerald-300 bg-emerald-50 px-4 py-3 font-body text-base text-emerald-900"
          >
            {t('masterRecords.clients.importModal.doneBanner', result.applied)}
          </div>
        )}

        {preview && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              [t('masterRecords.clients.importModal.clientsCreate'), preview.summary.clientsToCreate],
              [t('masterRecords.clients.importModal.clientsUpdate'), preview.summary.clientsToUpdate],
              [t('masterRecords.clients.importModal.clientsUnchanged'), preview.summary.clientsUnchanged],
              [t('masterRecords.clients.importModal.sitesCreate'), preview.summary.sitesToCreate],
              [t('masterRecords.clients.importModal.sitesUpdate'), preview.summary.sitesToUpdate],
              [t('masterRecords.clients.importModal.sitesUnchanged'), preview.summary.sitesUnchanged],
              [t('masterRecords.clients.importModal.staffLink'), preview.summary.staffToLink],
              [t('masterRecords.clients.importModal.staffLinked'), preview.summary.staffAlreadyLinked],
              [t('masterRecords.clients.importModal.staffUnmatched'), preview.summary.staffUnmatched],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded border border-sand bg-warm-white p-3">
                <p className="font-body text-sm text-text-muted">{label}</p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums text-charcoal">{value}</p>
              </div>
            ))}
          </div>
        )}

        {preview && preview.unmatchedUsers.length > 0 && (
          <div className="rounded border border-amber-300 bg-amber-50 p-4">
            <p className="font-body text-base font-medium text-amber-900">
              {t('masterRecords.clients.importModal.unmatchedList')}
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 font-body text-base text-amber-900">
              {preview.unmatchedUsers.map((u) => (
                <li key={u.cameloEmployeeId}>
                  {u.name || u.cameloEmployeeId} {u.email ? `(${u.email})` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}

        {preview && preview.conflicts.length > 0 && (
          <div className="rounded border border-red-300 bg-red-50 p-4">
            <p className="font-body text-base font-medium text-red-900">
              {t('masterRecords.clients.importModal.conflicts')} ({preview.conflicts.length})
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 font-body text-base text-red-900">
              {preview.conflicts.map((c) => (
                <li key={c.cameloEmployeeId}>{c.detail}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-sand pt-4">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleClose}
            className="min-h-[48px] rounded border border-sand bg-warm-white px-4 py-2 font-body text-base font-medium text-charcoal hover:bg-cream disabled:opacity-50"
          >
            {t('masterRecords.clients.importModal.close')}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void runDryRun()}
            className="inline-flex min-h-[48px] items-center gap-2 rounded border border-slate-brand bg-white px-4 py-2 font-body text-base font-medium text-slate-brand hover:bg-slate-pale disabled:opacity-50"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            {busy === 'dry'
              ? t('masterRecords.clients.importModal.running')
              : t('masterRecords.clients.importModal.runDryRun')}
          </button>
          {preview && !result && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runLiveImport()}
              className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-5 py-2 font-body text-base font-medium text-white hover:bg-slate-dark disabled:opacity-50"
            >
              <Download className="size-4" aria-hidden="true" />
              {busy === 'live'
                ? t('masterRecords.clients.importModal.importing')
                : t('masterRecords.clients.importModal.confirmImport')}
            </button>
          )}
        </div>
      </div>
    </AdminDialog>
  )
}
