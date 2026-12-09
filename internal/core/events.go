package core

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/listmonk/internal/eventhook"
	"github.com/knadh/listmonk/models"
)

// EventFunc receives one outbound event after the database write has succeeded.
type EventFunc func(event string, data map[string]any)

type eventRow struct {
	Kind           string `db:"kind"`
	SubscriberUUID string `db:"subscriber_uuid"`
	Email          string `db:"email"`
	ListUUID       string `db:"list_uuid"`
	Status         string `db:"status"`
	CampaignUUID   string `db:"campaign_uuid"`
	Source         string `db:"source"`
	Blocklisted    bool   `db:"blocklisted"`
}

// SetEventFunc registers the outbound event queue. A nil function disables it.
func (c *Core) SetEventFunc(fn EventFunc) {
	c.events = fn
}

func (c *Core) emit(event string, data map[string]any) {
	if c.events == nil || data == nil {
		return
	}
	c.events(event, data)
}

func (c *Core) emitRows(rows []eventRow) {
	for _, r := range rows {
		switch r.Kind {
		case "blocklisted":
			c.emit(eventhook.SubscriberBlocklisted, map[string]any{
				"subscriber_uuid": r.SubscriberUUID,
				"email":           r.Email,
			})
		case "subscription":
			data := map[string]any{
				"subscriber_uuid": r.SubscriberUUID,
				"email":           r.Email,
				"list_uuid":       r.ListUUID,
				"status":          r.Status,
			}
			if r.CampaignUUID != "" {
				data["campaign_uuid"] = r.CampaignUUID
			}
			c.emit(eventhook.SubscriptionChanged, data)
		case "bounce":
			data := map[string]any{
				"subscriber_uuid": r.SubscriberUUID,
				"email":           r.Email,
				"type":            r.Status,
				"source":          r.Source,
			}
			if r.CampaignUUID != "" {
				data["campaign_uuid"] = r.CampaignUUID
			}
			c.emit(eventhook.BounceRecorded, data)
			if r.Blocklisted {
				c.emit(eventhook.SubscriberBlocklisted, map[string]any{
					"subscriber_uuid": r.SubscriberUUID,
					"email":           r.Email,
				})
			}
		}
	}
}

func (c *Core) scanEvents(stmt *sqlx.Stmt, args ...any) error {
	var rows []eventRow
	if err := stmt.Select(&rows, args...); err != nil {
		return err
	}
	c.emitRows(rows)
	return nil
}

func (c *Core) emitSubscriberDiff(before, after models.Subscriber) {
	if after.UUID == "" {
		return
	}
	if before.Status != models.SubscriberStatusBlockListed && after.Status == models.SubscriberStatusBlockListed {
		c.emit(eventhook.SubscriberBlocklisted, map[string]any{
			"subscriber_uuid": after.UUID,
			"email":           after.Email,
		})
	}

	prev := map[string]string{}
	for _, l := range before.ParsedLists() {
		if l.UUID != "" {
			prev[l.UUID] = l.SubscriptionStatus
		}
	}
	next := map[string]bool{}
	for _, l := range after.ParsedLists() {
		if l.UUID == "" {
			continue
		}
		next[l.UUID] = true
		if prev[l.UUID] != l.SubscriptionStatus {
			c.emit(eventhook.SubscriptionChanged, map[string]any{
				"subscriber_uuid": after.UUID,
				"email":           after.Email,
				"list_uuid":       l.UUID,
				"status":          l.SubscriptionStatus,
			})
		}
	}
	for id, status := range prev {
		if next[id] || status == models.SubscriptionStatusUnsubscribed {
			continue
		}
		c.emit(eventhook.SubscriptionChanged, map[string]any{
			"subscriber_uuid": after.UUID,
			"email":           after.Email,
			"list_uuid":       id,
			"status":          models.SubscriptionStatusUnsubscribed,
		})
	}
}

// EmitCampaignStatus queues a campaign status event for a finished, paused, or cancelled campaign.
func (c *Core) EmitCampaignStatus(id int, status string) {
	if c.events == nil {
		return
	}
	switch status {
	case models.CampaignStatusFinished, models.CampaignStatusPaused, models.CampaignStatusCancelled:
	default:
		return
	}
	cm, err := c.GetCampaign(id, "", "")
	if err != nil {
		c.log.Printf("error loading campaign %d for event webhook: %v", id, err)
		return
	}
	c.emit(eventhook.CampaignStatus, map[string]any{
		"campaign_uuid": cm.UUID,
		"status":        status,
		"sent":          cm.Sent,
		"to_send":       cm.ToSend,
	})
}
