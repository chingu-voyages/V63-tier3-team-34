import React, { useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  Clock,
  MapPin,
  ImagePlus,
  ChevronDown,
  // ArrowLeft,
  Users,
  Settings,
  X,
  Search,
  UserPlus,
  // Upload,
} from 'lucide-react'

import { ApiError, EVENT_IMAGE_TYPES, eventImageProblem, uploadEventImage } from '@/lib/events'
import EmailTemplateSelect from './EmailTemplateSelect'
import InviteGuestDialog, { type GuestDetails } from './InviteGuestDialog'
import { loadDraftImage, type EventDraft } from './eventDraft'
import { endOf, moveEndWithStart, todayForInput } from './eventForm'

export interface EventData {
  id?: string
  title: string
  description: string
  /** When the event starts, as the date and time inputs hold them: `2026-12-05` and `19:00`. */
  date: string
  time: string
  /**
   * When it ends, in the same formats. Both `''` (or left out) for an event without an end
   * time; an end time without an end date is on the day the event starts.
   */
  endDate?: string
  endTime?: string
  location: string
  eventType: string
  /** The URL of the event's picture, as the API stores it. `''` when it has none. */
  image?: string
  /** `null` when left empty. */
  maxGuests?: number | null
  admissionPrice?: number | null
  actualRevenue?: number | null
  cost?: number | null
  isPublic?: boolean
  rsvpEnabled?: boolean
  coordinates?: {
    lat: number
    lon: number
  }
  /**
   * The guests to invite once the event is saved. Only a new event has them: the guests of
   * an event that exists are invited from its page.
   */
  invitedGuests?: InvitedGuest[]
  /** Which of the host's email templates those guests get; null for the standard email. */
  invitationTemplateId?: string | null
}

interface CreateEditEventProps {
  initialEvent?: EventData
  /**
   * A new event that was filled in before, by a visitor who then had to sign in (`eventDraft.ts`).
   * The form opens on its last step with everything in place, ready to be saved.
   */
  draft?: EventDraft
  /**
   * The visitor is not signed in ("Try Demo"). Uploading needs an account, so the picture that
   * was picked is not uploaded: it is handed to `onSave` as a file.
   */
  signedOut?: boolean
  /** The email of the signed-in host, who cannot be put on their own guest list. */
  hostEmail?: string
  /**
   * Saves the event. While the promise is pending the form shows that it is saving; when it
   * rejects, the form stays open and shows why (the messages of an `ApiError`).
   *
   * `image` is a picked picture that was not uploaded, which only happens with `signedOut`.
   */
  onSave: (event: EventData, image: File | null) => Promise<void>
  onCancel: () => void
}

interface CitySuggestion {
  name?: string
  street?: string
  housenumber?: string
  city?: string
  state?: string
  postcode?: string
  country?: string
  formatted: string
  lat: number
  lon: number
  result_type?: string
}

interface GeoapifyResponse {
  results: CitySuggestion[]
}

/** A guest on the list of a new event: only the email is required, the rest may be `''`. */
export type InvitedGuest = GuestDetails

/** As many as the server takes in one request, which is how the guests of a new event go out. */
const MAX_INVITED_GUESTS = 100

type Tab = 'details' | 'guests' | 'settings'
/** The steps of the form, in the order they are walked through. */
const tabOrder: Tab[] = ['details', 'guests', 'settings']

const defaultEvent: EventData = {
  title: '',
  description: '',
  date: '',
  time: '',
  endDate: '',
  endTime: '',
  location: '',
  eventType: 'Team Building',
  image: '',
}

export default function CreateEvent({
  initialEvent,
  draft,
  signedOut = false,
  hostEmail,
  onSave,
  onCancel,
}: CreateEditEventProps) {
  // What the form starts with: the event being edited, or the new one that was filled in before.
  const initial = initialEvent ?? draft?.event
  // A draft was walked through to the last step already, so that is where it opens.
  const [activeTab, setActiveTab] = useState<Tab>(draft ? 'settings' : 'details')
  const [event, setEvent] = useState<EventData>(initial || defaultEvent)

  // Number inputs hold text; '' is an empty field.
  const [maxGuests, setMaxGuests] = useState(
    initial?.maxGuests != null ? String(initial.maxGuests) : '',
  )
  const [admissionPrice, setAdmissionPrice] = useState(
    initial?.admissionPrice != null ? String(initial.admissionPrice) : '',
  )
  const [isPublic, setIsPublic] = useState(initial?.isPublic ?? true)
  const [rsvpEnabled, setRsvpEnabled] = useState(initial?.rsvpEnabled ?? true)
  const [saving, setSaving] = useState(false)
  const [saveErrors, setSaveErrors] = useState<string[]>([])
  // What has to be put right in the form before it can go on or be saved.
  const [formProblem, setFormProblem] = useState('')
  // A picture the user picked that is not on the server yet: it is uploaded when the form is
  // saved, so a form that is cancelled leaves no file behind.
  const [imageFile, setImageFile] = useState<File | null>(null)
  // What shows the picked file in the form: an object URL, which only works in this tab.
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  // Why the file the user picked was not taken.
  const [imageError, setImageError] = useState('')
  // Whether the picture could be shown; one that does not load falls back to the icon.
  const [imageBroken, setImageBroken] = useState(false)
  // The picture of a draft that the browser did not keep, and that has to be picked again.
  const [draftImageLost, setDraftImageLost] = useState(draft?.image === 'lost')
  const [citySuggestions, setCitySuggestions] = useState<CitySuggestion[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [locationSelected, setLocationSelected] = useState(Boolean(initial?.location))
  const [locationError, setLocationError] = useState('')
  const [invitationTemplateId, setInvitationTemplateId] = useState<string | null>(null)
  const [invitedGuests, setInvitedGuests] = useState<InvitedGuest[]>(() =>
    // A draft is read back from the browser's storage, where one of an older version of this
    // form may still be waiting: its guests had no phone number.
    (initial?.invitedGuests ?? []).map((guest) => ({
      firstName: guest.firstName ?? '',
      lastName: guest.lastName ?? '',
      email: guest.email,
      phone: guest.phone ?? '',
    })),
  )
  const [inviteOpen, setInviteOpen] = useState(false)
  const [invitedSearch, setInvitedSearch] = useState('')

  const [selectedCoordinates, setSelectedCoordinates] = useState<{
    lat: number
    lon: number
  } | null>(draft?.event.coordinates ?? null)

  const formRef = useRef<HTMLFormElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)

  const isEditing = Boolean(initialEvent)

  // The earliest day the date picker offers. An event cannot be put in the past; one that is
  // being edited and started before today keeps the day it has.
  const today = todayForInput()
  const earliestStartDate =
    initialEvent?.date && initialEvent.date < today ? initialEvent.date : today

  useEffect(() => {
    const query = event.location.trim()

    // Don't search until the user types at least 3 characters.
    if (query.length < 3 || locationSelected) {
      setCitySuggestions([])
      setIsSearching(false)
      return
    }

    const controller = new AbortController()

    // Debounce requests to avoid calling the API on every keystroke.
    const timeoutId = setTimeout(async () => {
      setIsSearching(true)
      setLocationError('')

      try {
        const apiKey = import.meta.env.VITE_GEOAPIFY_API_KEY

        if (!apiKey) {
          throw new Error('Missing Geoapify API key.')
        }

        const params = new URLSearchParams({
          text: query,
          format: 'json',
          limit: '6',
          apiKey,
        })

        const response = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${params}`, {
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error('Unable to retrieve city suggestions.')
        }

        const data: GeoapifyResponse = await response.json()

        setCitySuggestions(data.results || [])
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          return
        }

        console.error('Location autocomplete error:', error)
        setCitySuggestions([])
        setLocationError('Unable to load suggestions. Please try again.')
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false)
        }
      }
    }, 350)

    return () => {
      clearTimeout(timeoutId)
      controller.abort()
    }
  }, [event.location, locationSelected])

  // An object URL keeps its file in memory until it is released: do that when the preview is
  // replaced or removed, and when the form closes.
  useEffect(() => {
    if (!imagePreview) return
    return () => URL.revokeObjectURL(imagePreview)
  }, [imagePreview])

  // The picture of a draft is stored apart from its other values and arrives a moment later.
  useEffect(() => {
    if (draft?.image !== 'kept') return
    let cancelled = false
    void loadDraftImage().then((file) => {
      if (cancelled) return
      if (!file) {
        setDraftImageLost(true)
        return
      }
      setImageFile(file)
      setImagePreview(URL.createObjectURL(file))
    })
    return () => {
      cancelled = true
    }
  }, [draft])

  const updateField = (field: keyof EventData, value: string) => {
    setFormProblem('')
    setEvent((prev) => {
      const next = { ...prev, [field]: value }
      // Moving the start moves an end that is set along with it.
      return field === 'date' || field === 'time' ? moveEndWithStart(prev, next) : next
    })
  }

  const chooseImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Emptied so that picking the same file again, after removing it, is still a change.
    e.target.value = ''
    if (!file) return

    const problem = eventImageProblem(file)
    if (problem) {
      setImageError(problem)
      return
    }
    setImageError('')
    setImageBroken(false)
    setDraftImageLost(false)
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
  }

  const removeImage = () => {
    setImageFile(null)
    setImagePreview(null)
    setImageError('')
    setImageBroken(false)
    updateField('image', '')
  }

  /**
   * What is wrong with what one step of the form holds, or null when nothing is. Asked before
   * leaving a step for a later one and again before saving: by then the fields of the other
   * steps are not on the page, so the browser's own checks do not see them.
   *
   * Only the title and the start are required, as on the server. Location, capacity and price
   * can be left empty: an empty capacity is an event without a limit.
   */
  const problemOn = (tab: Tab): string | null => {
    if (tab === 'details') {
      if (!event.title.trim()) return 'Enter a title for the event.'
      if (!event.date || !event.time) return 'Choose the date and time the event starts.'
      const start = new Date(`${event.date}T${event.time}`)
      // An event that has started can still be edited, as long as its start is left alone.
      const startKept =
        isEditing && event.date === initialEvent?.date && event.time === initialEvent?.time
      if (!startKept && start < new Date()) {
        return 'The event cannot start in the past. Choose a later date or time.'
      }
      if (event.endDate && !event.endTime) {
        return 'Choose the time the event ends, or clear its end date.'
      }
      const end = endOf(event)
      if (end && end <= start) return 'The event has to end after it starts.'
    }
    if (tab === 'guests') {
      if (maxGuests !== '' && !(Number.isInteger(Number(maxGuests)) && Number(maxGuests) >= 1)) {
        return 'The guest capacity has to be a whole number of 1 or more. Leave it empty for no limit.'
      }
      if (admissionPrice !== '' && !/^\d+(\.\d{1,2})?$/.test(admissionPrice.trim())) {
        return 'The admission price has to be 0 or more, with at most two decimals. Leave it empty for a free event.'
      }
    }
    return null
  }

  /** The first problem on the steps before `target`, shown on the step it is on. True when there is none. */
  const stepsAreFine = (steps: Tab[]): boolean => {
    for (const tab of steps) {
      const problem = problemOn(tab)
      if (problem) {
        setActiveTab(tab)
        setFormProblem(problem)
        return false
      }
    }
    setFormProblem('')
    return true
  }

  /**
   * Opens a step of the form, from the tabs at the top as much as from Continue and Previous.
   * Going back is always possible; going on needs the steps before the target to be in order.
   */
  const goToTab = (target: Tab) => {
    const to = tabOrder.indexOf(target)
    if (to > tabOrder.indexOf(activeTab)) {
      // The browser's own checks, on the fields of the step on screen.
      if (!formRef.current?.reportValidity()) return
      if (!stepsAreFine(tabOrder.slice(0, to))) return
    }
    setFormProblem('')
    setActiveTab(target)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (!stepsAreFine(tabOrder)) return

    setSaving(true)
    setSaveErrors([])
    try {
      let image = event.image ?? ''
      if (imageFile && !signedOut) {
        image = await uploadEventImage(imageFile)
        // Remembered, so that saving again after an error does not upload the file twice.
        updateField('image', image)
        setImageFile(null)
      }

      await onSave(
        {
          ...event,
          ...(!draft || event.cost !== undefined ? { cost: event.cost ?? null } : {}),
          ...(!draft || event.actualRevenue !== undefined
            ? { actualRevenue: event.actualRevenue ?? null }
            : {}),
          image,
          maxGuests: maxGuests === '' ? null : Number(maxGuests),
          admissionPrice: admissionPrice === '' ? null : Number(admissionPrice),
          isPublic,
          rsvpEnabled,
          // The guests of an event that exists are not this form's business.
          ...(isEditing ? {} : { invitedGuests }),
          ...(!isEditing && invitationTemplateId ? { invitationTemplateId } : {}),
          coordinates: selectedCoordinates ?? undefined,
        },
        signedOut ? imageFile : null,
      )
    } catch (error) {
      setSaveErrors(
        error instanceof ApiError
          ? error.messages
          : ['Could not save the event. Check your connection and try again.'],
      )
    } finally {
      setSaving(false)
    }
  }

  // The file that was just picked, or else the picture the event already has.
  const shownImage = imagePreview ?? event.image

  const tabs = [
    { id: 'details' as Tab, label: 'Event Details', icon: CalendarDays },
    { id: 'guests' as Tab, label: 'Guests & Invitations', icon: Users },
    { id: 'settings' as Tab, label: 'Settings', icon: Settings },
  ]

  const inputClass =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'

  const labelClass = 'mb-1.5 block text-xs font-semibold text-slate-800'

  // Filter the invited guests list
  const filteredInvitedGuests = invitedGuests.filter((guest) => {
    const search = invitedSearch.toLowerCase().trim()

    const fullName = `${guest.firstName} ${guest.lastName}`.toLowerCase()

    return fullName.includes(search) || guest.email.toLowerCase().includes(search)
  })

  // Add the guest from the dialog to the list. Returns why not, when that is the case.
  const addGuest = (guest: InvitedGuest): string | void => {
    if (hostEmail && guest.email === hostEmail.toLowerCase()) {
      return 'That is your own email address. You are hosting this event, so you cannot invite yourself.'
    }
    if (invitedGuests.some((invited) => invited.email === guest.email)) {
      return `${guest.email} is already on the list.`
    }
    if (invitedGuests.length >= MAX_INVITED_GUESTS) {
      return `You can invite ${MAX_INVITED_GUESTS} guests with a new event. Invite the others from the event's page once it is saved.`
    }
    setInvitedGuests((prev) => [...prev, guest])
  }

  // Remove a guest
  const removeGuest = (email: string) => {
    setInvitedGuests((prev) => prev.filter((guest) => guest.email !== email))
  }

  const nameOf = (guest: InvitedGuest) => `${guest.firstName} ${guest.lastName}`.trim()

  return (
    <div className="w-full  flex items-center justify-center">
      <div className="w-[680px] min-h-[720px] rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-200/50">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <CalendarDays size={22} />
            </div>

            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              {isEditing ? 'Edit Event' : 'Create Event'}
            </h2>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-7 border-b border-slate-100 px-6">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => goToTab(tab.id)}
              className={`relative flex items-center gap-2 py-4 text-xs font-semibold transition ${
                activeTab === tab.id ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}

              {activeTab === tab.id && (
                <span className="absolute bottom-0 left-0 h-0.5 w-full rounded-full bg-indigo-600" />
              )}
            </button>
          ))}
        </div>

        {/* A form that was filled in before signing in */}
        {draft && (
          <div
            role="status"
            className="mx-6 mt-4 rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3 text-xs text-indigo-900"
          >
            <p className="font-semibold">Your event is right where you left it.</p>

            <p className="mt-1">
              Check it over, then press Save Event.
              {draftImageLost &&
                ' Its picture could not be kept: choose it again under Event Details.'}
            </p>
          </div>
        )}

        <form ref={formRef} onSubmit={handleSubmit}>
          {/* Event Details */}
          {activeTab === 'details' && (
            <div className="grid grid-cols-1 gap-5 p-6 sm:grid-cols-[1fr_180px]">
              <div className="space-y-4">
                {/* Event Title */}
                <div>
                  <label htmlFor="event-title" className={labelClass}>
                    Event Title <span className="text-red-500">*</span>
                  </label>

                  <input
                    id="event-title"
                    type="text"
                    required
                    maxLength={100}
                    placeholder="Enter event title"
                    value={event.title}
                    onChange={(e) => updateField('title', e.target.value)}
                    className={inputClass}
                  />
                </div>

                {/* Description */}
                <div>
                  <label className={labelClass}>Description</label>

                  <textarea
                    rows={3}
                    maxLength={500}
                    placeholder="Tell guests about your event..."
                    value={event.description}
                    onChange={(e) => updateField('description', e.target.value)}
                    className={`${inputClass} resize-none`}
                  />

                  <p className="mt-1 text-right text-[10px] text-slate-400">
                    {event.description.length}/500
                  </p>
                </div>

                {/* Date and Time */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="event-start-date" className={labelClass}>
                      Start Date <span className="text-red-500">*</span>
                    </label>

                    <div className="relative">
                      <CalendarDays
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                      />

                      <input
                        id="event-start-date"
                        type="date"
                        required
                        min={earliestStartDate}
                        value={event.date}
                        onChange={(e) => updateField('date', e.target.value)}
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="event-start-time" className={labelClass}>
                      Start Time <span className="text-red-500">*</span>
                    </label>

                    <div className="relative">
                      <Clock
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                      />

                      <input
                        id="event-start-time"
                        type="time"
                        required
                        value={event.time}
                        onChange={(e) => updateField('time', e.target.value)}
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </div>
                </div>

                {/* End Date and Time: optional */}
                <div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="event-end-date" className={labelClass}>
                        End Date <span className="font-normal text-slate-400">(optional)</span>
                      </label>

                      <div className="relative">
                        <CalendarDays
                          size={15}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                        />

                        <input
                          id="event-end-date"
                          type="date"
                          // Not before the event starts.
                          min={event.date || earliestStartDate}
                          value={event.endDate ?? ''}
                          onChange={(e) => updateField('endDate', e.target.value)}
                          className={`${inputClass} pl-9`}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="event-end-time" className={labelClass}>
                        End Time <span className="font-normal text-slate-400">(optional)</span>
                      </label>

                      <div className="relative">
                        <Clock
                          size={15}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                        />

                        <input
                          id="event-end-time"
                          type="time"
                          value={event.endTime ?? ''}
                          onChange={(e) => updateField('endTime', e.target.value)}
                          className={`${inputClass} pl-9`}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="mt-2 text-[10px] text-slate-400">
                    An end time alone is on the day the event starts. Without an end, the event
                    counts as ongoing for 24 hours.
                  </p>
                </div>

                {/* Location Autocomplete */}
                <div>
                  <label htmlFor="event-location" className={labelClass}>
                    Event Location <span className="font-normal text-slate-400">(optional)</span>
                  </label>

                  <div className="relative">
                    <MapPin size={15} className="absolute left-3 top-3.5 z-10 text-slate-500" />

                    <input
                      id="event-location"
                      type="text"
                      placeholder="Search for a city worldwide..."
                      value={event.location}
                      autoComplete="off"
                      onChange={(e) => {
                        updateField('location', e.target.value)
                        setLocationSelected(false)
                        setLocationError('')
                      }}
                      onFocus={() => {
                        if (event.location.trim().length >= 3) {
                          setLocationSelected(false)
                        }
                      }}
                      className={`${inputClass} pl-9`}
                    />

                    {/* Loading Indicator */}
                    {isSearching && (
                      <div className="absolute right-3 top-3">
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
                      </div>
                    )}

                    {/* City Suggestions */}
                    {citySuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                        {citySuggestions.map((city, index) => (
                          <button
                            key={`${city.lat}-${city.lon}-${index}`}
                            type="button"
                            onClick={() => {
                              updateField('location', city.formatted)
                              setSelectedCoordinates({
                                lat: city.lat,
                                lon: city.lon,
                              })
                              setLocationSelected(true)
                              setCitySuggestions([])
                            }}
                            className="flex w-full items-start gap-3 border-b border-slate-100 px-4 py-3 text-left transition last:border-0 hover:bg-indigo-50"
                          >
                            <MapPin size={17} className="mt-1 shrink-0 text-indigo-500" />

                            <div>
                              <p className="text-sm font-semibold text-slate-800">
                                {city.formatted}
                              </p>

                              <p className="mt-0.5 text-xs text-slate-500">
                                {[city.state, city.country].filter(Boolean).join(', ')}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Search Status */}
                  {isSearching && (
                    <p className="mt-2 text-xs text-slate-400">Searching worldwide...</p>
                  )}

                  {locationError && <p className="mt-2 text-xs text-red-500">{locationError}</p>}

                  {!isSearching &&
                    !locationError &&
                    event.location.trim().length >= 3 &&
                    !locationSelected &&
                    citySuggestions.length === 0 && (
                      <p className="mt-2 text-xs text-slate-400">
                        No matching cities found. You can still enter a location manually.
                      </p>
                    )}

                  <p className="mt-2 text-[10px] text-slate-400">
                    Start typing to find cities anywhere in the world.
                  </p>
                </div>

                {/* Event Type */}
                <div>
                  <label className={labelClass}>Event Type</label>

                  <div className="relative">
                    <span className="absolute left-3 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-purple-400" />

                    <select
                      value={event.eventType}
                      onChange={(e) => updateField('eventType', e.target.value)}
                      className={`${inputClass} appearance-none pl-9 pr-9`}
                    >
                      <option>Team Building</option>
                      <option>Social</option>
                      <option>Conference</option>
                      <option>Workshop</option>
                      <option>Networking</option>
                      <option>Product Launch</option>
                      <option>Other</option>
                    </select>

                    <ChevronDown
                      size={16}
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500"
                    />
                  </div>
                </div>
              </div>

              {/* Image: picked here, uploaded when the form is saved */}
              <div className="flex flex-col pt-1">
                <input
                  ref={imageInputRef}
                  id="event-image-file"
                  type="file"
                  accept={EVENT_IMAGE_TYPES.join(',')}
                  onChange={chooseImage}
                  aria-describedby="event-image-hint"
                  className="peer sr-only"
                />

                <label
                  htmlFor="event-image-file"
                  className="flex min-h-[190px] w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-indigo-200 bg-indigo-50/70 transition hover:border-indigo-400 hover:bg-indigo-50 peer-focus-visible:border-indigo-500 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-100"
                >
                  {shownImage && !imageBroken ? (
                    <img
                      src={shownImage}
                      alt="Event image preview"
                      onError={() => setImageBroken(true)}
                      className="h-full min-h-[190px] w-full object-cover"
                    />
                  ) : (
                    <>
                      <ImagePlus size={34} strokeWidth={1.5} className="mb-3 text-indigo-500" />

                      <span className="px-3 text-center text-xs font-semibold text-slate-700">
                        {shownImage ? 'This image cannot be shown' : 'Upload an event image'}
                      </span>

                      <span className="mt-1 px-3 text-center text-[10px] text-slate-500">
                        {shownImage ? 'Click to choose another' : 'Click to choose a file'}
                      </span>
                    </>
                  )}
                </label>

                {shownImage && (
                  <div className="mt-2 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      Change
                    </button>

                    <button
                      type="button"
                      onClick={removeImage}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      Remove
                    </button>
                  </div>
                )}

                {imageError && (
                  <p role="alert" className="mt-2 text-center text-xs text-red-500">
                    {imageError}
                  </p>
                )}

                <p id="event-image-hint" className="mt-2 text-center text-[10px] text-slate-400">
                  JPEG, PNG, WebP or AVIF, up to 5 MB.
                </p>
              </div>
            </div>
          )}

          {/* Guests Tab */}
          {activeTab === 'guests' && (
            <div className="min-h-[522px] max-h-[522px] space-y-5 p-6">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Guests & Invitations</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Invite guests by email. Each one gets a personal link to answer.
                </p>
              </div>

              {isEditing ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">
                    Guests are invited from the event&apos;s page
                  </p>
                  <p className="mt-1">
                    Open the event and use Invite guest in its Attendees section. The guest list,
                    with everyone&apos;s answer, is there too.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {/* Invite a Guest */}
                  <div className="space-y-3">
                    <label className={labelClass}>Invite Guests</label>

                    <button
                      type="button"
                      onClick={() => setInviteOpen(true)}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      <UserPlus size={17} />
                      Invite guest
                    </button>

                    <p className="text-[11px] leading-relaxed text-slate-500">
                      Add a guest&apos;s name, email and phone number.{' '}
                      {signedOut
                        ? 'The invitations are emailed once you have signed in and saved the event.'
                        : 'The invitations are emailed when you save the event.'}
                    </p>

                    {/* Which email they get. A visitor who is not signed in has no templates. */}
                    {!signedOut && (
                      <EmailTemplateSelect
                        value={invitationTemplateId}
                        onChange={setInvitationTemplateId}
                        className="pt-2"
                      />
                    )}
                  </div>

                  {/* Guests to Invite */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label className={labelClass}>Guests to Invite</label>

                      <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-600">
                        {invitedGuests.length} to invite
                      </span>
                    </div>

                    {/* Search the List */}
                    <div className="relative">
                      <Search
                        size={16}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />

                      <input
                        type="text"
                        value={invitedSearch}
                        onChange={(e) => setInvitedSearch(e.target.value)}
                        placeholder="Search invited guests..."
                        className={`${inputClass} pl-9`}
                      />
                    </div>

                    {/* Guest List */}
                    <div
                      className={`rounded-xl border border-slate-200 bg-slate-50 p-2 ${
                        invitedGuests.length > 3 ? 'max-h-64 overflow-y-auto' : ''
                      }`}
                    >
                      {filteredInvitedGuests.length > 0 ? (
                        <div className="space-y-1">
                          {filteredInvitedGuests.map((guest) => (
                            <div
                              key={guest.email}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2.5 shadow-sm"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-800">
                                  {nameOf(guest) || guest.email}
                                </p>

                                <p className="truncate text-[10px] text-slate-400">
                                  {guest.email}
                                  {guest.phone && ` · ${guest.phone}`}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => removeGuest(guest.email)}
                                aria-label={`Remove ${nameOf(guest) || guest.email}`}
                                className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-500"
                              >
                                <X size={15} />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex min-h-24 items-center justify-center px-3 text-center">
                          <p className="text-xs text-slate-400">
                            {invitedGuests.length === 0
                              ? 'No guests invited yet.'
                              : 'No invited guests match your search.'}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Guest Capacity and Admission Price */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="event-max-guests" className={labelClass}>
                    Maximum Guest Capacity{' '}
                    <span className="font-normal text-slate-400">(optional)</span>
                  </label>

                  <input
                    id="event-max-guests"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="e.g. 50"
                    value={maxGuests}
                    onChange={(e) => {
                      setFormProblem('')
                      setMaxGuests(e.target.value)
                    }}
                    className={inputClass}
                  />

                  <p className="mt-1 text-[10px] text-slate-400">Leave empty for no limit.</p>
                </div>

                <div>
                  <label htmlFor="event-admission-price" className={labelClass}>
                    Admission Price <span className="font-normal text-slate-400">(optional)</span>
                  </label>

                  <input
                    id="event-admission-price"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0 for free events"
                    value={admissionPrice}
                    onChange={(e) => {
                      setFormProblem('')
                      setAdmissionPrice(e.target.value)
                    }}
                    className={inputClass}
                  />

                  <p className="mt-1 text-[10px] text-slate-400">
                    Leave empty or 0 for a free event.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Settings Tab */}
          {activeTab === 'settings' && (
            <div className="h-[522px] space-y-5 p-6">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Event Settings</h3>
                <p className="mt-1 text-xs text-slate-500">Configure your event preferences.</p>
              </div>

              <label className="flex items-center justify-between rounded-lg border border-slate-200 p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-800">Public Event</p>
                  <p className="text-xs text-slate-500">Allow anyone to discover this event.</p>
                </div>
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-lg border border-slate-200 p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-800">Guest Registration</p>
                  <p className="text-xs text-slate-500">Allow guests to RSVP.</p>
                </div>
                <input
                  type="checkbox"
                  checked={rsvpEnabled}
                  onChange={(e) => setRsvpEnabled(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>
            </div>
          )}

          {/* What saving sets off besides the event itself */}
          {activeTab === 'settings' && !isEditing && !signedOut && invitedGuests.length > 0 && (
            <p className="mx-6 mb-3 text-xs text-slate-500">
              Saving the event emails an invitation to{' '}
              {invitedGuests.length === 1 ? '1 guest' : `${invitedGuests.length} guests`}.
            </p>
          )}

          {/* What to put right before going on */}
          {formProblem && (
            <p
              role="alert"
              className="mx-6 mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
            >
              {formProblem}
            </p>
          )}

          {/* Why the last save did not go through */}
          {saveErrors.length > 0 && (
            <div
              role="alert"
              className="mx-6 mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
            >
              <p className="font-semibold">The event was not saved:</p>

              <ul className="mt-1 list-disc pl-4">
                {saveErrors.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between border-t border-slate-100 px-6 py-4">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 px-6 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>

            <div className="flex gap-2">
              {activeTab !== 'details' && (
                <button
                  type="button"
                  onClick={() => goToTab(activeTab === 'settings' ? 'guests' : 'details')}
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Previous
                </button>
              )}

              {activeTab !== 'settings' ? (
                <button
                  type="button"
                  onClick={() => goToTab(activeTab === 'details' ? 'guests' : 'settings')}
                  className="rounded-lg bg-indigo-600 px-6 py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  Continue
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-indigo-600 px-7 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Event'}
                </button>
              )}
            </div>
          </div>
        </form>

        {/* Outside the form: sending the dialog must not save the event. */}
        <InviteGuestDialog
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          description="They are emailed a personal link to answer once the event is saved."
          submitLabel="Add guest"
          onSubmit={addGuest}
        />
      </div>
    </div>
  )
}
