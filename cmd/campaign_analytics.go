package main

import (
	"net/http"
	"strconv"

	"github.com/knadh/listmonk/internal/auth"
	"github.com/knadh/listmonk/models"
	"github.com/labstack/echo/v5"
)

// analyticsData is the chart data embedded into the analytics page for the Chart.js renderer.
type analyticsData struct {
	Interval        string                          `json:"interval"`
	Items           []models.AnalyticsItem          `json:"items"`
	Subscriptions   []models.CampaignAnalyticsCount `json:"subscriptions"`
	Unsubscriptions []models.CampaignAnalyticsCount `json:"unsubscriptions"`
	Views           []models.CampaignAnalyticsCount `json:"views"`
	Clicks          []models.CampaignAnalyticsCount `json:"clicks"`
	UniqueViews     []models.CampaignAnalyticsCount `json:"unique_views,omitempty"`
	UniqueClicks    []models.CampaignAnalyticsCount `json:"unique_clicks,omitempty"`
	Bounces         []models.CampaignAnalyticsCount `json:"bounces"`
	Links           []models.CampaignAnalyticsLink  `json:"links"`
}

// GetCampaignViewAnalytics retrieves analytics for campaigns.
func (a *App) GetCampaignViewAnalytics(c *echo.Context) error {
	return a.getAnalytics(c, models.ResourceCampaigns)
}

// GetListAnalytics retrieves analytics for lists.
func (a *App) GetListAnalytics(c *echo.Context) error {
	return a.getAnalytics(c, models.ResourceLists)
}

func (a *App) getAnalytics(c *echo.Context, resource string) error {
	ids, err := parseStringIDs(c.Request().URL.Query()["id"])
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest,
			a.i18n.Ts("globals.messages.errorInvalidIDs", "error", err.Error()))
	}

	if len(ids) == 0 {
		return echo.NewHTTPError(http.StatusBadRequest,
			a.i18n.Ts("globals.messages.missingFields", "name", "`id`"))
	}

	getCounts := a.core.GetCampaignAnalyticsCounts
	getLinks := a.core.GetCampaignAnalyticsLinks
	if resource == models.ResourceLists {
		user := auth.GetUser(c)
		if err := user.HasListPerm(auth.PermTypeGet, ids...); err != nil {
			return err
		}
		// Match the list page: campaign metrics require campaign analytics access.
		if typ := c.Param("type"); typ != models.AnalyticsTypeSubscriptions && typ != models.AnalyticsTypeUnsubscriptions {
			if !(user.HasPerm(auth.PermCampaignsGet) || user.HasPerm(auth.PermCampaignsGetAll)) || !user.HasPerm(auth.PermCampaignsGetAnalytics) {
				return auth.ErrPermDenied
			}
		}
		getCounts = a.core.GetListAnalyticsCounts
		getLinks = a.core.GetListAnalyticsLinks
	} else {
		// Ensure the user has access to campaigns via lists.
		for _, id := range ids {
			if err := a.checkCampaignPerm(auth.PermTypeGet, id, c); err != nil {
				return err
			}
		}
	}

	var (
		typ  = c.Param("type")
		from = c.QueryParams().Get("from")
		to   = c.QueryParams().Get("to")
	)
	if !strHasLen(from, 10, 30) || !strHasLen(to, 10, 30) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("analytics.invalidDates"))
	}

	// Link stats.
	if typ == models.AnalyticsTypeLinks {
		out, err := getLinks(ids, from, to)
		if err != nil {
			return err
		}

		return c.JSON(http.StatusOK, okResp{out})
	}

	interval := c.QueryParam("interval")
	if interval == "" {
		interval = models.AnalyticsIntervalDay
	}

	// Views and clicks default to totals, with unique counts available when tracking is on.
	if c.QueryParam("unique") != "true" || !a.cfg.Privacy.IndividualTracking {
		switch typ {
		case models.AnalyticsTypeViews:
			typ = models.AnalyticsTypeTotalViews
		case models.AnalyticsTypeClicks:
			typ = models.AnalyticsTypeTotalClicks
		}
	}

	// Get the analytics numbers from the DB.
	out, err := getCounts(ids, typ, from, to, interval)
	if err != nil {
		return err
	}

	return c.JSON(http.StatusOK, okResp{out})
}

// sumAnalyticsCounts returns the combined list totals when available or sums up the rows.
func sumAnalyticsCounts(rows []models.CampaignAnalyticsCount) int {
	if len(rows) > 0 && rows[0].Total != nil {
		return *rows[0].Total
	}

	total := 0
	for _, r := range rows {
		total += r.Count
	}

	return total
}

// GetCampaignActivity returns the subscribers who opened or clicked the given
// campaigns in a date range, or with subscriber_id, that subscriber's events.
func (a *App) GetCampaignActivity(c *echo.Context) error {
	ids, err := parseStringIDs(c.Request().URL.Query()["id"])
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest,
			a.i18n.Ts("globals.messages.errorInvalidIDs", "error", err.Error()))
	}
	if len(ids) == 0 {
		return echo.NewHTTPError(http.StatusBadRequest,
			a.i18n.Ts("globals.messages.missingFields", "name", "`id`"))
	}
	for _, id := range ids {
		if err := a.checkCampaignPerm(auth.PermTypeGet, id, c); err != nil {
			return err
		}
	}

	user := auth.GetUser(c)
	if !user.HasPerm(auth.PermSubscribersGet) && !user.HasPerm(auth.PermSubscribersGetAll) {
		return auth.ErrPermDenied
	}

	var (
		from = c.QueryParam("from")
		to   = c.QueryParam("to")
	)
	if !strHasLen(from, 10, 30) || !strHasLen(to, 10, 30) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("analytics.invalidDates"))
	}

	var (
		pg    = a.pg.NewFromURL(c.Request().URL.Query())
		out   any
		total = 0
	)

	// Individual subscriber activity.
	if subID := c.QueryParam("subscriber_id"); subID != "" {
		id, err := strconv.Atoi(subID)
		if err != nil || id < 1 {
			return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidData"))
		}

		// Check if the user has permission to view this subscriber's activity.
		if !user.HasPerm(auth.PermSubscribersGetAll) {
			if err := a.hasSubPerm(user, auth.PermTypeGet, []int{id}, false); err != nil {
				return err
			}
		}

		events, err := a.core.GetCampaignActivityEvents(ids, from, to, id, pg.Offset, pg.Limit)
		if err != nil {
			return err
		}
		if len(events) > 0 {
			total = events[0].Total
		}
		out = events
	} else {
		all, lists := user.GetPermittedLists(auth.PermTypeGet)
		rows, err := a.core.GetCampaignActivity(ids, from, to, all || user.HasPerm(auth.PermSubscribersGetAll), lists, pg.Offset, pg.Limit)
		if err != nil {
			return err
		}
		if len(rows) > 0 {
			total = rows[0].Total
		}
		out = rows
	}

	return c.JSON(http.StatusOK, okResp{models.PageResults{
		Results:   out,
		PageProps: models.PageProps{Total: total, Page: pg.Page, PerPage: pg.PerPage},
	}})
}
