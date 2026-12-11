import { useState } from 'react'
import type { Attendee } from '../../types/event'
import { Button } from '@/components/ui/button'

interface EventMetricsProps {
  event: {
    maxGuests?: number
    admissionPrice?: number
  }
  /** Only what the metrics read: the guest list of the event page has more on each guest. */
  attendees: Pick<Attendee, 'status' | 'checkedInAt' | 'referralSource' | 'referralOther'>[]
}

type AttendeeWithReferral = Attendee & {
  referralSource?: string
  referralOther?: string
}

export default function EventMetrics({ event, attendees }: EventMetricsProps) {
  const [costInput, setCostInput] = useState('')
  const [actualRevenueInput, setActualRevenueInput] = useState('')
  const [savedCost, setSavedCost] = useState<number | null>(null)
  const [savedActualRevenue, setSavedActualRevenue] = useState<number | null>(null)

  const capacity = Math.max(0, event.maxGuests ?? 0)
  const fee = Math.max(0, event.admissionPrice ?? 0)
  const allAttendeeCount = attendees.length
  const acceptedCount = attendees.filter((attendee) => attendee.status === 'Accepted').length
  const checkedInCount = attendees.filter(
    (attendee) => attendee.status === 'Accepted' && attendee.checkedInAt,
  ).length

  const getPercentage = (numerator: number, denominator: number) =>
    denominator > 0 ? Math.round((numerator / denominator) * 100) : 0

  const attendanceMetrics = [
    {
      label: 'Accepted / All Attendees',
      count: `${acceptedCount} / ${allAttendeeCount}`,
      percentage: getPercentage(acceptedCount, allAttendeeCount),
      description: 'Share of all attendees who accepted',
      color: 'bg-indigo-600',
    },
    {
      label: 'All Attendees / Capacity',
      count: `${allAttendeeCount} / ${capacity}`,
      percentage: getPercentage(allAttendeeCount, capacity),
      description: 'How much of the event capacity is occupied',
      color: 'bg-sky-600',
    },
    {
      label: 'Accepted / Capacity',
      count: `${acceptedCount} / ${capacity}`,
      percentage: getPercentage(acceptedCount, capacity),
      description: 'Accepted attendees as a share of capacity',
      color: 'bg-emerald-600',
    },
    {
      label: 'Checked In / Capacity',
      count: `${checkedInCount} / ${capacity}`,
      percentage: getPercentage(checkedInCount, capacity),
      description: 'Checked-in attendees as a share of capacity',
      color: 'bg-violet-600',
    },
  ]

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(amount)

  const maximumRevenue = fee * capacity
  const expectedRevenue = fee * acceptedCount

  // Unknown and missing referral sources are excluded from the denominator.
  const attendeesWithReferral = attendees as AttendeeWithReferral[]
  const knownReferralAttendees = attendeesWithReferral.filter((attendee) =>
    ['Email', 'Social Media', 'Referral', 'Other'].includes(attendee.referralSource ?? ''),
  )

  const referralSourceMetrics = ['Email', 'Social Media', 'Referral', 'Other'].map((source) => {
    const matchingAttendees = knownReferralAttendees.filter(
      (attendee) => attendee.referralSource === source,
    )

    return {
      source,
      count: matchingAttendees.length,
      percentage: getPercentage(matchingAttendees.length, knownReferralAttendees.length),
      otherDetails:
        source === 'Other'
          ? matchingAttendees
              .map((attendee) => attendee.referralOther?.trim())
              .filter((detail): detail is string => Boolean(detail))
          : [],
    }
  })

  const handleSaveFinancialInput = (
    value: string,
    setSavedValue: (value: number | null) => void,
  ) => {
    if (!value.trim()) {
      setSavedValue(null)
      return
    }

    const parsedValue = Number(value)
    if (Number.isFinite(parsedValue) && parsedValue >= 0) {
      setSavedValue(parsedValue)
    }
  }

  return (
    <div role="tabpanel" className="p-2 sm:p-0">
      {/* Attendance Performance */}
      <section className="border-t border-slate-100 bg-white p-5 sm:p-8">
        <div className="mb-5">
          <h2 className="text-lg font-bold text-slate-900">Attendance Performance</h2>
          <p className="mt-1 text-sm text-slate-500">
            Attendance and capacity ratios across all attendee statuses.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {attendanceMetrics.map((metric) => (
            <div key={metric.label} className="rounded-xl bg-slate-50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-700">{metric.label}</p>
                  <p className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
                    {metric.count}
                  </p>
                </div>
                <span className="rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-slate-700 shadow-sm">
                  {metric.percentage}%
                </span>
              </div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full transition-all ${metric.color}`}
                  style={{ width: `${Math.min(metric.percentage, 100)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-slate-500">{metric.description}</p>
            </div>
          ))}
        </div>

        {capacity === 0 && (
          <p className="mt-4 text-xs text-amber-700">
            Set an event capacity to calculate capacity-based percentages.
          </p>
        )}
      </section>

      {/* Financial Performance */}
      <section className="border-b bg-white p-5 sm:p-6">
        <div className="mb-5">
          <h2 className="text-lg font-bold text-slate-900">Financial Performance</h2>
          <p className="mt-1 text-sm text-slate-500">
            Revenue estimates use the admission fee and current attendee counts.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-700">Expected Revenue</p>
            <p className="mt-2 text-2xl font-extrabold text-emerald-700">
              {formatCurrency(expectedRevenue)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {formatCurrency(fee)} admission fee × {acceptedCount} accepted attendees
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-700">Maximum Revenue</p>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">
              {formatCurrency(maximumRevenue)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {formatCurrency(fee)} admission fee × {capacity} capacity
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <label htmlFor="actual-revenue" className="text-sm font-semibold text-slate-700">
              Revenue
            </label>
            <div className="mt-2 flex gap-2">
              <div className="flex min-w-0 flex-1 items-center rounded-lg border border-slate-200 bg-white px-3 focus-within:border-indigo-500">
                <span className="text-sm text-slate-400">$</span>
                <input
                  id="actual-revenue"
                  type="number"
                  min="0"
                  step="0.01"
                  value={actualRevenueInput}
                  onChange={(e) => setActualRevenueInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-w-0 border-0 bg-transparent px-2 py-2 text-sm outline-none"
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleSaveFinancialInput(actualRevenueInput, setSavedActualRevenue)}
                disabled={
                  actualRevenueInput.trim() !== '' &&
                  (!Number.isFinite(Number(actualRevenueInput)) || Number(actualRevenueInput) < 0)
                }
              >
                Save
              </Button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {savedActualRevenue === null
                ? 'Not entered'
                : `Saved in this session: ${formatCurrency(savedActualRevenue)}`}
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <label htmlFor="event-cost" className="text-sm font-semibold text-slate-700">
              Event Cost
            </label>
            <div className="mt-2 flex gap-2">
              <div className="flex min-w-0 flex-1 items-center rounded-lg border border-slate-200 bg-white px-3 focus-within:border-indigo-500">
                <span className="text-sm text-slate-400">$</span>
                <input
                  id="event-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  value={costInput}
                  onChange={(e) => setCostInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-w-0 border-0 bg-transparent px-2 py-2 text-sm outline-none"
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleSaveFinancialInput(costInput, setSavedCost)}
                disabled={
                  costInput.trim() !== '' &&
                  (!Number.isFinite(Number(costInput)) || Number(costInput) < 0)
                }
              >
                Save
              </Button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {savedCost === null
                ? 'Not entered'
                : `Saved in this session: ${formatCurrency(savedCost)}`}
            </p>
          </div>
        </div>
      </section>

      {/* Promotional Source Performance */}
      <section className="bg-white p-5 sm:p-6">
        <div className="mb-5">
          <h2 className="text-lg font-bold text-slate-900">Promotional Source Performance</h2>
          <p className="mt-1 text-sm text-slate-500">
            Based on all attendees with a recorded promotional source, regardless of RSVP status.
          </p>
        </div>

        <div className="mb-4 rounded-lg bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
          <span className="font-semibold">{knownReferralAttendees.length}</span> attendees with a
          known source. Unknown and missing sources are excluded.
        </div>

        {knownReferralAttendees.length > 0 ? (
          <div className="space-y-4">
            {referralSourceMetrics.map((metric) => (
              <div key={metric.source}>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{metric.source}</p>
                    {metric.source === 'Other' && metric.otherDetails.length > 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        {Array.from(new Set(metric.otherDetails)).join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold tabular-nums text-slate-900">
                      {metric.count} ({metric.percentage}%)
                    </p>
                  </div>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-500 transition-all"
                    style={{ width: `${metric.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-7 text-center">
            <p className="font-semibold text-slate-700">No promotional source data yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Source metrics will appear as attendees register and select how they heard about the
              event.
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
