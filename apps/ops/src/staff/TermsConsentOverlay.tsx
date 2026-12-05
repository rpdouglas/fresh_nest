import { arrayUnion, doc, updateDoc } from 'firebase/firestore'
import { changeStamp, cn, staffCollection } from '@freshnest/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Spinner from '../components/Spinner'
import { getOpsAuth, getOpsDb } from '../lib/firebase'
import { useStaffProfile } from './StaffProfileContext'

export function TermsConsentOverlay() {
  const { t } = useTranslation()
  const { staffProfile, isDevMock } = useStaffProfile()
  const [isChecked, setIsChecked] = useState(false)
  const [isAccepting, setIsAccepting] = useState(false)

  const currentTermsVersion = (import.meta.env.VITE_CURRENT_TERMS_VERSION as string | undefined) || '2.1'

  const showOverlay =
    Boolean(staffProfile) &&
    !isDevMock &&
    (staffProfile?.compliance?.acceptedTermsVersion == null ||
      staffProfile.compliance.acceptedTermsVersion !== currentTermsVersion)

  if (!showOverlay || !staffProfile) return null

  const handleAccept = async () => {
    if (!isChecked || isAccepting) return
    setIsAccepting(true)
    try {
      const db = getOpsDb()
      const auth = getOpsAuth()
      const staffRef = doc(staffCollection(db), staffProfile.id)
      await updateDoc(staffRef, {
        'compliance.acceptedTermsVersion': currentTermsVersion,
        'compliance.termsHistory': arrayUnion({
          version: currentTermsVersion,
          acceptedAt: new Date(),
          ipAddress: 'client',
        }),
        lastChange: changeStamp(auth.currentUser?.email, 'staff_app'),
      })
    } catch (err) {
      console.error('Failed to accept Terms of Service:', err)
    } finally {
      setIsAccepting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/80 p-4 backdrop-blur-sm">
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded border border-sand bg-white p-6 text-left shadow-xl md:p-8"
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-modal-title"
      >
        <div className="mb-4">
          <h2 id="terms-modal-title" className="font-display text-3xl leading-tight font-bold text-charcoal">
            {t('fsm.compliance.terms.title')}
          </h2>
          <p className="mt-1 font-body text-base text-text-muted">{t('fsm.compliance.terms.subtitle')}</p>
          <div className="mt-2 inline-flex items-center gap-2 rounded bg-slate-pale px-2.5 py-0.5 font-body text-sm font-medium text-slate-dark">
            {t('fsm.compliance.terms.versionLabel', { version: currentTermsVersion })}
          </div>
        </div>

        <div className="mb-6 flex-grow space-y-4 overflow-y-auto rounded border border-sand bg-warm-white p-4">
          <div className="space-y-4 text-left font-body text-base leading-relaxed text-charcoal">
            <div>
              <h3 className="font-sub text-lg font-semibold text-charcoal">{t('fsm.compliance.terms.sec1Title')}</h3>
              <p className="mt-1 font-body text-base text-charcoal">{t('fsm.compliance.terms.sec1Text')}</p>
            </div>
            <div>
              <h3 className="font-sub text-lg font-semibold text-charcoal">{t('fsm.compliance.terms.sec2Title')}</h3>
              <p className="mt-1 font-body text-base text-charcoal">{t('fsm.compliance.terms.sec2Text')}</p>
            </div>
            <div>
              <h3 className="font-sub text-lg font-semibold text-charcoal">{t('fsm.compliance.terms.sec3Title')}</h3>
              <p className="mt-1 font-body text-base text-charcoal">{t('fsm.compliance.terms.sec3Text')}</p>
            </div>
            <div>
              <h3 className="font-sub text-lg font-semibold text-charcoal">{t('fsm.compliance.terms.sec4Title')}</h3>
              <p className="mt-1 font-body text-base text-charcoal">{t('fsm.compliance.terms.sec4Text')}</p>
            </div>
          </div>
        </div>

        <label className="group mb-6 flex min-h-[48px] cursor-pointer items-start gap-3 py-1 select-none">
          <input
            type="checkbox"
            checked={isChecked}
            onChange={(e) => setIsChecked(e.target.checked)}
            disabled={isAccepting}
            className="mt-0.5 h-6 w-6 cursor-pointer rounded border-sand text-slate-brand transition-colors focus:ring-slate-brand"
          />
          <span className="font-body text-base leading-snug text-charcoal transition-colors group-hover:text-slate-brand">
            {t('fsm.compliance.terms.checkbox')}
          </span>
        </label>

        <div className="flex flex-col items-center justify-end gap-4 border-t border-sand pt-4 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              void handleAccept()
            }}
            disabled={!isChecked || isAccepting}
            className={cn(
              'flex min-h-[48px] w-full items-center justify-center gap-2 rounded bg-slate-brand px-8 py-3 font-body text-base font-medium text-white transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto',
              isAccepting && 'bg-slate-dark',
            )}
          >
            {isAccepting ? (
              <>
                <Spinner className="size-5 text-white" />
                <span>{t('fsm.compliance.terms.accepting')}</span>
              </>
            ) : (
              <span>{t('fsm.compliance.terms.acceptBtn')}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
