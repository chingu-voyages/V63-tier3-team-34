import { useMemo } from 'react'
import {
  CalendarDays,
  Users,
  CheckCircle2,
  CircleDollarSign,
  TrendingUp,
  Megaphone,
  BarChart3,
  RefreshCw,
} from 'lucide-react'
import type { Event, Attendee, Registration } from '../../types/event'

interface EventAnalyticsProps {
  events: Event[]
  loading?: boolean
  error?: boolean
  onRetry?: () => void
}

// type SourceMetric = {
//   source: string
//   registrations: number
//   checkIns: number
//   attendanceRate: number
//   color: string
// }

const referralSources = [
  { name: 'Email', color: '#6366f1' },
  { name: 'Social Media', color: '#0ea5e9' },
  { name: 'Referral', color: '#10b981' },
  { name: 'Other', color: '#f59e0b' },
  { name: 'Unknown', color: '#94a3b8' },
]

const sumRecordedValues = (values: (number | string | null | undefined)[]): number => {
  return values.reduce<number>((total, value) => {
    if (value === null || value === undefined || value === '') {
      return total
    }

    const numericValue = Number(value)

    if (!Number.isFinite(numericValue)) {
      return total
    }

    return total + numericValue
  }, 0)
}

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(amount)

const getPercentage = (numerator: number, denominator: number) =>
  denominator > 0 ? Math.round((numerator / denominator) * 100) : 0

const getSource = (source?: string | null) => {
  return referralSources.some((item) => item.name === source) ? source! : 'Unknown'
}

function getEventCounts(event: Event) {
  const attendees: Attendee[] = event.attendees ?? []
  const registrations: Registration[] | undefined = event.registrations

  // Use registrations when available; otherwise use the attendee list.
  const registrationCount = registrations ? registrations.length : attendees.length

  const acceptedCount = attendees.filter((attendee) => attendee.status === 'Accepted').length

  const pendingCount = attendees.filter((attendee) => attendee.status === 'Pending').length

  const declinedCount = attendees.filter((attendee) => attendee.status === 'Declined').length

  const checkInCount = attendees.filter(
    (attendee) => attendee.status === 'Accepted' && Boolean(attendee.checkedInAt),
  ).length

  return {
    registrationCount,
    acceptedCount,
    pendingCount,
    declinedCount,
    checkInCount,
  }
}

export default function EventAnalytics({
  events,
  loading = false,
  error = false,
  onRetry,
}: EventAnalyticsProps) {
  const analytics = useMemo(() => {
    const eventMetrics = events.map((event) => {
      const counts = getEventCounts(event)
      const fee = Math.max(0, event.admissionPrice ?? 0)
      const capacity = event.maxGuests

      const expectedRevenue = fee * counts.acceptedCount
      const maximumRevenue = capacity === null ? null : fee * Math.max(0, capacity)

      return {
        event,
        ...counts,
        fee,
        capacity,
        expectedRevenue,
        maximumRevenue,
        actualRevenue: event.actualRevenue,
        cost: event.cost,
      }
    })

    const totalRegistrations = eventMetrics.reduce(
      (total, metric) => total + metric.registrationCount,
      0,
    )

    const totalAccepted = eventMetrics.reduce((total, metric) => total + metric.acceptedCount, 0)

    const totalPending = eventMetrics.reduce((total, metric) => total + metric.pendingCount, 0)

    const totalDeclined = eventMetrics.reduce((total, metric) => total + metric.declinedCount, 0)

    const totalCheckIns = eventMetrics.reduce((total, metric) => total + metric.checkInCount, 0)

    const attendanceRate = getPercentage(totalCheckIns, totalAccepted)

    const expectedRevenue = eventMetrics.reduce(
      (total, metric) => total + metric.expectedRevenue,
      0,
    )

    const maximumRevenue = eventMetrics.reduce(
      (total, metric) => total + (metric.maximumRevenue ?? 0),
      0,
    )

    const eventsWithCapacity = eventMetrics.filter(
      (metric) => metric.maximumRevenue !== null,
    ).length

    const actualRevenueEvents = eventMetrics.filter(
      (metric) => metric.actualRevenue !== null && metric.actualRevenue !== undefined,
    )

    const costEvents = eventMetrics.filter(
      (metric) => metric.cost !== null && metric.cost !== undefined,
    )

    const totalActualRevenue = sumRecordedValues(eventMetrics.map((metric) => metric.actualRevenue))

    const totalCosts = sumRecordedValues(eventMetrics.map((metric) => metric.cost))

    const actualProfit = totalActualRevenue - totalCosts

    // Aggregate promotional sources from registrations when available.
    // Fall back to attendees for events without registration data.
    const sourceTotals = referralSources.map((source) => {
      let registrations = 0
      let checkIns = 0

      eventMetrics.forEach((metric) => {
        const eventRegistrations = metric.event.registrations
        const attendees = metric.event.attendees ?? []

        if (eventRegistrations) {
          const matchingRegistrations = eventRegistrations.filter(
            (registration) => getSource(registration.referralSource) === source.name,
          )

          registrations += matchingRegistrations.length

          // Check-ins are tracked on attendees, not registrations.
          const matchingAttendees = attendees.filter(
            (attendee) =>
              getSource(attendee.referralSource) === source.name &&
              attendee.status === 'Accepted' &&
              Boolean(attendee.checkedInAt),
          )

          checkIns += matchingAttendees.length
        } else {
          const matchingAttendees = attendees.filter(
            (attendee) => getSource(attendee.referralSource) === source.name,
          )

          registrations += matchingAttendees.length

          checkIns += matchingAttendees.filter(
            (attendee) => attendee.status === 'Accepted' && Boolean(attendee.checkedInAt),
          ).length
        }
      })

      return {
        source: source.name,
        registrations,
        checkIns,
        attendanceRate: getPercentage(checkIns, registrations),
        color: source.color,
      }
    })

    const totalSourceRegistrations = sourceTotals.reduce(
      (total, source) => total + source.registrations,
      0,
    )

    const totalSourceCheckIns = sourceTotals.reduce((total, source) => total + source.checkIns, 0)

    const attendanceEvents = [...eventMetrics]
      .sort((a, b) => b.registrationCount - a.registrationCount)
      .slice(0, 8)

    const financialEvents = [...eventMetrics]
      .filter(
        (metric) =>
          metric.expectedRevenue > 0 || (metric.actualRevenue ?? 0) > 0 || (metric.cost ?? 0) > 0,
      )
      .sort((a, b) => b.expectedRevenue - a.expectedRevenue)
      .slice(0, 8)

    const attendanceDataAvailable = eventMetrics.some(
      (metric) =>
        metric.event.registrations !== undefined || (metric.event.attendees?.length ?? 0) > 0,
    )

    const promotionalDataAvailable = eventMetrics.some(
      (metric) =>
        metric.event.registrations !== undefined || (metric.event.attendees?.length ?? 0) > 0,
    )

    return {
      eventMetrics,
      totalRegistrations,
      totalAccepted,
      totalPending,
      totalDeclined,
      totalCheckIns,
      attendanceRate,
      expectedRevenue,
      maximumRevenue,
      eventsWithCapacity,
      totalActualRevenue,
      totalCosts,
      actualProfit,
      actualRevenueEventCount: actualRevenueEvents.length,
      costEventCount: costEvents.length,
      sourceTotals,
      totalSourceRegistrations,
      totalSourceCheckIns,
      attendanceEvents,
      financialEvents,
      attendanceDataAvailable,
      promotionalDataAvailable,
    }
  }, [events])

  const maxAttendance = Math.max(
    1,
    ...analytics.attendanceEvents.map((event) => event.registrationCount),
  )

  const maxFinancial = Math.max(
    1,
    ...analytics.financialEvents.map((event) =>
      Math.max(event.expectedRevenue, event.actualRevenue ?? 0, event.cost ?? 0),
    ),
  )

  // Build the source distribution for the CSS donut chart.
  let currentAngle = 0

  const donutSegments = analytics.sourceTotals
    .filter((source) => source.registrations > 0)
    .map((source) => {
      const percentage =
        (source.registrations / Math.max(analytics.totalSourceRegistrations, 1)) * 100

      const start = currentAngle
      currentAngle += percentage * 3.6

      return `${source.color} ${start}deg ${currentAngle}deg`
    })

  const donutBackground =
    donutSegments.length > 0 ? `conic-gradient(${donutSegments.join(', ')})` : '#e2e8f0'

  if (loading) {
    return (
      <div className="rounded-2xl border border-indigo-100 bg-white p-10 text-center">
        <RefreshCw className="mx-auto mb-3 animate-spin text-indigo-500" size={28} />
        <p className="font-semibold text-slate-700">Loading analytics...</p>
        <p className="mt-1 text-sm text-slate-500">Gathering your event performance data.</p>
      </div>
    )
  }

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-red-200 bg-white p-10 text-center">
        <p className="font-semibold text-slate-700">Could not load analytics</p>
        <p className="mt-1 text-sm text-slate-500">Check your connection and try again.</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Try again
          </button>
        )}
      </div>
    )
  }

  if (events.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-indigo-200 bg-white p-10 text-center">
        <BarChart3 className="mx-auto mb-3 text-slate-300" size={38} />
        <h2 className="font-semibold text-slate-700">No event analytics yet</h2>
        <p className="mt-1 text-sm text-slate-500">
          Create an event to start tracking your overall performance.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Event Analytics</h1>
        <p className="mt-1 text-sm text-slate-500">
          An overview of attendance, finances, and promotional performance across your events.
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Analyzing {events.length} {events.length === 1 ? 'event' : 'events'}.
        </p>
      </div>

      {/* Summary cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-indigo-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Total Events</p>
            <CalendarDays className="text-indigo-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">{events.length}</p>
          <p className="mt-1 text-xs text-slate-400">Events hosted by you</p>
        </div>

        <div className="rounded-xl border border-indigo-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Registrations</p>
            <Users className="text-sky-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">
            {analytics.attendanceDataAvailable ? analytics.totalRegistrations : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {analytics.attendanceDataAvailable
              ? `${analytics.totalPending} pending · ${analytics.totalDeclined} declined`
              : 'Registration data unavailable'}
          </p>
        </div>

        <div className="rounded-xl border border-indigo-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Total Check-ins</p>
            <CheckCircle2 className="text-emerald-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">
            {analytics.attendanceDataAvailable ? analytics.totalCheckIns : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {analytics.attendanceDataAvailable
              ? `${analytics.totalAccepted} accepted attendees`
              : 'Check-in data unavailable'}
          </p>
        </div>

        <div className="rounded-xl border border-indigo-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Attendance Rate</p>
            <TrendingUp className="text-violet-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">
            {analytics.attendanceDataAvailable ? `${analytics.attendanceRate}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-400">Check-ins divided by accepted attendees</p>
        </div>
      </section>

      {/* Attendance Analytics */}
      <section className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-6">
          <div className="flex items-center gap-2">
            <Users className="text-indigo-600" size={21} />
            <h2 className="text-lg font-bold text-slate-900">Attendance Overview</h2>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Compare registrations and actual check-ins across your events.
          </p>
        </div>

        {!analytics.attendanceDataAvailable ? (
          <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">
            Attendance data is not available for these events yet.
          </p>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap gap-4 text-xs font-medium text-slate-600">
              <span className="flex items-center gap-2">
                <span className="size-3 rounded-sm bg-indigo-500" />
                Registrations
              </span>
              <span className="flex items-center gap-2">
                <span className="size-3 rounded-sm bg-emerald-500" />
                Check-ins
              </span>
            </div>

            {analytics.attendanceEvents.length > 0 ? (
              <div className="space-y-5">
                {analytics.attendanceEvents.map((metric) => (
                  <div key={metric.event.id}>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {metric.event.title}
                      </p>
                      <p className="shrink-0 text-xs text-slate-500">
                        {getPercentage(metric.checkInCount, metric.acceptedCount)}% attendance
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center gap-3">
                        <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-indigo-500"
                            style={{
                              width: `${(metric.registrationCount / maxAttendance) * 100}%`,
                            }}
                          />
                        </div>
                        <span className="w-10 text-right text-xs tabular-nums text-slate-600">
                          {metric.registrationCount}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{
                              width: `${(metric.checkInCount / maxAttendance) * 100}%`,
                            }}
                          />
                        </div>
                        <span className="w-10 text-right text-xs tabular-nums text-slate-600">
                          {metric.checkInCount}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">
                No attendee records are available yet.
              </p>
            )}
          </>
        )}
      </section>

      {/* Financial Analytics */}
      <section className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-6">
          <div className="flex items-center gap-2">
            <CircleDollarSign className="text-emerald-600" size={21} />
            <h2 className="text-lg font-bold text-slate-900">Financial Overview</h2>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Revenue estimates, recorded revenue, and event costs across your events.
          </p>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl bg-emerald-50 p-4">
            <p className="text-sm font-medium text-emerald-800">Expected Revenue</p>
            <p className="mt-2 text-2xl font-extrabold text-emerald-900">
              {formatCurrency(analytics.expectedRevenue)}
            </p>
            <p className="mt-1 text-xs text-emerald-700">Accepted attendees × admission fee</p>
          </div>

          <div className="rounded-xl bg-indigo-50 p-4">
            <p className="text-sm font-medium text-indigo-800">Maximum Revenue</p>
            <p className="mt-2 text-2xl font-extrabold text-indigo-900">
              {analytics.eventsWithCapacity > 0 ? formatCurrency(analytics.maximumRevenue) : '—'}
            </p>
            <p className="mt-1 text-xs text-indigo-700">
              {analytics.eventsWithCapacity} events with a set capacity
            </p>
          </div>

          <div className="rounded-xl bg-sky-50 p-4">
            <p className="text-sm font-medium text-sky-800">Actual Revenue</p>
            <p className="mt-2 text-2xl font-extrabold text-sky-900">
              {analytics.actualRevenueEventCount > 0
                ? formatCurrency(analytics.totalActualRevenue)
                : '—'}
            </p>
            <p className="mt-1 text-xs text-sky-700">
              Recorded for {analytics.actualRevenueEventCount} events
            </p>
          </div>

          <div className="rounded-xl bg-amber-50 p-4">
            <p className="text-sm font-medium text-amber-800">Total Event Costs</p>
            <p className="mt-2 text-2xl font-extrabold text-amber-900">
              {analytics.costEventCount > 0 ? formatCurrency(analytics.totalCosts) : '—'}
            </p>
            <p className="mt-1 text-xs text-amber-700">
              Recorded for {analytics.costEventCount} events
            </p>
          </div>
        </div>

        <div className="mb-6 rounded-xl border border-slate-100 bg-slate-50 p-4">
          <p className="text-sm font-semibold text-slate-700">Recorded Profit / Loss</p>
          <p
            className={`mt-2 text-2xl font-extrabold ${
              analytics.actualProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {analytics.actualRevenueEventCount > 0 || analytics.costEventCount > 0
              ? formatCurrency(analytics.actualProfit)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Actual revenue minus recorded event costs.</p>
        </div>

        {analytics.financialEvents.length > 0 ? (
          <>
            <div className="mb-4 flex flex-wrap gap-4 text-xs font-medium text-slate-600">
              <span className="flex items-center gap-2">
                <span className="size-3 rounded-sm bg-indigo-500" />
                Expected revenue
              </span>
              <span className="flex items-center gap-2">
                <span className="size-3 rounded-sm bg-emerald-500" />
                Actual revenue
              </span>
              <span className="flex items-center gap-2">
                <span className="size-3 rounded-sm bg-amber-500" />
                Costs
              </span>
            </div>

            <div className="space-y-5">
              {analytics.financialEvents.map((metric) => (
                <div key={metric.event.id}>
                  <p className="mb-2 truncate text-sm font-semibold text-slate-800">
                    {metric.event.title}
                  </p>

                  <div className="space-y-2">
                    {[
                      {
                        label: 'Expected',
                        value: metric.expectedRevenue,
                        color: 'bg-indigo-500',
                      },
                      {
                        label: 'Actual',
                        value: metric.actualRevenue,
                        color: 'bg-emerald-500',
                      },
                      {
                        label: 'Costs',
                        value: metric.cost,
                        color: 'bg-amber-500',
                      },
                    ].map((bar) => (
                      <div key={bar.label} className="flex items-center gap-3">
                        <span className="w-16 text-xs text-slate-500">{bar.label}</span>
                        <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${bar.color}`}
                            style={{
                              width: `${((bar.value ?? 0) / maxFinancial) * 100}%`,
                            }}
                          />
                        </div>
                        <span className="w-24 text-right text-xs tabular-nums text-slate-600">
                          {bar.value === null || bar.value === undefined
                            ? '—'
                            : formatCurrency(bar.value)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">
            Financial comparisons will appear when events have revenue or cost data.
          </p>
        )}
      </section>

      {/* Promotional Source Analytics */}
      <section className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-6">
          <div className="flex items-center gap-2">
            <Megaphone className="text-violet-600" size={21} />
            <h2 className="text-lg font-bold text-slate-900">Promotional Source Performance</h2>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            See which promotional channels generate registrations and attendance.
          </p>
        </div>

        {!analytics.promotionalDataAvailable ? (
          <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">
            Promotional source data is not available for these events yet.
          </p>
        ) : analytics.totalSourceRegistrations > 0 ? (
          <>
            <div className="mb-7 grid grid-cols-1 items-center gap-6 md:grid-cols-2">
              {/* Donut chart */}
              <div className="flex flex-col items-center">
                <div
                  className="relative size-52 rounded-full"
                  style={{ background: donutBackground }}
                  role="img"
                  aria-label="Promotional source registration distribution"
                >
                  <div className="absolute inset-9 flex flex-col items-center justify-center rounded-full bg-white">
                    <span className="text-3xl font-extrabold text-slate-900">
                      {analytics.totalSourceRegistrations}
                    </span>
                    <span className="text-xs text-slate-500">Registrations</span>
                  </div>
                </div>
                <p className="mt-3 text-xs text-slate-400">Registration distribution by source</p>
              </div>

              {/* Donut legend */}
              <div className="space-y-4">
                {analytics.sourceTotals.map((source) => (
                  <div key={source.source} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="size-3 shrink-0 rounded-sm"
                        style={{ backgroundColor: source.color }}
                      />
                      <span className="text-sm text-slate-700">{source.source}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold tabular-nums text-slate-900">
                        {source.registrations}
                      </span>
                      <span className="ml-2 text-xs text-slate-500">
                        {getPercentage(source.registrations, analytics.totalSourceRegistrations)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Source attendance comparison */}
            <h3 className="mb-4 font-semibold text-slate-800">
              Registrations vs. Check-ins by Source
            </h3>

            <div className="space-y-5">
              {analytics.sourceTotals.map((source) => (
                <div key={source.source}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">{source.source}</p>
                    <p className="text-sm font-bold text-slate-900">
                      {source.attendanceRate}% attendance
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <span className="w-24 text-xs text-slate-500">Registrations</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${
                              (source.registrations /
                                Math.max(analytics.totalSourceRegistrations, 1)) *
                              100
                            }%`,
                            backgroundColor: source.color,
                          }}
                        />
                      </div>
                      <span className="w-8 text-right text-xs tabular-nums text-slate-600">
                        {source.registrations}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="w-24 text-xs text-slate-500">Check-ins</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{
                            width: `${
                              (source.checkIns / Math.max(analytics.totalSourceRegistrations, 1)) *
                              100
                            }%`,
                          }}
                        />
                      </div>
                      <span className="w-8 text-right text-xs tabular-nums text-slate-600">
                        {source.checkIns}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">
            No promotional source information has been recorded yet.
          </p>
        )}
      </section>

      {/* Event-by-event performance */}
      <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <BarChart3 className="text-indigo-600" size={21} />
            <h2 className="text-lg font-bold text-slate-900">Event Performance</h2>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            A side-by-side summary of your individual events.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-4 font-semibold">Event</th>
                <th className="px-5 py-4 font-semibold">Registrations</th>
                <th className="px-5 py-4 font-semibold">Check-ins</th>
                <th className="px-5 py-4 font-semibold">Attendance</th>
                <th className="px-5 py-4 font-semibold">Expected Revenue</th>
                <th className="px-5 py-4 font-semibold">Max Revenue</th>
                <th className="px-5 py-4 font-semibold">Actual Revenue</th>
                <th className="px-5 py-4 font-semibold">Cost</th>
                <th className="px-5 py-4 font-semibold">Profit / Loss</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analytics.eventMetrics.map((metric) => {
                const actualRevenue = metric.actualRevenue
                const cost = metric.cost

                // Only calculate profit/loss when at least one value is recorded.
                const hasFinancialData = actualRevenue != null || cost != null

                const profitLoss = (actualRevenue ?? 0) - (cost ?? 0)

                return (
                  <tr key={metric.event.id} className="hover:bg-slate-50">
                    {/* Event */}
                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-800">{metric.event.title}</p>
                      <p className="mt-1 text-xs text-slate-400">{metric.event.status}</p>
                    </td>

                    {/* Registrations */}
                    <td className="px-5 py-4 tabular-nums text-slate-700">
                      {analytics.attendanceDataAvailable ? metric.registrationCount : '—'}
                    </td>

                    {/* Check-ins */}
                    <td className="px-5 py-4 tabular-nums text-slate-700">
                      {analytics.attendanceDataAvailable ? metric.checkInCount : '—'}
                    </td>

                    {/* Attendance */}
                    <td className="px-5 py-4">
                      {analytics.attendanceDataAvailable ? (
                        <span className="font-semibold text-emerald-700">
                          {getPercentage(metric.checkInCount, metric.acceptedCount)}%
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>

                    {/* Expected Revenue */}
                    <td className="px-5 py-4 font-semibold tabular-nums text-slate-800">
                      {formatCurrency(metric.expectedRevenue)}
                    </td>

                    {/* Maximum Revenue */}
                    <td className="px-5 py-4 tabular-nums text-slate-700">
                      {metric.maximumRevenue !== null ? formatCurrency(metric.maximumRevenue) : '—'}
                    </td>

                    {/* Actual Revenue */}
                    <td className="px-5 py-4 tabular-nums text-slate-700">
                      {actualRevenue != null ? formatCurrency(actualRevenue) : '—'}
                    </td>

                    {/* Cost */}
                    <td className="px-5 py-4 tabular-nums text-slate-700">
                      {cost != null ? formatCurrency(cost) : '—'}
                    </td>

                    {/* Profit / Loss */}
                    <td className="px-5 py-4">
                      {hasFinancialData ? (
                        <span
                          className={`font-bold tabular-nums ${
                            profitLoss >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {formatCurrency(profitLoss)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
