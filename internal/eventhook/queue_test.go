package eventhook

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestURLOk(t *testing.T) {
	if !URLOk("https://stematlas.example.com/hooks/listmonk") {
		t.Fatal("expected a valid https URL")
	}
	if URLOk("") || URLOk("not a url") || URLOk("https://user:secret@example.com/hook") {
		t.Fatal("expected an invalid URL")
	}
}

func TestRetryWait(t *testing.T) {
	want := []time.Duration{10 * time.Second, 30 * time.Second, 2 * time.Minute, 5 * time.Minute}
	for i, wait := range want {
		got, ok := RetryWait(i + 1)
		if !ok || got != wait {
			t.Fatalf("attempt %d wait = %s, %v; want %s", i+1, got, ok, wait)
		}
	}
	if _, ok := RetryWait(5); ok {
		t.Fatal("the fifth failure should delete the row")
	}
}

func TestEnqueueSkipsWhenDisabled(t *testing.T) {
	q := New(Opt{Enabled: false, URL: "https://stematlas.example.com/hooks/listmonk"})
	q.Enqueue(CampaignStatus, map[string]any{"status": "finished"})

	q.enabled = true
	q.url = ""
	q.Enqueue(CampaignStatus, map[string]any{"status": "finished"})

	q.url = "not a url"
	q.Enqueue(CampaignStatus, map[string]any{"status": "finished"})
}

func TestPost(t *testing.T) {
	var status int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("unexpected request")
		}
		b, _ := io.ReadAll(r.Body)
		if !strings.Contains(string(b), `"event":"campaign.status"`) || !strings.Contains(string(b), `"event_id":"abc"`) {
			t.Errorf("body = %s", b)
		}
		w.WriteHeader(status)
	}))
	defer srv.Close()

	q := &Queue{enabled: true, url: srv.URL, client: srv.Client()}
	row := row{
		ID:        "abc",
		Event:     CampaignStatus,
		Payload:   []byte(`{"campaign_uuid":"c","status":"finished","sent":1,"to_send":1}`),
		CreatedAt: time.Date(2026, 12, 9, 18, 0, 0, 0, time.UTC),
	}

	status = http.StatusInternalServerError
	if err := q.post(row); err == nil || !strings.Contains(err.Error(), "HTTP 500") {
		t.Fatalf("error = %v", err)
	}

	status = http.StatusOK
	if err := q.post(row); err != nil {
		t.Fatal(err)
	}
}
