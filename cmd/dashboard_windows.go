//go:build windows

package main

import (
	"sync"
	"syscall"
	"time"
	"unsafe"
)

var (
	modKernel32     = syscall.NewLazyDLL("kernel32.dll")
	modPsapi        = syscall.NewLazyDLL("psapi.dll")
	procMemStatusEx = modKernel32.NewProc("GlobalMemoryStatusEx")
	procSysTimes    = modKernel32.NewProc("GetSystemTimes")
	procProcMemInfo = modPsapi.NewProc("GetProcessMemoryInfo")
	cpuSampleMu     sync.Mutex
	cpuSampleIdle   uint64
	cpuSampleKernel uint64
	cpuSampleUser   uint64
	cpuSamplePrimed bool
)

// readPlatformProcess returns the process working set.
func readPlatformProcess() (uint64, bool) {
	handle, err := syscall.GetCurrentProcess()
	if err != nil {
		return 0, false
	}

	var counters struct {
		cb                 uint32
		pageFaultCount     uint32
		peakWorkingSetSize uintptr
		workingSetSize     uintptr
		quotaPeakPagedPool uintptr
		quotaPagedPool     uintptr
		quotaPeakNonPaged  uintptr
		quotaNonPaged      uintptr
		pagefileUsage      uintptr
		peakPagefileUsage  uintptr
	}
	counters.cb = uint32(unsafe.Sizeof(counters))
	r, _, _ := procProcMemInfo.Call(uintptr(handle), uintptr(unsafe.Pointer(&counters)), uintptr(counters.cb))
	if r == 0 || counters.workingSetSize == 0 {
		return 0, false
	}
	return uint64(counters.workingSetSize), true
}

// readPlatformMemory returns total and available physical memory.
func readPlatformMemory() (uint64, uint64, bool) {
	var status struct {
		length               uint32
		memoryLoad           uint32
		totalPhys            uint64
		availPhys            uint64
		totalPageFile        uint64
		availPageFile        uint64
		totalVirtual         uint64
		availVirtual         uint64
		availExtendedVirtual uint64
	}
	status.length = uint32(unsafe.Sizeof(status))
	r, _, _ := procMemStatusEx.Call(uintptr(unsafe.Pointer(&status)))
	if r == 0 || status.totalPhys == 0 {
		return 0, 0, false
	}
	return status.totalPhys, status.availPhys, true
}

// readPlatformCPU returns the busy CPU percent since the previous sample.
// The first call waits briefly so the dashboard has a percent on the first paint.
func readPlatformCPU() (int, bool) {
	if pct, ok := sampleCPU(); ok {
		return pct, true
	}
	time.Sleep(200 * time.Millisecond)
	return sampleCPU()
}

func sampleCPU() (int, bool) {
	var idle, kernel, user syscall.Filetime
	r, _, _ := procSysTimes.Call(
		uintptr(unsafe.Pointer(&idle)),
		uintptr(unsafe.Pointer(&kernel)),
		uintptr(unsafe.Pointer(&user)),
	)
	if r == 0 {
		return 0, false
	}

	idleN := filetimeUint(idle)
	kernelN := filetimeUint(kernel)
	userN := filetimeUint(user)

	cpuSampleMu.Lock()
	defer cpuSampleMu.Unlock()
	if !cpuSamplePrimed {
		cpuSampleIdle, cpuSampleKernel, cpuSampleUser = idleN, kernelN, userN
		cpuSamplePrimed = true
		return 0, false
	}

	idleD := idleN - cpuSampleIdle
	total := (kernelN - cpuSampleKernel) + (userN - cpuSampleUser)
	cpuSampleIdle, cpuSampleKernel, cpuSampleUser = idleN, kernelN, userN
	if total == 0 || idleD > total {
		return 0, false
	}
	pct := int((total - idleD) * 100 / total)
	if pct > 100 {
		pct = 100
	}
	return pct, true
}

func filetimeUint(ft syscall.Filetime) uint64 {
	return uint64(ft.HighDateTime)<<32 | uint64(uint32(ft.LowDateTime))
}
