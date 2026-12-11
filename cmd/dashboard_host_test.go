package main

import "testing"

func TestHostStats(t *testing.T) {
	s := getSystemStats()
	if s.NumCPU < 1 {
		t.Fatalf("num cpu = %d", s.NumCPU)
	}
	if s.AppMemMB == 0 || s.AppMemPct == 0 {
		t.Fatalf("app memory = %d MB (%d%%)", s.AppMemMB, s.AppMemPct)
	}
	if !s.HasHostMem || s.MemTotalMB == 0 || s.MemPct == 0 && s.MemUsedMB == 0 {
		t.Fatalf("host memory missing: %+v", s)
	}
	if !s.HasCPU && !s.HasLoad {
		t.Fatalf("cpu percent missing: %+v", s)
	}
	t.Logf("app %d MB (%d%%), host %d/%d MB (%d%%), cpu %d%% load %s of %d", s.AppMemMB, s.AppMemPct, s.MemUsedMB, s.MemTotalMB, s.MemPct, s.CPUPct, s.Load1, s.NumCPU)
}
