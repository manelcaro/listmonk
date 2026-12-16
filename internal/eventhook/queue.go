package eventhook

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/jmoiron/sqlx"
)

const (
	SubscriptionChanged   = "subscription.changed"
	SubscriberBlocklisted = "subscriber.blocklisted"
	BounceRecorded        = "bounce.recorded"
	CampaignStatus        = "campaign.status"

	callTimeout = 10 * time.Second
	pollEvery   = 2 * time.Second
)

// retryWaits is the delay after each failed send: 10s, 30s, 2m, 5m.
// The fifth failure deletes the row.
var retryWaits = []time.Duration{
	10 * time.Second,
	30 * time.Second,
	2 * time.Minute,
	5 * time.Minute,
}

// RetryWait returns the delay before the next send after failures failed attempts.
// The boolean is false when the row should be deleted.
func RetryWait(failures int) (time.Duration, bool) {
	if failures < 1 || failures > len(retryWaits) {
		return 0, false
	}
	return retryWaits[failures-1], true
}

// Queue stores outbound events and posts them to the configured URL.
type Queue struct {
	db      *sqlx.DB
	enabled bool
	url     string
	client  *http.Client
	mu      sync.RWMutex
	log     *log.Logger
}

// Opt configures a Queue. Enabled and URL are read once, at process start.
type Opt struct {
	DB      *sqlx.DB
	Enabled bool
	URL     string
	Log     *log.Logger
}

// New returns a queue. A nil logger is replaced with the standard logger.
func New(opt Opt) *Queue {
	lo := opt.Log
	if lo == nil {
		lo = log.Default()
	}
	return &Queue{
		db:      opt.DB,
		enabled: opt.Enabled,
		url:     opt.URL,
		client:  &http.Client{Timeout: callTimeout},
		log:     lo,
	}
}

func (q *Queue) allow() bool {
	q.mu.RLock()
	defer q.mu.RUnlock()
	return q.enabled && q.url != "" && URLOk(q.url)
}

// Update changes whether events are posted and the destination URL.
func (q *Queue) Update(enabled bool, url string) {
	q.mu.Lock()
	q.enabled = enabled
	q.url = url
	q.mu.Unlock()
}

// Enqueue inserts one event when the webhook is enabled and the URL is valid.
// It does nothing otherwise. A failure to insert is logged and not returned:
// the change that produced the event is already stored.
func (q *Queue) Enqueue(event string, data map[string]any) {
	if q == nil || !q.allow() || data == nil {
		return
	}
	payload, err := json.Marshal(data)
	if err != nil {
		q.log.Printf("error encoding event webhook %s: %v", event, err)
		return
	}
	if _, err := q.db.Exec(`
		INSERT INTO listmonk.lm_event_webhooks (event, payload, status, attempts, next_attempt)
		VALUES ($1, $2::jsonb, 'pending', 0, NOW())`, event, payload); err != nil {
		q.log.Printf("error queueing event webhook %s: %v", event, err)
	}
}

type row struct {
	ID        string    `db:"id"`
	Event     string    `db:"event"`
	Payload   []byte    `db:"payload"`
	Attempts  int       `db:"attempts"`
	CreatedAt time.Time `db:"created_at"`
}

// Run posts due events until ctx is cancelled.
func (q *Queue) Run(ctx context.Context) {
	tick := time.NewTicker(pollEvery)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			q.tick()
		}
	}
}

func (q *Queue) tick() {
	if !q.allow() {
		return
	}
	var rows []row
	if err := q.db.Select(&rows, `
		SELECT id::text, event, payload, attempts, created_at
		FROM listmonk.lm_event_webhooks
		WHERE status = 'pending' AND next_attempt <= NOW()
		ORDER BY next_attempt
		LIMIT 20`); err != nil {
		q.log.Printf("error reading event webhooks: %v", err)
		return
	}
	for _, r := range rows {
		q.deliver(r)
	}
}

func (q *Queue) deliver(r row) {
	if err := q.post(r); err != nil {
		q.fail(r, err)
		return
	}
	if _, err := q.db.Exec(`UPDATE listmonk.lm_event_webhooks SET status = 'sent' WHERE id = $1::uuid`, r.ID); err != nil {
		q.log.Printf("error marking event webhook %s sent: %v", r.ID, err)
	}
}

func (q *Queue) endpoint() string {
	q.mu.RLock()
	defer q.mu.RUnlock()
	return q.url
}

func (q *Queue) post(r row) error {
	body, err := json.Marshal(map[string]any{
		"event_id":    r.ID,
		"event":       r.Event,
		"occurred_at": r.CreatedAt.UTC().Format(time.RFC3339),
		"data":        json.RawMessage(r.Payload),
	})
	if err != nil {
		return fmt.Errorf("encoding body: %w", err)
	}

	req, err := http.NewRequest(http.MethodPost, q.endpoint(), bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "listmonk")

	resp, err := q.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return nil
}

func (q *Queue) fail(r row, cause error) {
	failures := r.Attempts + 1
	msg := cause.Error()
	if len(msg) > 500 {
		msg = msg[:500]
	}
	wait, again := RetryWait(failures)
	if !again {
		q.log.Printf("event webhook %s %s dropped after %d attempts: %s", r.ID, r.Event, failures, msg)
		if _, err := q.db.Exec(`DELETE FROM listmonk.lm_event_webhooks WHERE id = $1::uuid`, r.ID); err != nil {
			q.log.Printf("error deleting event webhook %s: %v", r.ID, err)
		}
		return
	}
	if _, err := q.db.Exec(`
		UPDATE listmonk.lm_event_webhooks
		SET attempts = $2, next_attempt = NOW() + make_interval(secs => $3), last_error = $4
		WHERE id = $1::uuid`, r.ID, failures, int(wait.Seconds()), msg); err != nil {
		q.log.Printf("error rescheduling event webhook %s: %v", r.ID, err)
	}
}
