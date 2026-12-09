# Outbound events

listmonk can POST a JSON body to one URL when a subscriber, a subscription, a bounce, or a campaign changes. The switch and the URL are in Settings → General, under Outbound webhook.

The request is sent only when the switch is on and the URL is an absolute `http` or `https` address with no username or password in it. Saving the settings reloads the process when no campaign is running. While a campaign is running, the new value waits for the next reload.

Events that happen while the switch is off are not stored.

## Request

`POST` with `Content-Type: application/json` and `User-Agent: listmonk`. A response in the 2xx range marks the event sent. Anything else is retried.

```json
{
  "event_id": "9b1c0e3a-1d2e-4f5a-8b6c-7d8e9f0a1b2c",
  "event": "subscription.changed",
  "occurred_at": "2026-12-09T18:00:00Z",
  "data": {}
}
```

`event_id` is stable across retries. A receiver that already applied that id ignores the repeat.

The first send happens when the event is queued. After a failure the waits are 10 seconds, 30 seconds, 2 minutes, and 5 minutes. Each call waits at most 10 seconds. If the send at 5 minutes also fails, listmonk writes one line to its log, with the `event_id` and the error, and deletes the event. The failure is not stored in a table.

## Events

### `subscription.changed`

A subscriber's status on one list became `unconfirmed`, `confirmed`, or `unsubscribed`.

| Field | Description |
| --- | --- |
| `subscriber_uuid` | Subscriber UUID |
| `email` | Subscriber e-mail |
| `list_uuid` | List UUID |
| `status` | `unconfirmed`, `confirmed`, or `unsubscribed` |
| `campaign_uuid` | Present when the change comes from a campaign unsubscribe link |

### `subscriber.blocklisted`

The subscriber status became `blocklisted`.

| Field | Description |
| --- | --- |
| `subscriber_uuid` | Subscriber UUID |
| `email` | Subscriber e-mail |

A bounce whose action blocklists the subscriber sends this event and `bounce.recorded`.

### `bounce.recorded`

A bounce was stored for a subscriber.

| Field | Description |
| --- | --- |
| `subscriber_uuid` | Subscriber UUID |
| `email` | Subscriber e-mail |
| `campaign_uuid` | Campaign UUID, when the bounce names one |
| `type` | `hard`, `soft`, or `complaint` |
| `source` | Where the bounce was recorded, for example `ses` or `api` |

### `campaign.status`

The campaign became `finished`, `paused`, or `cancelled`.

| Field | Description |
| --- | --- |
| `campaign_uuid` | Campaign UUID |
| `status` | `finished`, `paused`, or `cancelled` |
| `sent` | Messages handed to the messenger |
| `to_send` | Messages selected for the campaign |

`sent` is not a delivery receipt. Opens, clicks, and bounce totals stay on the analytics API.
