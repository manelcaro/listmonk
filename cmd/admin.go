package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"syscall"
	"time"

	"github.com/knadh/listmonk/internal/auth"
	"github.com/knadh/listmonk/internal/captcha"
	"github.com/labstack/echo/v5"
	null "gopkg.in/volatiletech/null.v6"
)

type serverConfig struct {
	RootURL            string   `json:"root_url"`
	FromEmail          string   `json:"from_email"`
	FromEmails         []string `json:"from_emails"`
	PublicSubscription struct {
		Enabled          bool        `json:"enabled"`
		CaptchaEnabled   bool        `json:"captcha_enabled"`
		CaptchaProvider  null.String `json:"captcha_provider"`
		CaptchaKey       null.String `json:"captcha_key"`
		AltchaComplexity int         `json:"altcha_complexity"`
		RedirectURLs     []string    `json:"redirect_urls"`
	} `json:"public_subscription"`
	Privacy struct {
		DisableTracking    bool `json:"disable_tracking"`
		IndividualTracking bool `json:"individual_tracking"`
	} `json:"privacy"`
	PublicArchive bool `json:"public_archive"`
	Appearance    struct {
		CustomCSS string `json:"custom_css"`
		CustomJS  string `json:"custom_js"`
	} `json:"appearance"`
	MediaProvider    string          `json:"media_provider"`
	Messengers       []string        `json:"messengers"`
	Langs            []i18nLang      `json:"langs"`
	Lang             string          `json:"lang"`
	Permissions      json.RawMessage `json:"permissions"`
	Update           *AppUpdate      `json:"update"`
	NeedsRestart     bool            `json:"needs_restart"`
	HasLegacyUser    bool            `json:"has_legacy_user"`
	Version          string          `json:"version"`
	SuperAdminRoleID int             `json:"super_admin_role_id"`
}

func (a *App) makeServerConfig() (serverConfig, error) {
	out := serverConfig{
		RootURL:       a.urls().RootURL,
		FromEmail:     a.view().FromEmail,
		FromEmails:    a.view().FromEmails,
		Lang:          a.view().Lang,
		Permissions:   a.view().PermissionsRaw,
		HasLegacyUser: a.view().HasLegacyUser,
		Privacy: struct {
			DisableTracking    bool `json:"disable_tracking"`
			IndividualTracking bool `json:"individual_tracking"`
		}{
			DisableTracking:    a.view().Privacy.DisableTracking,
			IndividualTracking: a.view().Privacy.IndividualTracking,
		},
	}
	out.PublicSubscription.Enabled = a.view().EnablePublicSubPage
	for _, d := range a.view().Security.TrustedURLs {
		if d == "*" {
			continue
		}
		out.PublicSubscription.RedirectURLs = append(out.PublicSubscription.RedirectURLs, d)
	}

	// CAPTCHA.
	if a.view().Security.Captcha.Altcha.Enabled {
		out.PublicSubscription.CaptchaEnabled = true
		out.PublicSubscription.CaptchaProvider = null.StringFrom(captcha.ProviderAltcha)
		out.PublicSubscription.AltchaComplexity = a.view().Security.Captcha.Altcha.Complexity
	} else if a.view().Security.Captcha.HCaptcha.Enabled {
		out.PublicSubscription.CaptchaEnabled = true
		out.PublicSubscription.CaptchaProvider = null.StringFrom(captcha.ProviderHCaptcha)
		out.PublicSubscription.CaptchaKey = null.StringFrom(a.view().Security.Captcha.HCaptcha.Key)
	}

	out.PublicArchive = a.view().EnablePublicArchive
	out.Appearance.CustomCSS = string(a.view().Appearance.AdminCSS)
	out.Appearance.CustomJS = string(a.view().Appearance.AdminJS)

	out.MediaProvider = a.view().MediaUpload.Provider

	// Language list.
	langList, err := getI18nLangList(a.fs)
	if err != nil {
		return out, fmt.Errorf("error loading language list: %v", err)
	}
	out.Langs = langList

	out.Messengers = make([]string, 0, len(a.messengers))
	for _, m := range a.messengers {
		out.Messengers = append(out.Messengers, m.Name())
	}

	a.Lock()
	out.NeedsRestart = a.needsRestart
	out.Update = a.update
	a.Unlock()
	out.Version = versionString
	out.SuperAdminRoleID = auth.SuperAdminRoleID()

	return out, nil
}

// GetServerConfig returns general server config.
func (a *App) GetServerConfig(c *echo.Context) error {
	out, err := a.makeServerConfig()
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError,
			fmt.Sprintf("Error loading server config: %v", err))
	}

	return c.JSON(http.StatusOK, okResp{out})
}

// GetDashboardCharts returns chart data points to render ont he dashboard.
func (a *App) GetDashboardCharts(c *echo.Context) error {
	// Get the chart data from the DB.
	out, err := a.core.GetDashboardCharts()
	if err != nil {
		return err
	}

	return c.JSON(http.StatusOK, okResp{out})
}

// GetDashboardCounts returns stats counts to show on the dashboard.
func (a *App) GetDashboardCounts(c *echo.Context) error {
	// Get the chart data from the DB.
	out, err := a.core.GetDashboardCounts()
	if err != nil {
		return err
	}

	return c.JSON(http.StatusOK, okResp{out})
}

// ReloadApp sends a reload signal to the app, causing a full restart.
func (a *App) ReloadApp(c *echo.Context) error {
	go func() {
		<-time.After(time.Millisecond * 500)

		// Send the reload signal to trigger the wait loop in main.
		a.chReload <- syscall.SIGHUP
	}()

	return c.JSON(http.StatusOK, okResp{true})
}
