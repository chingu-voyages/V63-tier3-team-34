import { useEffect, useState } from 'react'
import { updateEvent } from '@/lib/events'
import type { Attendee, Registration } from '../../types/event'
import { Button } from '@/components/ui/button'

interface EventMetricsProps {
  event: {
    id?: string
    maxGuests?: number | null
    admissionPrice?: number | null
    cost?: number | null
    actualRevenue?: number | null
  }
  attendees: Attendee[]
  registrations: Registration[]
}

export default function EventMetrics({ event, attendees, registrations }: EventMetricsProps) {
  const [costInput, setCostInput] = useState('')
  const [actualRevenueInput, setActualRevenueInput] = useState('')

  const [savedCost, setSavedCost] = useState<number | null>(event.cost ?? null)
  const [savedActualRevenue, setSavedActualRevenue] = useState<number | null>(
    event.actualRevenue ?? null,
  )

  const [savingField, setSavingField] = useState<'cost' | 'actualRevenue' | null>(null)
  const [saveError, setSaveError] = useState('')
  const [saveSuccess, setSaveSuccess] = useState('')

  useEffect(() => {
    setCostInput(event.cost == null ? '' : String(event.cost))
    setActualRevenueInput(event.actualRevenue == null ? '' : String(event.actualRevenue))

    setSavedCost(event.cost ?? null)
    setSavedActualRevenue(event.actualRevenue ?? null)
  }, [event.id, event.cost, event.actualRevenue])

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

  // Promotional source metrics, including Unknown and missing sources.
  const referralSources = ['Email', 'Social Media', 'Referral', 'Other', 'Unknown']

  const getReferralSource = (source: string) =>
    referralSources.includes(source) ? source : 'Unknown'

  const referralSourceMetrics = referralSources.map((source) => {
    // Get registrations belonging to this promotional source.
    const matchingRegistrations = registrations.filter(
      (registration) => getReferralSource(registration.referralSource) === source,
    )

    // Get user IDs associated with these registrations.
    const matchingUserIds = new Set(
      matchingRegistrations.map((registration) => registration.userId),
    )

    // Find attendees who match those registrations.
    const matchingAttendees = attendees.filter(
      (attendee) => attendee.userId != null && matchingUserIds.has(attendee.userId),
    )

    // Find attendees who have actually checked in.
    const checkedInUserIds = matchingAttendees
      .filter((attendee) => attendee.status === 'Accepted' && Boolean(attendee.checkedInAt))
      .map((attendee) => attendee.userId!)

    // Find registrations that have been accepted.
    const acceptedRegistrationUserIds = matchingRegistrations
      .filter((registration) => registration.status === 'accepted')
      .map((registration) => registration.userId)

    // Combine both groups without counting the same user twice.
    const checkInCount = new Set([...checkedInUserIds, ...acceptedRegistrationUserIds]).size

    return {
      source,
      registrations: matchingRegistrations.length,
      checkIns: checkInCount,
      attendanceRate: getPercentage(checkInCount, matchingRegistrations.length),
      otherDetails:
        source === 'Other'
          ? matchingRegistrations
              .map((registration) => registration.referralOther?.trim())
              .filter((detail): detail is string => Boolean(detail))
          : [],
    }
  })

  const totalRegistrations = referralSourceMetrics.reduce(
    (total, metric) => total + metric.registrations,
    0,
  )

  const totalCheckIns = referralSourceMetrics.reduce((total, metric) => total + metric.checkIns, 0)

  const handleSaveFinancialInput = async (field: 'cost' | 'actualRevenue', value: string) => {
    setSaveError('')
    setSaveSuccess('')

    let parsedValue: number | null = null

    if (value.trim() !== '') {
      parsedValue = Number(value)

      if (
        !Number.isFinite(parsedValue) ||
        parsedValue < 0 ||
        !Number.isInteger(parsedValue * 100)
      ) {
        setSaveError('Enter a valid amount with no more than 2 decimal places.')
        return
      }
    }

    try {
      setSavingField(field)

      if (!event.id) {
        console.error('Cannot update event: missing event ID.')
        return
      }

      const updatedEvent = await updateEvent(event.id, {
        [field]: parsedValue,
      })

      console.log('Financial save response:', updatedEvent)
      console.log('Saved field:', field)
      console.log('Returned value:', updatedEvent[field])

      if (field === 'cost') {
        setSavedCost(updatedEvent.cost)
        setCostInput(updatedEvent.cost == null ? '' : String(updatedEvent.cost))
      } else {
        setSavedActualRevenue(updatedEvent.actualRevenue)
        setActualRevenueInput(
          updatedEvent.actualRevenue == null ? '' : String(updatedEvent.actualRevenue),
        )
      }

      setSaveSuccess(
        field === 'cost' ? 'Event cost saved successfully.' : 'Revenue saved successfully.',
      )
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to save financial information.')
    } finally {
      setSavingField(null)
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
                onClick={() => handleSaveFinancialInput('actualRevenue', actualRevenueInput)}
                disabled={
                  savingField !== null ||
                  (actualRevenueInput.trim() !== '' &&
                    (!Number.isFinite(Number(actualRevenueInput)) ||
                      Number(actualRevenueInput) < 0 ||
                      !Number.isInteger(Number(actualRevenueInput) * 100)))
                }
              >
                {savingField === 'actualRevenue' ? 'Saving...' : 'Save'}
              </Button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {savedActualRevenue === null
                ? 'Not entered'
                : `Saved: ${formatCurrency(savedActualRevenue)}`}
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
                onClick={() => handleSaveFinancialInput('cost', costInput)}
                disabled={
                  savingField !== null ||
                  (costInput.trim() !== '' &&
                    (!Number.isFinite(Number(costInput)) ||
                      Number(costInput) < 0 ||
                      !Number.isInteger(Number(costInput) * 100)))
                }
              >
                {savingField === 'cost' ? 'Saving...' : 'Save'}
              </Button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {savedCost === null ? 'Not entered' : `Saved: ${formatCurrency(savedCost)}`}
            </p>
          </div>
        </div>
      </section>

      {/* Promotional Source Performance */}
      <section className="bg-white p-5 sm:p-6">
        <div className="mb-5">
          <h2 className="text-lg font-bold text-slate-900">Promotional Source Performance</h2>
          <p className="mt-1 text-sm text-slate-500">
            Compare registrations and check-ins to see which promotional sources bring in attendees
            who actually show up.
          </p>
        </div>

        {/* Overall totals */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-indigo-50 p-4">
            <p className="text-sm font-medium text-indigo-700">Total Registrations</p>
            <p className="mt-1 text-2xl font-extrabold text-indigo-900">{totalRegistrations}</p>
          </div>

          <div className="rounded-xl bg-emerald-50 p-4">
            <p className="text-sm font-medium text-emerald-700">Total Check-ins</p>
            <p className="mt-1 text-2xl font-extrabold text-emerald-900">{totalCheckIns}</p>
          </div>
        </div>

        {/* Individual promotional sources */}
        {totalRegistrations > 0 ? (
          <div className="space-y-6">
            {referralSourceMetrics.map((metric) => (
              <div key={metric.source}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-800">{metric.source}</p>

                    {metric.source === 'Other' && metric.otherDetails.length > 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        {Array.from(new Set(metric.otherDetails)).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    <p className="text-sm font-bold text-slate-900">
                      {metric.attendanceRate}% attendance
                    </p>
                    <p className="text-xs text-slate-500">
                      {metric.checkIns} of {metric.registrations} checked in
                    </p>
                  </div>
                </div>

                {/* Registrations bar */}
                <div className="mb-2">
                  <div className="mb-1 flex justify-between text-xs text-slate-500">
                    <span>Registrations</span>
                    <span>{metric.registrations}</span>
                  </div>

                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-indigo-500" style={{ width: '100%' }} />
                  </div>
                </div>

                {/* Check-ins bar */}
                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-500">
                    <span>Check-ins</span>
                    <span>{metric.checkIns}</span>
                  </div>

                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{
                        width: `${metric.attendanceRate}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-7 text-center">
            <p className="font-semibold text-slate-700">No promotional source data yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Registration and check-in comparisons will appear as attendees register and check in.
            </p>
          </div>
        )}
        {saveError && (
          <p role="alert" className="mt-4 text-sm text-red-600">
            {saveError}
          </p>
        )}

        {saveSuccess && (
          <p role="status" className="mt-4 text-sm text-emerald-600">
            {saveSuccess}
          </p>
        )}
      </section>
    </div>
  )
}
