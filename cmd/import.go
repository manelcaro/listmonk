package main

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"

	"github.com/knadh/listmonk/internal/auth"
	"github.com/knadh/listmonk/internal/subimporter"
	"github.com/knadh/listmonk/models"
	"github.com/labstack/echo/v5"
)

// ImportSubscribers handles the uploading and bulk importing of
// a ZIP file of one or more CSV files.
func (a *App) ImportSubscribers(c *echo.Context) error {
	// Is an import already running?
	if a.importer.GetStats().Status == subimporter.StatusImporting {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("import.alreadyRunning"))
	}

	// Unmarshal the JSON params.
	var opt subimporter.SessionOpt
	if err := json.Unmarshal([]byte(c.FormValue("params")), &opt); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest,
			a.i18n.Ts("globals.messages.invalidParams", "error", err.Error()))
	}

	// Filter list IDs against the current user's permitted lists.
	// Blocklist mode doesn't require list subscriptions.
	user := auth.GetUser(c)
	opt.PermittedListIDs = user.GetPermittedListIDs(auth.PermTypeManage, nil)

	// Because blocklisting is a global subscriber-level action that supercedes all lists,
	// mandate the full list management permission.
	if opt.Mode == subimporter.ModeBlocklist && !user.HasPerm(auth.PermListManageAll) {
		return echo.NewHTTPError(http.StatusForbidden,
			a.i18n.Ts("globals.messages.permissionDenied", "name", auth.PermListManageAll))
	}

	opt.ListIDs = user.FilterListsByPerm(auth.PermTypeManage, opt.ListIDs)

	// Validate mode.
	if opt.Mode != subimporter.ModeSubscribe && opt.Mode != subimporter.ModeBlocklist {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidMode"))
	}

	// If no status is specified, pick a default one.
	if opt.SubStatus == "" {
		switch opt.Mode {
		case subimporter.ModeSubscribe:
			opt.SubStatus = models.SubscriptionStatusUnconfirmed
		case subimporter.ModeBlocklist:
			opt.SubStatus = models.SubscriptionStatusUnsubscribed
		}
	}

	if opt.SubStatus != models.SubscriptionStatusUnconfirmed &&
		opt.SubStatus != models.SubscriptionStatusConfirmed &&
		opt.SubStatus != models.SubscriptionStatusUnsubscribed {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("import.invalidSubStatus"))
	}

	// Open the HTTP file.
	file, err := c.FormFile("file")
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest,
			a.i18n.Ts("globals.messages.invalidFile", "error", err.Error()))
	}

	name := strings.ToLower(file.Filename)
	isJSON := strings.HasSuffix(name, ".json")
	isCSV := strings.HasSuffix(name, ".csv")
	isZIP := strings.HasSuffix(name, ".zip")
	isXLSX := strings.HasSuffix(name, ".xlsx")
	if !isJSON && !isCSV && !isZIP && !isXLSX {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("import.invalidFileType"))
	}

	if len(opt.ListIDs) == 0 && opt.Mode != subimporter.ModeBlocklist && !isJSON {
		return echo.NewHTTPError(http.StatusForbidden,
			a.i18n.Ts("globals.messages.permissionDenied", "name", "lists"))
	}

	if (isCSV || isZIP || isXLSX) && len(opt.Delim) != 1 {
		if opt.Delim == "" {
			opt.Delim = ","
		} else {
			return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("import.invalidDelim"))
		}
	}

	src, err := file.Open()
	if err != nil {
		return err
	}
	defer src.Close()

	// Copy it to a temp location.
	out, err := os.CreateTemp("", "listmonk")
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError,
			a.i18n.Ts("globals.messages.errorCopyingFile", "error", err.Error()))
	}

	// Cleanup.
	removeUpload := true
	defer func() {
		out.Close()
		if removeUpload {
			os.Remove(out.Name())
		}
	}()

	if _, err = io.Copy(out, src); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError,
			a.i18n.Ts("globals.messages.errorCopyingFile", "error", err.Error()))
	}

	if err := out.Close(); err != nil {
		return err
	}

	// Start the importer session.
	opt.Filename = file.Filename
	opt.UserID = user.ID
	sess, err := a.importer.NewSession(opt)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError,
			a.i18n.Ts("import.errorStarting", "error", err.Error()))
	}
	go sess.Start()

	switch {
	case isCSV:
		removeUpload = false
		go func() {
			defer os.Remove(out.Name())
			sess.LoadCSV(out.Name(), rune(opt.Delim[0]))
		}()
	case isJSON:
		removeUpload = false
		go func() {
			defer os.Remove(out.Name())
			sess.LoadJSON(out.Name())
		}()
	case isXLSX:
		removeUpload = false
		go func() {
			defer os.Remove(out.Name())
			sess.LoadXLSX(out.Name(), rune(opt.Delim[0]))
		}()
	default:
		// Only 1 CSV from the ZIP is considered. If multiple files have
		// to be processed, counting the net number of lines (to track progress),
		// keeping the global import state (failed / successful) etc. across
		// multiple files becomes complex. Instead, it's just easier for the
		// end user to concat multiple CSVs (if there are multiple in the first)
		// place and upload as one in the first place.
		dir, files, err := sess.ExtractZIP(out.Name(), 1)
		if err != nil {
			return echo.NewHTTPError(http.StatusInternalServerError,
				a.i18n.Ts("import.errorProcessingZIP", "error", err.Error()))
		}

		go func() {
			defer os.RemoveAll(dir)
			sess.LoadCSV(dir+"/"+files[0], rune(opt.Delim[0]))
		}()
	}

	return c.JSON(http.StatusOK, okResp{a.importer.GetStats()})
}

// GetImportSubscribers returns import statistics.
func (a *App) GetImportSubscribers(c *echo.Context) error {
	return c.JSON(http.StatusOK, okResp{a.getImportStats(auth.GetUser(c))})
}

// GetImportSubscriberStats returns import statistics.
func (a *App) GetImportSubscriberStats(c *echo.Context) error {
	logs := a.importer.GetLogs(importOwner(auth.GetUser(c)))
	return c.JSON(http.StatusOK, okResp{string(logs)})
}

// StopImportSubscribers sends a stop signal to the importer.
// If there's an ongoing import, it'll be stopped, and if an import
// is finished, it's state is cleared.
func (a *App) StopImportSubscribers(c *echo.Context) error {
	user := auth.GetUser(c)
	if !a.importer.Stop(importOwner(user)) {
		return echo.NewHTTPError(http.StatusForbidden,
			a.i18n.Ts("globals.messages.permissionDenied", "name", "import"))
	}

	return c.JSON(http.StatusOK, okResp{a.getImportStats(user)})
}

// getImportStats returns the current import stats, or an empty status
// when the session belongs to another user.
func (a *App) getImportStats(user auth.User) subimporter.Status {
	s := a.importer.GetStats()
	if !s.IsOwner(importOwner(user)) {
		return subimporter.Status{Status: subimporter.StatusNone}
	}

	return s
}

// importOwner returns the user ID that scopes an import session.
// A user who can manage every list sees any session.
func importOwner(user auth.User) int {
	if user.HasPerm(auth.PermListManageAll) {
		return 0
	}

	return user.ID
}
