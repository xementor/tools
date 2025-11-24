/**
 * Popup UI Controller
 * Manages user interactions and UI state
 */

interface PopupResponse {
  success: boolean;
  error?: string;
  windowId?: number;
}

(function (): void {
  "use strict";

  /**
   * Initialize popup
   */
  function init(): void {
    // DOM Elements
    const captureBtn = document.getElementById(
      "captureBtn"
    ) as HTMLButtonElement;
    const status = document.getElementById("status") as HTMLElement;

    if (!captureBtn || !status) {
      console.error("Required elements not found");
      return;
    }

    setupEventListeners(captureBtn, status);
  }

  /**
   * Setup all event listeners
   */
  function setupEventListeners(
    captureBtn: HTMLButtonElement,
    status: HTMLElement
  ): void {
    captureBtn.addEventListener("click", () =>
      handleCaptureClick(captureBtn, status)
    );
  }

  /**
   * Handle capture button click
   */
  async function handleCaptureClick(
    captureBtn: HTMLButtonElement,
    status: HTMLElement
  ): Promise<void> {
    try {
      updateStatus(status, "Opening popout window...", "loading");
      captureBtn.disabled = true;

      // Request video popout from background
      const response: PopupResponse = await chrome.runtime.sendMessage({
        action: "popoutVideo",
      });

      if (response.success) {
        updateStatus(status, "Video popped out ✓", "active");

        // Close the popup after a short delay
        setTimeout(() => {
          window.close();
        }, 1000);
      } else {
        throw new Error(response.error || "Failed to popout video");
      }
    } catch (error: unknown) {
      console.error("Popout error:", error);
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      updateStatus(status, `Error: ${errorMessage}`, "error");
      captureBtn.disabled = false;
    }
  }

  /**
   * Update status message
   */
  function updateStatus(
    status: HTMLElement,
    message: string,
    type: string = ""
  ) {
    status.textContent = message;
    status.className = "status";
    if (type) {
      status.classList.add(type);
    }
  }

  // Initialize on load
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
