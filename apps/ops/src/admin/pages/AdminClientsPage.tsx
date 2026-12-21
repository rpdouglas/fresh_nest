import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Building2, Download, MapPin, Plus, Search } from 'lucide-react'
import type { ClientLanguage, ClientRecord, SiteRecord } from '@freshnest/shared'
import Spinner from '../../components/Spinner'
import {
  applyScheduleChange,
  fetchNativeClients,
  fetchNativeSites,
} from '../lib/masterRecords'
import { useAdminAuthContext } from '../context/AdminAuthContext'
import { AdminDetailDrawer } from '../components/ui/AdminDetailDrawer'
import { AdminDialog } from '../components/ui/AdminDialog'
import { CameloImportModal } from '../components/clients/CameloImportModal'
import { SiteAccessSection } from '../components/clients/SiteAccessSection'

export default function AdminClientsPage() {
  const { t } = useTranslation()
  const { isAuthorized } = useAdminAuthContext()
  const [clients, setClients] = useState<ClientRecord[]>([])
  const [sites, setSites] = useState<SiteRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null)

  // Client create/edit modal state
  const [clientModalMode, setClientModalMode] = useState<'create' | 'edit' | null>(null)
  const [cName, setCName] = useState('')
  const [cEmail, setCEmail] = useState('')
  const [cPhone, setCPhone] = useState('')
  const [cLang, setCLang] = useState<ClientLanguage>('en')
  const [cBillingEmail, setCBillingEmail] = useState('')
  const [cPayerName, setCPayerName] = useState('')
  const [cActive, setCActive] = useState(true)
  const [savingClient, setSavingClient] = useState(false)
  const [clientError, setClientError] = useState<string | null>(null)

  // Site create/edit inline form state
  const [editingSite, setEditingSite] = useState<SiteRecord | 'new' | null>(null)
  const [sName, setSName] = useState('')
  const [sAddress, setSAddress] = useState('')
  const [sNotes, setSNotes] = useState('')
  const [sActive, setSActive] = useState(true)
  const [savingSite, setSavingSite] = useState(false)
  const [siteError, setSiteError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!isAuthorized) return
    setLoading(true)
    setError(null)
    try {
      const [c, s] = await Promise.all([fetchNativeClients(), fetchNativeSites()])
      setClients(c)
      setSites(s)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('masterRecords.clients.loadError'))
    } finally {
      setLoading(false)
    }
  }, [isAuthorized, t])

  useEffect(() => {
    void reload()
  }, [reload])

  const sitesByClient = useMemo(() => {
    const map = new Map<string, SiteRecord[]>()
    for (const s of sites) {
      if (!s.clientId) continue
      const list = map.get(s.clientId) ?? []
      list.push(s)
      map.set(s.clientId, list)
    }
    return map
  }, [sites])

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase()
    return clients.filter((c) => {
      if (!showInactive && !c.active) return false
      if (!q) return true
      const cSites = sitesByClient.get(c.id) ?? []
      return (
        c.name.toLowerCase().includes(q) ||
        (c.email?.toLowerCase().includes(q) ?? false) ||
        (c.phone?.toLowerCase().includes(q) ?? false) ||
        cSites.some((s) => s.name.toLowerCase().includes(q) || s.address.toLowerCase().includes(q))
      )
    })
  }, [clients, sitesByClient, search, showInactive])

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) ?? null,
    [clients, selectedClientId],
  )
  const selectedSites = useMemo(
    () => (selectedClient ? (sitesByClient.get(selectedClient.id) ?? []) : []),
    [selectedClient, sitesByClient],
  )

  const openCreateClient = () => {
    setClientError(null)
    setCName('')
    setCEmail('')
    setCPhone('')
    setCLang('en')
    setCBillingEmail('')
    setCPayerName('')
    setCActive(true)
    setClientModalMode('create')
  }

  const openEditClient = (c: ClientRecord) => {
    setClientError(null)
    setCName(c.name)
    setCEmail(c.email ?? '')
    setCPhone(c.phone ?? '')
    setCLang(c.language)
    setCBillingEmail(c.billingEmail ?? '')
    setCPayerName(c.payerName ?? '')
    setCActive(c.active)
    setClientModalMode('edit')
  }

  const handleSaveClient = async (e: FormEvent) => {
    e.preventDefault()
    if (!cName.trim()) return
    setSavingClient(true)
    setClientError(null)
    try {
      const patch = {
        name: cName.trim(),
        email: cEmail.trim().toLowerCase() || null,
        phone: cPhone.trim() || null,
        language: cLang,
        billingEmail: cBillingEmail.trim().toLowerCase() || null,
        payerName: cPayerName.trim() || null,
        active: cActive,
      }
      if (clientModalMode === 'create') {
        const res = await applyScheduleChange({
          collection: 'clients',
          action: 'create',
          patch: { ...patch, cameloClientId: null, legacyClientKey: cName.trim(), billingRateHistory: [] },
          reason: 'Created client in Admin UI',
        })
        setSelectedClientId(res.docId)
      } else if (selectedClient) {
        await applyScheduleChange({
          collection: 'clients',
          docId: selectedClient.id,
          action: 'update',
          expectedRev: selectedClient.rev,
          patch,
          reason: 'Updated client in Admin UI',
        })
      }
      setClientModalMode(null)
      await reload()
    } catch (err) {
      setClientError(err instanceof Error ? err.message : t('masterRecords.clients.loadError'))
    } finally {
      setSavingClient(false)
    }
  }

  const openSiteForm = (target: SiteRecord | 'new') => {
    setSiteError(null)
    setEditingSite(target)
    if (target === 'new') {
      setSName(selectedClient?.name ?? '')
      setSAddress('')
      setSNotes('')
      setSActive(true)
    } else {
      setSName(target.name)
      setSAddress(target.address)
      setSNotes(target.generalNotes ?? '')
      setSActive(target.active)
    }
  }

  const handleSaveSite = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedClient || !sName.trim()) return
    setSavingSite(true)
    setSiteError(null)
    try {
      const patch = {
        clientId: selectedClient.id,
        name: sName.trim(),
        address: sAddress.trim(),
        generalNotes: sNotes.trim() || null,
        active: sActive,
      }
      if (editingSite === 'new') {
        await applyScheduleChange({
          collection: 'sites',
          action: 'create',
          patch: { ...patch, geoLat: null, geoLong: null, geoSource: null, cameloSiteId: null },
          reason: 'Created site in Admin UI',
        })
      } else if (editingSite) {
        await applyScheduleChange({
          collection: 'sites',
          docId: editingSite.id,
          action: 'update',
          expectedRev: editingSite.rev,
          patch,
          reason: 'Updated site in Admin UI',
        })
      }
      setEditingSite(null)
      await reload()
    } catch (err) {
      setSiteError(err instanceof Error ? err.message : t('masterRecords.clients.loadError'))
    } finally {
      setSavingSite(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-3xl font-bold text-charcoal">{t('masterRecords.clients.title')}</h1>
          <p className="mt-1 font-body text-base text-text-muted">{t('masterRecords.clients.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex min-h-[48px] items-center gap-2 rounded border border-slate-brand bg-white px-4 py-2 font-body text-base font-medium text-slate-brand hover:bg-slate-pale"
          >
            <Download className="size-4" aria-hidden="true" />
            {t('masterRecords.clients.importCamelo')}
          </button>
          <button
            type="button"
            onClick={openCreateClient}
            className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark"
          >
            <Plus className="size-4" aria-hidden="true" />
            {t('masterRecords.clients.newClient')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded border border-sand bg-white p-4">
        <label className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('masterRecords.clients.searchPlaceholder')}
            className="min-h-[48px] w-full rounded border border-sand bg-warm-white pl-10 pr-3 py-2 font-body text-base text-charcoal"
          />
        </label>
        <label className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 font-body text-base text-charcoal">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="size-4"
          />
          <span>{t('masterRecords.clients.showInactive')}</span>
        </label>
      </div>

      {error && (
        <div role="alert" className="rounded border border-red-300 bg-red-50 px-4 py-3 font-body text-base text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div role="status" className="flex items-center justify-center gap-3 py-16 text-text-muted">
          <Spinner className="size-6 text-slate-brand" />
          <span className="font-body text-base">{t('masterRecords.clients.loading')}</span>
        </div>
      ) : filteredClients.length === 0 ? (
        <div className="rounded border border-sand bg-white p-10 text-center font-body text-base text-text-muted">
          {clients.length === 0 ? t('masterRecords.clients.empty') : t('masterRecords.clients.noMatches')}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredClients.map((client) => {
            const cSites = sitesByClient.get(client.id) ?? []
            return (
              <div
                key={client.id}
                className="flex flex-col justify-between gap-3 rounded border border-sand bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Building2 className="size-4 text-slate-brand" aria-hidden="true" />
                    <h2 className="font-sub text-xl text-charcoal">{client.name}</h2>
                    {client.cameloClientId && (
                      <span className="rounded bg-slate-pale px-2 py-0.5 font-body text-sm font-medium text-slate-dark">
                        {t('masterRecords.clients.cameloLinked')}
                      </span>
                    )}
                    {!client.active && (
                      <span className="rounded bg-cream px-2 py-0.5 font-body text-sm text-text-muted">
                        {t('masterRecords.clients.inactive')}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-body text-base text-text-muted">
                    {[client.email, client.phone].filter(Boolean).join(' · ') || '—'}
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1.5 font-body text-sm text-text-muted">
                    <MapPin className="size-3.5" aria-hidden="true" />
                    {t('masterRecords.clients.sitesCount', { count: cSites.length })}
                  </p>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSite(null)
                      setSelectedClientId(client.id)
                    }}
                    className="min-h-[48px] rounded border border-sand bg-warm-white px-4 py-2 font-body text-base font-medium text-charcoal hover:bg-cream"
                  >
                    {t('masterRecords.clients.openDetails')}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <AdminDetailDrawer
        open={!!selectedClient}
        onClose={() => {
          setSelectedClientId(null)
          setEditingSite(null)
        }}
        title={selectedClient?.name ?? ''}
        subtitle={selectedClient ? [selectedClient.email, selectedClient.phone].filter(Boolean).join(' · ') : undefined}
        labelledBy="client-detail-drawer-title"
      >
        {selectedClient && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-sand bg-warm-white p-4">
              <div className="font-body text-base text-charcoal">
                <p>
                  <strong>{t('masterRecords.clients.clientForm.language')}:</strong>{' '}
                  {selectedClient.language.toUpperCase()}
                </p>
                {selectedClient.billingEmail && (
                  <p>
                    <strong>{t('masterRecords.clients.clientForm.billingEmail')}:</strong> {selectedClient.billingEmail}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => openEditClient(selectedClient)}
                className="min-h-[48px] rounded border border-slate-brand bg-white px-4 py-2 font-body text-base font-medium text-slate-brand hover:bg-slate-pale"
              >
                {t('masterRecords.clients.clientForm.editTitle')}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <h3 className="font-sub text-xl text-charcoal">
                {t('masterRecords.clients.sitesCount', { count: selectedSites.length })}
              </h3>
              <button
                type="button"
                onClick={() => openSiteForm('new')}
                className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark"
              >
                <Plus className="size-4" aria-hidden="true" />
                {t('masterRecords.clients.siteForm.addSite')}
              </button>
            </div>

            {editingSite && (
              <form
                onSubmit={(e) => void handleSaveSite(e)}
                className="flex flex-col gap-3 rounded border border-slate-brand/40 bg-warm-white p-4"
              >
                <h4 className="font-sub text-lg text-charcoal">
                  {editingSite === 'new'
                    ? t('masterRecords.clients.siteForm.createTitle')
                    : t('masterRecords.clients.siteForm.editTitle')}
                </h4>
                <label className="flex flex-col gap-1 font-body text-base text-charcoal">
                  <span>{t('masterRecords.clients.siteForm.name')}</span>
                  <input
                    type="text"
                    required
                    value={sName}
                    onChange={(e) => setSName(e.target.value)}
                    className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
                  />
                </label>
                <label className="flex flex-col gap-1 font-body text-base text-charcoal">
                  <span>{t('masterRecords.clients.siteForm.address')}</span>
                  <input
                    type="text"
                    value={sAddress}
                    onChange={(e) => setSAddress(e.target.value)}
                    className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
                  />
                </label>
                <label className="flex flex-col gap-1 font-body text-base text-charcoal">
                  <span>{t('masterRecords.clients.siteForm.generalNotes')}</span>
                  <textarea
                    rows={3}
                    value={sNotes}
                    onChange={(e) => setSNotes(e.target.value)}
                    className="rounded border border-sand bg-white px-3 py-2 font-body text-base"
                  />
                </label>
                <label className="inline-flex min-h-[48px] items-center gap-2 font-body text-base text-charcoal">
                  <input type="checkbox" checked={sActive} onChange={(e) => setSActive(e.target.checked)} className="size-4" />
                  <span>{t('masterRecords.clients.siteForm.active')}</span>
                </label>
                {siteError && (
                  <p role="alert" className="font-body text-base text-red-700">
                    {siteError}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSite(null)}
                    className="min-h-[48px] rounded border border-sand bg-white px-4 py-2 font-body text-base text-charcoal"
                  >
                    {t('masterRecords.clients.siteForm.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={savingSite}
                    className="min-h-[48px] rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark disabled:opacity-50"
                  >
                    {savingSite ? t('masterRecords.clients.siteForm.saving') : t('masterRecords.clients.siteForm.save')}
                  </button>
                </div>
              </form>
            )}

            {selectedSites.length === 0 ? (
              <p className="font-body text-base text-text-muted">{t('masterRecords.clients.siteForm.noSites')}</p>
            ) : (
              <div className="flex flex-col gap-4">
                {selectedSites.map((site) => (
                  <div key={site.id} className="rounded border border-sand bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h4 className="font-sub text-lg text-charcoal">{site.name}</h4>
                        <p className="font-body text-base text-text-muted">{site.address || '—'}</p>
                        {site.generalNotes && (
                          <p className="mt-2 font-body text-base text-charcoal">{site.generalNotes}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openSiteForm(site)}
                        className="min-h-[48px] rounded border border-sand bg-warm-white px-3.5 py-2 font-body text-base font-medium text-charcoal hover:bg-cream"
                      >
                        {t('masterRecords.clients.siteForm.editTitle')}
                      </button>
                    </div>
                    <SiteAccessSection siteId={site.id} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </AdminDetailDrawer>

      <AdminDialog
        open={clientModalMode !== null}
        onClose={() => !savingClient && setClientModalMode(null)}
        labelledBy="client-form-dialog-title"
        overlayClassName="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-charcoal/50 p-4"
        panelClassName="relative my-8 w-full max-w-lg rounded border border-sand bg-white shadow-xl"
      >
        <form onSubmit={(e) => void handleSaveClient(e)} className="flex flex-col gap-4 p-6">
          <h2 id="client-form-dialog-title" className="font-sub text-2xl text-charcoal">
            {clientModalMode === 'create'
              ? t('masterRecords.clients.clientForm.createTitle')
              : t('masterRecords.clients.clientForm.editTitle')}
          </h2>
          <label className="flex flex-col gap-1 font-body text-base text-charcoal">
            <span>{t('masterRecords.clients.clientForm.name')}</span>
            <input
              type="text"
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-body text-base text-charcoal">
              <span>{t('masterRecords.clients.clientForm.email')}</span>
              <input
                type="email"
                value={cEmail}
                onChange={(e) => setCEmail(e.target.value)}
                className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
              />
            </label>
            <label className="flex flex-col gap-1 font-body text-base text-charcoal">
              <span>{t('masterRecords.clients.clientForm.phone')}</span>
              <input
                type="tel"
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-body text-base text-charcoal">
              <span>{t('masterRecords.clients.clientForm.language')}</span>
              <select
                value={cLang}
                onChange={(e) => setCLang(e.target.value === 'fr' ? 'fr' : 'en')}
                className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
              >
                <option value="en">English (EN)</option>
                <option value="fr">Français (FR)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 font-body text-base text-charcoal">
              <span>{t('masterRecords.clients.clientForm.billingEmail')}</span>
              <input
                type="email"
                value={cBillingEmail}
                onChange={(e) => setCBillingEmail(e.target.value)}
                className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 font-body text-base text-charcoal">
            <span>{t('masterRecords.clients.clientForm.payerName')}</span>
            <input
              type="text"
              value={cPayerName}
              onChange={(e) => setCPayerName(e.target.value)}
              className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
            />
          </label>
          <label className="inline-flex min-h-[48px] items-center gap-2 font-body text-base text-charcoal">
            <input type="checkbox" checked={cActive} onChange={(e) => setCActive(e.target.checked)} className="size-4" />
            <span>{t('masterRecords.clients.clientForm.active')}</span>
          </label>
          {clientError && (
            <p role="alert" className="font-body text-base text-red-700">
              {clientError}
            </p>
          )}
          <div className="flex justify-end gap-3 border-t border-sand pt-4">
            <button
              type="button"
              disabled={savingClient}
              onClick={() => setClientModalMode(null)}
              className="min-h-[48px] rounded border border-sand bg-warm-white px-4 py-2 font-body text-base text-charcoal"
            >
              {t('masterRecords.clients.clientForm.cancel')}
            </button>
            <button
              type="submit"
              disabled={savingClient}
              className="min-h-[48px] rounded bg-slate-brand px-5 py-2 font-body text-base font-medium text-white hover:bg-slate-dark disabled:opacity-50"
            >
              {savingClient ? t('masterRecords.clients.clientForm.saving') : t('masterRecords.clients.clientForm.save')}
            </button>
          </div>
        </form>
      </AdminDialog>

      <CameloImportModal open={importOpen} onClose={() => setImportOpen(false)} onImported={() => void reload()} />
    </div>
  )
}
