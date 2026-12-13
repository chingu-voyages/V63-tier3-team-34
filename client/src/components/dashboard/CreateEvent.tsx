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
import { exampleUsers } from './exampleUsers'
import { loadDraftImage, type EventDraft } from './eventDraft'

export interface EventData {
  id?: string
  title: string
  description: string
  date: string
  time: string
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
  invitedGuests?: InvitedGuest[]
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

export interface InvitedGuest {
  id: number
  firstName: string
  lastName: string
  email: string
}

type Tab = 'details' | 'guests' | 'settings'

const defaultEvent: EventData = {
  title: '',
  description: '',
  date: '',
  time: '',
  location: '',
  eventType: 'Team Building',
  image: '',
}

export default function CreateEvent({
  initialEvent,
  draft,
  signedOut = false,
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
  const [invitedGuests, setInvitedGuests] = useState<InvitedGuest[]>(initial?.invitedGuests ?? [])
  const [guestSearch, setGuestSearch] = useState('')
  const [invitedSearch, setInvitedSearch] = useState('')

  const [selectedCoordinates, setSelectedCoordinates] = useState<{
    lat: number
    lon: number
  } | null>(draft?.event.coordinates ?? null)

  const formRef = useRef<HTMLFormElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)

  const isEditing = Boolean(initialEvent)

  const users = exampleUsers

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
    setEvent((prev) => ({
      ...prev,
      [field]: value,
    }))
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return

    if (!event.title.trim()) {
      alert('Please enter an event title.')
      return
    }

    if (!event.date || !event.time) {
      alert('Please select an event date and time.')
      return
    }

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
          image,
          maxGuests: maxGuests === '' ? null : Number(maxGuests),
          admissionPrice: admissionPrice === '' ? null : Number(admissionPrice),
          isPublic,
          rsvpEnabled,
          invitedGuests,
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

  // Filter available users by first name, last name, or full name
  const filteredUsers = users.filter((user) => {
    const search = guestSearch.toLowerCase().trim()

    const fullName = `${user.firstName} ${user.lastName}`.toLowerCase()

    const alreadyInvited = invitedGuests.some((guest) => guest.id === user.id)

    return search.length > 0 && fullName.includes(search) && !alreadyInvited
  })

  // Filter the invited guests list
  const filteredInvitedGuests = invitedGuests.filter((guest) => {
    const search = invitedSearch.toLowerCase().trim()

    const fullName = `${guest.firstName} ${guest.lastName}`.toLowerCase()

    return fullName.includes(search) || guest.email.toLowerCase().includes(search)
  })

  // Add a guest
  const addGuest = (user: InvitedGuest) => {
    setInvitedGuests((prev) => {
      if (prev.some((guest) => guest.id === user.id)) {
        return prev
      }

      return [...prev, user]
    })

    setGuestSearch('')
  }

  // Remove a guest
  const removeGuest = (guestId: number) => {
    setInvitedGuests((prev) => prev.filter((guest) => guest.id !== guestId))
  }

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
              onClick={() => setActiveTab(tab.id)}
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
                  <label className={labelClass}>
                    Event Title <span className="text-red-500">*</span>
                  </label>

                  <input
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
                    <label className={labelClass}>
                      Date <span className="text-red-500">*</span>
                    </label>

                    <div className="relative">
                      <CalendarDays
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                      />

                      <input
                        type="date"
                        required
                        value={event.date}
                        onChange={(e) => updateField('date', e.target.value)}
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelClass}>
                      Time <span className="text-red-500">*</span>
                    </label>

                    <div className="relative">
                      <Clock
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                      />

                      <input
                        type="time"
                        required
                        value={event.time}
                        onChange={(e) => updateField('time', e.target.value)}
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </div>
                </div>

                {/* Location Autocomplete */}
                <div>
                  <label className={labelClass}>Event Location</label>

                  <div className="relative">
                    <MapPin size={15} className="absolute left-3 top-3.5 z-10 text-slate-500" />

                    <input
                      type="text"
                      required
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
                  Search for users and manage your event invitations.
                </p>
              </div>

              {/* Guest Selection */}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {/* Find Guests */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className={labelClass}>Find Guests</label>
                    <span className="text-xs text-slate-400">
                      {users.length - invitedGuests.length} available
                    </span>
                  </div>

                  <div className="relative">
                    <Search
                      size={16}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />

                    <input
                      type="text"
                      value={guestSearch}
                      onChange={(e) => setGuestSearch(e.target.value)}
                      placeholder="Search first or last name..."
                      className={`${inputClass} pl-9`}
                    />

                    {/* Matching Users Dropdown */}
                    {guestSearch.trim().length > 0 && (
                      <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                        {filteredUsers.length > 0 ? (
                          filteredUsers.map((user) => (
                            <button
                              key={user.id}
                              type="button"
                              onClick={() => addGuest(user)}
                              className="flex w-full items-center justify-between border-b border-slate-100 px-3 py-3 text-left transition last:border-0 hover:bg-indigo-50"
                            >
                              <div>
                                <p className="text-sm font-semibold text-slate-800">
                                  {user.firstName} {user.lastName}
                                </p>
                                <p className="mt-0.5 text-xs text-slate-400">{user.email}</p>
                              </div>

                              <UserPlus size={17} className="shrink-0 text-indigo-500" />
                            </button>
                          ))
                        ) : (
                          <p className="px-3 py-4 text-center text-xs text-slate-400">
                            No matching users found.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <p className="text-[10px] text-slate-400">
                    Select a user from the search results to invite them.
                  </p>
                </div>

                {/* Invited Guests */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className={labelClass}>Invited Guests</label>

                    <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-600">
                      {invitedGuests.length} invited
                    </span>
                  </div>

                  {/* Search Existing Invitations */}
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

                  {/* Invited Guest List */}
                  <div
                    className={`rounded-xl border border-slate-200 bg-slate-50 p-2 ${
                      invitedGuests.length > 3 ? 'max-h-64 overflow-y-auto' : ''
                    }`}
                  >
                    {filteredInvitedGuests.length > 0 ? (
                      <div className="space-y-1">
                        {filteredInvitedGuests.map((guest) => (
                          <div
                            key={guest.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2.5 shadow-sm"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-slate-800">
                                {guest.firstName} {guest.lastName}
                              </p>

                              <p className="truncate text-[10px] text-slate-400">{guest.email}</p>
                            </div>

                            <button
                              type="button"
                              onClick={() => removeGuest(guest.id)}
                              aria-label={`Remove ${guest.firstName} ${guest.lastName}`}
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

              {/* Guest Capacity and Admission Price */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>Maximum Guest Capacity</label>

                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    placeholder="e.g. 50"
                    value={maxGuests}
                    onChange={(e) => setMaxGuests(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Admission Price</label>

                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    placeholder="0 for free events"
                    value={admissionPrice}
                    onChange={(e) => setAdmissionPrice(e.target.value)}
                    className={inputClass}
                  />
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
                  onClick={() => setActiveTab(activeTab === 'settings' ? 'guests' : 'details')}
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Previous
                </button>
              )}

              {activeTab !== 'settings' ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()

                    if (activeTab === 'details' || activeTab === 'guests') {
                      const isValid = formRef.current?.reportValidity()

                      if (!isValid) return
                    }

                    setActiveTab(activeTab === 'details' ? 'guests' : 'settings')
                  }}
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
      </div>
    </div>
  )
}
