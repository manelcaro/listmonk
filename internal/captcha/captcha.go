package captcha

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/altcha-org/altcha-lib-go/v2"
	"github.com/knadh/listmonk/internal/tmptokens"
)

const (
	hCaptchaURL = "https://hcaptcha.com/siteverify"
)

type hCaptchaResp struct {
	Success    bool     `json:"success"`
	ErrorCodes []string `json:"error_codes"`
}

const (
	ProviderNone     = ""
	ProviderHCaptcha = "hcaptcha"
	ProviderAltcha   = "altcha"
)

// Captcha is a captcha client supporting multiple providers.
type Captcha struct {
	mu       sync.RWMutex
	provider string
	hCaptcha hCaptchaOpt
	altcha   altchaOpt
	client   *http.Client
}

type Opt struct {
	HCaptcha struct {
		Enabled bool   `json:"enabled"`
		Key     string `json:"key"`
		Secret  string `json:"secret"`
	} `json:"hcaptcha"`
	Altcha struct {
		Enabled    bool `json:"enabled"`
		Complexity int  `json:"complexity"`
	} `json:"altcha"`
}

type hCaptchaOpt struct {
	Secret string
}

type altchaOpt struct {
	Complexity int
	HMACKey    string
}

// New returns a new instance of the CAPTCHA client.
func New(o Opt) *Captcha {
	timeout := time.Second * 5

	c := &Captcha{
		client: &http.Client{
			Timeout: timeout,
			Transport: &http.Transport{
				MaxIdleConnsPerHost:   10,
				MaxConnsPerHost:       100,
				ResponseHeaderTimeout: timeout,
				IdleConnTimeout:       timeout,
			},
		},
	}

	// Determine which provider is enabled
	if o.Altcha.Enabled {
		c.provider = ProviderAltcha

		// Generate an random HMAC key for Altcha.
		b := make([]byte, 24) // 24 bytes will give 32 characters when base64 encoded
		_, err := rand.Read(b)
		if err != nil {
			panic(fmt.Sprintf("error generating Altcha HMAC key: %v", err))
		}
		hmacKey := base64.URLEncoding.EncodeToString(b)[:32]

		c.altcha = altchaOpt{
			Complexity: o.Altcha.Complexity,
			HMACKey:    hmacKey,
		}
	} else if o.HCaptcha.Enabled {
		c.provider = ProviderHCaptcha
		c.hCaptcha = hCaptchaOpt{
			Secret: o.HCaptcha.Secret,
		}
	}

	return c
}

// SetOpt switches the active provider. An Altcha HMAC key is kept when one already exists.
func (c *Captcha) SetOpt(o Opt) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.provider = ProviderNone
	if o.Altcha.Enabled {
		c.provider = ProviderAltcha
		key := c.altcha.HMACKey
		if key == "" {
			b := make([]byte, 24)
			_, _ = rand.Read(b)
			key = base64.URLEncoding.EncodeToString(b)[:32]
		}
		c.altcha = altchaOpt{Complexity: o.Altcha.Complexity, HMACKey: key}
		return
	}
	if o.HCaptcha.Enabled {
		c.provider = ProviderHCaptcha
		c.hCaptcha = hCaptchaOpt{Secret: o.HCaptcha.Secret}
	}
}

// IsEnabled returns true if any captcha provider is enabled.
func (c *Captcha) IsEnabled() bool {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.provider != ProviderNone
}

// GetProvider returns the active captcha provider.
func (c *Captcha) GetProvider() string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.provider
}

// GenerateChallenge generates a challenge for the active provider.
// For hCaptcha, this returns empty string as challenges are generated client-side.
// For Altcha, this returns a JSON challenge.
func (c *Captcha) GenerateChallenge() (string, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	switch c.provider {
	case ProviderAltcha:
		cost := c.altcha.Complexity
		if cost < 0 {
			cost = 30000
		}

		// Keep complexity as the maximum number of SHA-256 attempts.
		// The complexity param from Altcha v1 is gone, so retrofit the
		// value in user settings to the next config.
		n, err := rand.Int(rand.Reader, big.NewInt(int64(cost)+1))
		if err != nil {
			return "", fmt.Errorf("error generating Altcha counter: %w", err)
		}

		counter := int(n.Int64())
		exp := time.Now().Add(5 * time.Minute)
		challenge, err := altcha.CreateChallenge(altcha.CreateChallengeOptions{
			Algorithm:           string(altcha.SHA256),
			Cost:                1,
			Counter:             &counter,
			DeriveKey:           altcha.DeriveKeySHA(),
			HMACSignatureSecret: c.altcha.HMACKey,
			ExpiresAt:           &exp,
		})
		if err != nil {
			return "", fmt.Errorf("error creating Altcha challenge: %w", err)
		}

		challengeJSON, err := json.Marshal(challenge)
		if err != nil {
			return "", fmt.Errorf("error marshalling Altcha challenge: %w", err)
		}

		return string(challengeJSON), nil
	case ProviderHCaptcha:
		// hCaptcha generates challenges client-side.
		return "", nil
	default:
		return "", fmt.Errorf("no captcha provider enabled")
	}
}

// Verify verifies a CAPTCHA response.
func (c *Captcha) Verify(token string) (error, bool) {
	c.mu.RLock()
	provider := c.provider
	secret := c.hCaptcha.Secret
	c.mu.RUnlock()
	switch provider {
	case ProviderAltcha:
		return c.verifyAltcha(token)
	case ProviderHCaptcha:
		return c.verifyHCaptcha(token, secret)
	default:
		return fmt.Errorf("no captcha provider enabled"), false
	}
}

// verifyHCaptcha verifies an hCaptcha response.
func (c *Captcha) verifyHCaptcha(token, secret string) (error, bool) {
	resp, err := c.client.PostForm(hCaptchaURL, url.Values{
		"secret":   {secret},
		"response": {token},
	})
	if err != nil {
		return err, false
	}

	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return err, false
	}

	var r hCaptchaResp
	if err := json.Unmarshal(body, &r); err != nil {
		return err, true
	}

	if !r.Success {
		return fmt.Errorf("hCaptcha failed: %s", strings.Join(r.ErrorCodes, ",")), false
	}

	return nil, true
}

// verifyAltcha verifies an Altcha response.
func (c *Captcha) verifyAltcha(payload string) (error, bool) {
	data, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		return fmt.Errorf("error decoding captcha solution: %w", err), false
	}

	var solution altcha.Payload
	if err := json.Unmarshal(data, &solution); err != nil {
		return fmt.Errorf("error parsing captcha solution: %w", err), false
	}

	c.mu.RLock()
	key := c.altcha.HMACKey
	c.mu.RUnlock()
	result, err := altcha.VerifySolution(altcha.VerifySolutionOptions{
		Challenge:           solution.Challenge,
		Solution:            solution.Solution,
		DeriveKey:           altcha.DeriveKeySHA(),
		HMACSignatureSecret: key,
	})
	if err != nil {
		return fmt.Errorf("error verifying captcha solution: %w", err), false
	}

	if !result.Verified || result.Expired {
		return fmt.Errorf("captcha verification failed"), false
	}

	// Disallow token reuse.
	id := "altcha:" + solution.Challenge.Signature
	if !tmptokens.Reserve(id, 5*time.Minute) {
		return fmt.Errorf("captcha token already used"), false
	}

	return nil, true
}
