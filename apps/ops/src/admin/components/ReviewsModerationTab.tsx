import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Star } from 'lucide-react'
import { subscribeToPendingReviews, updateReviewStatus } from '../lib/firestore'
import type { Review } from '@freshnest/shared'
import { cn } from '@freshnest/shared'
import { PENDING_REVIEWS_COUNT_QUERY_KEY } from './hooks/useAdminNavBadges'
import { StatusBadge } from './ui/StatusBadge'

interface ReviewsModerationTabProps {
  isAuthorized: boolean
}

export function ReviewsModerationTab({ isAuthorized }: ReviewsModerationTabProps) {
  const { t, i18n } = useTranslation()
  const dateLocale = i18n.language.startsWith('fr') ? 'fr-CA' : 'en-CA'
  const queryClient = useQueryClient()
  const [pendingReviews, setPendingReviews] = useState<Review[]>([])
  const [loading, setLoading] = useState(true)
  const [processingId, setProcessingId] = useState<string | null>(null)

  useEffect(() => {
    if (!isAuthorized) return
    const unsubscribe = subscribeToPendingReviews(isAuthorized, (reviews) => {
      setPendingReviews(reviews)
      queryClient.setQueryData(PENDING_REVIEWS_COUNT_QUERY_KEY, reviews.length)
      setLoading(false)
    })
    return () => unsubscribe()
  }, [isAuthorized, queryClient])

  const handleAction = async (reviewId: string, action: 'approved' | 'rejected') => {
    setProcessingId(reviewId)
    try {
      await updateReviewStatus(reviewId, action)
      await queryClient.invalidateQueries({ queryKey: PENDING_REVIEWS_COUNT_QUERY_KEY })
    } catch (err) {
      console.error(`Failed to execute moderation action (${action}) on review ${reviewId}:`, err)
    } finally {
      setProcessingId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center py-12">
        <div className="w-10 h-10 border-4 border-slate-brand border-t-transparent rounded animate-spin" />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-sub text-2xl text-charcoal mb-2">
          {t('reviewsModeration.title')}
        </h2>
        <p className="font-body text-base text-text-muted">
          {t('reviewsModeration.subtitle')}
        </p>
      </div>

      {pendingReviews.length === 0 ? (
        <div className="bg-white rounded border border-sand p-8 text-center">
          <p className="font-body text-base text-text-muted">
            {t('reviewsModeration.table.noPending')}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded border border-sand shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10">
                <tr className="bg-cream border-b border-sand">
                  <th className="p-4 font-body font-semibold text-charcoal text-base">
                    {t('reviewsModeration.table.name')}
                  </th>
                  <th className="p-4 font-body font-semibold text-charcoal text-base">
                    {t('reviewsModeration.table.location')}
                  </th>
                  <th className="p-4 font-body font-semibold text-charcoal text-base w-20">
                    {t('admin.dashboard.filters.language')}
                  </th>
                  <th className="p-4 font-body font-semibold text-charcoal text-base w-36">
                    {t('reviewsModeration.table.rating')}
                  </th>
                  <th className="p-4 font-body font-semibold text-charcoal text-base">
                    {t('reviewsModeration.table.text')}
                  </th>
                  <th className="p-4 font-body font-semibold text-charcoal text-base w-44">
                    {t('reviewsModeration.table.date')}
                  </th>
                  <th className="p-4 font-body font-semibold text-charcoal text-base w-56 text-right">
                    {t('reviewsModeration.table.actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand">
                {pendingReviews.map((review) => (
                  <tr key={review.id} className="hover:bg-warm-white/55 transition-colors">
                    <td className="p-4 font-body text-base font-medium text-charcoal">
                      {review.name}
                    </td>
                    <td className="p-4 font-body text-base text-charcoal">
                      {review.location}
                    </td>
                    <td className="p-4">
                      <StatusBadge tone={review.language === 'fr' ? 'brand' : 'neutral'}>
                        {review.language.toUpperCase()}
                      </StatusBadge>
                    </td>
                    <td className="p-4">
                      <div
                        className="flex items-center gap-0.5"
                        aria-label={t('admin.reviewsExtra.ratingOutOfFive', { rating: review.rating })}
                      >
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            aria-hidden="true"
                            className={cn(
                              'w-4 h-4',
                              i < review.rating
                                ? 'text-amber-600 fill-amber-500'
                                : 'text-sand',
                            )}
                          />
                        ))}
                      </div>
                    </td>
                    <td className="p-4 font-body text-base text-charcoal max-w-xs break-words">
                      &ldquo;{review.text}&rdquo;
                    </td>
                    <td className="p-4 font-body text-base text-text-muted">
                      {review.createdAt.toLocaleDateString(dateLocale, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => { void handleAction(review.id!, 'approved') }}
                          disabled={processingId !== null}
                          className={cn(
                            'bg-slate-brand text-white font-body font-medium text-base rounded px-4 py-2 min-h-[48px]',
                            'hover:bg-slate-dark transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-slate-brand',
                            processingId !== null ? 'opacity-50 cursor-not-allowed' : '',
                          )}
                        >
                          {processingId === review.id ? (
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded animate-spin mx-auto" />
                          ) : (
                            t('reviewsModeration.table.approve')
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => { void handleAction(review.id!, 'rejected') }}
                          disabled={processingId !== null}
                          className={cn(
                            'border border-sand text-charcoal font-body font-medium text-base rounded px-4 py-2 min-h-[48px]',
                            'hover:bg-cream transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-slate-brand',
                            processingId !== null ? 'opacity-50 cursor-not-allowed' : '',
                          )}
                        >
                          {processingId === review.id ? (
                            <div className="w-4 h-4 border-2 border-charcoal border-t-transparent rounded animate-spin mx-auto" />
                          ) : (
                            t('reviewsModeration.table.reject')
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
