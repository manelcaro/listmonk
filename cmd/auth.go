package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"net/http"
	"net/mail"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/knadh/listmonk/internal/auth"
	"github.com/knadh/listmonk/internal/i18n"
	"github.com/knadh/listmonk/internal/notifs"
	"github.com/knadh/listmonk/internal/tmptokens"
	"github.com/knadh/listmonk/internal/utils"
	"github.com/knadh/listmonk/models"
	"github.com/labstack/echo/v5"
	"github.com/pquerna/otp/totp"
	"github.com/zerodha/simplesessions/v3"
	"gopkg.in/volatiletech/null.v6"
)

const (
	maxLoginAttemptsPerTTL = 10

	passwordResetTTL = 30 * time.Minute
	twofaTokenTTL    = 5 * time.Minute

	// Length of reset and 2FA auth tokens.
	tmpAuthTokenLen = 64
)

type oidcState struct {
	Nonce string `json:"nonce"`
	Next  string `json:"next"`
}

var (
	maxLoginAttemptsTTL = time.Minute

	oidcProviders = map[string]struct{}{
		"google.com":          {},
		"microsoftonline.com": {},
		"auth0.com":           {},
		"github.com":          {},
	}
)

// LoginJSON authenticates a user and returns JSON. The session cookie is the same one the HTML form sets.
func (a *App) LoginJSON(c *echo.Context) error {
	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
		Next     string `json:"next"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidData"))
	}
	if req.Next == "" {
		req.Next = uriAdmin
	}
	c.Request().Header.Set("Accept", "application/json")
	c.Request().Form = url.Values{
		"username": {req.Username},
		"password": {req.Password},
		"next":     {req.Next},
	}
	c.Request().PostForm = c.Request().Form
	if err := a.doLogin(c); err != nil {
		return err
	}
	return nil
}

// Logout logs a user out.
func (a *App) Logout(c *echo.Context) error {
	sess := c.Get(auth.SessionKey).(*simplesessions.Session)
	token, err := sess.String(sess.Get("oidc_token"))
	if err != nil {
		a.log.Printf("error reading OIDC session token: %v", err)
	}

	// Delete the session from the DB and cookie.
	_ = sess.Destroy()

	// There might be an OIDC logout URL to redirect to.
	var logoutURL string
	if err == nil && token != "" {
		logoutURL, err = a.auth.GetOIDCLogoutURL(token, a.urls().RootURL+uriAdmin+"/login")
		if err != nil {
			a.log.Printf("error getting OIDC logout URL: %v", err)
		}
	}

	return c.JSON(http.StatusOK, struct {
		okResp
		RedirectURL null.String `json:"redirect_url"`
	}{okResp{true}, null.NewString(logoutURL, logoutURL != "")})
}

// OIDCLogin initializes an OIDC request and redirects to the OIDC provider for login.
func (a *App) OIDCLogin(c *echo.Context) error {
	if !a.view().Security.OIDC.Enabled {
		return echo.NewHTTPError(http.StatusNotFound, "not found")
	}
	// Verify that the request came from the login page (CSRF).
	nonce, err := c.Cookie("nonce")
	if err != nil || nonce.Value == "" || nonce.Value != c.FormValue("nonce") {
		return echo.NewHTTPError(http.StatusUnauthorized, a.i18n.T("users.invalidRequest"))
	}

	// Sanitize the URL and make it relative.
	next := utils.SanitizeURI(c.FormValue("next"))
	if next == "/" {
		next = uriAdmin
	}

	// Preparethe OIDC payload to send to the provider.
	state := oidcState{Nonce: nonce.Value, Next: next}

	b, err := json.Marshal(state)
	if err != nil {
		a.log.Printf("error marshalling OIDC state: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
	}

	authURL, codeVerifier := a.auth.GetOIDCAuthURL(base64.URLEncoding.EncodeToString(b), nonce.Value)

	if authURL == "" {
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
	}

	// Store the verifier for the callback, or clear a stale cookie if PKCE is disabled.
	a.setOIDCVerifierCookie(c, codeVerifier)

	// Redirect to the external OIDC provider.
	return c.Redirect(http.StatusFound, authURL)
}

// setOIDCVerifierCookie stores the PKCE verifier or deletes it if it's empty.
func (a *App) setOIDCVerifierCookie(c *echo.Context, verifier string) {
	ck := &http.Cookie{
		Name:     "oidc_code_verifier",
		Value:    verifier,
		HttpOnly: true,
		Secure:   strings.HasPrefix(a.urls().RootURL, "https://"),
		Path:     "/",
		SameSite: http.SameSiteLaxMode,
	}

	if verifier == "" {
		ck.MaxAge = -1
	}

	c.SetCookie(ck)
}

// OIDCFinish receives the redirect callback from the OIDC provider and completes the handshake.
func (a *App) OIDCFinish(c *echo.Context) error {
	if !a.view().Security.OIDC.Enabled {
		return echo.NewHTTPError(http.StatusNotFound, "not found")
	}
	// Verify that the request actually originated from the login request (which sets the nonce value).
	nonce, err := c.Cookie("nonce")
	if err != nil || nonce.Value == "" {
		return a.oidcLoginError(c, echo.NewHTTPError(http.StatusUnauthorized, a.i18n.T("users.invalidRequest")))
	}

	// Get the PKCE code verifier set on the login request, if any, and clear it as it's single-use.
	codeVerifier := ""
	if ck, err := c.Cookie("oidc_code_verifier"); err == nil {
		codeVerifier = ck.Value
		a.setOIDCVerifierCookie(c, "")
	}

	// Validate the OIDC token.
	oidcToken, claims, err := a.auth.ExchangeOIDCToken(c.Request().URL.Query().Get("code"), nonce.Value, codeVerifier)
	if err != nil {
		return a.oidcLoginError(c, err)
	}

	// Validate the state.
	var state oidcState
	stateB, err := base64.URLEncoding.DecodeString(c.QueryParam("state"))
	if err != nil {
		a.log.Printf("error decoding OIDC state: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
	}
	if err := json.Unmarshal(stateB, &state); err != nil {
		a.log.Printf("error unmarshalling OIDC state: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
	}
	if state.Nonce != nonce.Value {
		return a.oidcLoginError(c, echo.NewHTTPError(http.StatusUnauthorized, a.i18n.T("users.invalidRequest")))
	}

	// Validate e-mail from the claim.
	email := strings.TrimSpace(claims.Email)
	if email == "" {
		return a.oidcLoginError(c, errors.New(a.i18n.Ts("globals.messages.invalidFields", "name", "email")))
	}
	em, err := mail.ParseAddress(email)
	if err != nil {
		return a.oidcLoginError(c, err)
	}
	email = strings.ToLower(em.Address)
	claims.Email = email

	// Get the user by e-mail received from OIDC.
	user, userErr := a.core.GetUser(0, "", email)
	if userErr != nil {
		// If the user doesn't exist, and auto-creation is enabled, create a new user.
		if httpErr, ok := userErr.(*echo.HTTPError); ok && httpErr.Code == http.StatusNotFound && a.view().Security.OIDC.AutoCreateUsers {
			u, err := a.createOIDCUser(claims, c)
			if err != nil {
				return a.oidcLoginError(c, err)
			}
			user = u
			userErr = nil
		} else {
			return a.oidcLoginError(c, userErr)
		}
	}

	// Disallow disabld users from logging in via OIDC.
	if user.Status != auth.UserStatusEnabled {
		return a.oidcLoginError(c, echo.NewHTTPError(http.StatusForbidden, a.i18n.T("users.invalidLogin")))
	}

	// Sync the roles from claims.
	if a.view().Security.OIDC.AutoSyncRoles {
		userRoleID, listRoleID := resolveOIDCRoles(claims.RawClaims, a.view().Security.OIDC.Roles, a.view().Security.OIDC.DefaultUserRoleID, a.view().Security.OIDC.DefaultListRoleID)
		user.UserRoleID = userRoleID
		user.ListRoleID = nil
		if listRoleID > 0 {
			user.ListRoleID = &listRoleID
		}

		user.Password = null.String{}
		user, err = a.core.UpdateUser(user.ID, user)
		if err != nil {
			return a.oidcLoginError(c, err)
		}
	}

	// Update the user login state (avatar, logged in date) in the DB.
	if err := a.core.UpdateUserLogin(user.ID, claims.Picture); err != nil {
		return a.oidcLoginError(c, err)
	}

	// Set the session in the DB and cookie.
	if err := a.auth.SaveSession(user, oidcToken, c); err != nil {
		return a.oidcLoginError(c, err)
	}

	// Redirect to the next page.
	return c.Redirect(http.StatusFound, utils.SanitizeURI(state.Next))
}

// oidcProviderInfo returns the OIDC provider name and the logo file name in
// /public/static/auth, or empty strings when OIDC is disabled.
func (a *App) oidcProviderInfo() (string, string) {
	if !a.view().Security.OIDC.Enabled {
		return "", ""
	}

	// Defaults.
	name := a.view().Security.OIDC.ProviderName
	logo := "oidc.png"

	u, err := url.Parse(a.view().Security.OIDC.ProviderURL)
	if err == nil {
		h := strings.Split(u.Hostname(), ".")

		// Get the last two h for the root domain
		prov := ""
		if len(h) >= 2 {
			prov = h[len(h)-2] + "." + h[len(h)-1]
		} else {
			prov = u.Hostname()
		}

		if name == "" {
			name = prov
		}

		// Lookup the logo in the known providers map.
		if _, ok := oidcProviders[prov]; ok {
			logo = prov + ".png"
		}
	}

	return name, logo
}

// oidcLoginError sends the browser back to the React login page, which shows the error.
func (a *App) oidcLoginError(c *echo.Context, err error) error {
	msg := err.Error()
	if e, ok := err.(*echo.HTTPError); ok {
		msg = e.Message
	}

	return c.Redirect(http.StatusFound, uriAdmin+"/login?"+url.Values{"error": {msg}}.Encode())
}

// setLoginNonce generates and sets a nonce cookie for preventing CSRF requests.
// The OIDC login request must post the same value.
func (a *App) setLoginNonce(c *echo.Context) (string, error) {
	nonce, err := utils.GenerateRandomString(16)
	if err != nil {
		a.log.Printf("error generating OIDC nonce: %v", err)
		return "", echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.internalError"))
	}
	c.SetCookie(&http.Cookie{
		Name:     "nonce",
		Value:    nonce,
		HttpOnly: true,
		Path:     "/",
		SameSite: http.SameSiteLaxMode,
	})

	return nonce, nil
}

// syncNeedsUserSetup checks the database when this process still thinks the
// first user has to be created. Another instance may already have created it.
func (a *App) syncNeedsUserSetup() (bool, error) {
	a.Lock()
	needsUserSetup := a.needsUserSetup
	a.Unlock()
	if !needsUserSetup {
		return false, nil
	}

	users, err := a.core.GetUsers(auth.UserTypeUser, "", 0, 0, "", "")
	if err != nil {
		return false, err
	}
	if len(users) > 0 {
		a.Lock()
		a.needsUserSetup = false
		a.Unlock()
		return false, nil
	}

	return true, nil
}

// GetLoginInfo returns what the login page needs: whether the first user must be
// created, the OIDC provider, and a fresh nonce that is also set as a cookie.
func (a *App) GetLoginInfo(c *echo.Context) error {
	needsUserSetup, err := a.syncNeedsUserSetup()
	if err != nil {
		return err
	}

	name, logo := a.oidcProviderInfo()
	nonce, err := a.setLoginNonce(c)
	if err != nil {
		return err
	}

	out := struct {
		NeedsSetup       bool   `json:"needs_setup"`
		PasswordEnabled  bool   `json:"password_enabled"`
		OIDCProvider     string `json:"oidc_provider"`
		OIDCProviderLogo string `json:"oidc_provider_logo"`
		Nonce            string `json:"nonce"`
	}{needsUserSetup, true, name, "", nonce}
	if logo != "" {
		out.OIDCProviderLogo = "/public/static/auth/" + logo
	}

	return c.JSON(http.StatusOK, okResp{out})
}

// GetLoginSetup reports whether the first user still has to be created.
func (a *App) GetLoginSetup(c *echo.Context) error {
	needsUserSetup, err := a.syncNeedsUserSetup()
	if err != nil {
		return err
	}

	return c.JSON(http.StatusOK, okResp{map[string]bool{"needs_setup": needsUserSetup}})
}

// LoginSetupJSON creates the first super admin user and logs it in.
func (a *App) LoginSetupJSON(c *echo.Context) error {
	needsUserSetup, err := a.syncNeedsUserSetup()
	if err != nil {
		return err
	}
	if !needsUserSetup {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidRequest"))
	}

	var req struct {
		Email     string `json:"email"`
		Username  string `json:"username"`
		Password  string `json:"password"`
		Password2 string `json:"password2"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidData"))
	}

	if err := a.createFirstUser(c, req.Email, req.Username, req.Password, req.Password2); err != nil {
		return err
	}

	a.Lock()
	a.needsUserSetup = false
	a.Unlock()

	return c.JSON(http.StatusOK, okResp{true})
}

// LoginTwofaJSON verifies the TOTP code for a login token issued by the password login.
func (a *App) LoginTwofaJSON(c *echo.Context) error {
	var req struct {
		Token string `json:"token"`
		Code  string `json:"code"`
		Next  string `json:"next"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidData"))
	}

	token := strings.TrimSpace(req.Token)
	if len(token) < tmpAuthTokenLen {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidRequest"))
	}

	data, err := tmptokens.Check(token)
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidRequest"))
	}
	userID, ok := data.(int)
	if !ok {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidRequest"))
	}

	user, err := a.verifyTwofaCode(token, userID, req.Code)
	if err != nil {
		return err
	}

	if err := a.auth.SaveSession(user, "", c); err != nil {
		return err
	}

	next := utils.SanitizeURI(req.Next)
	if next == "" || next == "/" {
		next = uriAdmin
	}

	return c.JSON(http.StatusOK, okResp{map[string]string{"next": next}})
}

// verifyTwofaCode checks the TOTP code of a user against a 2FA login token and
// consumes the token when the code is valid.
func (a *App) verifyTwofaCode(token string, userID int, code string) (auth.User, error) {
	// Share a budget across all login tokens for this user. Only requests with a
	// valid password-authenticated token reach here. New logins do not reset it.
	attemptKey := fmt.Sprintf("twofa-attempts:%d", userID)
	tmptokens.SetNX(attemptKey, twofaTokenTTL, nil)
	if _, err := tmptokens.Check(attemptKey); err != nil {
		return auth.User{}, echo.NewHTTPError(http.StatusTooManyRequests, a.i18n.T("globals.messages.invalidValue"))
	}

	code = strings.TrimSpace(code)
	if !strHasLen(code, 6, 6) {
		return auth.User{}, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidValue"))
	}

	user, err := a.core.GetUser(userID, "", "")
	if err != nil {
		return auth.User{}, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidRequest"))
	}

	if user.TwofaType != models.TwofaTypeTOTP {
		return auth.User{}, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.twoFANotEnabled"))
	}

	if !totp.Validate(code, user.TwofaKey.String) {
		return auth.User{}, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidValue"))
	}

	// Invalidate the token atomically to prevent concurrency/replay.
	if _, err := tmptokens.Get(token); err != nil {
		return auth.User{}, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidRequest"))
	}

	return user, nil
}

// ForgotJSON e-mails a password reset link. The response is the same whether
// or not the account exists, to prevent e-mail enumeration.
func (a *App) ForgotJSON(c *echo.Context) error {
	var req struct {
		Email string `json:"email"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidData"))
	}

	if err := a.sendPasswordReset(c, req.Email); err != nil {
		return err
	}

	return c.JSON(http.StatusOK, okResp{map[string]string{"message": a.i18n.T("users.resetLinkSent")}})
}

// CheckResetJSON reports whether a password reset link is still valid.
func (a *App) CheckResetJSON(c *echo.Context) error {
	var (
		token = strings.TrimSpace(c.QueryParam("token"))
		email = strings.ToLower(strings.TrimSpace(c.QueryParam("email")))
	)
	if !tmptokens.Match(email, token, false) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidResetLink"))
	}
	if _, err := a.core.GetUser(0, "", email); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidResetLink"))
	}

	return c.JSON(http.StatusOK, okResp{true})
}

// ResetJSON sets a new password with a reset link token and logs the user in.
// When the user has 2FA, the response carries a twofa_token instead of a session.
func (a *App) ResetJSON(c *echo.Context) error {
	var req struct {
		Token     string `json:"token"`
		Email     string `json:"email"`
		Password  string `json:"password"`
		Password2 string `json:"password2"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("globals.messages.invalidData"))
	}
	var (
		token = strings.TrimSpace(req.Token)
		email = strings.ToLower(strings.TrimSpace(req.Email))
	)

	// Validate the link before the password so that an expired link is reported first.
	if !tmptokens.Match(email, token, false) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidResetLink"))
	}
	if !strHasLen(req.Password, 8, stdInputMaxLen) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.Ts("globals.messages.invalidFields", "name", "password"))
	}
	if req.Password != req.Password2 {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.passwordMismatch"))
	}

	user, err := a.resetPassword(token, email, req.Password)
	if err != nil {
		return err
	}

	c.Request().Header.Set("Accept", "application/json")
	return a.finishPasswordLogin(c, user, uriAdmin)
}

// resetPassword consumes a reset token and sets the user's new password.
func (a *App) resetPassword(token, email, password string) (auth.User, error) {
	// Atomically consume only the matching token.
	if !tmptokens.Match(email, token, true) {
		return auth.User{}, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidResetLink"))
	}

	user, err := a.core.GetUser(0, "", email)
	if err != nil {
		return auth.User{}, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.invalidResetLink"))
	}

	// Password login is disabled for the user.
	if !user.PasswordLogin {
		return auth.User{}, echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("public.invalidFeature"))
	}

	user.Password = null.NewString(password, true)
	if _, err := a.core.UpdateUserProfile(user.ID, user); err != nil {
		a.log.Printf("error updating user password: %v", err)
		return auth.User{}, echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
	}

	// Invalidate all existing sessions for the user after password reset.
	if err := a.core.DeleteUserSessions(user.ID, ""); err != nil {
		a.log.Printf("error destroying sessions after password reset for user_id=%d: %v", user.ID, err)
	}

	return user, nil
}

// createOIDCUser creates a new user in the DB with the OIDC claims.
func (a *App) createOIDCUser(claims auth.OIDCclaim, c *echo.Context) (auth.User, error) {
	name := claims.Name
	if name == "" {
		name = strings.TrimSpace(claims.PreferredUsername)
	}
	if name == "" {
		name = strings.Split(claims.Email, "@")[0]
	}

	userRoleID, claimListRoleID := resolveOIDCRoles(
		claims.RawClaims,
		a.view().Security.OIDC.Roles,
		a.view().Security.OIDC.DefaultUserRoleID,
		a.view().Security.OIDC.DefaultListRoleID,
	)

	var listRoleID *int
	if claimListRoleID > 0 {
		listRoleID = &claimListRoleID
	}

	user, err := a.core.CreateUser(auth.User{
		Type:          auth.UserTypeUser,
		HasPassword:   false,
		PasswordLogin: false,
		Username:      claims.Email,
		Name:          name,
		Email:         null.NewString(claims.Email, true),
		UserRoleID:    userRoleID,
		ListRoleID:    listRoleID,
		Status:        auth.UserStatusEnabled,
	})

	return user, err
}

// doLogin logs a user in with a username and password.
func (a *App) doLogin(c *echo.Context) error {
	var (
		startTime = time.Now()
		username  = strings.TrimSpace(c.FormValue("username"))
		password  = strings.TrimSpace(c.FormValue("password"))
	)

	// Ensure timing mitigation is applied regardless of early returns
	defer func() {
		if elapsed := time.Since(startTime).Milliseconds(); elapsed < 100 {
			time.Sleep(time.Duration(100-elapsed) * time.Millisecond)
		}
	}()

	if !strHasLen(username, 3, stdInputMaxLen) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.Ts("globals.messages.invalidFields", "name", "username"))
	}
	if !strHasLen(password, 8, stdInputMaxLen) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.Ts("globals.messages.invalidFields", "name", "password"))
	}

	// Limit login attempts per username within the configured window.
	if !a.throttle.SetWithTTL("login:"+username, maxLoginAttemptsTTL, maxLoginAttemptsPerTTL) {
		return echo.NewHTTPError(http.StatusTooManyRequests, http.StatusText(http.StatusTooManyRequests))
	}

	// Log the user in by fetching and verifying credentials from the DB.
	user, err := a.core.LoginUser(username, password)
	if err != nil {
		return err
	}

	return a.finishPasswordLogin(c, user, c.FormValue("next"))
}

// finishPasswordLogin handles the last step after a password has been auth'd.
// If 2FA is enabled, that's prompted, otherwise, the session is set and the user
// is redirected to the next page.
func (a *App) finishPasswordLogin(c *echo.Context, user auth.User, next string) error {
	next = utils.SanitizeURI(next)
	jsonClient := strings.Contains(c.Request().Header.Get("Accept"), "application/json")

	// If TOTP is enabled for the user, create a temp token and redirect to the 2FA page.
	if user.TwofaType == models.TwofaTypeTOTP {
		// Generate a random token.
		token, err := generateRandomString(tmpAuthTokenLen)
		if err != nil {
			a.log.Printf("error generating 2FA token: %v", err)
			return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
		}

		// Set the token.
		tmptokens.Set(token, twofaTokenTTL, user.ID)

		if jsonClient {
			return c.JSON(http.StatusOK, okResp{map[string]string{"twofa_token": token, "next": next}})
		}
		// Redirect to 2FA page.
		return c.Redirect(http.StatusFound, fmt.Sprintf("%s/login/twofa?token=%s&next=%s", uriAdmin, token, url.QueryEscape(next)))
	}

	// Set the session in the DB and cookie.
	if err := a.auth.SaveSession(user, "", c); err != nil {
		return err
	}
	if jsonClient {
		return c.JSON(http.StatusOK, okResp{map[string]string{"next": next}})
	}

	return c.Redirect(http.StatusFound, next)
}

// createFirstUser creates the Super Admin role when it is missing and the first
// user with it, then logs that user in.
func (a *App) createFirstUser(c *echo.Context, email, username, password, password2 string) error {
	email = strings.TrimSpace(email)
	username = strings.TrimSpace(username)
	password = strings.TrimSpace(password)
	password2 = strings.TrimSpace(password2)
	if !utils.ValidateEmail(email) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.Ts("globals.messages.invalidFields", "name", "email"))
	}
	if !strHasLen(username, 3, stdInputMaxLen) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.Ts("globals.messages.invalidFields", "name", "username"))
	}
	if !strHasLen(password, 8, stdInputMaxLen) {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.Ts("globals.messages.invalidFields", "name", "password"))
	}
	if password != password2 {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.passwordMismatch"))
	}

	// Create the default "Super Admin" with all permissions if it doesn't exist.
	roleID, err := a.core.GetSuperAdminRoleID()
	if err != nil {
		return err
	}
	if roleID == 0 {
		r := auth.Role{
			Type: auth.RoleTypeUser,
			Name: null.NewString(auth.SuperAdminRoleName, true),
		}
		for p := range a.view().Permissions {
			r.Permissions = append(r.Permissions, p)
		}

		created, err := a.core.CreateRole(r)
		if err != nil {
			return err
		}
		roleID = created.ID
	}
	auth.SetSuperAdminRoleID(roleID)

	// Create the super admin user in the DB.
	u := auth.User{
		Type:          auth.UserTypeUser,
		HasPassword:   true,
		PasswordLogin: true,
		Username:      username,
		Name:          username,
		Password:      null.NewString(password, true),
		Email:         null.NewString(email, true),
		UserRoleID:    roleID,
		Status:        auth.UserStatusEnabled,
	}
	if _, err := a.core.CreateUser(u); err != nil {
		return err
	}

	// Log the user in directly.
	user, err := a.core.LoginUser(username, password)
	if err != nil {
		return err
	}

	// Set the session in the DB and cookie.
	if err := a.auth.SaveSession(user, "", c); err != nil {
		return err
	}

	return nil
}

// sendPasswordReset e-mails a reset link when the address belongs to a user with
// password login. It returns an error only for internal failures, so the caller
// shows the same message whether or not the account exists.
func (a *App) sendPasswordReset(c *echo.Context, email string) error {
	email = strings.ToLower(strings.TrimSpace(email))

	// Validate email format.
	if !utils.ValidateEmail(email) {
		return nil
	}

	// Get the user by email.
	user, err := a.core.GetUser(0, "", email)
	if err != nil {
		return nil
	}

	// If the password login is disabled, do not proceed.
	if !user.PasswordLogin {
		return nil
	}

	// Generate a random token.
	token, err := generateRandomString(tmpAuthTokenLen)
	if err != nil {
		a.log.Printf("error generating reset token: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
	}

	// Preserve pending reset links and their original expiry on repeat requests.
	token = tmptokens.SetNX(email, passwordResetTTL, token).(string)

	// Prepare the reset URL.
	resetURL := fmt.Sprintf("%s/admin/reset?token=%s&email=%s", a.urls().RootURL, token, url.QueryEscape(email))

	// Prepare the email.
	var msg bytes.Buffer
	data := struct {
		ResetURL  string
		IP        string
		UserAgent string
		L         *i18n.I18n
	}{
		ResetURL:  resetURL,
		IP:        c.RealIP(),
		UserAgent: c.Request().UserAgent(),
		L:         a.i18n,
	}

	// Render the email template.
	if err := notifs.Tpls.ExecuteTemplate(&msg, notifs.TplForgotPassword, data); err != nil {
		a.log.Printf("error compiling notification template '%s': %v", notifs.TplForgotPassword, err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
	}

	subject, body := notifs.GetTplSubject(a.i18n.T("email.forgotPassword.subject"), msg.Bytes())

	// Send the email.
	if err := a.emailMsgr.Push(models.Message{
		From:    a.view().FromEmail,
		To:      []string{email},
		Subject: subject,
		Body:    body,
	}); err != nil {
		a.log.Printf("error sending reset email: %s", err)
	}

	// The caller shows the success message nonetheless to prevent e-mail enumeration.
	return nil
}

// GenerateTOTPQR generates a TOTP QR code for a user to scan with their authenticator app.
func (a *App) GenerateTOTPQR(c *echo.Context) error {
	u := c.Get(auth.UserHTTPCtxKey).(auth.User)

	// If TOTP is already enabled, don't generate a new key.
	if u.TwofaType == models.TwofaTypeTOTP {
		return echo.NewHTTPError(http.StatusBadRequest, a.i18n.T("users.twoFAAlreadyEnabled"))
	}

	// Generate a new TOTP key.
	key, err := totp.Generate(totp.GenerateOpts{
		Issuer:      a.view().SiteName,
		AccountName: u.Email.String,
	})
	if err != nil {
		a.log.Printf("error generating TOTP key: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
	}

	// Convert the TOTP key to a QR code image.
	img, err := key.Image(200, 200)
	if err != nil {
		a.log.Printf("error generating QR code: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
	}

	// Encode the QR code as a PNG and return it as base64.
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		a.log.Printf("error encoding QR code: %v", err)
		return echo.NewHTTPError(http.StatusInternalServerError, a.i18n.T("globals.messages.internalError"))
	}

	return c.JSON(http.StatusOK, okResp{struct {
		Secret string `json:"secret"`
		QR     string `json:"qr"`
	}{
		Secret: key.Secret(),
		QR:     base64.StdEncoding.EncodeToString(buf.Bytes()),
	}})
}

// resolveOIDCRoles applies the first matching mapping, retaining defaults for omitted roles.
func resolveOIDCRoles(claims map[string]json.RawMessage, roles []models.OIDCRoleMapping, userRoleID, listRoleID int) (int, int) {
	for _, m := range roles {
		if !oidcClaimMatches(claims[m.Claim], m.Match) {
			continue
		}

		if m.UserRoleID != nil {
			userRoleID = *m.UserRoleID
		}

		if m.ListRoleID != nil {
			listRoleID = *m.ListRoleID
		}

		break
	}

	return userRoleID, listRoleID
}

// oidcClaimMatches accepts only strings and arrays containing exclusively strings.
func oidcClaimMatches(raw json.RawMessage, expected string) bool {
	var claim any
	if err := json.Unmarshal(raw, &claim); err != nil {
		return false
	}

	switch v := claim.(type) {
	case string:
		return v == expected
	case []any:
		matched := false
		for _, item := range v {
			s, ok := item.(string)
			if !ok {
				return false
			}
			matched = matched || s == expected
		}

		return matched
	}

	return false
}

// validateOIDCRoles checks mapping fields and references to each role type.
func validateOIDCRoles(roles []models.OIDCRoleMapping, userRoles []auth.Role, listRoles []auth.ListRole) error {
	for i, m := range roles {
		var msg string
		switch {
		case m.Claim == "":
			msg = "claim is required"
		case m.Match == "":
			msg = "match is required"
		case m.UserRoleID != nil && !slices.ContainsFunc(userRoles, func(r auth.Role) bool { return r.ID == *m.UserRoleID }):
			msg = fmt.Sprintf("user role ID %d does not exist", *m.UserRoleID)
		case m.ListRoleID != nil && !slices.ContainsFunc(listRoles, func(r auth.ListRole) bool { return r.ID == *m.ListRoleID }):
			msg = fmt.Sprintf("list role ID %d does not exist", *m.ListRoleID)
		}

		if msg != "" {
			return fmt.Errorf("OIDC role mapping %d: %s", i+1, msg)
		}
	}

	return nil
}

// validateOIDCSettings checks defaults even when automatic user creation is disabled.
func validateOIDCSettings(set models.Settings, userRoles []auth.Role, listRoles []auth.ListRole) error {
	o := set.OIDC
	if o.AutoCreateUsers || o.AutoSyncRoles || o.DefaultUserRoleID.Valid {
		if !o.DefaultUserRoleID.Valid || !slices.ContainsFunc(userRoles, func(r auth.Role) bool { return r.ID == o.DefaultUserRoleID.Int }) {
			return fmt.Errorf("OIDC default user role ID %d does not exist", o.DefaultUserRoleID.Int)
		}
	}
	if o.DefaultListRoleID.Valid && !slices.ContainsFunc(listRoles, func(r auth.ListRole) bool { return r.ID == o.DefaultListRoleID.Int }) {
		return fmt.Errorf("OIDC default list role ID %d does not exist", o.DefaultListRoleID.Int)
	}
	return validateOIDCRoles(o.Roles, userRoles, listRoles)
}
