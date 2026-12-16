package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"path"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/gdgvda/cron"
	"github.com/jmoiron/sqlx"
	"github.com/knadh/goyesql/v2"
	"github.com/knadh/koanf/providers/confmap"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/listmonk/internal/auth"
	"github.com/knadh/listmonk/internal/bounce"
	"github.com/knadh/listmonk/internal/bounce/mailbox"
	"github.com/knadh/listmonk/internal/captcha"
	"github.com/knadh/listmonk/internal/core"
	"github.com/knadh/listmonk/internal/manager"
	"github.com/knadh/listmonk/internal/media"
	"github.com/knadh/listmonk/internal/messenger/email"
	"github.com/knadh/listmonk/internal/notifs"
	"github.com/knadh/listmonk/internal/urlsign"
	"github.com/knadh/listmonk/models"
	"github.com/labstack/echo/v5"
)

// live is the process-wide settings hub. It is set before requests are served.
var live *settingsHub

var (
	qSrc      goyesql.Queries
	jobCron   *cron.Cron
	slowEntry cron.ID
)

// currentUnsubHeader reads the unsubscribe-header flag from the live settings.
func currentUnsubHeader() bool {
	if live == nil {
		return ko.Bool("privacy.unsubscribe_header")
	}
	return live.view().Privacy.UnsubHeader
}

func bindLive(co *core.Core, mgr *manager.Manager) {
	co.SetConstants(func() core.Constants { return live.constants() })
	mgr.SetSettings(func() manager.Config { return live.managerConfig() })
	mgr.SetSigner(func() *urlsign.Signer { return live.urlsNow().Signer })
	mgr.SetOnIdle(func() { _ = live.promote() })
}

type settingsSub struct {
	keys []string
	fn   func(changed []string) error
}

// settingsHub keeps the configuration readers use and the shadow saved while
// a campaign is still running.
type settingsHub struct {
	mu      sync.RWMutex
	applyMu sync.Mutex
	cur     models.Settings
	shadow *models.Settings
	cfg    *Config
	urls   *UrlConfig
	consts core.Constants
	mgr    manager.Config
	subs   []settingsSub
	app    *App
}

func (h *settingsHub) view() Config {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return *h.cfg
}

func (h *settingsHub) urlsNow() UrlConfig {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return *h.urls
}

func (h *settingsHub) constants() core.Constants {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.consts
}

func (h *settingsHub) managerConfig() manager.Config {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.mgr
}

func (a *App) view() Config {
	if a != nil && a.hub != nil {
		return a.hub.view()
	}
	if live != nil {
		return live.view()
	}
	if a != nil && a.cfg != nil {
		return *a.cfg
	}
	return Config{}
}

func (a *App) urls() UrlConfig {
	if a != nil && a.hub != nil {
		return a.hub.urlsNow()
	}
	if live != nil {
		return live.urlsNow()
	}
	if a != nil && a.urlCfg != nil {
		return *a.urlCfg
	}
	return UrlConfig{}
}

// publish stores next. When a campaign is running, next waits in the shadow
// and the bool is true. Otherwise the settings are applied before returning.
func (h *settingsHub) publish(next models.Settings, running bool) (bool, error) {
	h.mu.Lock()
	if running {
		cp := next
		h.shadow = &cp
		h.mu.Unlock()
		return true, nil
	}
	prev := h.cur
	h.mu.Unlock()
	return false, h.apply(prev, next)
}

// promote applies a shadow once no campaign is running.
func (h *settingsHub) promote() error {
	if h.app != nil && h.app.manager != nil && h.app.manager.HasRunningCampaigns() {
		return nil
	}
	h.mu.Lock()
	if h.shadow == nil {
		h.mu.Unlock()
		return nil
	}
	next := *h.shadow
	h.shadow = nil
	prev := h.cur
	h.mu.Unlock()
	if h.app != nil && h.app.manager != nil && h.app.manager.HasRunningCampaigns() {
		h.mu.Lock()
		cp := next
		h.shadow = &cp
		h.mu.Unlock()
		return nil
	}
	if err := h.apply(prev, next); err != nil {
		lo.Printf("error applying settings after campaigns: %v", err)
		return err
	}
	return nil
}

func (h *settingsHub) apply(prev, next models.Settings) error {
	h.applyMu.Lock()
	defer h.applyMu.Unlock()
	changed := diffSettings(prev, next)
	if err := loadSettingsKo(next); err != nil {
		return err
	}
	cfg := initConstConfig(ko)
	urls := initUrlConfig(ko)
	consts := constantsFromKo()
	mgr := managerFromKo(h.managerConfig())

	h.mu.Lock()
	*h.cfg = *cfg
	*h.urls = *urls
	h.consts = consts
	h.mgr = mgr
	h.cur = next
	subs := append([]settingsSub(nil), h.subs...)
	h.mu.Unlock()

	for _, s := range subs {
		mine := matchKeys(changed, s.keys)
		if len(mine) == 0 {
			continue
		}
		if err := s.fn(mine); err != nil {
			return err
		}
	}
	return nil
}

func loadSettingsKo(s models.Settings) error {
	b, err := json.Marshal(s)
	if err != nil {
		return err
	}
	var flat map[string]any
	if err := json.Unmarshal(b, &flat); err != nil {
		return err
	}
	return ko.Load(confmap.Provider(flat, "."), nil)
}

func diffSettings(a, b models.Settings) []string {
	ab, _ := json.Marshal(a)
	bb, _ := json.Marshal(b)
	var am, bm map[string]json.RawMessage
	_ = json.Unmarshal(ab, &am)
	_ = json.Unmarshal(bb, &bm)
	seen := map[string]struct{}{}
	var out []string
	for k, va := range am {
		seen[k] = struct{}{}
		if !bytes.Equal(va, bm[k]) {
			out = append(out, k)
		}
	}
	for k := range bm {
		if _, ok := seen[k]; !ok {
			out = append(out, k)
		}
	}
	sort.Strings(out)
	return out
}

func matchKeys(changed, want []string) []string {
	var out []string
	for _, c := range changed {
		for _, w := range want {
			if c == w || strings.HasPrefix(c, w+".") {
				out = append(out, c)
				break
			}
		}
	}
	return out
}

func constantsFromKo() core.Constants {
	var actions map[string]struct {
		Count  int
		Action string
	}
	_ = ko.Unmarshal("bounce.actions", &actions)
	return core.Constants{
		SendOptinConfirmation: ko.Bool("app.send_optin_confirmation"),
		CacheSlowQueries:      ko.Bool("app.cache_slow_queries"),
		BounceActions:         actions,
	}
}

func managerFromKo(prev manager.Config) manager.Config {
	u := initUrlConfig(ko)
	return manager.Config{
		BatchSize:             ko.Int("app.batch_size"),
		Concurrency:           ko.Int("app.concurrency"),
		MessageRate:           ko.Int("app.message_rate"),
		MaxSendErrors:         ko.Int("app.max_send_errors"),
		FromEmail:             getDefaultFromEmail(ko),
		IndividualTracking:    ko.Bool("privacy.individual_tracking"),
		DisableTracking:       ko.Bool("privacy.disable_tracking"),
		UnsubURL:              u.UnsubURL,
		ManageURL:             u.ManageURL,
		OptinURL:              u.OptinURL,
		LinkTrackURL:          u.LinkTrackURL,
		ViewTrackURL:          u.ViewTrackURL,
		MessageURL:            u.MessageURL,
		ArchiveURL:            u.ArchiveURL,
		RootURL:               u.RootURL,
		UnsubHeader:           ko.Bool("privacy.unsubscribe_header"),
		SlidingWindow:         ko.Bool("app.message_sliding_window"),
		SlidingWindowDuration: ko.Duration("app.message_sliding_window_duration"),
		SlidingWindowRate:     ko.Int("app.message_sliding_window_rate"),
		ScanInterval:          prev.ScanInterval,
		ScanCampaigns:         prev.ScanCampaigns,
	}
}

func (a *App) registerSettingsSubs() {
	h := a.hub
	h.app = a
	h.subs = []settingsSub{
		{keys: []string{"app.lang", "app.root_url", "app.logo_url", "app.favicon_url", "security.signed_links"}, fn: a.applyLanguage},
		{keys: []string{"privacy.individual_tracking"}, fn: a.applyTracking},
		{keys: []string{"smtp", "messengers", "app.concurrency"}, fn: a.applyMessengers},
		{keys: []string{"upload", "security.captcha", "privacy.domain_blocklist", "privacy.domain_allowlist", "app.from_email", "app.notify_emails", "events.webhook_enabled", "events.webhook_url"}, fn: a.applyServices},
		{keys: []string{"security.oidc", "security.session_duration", "bounce"}, fn: a.applyAuthBounce},
		{keys: []string{"app.cache_slow_queries", "app.cache_slow_queries_interval", "app.check_updates"}, fn: a.applyCron},
		{keys: []string{"upload", "app.root_url"}, fn: a.applyRoutes},
	}
}

func (a *App) applyLanguage(changed []string) error {
	lang := ko.String("app.lang")
	b, err := a.fs.Read("/i18n/en.json")
	if err != nil {
		return err
	}
	if err := a.i18n.Replace(b); err != nil {
		return err
	}
	if lang != "" && lang != "en" {
		overlay, err := a.fs.Read(fmt.Sprintf("/i18n/%s.json", lang))
		if err != nil {
			return err
		}
		if err := a.i18n.Load(overlay); err != nil {
			return err
		}
	}
	return nil
}

func (a *App) applyTracking(changed []string) error {
	return rebuildTracking(a.core, a.db, ko.Bool("privacy.individual_tracking"))
}

func (a *App) applyMessengers(changed []string) error {
	smtp, err := initSMTPMessengers()
	if err != nil {
		return err
	}
	post, err := initPostbackMessengers(ko)
	if err != nil {
		return err
	}
	all := append(smtp, post...)
	next := map[string]manager.Messenger{}
	for _, m := range all {
		next[m.Name()] = m
	}
	a.manager.ReplaceMessengers(next)
	for _, m := range all {
		if m.Name() == email.MessengerName {
			a.emailMsgr = m
		}
	}
	a.manager.SetConcurrency(ko.Int("app.concurrency"))
	return nil
}

func (a *App) applyServices(changed []string) error {
	store, err := initMediaStore(ko)
	if err != nil {
		return err
	}
	a.media = store

	var opt captcha.Opt
	if err := ko.Unmarshal("security.captcha", &opt); err != nil {
		return err
	}
	a.captcha.SetOpt(opt)
	a.importer.SetDomains(ko.Strings("privacy.domain_blocklist"), ko.Strings("privacy.domain_allowlist"))

	var em *email.Emailer
	if e, ok := a.emailMsgr.(*email.Emailer); ok {
		em = e
	}
	notifs.Update(getDefaultFromEmail(ko), ko.Strings("app.notify_emails"), em)
	if a.eventsQueue != nil {
		a.eventsQueue.Update(ko.Bool("events.webhook_enabled"), ko.String("events.webhook_url"))
	}
	return nil
}

func (a *App) applyAuthBounce(changed []string) error {
	cfg := auth.OIDCConfig{
		Enabled:           ko.Bool("security.oidc.enabled"),
		Logout:            ko.Bool("security.oidc.logout"),
		VerifyEmail:       ko.Bool("security.oidc.verify_email"),
		ProviderURL:       ko.String("security.oidc.provider_url"),
		ClientID:          ko.String("security.oidc.client_id"),
		ClientSecret:      ko.String("security.oidc.client_secret"),
		AutoCreateUsers:   ko.Bool("security.oidc.auto_create_users"),
		DefaultUserRoleID: ko.Int("security.oidc.default_user_role_id"),
		DefaultListRoleID: ko.Int("security.oidc.default_list_role_id"),
		RedirectURL:       ko.String("security.oidc.redirect_url"),
	}
	if err := a.auth.ApplyOIDC(cfg); err != nil {
		return err
	}
	if d, err := time.ParseDuration(ko.String("security.session_duration")); err == nil {
		a.auth.SetSessionDuration(d)
	}
	if a.bounce != nil {
		if err := a.bounce.Update(bounceOptFromKo()); err != nil {
			return err
		}
	}
	return nil
}

func (a *App) applyCron(changed []string) error {
	if jobCron != nil && slowEntry != 0 {
		jobCron.Remove(slowEntry)
		slowEntry = 0
	}
	if ko.Bool("app.cache_slow_queries") && jobCron != nil {
		schedule, err := parseCronString(ko.String("app.cache_slow_queries_interval"))
		if err != nil {
			return err
		}
		id, err := jobCron.Schedule(schedule, func() {
			lo.Println("refreshing slow query cache")
			_ = a.core.RefreshMatViews(true)
			lo.Println("done refreshing slow query cache")
		})
		if err != nil {
			return err
		}
		slowEntry = id
		jobCron.Start()
	}
	a.syncUpdateChecker(ko.Bool("app.check_updates"))
	return nil
}

func (a *App) applyRoutes(changed []string) error {
	a.mountUploads()
	return nil
}

func (a *App) mountUploads(mw ...echo.MiddlewareFunc) {
	if a == nil || a.echo == nil {
		return
	}
	if a.uploadRoutes == nil {
		a.uploadRoutes = map[string]struct{}{}
	}
	provider := ko.String("upload.provider")
	fsURI := ko.String("upload.filesystem.upload_uri")
	publicURL := ko.String("upload.s3.public_url")
	var route string
	switch {
	case provider == media.ProviderFilesystem && fsURI != "":
		route = fsURI
	case provider == media.ProviderS3 && strings.HasPrefix(publicURL, "/"):
		route = path.Join(publicURL, "/:filepath")
	default:
		return
	}
	if _, ok := a.uploadRoutes[route]; ok {
		return
	}
	a.uploadRoutes[route] = struct{}{}
	if provider == media.ProviderFilesystem {
		a.echo.Static(fsURI, ko.String("upload.filesystem.upload_path"), mw...)
		return
	}
	a.echo.GET(route, a.ServeS3Media, mw...)
}

func (a *App) syncUpdateChecker(enabled bool) {
	if !enabled {
		if a.updateStop != nil {
			close(a.updateStop)
			a.updateStop = nil
		}
		return
	}
	if a.updateStop != nil {
		return
	}
	stop := make(chan struct{})
	a.updateStop = stop
	go a.checkUpdates(versionString, time.Hour*24, stop)
}

func bounceOptFromKo() bounce.Opt {
	opt := bounce.Opt{
		WebhooksEnabled: ko.Bool("bounce.webhooks_enabled"),
		SES: struct {
			Enabled   bool
			TopicARNs []string
		}{
			ko.Bool("bounce.ses.enabled"),
			ko.Strings("bounce.ses.topic_arns"),
		},
		AzureEnabled:            ko.Bool("bounce.azure.enabled"),
		AzureSharedSecret:       ko.String("bounce.azure.shared_secret"),
		AzureSharedSecretHeader: ko.String("bounce.azure.shared_secret_header"),
		Sendgrid: struct {
			Enabled bool
			Key     string
		}{
			ko.Bool("bounce.sendgrid.enabled"),
			ko.String("bounce.sendgrid.key"),
		},
		Postmark: struct {
			Enabled  bool
			Username string
			Password string
		}{
			ko.Bool("bounce.postmark.enabled"),
			ko.String("bounce.postmark.username"),
			ko.String("bounce.postmark.password"),
		},
		ForwardEmail: struct {
			Enabled bool
			Key     string
		}{
			ko.Bool("bounce.forwardemail.enabled"),
			ko.String("bounce.forwardemail.key"),
		},
		Lettermint: struct {
			Enabled bool
			Key     string
		}{
			ko.Bool("bounce.lettermint.enabled"),
			ko.String("bounce.lettermint.key"),
		},
	}
	for _, b := range ko.Slices("bounce.mailboxes") {
		if !b.Bool("enabled") {
			continue
		}
		var box mailbox.Opt
		if err := b.UnmarshalWithConf("", &box, koanf.UnmarshalConf{Tag: "json"}); err != nil {
			lo.Printf("error reading bounce mailbox config: %v", err)
			break
		}
		opt.MailboxType = b.String("type")
		opt.MailboxEnabled = true
		opt.Mailbox = box
		break
	}
	return opt
}

func cloneQueries(src goyesql.Queries) goyesql.Queries {
	out := goyesql.Queries{}
	for k, v := range src {
		if v == nil {
			continue
		}
		cp := *v
		out[k] = &cp
	}
	return out
}

func rebuildTracking(co *core.Core, db *sqlx.DB, individual bool) error {
	qMap := cloneQueries(qSrc)
	applyTracking(qMap, individual)
	fresh := &models.Queries{}
	set := func(name string, dest **sqlx.Stmt) error {
		q := qMap[name]
		if q == nil {
			return fmt.Errorf("missing query %s", name)
		}
		stmt, err := db.Preparex(q.Query)
		if err != nil {
			return err
		}
		*dest = stmt
		return nil
	}
	if err := set("get-campaign-view-counts", &fresh.GetCampaignViewCounts); err != nil {
		return err
	}
	if err := set("get-campaign-click-counts", &fresh.GetCampaignClickCounts); err != nil {
		return err
	}
	if err := set("get-campaign-link-counts", &fresh.GetCampaignLinkCounts); err != nil {
		return err
	}
	if err := set("get-campaign-total-view-counts", &fresh.GetCampaignTotalViewCounts); err != nil {
		return err
	}
	if err := set("get-campaign-total-click-counts", &fresh.GetCampaignTotalClickCounts); err != nil {
		return err
	}
	if err := set("get-list-view-counts", &fresh.GetListViewCounts); err != nil {
		return err
	}
	if err := set("get-list-click-counts", &fresh.GetListClickCounts); err != nil {
		return err
	}
	if err := set("get-list-bounce-counts", &fresh.GetListBounceCounts); err != nil {
		return err
	}
	if err := set("get-list-link-counts", &fresh.GetListLinkCounts); err != nil {
		return err
	}
	if err := set("get-list-total-view-counts", &fresh.GetListTotalViewCounts); err != nil {
		return err
	}
	if err := set("get-list-total-click-counts", &fresh.GetListTotalClickCounts); err != nil {
		return err
	}
	co.SwapTracking(fresh)
	return nil
}
