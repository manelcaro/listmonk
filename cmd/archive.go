package main

import (
	"bytes"
	"encoding/json"
	"html/template"
	"net/http"
	"net/url"
	"strings"

	"github.com/gorilla/feeds"
	"github.com/knadh/listmonk/internal/manager"
	"github.com/knadh/listmonk/models"
	"github.com/labstack/echo/v5"
	null "gopkg.in/volatiletech/null.v6"
)

type campArchive struct {
	UUID      string    `json:"uuid"`
	Subject   string    `json:"subject"`
	Content   string    `json:"content"`
	CreatedAt null.Time `json:"created_at"`
	SendAt    null.Time `json:"send_at"`
	URL       string    `json:"url"`
}

// GetCampaignArchives returns a page of public campaign archives, of one list
// when the route has a :listUUID.
func (a *App) GetCampaignArchives(c *echo.Context) error {
	if !a.view().EnablePublicArchive {
		return echo.NewHTTPError(http.StatusNotFound, "not found")
	}
	listUUID := c.Param("listUUID")
	if listUUID != "" && !reUUID.MatchString(listUUID) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidUUID"))
	}

	// Get archives from the DB.
	pg := a.pg.NewFromURL(c.Request().URL.Query())
	camps, total, err := a.getCampaignArchives(pg.Offset, pg.Limit, false, listUUID)
	if err != nil {
		return err
	}

	if len(camps) == 0 {
		return c.JSON(http.StatusOK, okResp{models.PageResults{
			Results: []campArchive{},
		}})
	}

	// Meta.
	out := models.PageResults{
		Results: camps,
		PageProps: models.PageProps{
			Total:   total,
			Page:    pg.Page,
			PerPage: pg.PerPage,
		},
	}

	return c.JSON(200, okResp{out})
}

// GetCampaignArchivesFeed renders the public campaign archives RSS feed.
func (a *App) GetCampaignArchivesFeed(c *echo.Context) error {
	if !a.view().EnablePublicArchive {
		return echo.NewHTTPError(http.StatusNotFound, "not found")
	}
	var (
		pg              = a.pg.NewFromURL(c.Request().URL.Query())
		showFullContent = a.view().EnablePublicArchiveRSSContent
	)

	// Get archives from the DB.
	camps, _, err := a.getCampaignArchives(pg.Offset, pg.Limit, showFullContent, strings.TrimSuffix(c.Param("listUUID"), ".xml"))
	if err != nil {
		return err
	}

	// Format output for the feed.
	out := make([]*feeds.Item, 0, len(camps))
	for _, c := range camps {
		pubDate := c.CreatedAt.Time

		if c.SendAt.Valid {
			pubDate = c.SendAt.Time
		}

		out = append(out, &feeds.Item{
			Title:   c.Subject,
			Link:    &feeds.Link{Href: c.URL},
			Content: c.Content,
			Created: pubDate,
		})
	}

	// Generate the feed.
	feed := &feeds.Feed{
		Title:       a.view().SiteName,
		Link:        &feeds.Link{Href: a.urls().RootURL},
		Description: a.i18n.T("public.archiveTitle"),
		Items:       out,
	}

	if err := feed.WriteRss(c.Response()); err != nil {
		a.log.Printf("error generating archive RSS feed: %v", err)
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.errorProcessingRequest"))
	}

	return nil
}

// GetPublicArchive returns one archived campaign. Go still composes the message HTML.
func (a *App) GetPublicArchive(c *echo.Context) error {
	if !a.view().EnablePublicArchive {
		return echo.NewHTTPError(http.StatusNotFound, "not found")
	}
	idStr := c.Param("id")
	var uuid, slug string
	if reUUID.MatchString(idStr) {
		uuid = idStr
	} else {
		slug = idStr
	}
	pubCamp, err := a.core.GetArchivedCampaign(0, uuid, slug)
	if err != nil || pubCamp.Type != models.CampaignTypeRegular {
		return echo.NewHTTPError(http.StatusNotFound, a.i18n.T("public.campaignNotFound"))
	}
	out, err := a.compileArchiveCampaigns([]models.Campaign{pubCamp})
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorFetchingCampaign"))
	}
	camp := out[0].Campaign
	msg, err := a.manager.NewCampaignMessage(camp, out[0].Subscriber)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorFetchingCampaign"))
	}
	return c.JSON(http.StatusOK, okResp{map[string]string{
		"subject": camp.Subject,
		"html":    transformArchiveToTxt(msg),
	}})
}

// GetLatestArchive returns the most recent archived campaign.
func (a *App) GetLatestArchive(c *echo.Context) error {
	if !a.view().EnablePublicArchive {
		return echo.NewHTTPError(http.StatusNotFound, "not found")
	}
	camps, _, err := a.getCampaignArchives(0, 1, true, "")
	if err != nil {
		return err
	}
	if len(camps) == 0 {
		return echo.NewHTTPError(http.StatusNotFound, a.i18n.T("public.campaignNotFound"))
	}

	return c.JSON(http.StatusOK, okResp{map[string]string{
		"uuid":    camps[0].UUID,
		"subject": camps[0].Subject,
		"html":    camps[0].Content,
	}})
}

// GetListArchivesFeed serves the RSS feed of a list's public archive at
// /archive/list/:uuid.xml. The list archive page itself is a React page.
func (a *App) GetListArchivesFeed(c *echo.Context) error {
	if !a.view().EnablePublicArchive {
		return echo.NewHTTPError(http.StatusNotFound, "not found")
	}
	listUUID, ok := strings.CutSuffix(c.Param("listUUID"), ".xml")
	if !ok {
		return echo.NewHTTPError(http.StatusNotFound, "404 unknown endpoint")
	}
	if !reUUID.MatchString(listUUID) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidUUID"))
	}

	return a.GetCampaignArchivesFeed(c)
}

// getCampaignArchives fetches the public campaign archives from the DB.
func (a *App) getCampaignArchives(offset, limit int, renderBody bool, listUUID string) ([]campArchive, int, error) {
	pubCamps, total, err := a.core.GetArchivedCampaigns(offset, limit, listUUID)
	if err != nil {
		return []campArchive{}, total, echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorFetchingCampaign"))
	}

	msgs, err := a.compileArchiveCampaigns(pubCamps)
	if err != nil {
		return []campArchive{}, total, err
	}

	out := make([]campArchive, 0, len(msgs))
	for _, m := range msgs {
		camp := m.Campaign

		archive := campArchive{
			UUID:      camp.UUID,
			Subject:   camp.Subject,
			CreatedAt: camp.CreatedAt,
			SendAt:    camp.SendAt,
		}

		// The campaign may have a custom slug.
		if camp.ArchiveSlug.Valid {
			archive.URL, _ = url.JoinPath(a.urls().ArchiveURL, camp.ArchiveSlug.String)
		} else {
			archive.URL, _ = url.JoinPath(a.urls().ArchiveURL, camp.UUID)
		}

		// Render the full template body if requested.
		if renderBody {
			msg, err := a.manager.NewCampaignMessage(camp, m.Subscriber)
			if err != nil {
				return []campArchive{}, total, err
			}
			archive.Content = transformArchiveToTxt(msg)
		}

		out = append(out, archive)
	}

	return out, total, nil
}

// compileArchiveCampaigns compiles the campaign template with the subscriber data.
func (a *App) compileArchiveCampaigns(camps []models.Campaign, opts ...models.CampOpt) ([]manager.CampaignMessage, error) {

	var (
		b   = bytes.Buffer{}
		out = make([]manager.CampaignMessage, 0, len(camps))
	)
	for _, c := range camps {
		camp := c

		// Resolve data-embed images to media URLs as cid: cannot resolve on a web page.
		a.manager.ApplyArchiveImages(&camp)

		if err := camp.CompileTemplate(a.manager.TemplateFuncs(&camp, opts...)); err != nil {
			a.log.Printf("error compiling template: %v", err)
			return nil, echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorFetchingCampaign"))
		}

		// Load the dummy subscriber meta.
		var sub models.Subscriber
		if err := json.Unmarshal([]byte(camp.ArchiveMeta), &sub); err != nil {
			a.log.Printf("error unmarshalling campaign archive meta: %v", err)
			return nil, echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("public.errorFetchingCampaign"))
		}

		// Archive metadata is user set manually.
		sub.UUID = dummyUUID

		m := manager.CampaignMessage{
			Campaign:   &camp,
			Subscriber: sub,
		}

		// Render the subject if it's a template.
		if camp.SubjectTpl != nil {
			if err := camp.SubjectTpl.ExecuteTemplate(&b, models.ContentTpl, m); err != nil {
				return nil, err
			}
			camp.Subject = b.String()
			b.Reset()
		}

		out = append(out, m)
	}

	return out, nil
}

// transformArchiveToTxt converts plaintext campaigns into HTML-safe text for archive pages.
func transformArchiveToTxt(msg manager.CampaignMessage) string {
	body := string(msg.Body())
	if msg.Campaign.ContentType == models.CampaignContentTypePlain {
		return "<pre>" + template.HTMLEscapeString(body) + "</pre>"
	}

	return body
}
