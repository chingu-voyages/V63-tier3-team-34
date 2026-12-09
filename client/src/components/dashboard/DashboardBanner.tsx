import type { ReactNode } from 'react'

/**
 * The banner at the top of the dashboard. `children` sit above the title: the button that opens
 * the navigation on a small screen, or the way back home for a guest who has no navigation.
 */
export default function DashboardBanner({
  subtitle,
  children,
}: {
  subtitle: string
  children?: ReactNode
}) {
  return (
    <section className="relative mb-6 flex min-h-48 flex-col justify-center overflow-hidden rounded-2xl bg-slate-900 p-6 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between sm:p-8">
      <img
        src="https://images.unsplash.com/photo-1511795409834-ef04bbd61622?w=1600"
        alt=""
        className="absolute inset-0 h-full w-full object-cover opacity-50"
      />

      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-indigo-950/60 to-transparent" />

      <div className="relative z-10">
        {children}

        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Events Dashboard</h1>

        <p className="mt-2 text-sm text-indigo-100 sm:text-base">{subtitle}</p>
      </div>
    </section>
  )
}
