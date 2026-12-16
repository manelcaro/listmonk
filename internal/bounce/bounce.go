package bounce

import (
	"errors"
	"log"
	"sync"
	"time"

	"github.com/jmoiron/sqlx"
	"github.com/knadh/listmonk/internal/bounce/mailbox"
	"github.com/knadh/listmonk/internal/bounce/webhooks"
	"github.com/knadh/listmonk/models"
)

// Mailbox represents a POP/IMAP mailbox client that can scan messages and pass
// them to a given channel.
type Mailbox interface {
	Scan(limit int, ch chan models.Bounce) error
}

// Opt represents bounce processing options.
type Opt struct {
	MailboxEnabled  bool        `json:"mailbox_enabled"`
	MailboxType     string      `json:"mailbox_type"`
	Mailbox         mailbox.Opt `json:"mailbox"`
	WebhooksEnabled bool        `json:"webhooks_enabled"`
	SES             struct {
		Enabled   bool
		TopicARNs []string
	}
	AzureEnabled            bool   `json:"azure_enabled"`
	AzureSharedSecret       string `json:"azure_shared_secret"`
	AzureSharedSecretHeader string `json:"azure_shared_secret_header"`
	Sendgrid                struct {
		Enabled bool
		Key     string
	}
	Postmark struct {
		Enabled  bool
		Username string
		Password string
	}
	ForwardEmail struct {
		Enabled bool
		Key     string
	}
	Lettermint struct {
		Enabled bool
		Key     string
	}

	RecordBounceCB func(models.Bounce) error
}

// Manager handles e-mail bounces.
type Manager struct {
	queue        chan models.Bounce
	mailbox      Mailbox
	SES          *webhooks.SES
	Azure        *webhooks.Azure
	Sendgrid     *webhooks.Sendgrid
	Postmark     *webhooks.Postmark
	Forwardemail *webhooks.Forwardemail
	Lettermint   *webhooks.Lettermint
	queries      *Queries
	opt          Opt
	mu           sync.Mutex
	scanning     bool
	started      bool
	pending      *Opt
	log          *log.Logger
}

// Queries contains the queries.
type Queries struct {
	DB          *sqlx.DB
	RecordQuery *sqlx.Stmt
}

// New returns a new instance of the bounce manager.
func New(opt Opt, q *Queries, lo *log.Logger) (*Manager, error) {
	m := &Manager{
		opt:     opt,
		queries: q,
		queue:   make(chan models.Bounce, 1000),
		log:     lo,
	}

	// Is there a mailbox?
	if opt.MailboxEnabled {
		switch opt.MailboxType {
		case "pop":
			m.mailbox = mailbox.NewPOP(opt.Mailbox, lo)
		default:
			return nil, errors.New("unknown bounce mailbox type")
		}
	}

	if opt.WebhooksEnabled {
		if opt.SES.Enabled {
			m.SES = webhooks.NewSES(opt.SES.TopicARNs)
		}
		if opt.AzureEnabled {
			m.Azure = webhooks.NewAzure(opt.AzureSharedSecret, opt.AzureSharedSecretHeader)
		}

		if opt.Sendgrid.Enabled {
			sg, err := webhooks.NewSendgrid(opt.Sendgrid.Key)
			if err != nil {
				lo.Printf("error initializing sendgrid webhooks: %v", err)
			} else {
				m.Sendgrid = sg
			}
		}

		if opt.Postmark.Enabled {
			m.Postmark = webhooks.NewPostmark(opt.Postmark.Username, opt.Postmark.Password)
		}

		if opt.ForwardEmail.Enabled {
			fe := webhooks.NewForwardemail([]byte(opt.ForwardEmail.Key))
			m.Forwardemail = fe
		}

		if opt.Lettermint.Enabled {
			m.Lettermint = webhooks.NewLettermint([]byte(opt.Lettermint.Key))
		}
	}

	return m, nil
}

// Run is a blocking function that listens for bounce events from webhooks and or mailboxes
// and executes them on the DB.
func (m *Manager) Run() {
	m.mu.Lock()
	if m.opt.MailboxEnabled && !m.started {
		m.started = true
		go m.runMailboxScanner()
	}
	m.mu.Unlock()

	for b := range m.queue {
		if b.CreatedAt.IsZero() {
			b.CreatedAt = time.Now()
		}

		if err := m.opt.RecordBounceCB(b); err != nil {
			continue
		}
	}
}

// Update applies bounce settings. A scan already in progress finishes with the
// previous settings. The new settings apply when that scan returns. A failure
// at that point is logged by the scanner.
func (m *Manager) Update(opt Opt) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.scanning {
		cp := opt
		m.pending = &cp
		return nil
	}
	if err := m.apply(opt); err != nil {
		return err
	}
	if opt.MailboxEnabled && !m.started {
		m.started = true
		go m.runMailboxScanner()
	}
	return nil
}

func (m *Manager) apply(opt Opt) error {
	m.opt = opt
	m.mailbox = nil
	m.SES = nil
	m.Azure = nil
	m.Sendgrid = nil
	m.Postmark = nil
	m.Forwardemail = nil
	m.Lettermint = nil

	if opt.MailboxEnabled {
		switch opt.MailboxType {
		case "pop":
			m.mailbox = mailbox.NewPOP(opt.Mailbox, m.log)
		default:
			return errors.New("unknown bounce mailbox type")
		}
	}
	if opt.WebhooksEnabled {
		if opt.SES.Enabled {
			m.SES = webhooks.NewSES(opt.SES.TopicARNs)
		}
		if opt.AzureEnabled {
			m.Azure = webhooks.NewAzure(opt.AzureSharedSecret, opt.AzureSharedSecretHeader)
		}
		if opt.Sendgrid.Enabled {
			sg, err := webhooks.NewSendgrid(opt.Sendgrid.Key)
			if err != nil {
				m.log.Printf("error initializing sendgrid webhooks: %v", err)
			} else {
				m.Sendgrid = sg
			}
		}
		if opt.Postmark.Enabled {
			m.Postmark = webhooks.NewPostmark(opt.Postmark.Username, opt.Postmark.Password)
		}
		if opt.ForwardEmail.Enabled {
			m.Forwardemail = webhooks.NewForwardemail([]byte(opt.ForwardEmail.Key))
		}
		if opt.Lettermint.Enabled {
			m.Lettermint = webhooks.NewLettermint([]byte(opt.Lettermint.Key))
		}
	}
	return nil
}

// runMailboxScanner runs a blocking loop that scans the mailbox at given intervals.
func (m *Manager) runMailboxScanner() {
	for {
		m.mu.Lock()
		enabled := m.opt.MailboxEnabled && m.mailbox != nil
		box := m.mailbox
		host := m.opt.Mailbox.Host
		if enabled {
			m.scanning = true
		}
		m.mu.Unlock()

		if enabled {
			m.log.Printf("scanning bounce mailbox %s", host)
			if err := box.Scan(1000, m.queue); err != nil {
				m.log.Printf("error scanning bounce mailbox: %v", err)
			}
		}

		m.mu.Lock()
		m.scanning = false
		pend := m.pending
		m.pending = nil
		sleep := m.opt.Mailbox.ScanInterval
		m.mu.Unlock()
		if pend != nil {
			if err := m.apply(*pend); err != nil {
				m.log.Printf("error applying bounce settings: %v", err)
			}
		}
		if sleep <= 0 {
			sleep = time.Minute
		}
		time.Sleep(sleep)
	}
}

// Record records a new bounce event given the subscriber's email or UUID.
func (m *Manager) Record(b models.Bounce) error {
	m.queue <- b
	return nil
}
