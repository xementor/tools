/**
 * Video Detector Content Script
 * Detects video elements on the page and communicates with extension
 */

interface VideoMessage {
  action: string;
  [key: string]: unknown;
}

interface VideoResponse {
  success?: boolean;
  error?: string;
  found?: boolean;
  src?: string;
  currentTime?: number;
  paused?: boolean;
  width?: number;
  height?: number;
  videoInfo?: {
    width: number;
    height: number;
  };
  hasStream?: boolean;
}

let originalVideo: HTMLVideoElement | null = null;
let originalParent: HTMLElement | null = null;
let originalNextSibling: Node | null = null;
let placeholderElement: HTMLElement | null = null;
let videoCanvas: HTMLCanvasElement | null = null;
let videoStream: MediaStream | null = null;
let animationFrameId: number | null = null;

/**
 * Find the main video element on the page
 */
function findMainVideo(): HTMLVideoElement | null {
  const videos = document.querySelectorAll("video");

  // Find the largest playing or paused video
  let mainVideo: HTMLVideoElement | null = null;
  let maxArea = 0;

  videos.forEach((video) => {
    const rect = video.getBoundingClientRect();
    const area = rect.width * rect.height;

    if (area > maxArea && video.readyState >= 2) {
      maxArea = area;
      mainVideo = video;
    }
  });

  return mainVideo;
}

/**
 * Create a canvas stream from video element
 */
function createVideoStream(video: HTMLVideoElement): MediaStream {
  // Create canvas if not exists
  if (!videoCanvas) {
    videoCanvas = document.createElement("canvas");
    videoCanvas.width = video.videoWidth || 1280;
    videoCanvas.height = video.videoHeight || 720;
  }

  const ctx = videoCanvas.getContext("2d")!;

  // Capture at 30fps
  const stream = videoCanvas.captureStream(30);

  // Draw video frames to canvas
  function drawFrame() {
    if (!originalVideo || originalVideo.paused || originalVideo.ended) {
      return;
    }

    ctx.drawImage(video, 0, 0, videoCanvas!.width, videoCanvas!.height);
    animationFrameId = requestAnimationFrame(drawFrame);
  }

  // Start drawing when video plays
  if (!video.paused) {
    drawFrame();
  }

  video.addEventListener("play", drawFrame);
  video.addEventListener("pause", () => {
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
    }
  });

  return stream;
}

/**
 * Hide the original video and show placeholder
 */
function hideVideoWithPlaceholder(video: HTMLVideoElement): void {
  originalVideo = video;
  originalParent = video.parentElement;
  originalNextSibling = video.nextSibling;

  // Create placeholder
  const rect = video.getBoundingClientRect();
  placeholderElement = document.createElement("div");
  placeholderElement.id = "video-popout-placeholder";
  placeholderElement.style.cssText = `
    width: ${rect.width}px;
    height: ${rect.height}px;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    color: white;
    font-size: 18px;
    font-weight: 600;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    border-radius: 8px;
  `;
  placeholderElement.textContent = "📺 Video playing in popup window";

  // Replace video with placeholder
  if (originalParent) {
    originalParent.replaceChild(placeholderElement, video);
  }

  // Hide the original video (keep in DOM for streaming)
  video.style.display = "none";
  document.body.appendChild(video);
}

/**
 * Restore the original video
 */
function restoreVideo(): void {
  if (!originalVideo || !placeholderElement) return;

  // Stop video stream
  if (videoStream) {
    videoStream.getTracks().forEach((track) => track.stop());
    videoStream = null;
  }

  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }

  // Restore original video position
  if (originalParent && placeholderElement.parentElement) {
    if (originalNextSibling) {
      originalParent.insertBefore(originalVideo, originalNextSibling);
    } else {
      originalParent.appendChild(originalVideo);
    }
  }

  // Remove placeholder
  placeholderElement.remove();

  // Show video again
  originalVideo.style.display = "";

  // Clear references
  originalVideo = null;
  originalParent = null;
  originalNextSibling = null;
  placeholderElement = null;
}

/**
 * Listen for messages from extension
 */
chrome.runtime.onMessage.addListener(
  (
    message: VideoMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: VideoResponse) => void
  ): boolean => {
    console.log("Video detector received message:", message);

    switch (message.action) {
      case "findVideo":
        const video = findMainVideo();
        if (video) {
          sendResponse({
            found: true,
            src: video.src,
            currentTime: video.currentTime,
            paused: video.paused,
            width: video.videoWidth,
            height: video.videoHeight,
          });
        } else {
          sendResponse({ found: false });
        }
        break;

      case "extractAndHideVideo":
        const videoToExtract = findMainVideo();
        if (videoToExtract) {
          // Create stream from video
          videoStream = createVideoStream(videoToExtract);

          // Hide video and show placeholder
          hideVideoWithPlaceholder(videoToExtract);

          sendResponse({
            success: true,
            videoInfo: {
              width: videoToExtract.videoWidth,
              height: videoToExtract.videoHeight,
            },
          });
        } else {
          sendResponse({ success: false, error: "No video found" });
        }
        break;

      case "getVideoStream":
        if (videoStream) {
          // We can't directly send MediaStream through messages
          // Instead, we'll send stream info and the popup will connect
          sendResponse({ success: true, hasStream: true });
        } else {
          sendResponse({ success: false, error: "No video stream available" });
        }
        break;

      case "hideVideo":
        const videoToHide = findMainVideo();
        if (videoToHide) {
          hideVideoWithPlaceholder(videoToHide);
          sendResponse({ success: true });
        } else {
          sendResponse({ success: false, error: "No video found" });
        }
        break;

      case "restoreVideo":
        restoreVideo();

        // Stop video stream
        if (videoStream) {
          videoStream.getTracks().forEach((track) => track.stop());
          videoStream = null;
        }

        if (animationFrameId) {
          cancelAnimationFrame(animationFrameId);
          animationFrameId = null;
        }

        sendResponse({ success: true });
        break;

      default:
        sendResponse({ error: "Unknown action" });
    }

    return true; // Async response
  }
);

console.log("Video detector content script loaded");
