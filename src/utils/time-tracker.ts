/**
 * Time Tracker Module - Manages task timers and time calculations
 */

interface TimerData {
  startTime: number;
  totalMinutes: number;
}

interface TimerState {
  [lineIndex: number]: TimerData;
}

interface ToggleResult {
  action: "started" | "stopped";
  totalMinutes: number;
}

class TimeTrackerClass {
  // Active timers: { lineIndex: { startTime, totalMinutes } }
  private activeTimers: TimerState = {};

  // Storage key
  private readonly STORAGE_KEY = "calendar-notes-timers";

  // Initialize - load saved timers
  async init(): Promise<void> {
    return new Promise((resolve) => {
      chrome.storage.local.get([this.STORAGE_KEY], (result) => {
        if (result[this.STORAGE_KEY]) {
          this.activeTimers = result[this.STORAGE_KEY] as TimerState;
        }
        resolve();
      });
    });
  }

  // Save timers to storage
  saveTimers(): void {
    chrome.storage.local.set({ [this.STORAGE_KEY]: this.activeTimers });
  }

  // Start timer for a task
  startTimer(lineIndex: number, currentMinutes: number = 0): void {
    this.activeTimers[lineIndex] = {
      startTime: Date.now(),
      totalMinutes: currentMinutes,
    };
    this.saveTimers();
  }

  // Stop timer for a task and return total minutes
  stopTimer(lineIndex: number): number {
    const timer = this.activeTimers[lineIndex];
    if (!timer) return 0;

    const elapsed = Math.floor((Date.now() - timer.startTime) / 60000); // minutes
    const totalMinutes = timer.totalMinutes + elapsed;

    delete this.activeTimers[lineIndex];
    this.saveTimers();

    return totalMinutes;
  }

  // Get current elapsed time for a running timer
  getElapsedTime(lineIndex: number): number {
    const timer = this.activeTimers[lineIndex];
    if (!timer) return 0;

    const elapsed = Math.floor((Date.now() - timer.startTime) / 60000);
    return timer.totalMinutes + elapsed;
  }

  // Check if timer is running
  isRunning(lineIndex: number): boolean {
    return !!this.activeTimers[lineIndex];
  }

  // Toggle timer (start/stop)
  toggleTimer(lineIndex: number, currentMinutes: number = 0): ToggleResult {
    if (this.isRunning(lineIndex)) {
      return {
        action: "stopped",
        totalMinutes: this.stopTimer(lineIndex),
      };
    } else {
      this.startTimer(lineIndex, currentMinutes);
      return {
        action: "started",
        totalMinutes: currentMinutes,
      };
    }
  }

  // Get all active timer line indices
  getActiveTimers(): number[] {
    return Object.keys(this.activeTimers).map((k) => parseInt(k));
  }

  // Update all running timers (call periodically)
  updateRunningTimers(
    callback?: (lineIndex: number, currentTime: number) => void
  ): void {
    const activeLines = this.getActiveTimers();
    activeLines.forEach((lineIndex) => {
      const currentTime = this.getElapsedTime(lineIndex);
      if (callback) {
        callback(lineIndex, currentTime);
      }
    });
  }

  // Clear all timers
  clearAll(): void {
    this.activeTimers = {};
    this.saveTimers();
  }

  // Stop all timers and return their final times
  stopAll(): { [lineIndex: number]: number } {
    const results: { [lineIndex: number]: number } = {};
    Object.keys(this.activeTimers).forEach((lineIndex) => {
      results[parseInt(lineIndex)] = this.stopTimer(parseInt(lineIndex));
    });
    return results;
  }
}

// Export singleton instance
export const TimeTracker = new TimeTrackerClass();
export default TimeTracker;
