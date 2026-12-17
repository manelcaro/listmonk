// package notifs is a special singleton, stateful globally accessible package
// that handles sending out arbitrary notifications to the admin and users.
// It's initialized once in the main package and is accessed globally across
// other packages.
package notifs

import (
	"bytes"
	"errors"
	"html/template"
	"log"
	"net/textproto"
	"regexp"
	"strings"
	"sync"
	txttpl "text/template"

	"github.com/knadh/listmonk/internal/messenger/email"
	"github.com/knadh/listmonk/models"
)

const (
	TplImport           = "import-status"
	TplCampaignStatus   = "campaign-status"
	TplSubscriberOptin  = "subscriber-optin"
	TplSubscriberData   = "subscriber-data"
	TplSubscriberManage = "subscriber-manage"
	TplForgotPassword   = "forgot-password"
	TplVerifyEmail      = "verify-email"
)

type FuncPush func(msg models.Message) error
type FuncNotif func(toEmails []string, subject, tplName string, data any, headers textproto.MIMEHeader) error
type FuncNotifSystem func(subject, tplName string, data any, headers textproto.MIMEHeader) error

type Opt struct {
	FromEmail    string
	SystemEmails []string
	ContentType  string
}

type Notifs struct {
	mu   sync.RWMutex
	em   *email.Emailer
	push func(models.Message) error
	lo   *log.Logger

	opt Opt
}

var (
	errNoMessenger = errors.New("no e-mail messenger")
	reTitle        = regexp.MustCompile(`(?s)<title\s*data-i18n\s*>(.+?)</title>`)

	Tpls    *template.Template
	TxtTpls *txttpl.Template
	no      *Notifs
)

// Initialize returns a new Notifs instance.
func Initialize(opt Opt, tpls *template.Template, txtTpls *txttpl.Template, em *email.Emailer, lo *log.Logger) {
	if no != nil {
		lo.Fatal("notifs already initialized")
	}

	Tpls = tpls
	TxtTpls = txtTpls
	no = &Notifs{
		opt: opt,
		em:  em,
		lo:  lo,
	}
}

// SetPush sends every notification through fn. fn must use the messenger that is active at call time.
func SetPush(fn func(models.Message) error) {
	if no == nil {
		return
	}
	no.mu.Lock()
	no.push = fn
	no.mu.Unlock()
}

// Update changes the sender, the admin recipients, and the e-mail messenger.
func Update(from string, emails []string, em *email.Emailer) {
	if no == nil {
		return
	}
	no.mu.Lock()
	no.opt.FromEmail = from
	no.opt.SystemEmails = append([]string(nil), emails...)
	if em != nil {
		no.em = em
	}
	no.mu.Unlock()
}

// NotifySystem sends out an e-mail notification to the admin emails.
func NotifySystem(subject, tplName string, data any, hdr textproto.MIMEHeader) error {
	return Notify(no.opt.SystemEmails, subject, tplName, data, hdr)
}

// Notify sends out an e-mail notification.
func Notify(toEmails []string, subject, tplName string, data any, hdr textproto.MIMEHeader) error {
	if no == nil {
		return nil
	}
	no.mu.RLock()
	opt := no.opt
	em := no.em
	push := no.push
	lo := no.lo
	no.mu.RUnlock()

	if len(toEmails) == 0 {
		return nil
	}

	var buf bytes.Buffer
	if err := Tpls.ExecuteTemplate(&buf, tplName, data); err != nil {
		lo.Printf("error compiling notification template '%s': %v", tplName, err)
		return err
	}
	body := buf.Bytes()

	var bufAlt bytes.Buffer
	tplNameText := tplName + "-text"
	if TxtTpls != nil && TxtTpls.Lookup(tplNameText) != nil {
		if err := TxtTpls.ExecuteTemplate(&bufAlt, tplNameText, data); err != nil {
			lo.Printf("error compiling notification template '%s': %v", tplNameText, err)
			return err
		}
	}
	altBody := bufAlt.Bytes()

	subject, body = GetTplSubject(subject, body)

	m := models.Message{
		Messenger:   email.MessengerName,
		ContentType: opt.ContentType,
		From:        opt.FromEmail,
		To:          toEmails,
		Subject:     subject,
		Body:        body,
		Headers:     hdr,
		AltBody:     altBody,
	}

	// Send the message through the messenger that is active now.
	var err error
	if push != nil {
		err = push(m)
	} else if em != nil {
		err = em.Push(m)
	} else {
		err = errNoMessenger
	}
	if err != nil {
		lo.Printf("error sending admin notification (%s): %v", subject, err)
		return err
	}

	return nil
}

// GetTplSubject extracts any custom i18n subject rendered in the given rendered
// template body. If it's not found, the incoming subject and body are returned.
func GetTplSubject(subject string, body []byte) (string, []byte) {
	m := reTitle.FindSubmatch(body)
	if len(m) != 2 {
		return subject, body
	}

	return strings.TrimSpace(string(m[1])), reTitle.ReplaceAll(body, []byte(""))
}
