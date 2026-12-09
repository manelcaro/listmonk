package eventhook

import (
	"net"
	"net/url"
	"strconv"
	"strings"
)

// URLOk reports whether value is an absolute http or https URL with no user info.
func URLOk(value string) bool {
	if value == "" || strings.ContainsAny(value, "\r\n\x00\\ ") {
		return false
	}

	u, err := url.Parse(value)
	if err != nil || u.User != nil {
		return false
	}
	if (u.Scheme != "http" && u.Scheme != "https") || !hostOk(u.Hostname()) {
		return false
	}
	if u.Port() != "" {
		port, err := strconv.Atoi(u.Port())
		return err == nil && port > 0 && port <= 65535
	}
	return !strings.HasSuffix(u.Host, ":")
}

func hostOk(value string) bool {
	if value == "" || len(value) > 253 {
		return false
	}
	if net.ParseIP(value) != nil {
		return true
	}
	if strings.Contains(value, " ") {
		return false
	}
	for label := range strings.SplitSeq(strings.TrimSuffix(value, "."), ".") {
		if label == "" || len(label) > 63 {
			return false
		}
		for _, r := range label {
			if (r < 'a' || r > 'z') && (r < 'A' || r > 'Z') && (r < '0' || r > '9') && r != '-' {
				return false
			}
		}
	}
	return strings.Contains(value, ".") || value == "localhost"
}
