package main

import (
	"context"
	"fmt"
	"io"
	"log"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/providers/env"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/listmonk/internal/auth"
	"github.com/knadh/listmonk/internal/bounce"
	"github.com/knadh/listmonk/internal/buflog"
	"github.com/knadh/listmonk/internal/captcha"
	"github.com/knadh/listmonk/internal/core"
	"github.com/knadh/listmonk/internal/eventhook"
	"github.com/knadh/listmonk/internal/events"
	"github.com/knadh/listmonk/internal/i18n"
	"github.com/knadh/listmonk/internal/manager"
	"github.com/knadh/listmonk/internal/media"
	"github.com/knadh/listmonk/internal/messenger/email"
	"github.com/knadh/listmonk/internal/notifs"
	"github.com/knadh/listmonk/internal/subimporter"
	"github.com/knadh/listmonk/internal/throttle"
	"github.com/knadh/listmonk/models"
	"github.com/knadh/paginator/v2"
	"github.com/knadh/stuffbin"
	"github.com/labstack/echo/v5"
)

// App contains the "global" shared components, controllers and fields.
type App struct {
	cfg          *Config
	urlCfg       *UrlConfig
	fs           stuffbin.FileSystem
	db           *sqlx.DB
	queries      *models.Queries
	core         *core.Core
	manager      *manager.Manager
	messengers   []manager.Messenger
	emailMsgr    manager.Messenger
	importer     *subimporter.Importer
	auth         *auth.Auth
	media        media.Store
	bounce       *bounce.Manager
	captcha      *captcha.Captcha
	i18n         *i18n.I18n
	pg           *paginator.Paginator
	events       *events.Events
	log          *log.Logger
	bufLog       *buflog.BufLog
	hub          *settingsHub
	eventsQueue  *eventhook.Queue
	echo         *echo.Echo
	updateStop   chan struct{}
	uploadRoutes map[string]struct{}

	about         about
	fnOptinNotify func(models.Subscriber, []int) (int, error)

	// Used for throttling actions (eg: sending confirmation emails) to prevent abuse.
	throttle *throttle.Throttle

	// Channel for passing reload signals.
	chReload chan os.Signal

	// Global variable that stores the state indicating that a restart is required
	// after a settings update.
	needsRestart bool

	// First time installation with no user records in the DB. Needs user setup.
	needsUserSetup bool

	// Global state that stores data on an available remote update.
	update *AppUpdate
	sync.Mutex
}

var (
	// Buffered log writer for storing N lines of log entries for the UI.
	evStream = events.New()
	bufLog   = buflog.New(5000)
	lo       = log.New(io.MultiWriter(os.Stdout, bufLog, evStream.ErrWriter()), "", log.Ldate|log.Ltime|log.Lmicroseconds|log.Lshortfile)

	ko      = koanf.New(".")
	fs      stuffbin.FileSystem
	db      *sqlx.DB
	queries *models.Queries

	// Compile-time variables.
	buildString   string
	versionString string

	// If this is set in build ldflags and static assets (*.sql, config.toml.sample)
	// are not embedded (in make dist), this path is looked up. The default value, when not
	// overridden by build flags, is relative to the CWD at runtime.
	appDir string = "."
)

func initApp() {
	// Initialize commandline flags.
	initFlags(ko)

	// Display version.
	if ko.Bool("version") {
		fmt.Println(buildString)
		os.Exit(0)
	}

	lo.Println(buildString)

	// Generate new config.
	if ko.Bool("new-config") {
		path := ko.Strings("config")[0]
		if err := newConfigFile(path); err != nil {
			lo.Println(err)
			os.Exit(1)
		}
		lo.Printf("generated %s. Edit and run --install", path)
		os.Exit(0)
	}

	// Load config files to pick up the database settings first.
	initConfigFiles(ko.Strings("config"), ko)

	// Load environment variables and merge into the loaded config.
	// LISTMONK_foo__bar -> foo.bar (double underscore becomes dot for nested config)
	// LISTMONK_static_dir -> static-dir (top-level keys with underscore become hyphen for CLI flags)
	if err := ko.Load(env.Provider("LISTMONK_", ".", func(s string) string {
		key := strings.ToLower(strings.TrimPrefix(s, "LISTMONK_"))
		key = strings.Replace(key, "__", ".", -1)
		// Only convert underscore to hyphen for top-level keys (CLI flags like static-dir, i18n-dir)
		// Nested config keys (containing dots) keep underscores (e.g., db.ssl_mode)
		if !strings.Contains(key, ".") {
			key = strings.Replace(key, "_", "-", -1)
		}
		return key
	}), nil); err != nil {
		lo.Fatalf("error loading config from env: %v", err)
	}

	// Connect to the database.
	db = initDB()

	// Initialize the embedded filesystem with static assets.
	fs = initFS(appDir, ko.String("static-dir"), ko.String("i18n-dir"))

	if ko.Bool("install") || ko.Bool("upgrade") {
		lo.Fatal("database installation and upgrades are done by listmonk-deploy, not by this program")
	}

	// Check if the DB schema is installed.
	if ok, err := checkSchema(db); err != nil {
		log.Fatalf("error checking schema in DB: %v", err)
	} else if !ok {
		lo.Fatal("the database does not appear to be setup. Use the listmonk-deploy installer.")
	}

	// Schema changes are applied by listmonk-deploy before this process starts.

	// Read the SQL queries from the queries file.
	qMap := readQueries(queryFilePath, fs)

	// Load settings from DB.
	if q, ok := qMap["get-settings"]; ok {
		initSettings(q.Query, db, ko)
	}

	// Prepare queries.
	qSrc = cloneQueries(qMap)
	queries = prepareQueries(qMap, db, ko)
}

func mustMedia(ko *koanf.Koanf) media.Store {
	m, err := initMediaStore(ko)
	if err != nil {
		lo.Fatal(err)
	}
	return m
}

func mustMessengers() []manager.Messenger {
	smtp, err := initSMTPMessengers()
	if err != nil {
		lo.Fatal(err)
	}
	post, err := initPostbackMessengers(ko)
	if err != nil {
		lo.Fatal(err)
	}
	return append(smtp, post...)
}

func main() {
	initApp()

	var (
		// Initialize static global config.
		cfg = initConstConfig(ko)

		// Initialize static URL config.
		urlCfg = initUrlConfig(ko)

		// Initialize i18n language map.
		i18n = initI18n(ko.MustString("app.lang"), fs)

		// Initialize the media store.
		media = mustMedia(ko)

		fbOptinNotify = makeOptinNotifyHook(currentUnsubHeader, urlCfg, queries, i18n)

		// Crud core.
		core = initCore(fbOptinNotify, queries, db, i18n, ko)

		// Initialize all messengers, SMTP and postback.
		msgrs = mustMessengers()

		// Campaign manager.
		mgr = initCampaignManager(msgrs, queries, urlCfg, core, media, i18n, ko)

		// Bulk importer.
		importer = initImporter(queries, db, core, i18n, ko)

		// Initialize the auth manager.
		hasUsers, auth = initAuth(core, db.DB, ko)

		// Initialize the webhook/POP3 bounce processor.
		bounce *bounce.Manager

		emailMsgr *email.Emailer

		chReload = make(chan os.Signal, 1)
	)

	// Initialize the bounce manager that processes bounces from webhooks and
	// POP3 mailbox scanning.
	if ko.Bool("bounce.enabled") {
		bounce = initBounceManager(core.RecordBounce, queries.RecordBounce, lo, ko)
	}

	// Assign the default `email` messenger to the app.
	for _, m := range msgrs {
		if m.Name() == email.MessengerName {
			emailMsgr = m.(*email.Emailer)
		}
	}

	// Initialize the global admin/sub e-mail notifier.
	initNotifs(fs, i18n, emailMsgr, urlCfg, ko)
	notifs.SetPush(func(msg models.Message) error {
		return mgr.PushMessenger(email.MessengerName, msg)
	})

	// Initialize and cache tx templates in memory.
	initTxTemplates(mgr, core)

	// Initialize the bounce manager that processes bounces from webhooks and
	// POP3 mailbox scanning.
	if ko.Bool("bounce.enabled") {
		go bounce.Run()
	}

	// Outbound events. The URL and the switch are read at startup; saving
	// settings reloads the process when no campaign is running.
	eventCtx, stopEvents := context.WithCancel(context.Background())
	eventQueue := eventhook.New(eventhook.Opt{
		DB:      db,
		Enabled: ko.Bool("events.webhook_enabled"),
		URL:     ko.String("events.webhook_url"),
		Log:     lo,
	})
	core.SetEventFunc(eventQueue.Enqueue)
	go eventQueue.Run(eventCtx)

	// Start cronjobs.
	initCron(core, db)

	set, err := core.GetSettings()
	if err != nil {
		lo.Fatal(err)
	}
	live = &settingsHub{
		cur:  set,
		cfg:  cfg,
		urls: urlCfg,
		mgr: managerFromKo(manager.Config{
			ScanInterval:  time.Second * 5,
			ScanCampaigns: !ko.Bool("passive"),
		}),
		consts: constantsFromKo(),
	}
	mgr.SetOnIdle(func() { _ = live.promote() })
	bindLive(core, mgr)

	// Start the campaign manager workers. The campaign batches (fetch from DB, push out
	// messages) get processed at the specified interval.
	go mgr.Run()

	// =========================================================================
	// Initialize the App{} with all the global shared components, controllers and fields.
	app := &App{
		cfg:        cfg,
		urlCfg:     urlCfg,
		fs:         fs,
		db:         db,
		queries:    queries,
		core:       core,
		manager:    mgr,
		messengers: msgrs,
		emailMsgr:  emailMsgr,
		importer:   importer,
		auth:       auth,
		media:      media,
		bounce:     bounce,
		captcha:    initCaptcha(),
		i18n:       i18n,
		log:        lo,
		events:     evStream,
		bufLog:     bufLog,

		throttle: throttle.New(10*time.Minute, 5000),

		pg: paginator.New(paginator.Opt{
			DefaultPerPage: 20,
			MaxPerPage:     50,
			NumPageNums:    10,
			PageParam:      "page",
			PerPageParam:   "per_page",
			AllowAll:       true,
		}),

		fnOptinNotify: fbOptinNotify,
		about:         initAbout(queries, db),
		chReload:      chReload,
		hub:           live,
		eventsQueue:   eventQueue,

		// If there are no users, then the app needs to prompt for new user setup.
		needsUserSetup: !hasUsers,
	}
	live.app = app
	app.registerSettingsSubs()

	// Star the update checker.
	if ko.Bool("app.check_updates") {
		app.updateStop = make(chan struct{})
		go app.checkUpdates(versionString, time.Hour*24, app.updateStop)
	}

	// Start the app server.
	srv := initHTTPServer(cfg, urlCfg, i18n, fs, app)

	// =========================================================================
	// Wait for the reload signal with a callback to gracefully shut down resources.
	// The `wait` channel is passed to awaitReload to wait for the callback to finish
	// within N seconds, or do a force reload.
	signal.Notify(chReload, syscall.SIGHUP)

	closerWait := make(chan bool)
	<-awaitReload(chReload, closerWait, func() {
		stopEvents()

		// Stop the HTTP server.
		ctx, cancel := context.WithTimeout(context.Background(), 1*time.Second)
		defer cancel()
		srv.Shutdown(ctx)

		// Close the campaign manager.
		mgr.Close()

		// Close the DB pool.
		db.Close()

		// Close the messenger pool.
		for _, m := range app.messengers {
			m.Close()
		}

		// Signal the close.
		closerWait <- true
	})
}
