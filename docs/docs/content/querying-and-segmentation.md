# Querying and segmenting subscribers

listmonk allows the writing of partial Postgres SQL expressions to query, filter, and segment subscribers.

## Database fields

These are the fields in the subscriber database that can be queried. The subscribers table is `listmonk.lm_subscribers`, and an expression names its fields with the `lm_subscribers.` prefix.

| Field                       | Description                                                                                         |
| --------------------------- | --------------------------------------------------------------------------------------------------- |
| `lm_subscribers.uuid`       | The randomly generated unique ID of the subscriber                                                  |
| `lm_subscribers.email`      | E-mail ID of the subscriber                                                                         |
| `lm_subscribers.name`       | Name of the subscriber                                                                              |
| `lm_subscribers.status`     | Status of the subscriber (`enabled`, `disabled`, `blocklisted`)                                     |
| `lm_subscribers.attribs`    | Map of arbitrary attributes represented as JSON. Accessed via the `->` and `->>` Postgres operator. |
| `lm_subscribers.created_at` | Timestamp when the subscriber was first added                                                       |
| `lm_subscribers.updated_at` | Timestamp when the subscriber was modified                                                          |

## Sample attributes

Here's a sample JSON map of attributes assigned to an imaginary subscriber.

```json
{
  "city": "Bengaluru",
  "likes_tea": true,
  "spoken_languages": ["English", "Malayalam"],
  "projects": 3,
  "stack": {
    "frameworks": ["echo", "go"],
    "languages": ["go", "python"],
    "preferred_language": "go"
  }
}
```

![listmonk screenshot](images/edit-subscriber.png)

## Sample SQL query expressions

![listmonk](images/query-subscribers.png)

#### Find a subscriber by e-mail

```sql
-- Exact match
lm_subscribers.email = 'some@domain.com'

-- Partial match to find e-mails that end in @domain.com.
lm_subscribers.email LIKE '%@domain.com'

```

#### Find a subscriber by name

```sql
-- Find all subscribers whose name starts with John.
lm_subscribers.email LIKE 'John%'

```

#### Multiple conditions

```sql
-- Find all Johns who have been blocklisted.
lm_subscribers.email LIKE 'John%' AND lm_subscribers.status = 'blocklisted'
```

#### Querying subscribers who viewed the campaign email

```sql
-- Find all subscribers who viewed the campaign email.
EXISTS(SELECT 1 FROM listmonk.lm_campaign_views WHERE lm_campaign_views.subscriber_id=lm_subscribers.id AND lm_campaign_views.campaign_id=<put_id_of_campaign>)
```

#### Querying attributes

```sql
-- The ->> operator returns the value as text. Find all subscribers
-- who live in Bengaluru and have done more than 3 projects.
-- Here 'projects' is cast into an integer so that we can apply the
-- numerical operator >
lm_subscribers.attribs->>'city' = 'Bengaluru' AND
    (lm_subscribers.attribs->>'projects')::INT > 3
```

#### Querying nested attributes

```sql
-- Find all blocklisted subscribers who like to drink tea, can code Python
-- and prefer coding Go.
--
-- The -> operator returns the value as a structure. Here, the "languages" field
-- The ? operator checks for the existence of a value in a list.
lm_subscribers.status = 'blocklisted' AND
    (lm_subscribers.attribs->>'likes_tea')::BOOLEAN = true AND
    lm_subscribers.attribs->'stack'->'languages' ? 'python' AND
    lm_subscribers.attribs->'stack'->>'preferred_language' = 'go'

```

To learn how to write SQL expressions to do advanced querying on JSON attributes, refer to the Postgres [JSONB documentation](https://www.postgresql.org/docs/11/functions-json.html).
