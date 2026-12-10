package main

import (
	"net/http"
	"net/url"
	"regexp"
	"strconv"

	"github.com/knadh/listmonk/internal/auth"
	"github.com/labstack/echo/v5"
	"github.com/labstack/echo/v5/middleware"
)

const (
	// stdInputMaxLen is the maximum allowed length for a standard input field.
	stdInputMaxLen = 2000

	// URIs.
	uriAdmin = "/admin"
)

type okResp struct {
	Data any `json:"data"`
}

var (
	reUUID = regexp.MustCompile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
)

// registerHandlers registers HTTP handlers.
func initHTTPHandlers(e *echo.Echo, a *App) {
	e.HTTPErrorHandler = a.handleHTTPErr

	// Configure CORS middleware if domains are configured.
	if corsOrigins := trustedURLsToCORSOrigins(a.cfg.Security.TrustedURLs); len(corsOrigins) > 0 {
		e.Use(middleware.CORSWithConfig(middleware.CORSConfig{
			AllowOrigins: corsOrigins,
			AllowHeaders: []string{echo.HeaderOrigin, echo.HeaderContentType, echo.HeaderAccept, echo.HeaderAuthorization},
		}))
	}

	// =================================================================
	// Authenticated /api/* handlers.
	{
		var (
			// Permission check middleware.
			pm = a.auth.Perm

			// Attach a middleware to the group that checks for auth.
			g = e.Group("", a.auth.Middleware, func(next echo.HandlerFunc) echo.HandlerFunc {
				return func(c *echo.Context) error {
					u := c.Get(auth.UserHTTPCtxKey)

					// On no-auth, respond with a JSON error.
					if err, ok := u.(*echo.HTTPError); ok {
						return err
					}

					return next(c)
				}
			})
		)

		// API endpoints.
		g.GET("/api/health", a.HealthCheck)
		g.GET("/api/config", a.GetServerConfig)
		g.GET("/api/lang/:lang", a.GetI18nLang)
		g.GET("/api/dashboard/charts", a.GetDashboardCharts)
		g.GET("/api/dashboard/counts", a.GetDashboardCounts)
		g.GET("/api/dashboard/campaigns", a.GetDashboardCampaigns)
		g.GET("/api/dashboard/system", a.GetDashboardSystem)

		g.GET("/api/settings", pm(a.GetSettings, auth.PermSettingsGet))
		g.PUT("/api/settings", pm(a.UpdateSettings, auth.PermSettingsManage))
		g.PUT("/api/settings/:key", pm(a.UpdateSettingsByKey, auth.PermSettingsManage))
		g.POST("/api/settings/smtp/test", pm(a.TestSMTPSettings, auth.PermSettingsManage))
		g.POST("/api/admin/reload", pm(a.ReloadApp, auth.PermSettingsManage))
		g.GET("/api/logs", pm(a.GetLogs, auth.PermSettingsGet))
		g.GET("/api/events", pm(a.EventStream, auth.PermSettingsGet))
		g.GET("/api/about", a.GetAboutInfo)

		g.GET("/api/subscribers", pm(a.QuerySubscribers, auth.PermSubscribersGetAll, auth.PermSubscribersGet))
		g.GET("/api/subscribers/:id", pm(hasID(a.GetSubscriber), auth.PermSubscribersGetAll, auth.PermSubscribersGet))
		g.GET("/api/subscribers/:id/activity", pm(hasID(a.GetSubscriberActivity), auth.PermSubscribersGetAll, auth.PermSubscribersGet))
		g.GET("/api/subscribers/:id/charts", pm(hasID(a.GetSubscriberCharts), auth.PermSubscribersGetAll, auth.PermSubscribersGet))
		g.DELETE("/api/subscribers/:id/activity/:type", pm(hasID(a.DeleteSubscriberActivity), auth.PermSubscribersManage))
		g.GET("/api/subscribers/:id/export", pm(hasID(a.ExportSubscriberData), auth.PermSubscribersGetAll, auth.PermSubscribersGet))
		g.GET("/api/subscribers/:id/bounces", pm(hasID(a.GetSubscriberBounces), auth.PermBouncesGet))
		g.DELETE("/api/subscribers/:id/bounces", pm(hasID(a.DeleteSubscriberBounces), auth.PermBouncesManage))
		g.POST("/api/subscribers", pm(a.CreateSubscriber, auth.PermSubscribersManage))
		g.PUT("/api/subscribers/:id", pm(hasID(a.UpdateSubscriber), auth.PermSubscribersManage))
		g.PATCH("/api/subscribers/:id", pm(hasID(a.PatchSubscriber), auth.PermSubscribersManage))
		g.POST("/api/subscribers/:id/optin", pm(hasID(a.SubscriberSendOptin), auth.PermSubscribersManage))
		g.PUT("/api/subscribers/blocklist", pm(a.BlocklistSubscribers, auth.PermSubscribersManage))
		g.PUT("/api/subscribers/:id/blocklist", pm(hasID(a.BlocklistSubscriber), auth.PermSubscribersManage))
		g.PUT("/api/subscribers/lists/:id", pm(a.ManageSubscriberLists, auth.PermSubscribersManage))
		g.PUT("/api/subscribers/lists", pm(a.ManageSubscriberLists, auth.PermSubscribersManage))
		g.DELETE("/api/subscribers/:id", pm(hasID(a.DeleteSubscriber), auth.PermSubscribersManage))
		g.DELETE("/api/subscribers", pm(a.DeleteSubscribers, auth.PermSubscribersManage))

		g.GET("/api/bounces", pm(a.GetBounces, auth.PermBouncesGet))
		g.PUT("/api/bounces/blocklist", pm(a.BlocklistBouncedSubscribers, auth.PermBouncesManage))
		g.GET("/api/bounces/:id", pm(hasID(a.GetBounce), auth.PermBouncesGet))
		g.DELETE("/api/bounces", pm(a.DeleteBounces, auth.PermBouncesManage))
		g.DELETE("/api/bounces/:id", pm(hasID(a.DeleteBounce), auth.PermBouncesManage))

		// Subscriber operations based on arbitrary SQL queries.
		// These aren't very REST-like.
		g.POST("/api/subscribers/query/delete", pm(a.DeleteSubscribersByQuery, auth.PermSubscribersManage))
		g.PUT("/api/subscribers/query/blocklist", pm(a.BlocklistSubscribersByQuery, auth.PermSubscribersManage))
		g.PUT("/api/subscribers/query/lists", pm(a.ManageSubscriberListsByQuery, auth.PermSubscribersManage))
		g.GET("/api/subscribers/export",
			pm(middleware.GzipWithConfig(middleware.GzipConfig{Level: 9})(a.ExportSubscribers), auth.PermSubscribersGetAll, auth.PermSubscribersGet))

		g.GET("/api/import/subscribers", pm(a.GetImportSubscribers, auth.PermSubscribersImport))
		g.GET("/api/import/subscribers/logs", pm(a.GetImportSubscriberStats, auth.PermSubscribersImport))
		g.POST("/api/import/subscribers", pm(a.ImportSubscribers, auth.PermSubscribersImport))
		g.DELETE("/api/import/subscribers", pm(a.StopImportSubscribers, auth.PermSubscribersImport))

		// Individual list permissions are applied directly within handleGetLists.
		g.GET("/api/lists", a.GetLists)
		g.GET("/api/lists/analytics/:type", a.GetListAnalytics)
		g.GET("/api/lists/:id", hasID(a.GetList))
		g.POST("/api/lists", pm(a.CreateList, auth.PermListManageAll))
		g.PUT("/api/lists/:id", hasID(a.UpdateList))
		g.DELETE("/api/lists", a.DeleteLists)
		g.DELETE("/api/lists/:id", hasID(a.DeleteList))

		g.GET("/api/campaigns", pm(a.GetCampaigns, auth.PermCampaignsGetAll, auth.PermCampaignsGet))
		g.GET("/api/campaigns/running/stats", pm(a.GetRunningCampaignStats, auth.PermCampaignsGetAll, auth.PermCampaignsGet))
		g.GET("/api/campaigns/:id", pm(hasID(a.GetCampaign), auth.PermCampaignsGetAll, auth.PermCampaignsGet))
		g.GET("/api/campaigns/analytics/activity", pm(a.GetCampaignActivity, auth.PermCampaignsGetAnalytics))
		g.GET("/api/campaigns/analytics/:type", pm(a.GetCampaignViewAnalytics, auth.PermCampaignsGetAnalytics))
		g.GET("/api/campaigns/:id/preview", pm(hasID(a.PreviewCampaign), auth.PermCampaignsGetAll, auth.PermCampaignsGet))
		g.POST("/api/campaigns/:id/preview/archive", pm(hasID(a.PreviewCampaignArchive), auth.PermCampaignsGetAll, auth.PermCampaignsGet))
		g.POST("/api/campaigns/:id/preview", pm(hasID(a.PreviewCampaign), auth.PermCampaignsGetAll, auth.PermCampaignsGet))
		g.POST("/api/campaigns/:id/content", pm(hasID(a.CampaignContent), auth.PermCampaignsManageAll, auth.PermCampaignsManage))
		g.POST("/api/campaigns/:id/text", pm(hasID(a.PreviewCampaign), auth.PermCampaignsGet))
		g.POST("/api/campaigns/:id/test", pm(hasID(a.TestCampaign), auth.PermCampaignsManageAll, auth.PermCampaignsManage))
		g.POST("/api/campaigns", pm(a.CreateCampaign, auth.PermCampaignsManageAll, auth.PermCampaignsManage))
		g.PUT("/api/campaigns/:id", pm(hasID(a.UpdateCampaign), auth.PermCampaignsManageAll, auth.PermCampaignsManage))
		g.PUT("/api/campaigns/:id/status", pm(hasID(a.UpdateCampaignStatus), auth.PermCampaignsSend))
		g.PUT("/api/campaigns/:id/archive", pm(hasID(a.UpdateCampaignArchive), auth.PermCampaignsManageAll, auth.PermCampaignsManage))
		g.DELETE("/api/campaigns", pm(a.DeleteCampaigns, auth.PermCampaignsManage, auth.PermCampaignsManageAll))
		g.DELETE("/api/campaigns/:id", pm(hasID(a.DeleteCampaign), auth.PermCampaignsManageAll, auth.PermCampaignsManage))

		g.GET("/api/media", pm(a.GetAllMedia, auth.PermMediaGet))
		g.GET("/api/media/tags", pm(a.GetMediaTags, auth.PermMediaGet))
		g.GET("/api/media/:id", pm(hasID(a.GetMedia), auth.PermMediaGet))
		g.POST("/api/media", pm(a.UploadMedia, auth.PermMediaManage))
		g.PUT("/api/media/:id", pm(hasID(a.UpdateMedia), auth.PermMediaManage))
		g.DELETE("/api/media/:id", pm(hasID(a.DeleteMedia), auth.PermMediaManage))

		g.GET("/api/templates", pm(a.GetTemplates, auth.PermTemplatesGet))
		g.GET("/api/templates/:id", pm(hasID(a.GetTemplate), auth.PermTemplatesGet))
		g.GET("/api/templates/:id/preview", pm(hasID(a.PreviewTemplate), auth.PermTemplatesGet))
		g.POST("/api/templates/preview", pm(a.PreviewTemplateBody, auth.PermTemplatesGet))
		g.POST("/api/templates", pm(a.CreateTemplate, auth.PermTemplatesManage))
		g.PUT("/api/templates/:id", pm(hasID(a.UpdateTemplate), auth.PermTemplatesManage))
		g.PUT("/api/templates/:id/default", pm(hasID(a.TemplateSetDefault), auth.PermTemplatesManage))
		g.DELETE("/api/templates/:id", pm(hasID(a.DeleteTemplate), auth.PermTemplatesManage))

		g.DELETE("/api/maintenance/subscribers/:type", pm(a.GCSubscribers, auth.PermSettingsMaintain))
		g.DELETE("/api/maintenance/analytics/:type", pm(a.GCCampaignAnalytics, auth.PermSettingsMaintain))
		g.GET("/api/maintenance/analytics/:type/export", pm(a.ExportCampaignAnalytics, auth.PermSettingsMaintain))
		g.DELETE("/api/maintenance/subscriptions/unconfirmed", pm(a.GCSubscriptions, auth.PermSettingsMaintain))

		g.POST("/api/tx", pm(a.SendTxMessage, auth.PermTxSend))

		g.POST("/api/mcp", a.HandleMCP, a.mcpTransport)
		g.GET("/api/mcp", func(c *echo.Context) error { return echo.ErrMethodNotAllowed }, a.mcpTransport) // No SSE stream.

		g.GET("/api/profile", a.GetUserProfile)
		g.PUT("/api/profile", a.UpdateUserProfile)
		g.POST("/api/profile/email", a.RequestEmailChange)
		g.GET("/api/users", pm(a.GetUsers, auth.PermUsersGet))
		g.GET("/api/users/:id", pm(hasID(a.GetUser), auth.PermUsersGet))
		g.POST("/api/users", pm(a.CreateUser, auth.PermUsersManage))
		g.PUT("/api/users/:id", pm(hasID(a.UpdateUser), auth.PermUsersManage))
		g.DELETE("/api/users", pm(a.DeleteUsers, auth.PermUsersManage))
		g.DELETE("/api/users/:id", pm(hasID(a.DeleteUser), auth.PermUsersManage))
		g.POST("/api/logout", a.Logout)

		// TOTP 2FA endpoints
		g.GET("/api/users/:id/twofa/totp", hasID(a.GenerateTOTPQR))
		g.PUT("/api/users/:id/twofa", hasID(a.EnableTOTP))
		g.DELETE("/api/users/:id/twofa", hasID(a.DisableTOTP))

		g.GET("/api/roles/users", pm(a.GetUserRoles, auth.PermRolesGet))
		g.GET("/api/roles/lists", pm(a.GeListRoles, auth.PermRolesGet))
		g.POST("/api/roles/users", pm(a.CreateUserRole, auth.PermRolesManage))
		g.POST("/api/roles/lists", pm(a.CreateListRole, auth.PermRolesManage))
		g.PUT("/api/roles/users/:id", pm(hasID(a.UpdateUserRole), auth.PermRolesManage))
		g.PUT("/api/roles/lists/:id", pm(hasID(a.UpdateListRole), auth.PermRolesManage))
		g.DELETE("/api/roles/:id", pm(hasID(a.DeleteRole), auth.PermRolesManage))

		if a.cfg.BounceWebhooksEnabled {
			// Private authenticated bounce endpoint.
			g.POST("/webhooks/bounce", pm(a.BounceWebhook, auth.PermWebhooksPostBounce))
		}
	}

	// =================================================================
	// Public API endpoints.
	{
		// Public unauthenticated endpoints.
		g := e.Group("")

		if a.cfg.BounceWebhooksEnabled {
			// Public bounce endpoints for webservices like SES.
			g.POST("/webhooks/service/:service", a.BounceWebhook)
		}

		if a.cfg.Security.OIDC.Enabled {
			g.POST("/auth/oidc", a.OIDCLogin)
			g.GET("/auth/oidc", a.OIDCFinish)
		}

		// Public APIs.
		g.GET("/api/public/lists", a.GetPublicLists)
		g.POST("/api/public/subscription", a.PublicSubscription)
		g.GET("/api/public/subscription/form", a.GetPublicSubscriptionForm)
		g.POST("/api/public/subscription/form", a.SubmitPublicSubscriptionForm)
		g.POST("/api/public/subscription/export/:subUUID", a.hasUUID(a.hasManageLink(a.hasSub(a.SelfExportSubscriberData)), "subUUID"))
		g.POST("/api/public/subscription/wipe/:subUUID", a.hasUUID(a.hasManageLink(a.hasSub(a.WipeSubscriberData)), "subUUID"))
		g.GET("/api/public/subscription/:campUUID/:subUUID", noIndex(a.hasUUID(a.hasSignedURL(a.hasSub(a.SubscriptionPage)), "campUUID", "subUUID")))
		g.POST("/api/public/subscription/:campUUID/:subUUID", a.hasUUID(a.hasSignedURL(a.hasSub(a.SubscriptionPrefs)), "campUUID", "subUUID"))
		g.GET("/api/public/optin/:subUUID", noIndex(a.hasUUID(a.hasSignedURL(a.hasSub(a.OptinPage)), "subUUID")))
		g.POST("/api/public/optin/:subUUID", a.hasUUID(a.hasSignedURL(a.hasSub(a.OptinPage)), "subUUID"))
		g.GET("/api/login", a.GetLoginInfo)
		g.POST("/api/login", a.LoginJSON)
		g.POST("/api/login/twofa", a.LoginTwofaJSON)
		g.GET("/api/login/setup", a.GetLoginSetup)
		g.POST("/api/login/setup", a.LoginSetupJSON)
		g.POST("/api/login/forgot", a.ForgotJSON)
		g.GET("/api/login/reset", a.CheckResetJSON)
		g.POST("/api/login/reset", a.ResetJSON)
		g.POST("/api/profile/email/verify", a.VerifyEmailJSON)
		g.GET("/api/public/captcha/altcha", a.AltchaChallenge)
		g.GET("/api/public/appearance", a.GetPublicAppearance)
		g.GET("/api/public/lang", a.GetAppLang)
		if a.cfg.EnablePublicArchive {
			g.GET("/api/public/archive", a.GetCampaignArchives)
			g.GET("/api/public/archive/latest", a.GetLatestArchive)
			g.GET("/api/public/archive/list/:listUUID", a.GetCampaignArchives)
			g.GET("/api/public/archive/:id", a.GetPublicArchive)
		}

		// /public/static/* file server is registered in initHTTPServer().
		// Plain HTML subscription forms embedded on other sites post here. Go
		// redirects the browser to the React page with the outcome.
		g.POST("/subscription/form", a.SubscriptionForm)

		// One-click unsubscribe (RFC 8058) from the List-Unsubscribe-Post header.
		g.POST("/subscription/:campUUID/:subUUID", a.hasUUID(a.hasSignedURL(a.hasSub(a.SubscriptionPrefs)), "campUUID", "subUUID"))

		g.GET("/link/:linkUUID/:campUUID/:subUUID", noIndex(a.hasUUID(a.LinkRedirect, "linkUUID", "campUUID", "subUUID")))
		g.GET("/campaign/:campUUID/:subUUID", noIndex(a.hasUUID(a.hasSignedURL(a.ViewCampaignMessage), "campUUID", "subUUID")))
		g.GET("/campaign/:campUUID/:subUUID/px.png", noIndex(a.hasUUID(a.RegisterCampaignView, "campUUID", "subUUID")))

		if a.cfg.EnablePublicArchive {
			g.GET("/archive.xml", a.GetCampaignArchivesFeed)
			g.GET("/archive/list/:listUUID", a.GetListArchivesFeed)
		}

		// Public health API endpoint.
		g.GET("/health", a.HealthCheck)
		g.GET("/robots.txt", a.RobotsTxt)

		g.RouteNotFound("/*", func(c *echo.Context) error {
			return echo.NewHTTPError(http.StatusNotFound, "404 unknown endpoint")
		})
	}
}

// HealthCheck is a healthcheck endpoint that returns a 200 response.
func (a *App) HealthCheck(c *echo.Context) error {
	return c.JSON(http.StatusOK, okResp{true})
}

// RobotsTxt serves the robots.txt file from the static filesystem.
func (a *App) RobotsTxt(c *echo.Context) error {
	b, err := a.fs.Read("/public/static/robots.txt")
	if err != nil {
		return echo.NewHTTPError(http.StatusNotFound, "robots.txt not found")
	}
	return c.Blob(http.StatusOK, "text/plain; charset=utf-8", b)
}

// GetPublicAppearance returns the site name, logo, and favicon, the custom CSS
// and JS that the admin settings set for the public pages, and whether the
// public footer shows the listmonk credit. The admin CSS and JS are read from /api/config.
func (a *App) GetPublicAppearance(c *echo.Context) error {
	return c.JSON(http.StatusOK, okResp{struct {
		SiteName      string `json:"site_name"`
		LogoURL       string `json:"logo_url"`
		FaviconURL    string `json:"favicon_url"`
		CustomCSS     string `json:"custom_css"`
		CustomJS      string `json:"custom_js"`
		ShowPoweredBy bool   `json:"show_powered_by"`
	}{
		SiteName:      a.cfg.SiteName,
		LogoURL:       a.urlCfg.LogoURL,
		FaviconURL:    a.urlCfg.FaviconURL,
		CustomCSS:     string(a.cfg.Appearance.PublicCSS),
		CustomJS:      string(a.cfg.Appearance.PublicJS),
		ShowPoweredBy: a.cfg.Appearance.ShowPoweredBy,
	}})
}

// hasUUID middleware validates the UUID string format for a given set of params.
func (a *App) hasUUID(next echo.HandlerFunc, params ...string) echo.HandlerFunc {
	return func(c *echo.Context) error {
		for _, p := range params {
			if !reUUID.MatchString(c.Param(p)) {
				return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidUUID"))
			}
		}
		return next(c)
	}
}

// hasSignedURL validates signature in external subscriber links such as unsub and preference pages.
func (a *App) hasSignedURL(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c *echo.Context) error {
		c.Response().Header().Set("Referrer-Policy", "no-referrer")
		c.Response().Header().Set("Cache-Control", "no-store")

		// Signatures cover listmonk's canonical paths without the root URL prefix.
		expiry, ok := a.urlCfg.Signer.Verify(signedURL(c))
		if !ok {
			return echo.NewHTTPError(http.StatusForbidden, a.i18n.T("users.invalidRequest"))
		}
		c.Set("linkExpiry", expiry)
		return next(c)
	}
}

// hasManageLink validates the temp management page link e-mailed by sendSubManageLink()
// for destructive actions (wipe, export).
func (a *App) hasManageLink(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c *echo.Context) error {
		c.Response().Header().Set("Referrer-Policy", "no-referrer")
		c.Response().Header().Set("Cache-Control", "no-store")

		if !a.hasManageAuth(c) {
			return echo.NewHTTPError(http.StatusForbidden, a.i18n.T("users.invalidRequest"))
		}
		return next(c)
	}
}

// hasSub loads the subscriber identified by the UUID param into the context.
func (a *App) hasSub(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c *echo.Context) error {
		subUUID := c.Param("subUUID")

		sub, err := a.core.GetSubscriber(0, subUUID, "")
		if err != nil {
			if er, ok := err.(*echo.HTTPError); ok && er.Code == http.StatusBadRequest {
				return echo.NewHTTPError(http.StatusNotFound, er.Message)
			}

			a.log.Printf("error checking subscriber existence: %v", err)
			return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorProcessingRequest"))
		}

		c.Set("subscriber", sub)
		return next(c)
	}
}

// handleHTTPErr logs errors and delegates response formatting to Echo.
func (a *App) handleHTTPErr(c *echo.Context, err error) {
	if echo.StatusCode(err) == 0 {
		a.log.Println(err.Error())
	}

	echo.DefaultHTTPErrorHandler(false)(c, err)
}

// hasID middleware validates the :id param in the URL and sets its int value in the context.
func hasID(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c *echo.Context) error {
		id, _ := strconv.Atoi(c.Param("id"))
		if id < 1 {
			return echo.NewHTTPError(http.StatusBadRequest, "invalid ID")
		}

		c.Set("id", id)
		return next(c)
	}
}

// noIndex adds the HTTP header requesting robots to not crawl the page.
func noIndex(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c *echo.Context) error {
		c.Response().Header().Set("X-Robots-Tag", "noindex")
		return next(c)
	}
}

// getID returns the :id param from the URL parsed and stored as an int by the hasID middleware.
func getID(c *echo.Context) int {
	return c.Get("id").(int)
}

// trustedURLsToCORSOrigins takes a list of trusted URLs and returns a list of
// unique origin domains to be used in CORS middleware configuration, including '*' if it exists.
func trustedURLsToCORSOrigins(urls []string) []string {
	mp := map[string]struct{}{}

	for _, s := range urls {
		if s == "*" {
			mp[s] = struct{}{}
		}

		u, err := url.ParseRequestURI(s)
		if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
			continue
		}
		s = u.Scheme + "://" + u.Host
		mp[s] = struct{}{}
	}

	out := make([]string, 0, len(mp))
	for u := range mp {
		out = append(out, u)
	}

	return out
}

// renderSandboxedHTML executes the HTML rendering handler with CSP sandboxing headers (for iframes).
func renderSandboxedHTML(c *echo.Context, body string) error {
	c.Response().Header().Add("Content-Security-Policy", "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox")
	c.Response().Header().Set("X-Content-Type-Options", "nosniff")
	return c.HTML(http.StatusOK, body)
}
