# Instantly API v2: verified notes

Verified on 2026-12-09 from the official docs at https://developer.instantly.ai/api-reference
(per-endpoint pages that embed the OpenAPI spec at https://api.instantly.ai/openapi/api_v2.json).
`https://developer.instantly.ai/api/v2` returns 404; the reference above is the live documentation.

Anything marked **UNVERIFIED** must be confirmed before code depends on it.

## Base URL, auth, limits

- Base: `https://api.instantly.ai/api/v2`
- Auth header: `Authorization: Bearer <INSTANTLY_API_KEY>`
- Errors: 401 bad key, 402, 403 missing scope, 404, 429 rate limited (`Retry-After` seconds on list emails).
- Workspace-wide limit (v1 + v2, all keys): 100 requests/second **and** 6,000 requests/minute.
- `GET /emails`: 20 requests/minute; bulk body reads capped at 3,000/hour and 10,000/day for new keys.
- Pagination (campaigns, emails): `limit` (1-100) + `starting_after`; response has `items` + `next_starting_after`.

## Endpoints used by ff-agents

| Purpose | Method + path | Key inputs | Key outputs |
|---|---|---|---|
| List campaigns | `GET /campaigns` | `limit`, `starting_after`, `search`, `status` | `items[]`, `next_starting_after` |
| Get campaign | `GET /campaigns/{id}` | | `id`, `name`, `status`, `campaign_schedule`, `timestamp_created`, `timestamp_updated` |
| Campaign analytics | `GET /campaigns/analytics` | `id` (one campaign) or repeated `ids`, `start_date`, `end_date` (YYYY-MM-DD) | **top-level JSON array** of `{campaign_id, campaign_name, campaign_status, leads_count, contacted_count, emails_sent_count, reply_count, reply_count_unique, reply_count_automatic, link_click_count, bounced_count, unsubscribed_count, total_opportunities, ...}` |
| Get email | `GET /emails/{id}` | | Email object (below) |
| List emails | `GET /emails` | `campaign_id`, `search` (`thread:<thread_id>` for a thread, or a lead email), `email_type` (`received`/`sent`/`manual`), `is_unread`, `lead`, `eaccount`, `latest_of_thread`, `min_timestamp_created`, `sort_order` | `items[]`, `next_starting_after` |
| Reply | `POST /emails/reply` | `reply_to_uuid` (id of the email being answered), `eaccount`, `subject`, `body: {text?, html?}`; optional `additional_recipients`, `cc_address_email_list`, `bcc_address_email_list` | Email object. 400 may carry `display_message` and `send_outcome_unknown` |
| Get lead | `GET /leads/{id}` | | `email`, `first_name`, `last_name`, `company_name`, `job_title`, `campaign`, `status`, `lt_interest_status`, `payload` |
| Update interest | `POST /leads/update-interest-status` | `lead_email`, `interest_value` (number or null), optional `campaign_id` | 202 `{message}` (background job) |
| Blocklist | `POST /block-lists-entries` | `bl_value` (email or domain); no other fields allowed | `id`, `bl_value`, `is_domain` |
| Create webhook | `POST /webhooks` | `target_hook_url`, `campaign` (null = all), `name`, `event_type`, `headers` (object of custom headers) | `id`, `status` (1 active, -1 error) |
| Test webhook | `POST /webhooks/{id}/test` | | `success`, `message`, `status_code`, `response_time_ms`, `error` |

### Email object (fields we read)

`id`, `thread_id`, `campaign_id`, `lead`, `lead_id`, `eaccount`, `from_address_email`,
`to_address_email_list` (comma-separated string), `subject`, `body` (`{text, html}`),
`timestamp_email`, `timestamp_created`, `ue_type` (1 sent from campaign, 2 received, 3 sent, 4 scheduled),
`is_auto_reply`, `is_unread`, `i_status`, `message_id`.

### Enums

- Campaign `status`: 0 Draft, 1 Active, 2 Paused, 3 Completed, 4 Running Subsequences, -99 Account Suspended, -1 Accounts Unhealthy, -2 Bounce Protect.
- Lead `status`: 1 Active, 2 Paused, 3 Completed, -1 Bounced, -2 Unsubscribed, -3 Skipped.
- `interest_value` / `lt_interest_status`: 1 Interested, 2 Meeting Booked, 3 Meeting Completed, 4 Won, 0 Out of Office, -1 Not Interested, -2 Wrong Person, -3 Lost, -4 No Show. `null` resets to "Lead".

## Design consequences

1. **No `to` field on reply.** The reply goes to the sender of the email named in `reply_to_uuid`.
   Check V9 therefore re-fetches that email and requires `from_address_email == lead_email`,
   `eaccount` in its `to_address_email_list`, and the `eaccount` domain in `SENDING_DOMAIN_ALLOWLIST`.
   We never pass `additional_recipients`, `cc_address_email_list` or `bcc_address_email_list`.
2. **Ambiguous send failures.** When a reply returns 400 with `send_outcome_unknown: true`, the send is
   marked `unknown` and never retried automatically; the thread is re-read first.
3. **Webhook auth.** Instantly does not sign webhooks. We set a custom header via `headers`
   (`X-FF-Webhook-Secret: <WEBHOOK_SHARED_SECRET>`) and compare it timing-safely.
4. **Threads.** There is no `thread_id` filter; use `search=thread:<thread_id>`.
5. **Interest updates are async (202)** and, without `campaign_id`, change every matching lead in the workspace.
   We always pass `campaign_id`.
6. **Rate limits.** The shared limiter caps the whole client at well under 100/s and 6,000/min, with a separate
   20/min bucket for `GET /emails`.

## Webhook event `reply_received`

Generic payload (one schema for all events). Always present: `timestamp`, `event_type`, `workspace`,
`campaign_id`, `campaign_name`. For reply events: `lead_email`, `email_account`, `unibox_url`, `step`,
`variant`, `is_first`, `email_id` (the id to pass as `reply_to_uuid`), `reply_subject`, `reply_text`,
`reply_html`, `reply_text_snippet`. Lead custom fields may appear as extra keys.

Dedupe key: `email_id`.

## UNVERIFIED (must be confirmed before M3)

- **A real `reply_received` sample.** The prompt requires capturing one with Instantly's webhook test
  (`POST /webhooks/{id}/test`) against a real endpoint. This needs the API key and a reachable URL.
  Until then `app/api/webhooks.py` parses only the documented fields above and keeps the raw payload.
- **Event name conflict.** The webhook guide lists `auto_reply_received` and `link_clicked`; the create-webhook
  enum lists `email_link_clicked` and no `auto_reply_received`. We subscribe with `reply_received` only, from the enum.
- **Scopes** for `update-interest-status` and `campaigns/analytics` are not stated on their pages.
- The full OpenAPI `paths` section was not read end to end.
