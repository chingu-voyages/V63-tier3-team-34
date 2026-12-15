import { useEffect, useState } from 'react'
import { AlertCircle, Loader2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { generateEventInsights, type EventInsights as EventInsightsData } from '../../lib/events'

interface EventInsightsProps {
  eventId: string
}

export default function EventInsights({ eventId }: EventInsightsProps) {
  const [aiInsights, setAiInsights] = useState<EventInsightsData | null>(null)
  const [aiInsightsLoading, setAiInsightsLoading] = useState(false)
  const [aiInsightsError, setAiInsightsError] = useState('')

  // Clear the previous event's insights when switching events.
  useEffect(() => {
    setAiInsights(null)
    setAiInsightsError('')
    setAiInsightsLoading(false)
  }, [eventId])

  // Request AI-generated insights from the backend.
  const handleGenerateInsights = async () => {
    setAiInsightsLoading(true)
    setAiInsightsError('')

    try {
      const result = await generateEventInsights(eventId)
      setAiInsights(result)
    } catch (error) {
      setAiInsightsError(
        error instanceof Error ? error.message : 'Unable to generate insights. Please try again.',
      )
    } finally {
      setAiInsightsLoading(false)
    }
  }

  return (
    <section className="p-6 sm:p-8">
      {/* AI Event Insights */}
      <section className="bg-white p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
                <Sparkles size={20} />
              </div>

              <h2 className="text-lg font-bold text-slate-900">AI Event Insights</h2>
            </div>

            <p className="mt-2 text-sm leading-6 text-slate-500">
              Get AI-powered observations and recommendations based on your event's registration,
              attendance, financial, and promotional data.
            </p>
          </div>

          <Button
            onClick={handleGenerateInsights}
            disabled={aiInsightsLoading}
            className="shrink-0"
          >
            {aiInsightsLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Analyzing...
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" />
                {aiInsights ? 'Regenerate Insights' : 'Generate AI Insights'}
              </>
            )}
          </Button>
        </div>

        {/* Error Message */}
        {aiInsightsError && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <p>{aiInsightsError}</p>
          </div>
        )}

        {/* Loading Message */}
        {aiInsightsLoading && (
          <div
            role="status"
            className="mt-6 rounded-xl border border-indigo-100 bg-indigo-50/50 p-8 text-center"
          >
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-600" />

            <p className="mt-3 font-semibold text-slate-800">Analyzing your event...</p>

            <p className="mt-1 text-sm text-slate-500">
              Gemini is reviewing your event data and preparing recommendations.
            </p>
          </div>
        )}

        {/* AI Results */}
        {!aiInsightsLoading && aiInsights && (
          <div className="mt-6 space-y-6">
            {/* Overall Summary */}
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-5">
              <div className="mb-2 flex items-center gap-2 text-indigo-700">
                <Sparkles size={18} />
                <h3 className="font-bold">Overall Summary</h3>
              </div>

              <p className="text-sm leading-7 text-slate-700">{aiInsights.summary}</p>
            </div>

            {/* Individual Insights */}
            <div>
              <h3 className="mb-4 font-bold text-slate-900">Recommendations</h3>

              {aiInsights.insights.length > 0 ? (
                <div className="space-y-4">
                  {aiInsights.insights.map((insight, index) => {
                    const priorityStyles = {
                      high: 'bg-red-100 text-red-700',
                      medium: 'bg-amber-100 text-amber-700',
                      low: 'bg-green-100 text-green-700',
                    }

                    return (
                      <article
                        key={`${insight.title}-${index}`}
                        className="rounded-xl border border-slate-200 p-5"
                      >
                        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                          <h4 className="font-bold text-slate-900">{insight.title}</h4>

                          <span
                            className={`w-fit rounded-full px-3 py-1 text-xs font-bold capitalize ${
                              priorityStyles[insight.priority]
                            }`}
                          >
                            {insight.priority} priority
                          </span>
                        </div>

                        <div className="mt-4 space-y-3">
                          <div>
                            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                              Observation
                            </p>

                            <p className="mt-1 text-sm leading-6 text-slate-600">
                              {insight.observation}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs font-bold uppercase tracking-wide text-indigo-600">
                              Recommendation
                            </p>

                            <p className="mt-1 text-sm leading-6 text-slate-700">
                              {insight.recommendation}
                            </p>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              ) : (
                <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">
                  Gemini did not return any recommendations. Try generating insights again.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Initial Empty State */}
        {!aiInsights && !aiInsightsLoading && !aiInsightsError && (
          <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
            <Sparkles className="mx-auto h-8 w-8 text-indigo-400" />

            <p className="mt-3 font-semibold text-slate-700">
              Discover opportunities for your event
            </p>

            <p className="mt-1 text-sm text-slate-500">
              Generate insights to identify trends, potential issues, and opportunities to improve
              your event.
            </p>
          </div>
        )}
      </section>
    </section>
  )
}
