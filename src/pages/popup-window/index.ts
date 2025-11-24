/**
 * Popup Window Controller
 * Displays captured video in floating window
 */

interface WindowMessage {
  action: string;
  tabId?: number;
}

interface WindowMessageResponse {
  success?: boolean;
  error?: string;
}

const videoElement = document.getElementById("video") as HTMLVideoElement;
const statusElement = document.getElementById("status") as HTMLElement;
const backBtn = document.getElementById("backBtn") as HTMLButtonElement;

let sourceTabId: number | null = null;

/**
 * Initialize window
 */
function init(): void {
  setupEventListeners();
  loadVideoStream();
}

/**
 * Setup event listeners
 */
function setupEventListeners(): void {
  backBtn.addEventListener("click", handleBackClick);

  // Handle window close
  window.addEventListener("beforeunload", handleWindowClose);
}

/**
 * Load video stream from source tab
 */
async function loadVideoStream(): Promise<void> {
  try {
    // Get window info from URL params
    const params = new URLSearchParams(window.location.search);
    const tabIdParam = params.get("tabId");

    if (!tabIdParam) {
      throw new Error("Missing tab ID");
    }

    sourceTabId = parseInt(tabIdParam);

    // Use tab capture to get the video from the source tab
    chrome.tabCapture.capture(
      { video: true, audio: true },
      (stream: MediaStream | null) => {
        if (chrome.runtime.lastError) {
          showError(chrome.runtime.lastError.message || "Unknown error");
          return;
        }

        if (!stream) {
          showError("Failed to capture video");
          return;
        }

        // Attach stream to video element
        videoElement.srcObject = stream;

        // Hide loading status
        hideStatus();
      }
    );
  } catch (error: unknown) {
    console.error("Failed to load video:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    showError(errorMessage);
  }
}

/**
 * Hide loading status
 */
function hideStatus(): void {
  statusElement.style.display = "none";
}

/**
 * Show error message
 */
function showError(message: string): void {
  statusElement.innerHTML = `
    <div style="color: #ff5252; font-size: 18px; margin-bottom: 8px;">⚠️</div>
    <div>Error: ${message}</div>
  `;
}

/**
 * Handle back button click
 */
async function handleBackClick(): Promise<void> {
  try {
    if (sourceTabId === null) return;

    // Tell background to restore video
    await chrome.runtime.sendMessage<WindowMessage, WindowMessageResponse>({
      action: "returnVideoToPage",
      tabId: sourceTabId,
    });

    // Close this window
    window.close();
  } catch (error) {
    console.error("Failed to return video:", error);
  }
}

/**
 * Handle window close
 */
function handleWindowClose(): void {
  if (sourceTabId === null) return;

  // Notify background that window is closing
  chrome.runtime.sendMessage<WindowMessage>({
    action: "popupWindowClosing",
    tabId: sourceTabId,
  });
}

// Initialize on load
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
