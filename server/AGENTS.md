# Server API reference

This file describes every HTTP endpoint the server exposes. It is written so you can paste the whole thing into an AI assistant (ChatGPT, Claude, Copilot, ...) and then ask it to write frontend code against the API.

If you are an AI assistant reading this: treat it as the complete API. Do not use endpoints, fields or query parameters that are not listed here.

## Basics

- **Base URL:** `/api`. From the React client, always use relative URLs such as `fetch('/api/events')`; the dev server and the production nginx both forward `/api` to this server. Called directly, the server is at `http://localhost:3000/api`.
- **Format:** request and response bodies are JSON. Send `Content-Type: application/json` on every request that has a body. The one exception is [`POST /api/uploads`](#post-apiuploads), whose request body is an image file.
- **Auth:** users log in with GitHub or Google. The server then sets an `HttpOnly` session cookie, which the browser sends back automatically on every `/api` request; client code never reads or stores a token. Creating an event needs a login, and only the host of an event (the user who created it) can change or delete it. Reading one event (by its id or share code) works for anonymous visitors, the event lists need a login, and answering an invitation needs none: a guest is identified by the secret token in their invitation link, not by a login. An invitation is in the account of the user with the invited email, if there is one; who is logged in while answering makes no difference. See [Logging in](#logging-in).
- **CORS:** only the client origin (`http://localhost:5173` in development) may call the server directly from a browser. Relative `/api` URLs avoid the issue.

## Endpoints at a glance

| Method   | Path                                             | What it does                              | Success                        |
| -------- | ------------------------------------------------ | ----------------------------------------- | ------------------------------ |
| `GET`    | `/api`                                           | Confirm the API is reachable              | `200`                          |
| `GET`    | `/api/health`                                    | Check that the server is up               | `200`                          |
| `GET`    | `/api/auth/github`                               | Start a GitHub login (a link)             | `302` redirect                 |
| `GET`    | `/api/auth/google`                               | Start a Google login (a link)             | `302` redirect                 |
| `GET`    | `/api/auth/me`                                   | Get the logged-in user, if any            | `200` + user                   |
| `POST`   | `/api/auth/logout`                               | Log out                                   | `204`, no body                 |
| `POST`   | `/api/events`                                    | Create an event (login needed)            | `201` + event                  |
| `GET`    | `/api/events`                                    | List the logged-in user's events          | `200` + a page of events       |
| `GET`    | `/api/events/all`                                | List public events and the user's own     | `200` + a page of events       |
| `GET`    | `/api/events/attending`                          | List the events the user is going to      | `200` + a page of events       |
| `GET`    | `/api/events/:id`                                | Get one event by its id                   | `200` + event                  |
| `GET`    | `/api/events/share/:shareToken`                  | Get one event by its share code           | `200` + event                  |
| `PATCH`  | `/api/events/:id`                                | Change an event (host only)               | `200` + event                  |
| `DELETE` | `/api/events/:id`                                | Delete an event (host only)               | `204`, no body                 |
| `POST`   | `/api/events/:id/registrations`                  | Ask to attend a public event              | `201` + registration           |
| `GET`    | `/api/events/:id/registrations/me`               | The user's own registration               | `200` + registration or `null` |
| `GET`    | `/api/events/:id/registrations`                  | List an event's registrations (host only) | `200` + registrations          |
| `PATCH`  | `/api/events/:id/registrations/:registrationId`  | Accept or decline one (host only)         | `200` + registration           |
| `POST`   | `/api/events/:id/insights`                       | Have AI analyze an event (host only)      | `200` + insights               |
| `POST`   | `/api/events/:id/invitations`                    | Invite guests (host only)                 | `201` + invitations            |
| `GET`    | `/api/events/:id/invitations`                    | List an event's guests (host only)        | `200` + invitations            |
| `PUT`    | `/api/events/:id/invitations/me`                 | The host attends their own event          | `200` + invitation             |
| `GET`    | `/api/events/:id/invitations/me`                 | The user's own invitation                 | `200` + invitation or `null`   |
| `PATCH`  | `/api/events/:id/invitations/:invitationId`      | Check a guest in or out (host only)       | `200` + invitation             |
| `DELETE` | `/api/events/:id/invitations/:invitationId`      | Uninvite a guest (host only)              | `204`, no body                 |
| `POST`   | `/api/events/:id/invitations/:invitationId/send` | Email a guest again (host only)           | `200` + invitation             |
| `GET`    | `/api/invitations/:token`                        | A guest views their invitation            | `200` + invitation and event   |
| `PATCH`  | `/api/invitations/:token`                        | A guest accepts or declines               | `200` + invitation and event   |
| `POST`   | `/api/uploads`                                   | Upload an image (login needed)            | `201` + the image's URL        |
| `GET`    | `/api/email-templates`                           | List the host's email templates           | `200` + templates              |
| `POST`   | `/api/email-templates`                           | Create an email template                  | `201` + template               |
| `PATCH`  | `/api/email-templates/:templateId`               | Change an email template                  | `200` + template               |
| `DELETE` | `/api/email-templates/:templateId`               | Delete an email template                  | `204`, no body                 |
| `POST`   | `/api/email-templates/preview`                   | See an email before saving it             | `200` + the email              |
| `POST`   | `/api/email-templates/draft`                     | Have AI write a template's message        | `200` + the message            |

Things that do **not** exist:

- No email/password login, no sign-up form and no "forgot password". An account is created the first time someone logs in with GitHub or Google.
- No login provider other than GitHub and Google.
- No endpoint to edit or delete a user, and none to list or search users.
- No endpoint lists other hosts' private events. `GET /api/events` returns the events the logged-in user hosts, [`GET /api/events/all`](#get-apieventsall) adds every host's public events, and [`GET /api/events/attending`](#get-apieventsattending) returns the events the user is going to.
- No endpoint lists the invitations a user has not accepted: a pending or declined invitation is only reached through its event ([`GET /api/events/:id/invitations/me`](#get-apieventsidinvitationsme)) or the guest's link.
- No `PUT` other than [`PUT /api/events/:id/invitations/me`](#put-apieventsidinvitationsme). Updates use `PATCH`.
- No paging, search or filtering anywhere except the three event lists, and no choice of sort order there: see [`GET /api/events`](#get-apievents) for the order.
- No image file inside an event. An image is uploaded on its own with `POST /api/uploads`, and the event stores the URL that returns (`imageUrl`). There is no endpoint to list or delete uploaded images: the server deletes one when its event stops using it.
- No `guestEmails` on an event. Guests are invited through the invitations endpoints; a `guestEmails` field sent when creating or changing an event is ignored.
- No email other than the invitation itself: no reminders, and the host is not emailed when a guest answers.
- Nobody can add themselves to an event. For a public event a logged-in user can ask to attend (a [registration](#the-registration-object)), and the host accepts or declines; a private event is by invitation only.
- No way to reopen a registration the host has reviewed, and none to withdraw one.
- Guests cannot check themselves in: the host checks a guest in with [`PATCH /api/events/:id/invitations/:invitationId`](#patch-apieventsidinvitationsinvitationid).
- Nothing changes on the guest list of an event that has ended, except by the host: no new invitations, no invitation emails, no answers and no registrations. See [Events that have ended](#events-that-have-ended).

## Logging in

Login is a full-page redirect, not a `fetch` call:

1. The client sends the browser to `/api/auth/github` or `/api/auth/google` with a normal link: `<a href="/api/auth/github">Continue with GitHub</a>`. Do not use `fetch` and do not use a React Router `<Link>` for this.
2. The server redirects to GitHub or Google, where the user approves.
3. The provider sends the browser back to the server, which creates the user (first login only), sets the session cookie and redirects to the client: to `/`, or to the path given in `returnTo`.
4. The client calls `GET /api/auth/me` when it loads to find out who is logged in.

Both providers end in the same kind of account. Someone who logs in with GitHub and later with Google is the same user when both accounts have the same verified email address.

Details:

- **`returnTo`:** add `?returnTo=/eventdashboard` to the login link to land on that page after login. It must be a path on the client that starts with `/`; anything else is ignored and the user lands on `/`.
- **Failed login:** the browser is sent to `/?authError=<code>` on the client instead. Read it with `new URLSearchParams(location.search).get('authError')` and show a message.

  | `authError`        | Meaning                                                                |
  | ------------------ | ---------------------------------------------------------------------- |
  | `access_denied`    | The user pressed Cancel on the GitHub or Google page                   |
  | `email_unverified` | The GitHub or Google account has no verified email address             |
  | `invalid_state`    | The login took more than 10 minutes or was not started here. Try again |
  | `provider_error`   | The provider could not be reached or rejected the login. Try again     |
  | `not_configured`   | The server has no client id/secret for that provider (`.env.example`)  |

- **Session length:** 30 days from login, or until `POST /api/auth/logout`.
- **The cookie:** named `session`, `HttpOnly` (JavaScript cannot read it) and `SameSite=Lax`. `fetch('/api/...')` sends it by default; no `credentials` option or `Authorization` header is needed.

### The user object

```json
{
  "id": "0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11",
  "email": "ada@example.com",
  "firstName": "Ada",
  "lastName": "Lovelace",
  "avatarUrl": "https://avatars.githubusercontent.com/u/583231?v=4",
  "createdAt": "2026-11-25T07:08:57.482Z"
}
```

| Field       | Type             | Notes                                                                                      |
| ----------- | ---------------- | ------------------------------------------------------------------------------------------ |
| `id`        | string (UUID)    | Set by the server. The same value as `hostId` on the events this user created              |
| `email`     | string           | Lower-cased and verified by the provider, so it can be compared with an invitation `email` |
| `firstName` | string           | Never empty. The GitHub username, or the start of the Google email, when there is no name  |
| `lastName`  | string           | `""` when the provider only knows one name. Never `null`                                   |
| `avatarUrl` | string or `null` | Profile picture hosted by GitHub or Google                                                 |
| `createdAt` | string           | ISO 8601 date-time in UTC of the first login                                               |

The name and picture are copied from the provider at the first login and not refreshed afterwards. There is no `role` field: whether someone is the host of an event is `event.hostId === user.id`.

## The event object

Every endpoint that returns an event returns this shape:

```json
{
  "id": "ba34b75b-bd29-4ed8-944a-31ec5d690cd8",
  "shareToken": "N-BmF19VFtFEA6IPMJqotw",
  "hostId": "0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11",
  "title": "Team Kickoff",
  "description": "Sprint 1 planning",
  "location": "Zoom",
  "startsAt": "2026-12-01T18:00:00.000Z",
  "endsAt": "2026-12-01T19:30:00.000Z",
  "eventType": "Team Building",
  "imageUrl": "https://images.example.com/kickoff.png",
  "maxGuests": 50,
  "admissionPrice": 19.99,
  "isPublic": false,
  "rsvpEnabled": true,
  "isSample": false,
  "createdAt": "2026-11-20T07:08:57.482Z",
  "updatedAt": "2026-11-20T07:08:57.482Z"
}
```

| Field            | Type             | Notes                                                                                                                                         |
| ---------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`             | string (UUID)    | Set by the server. Used in the URL to get, update or delete the event                                                                         |
| `shareToken`     | string           | Set by the server. 22 URL-safe characters, for shareable links                                                                                |
| `hostId`         | string or `null` | Set by the server: the `id` of the user who created the event. `null` on events from before logins existed, which nobody can change or delete |
| `title`          | string           | Never empty                                                                                                                                   |
| `description`    | string or `null` |                                                                                                                                               |
| `location`       | string or `null` |                                                                                                                                               |
| `startsAt`       | string           | ISO 8601 date-time in UTC                                                                                                                     |
| `endsAt`         | string or `null` | ISO 8601 date-time in UTC                                                                                                                     |
| `eventType`      | string or `null` | Free text, e.g. `"Team Building"`. The server does not restrict the values                                                                    |
| `imageUrl`       | string or `null` | URL of the event's picture: the one `POST /api/uploads` returned for an uploaded file, or a link to an image hosted somewhere else            |
| `maxGuests`      | number or `null` | Whole number, 1 or more: how many guests can accept. `null` means no limit                                                                    |
| `admissionPrice` | number or `null` | 0 or more, at most 2 decimal places. No currency is stored. `null` means not set                                                              |
| `isPublic`       | boolean          | `false` unless set. A public event is in [`GET /api/events/all`](#get-apieventsall) for every user and can take registrations                 |
| `rsvpEnabled`    | boolean          | `true` unless set. When `false`, guests cannot accept or decline and nobody can register                                                      |
| `isSample`       | boolean          | Set by the server. `true` for the [sample events](#sample-data) a user is given, `false` for every event a user creates                       |
| `createdAt`      | string           | ISO 8601 date-time in UTC. Set by the server                                                                                                  |
| `updatedAt`      | string           | ISO 8601 date-time in UTC. Changes on every successful update                                                                                 |

TypeScript types for the client:

```ts
export interface User {
  id: string
  email: string
  firstName: string
  lastName: string // '' when unknown
  avatarUrl: string | null
  createdAt: string
}

export interface Event {
  id: string
  shareToken: string
  hostId: string | null // User.id of the creator
  title: string
  description: string | null
  location: string | null
  startsAt: string // ISO 8601, e.g. "2026-12-01T18:00:00.000Z"
  endsAt: string | null
  eventType: string | null
  imageUrl: string | null
  maxGuests: number | null
  admissionPrice: number | null
  isPublic: boolean
  rsvpEnabled: boolean
  isSample: boolean // true for the server's sample events
  createdAt: string
  updatedAt: string
}

export interface CreateEventInput {
  title: string
  startsAt: string // ISO 8601 with a timezone
  endsAt?: string | null
  description?: string | null
  location?: string | null
  eventType?: string | null
  imageUrl?: string | null
  maxGuests?: number | null
  admissionPrice?: number | null
  isPublic?: boolean
  rsvpEnabled?: boolean
}

// Send only the fields you want to change.
export interface UpdateEventInput {
  title?: string
  startsAt?: string
  endsAt?: string | null
  description?: string | null
  location?: string | null
  eventType?: string | null
  imageUrl?: string | null
  maxGuests?: number | null
  admissionPrice?: number | null
  isPublic?: boolean
  rsvpEnabled?: boolean
}

export interface ApiError {
  error: string
  details?: string[]
}
```

## The invitation object

An invitation is one guest invited to one event. Guests are known by their email address and do not need an account.

```json
{
  "id": "7a1f6a52-4b53-4b0e-9a3c-0d6c1f2b9e10",
  "eventId": "ba34b75b-bd29-4ed8-944a-31ec5d690cd8",
  "email": "grace@example.com",
  "firstName": "Grace",
  "lastName": "Hopper",
  "phone": "+1 555 010 0199",
  "status": "pending",
  "token": "kq3ZcVbnT0O1p9u4mYx2Hg",
  "respondedAt": null,
  "userId": null,
  "emailSentAt": "2026-11-25T07:08:58.120Z",
  "checkedInAt": null,
  "templateId": null,
  "createdAt": "2026-11-25T07:08:57.482Z",
  "updatedAt": "2026-11-25T07:08:58.120Z"
}
```

| Field         | Type             | Notes                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | string (UUID)    | Set by the server. Used in the URL to uninvite the guest                                                                                                                                                                                                                                                                                                    |
| `eventId`     | string (UUID)    | The event the guest is invited to                                                                                                                                                                                                                                                                                                                           |
| `email`       | string           | Lower-cased. A guest can be invited to the same event only once                                                                                                                                                                                                                                                                                             |
| `firstName`   | string or `null` | Optional; `null` when the host did not give a name                                                                                                                                                                                                                                                                                                          |
| `lastName`    | string or `null` | Optional; `null` when the host did not give a name                                                                                                                                                                                                                                                                                                          |
| `phone`       | string or `null` | Optional. Entered by the host when inviting or by the guest when answering, and stored as it was typed                                                                                                                                                                                                                                                      |
| `status`      | string           | `"pending"` until the guest answers, then `"accepted"` or `"declined"`                                                                                                                                                                                                                                                                                      |
| `token`       | string           | Set by the server. A secret that identifies this guest, meant for the guest's personal link. Treat it like a password for that one invitation                                                                                                                                                                                                               |
| `respondedAt` | string or `null` | ISO 8601 date-time in UTC of the guest's answer. `null` while `pending`                                                                                                                                                                                                                                                                                     |
| `userId`      | string or `null` | Set by the server: the `id` of the user with the invited email, in whose account the invitation is. `null` while no user has that email                                                                                                                                                                                                                     |
| `emailSentAt` | string or `null` | Set by the server: when the invitation email last went out. `null` when none was sent; see [`POST /api/events/:id/invitations`](#post-apieventsidinvitations) for why that happens                                                                                                                                                                          |
| `checkedInAt` | string or `null` | ISO 8601 date-time in UTC of when the host checked the guest in at the event; `null` when they are not checked in. Only a guest with `status` `"accepted"` can be checked in, and it goes back to `null` when their answer changes to `"declined"`. Set with [`PATCH /api/events/:id/invitations/:invitationId`](#patch-apieventsidinvitationsinvitationid) |
| `templateId`  | string or `null` | Set by the server: the `id` of the host's [email template](#get-apiemail-templates) the guest is emailed with. `null` for the built-in email, also once the template was deleted                                                                                                                                                                            |
| `createdAt`   | string           | ISO 8601 date-time in UTC. Set by the server                                                                                                                                                                                                                                                                                                                |
| `updatedAt`   | string           | ISO 8601 date-time in UTC                                                                                                                                                                                                                                                                                                                                   |
| `avatarUrl`   | string or `null` | **Host endpoints only**: the profile picture of the user in `userId`, `null` when there is no such user or they have no picture. The guest endpoints leave the field out                                                                                                                                                                                    |

```ts
export interface Invitation {
  id: string
  eventId: string
  email: string
  firstName: string | null
  lastName: string | null
  phone: string | null
  status: 'pending' | 'accepted' | 'declined'
  token: string
  respondedAt: string | null
  userId: string | null // User.id of the user with the invited email, if there is one
  emailSentAt: string | null // null: no invitation email went out
  checkedInAt: string | null // when the host checked the guest in; null: not checked in
  templateId: string | null // the host's email template the guest is emailed with
  createdAt: string
  updatedAt: string
  avatarUrl?: string | null // only from the host endpoints: the picture of the user in userId
}

export interface GuestInput {
  email: string
  firstName?: string | null
  lastName?: string | null
  phone?: string | null
}
```

Invitations are deleted together with their event.

**The guest's link.** Every guest has a personal link, `<client address>/rsvp/<token>`, for example `https://your-site/rsvp/kq3ZcVbnT0O1p9u4mYx2Hg`. The server emails it to the guest when they are invited. The page behind the link (`/rsvp/:token` in the client) reads the token from the URL and calls `GET /api/invitations/:token` and `PATCH /api/invitations/:token`. Anyone who has the link can answer for that guest, so show it only to the host: a host can copy it from `token` to pass it on when the email did not go out.

**The invitation email.** It says who invites the guest (the host's name), to which event, when and where, and carries the guest's link. The event's description and picture are not in it. The date is written in the time zone sent as `timeZone` when inviting, with the name of the zone. The server sends it through [Resend](https://resend.com) when `RESEND_API_KEY` and `MAIL_FROM` are set; without them (the default in development) no email is sent and the link is written to the server's log.

The guest endpoints return the invitation together with its event:

```ts
export interface InvitationWithEvent {
  invitation: Invitation
  event: Event
}
```

## The registration object

A registration is a logged-in user asking to attend a **public** event they were not invited to. The host accepts or declines it. Accepting puts the user on the guest list: they get an invitation with `status` `"accepted"` (or the one they already have becomes accepted), and from then on they are a guest like any other.

```json
{
  "id": "3f2c9a10-5d7e-4b61-8a0c-9e1d2b3c4d5e",
  "eventId": "ba34b75b-bd29-4ed8-944a-31ec5d690cd8",
  "userId": "22222222-2222-4222-8222-222222222222",
  "referralSource": "Social Media",
  "referralOther": null,
  "status": "open",
  "createdAt": "2026-11-25T07:08:57.482Z",
  "updatedAt": "2026-11-25T07:08:57.482Z"
}
```

| Field                            | Type             | Notes                                                                                                                                   |
| -------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                             | string (UUID)    | Set by the server. Used in the URL to accept or decline                                                                                 |
| `eventId`                        | string (UUID)    | The event the user wants to attend                                                                                                      |
| `userId`                         | string (UUID)    | The user who asked. A user can register for an event only once                                                                          |
| `referralSource`                 | string           | How the user heard about the event: `"Email"`, `"Social Media"`, `"Referral"`, `"Other"` or `"Unknown"`                                 |
| `referralOther`                  | string or `null` | The user's own words when `referralSource` is `"Other"`, otherwise `null`                                                               |
| `status`                         | string           | `"open"` until the host reviews it, then `"accepted"` or `"declined"`. A reviewed registration cannot change                            |
| `createdAt`                      | string           | ISO 8601 date-time in UTC. Set by the server                                                                                            |
| `updatedAt`                      | string           | ISO 8601 date-time in UTC. Not in the host's list                                                                                       |
| `firstName`, `lastName`, `email` | string           | **Host's list only** ([`GET /api/events/:id/registrations`](#get-apieventsidregistrations)): the name and email of the user in `userId` |

```ts
export type RegistrationStatus = 'open' | 'accepted' | 'declined'
export type ReferralSource = 'Email' | 'Social Media' | 'Referral' | 'Other' | 'Unknown'

export interface Registration {
  id: string
  eventId: string
  userId: string
  referralSource: ReferralSource
  referralOther: string | null
  status: RegistrationStatus
  createdAt: string
  updatedAt: string
}

// What the host's list returns: no updatedAt, and who the user is.
export interface RegistrationWithUser extends Omit<Registration, 'updatedAt'> {
  firstName: string
  lastName: string
  email: string
}
```

Registrations are deleted together with their event.

## Events that have ended

An event has ended when its `endsAt` has passed, or 24 hours after `startsAt` when it has no `endsAt` (the `past` status of [`GET /api/events`](#get-apievents)). From then on these are refused with `409` and `{ "error": "This event has already ended" }`:

- inviting guests (`POST /api/events/:id/invitations`);
- emailing a guest again (`POST /api/events/:id/invitations/:invitationId/send`);
- every answer to an invitation (`PATCH /api/invitations/:token`): a first answer from a guest who is still pending, and a change of mind in either direction;
- registering (`POST /api/events/:id/registrations`).

Everything else still works: reading the event and its guest list, changing or deleting the event, uninviting a guest, checking guests in or out, the host attending, and reviewing registrations that are still open.

## Sample data

In development the server gives every user who hosts no events a set of 20 sample events, so the dashboard has something to show. It does this when the server starts and when a user logs in, so a new login already has them.

- The events belong to the logged-in user (`hostId` is their id), so they can be changed and deleted like any other event.
- They have `isSample: true`, which is how to tell them from the events the user created. `GET /api/events?isSample=false` leaves them out.
- Dates are relative to the day the events were created: 5 are in the past, 2 are ongoing and 13 are upcoming at that moment.
- 7 of the events have the same 5 guests invited: 3 accepted, 1 declined, 1 pending. They are made-up people who were never emailed, so their `emailSentAt` is `null`.
- A user who deletes all of their events gets the samples again at the next login or server restart.
- Set `SEED_SAMPLE_DATA=false` (in `server/.env`) to switch this off, for example to see an empty dashboard. Outside development it is off unless `SEED_SAMPLE_DATA=true` is set.

The data is defined in `src/db/sample-events.ts`.

## Rules for input fields

These apply to both `POST` and `PATCH` on events.

- **Dates** (`startsAt`, `endsAt`) must be ISO 8601 date-times that include seconds and a timezone: `2026-12-01T18:00:00Z` or `2026-12-01T13:00:00-05:00`. In JavaScript, `new Date(value).toISOString()` always produces a valid value. These are rejected: `2026-12-01` (no time), `2026-12-01T18:00:00` (no timezone), `2026-12-01T18:00Z` (no seconds), and numbers.
- **`endsAt` cannot be earlier than `startsAt`.**
- **`startsAt` cannot be in the past.** A new event has to start in the future. On `PATCH` the rule applies only when `startsAt` is sent with a value other than the stored one, so an event that has already started can still be changed: leave `startsAt` out or send it unchanged.
- **Text** (`title`, `description`, `location`, `eventType`) is trimmed of leading and trailing spaces.
- **`title`** cannot be empty or only spaces.
- **`eventType`** is free text of at most 50 characters. The server does not check it against a list.
- **`imageUrl`** must be a full `http://` or `https://` link of at most 2048 characters. For an image file from the user's device, call [`POST /api/uploads`](#post-apiuploads) first and send the `url` it returns. A `blob:` URL from `URL.createObjectURL` or a `data:` URL is rejected: those only work in the browser tab that made them.
- **`maxGuests`** must be a JSON number: a whole number of 1 or more. The string `"50"` is rejected, so convert form values with `Number(value)`.
- **`admissionPrice`** must be a JSON number of 0 or more with at most 2 decimal places, such as `19.99`. The string `"19.99"` is rejected.
- **`isPublic`, `rsvpEnabled`** must be `true` or `false`. The strings `"true"` and `"false"` are rejected.
- **Optional fields with no value:** for `description`, `location`, `endsAt`, `eventType`, `imageUrl`, `maxGuests` and `admissionPrice`, `null` and `""` both mean "no value" and are stored as `null`.
- **Defaults on create:** a field you leave out is stored as `null`, except `isPublic` (`false`) and `rsvpEnabled` (`true`).
- **Unknown fields are ignored.** You cannot set `id`, `shareToken`, `hostId`, `isSample`, `createdAt` or `updatedAt`; sending them has no effect. `hostId` is always the logged-in user.

## Errors

Every error response is JSON with an `error` string. Validation errors also have a `details` array with one message per problem.

| Status | When                                                                                                                             | Body                                                                                              |
| ------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `400`  | The body or the id in the URL is invalid                                                                                         | `{ "error": "Validation failed", "details": ["...", "..."] }`                                     |
| `400`  | The body is not valid JSON                                                                                                       | `{ "error": "<message from the JSON parser>" }`                                                   |
| `401`  | The endpoint needs a login and there is no valid session                                                                         | `{ "error": "Authentication required" }`                                                          |
| `403`  | The user is logged in but is not the host of the event                                                                           | `{ "error": "Only the host of this event can do that" }`                                          |
| `404`  | No event has that id or share token                                                                                              | `{ "error": "Event not found" }`                                                                  |
| `404`  | The event has no invitation with that id                                                                                         | `{ "error": "Invitation not found" }`                                                             |
| `404`  | No invitation has that token (also after the guest was uninvited)                                                                | `{ "error": "Invitation not found" }`                                                             |
| `404`  | The event has no registration with that id                                                                                       | `{ "error": "Registration not found" }`                                                           |
| `409`  | Inviting, emailing a guest again, answering an invitation or registering, for an [event that has ended](#events-that-have-ended) | `{ "error": "This event has already ended" }`                                                     |
| `409`  | The host checks in a guest who has not accepted                                                                                  | `{ "error": "Only a guest who accepted can be checked in" }`                                      |
| `400`  | A user registers but the event has `rsvpEnabled: false`                                                                          | `{ "error": "Registration is not enabled for this event" }`                                       |
| `400`  | The host registers for their own event                                                                                           | `{ "error": "You cannot register for your own event" }`                                           |
| `403`  | A user registers for an event that is not public                                                                                 | `{ "error": "Only public events take registrations" }`                                            |
| `409`  | A user registers who is on the guest list already, whatever their answer                                                         | `{ "error": "You are already invited to this event" }`                                            |
| `409`  | A user registers for the same event twice                                                                                        | `{ "error": "You have already registered for this event" }`                                       |
| `409`  | The host reviews a registration that is not `open` any more                                                                      | `{ "error": "This registration has already been reviewed" }`                                      |
| `409`  | A guest answers but the event has `rsvpEnabled: false`                                                                           | `{ "error": "This event is not taking responses" }`                                               |
| `409`  | The host emails a guest again who has already answered                                                                           | `{ "error": "This guest has already answered" }`                                                  |
| `429`  | The host emails a guest again within a minute of the last email                                                                  | `{ "error": "This guest was emailed a moment ago. Try again in a minute" }`                       |
| `429`  | The host emails a guest again after emailing 100 guests in 24 hours                                                              | `{ "error": "You have reached the limit of 100 invitation emails in 24 hours. Try again later" }` |
| `502`  | The host emails a guest again and the mail provider refuses or cannot be reached                                                 | `{ "error": "The email could not be sent. Try again later" }`                                     |
| `503`  | The host emails a guest again on a server without `RESEND_API_KEY` and `MAIL_FROM`                                               | `{ "error": "This server is not set up to send emails" }`                                         |
| `413`  | An uploaded image is larger than 5 MB                                                                                            | `{ "error": "The image must be 5 MB or smaller" }`                                                |
| `415`  | An upload is not a JPEG, PNG, WebP or AVIF image                                                                                 | `{ "error": "The image must be a JPEG, PNG, WebP or AVIF file" }`                                 |
| `409`  | A guest accepts, the host attends or a registration is accepted, but `maxGuests` guests have already accepted                    | `{ "error": "This event is full" }`                                                               |
| `404`  | The URL or method is not an endpoint                                                                                             | `{ "error": "Route not found: GET /api/whatever" }`                                               |
| `500`  | Something broke on the server                                                                                                    | `{ "error": "Internal server error" }`                                                            |

Validation messages you can get in `details`:

- `title is required`, `title must be a string`, `title cannot be empty`
- `startsAt is required`
- `startsAt must be an ISO 8601 date-time with a timezone, e.g. 2026-12-01T18:00:00Z` (same for `endsAt`)
- `endsAt must be after startsAt`
- `startsAt must be in the future`
- `description must be a string`, `location must be a string`, `eventType must be a string`
- `eventType must be at most 50 characters`
- `imageUrl must be an http or https URL`, `imageUrl must be at most 2048 characters`
- `maxGuests must be a whole number of at least 1`
- `admissionPrice must be a number of at least 0 with at most 2 decimal places`
- `isPublic must be true or false`, `rsvpEnabled must be true or false`
- `id must be a valid UUID`, `invitationId must be a valid UUID`
- `guests must be an array of 1 to 100 objects like { "email": "ada@example.com" }`
- `guests: every guest needs an email`
- `guests: "not-an-email" is not a valid email address`
- `status must be accepted or declined`
- `checkedIn must be true or false`
- `firstName must be a string`, `firstName must be at most 100 characters` (same for `lastName`)
- `phone must be a string`, `phone must be at most 30 characters`, `phone must be a phone number, e.g. +1 555 010 0199`
- `timeZone must be a string`, `timeZone must be an IANA time zone, e.g. America/New_York`
- `provider must be one of github, google`
- `page must be a whole number of at least 1`, `page must be at most 1000000`
- `pageSize must be a whole number from 1 to 100`
- `status must be one of upcoming, ongoing, past`
- `isSample must be true or false`
- `search must be at most 100 characters`, `search must be a string` (when `search` is given twice)
- `at least one of title, startsAt, endsAt, description, location, eventType, imageUrl, maxGuests, admissionPrice, isPublic, rsvpEnabled is required` (`PATCH` only)
- `Request body must be a JSON object`
- The registration endpoints use the validator's own wording: `Invalid option: expected one of "Email"|"Social Media"|"Referral"|"Other"|"Unknown"` (`referralSource`), `Invalid option: expected one of "accepted"|"declined"` (`status`), `Too big: expected string to have <=250 characters` (`referralOther`), `Invalid UUID` (an id in the URL), and `Please explain how you heard about this event` (`referralSource` is `"Other"` without a `referralOther`)

## Endpoint details

### `GET /api`

Confirms the API is reachable and points to the health check. No input.

Response `200`:

```json
{ "message": "API is running", "health": "/api/health" }
```

### `GET /api/health`

Checks that the server is running. No input.

Response `200`:

```json
{ "status": "ok", "uptime": 12.345 }
```

`uptime` is the number of seconds the server has been running.

### `GET /api/auth/github` and `GET /api/auth/google`

Starts a login. Open it with a link or `window.location.assign(...)`, never with `fetch`; see [Logging in](#logging-in).

- Optional query parameter `returnTo`: the client path to land on afterwards, e.g. `/api/auth/github?returnTo=/eventdashboard`.

Response `302`: a redirect to GitHub or Google. The login ends with a redirect back to the client, to `returnTo` on success or to `/?authError=<code>` on failure.

(The provider sends the browser back through `GET /api/auth/github/callback` or `GET /api/auth/google/callback`. The client never calls those URLs itself.)

### `GET /api/auth/me`

Returns the logged-in user. No input. Call it once when the app loads.

Response `200`, logged in:

```json
{
  "user": {
    "id": "0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11",
    "email": "ada@example.com",
    "firstName": "Ada",
    "lastName": "Lovelace",
    "avatarUrl": "https://avatars.githubusercontent.com/u/583231?v=4",
    "createdAt": "2026-11-25T07:08:57.482Z"
  }
}
```

Response `200`, not logged in (this is not an error, so there is no `401` here):

```json
{ "user": null }
```

### `POST /api/auth/logout`

Ends the session and removes the cookie. No request body.

Response `204` with an **empty body**, also when nobody was logged in.

### `POST /api/events`

Creates an event. **Needs a login:** the logged-in user becomes the event's host (`hostId`).

Request body:

| Field            | Required | Type                        | If left out |
| ---------------- | -------- | --------------------------- | ----------- |
| `title`          | yes      | string                      |             |
| `startsAt`       | yes      | ISO date-time               |             |
| `endsAt`         | no       | ISO date-time or `null`     | `null`      |
| `description`    | no       | string or `null`            | `null`      |
| `location`       | no       | string or `null`            | `null`      |
| `eventType`      | no       | string or `null`            | `null`      |
| `imageUrl`       | no       | http(s) URL or `null`       | `null`      |
| `maxGuests`      | no       | whole number ≥ 1, or `null` | `null`      |
| `admissionPrice` | no       | number ≥ 0, or `null`       | `null`      |
| `isPublic`       | no       | boolean                     | `false`     |
| `rsvpEnabled`    | no       | boolean                     | `true`      |

Example request:

```http
POST /api/events
Content-Type: application/json

{
  "title": "Team Kickoff",
  "description": "Sprint 1 planning",
  "location": "Zoom",
  "startsAt": "2026-12-01T18:00:00Z",
  "endsAt": "2026-12-01T19:30:00Z",
  "eventType": "Team Building",
  "imageUrl": "https://images.example.com/kickoff.png",
  "maxGuests": 50,
  "admissionPrice": 19.99,
  "isPublic": false,
  "rsvpEnabled": true
}
```

Only `title` and `startsAt` are needed; this is also a valid request:

```json
{ "title": "Standup", "startsAt": "2026-12-02T09:00:00Z" }
```

Response `201`: the created event object, including the new `id`, `shareToken` and `hostId`.

Errors: `401` if nobody is logged in (checked before the body is validated), `400` if validation fails, also when `startsAt` is in the past (`startsAt must be in the future`). Example:

```json
{
  "error": "Validation failed",
  "details": [
    "title is required",
    "startsAt must be an ISO 8601 date-time with a timezone, e.g. 2026-12-01T18:00:00Z"
  ]
}
```

### `GET /api/events`

Returns one page of the events the logged-in user hosts (`hostId` is their user id). **Needs a login.** Events the user is only invited to are not in the list.

**Order.** What is happening now or next comes first: ongoing and upcoming events by `startsAt`, soonest first, followed by past events, most recent first. With `status=past` that is simply the most recent first. The order cannot be changed.

Query parameters, all optional:

| Parameter  | Default | Meaning                                                                                                 |
| ---------- | ------- | ------------------------------------------------------------------------------------------------------- |
| `page`     | `1`     | Which page, starting at 1                                                                               |
| `pageSize` | `20`    | Events per page, from 1 to 100                                                                          |
| `status`   | (all)   | `upcoming`, `ongoing` or `past`: only events with that status                                           |
| `isSample` | (all)   | `false`: only the events the user created. `true`: only their [sample events](#sample-data)             |
| `search`   | (none)  | Only events whose `title` contains this text. Case does not matter; leading and trailing spaces are cut |

Examples: `/api/events?page=2&pageSize=12&status=upcoming&search=gala`, and `/api/events?isSample=false` for a "my events" page. Build the query string with `URLSearchParams` so the search text is encoded. A parameter with no value (`?search=`) counts as left out.

**Status.** The event object has no status field; the server works it out from the times when it filters and counts, and the client has to use the same rule to show a status:

- `upcoming`: `startsAt` is in the future.
- `past`: the event has ended.
- `ongoing`: it has started and not ended.
- An event with no `endsAt` is taken to end 24 hours after `startsAt`.

Response `200`:

```json
{
  "events": [],
  "pagination": { "page": 2, "pageSize": 12, "total": 31, "totalPages": 3 },
  "counts": { "all": 60, "upcoming": 40, "ongoing": 5, "past": 15 }
}
```

- `events`: the event objects on this page. Empty when nothing matches.
- `pagination.total`: how many events match `status`, `isSample` and `search`, over all pages. `totalPages` is `0` when nothing matches.
- `counts`: how many events the user hosts in total and by status, sample events included. `status`, `isSample` and `search` do **not** change these numbers, so they can label status tabs or counters while a filter is on.
- A `page` past the last one is not an error: `events` is empty and `pagination` still says how many pages there are.

```ts
export type EventStatus = 'upcoming' | 'ongoing' | 'past'

export interface EventList {
  events: Event[]
  pagination: { page: number; pageSize: number; total: number; totalPages: number }
  counts: { all: number; upcoming: number; ongoing: number; past: number }
}
```

In development the list is not empty for long: see [Sample data](#sample-data).

Errors: `401` if nobody is logged in, `400` if a query parameter is invalid.

### `GET /api/events/all`

Returns one page of the events of every host that the logged-in user can see: all public events (`isPublic: true`), and the user's own events, private ones included. **Needs a login.** Other hosts' private events are never in it.

Everything else is as for [`GET /api/events`](#get-apievents): the same query parameters, order and response shape. `counts` are the numbers for this list, the events the user can see, again whatever `status`, `isSample` and `search` are.

Use `event.hostId === user.id` to tell the user's own events from the others.

Errors: `401` if nobody is logged in, `400` if a query parameter is invalid.

### `GET /api/events/attending`

Returns one page of the events the logged-in user is going to: those where an invitation in their account has `status` `"accepted"`, whoever the host is. **Needs a login.** Private events are in it too, and so is the user's own event when they [attend it](#put-apieventsidinvitationsme). Events they were invited to but have not accepted are not.

Everything else is as for [`GET /api/events`](#get-apievents): the same query parameters, order and response shape. `counts` are the numbers for this list.

Errors: `401` if nobody is logged in, `400` if a query parameter is invalid.

### `GET /api/events/:id`

Returns one event by its `id`. **No login needed**, and a private event is returned like a public one: whoever has the id can read it.

- `:id` must be a UUID, for example `/api/events/ba34b75b-bd29-4ed8-944a-31ec5d690cd8`.
- No request body.

Response `200`: the event object.

Errors: `400` if `:id` is not a UUID, `404` if no event has that id.

### `GET /api/events/share/:shareToken`

Returns one event by its `shareToken`. Use this for shareable links, where the URL carries the share token instead of the id.

- Example: `/api/events/share/N-BmF19VFtFEA6IPMJqotw`.
- No request body.

Response `200`: the event object (same shape as above, including `id`).

Errors: `404` if no event has that share token.

### `PATCH /api/events/:id`

Changes some fields of an event. **Host only:** needs a login, and the logged-in user must be the event's host. Send only the fields you want to change; anything you leave out keeps its current value.

- `:id` must be a UUID.
- The body must contain at least one field from the create table above.
- `description`, `location`, `endsAt`, `eventType`, `imageUrl`, `maxGuests` and `admissionPrice` can be cleared by sending `null`.
- `title`, `startsAt`, `isPublic` and `rsvpEnabled` can be changed but not set to `null`.
- A `startsAt` that differs from the stored one has to be in the future (`startsAt must be in the future`). Sent unchanged or left out, it is not checked, so an event that has started can still be changed.
- If you send only one of the two dates, it is checked against the other one already stored. For example, moving `startsAt` to after the stored `endsAt` is rejected; send both dates together to move the whole event.

Example request, renaming an event and removing its location:

```http
PATCH /api/events/ba34b75b-bd29-4ed8-944a-31ec5d690cd8
Content-Type: application/json

{
  "title": "Team Kickoff v2",
  "location": null
}
```

Response `200`: the full updated event object. `updatedAt` has a new value; `id`, `shareToken` and `createdAt` never change.

When `imageUrl` changes or is cleared, the server deletes the uploaded file behind the old value, so that URL stops working. An old value that links to an image hosted elsewhere is simply dropped.

Errors: `401` if nobody is logged in, `400` if `:id` is not a UUID or validation fails, `404` if no event has that id, `403` if the logged-in user is not the host.

### `DELETE /api/events/:id`

Deletes an event permanently. **Host only:** needs a login, and the logged-in user must be the event's host.

- `:id` must be a UUID.
- No request body.

Response `204` with an **empty body**. Do not call `response.json()` on it. The event's uploaded image, if it has one, is deleted with it.

Errors: `401` if nobody is logged in, `400` if `:id` is not a UUID, `404` if no event has that id (including one that was already deleted), `403` if the logged-in user is not the host.

### `POST /api/events/:id/registrations`

The logged-in user asks to attend an event. **Needs a login.** It creates a [registration](#the-registration-object) with `status` `"open"`, for the host to accept or decline.

Request body, which may be `{}`:

| Field            | Required | Type   | Notes                                                                                      |
| ---------------- | -------- | ------ | ------------------------------------------------------------------------------------------ |
| `referralSource` | no       | string | `"Email"`, `"Social Media"`, `"Referral"`, `"Other"` or `"Unknown"`. Left out: `"Unknown"` |
| `referralOther`  | no       | string | Needed when `referralSource` is `"Other"`: at most 250 characters. Ignored otherwise       |

```json
{ "referralSource": "Other", "referralOther": "A poster at the library" }
```

Rules, checked in this order:

- The event must have `rsvpEnabled: true` (`400`).
- The host cannot register for their own event (`400`); they attend with [`PUT /api/events/:id/invitations/me`](#put-apieventsidinvitationsme).
- The event must be public (`403`).
- The event must not have [ended](#events-that-have-ended) (`409`).
- A user who is on the guest list already, with any `status`, cannot register (`409`): they answer their invitation instead.
- A user can register only once per event (`409`), also after being declined.

`maxGuests` is not checked here: a full event still takes registrations, and it is accepting one that needs a free spot.

Response `201`: the registration object.

Errors: `401` if nobody is logged in, `400` if `:id` is not a UUID or the body is invalid, `404` if no event has that id, and the `400`, `403` and `409` above. Show the `error` text to the user.

### `GET /api/events/:id/registrations/me`

Returns the logged-in user's own registration for an event. **Needs a login**; any user can ask, for any event.

Response `200`: the registration object, or `null` when the user has not registered:

```json
null
```

Errors: `401` if nobody is logged in, `400` if `:id` is not a UUID, `404` if no event has that id.

### `GET /api/events/:id/registrations`

Returns every registration for an event, oldest first. **Host only.**

Response `200`: an array (not wrapped in an object), empty when nobody has registered. Each entry has the registration's fields without `updatedAt`, plus the `firstName`, `lastName` and `email` of the user:

```json
[
  {
    "id": "3f2c9a10-5d7e-4b61-8a0c-9e1d2b3c4d5e",
    "eventId": "ba34b75b-bd29-4ed8-944a-31ec5d690cd8",
    "userId": "22222222-2222-4222-8222-222222222222",
    "firstName": "Grace",
    "lastName": "Hopper",
    "email": "grace@example.com",
    "referralSource": "Social Media",
    "referralOther": null,
    "status": "open",
    "createdAt": "2026-11-25T07:08:57.482Z"
  }
]
```

Registrations stay in the list after they are reviewed, and the list is returned whatever `isPublic` and `rsvpEnabled` are now, so a host who switches registration off can still review the requests that came in before.

Errors: `401` if nobody is logged in, `400` if `:id` is not a UUID, `404` if no event has that id, `403` if the logged-in user is not the host.

### `PATCH /api/events/:id/registrations/:registrationId`

The host accepts or declines a registration. **Host only.**

Request body:

```json
{ "status": "accepted" }
```

- `status` must be `"accepted"` or `"declined"`; `"open"` cannot be sent.
- Only an `open` registration can be reviewed. One that is already accepted or declined is refused with `409`.
- **Accepting** puts the user on the guest list as going: an invitation with their email and name and `status` `"accepted"` is created, or the invitation they already have becomes accepted. No email is sent. It takes a spot like any guest: when `maxGuests` guests have already accepted, it is refused with `409` and `{ "error": "This event is full" }`, and the registration stays `open`.
- **Declining** changes nothing on the guest list.
- An event that has ended can still have its open registrations reviewed.

Response `200`: the registration object with its new `status`.

Errors: `401` if nobody is logged in, `400` if an id is not a UUID or `status` is invalid, `404` if the event does not exist or has no registration with that id, `403` if the logged-in user is not the host, `409` if the registration was already reviewed or the event is full.

### `POST /api/events/:id/insights`

Has AI (DeepSeek) say how an event is doing and what the host could do about it: the "AI Event Insights" of the Analytics tab. **Host only.** No request body. Nothing is saved, and asking again gives a new answer. It takes a few seconds: show a spinner.

The AI is given everything the server knows about the event: the event itself (title, description, type, place, times, capacity, price, cost, actual revenue, whether it is public and takes registrations), every guest (status, and when they were added, emailed, answered and checked in), every registration (status, when it came in, and where the person heard of the event), and the figures worked out from those. It is given **no** names, email addresses or phone numbers of the host or the guests. Of a guest list or a list of registrations longer than 200, the newest 200 are spelled out; the totals count them all.

Response `200`:

```json
{
  "summary": "67 of 150 spots are taken two weeks before the event, and 15 registrations wait for an answer.",
  "insights": [
    {
      "title": "Open registrations need a decision",
      "observation": "15 registrations are still open, the oldest for over two weeks, and 83 spots are free.",
      "recommendation": "Review the open registrations now, starting with the oldest.",
      "priority": "high"
    }
  ]
}
```

```ts
export interface EventInsights {
  summary: string
  insights: EventInsight[] // 0 to 5, the most important first
}

export interface EventInsight {
  title: string
  observation: string
  recommendation: string
  priority: 'high' | 'medium' | 'low'
}
```

- Every text is plain text in English, never Markdown or HTML.
- A host can ask 20 times an hour, over all their events.

Errors: `401` if nobody is logged in, `400` if the id is not a UUID, `404` if the event does not exist, `403` if the logged-in user is not the host, `429` if the host has reached the limit, `502` if the AI failed or gave an answer that could not be read, `503` if the server has no AI provider (no `DEEPSEEK_API_KEY`). Show the `error` text to the user.

### `POST /api/events/:id/invitations`

Invites guests to an event and emails each new guest their link. **Host only.** The response comes once the emails have been handed to the mail provider, so it can take a few seconds.

- `:id` is the event's id (a UUID).
- **An event that has [ended](#events-that-have-ended) takes no new guests:** the request is refused with `409` and `{ "error": "This event has already ended" }`, and nobody is invited.

Request body:

```json
{
  "guests": [
    {
      "email": "grace@example.com",
      "firstName": "Grace",
      "lastName": "Hopper",
      "phone": "+1 555 010 0199"
    },
    { "email": "alan@example.com" }
  ],
  "timeZone": "America/New_York"
}
```

- `guests` must be an array of 1 to 100 objects, not an array of strings and not one comma-separated string.
- `email` is required for every guest. It is trimmed and lower-cased.
- `firstName` and `lastName` are optional, trimmed and at most 100 characters; `""` and `null` both mean "no name".
- `phone` is optional, trimmed and at most 30 characters: digits with an optional leading `+`, spaces, dots, dashes and brackets. `""` and `null` both mean "no phone number".
- `templateId` is optional: the `id` of one of the host's [email templates](#get-apiemail-templates), for the email these guests get. Left out or `null`, they get the built-in email. It is kept on each invitation (`templateId`), so emailing a guest again sends the same email. A template that is not the host's is refused with `404` and `{ "error": "Email template not found" }`, and nobody is invited.
- `timeZone` is optional: the IANA name of the zone the email shows the event's date in. Send the host's, `Intl.DateTimeFormat().resolvedOptions().timeZone`. Left out, the email shows the date in UTC.
- An email that appears twice in the request counts once (the first entry wins).
- A guest who is already invited to the event is left untouched, is not emailed again and is reported in `alreadyInvited`. This is not an error.
- **The host cannot invite themselves.** A request with the host's own email among the guests is refused with `400` and `{ "error": "You cannot invite yourself to your own event" }`, and none of its guests is invited. Leave the host out before sending.
- **Matching by email:** when a guest's email is that of a user, the invitation is in that user's account at once (`userId`). When someone creates their account later, the invitations that were waiting for their email become theirs then. Both work because a user's email is verified by their login provider and stored lower-cased, as invitation emails are.

Response `201`:

```json
{
  "invitations": [
    {
      "id": "7a1f6a52-4b53-4b0e-9a3c-0d6c1f2b9e10",
      "eventId": "ba34b75b-bd29-4ed8-944a-31ec5d690cd8",
      "email": "grace@example.com",
      "firstName": "Grace",
      "lastName": "Hopper",
      "phone": "+1 555 010 0199",
      "status": "pending",
      "token": "kq3ZcVbnT0O1p9u4mYx2Hg",
      "respondedAt": null,
      "userId": null,
      "emailSentAt": "2026-11-25T07:08:58.120Z",
      "checkedInAt": null,
      "templateId": null,
      "createdAt": "2026-11-25T07:08:57.482Z",
      "updatedAt": "2026-11-25T07:08:58.120Z"
    }
  ],
  "alreadyInvited": ["alan@example.com"]
}
```

`invitations` holds only the invitations this request created. `alreadyInvited` holds the emails that were skipped. Either can be empty.

**An email that does not go out is not an error.** The guest is invited either way and the response is still `201`; the invitation then has `emailSentAt: null`. Check it for every invitation in the response and tell the host, who can send the email again with [`POST /api/events/:id/invitations/:invitationId/send`](#post-apieventsidinvitationsinvitationidsend) or pass on the link. It happens when:

- the mail provider refuses the emails or cannot be reached;
- the host has emailed 100 guests in the last 24 hours: the guests past the limit are invited but not emailed;
- the server has no `RESEND_API_KEY` and `MAIL_FROM`, which is the default in development. The links are in the server's log.

Errors: `401` if nobody is logged in, `400` if `:id` is not a UUID, validation fails or the host's own email is among the guests, `404` if no event has that id, `403` if the logged-in user is not the host, `409` if the event has ended.

### `GET /api/events/:id/invitations`

Returns everyone invited to an event, oldest invitation first. **Host only**, because the list contains email addresses.

Response `200`:

```json
{ "invitations": [] }
```

`invitations` is an array of invitation objects; it is empty when nobody is invited. To show counts, count by `status` on the client.

Errors: `401` if nobody is logged in, `400` if `:id` is not a UUID, `404` if no event has that id, `403` if the logged-in user is not the host.

### `PUT /api/events/:id/invitations/me`

The host puts themselves on the guest list of their own event, as going. **Host only**, no body. This is how a host attends: inviting their own email is refused.

- It creates an invitation with the host's email and name, `status` `"accepted"` and `userId` the host. No email is sent.
- The host takes a spot like any guest, so it counts towards `maxGuests`. `rsvpEnabled` does not matter here.
- Sending it again changes nothing. An invitation the host already has to the event becomes `"accepted"`.
- To take the host off the list again, delete that invitation with [`DELETE /api/events/:id/invitations/:invitationId`](#delete-apieventsidinvitationsinvitationid).

Response `200`:

```json
{ "invitation": { "...": "an invitation object" } }
```

Errors: `401` if nobody is logged in, `400` if `:id` is not a UUID, `404` if no event has that id, `403` if the logged-in user is not the host, `409` with `{ "error": "This event is full" }` if `maxGuests` guests have already accepted.

### `GET /api/events/:id/invitations/me`

Returns the logged-in user's own invitation to an event: the one in their account (`userId` is their id). **Needs a login**, but not the host: any user can ask, for any event, and only ever learns about themselves.

Response `200`:

```json
{ "invitation": { "...": "an invitation object" } }
```

`invitation` is `null` when the user is not on the guest list. It is a full invitation object without `avatarUrl`, including the `token` of the user's own link, so the client can send them to `/rsvp/<token>` or answer with [`PATCH /api/invitations/:token`](#patch-apiinvitationstoken).

Errors: `401` if nobody is logged in, `400` if `:id` is not a UUID, `404` if no event has that id.

### `PATCH /api/events/:id/invitations/:invitationId`

The host checks a guest in at the event, or out again. **Host only.** The time is kept on the invitation (`checkedInAt`), so it is there on every device and after a reload.

Request body:

```json
{ "checkedIn": true }
```

- `checkedIn` is required and must be `true` or `false`. Nothing else on an invitation can be changed here.
- Only a guest with `status` `"accepted"` can be checked in; anyone else is refused with `409` and `{ "error": "Only a guest who accepted can be checked in" }`.
- `true` sets `checkedInAt` to now; `false` sets it back to `null`, for any guest.
- Sending the state the guest is already in changes nothing: a guest who is checked in keeps the time they have.
- It works before, during and after the event.
- A guest who later changes their answer to `"declined"` is not checked in any more (`checkedInAt: null`).

Response `200`:

```json
{ "invitation": { "...": "an invitation object, with checkedInAt and avatarUrl" } }
```

Errors: `401` if nobody is logged in, `400` if an id is not a UUID or `checkedIn` is not a boolean, `404` if the event does not exist or has no invitation with that id, `403` if the logged-in user is not the host, `409` if the guest has not accepted.

### `DELETE /api/events/:id/invitations/:invitationId`

Uninvites a guest. **Host only.** The guest's link stops working, and their check-in goes with the invitation.

- `:invitationId` is the `id` of the invitation, not the guest's email or `token`.

Response `204` with an **empty body**.

Errors: `401` if nobody is logged in, `400` if either id is not a UUID, `404` if the event does not exist or has no invitation with that id, `403` if the logged-in user is not the host.

### `POST /api/events/:id/invitations/:invitationId/send`

Emails a guest their invitation again: for an invitation with `emailSentAt: null`, or a guest who lost the email. **Host only.**

- `:invitationId` is the `id` of the invitation.
- The request body is optional. It can carry `timeZone`, as when inviting: `{ "timeZone": "America/New_York" }`.
- Only guests who have not answered (`status: "pending"`) can be emailed.
- Nobody is emailed about an event that has [ended](#events-that-have-ended): `409` with `{ "error": "This event has already ended" }`.
- The guest gets the same email as the first time: that of the invitation's `templateId`, or the built-in one when it is `null`.
- The same guest can be emailed once a minute, and the limit of 100 emails per host in 24 hours applies.

Response `200`: the invitation object, with the new `emailSentAt`.

Unlike inviting, this request fails when the email cannot be sent.

Errors: `401` if nobody is logged in, `400` if an id is not a UUID or `timeZone` is not a time zone, `404` if the event does not exist or has no invitation with that id, `403` if the logged-in user is not the host, `409` if the event has ended or the guest has already answered, `429` if the guest was emailed in the last minute or the host has reached the limit, `502` if the mail provider refused the email, `503` if the server is not set up to send email. Show the `error` text to the host.

### `GET /api/invitations/:token`

Returns one invitation and its event, for the page a guest lands on. **No login**, and being logged in changes nothing here.

- `:token` is the `token` of the invitation, taken from the guest's link.

Response `200`:

```json
{
  "invitation": { "id": "7a1f6a52-4b53-4b0e-9a3c-0d6c1f2b9e10", "status": "pending", "...": "..." },
  "event": { "id": "ba34b75b-bd29-4ed8-944a-31ec5d690cd8", "title": "Team Kickoff", "...": "..." }
}
```

`invitation` is a full invitation object, including the guest's `phone`, and `event` a full event object. Other guests are not included.

Errors: `404` if no invitation has that token.

### `PATCH /api/invitations/:token`

A guest accepts or declines their invitation. **No login needed.** The guest can call it again to change their answer, until the event has ended.

Request body:

| Field       | Required | Type                         | Notes                                                                              |
| ----------- | -------- | ---------------------------- | ---------------------------------------------------------------------------------- |
| `status`    | yes      | `"accepted"` or `"declined"` | `"pending"` cannot be sent                                                         |
| `firstName` | no       | string or `null`             | Left out: the name the host entered is kept                                        |
| `lastName`  | no       | string or `null`             | Trimmed, at most 100 characters; `""` means none                                   |
| `phone`     | no       | string or `null`             | Left out: the number on file is kept. Same rules as when inviting; `""` means none |

```json
{ "status": "accepted", "firstName": "Grace", "lastName": "Hopper", "phone": "+1 555 010 0199" }
```

Rules:

- If the event has [ended](#events-that-have-ended), every answer is refused with `409` and `{ "error": "This event has already ended" }`: a first answer and a changed one, accepting and declining. This is checked first.
- If the event has `rsvpEnabled: false`, every answer is refused with `409`.
- Declining clears a check-in: `checkedInAt` becomes `null`.
- If the event has a `maxGuests` and that many guests have already accepted, accepting is refused with `409`. Declining always works, and a guest who has already accepted keeps their spot.
- `email`, `eventId`, `token`, `userId`, `emailSentAt` and `checkedInAt` cannot be changed; sending them has no effect.
- **Being logged in makes no difference:** whoever holds the link answers for the invited guest, and `userId` stays what it is. An invitation is only ever in the account of the user with the invited email (see "Matching by email" under inviting guests).

Response `200`: the same shape as `GET /api/invitations/:token`, with the new `status` and `respondedAt`.

Errors: `400` if validation fails, `404` if no invitation has that token, `409` if the event has ended, is not taking responses or is full. Show the `error` text of a `409` to the guest.

### `GET /api/email-templates`

The logged-in user's email templates: invitation emails they have written, to pick from when inviting guests. **Login needed.** Guests who are invited without a template get the built-in email.

Response `200`:

```json
{
  "templates": [
    {
      "id": "5e0c1a52-9d1b-4c8e-8a3c-2f6c1f2b9e77",
      "name": "Friends",
      "subject": "Come along, {{name}}!",
      "body": "Hi {{name}},\n\nIt would be **great** to see you at {{event}}.",
      "createdAt": "2026-12-01T00:00:00.000Z",
      "updatedAt": "2026-12-02T00:00:00.000Z"
    }
  ],
  "default": {
    "subject": "{{name}}, you're invited to {{event}}",
    "body": "![A table set for you](http://localhost:5173/images.jpg)\n\n# You're invited, {{name}}!\n\nThere's a seat saved for you at **{{event}}** on {{date}}, and it wouldn't be the same without you. ..."
  },
  "placeholders": ["name", "event", "date"],
  "maxTemplates": 20,
  "aiEnabled": true
}
```

- `templates` are sorted by `name`. `[]` for a user who has none.
- **The first template is given:** the first time a user asks for their templates, they get one named `Default invitation`, with the `default` subject and body, unless they already have templates. It is theirs to change or delete; it is given once and not again after they delete it.
- `name` is what the host calls the template, to tell theirs apart. Guests never see it. Two templates may have the same name.
- `default` is a subject and body to start a new template from. It is not a template: nobody is emailed with it until it is saved as one. Its picture is a file of the client, `client/public/images.jpg`, linked at the client's address (`CLIENT_ORIGIN`).
- `maxTemplates` is how many templates one user can have.
- `aiEnabled` is whether [`POST /api/email-templates/draft`](#post-apiemail-templatesdraft) works on this server. Hide the button for it when `false`.
- `placeholders` are the names that can go in double braces, `{{name}}`, in the subject and the body. Spaces inside the braces are allowed: `{{ name }}`.
  - `{{name}}` is the guest's first name, or `there` when the invitation has none ("Hi {{name}}," reads "Hi there,").
  - `{{event}}` is the event's title.
  - `{{date}}` is when the event starts, in the host's time zone (the `timeZone` sent when inviting), e.g. `Tuesday, December 1, 2026 at 6:00 PM EST`.
- The `body` is GitHub-flavoured Markdown, rendered with [`marked`](https://marked.js.org): headings, bold, italic, strikethrough, links (bare URLs too), images (`![alt](https://…)`, shown no wider than the email), lists, quotes, code, tables and rules. A single line break stays a line break. HTML in it is kept as HTML. An image needs a full `https://` address that mail programs can reach: an image from [`POST /api/uploads`](#post-apiuploads) has one, but in development it is on `localhost`, which only the preview can show.
- The `subject` is plain text on one line.
- **What a template cannot change:** after the message, every invitation email says who invites the guest to which event, when and where, and carries the guest's link with the note under it. A template only replaces the greeting at the top and the subject.
- **Using one:** send its `id` as `templateId` to [`POST /api/events/:id/invitations`](#post-apieventsidinvitations).

Errors: `401` if nobody is logged in.

### `POST /api/email-templates`

Creates an email template for the logged-in user. **Login needed.**

Request body:

```json
{
  "name": "Friends",
  "subject": "Come along, {{name}}!",
  "body": "Hi {{name}},\n\nIt would be **great** to see you."
}
```

- `name` is required, trimmed, 1 to 60 characters.
- `subject` is required, trimmed, 1 to 150 characters.
- `body` is required, trimmed, 1 to 5000 characters of Markdown.
- A placeholder that does not exist, such as `{{venue}}`, is refused with `400`, so that it never reaches a guest as it was typed.

Response `201`: the template, as in the list.

Errors: `401` if nobody is logged in, `400` if a field is missing, empty, too long or has an unknown placeholder, `409` if the user already has 20 templates.

### `PATCH /api/email-templates/:templateId`

Changes a template of the logged-in user. **Login needed.** Send any of `name`, `subject` and `body`, with the rules of `POST`; the fields left out stay as they are. Guests who were invited with the template get the changed email when they are emailed again.

Response `200`: the template.

Errors: `401` if nobody is logged in, `400` if `:templateId` is not a UUID, no field is sent or one is invalid, `404` if the user has no template with that id (someone else's template is not found either).

### `DELETE /api/email-templates/:templateId`

Deletes a template of the logged-in user. **Login needed.** Invitations that were sent with it stay as they are, with `templateId: null`: emailing those guests again sends the built-in email.

Response `204` with no body. Errors: `401` if nobody is logged in, `400` if `:templateId` is not a UUID, `404` if the user has no template with that id.

### `POST /api/email-templates/preview`

The email a guest would get with a subject and a body, without saving or sending anything. **Login needed.** It is built by the same code as the real email, for a made-up guest named Alex and a made-up event a week from now.

Request body: `subject` and `body` as for `POST /api/email-templates`, checked the same way, and optionally `timeZone` as when inviting. No `name`.

Response `200`:

```json
{ "subject": "Come along, Alex!", "html": "<div ...>...</div>", "text": "Hi Alex,\n\n..." }
```

Show `html` in a sandboxed `<iframe srcdoc>`: it is a whole email, with its own styles. The guest's link is left out of a preview: its button leads nowhere.

Errors: `401` if nobody is logged in, `400` as for `POST /api/email-templates`.

### `POST /api/email-templates/draft`

Has AI (DeepSeek) write the message of a template from what the user asks for. **Login needed.** Nothing is saved: show the message to the user, who decides whether to use it. It can take a few seconds.

Request body:

```json
{ "prompt": "A warm, casual invitation for close friends", "currentBody": "Hi {{name}}, ..." }
```

- `prompt` is required, trimmed, 1 to 1000 characters: what the user wants, in their own words.
- `currentBody` is optional, at most 5000 characters: the message the user has now. With it they can ask for a change to it ("shorter", "more formal"). Images in it are kept in the answer, unless the user asks for them to be removed.
- Only these two go to the AI provider, nothing about the user.

Response `200`:

```json
{ "body": "Hi {{name}},\n\nI would love to see you at **{{event}}** on {{date}}. ..." }
```

- `body` is Markdown that can be saved as a template's `body` as it is: at most 5000 characters, and with no placeholders but the ones that exist. The AI adds no images of its own (one it adds anyway is taken out, as its address would be made up); the only images in `body` are those of `currentBody`.
- A user can ask 30 times an hour.

Errors: `401` if nobody is logged in, `400` if `prompt` is missing, empty or too long, `429` if the user has reached the limit, `502` if the AI failed or wrote nothing, `503` if the server has no AI provider (`aiEnabled: false`). Show the `error` text to the user.

### `POST /api/uploads`

Uploads an image file and returns the URL it is stored at. **Needs a login.** Uploading does not change any event: send the returned `url` as the `imageUrl` of `POST /api/events` or `PATCH /api/events/:id` afterwards.

- The request body is the file itself: the raw bytes, **not** JSON and **not** a `multipart/form-data` form. With `fetch`, pass the `File` from an `<input type="file">` as `body`.
- `Content-Type` must be the file's image type (`file.type`), for example `image/png`.
- Accepted: JPEG, PNG, WebP and AVIF, at most 5 MB. The server looks at the content of the file, not at its name or `Content-Type`, so a renamed GIF, SVG, HEIC or PDF is refused.

Example request:

```http
POST /api/uploads
Content-Type: image/png

<the bytes of the file>
```

Response `201`:

```json
{
  "url": "https://storage.googleapis.com/events-ai-517217-uploads/events/0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11/5b0f4f0c-2d6e-4b7a-9a52-0d6c1f2b9e10.png"
}
```

- `url` is public: anyone who has it can load the image, without a login. Use it as it is, in `imageUrl` and in `<img src>`.
- In development the URL is on the client's own origin instead, such as `http://localhost:5173/api/uploads/events/<user id>/<image id>.png`, because the server keeps the files itself when no bucket is configured (`GCS_BUCKET`).
- Every upload gets a new URL, also when the same file is sent twice.
- An upload that never ends up on an event stays stored, so upload when the user saves the form rather than when they pick the file.

Errors: `401` if nobody is logged in (checked before the file is read), `415` if the body is not an accepted image or `Content-Type` is not an image type, `413` if it is larger than 5 MB.

## Example client code

A small typed wrapper around `fetch` that handles the empty `204` response and turns error responses into exceptions:

```ts
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (response.status === 204) return undefined as T
  const body = await response.json()
  if (!response.ok) {
    const { error, details } = body as ApiError
    throw new Error(details?.length ? details.join(', ') : error)
  }
  return body as T
}

// null when nobody is logged in
export const getCurrentUser = async () => (await api<{ user: User | null }>('/auth/me')).user

export const logout = () => api<void>('/auth/logout', { method: 'POST' })

// Login is a page navigation, not a fetch: <a href={githubLoginUrl('/eventdashboard')}>
export const githubLoginUrl = (returnTo = '/') =>
  `/api/auth/github?returnTo=${encodeURIComponent(returnTo)}`
export const googleLoginUrl = (returnTo = '/') =>
  `/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`

// Throws "Authentication required" when nobody is logged in; check getCurrentUser() first.
export const createEvent = (input: CreateEventInput) =>
  api<Event>('/events', { method: 'POST', body: JSON.stringify(input) })

export const getEvent = (id: string) => api<Event>(`/events/${id}`)

// The three lists take the same query: '' for the user's own events, '/all' for those plus every
// public event, '/attending' for the events the user is going to. All need a login.
export const listEvents = (
  list: '' | '/all' | '/attending',
  query: { page?: number; pageSize?: number; status?: EventStatus; search?: string } = {},
) => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  return api<EventList>(`/events${list}?${params}`)
}

export const getEventByShareToken = (shareToken: string) =>
  api<Event>(`/events/share/${encodeURIComponent(shareToken)}`)

export const updateEvent = (id: string, input: UpdateEventInput) =>
  api<Event>(`/events/${id}`, { method: 'PATCH', body: JSON.stringify(input) })

export const deleteEvent = (id: string) => api<void>(`/events/${id}`, { method: 'DELETE' })

// `file` comes from <input type="file">. Returns the URL to send as `imageUrl`.
// Throws "The image must be 5 MB or smaller" or "The image must be a JPEG, PNG, WebP or AVIF file".
export const uploadImage = async (file: File) =>
  (
    await api<{ url: string }>('/uploads', {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file,
    })
  ).url

// Host only. Guests who were already invited come back in alreadyInvited, not as an error.
// An invitation that comes back with emailSentAt: null was stored but not emailed.
// Throws "This event has already ended" for an event that is over.
export const inviteGuests = (eventId: string, guests: GuestInput[]) =>
  api<{ invitations: Invitation[]; alreadyInvited: string[] }>(`/events/${eventId}/invitations`, {
    method: 'POST',
    body: JSON.stringify({ guests, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  })

// Host only. Throws with a message for the host when the email cannot be sent.
export const sendInvitationEmail = (eventId: string, invitationId: string) =>
  api<Invitation>(`/events/${eventId}/invitations/${invitationId}/send`, {
    method: 'POST',
    body: JSON.stringify({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  })

export const getInvitations = async (eventId: string) =>
  (await api<{ invitations: Invitation[] }>(`/events/${eventId}/invitations`)).invitations

// Host only: the host puts themselves on the guest list as going. removeInvitation undoes it.
export const attendOwnEvent = (eventId: string) =>
  api<{ invitation: Invitation }>(`/events/${eventId}/invitations/me`, { method: 'PUT' })

export const removeInvitation = (eventId: string, invitationId: string) =>
  api<void>(`/events/${eventId}/invitations/${invitationId}`, { method: 'DELETE' })

// Host only: checks a guest in at the event (true) or out again (false).
// Throws "Only a guest who accepted can be checked in" for anyone else.
export const setGuestCheckedIn = async (
  eventId: string,
  invitationId: string,
  checkedIn: boolean,
) =>
  (
    await api<{ invitation: Invitation }>(`/events/${eventId}/invitations/${invitationId}`, {
      method: 'PATCH',
      body: JSON.stringify({ checkedIn }),
    })
  ).invitation

// Any logged-in user: their own invitation to the event, or null when they are not invited.
export const getMyInvitation = async (eventId: string) =>
  (await api<{ invitation: Invitation | null }>(`/events/${eventId}/invitations/me`)).invitation

// A logged-in user asks to attend a public event. Throws with a message for the user when it
// is refused: "Only public events take registrations", "This event has already ended", ...
export const register = (
  eventId: string,
  input: { referralSource?: ReferralSource; referralOther?: string } = {},
) =>
  api<Registration>(`/events/${eventId}/registrations`, {
    method: 'POST',
    body: JSON.stringify(input),
  })

// null when the user has not registered.
export const getMyRegistration = (eventId: string) =>
  api<Registration | null>(`/events/${eventId}/registrations/me`)

// Host only.
export const getRegistrations = (eventId: string) =>
  api<RegistrationWithUser[]>(`/events/${eventId}/registrations`)

// Host only. Throws "This event is full" when accepting needs a spot that is not there.
export const reviewRegistration = (
  eventId: string,
  registrationId: string,
  status: 'accepted' | 'declined',
) =>
  api<Registration>(`/events/${eventId}/registrations/${registrationId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })

// For the guest's page. No login needed; `token` comes from the URL of the guest's link.
export const getInvitation = (token: string) =>
  api<InvitationWithEvent>(`/invitations/${encodeURIComponent(token)}`)

// Throws "This event is full", "This event is not taking responses" or "This event has already
// ended" when the answer is refused.
export const answerInvitation = (
  token: string,
  answer: {
    status: 'accepted' | 'declined'
    firstName?: string | null
    lastName?: string | null
    phone?: string | null
  },
) =>
  api<InvitationWithEvent>(`/invitations/${encodeURIComponent(token)}`, {
    method: 'PATCH',
    body: JSON.stringify(answer),
  })
```

Form inputs give you strings, so convert them before sending:

```ts
// date = "2026-12-01" from <input type="date">, time = "18:00" from <input type="time">
const startsAt = new Date(`${date}T${time}`).toISOString()

// The end is optional. An end time without an end date is on the day the event starts.
const endsAt = endTime ? new Date(`${endDate || date}T${endTime}`).toISOString() : null

// "ada@example.com, grace@example.com" from a textarea, for inviteGuests()
const guests = guestText
  .split(',')
  .map((email) => email.trim())
  .filter(Boolean)
  .map((email) => ({ email }))

// "" or "50" from <input type="number">
const maxGuests = capacityText === '' ? null : Number(capacityText)
const admissionPrice = priceText === '' ? null : Number(priceText)

// <input type="checkbox">
const isPublic = publicCheckbox.checked
```

How the create-event form maps to the API:

| Form field              | API field                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------ |
| Event Title             | `title`                                                                              |
| Description             | `description`                                                                        |
| Start Date + Start Time | `startsAt` (combined, see above). Required, and not in the past                      |
| End Date + End Time     | `endsAt` (combined, see above). Optional: `null` when left empty                     |
| Location                | `location`. Optional                                                                 |
| Event Type              | `eventType`                                                                          |
| Image                   | `imageUrl`: upload the file with `POST /api/uploads` first, then send its `url`      |
| Invite Guests           | Not an event field: call `POST /api/events/:id/invitations` after creating the event |
| Maximum Guest Capacity  | `maxGuests`. Optional: `null` (no limit) when left empty                             |
| Admission Price         | `admissionPrice`. Optional: `null` when left empty                                   |
| Public Event            | `isPublic`                                                                           |
| Guest Registration      | `rsvpEnabled`                                                                        |

## Keeping this file up to date

Update this file whenever an endpoint or a validation rule changes. The source of truth is:

- Routes: `src/app.ts`, `src/routes/auth.ts`, `src/routes/events.ts`, `src/routes/invitations.ts`, `src/routes/email-templates.ts`, `src/routes/uploads.ts`, `src/routes/health.ts`
- Which routes need a login: the ones with `requireAuth` (`src/middleware/require-auth.ts`)
- Registrations: their routes are in `src/routes/events.ts`, next to the events'
- Input validation: `src/schemas/events-schema.ts`, `src/schemas/invitations-schema.ts`, `src/schemas/registrations-schema.ts`, `src/schemas/email-templates-schema.ts`, `src/schemas/auth-schema.ts`
- Business rules: `src/services/events-service.ts`, `src/services/invitations-service.ts`, `src/services/registrations-service.ts`, `src/services/email-templates-service.ts`, `src/services/event-insights-service.ts`, `src/services/auth-service.ts`, `src/services/uploads-service.ts`
- Writing a message with AI: what the model is told in `src/ai/invitation-message.ts`, how it is asked in `src/ai/index.ts`
- AI insights of an event: what the model is given in `src/services/event-insights-data-service.ts`, what it is told and how its answer is read in `src/ai/event-insights.ts`
- Invitation emails: what they say in `src/mail/invitation-email.ts`, the hosts' own templates in `src/mail/email-template.ts` and `src/mail/markdown.ts`, how they are sent in `src/mail/index.ts`
- Uploaded images: which files are accepted in `src/storage/image-type.ts`, where they are kept in `src/storage/index.ts`
- GitHub and Google specifics: `src/auth/oauth-providers.ts`
- Error responses: `src/middleware/error-handler.ts`
- Database columns: `src/db/schema.ts`
