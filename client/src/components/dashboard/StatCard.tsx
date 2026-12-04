import { Skeleton } from '@/components/ui/skeleton'

interface StatCardProps {
  title: string
  /** Left out when the number is not known, which shows a dash. */
  value?: number
  /** Shows a placeholder in place of the number while it is being loaded. */
  loading?: boolean
  icon: React.ReactNode
  color: string
  iconColor: string
  onClick: () => void
  isActive: boolean
}

export default function StatCard({
  title,
  value,
  loading = false,
  icon,
  color,
  iconColor,
  onClick,
  isActive,
}: StatCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isActive}
      className={`flex w-full items-center gap-3 rounded-xl border p-4 text-left transition duration-200 hover:-translate-y-1 hover:shadow-md ${
        isActive
          ? 'border-indigo-500 bg-indigo-50 shadow-md ring-2 ring-indigo-200'
          : 'border-indigo-100 bg-white shadow-sm'
      }`}
    >
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${color} ${iconColor}`}
      >
        {icon}
      </div>

      <div>
        {loading ? (
          // As tall as the number it stands in for, so the card does not jump when it arrives.
          // Darker than the default skeleton, which disappears on the tinted active card.
          <div className="flex h-8 items-center">
            <Skeleton className="h-6 w-8 bg-indigo-200/70" />
          </div>
        ) : (
          <p className="text-2xl font-bold text-slate-900">{value ?? '–'}</p>
        )}

        <p className="text-xs font-medium text-slate-500">{title}</p>
      </div>
    </button>
  )
}
