//go:build !windows

package main

// readPlatformProcess returns the process RSS on systems that expose /proc.
func readPlatformProcess() (uint64, bool) {
	return readProcRSS()
}

// readPlatformMemory returns total and available physical memory from /proc/meminfo.
func readPlatformMemory() (uint64, uint64, bool) {
	return readMemInfo()
}

// readPlatformCPU is unused off Windows. Linux reports load average instead.
func readPlatformCPU() (int, bool) {
	return 0, false
}
