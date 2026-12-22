package main

import (
	"bytes"
	"database/sql"
	"fmt"
	"image"
	"image/png"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/knadh/listmonk/internal/captcha"
	"github.com/knadh/listmonk/internal/notifs"
	"github.com/knadh/listmonk/models"
	"github.com/labstack/echo/v5"
	"github.com/lib/pq"
)

const (
	// subManageLinkTTL is the  validity of the link e-mailed to subscribers
	// for managing their prefs and data.
	subManageLinkTTL = time.Hour
)

// outcome is the title and message of a completed public action.
type outcome struct {
	Title   string `json:"title"`
	Message string `json:"message"`
}

// unsubTpl is the state of the subscription management page.
type unsubTpl struct {
	Subscriber       models.Subscriber
	Subscriptions    []models.Subscription
	UnsubURL         string
	ManageURL        string
	ExportURL        string
	WipeURL          string
	AllowBlocklist   bool
	AllowExport      bool
	AllowWipe        bool
	AllowPreferences bool
	AllowManage      bool
	ShowManage       bool
	ShowManageReq    bool
}

type optinReq struct {
	SubUUID   string
	ListUUIDs []string      `query:"l" form:"l"`
	Lists     []models.List `query:"-" form:"-"`
}

var (
	// pixelPNG is a 1x1 transparent PNG served as the tracking pixel.
	// Using the canonical 1x1 size (industry standard for tracking pixels).
	pixelPNG = drawTransparentImage(1, 1)
)

// GetPublicLists returns the list of public lists with minimal fields
// required to submit a subscription.
func (a *App) GetPublicLists(c *echo.Context) error {
	// Get all public lists.
	lists, err := a.core.GetLists(models.ListTypePublic, models.ListStatusActive, true, nil)
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.errorFetchingLists"))
	}

	type list struct {
		UUID string `json:"uuid"`
		Name string `json:"name"`
	}

	out := make([]list, 0, len(lists))
	for _, l := range lists {
		out = append(out, list{
			UUID: l.UUID,
			Name: l.Name,
		})
	}

	return c.JSON(http.StatusOK, out)
}

// ViewCampaignMessage renders the HTML view of a campaign message.
// This is the view the {{ MessageURL }} template tag links to in e-mail campaigns.
func (a *App) ViewCampaignMessage(c *echo.Context) error {
	// Get the campaign.
	campUUID := c.Param("campUUID")
	camp, err := a.core.GetCampaign(0, campUUID, "")
	if err != nil {
		if er, ok := err.(*echo.HTTPError); ok {
			if er.Code == http.StatusBadRequest {
				return echo.NewHTTPError(http.StatusNotFound, a.i18n.T("public.campaignNotFound"))
			}
		}

		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.Ts("public.errorFetchingCampaign"))
	}

	// Get the subscriber.
	subUUID := c.Param("subUUID")
	sub, err := a.core.GetSubscriber(0, subUUID, "")
	if err != nil {
		if err == sql.ErrNoRows {
			return echo.NewHTTPError(http.StatusNotFound, a.i18n.T("public.errorFetchingEmail"))
		}

		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.Ts("public.errorFetchingCampaign"))
	}

	// Resolve data-embed images to media URLs as cid: cannot resolve on a web page.
	a.manager.ApplyArchiveImages(&camp)

	// Compile the template.
	if err := camp.CompileTemplate(a.manager.TemplateFuncs(&camp)); err != nil {
		a.log.Printf("error compiling template: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.Ts("public.errorFetchingCampaign"))
	}

	// Get the expiry validated by hasSignedURL() and use that again in the preview's signed URLs.
	expiry := c.Get("linkExpiry").(time.Time)

	msg, err := a.manager.NewCampaignMessage(&camp, sub, expiry)
	if err != nil {
		a.log.Printf("error rendering message: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.Ts("public.errorFetchingCampaign"))
	}

	if camp.ContentType == models.CampaignContentTypePlain {
		c.Response().Header().Set("X-Content-Type-Options", "nosniff")
		return c.String(http.StatusOK, string(msg.Body()))
	}

	return renderSandboxedHTML(c, string(msg.Body()))
}

// SubscriptionPage returns the state of the subscription management page.
// {{ UnsubscribeURL }} in campaigns links to the React page that calls it.
func (a *App) SubscriptionPage(c *echo.Context) error {
	var (
		subUUID       = c.Param("subUUID")
		showManage, _ = strconv.ParseBool(c.QueryParam("manage"))
	)

	s := c.Get("subscriber").(models.Subscriber)

	// Get the expiry validated by hasSignedURL() and use that again in the preview's signed URLs.
	expiry := c.Get("linkExpiry").(time.Time)

	unsubURL := fmt.Sprintf(a.urls().UnsubURL, c.Param("campUUID"), subUUID)
	manageURL := fmt.Sprintf(a.urls().ManageURL, c.Param("campUUID"), subUUID)
	if lists := (url.Values{"l": c.QueryParams()["l"]}).Encode(); lists != "" {
		unsubURL += "?" + lists
		manageURL += "&" + lists
	}

	out := unsubTpl{
		Subscriber:       s,
		UnsubURL:         a.urls().Signer.Sign(unsubURL, expiry),
		ManageURL:        a.urls().Signer.Sign(manageURL, expiry),
		AllowBlocklist:   a.view().Privacy.AllowBlocklist,
		AllowExport:      a.view().Privacy.AllowExport,
		AllowWipe:        a.view().Privacy.AllowWipe,
		AllowPreferences: a.view().Privacy.AllowPreferences,
		AllowManage:      a.allowSubManage(),
	}

	// A deleted subscriber is treated as permanently gone on every public page.
	if s.Status == models.SubscriberStatusDeleted {
		return c.JSON(http.StatusOK, okResp{outcome{a.i18n.T("public.noSubTitle"), a.i18n.Ts("public.deleted")}})
	}

	// If the subscriber is blocklisted, throw an error.
	if !showManage && s.Status == models.SubscriberStatusBlockListed {
		return c.JSON(http.StatusOK, okResp{outcome{a.i18n.T("public.noSubTitle"), a.i18n.Ts("public.blocklisted")}})
	}

	// Managing prefs and data requires the link e-mailed to the subscriber.
	if showManage && out.AllowManage {
		if authExp, ok := a.urls().Signer.VerifyAuth(signedURL(c)); ok {
			out.ShowManage = true
			out.ExportURL = a.urls().Signer.SignAuth(a.urls().RootURL+"/subscription/export/"+subUUID, authExp)
			out.WipeURL = a.urls().Signer.SignAuth(a.urls().RootURL+"/subscription/wipe/"+subUUID, authExp)
		} else if c.Request().URL.Query().Has("auth") {
			// Invalid or expired e-mailed link.
			return echo.NewHTTPError(http.StatusForbidden, a.i18n.T("users.invalidRequest"))
		} else {
			out.ShowManageReq = true
		}
	}

	// Get the subscriber's lists for managing preferences.
	if out.ShowManage && a.view().Privacy.AllowPreferences {
		// Get the subscriber's lists from the DB to render in the template.
		subs, err := a.core.GetSubscriptions(0, subUUID, false)
		if err != nil {
			return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.errorFetchingLists"))
		}

		out.Subscriptions = make([]models.Subscription, 0, len(subs))
		for _, s := range subs {
			// Private lists shouldn't be rendered in the template.
			if s.Type == models.ListTypePrivate {
				continue
			}

			out.Subscriptions = append(out.Subscriptions, s)
		}
	}

	return c.JSON(http.StatusOK, okResp{out})
}

// SubscriptionPrefs handles unsubscribe, management, pref update requests.
func (a *App) SubscriptionPrefs(c *echo.Context) error {
	// Read the form.
	var req struct {
		Action    string   `form:"action" json:"action"`
		Name      string   `form:"name" json:"name"`
		ListUUIDs []string `form:"l" json:"list_uuids"`
		Blocklist bool     `form:"blocklist" json:"blocklist"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidData"))
	}

	manage, _ := strconv.ParseBool(c.QueryParam("manage"))
	if manage && req.Action == "request-manage" {
		return a.sendSubManageLink(c)
	}

	// Simple unsubscribe.
	var (
		campUUID  = c.Param("campUUID")
		subUUID   = c.Param("subUUID")
		blocklist = a.view().Privacy.AllowBlocklist && req.Blocklist
	)
	if (manage || blocklist) && !a.hasManageAuth(c) {
		return echo.NewHTTPError(http.StatusForbidden, a.i18n.T("users.invalidRequest"))
	}

	if sub := c.Get("subscriber").(models.Subscriber); sub.Status == models.SubscriberStatusDeleted {
		return c.JSON(http.StatusOK, okResp{outcome{a.i18n.T("public.noSubTitle"), a.i18n.Ts("public.deleted")}})
	}

	if !manage || blocklist {
		var err error
		if listUUIDs := c.QueryParams()["l"]; campUUID == dummyUUID && len(listUUIDs) > 0 && !blocklist {
			sub := c.Get("subscriber").(models.Subscriber)
			err = a.core.UnsubscribeLists([]int{sub.ID}, nil, listUUIDs)
		} else {
			err = a.core.UnsubscribeByCampaign(subUUID, campUUID, blocklist, campUUID == dummyUUID)
		}

		if err != nil {
			return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorProcessingRequest"))
		}

		return c.JSON(http.StatusOK, okResp{outcome{a.i18n.T("globals.terms.unsubscribed"), a.i18n.T("public.unsubbedInfo")}})
	}

	// Is preference management enabled?
	if !a.view().Privacy.AllowPreferences {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.invalidFeature"))
	}

	// Manage preferences.
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || len(req.Name) > 256 {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidName"))
	}

	sub := c.Get("subscriber").(models.Subscriber)
	sub.Name = req.Name

	// Update the subscriber properties in the DB.
	if _, err := a.core.UpdateSubscriber(sub.ID, sub); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorProcessingRequest"))
	}

	// Get the subscriber's lists and whatever is not sent in the request (unchecked),
	// unsubscribe them.
	reqUUIDs := make(map[string]struct{})
	for _, u := range req.ListUUIDs {
		reqUUIDs[u] = struct{}{}
	}

	// Get subscription from teh DB.
	subs, err := a.core.GetSubscriptions(0, subUUID, false)
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.errorFetchingLists"))
	}

	// Filter the lists in the request against the subscriptions in the DB.
	unsubUUIDs := make([]string, 0, len(req.ListUUIDs))
	for _, s := range subs {
		if s.Type == models.ListTypePrivate {
			continue
		}
		if _, ok := reqUUIDs[s.UUID]; !ok {
			unsubUUIDs = append(unsubUUIDs, s.UUID)
		}
	}

	// Unsubscribe from lists.
	if err := a.core.UnsubscribeLists([]int{sub.ID}, nil, unsubUUIDs); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorProcessingRequest"))
	}

	return c.JSON(http.StatusOK, okResp{outcome{a.i18n.T("globals.messages.done"), a.i18n.T("public.prefsSaved")}})
}

// OptinPage returns the lists of a double opt-in confirmation and, on POST with
// confirm, confirms them. The "Confirm subscription" link in double opt-in
// notifications opens the React page that calls it.
func (a *App) OptinPage(c *echo.Context) error {
	if sub, ok := c.Get("subscriber").(models.Subscriber); ok && sub.Status == models.SubscriberStatusDeleted {
		return c.JSON(http.StatusOK, okResp{outcome{a.i18n.T("public.noSubTitle"), a.i18n.Ts("public.deleted")}})
	}

	var (
		subUUID = c.Param("subUUID")
		confirm bool
		req     = optinReq{ListUUIDs: c.QueryParams()["l"]}
	)
	if c.Request().Method == http.MethodPost {
		var body struct {
			Confirm   bool     `json:"confirm"`
			ListUUIDs []string `json:"list_uuids"`
		}
		if err := c.Bind(&body); err != nil {
			return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidData"))
		}
		confirm = body.Confirm

		// Unsigned links may name the lists in the body. Signed links must use
		// only the lists covered by the URL signature.
		if !a.urls().Signer.Enabled() && len(body.ListUUIDs) > 0 {
			req.ListUUIDs = body.ListUUIDs
		}
	}
	if a.urls().Signer.Enabled() && len(req.ListUUIDs) == 0 {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidUUID"))
	}

	// Validate list UUIDs if there are incoming UUIDs in the request.
	if len(req.ListUUIDs) > 0 {
		for _, l := range req.ListUUIDs {
			if !reUUID.MatchString(l) {
				return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidUUID"))
			}
		}
	}

	// Get the list of subscription lists where the subscriber hasn't confirmed.
	lists, err := a.core.GetSubscriberLists(0, subUUID, nil, req.ListUUIDs, models.SubscriptionStatusUnconfirmed, "")
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.Ts("public.errorFetchingLists"))
	}

	// There are no lists to confirm.
	if len(lists) == 0 {
		return c.JSON(http.StatusOK, okResp{outcome{a.i18n.T("public.noSubTitle"), a.i18n.Ts("public.noSubInfo")}})
	}

	if confirm || !a.view().ShowOptinPage {
		return a.confirmOptinSubscription(c, subUUID, req.ListUUIDs, lists)
	}

	return c.JSON(http.StatusOK, okResp{optinReq{SubUUID: subUUID, ListUUIDs: req.ListUUIDs, Lists: lists}})
}

func (a *App) confirmOptinSubscription(c *echo.Context, subUUID string, listUUIDs []string, lists []models.List) error {
	if len(listUUIDs) == 0 {
		listUUIDs = make([]string, 0, len(lists))
		for _, l := range lists {
			listUUIDs = append(listUUIDs, l.UUID)
		}
	}

	meta := models.JSON{}
	if a.view().Privacy.RecordOptinIP {
		if h := c.Request().Header.Get("X-Forwarded-For"); h != "" {
			meta["optin_ip"] = h
		} else if h, _, err := net.SplitHostPort(c.Request().RemoteAddr); err == nil {
			meta["optin_ip"] = h
		}
	}

	if err := a.core.ConfirmOptionSubscription(subUUID, listUUIDs, meta); err != nil {
		a.log.Printf("error confirming opt-in subscription: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.Ts("public.errorProcessingRequest"))
	}

	return c.JSON(http.StatusOK, okResp{outcome{a.i18n.T("globals.terms.confirmed"), a.i18n.Ts("public.subConfirmed")}})
}

// SubscriptionForm handles plain HTML subscription forms embedded on other
// sites. The browser is redirected to the React subscription page, which shows
// the outcome from the result or error query parameter.
func (a *App) SubscriptionForm(c *echo.Context) error {
	if !a.view().EnablePublicSubPage {
		return echo.NewHTTPError(http.StatusNotFound, a.i18n.T("public.invalidFeature"))
	}

	page := a.urls().RootURL + "/subscription/form"
	fail := func(msg string) error {
		return c.Redirect(http.StatusSeeOther, page+"?"+url.Values{"error": {msg}}.Encode())
	}

	// If there's a nonce value, a bot could've filled the form.
	if c.FormValue("nonce") != "" {
		return fail(a.i18n.T("public.invalidFeature"))
	}

	// Process CAPTCHA. Each provider posts its response in its own form field.
	var captchaVal string
	switch a.captcha.GetProvider() {
	case captcha.ProviderHCaptcha:
		captchaVal = c.FormValue("h-captcha-response")
	case captcha.ProviderAltcha:
		captchaVal = c.FormValue("altcha")
	}
	if err := a.verifyCaptcha(captchaVal); err != nil {
		return fail(a.i18n.T("public.invalidCaptcha"))
	}

	hasOptin, err := a.processSubForm(c)
	if err != nil {
		e, ok := err.(*echo.HTTPError)
		if !ok {
			return err
		}
		return fail(fmt.Sprintf("%s", e.Message))
	}

	// Redirect to a custom page if a trusted '?next' is set.
	if nextURL := strings.TrimSpace(c.FormValue("next")); nextURL != "" {
		for _, d := range a.view().Security.TrustedURLs {
			if d != "*" && nextURL == d {
				return c.Redirect(http.StatusSeeOther, nextURL)
			}
		}
	}

	// Double opt-in lists show the opt-in pending message instead of the confirmation.
	result := "subscribed"
	if hasOptin {
		result = "optin"
	}

	return c.Redirect(http.StatusSeeOther, page+"?result="+result)
}

// PublicSubscription handles subscription requests coming from public
// API calls.
func (a *App) PublicSubscription(c *echo.Context) error {
	if !a.view().EnablePublicSubAPI {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.invalidFeature"))
	}

	hasOptin, err := a.processSubForm(c)
	if err != nil {
		return err
	}

	return c.JSON(http.StatusOK, okResp{struct {
		HasOptin bool `json:"has_optin"`
	}{hasOptin}})
}

// LinkRedirect redirects a link UUID to its original underlying link
// after recording the link click for a particular subscriber in the particular
// campaign. These links are generated by {{ TrackLink }} tags in campaigns.
func (a *App) LinkRedirect(c *echo.Context) error {
	var (
		linkUUID = c.Param("linkUUID")
		campUUID = c.Param("campUUID")
	)

	// If tracking is globally disabled, resolve the URL without recording a click.
	if a.view().Privacy.DisableTracking {
		url, err := a.core.GetLinkURL(linkUUID)
		if err != nil {
			e := err.(*echo.HTTPError)
			return echo.NewHTTPError(e.Code, e.Error())
		}
		return c.Redirect(http.StatusTemporaryRedirect, url)
	}

	// If individual tracking is disabled, do not record the subscriber ID.
	subUUID := c.Param("subUUID")
	if !a.view().Privacy.IndividualTracking {
		subUUID = ""
	}

	url, err := a.core.RegisterCampaignLinkClick(linkUUID, campUUID, subUUID)
	if err != nil {
		e := err.(*echo.HTTPError)
		return echo.NewHTTPError(e.Code, e.Error())
	}

	return c.Redirect(http.StatusTemporaryRedirect, url)
}

// RegisterCampaignView registers a campaign view which comes in
// the form of an pixel image request. Regardless of errors, this handler
// should always render the pixel image bytes. The pixel URL is generated by
// the {{ TrackView }} template tag in campaigns.
func (a *App) RegisterCampaignView(c *echo.Context) error {
	// If tracking is globally disabled, return the pixel without recording.
	if a.view().Privacy.DisableTracking {
		c.Response().Header().Set("Cache-Control", "no-cache")
		return c.Blob(http.StatusOK, "image/png", pixelPNG)
	}

	// If individual tracking is disabled, do not record the subscriber ID.
	subUUID := c.Param("subUUID")
	if !a.view().Privacy.IndividualTracking {
		subUUID = ""
	}

	// Exclude dummy hits from template previews.
	campUUID := c.Param("campUUID")
	if campUUID != dummyUUID && subUUID != dummyUUID {
		if err := a.core.RegisterCampaignView(campUUID, subUUID); err != nil {
			a.log.Printf("error registering campaign view: %s", err)
		}
	}

	c.Response().Header().Set("Cache-Control", "no-cache")
	return c.Blob(http.StatusOK, "image/png", pixelPNG)
}

// SelfExportSubscriberData pulls the subscriber's profile, list subscriptions,
// campaign views and clicks and returns them as a JSON file download. The
// request carries the management link e-mailed to the subscriber. This is a
// privacy feature and the data that's exported is dependent on the configuration.
func (a *App) SelfExportSubscriberData(c *echo.Context) error {
	// Is export allowed?
	if !a.view().Privacy.AllowExport {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.Ts("public.invalidFeature"))
	}

	// Get the subscriber's data. A single query that gets the profile,
	// list subscriptions, campaign views, and link clicks. Names of
	// private lists are replaced with "Private list".
	if sub, ok := c.Get("subscriber").(models.Subscriber); ok && sub.Status == models.SubscriberStatusDeleted {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.deleted"))
	}

	_, b, err := a.exportSubscriberData(0, c.Param("subUUID"), a.view().Privacy.Exportable, true, nil)
	if err != nil {
		a.log.Printf("error exporting subscriber data: %s", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.Ts("public.errorProcessingRequest"))
	}

	c.Response().Header().Set("Content-Disposition", `attachment; filename="data.json"`)
	return c.Blob(http.StatusOK, "application/json", b)
}

// WipeSubscriberData marks the subscriber as deleted and unsubscribes every list.
// The row stays until an administrator permanently deletes it.
func (a *App) WipeSubscriberData(c *echo.Context) error {
	// Is wiping allowed?
	if !a.view().Privacy.AllowWipe {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.Ts("public.invalidFeature"))
	}

	subUUID := c.Param("subUUID")
	if err := a.core.MarkSubscribersDeleted(nil, []string{subUUID}); err != nil {
		a.log.Printf("error wiping subscriber data: %s", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.Ts("public.errorProcessingRequest"))
	}

	return c.JSON(http.StatusOK, okResp{outcome{a.i18n.T("public.dataRemovedTitle"), a.i18n.T("public.dataRemoved")}})
}

// GetPublicSubscriptionForm returns the public lists and the captcha settings for the
// public subscription page.
func (a *App) GetPublicSubscriptionForm(c *echo.Context) error {
	if !a.view().EnablePublicSubPage {
		return echo.NewHTTPError(http.StatusNotFound, a.i18n.Ts("public.invalidFeature"))
	}

	lists, err := a.core.GetLists(models.ListTypePublic, models.ListStatusActive, true, nil)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.Ts("public.errorFetchingLists"))
	}

	type list struct {
		UUID        string `json:"uuid"`
		Name        string `json:"name"`
		Description string `json:"description"`
	}
	var out struct {
		Lists   []list `json:"lists"`
		Captcha struct {
			Provider   string `json:"provider"`
			Key        string `json:"key"`
			Complexity int    `json:"complexity"`
		} `json:"captcha"`
		EnablePublicArchive bool `json:"enable_public_archive"`
	}
	out.Lists = make([]list, 0, len(lists))
	for _, l := range lists {
		out.Lists = append(out.Lists, list{UUID: l.UUID, Name: l.Name, Description: l.Description})
	}

	if a.view().Security.Captcha.Altcha.Enabled {
		out.Captcha.Provider = captcha.ProviderAltcha
		out.Captcha.Complexity = a.view().Security.Captcha.Altcha.Complexity
	} else if a.view().Security.Captcha.HCaptcha.Enabled {
		out.Captcha.Provider = captcha.ProviderHCaptcha
		out.Captcha.Key = a.view().Security.Captcha.HCaptcha.Key
	}
	out.EnablePublicArchive = a.view().EnablePublicArchive

	return c.JSON(http.StatusOK, okResp{out})
}

// SubmitPublicSubscriptionForm handles the public subscription page. Unlike
// /api/public/subscription, it depends on app.enable_public_subscription_page
// and checks the captcha.
func (a *App) SubmitPublicSubscriptionForm(c *echo.Context) error {
	if !a.view().EnablePublicSubPage {
		return echo.NewHTTPError(http.StatusNotFound, a.i18n.Ts("public.invalidFeature"))
	}

	var req struct {
		subFormReq
		Nonce   string `json:"nonce"`
		Captcha string `json:"captcha"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidData"))
	}

	// If there's a nonce value, a bot could've filled the form.
	if req.Nonce != "" {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.invalidFeature"))
	}

	if err := a.verifyCaptcha(req.Captcha); err != nil {
		return err
	}

	hasOptin, err := a.subscribe(req.subFormReq)
	if err != nil {
		return err
	}

	msg := "public.subConfirmed"
	if hasOptin {
		msg = "public.subOptinPending"
	}

	return c.JSON(http.StatusOK, okResp{struct {
		HasOptin bool   `json:"has_optin"`
		Message  string `json:"message"`
	}{hasOptin, a.i18n.Ts(msg)}})
}

// verifyCaptcha checks a captcha response when a captcha provider is enabled.
func (a *App) verifyCaptcha(val string) error {
	if !a.captcha.IsEnabled() {
		return nil
	}

	if val == "" {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.invalidCaptcha"))
	}

	err, ok := a.captcha.Verify(val)
	if err != nil {
		a.log.Printf("captcha request failed: %v", err)
	}
	if !ok {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.invalidCaptcha"))
	}

	return nil
}

// AltchaChallenge generates a challenge for Altcha captcha.
func (a *App) AltchaChallenge(c *echo.Context) error {
	// Allow the ALTCHA to exec in forms embedded on any site.
	c.Response().Header().Set(echo.HeaderAccessControlAllowOrigin, "*")

	// Check if Altcha is enabled.
	if !a.captcha.IsEnabled() || a.captcha.GetProvider() != captcha.ProviderAltcha {
		return echo.NewHTTPError(http.StatusNotFound, "captcha not enabled")
	}

	// Generate challenge.
	out, err := a.captcha.GenerateChallenge()
	if err != nil {
		a.log.Printf("error generating altcha challenge: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, "Error generating challenge")
	}

	// Return the challenge as JSON.
	c.Response().Header().Set("Content-Type", "application/json")
	return c.String(http.StatusOK, out)
}

// drawTransparentImage draws a transparent PNG of given dimensions
// and returns the PNG bytes.
func drawTransparentImage(h, w int) []byte {
	var (
		img = image.NewRGBA(image.Rect(0, 0, w, h))
		out = &bytes.Buffer{}
	)
	_ = png.Encode(out, img)

	return out.Bytes()
}

// processSubForm processes an incoming form/public API subscription request.
// The bool indicates whether the requested lists include a double opt-in list,
// independent of the subscriber's current membership or confirmation status.
func (a *App) processSubForm(c *echo.Context) (bool, error) {
	var req subFormReq
	if err := c.Bind(&req); err != nil {
		return false, err
	}

	return a.subscribe(req)
}

// subFormReq is a subscription request from a public form or the public API.
type subFormReq struct {
	Name          string   `form:"name" json:"name"`
	Email         string   `form:"email" json:"email"`
	FormListUUIDs []string `form:"l" json:"list_uuids"`
}

// subscribe validates a subscription request and inserts or updates the subscriber.
// The bool indicates whether the requested lists include a double opt-in list.
func (a *App) subscribe(req subFormReq) (bool, error) {
	if len(req.FormListUUIDs) == 0 {
		return false, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.noListsSelected"))
	}

	// Validate fields.
	if len(req.Email) > 1000 {
		return false, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidEmail"))
	}

	em, err := a.importer.SanitizeEmail(req.Email)
	if err != nil {
		return false, echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	req.Email = em

	req.Name = strings.TrimSpace(req.Name)
	if len(req.Name) == 0 {
		// If there's no name, use the name bit from the e-mail.
		req.Name = strings.Split(req.Email, "@")[0]
	} else if len(req.Name) > stdInputMaxLen {
		return false, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidName"))
	}

	listUUIDs := pq.StringArray(req.FormListUUIDs)

	// Fetch the list types and ensure that they are not private.
	lists, err := a.core.GetListsByOptin(nil, req.FormListUUIDs, "")
	if err != nil {
		return false, echo.NewHTTPError(http.StatusInternalServerError, fmt.Sprintf("%s", err.(*echo.HTTPError).Message))
	}

	hasOptin := false
	for _, l := range lists {
		if l.Type == models.ListTypePrivate {
			return false, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidUUID"))
		}

		if l.Optin == models.ListOptinDouble {
			hasOptin = true
		}
	}

	// Insert the subscriber into the DB.
	_, _, err = a.core.InsertSubscriber(models.Subscriber{
		Name:   req.Name,
		Email:  req.Email,
		Status: models.SubscriberStatusEnabled,
	}, nil, listUUIDs, false, true)
	if err == nil {
		return hasOptin, nil
	}

	// Insert returned an error. Examine it.
	var lastErr = err

	// Subscriber already exists. Update subscriptions in the DB.
	if e, ok := err.(*echo.HTTPError); ok && e.Code == http.StatusConflict {
		// Get the subscriber from the DB by their email.
		sub, err := a.core.GetSubscriber(0, "", req.Email)
		if err != nil {
			return false, err
		}

		// A deleted record is not reactivated by the public subscription form.
		if sub.Status == models.SubscriberStatusDeleted {
			return false, nil
		}

		// Update the subscriber's subscriptions in the DB.
		_, _, err = a.core.UpdateSubscriberWithLists(sub.ID, sub, nil, listUUIDs, false, false, true, nil, true)
		if err == nil {
			return hasOptin, nil
		}
		lastErr = err
	}

	// Something else went wrong.
	if e, ok := lastErr.(*echo.HTTPError); ok {
		return false, echo.NewHTTPError(http.StatusBadRequest, fmt.Sprintf("%s", e.Message))
	}
	return false, echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorProcessingRequest"))
}

// sendSubManageLink e-mails the subscriber a short-lived signed link to manage their preferences and data.
func (a *App) sendSubManageLink(c *echo.Context) error {
	if !a.allowSubManage() {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.Ts("public.invalidFeature"))
	}

	sub := c.Get("subscriber").(models.Subscriber)
	if sub.Status == models.SubscriberStatusDeleted {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.deleted"))
	}

	// Allow one e-mail per subscriber per throttled window.
	if a.throttle.Set(strings.ToLower(sub.Email)) {
		data := struct {
			ManageURL string
			IP        string
			UserAgent string
		}{
			ManageURL: a.urls().Signer.SignAuth(fmt.Sprintf(a.urls().ManageURL, c.Param("campUUID"), sub.UUID), time.Now().Add(subManageLinkTTL)),
			IP:        c.RealIP(),
			UserAgent: c.Request().UserAgent(),
		}

		if err := notifs.Notify([]string{sub.Email}, a.i18n.T("public.managePrefs"), notifs.TplSubscriberManage, data, nil); err != nil {
			a.log.Printf("error sending manage link e-mail for subscriber %d (%s): %v", sub.ID, sub.UUID, err)
			return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorProcessingRequest"))
		}
	}

	return c.JSON(http.StatusOK, okResp{outcome{a.i18n.T("public.managePrefs"), a.i18n.T("public.manageLinkSent")}})
}

// hasManageAuth reports whether the request URL is a valid management link e-mailed by sendSubManageLink().
func (a *App) hasManageAuth(c *echo.Context) bool {
	_, ok := a.urls().Signer.VerifyAuth(signedURL(c))
	return ok
}

// signedURL returns the request URL with the /api/public prefix mapped back to the
// subscriber-facing path that the signature of an e-mailed link covers.
func signedURL(c *echo.Context) *url.URL {
	u := *c.Request().URL
	switch {
	case strings.HasPrefix(u.Path, "/api/public/optin/"):
		u.Path = "/subscription/optin/" + strings.TrimPrefix(u.Path, "/api/public/optin/")
	case strings.HasPrefix(u.Path, "/api/public/subscription/"):
		u.Path = strings.TrimPrefix(u.Path, "/api/public")
	default:
		return c.Request().URL
	}
	u.RawPath = ""
	return &u
}

// allowSubManage reports whether any of the subscriber preference or data management features are enabled.
func (a *App) allowSubManage() bool {
	return a.view().Privacy.AllowPreferences || a.view().Privacy.AllowBlocklist || a.view().Privacy.AllowExport || a.view().Privacy.AllowWipe
}
