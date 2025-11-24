/**
 * Background Service Worker
 * Coordinates video popout between page, popup, and floating window
 */

interface VideoInfo {
  width: number;
  height: number;
}

interface CapturedStreamInfo {
  tabId: number;
  videoInfo: VideoInfo;
}

interface MessageRequest {
  action: string;
  tabId?: number;
  [key: string]: unknown;
}

interface MessageResponse {
  success?: boolean;
  error?: string;
  windowId?: number;
  isCapturing?: boolean;
  capturedTabs?: chrome.tabCapture.CaptureInfo[];
  [key: string]: unknown;
}

// State management
const popoutWindows = new Map<number, number>(); // tabId -> windowId
const capturedStreams = new Map<number, CapturedStreamInfo>(); // tabId -> stream info

/**
 * Extension installed/updated
 */
chrome.runtime.onInstalled.addListener((details) => {
  console.log("Extension installed/updated:", details.reason);

  if (details.reason === "install") {
    console.log("First time installation");
  } else if (details.reason === "update") {
    console.log(
      "Extension updated to version:",
      chrome.runtime.getManifest().version
    );
  }
});

/**
 * Handle messages from popup, content scripts, and windows
 */
chrome.runtime.onMessage.addListener(
  (
    message: MessageRequest,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: MessageResponse) => void
  ) => {
    console.log("Message received:", message);

    switch (message.action) {
      case "popoutVideo":
        handlePopoutVideo(sendResponse);
        return true;

      case "getVideoStream":
        handleGetVideoStream(message, sendResponse);
        return true;

      case "returnVideoToPage":
        handleReturnVideoToPage(message, sendResponse);
        return true;

      case "popupWindowClosing":
        handlePopupWindowClosing(message);
        break;

      case "getCaptureStatus":
        handleGetCaptureStatus(sendResponse);
        return true;

      default:
        console.warn("Unknown action:", message.action);
        sendResponse({ error: "Unknown action" });
    }
  }
);

/**
 * Handle video popout request
 */
async function handlePopoutVideo(
  sendResponse: (response: MessageResponse) => void
): Promise<void> {
  try {
    // Get current active tab
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    if (!tab || !tab.id) {
      throw new Error("No active tab");
    }

    const tabId = tab.id;

    // Check if already popped out
    if (popoutWindows.has(tabId)) {
      sendResponse({
        success: false,
        error: "Video already popped out for this tab",
      });
      return;
    }

    // First, get video info and hide it on the page
    chrome.tabs.sendMessage(
      tabId,
      { action: "extractAndHideVideo" },
      (response) => {
        if (chrome.runtime.lastError || !response || !response.success) {
          sendResponse({
            success: false,
            error: "No video found on page",
          });
          return;
        }

        // Store video info
        capturedStreams.set(tabId, {
          tabId: tabId,
          videoInfo: response.videoInfo,
        });

        // Create popup window
        chrome.windows
          .create({
            url: `src/pages/popup-window/index.html?tabId=${tabId}`,
            type: "popup",
            width: 800,
            height: 600,
            focused: true,
          })
          .then((newWindow) => {
            if (newWindow?.id) {
              // Store window reference
              popoutWindows.set(tabId, newWindow.id);
              sendResponse({ success: true, windowId: newWindow.id });
            }
          })
          .catch((error) => {
            console.error("Failed to create window:", error);
            sendResponse({ success: false, error: error.message });
          });
      }
    );
  } catch (error: any) {
    console.error("Popout error:", error);
    sendResponse({ success: false, error: error.message });
  }
}

/**
 * Handle get video stream request from popup window
 */
function handleGetVideoStream(
  message: any,
  sendResponse: (response: any) => void
) {
  const { tabId } = message;
  const streamInfo = capturedStreams.get(tabId);

  if (!streamInfo) {
    sendResponse({ error: "No stream available for this tab" });
    return;
  }

  // Forward request to content script to get video stream
  chrome.tabs.sendMessage(
    tabId,
    { action: "getVideoStream" },
    (response: MessageResponse) => {
      if (chrome.runtime.lastError || !response) {
        sendResponse({ error: "Failed to get video stream" });
        return;
      }
      sendResponse(response);
    }
  );
}

/**
 * Handle return video to page request
 */
function handleReturnVideoToPage(
  message: any,
  sendResponse: (response: any) => void
) {
  const { tabId } = message;

  // Restore video on page
  chrome.tabs
    .sendMessage(tabId, { action: "restoreVideo" })
    .then(() => {
      // Stop capture and cleanup
      cleanupCapture(tabId);
      sendResponse({ success: true });
    })
    .catch((error) => {
      console.error("Failed to return video:", error);
      sendResponse({ success: false, error: error.message });
    });
}

/**
 * Handle popup window closing
 */
function handlePopupWindowClosing(message: MessageRequest): void {
  const { tabId } = message;
  if (tabId) cleanupCapture(tabId);
}

/**
 * Cleanup capture for a tab
 */
function cleanupCapture(tabId: number) {
  // Remove stream info
  capturedStreams.delete(tabId);

  // Remove window reference
  popoutWindows.delete(tabId);

  // Try to restore video on page
  chrome.tabs.sendMessage(tabId, { action: "restoreVideo" }).catch((error) => {
    console.warn("Could not restore video:", error);
  });
}

/**
 * Handle capture status request
 */
function handleGetCaptureStatus(
  sendResponse: (response: MessageResponse) => void
): void {
  chrome.tabCapture.getCapturedTabs((capturedTabs) => {
    const isCapturing = capturedTabs && capturedTabs.length > 0;
    sendResponse({
      isCapturing,
      capturedTabs: capturedTabs || [],
    });
  });
}

/**
 * Cleanup when window is closed
 */
chrome.windows.onRemoved.addListener((windowId: number) => {
  // Find tab associated with this window
  for (const [tabId, winId] of popoutWindows.entries()) {
    if (winId === windowId && tabId !== undefined) {
      cleanupCapture(tabId);
      break;
    }
  }
});

console.log("Background service worker loaded");
