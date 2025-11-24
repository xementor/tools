/**
 * Google Calendar Notes Content Script
 */
import "./styles.css";
import { markdownUtils } from "../../../utils/markdown-utils";
import { TimeTracker } from "../../../utils/time-tracker";

interface PanelPosition {
  left?: string;
  top?: string;
  width?: string;
  height?: string;
}

interface StorageData {
  [key: string]: string | PanelPosition | undefined;
  panelPosition?: PanelPosition;
}

// Google Calendar Notes Extension
(function (): void {
  "use strict";

  let timerUpdateInterval: number | null = null;

  // Wait for the page to load
  function init(): void {
    createNotePanel();
    loadNotes();
  }

  // Create the note panel UI
  function createNotePanel(): void {
    // Check if panel already exists
    if (document.getElementById("calendar-notes-panel")) {
      return;
    }

    // Create the panel container
    const panel = document.createElement("div");
    panel.id = "calendar-notes-panel";
    panel.innerHTML = `
      <div class="notes-header" id="drag-handle">
        <h3>📝 Notes & Todo</h3>
        <div class="header-buttons">
          <button id="toggle-panel" class="toggle-btn">−</button>
        </div>
      </div>
      <div class="notes-tabs">
        <button class="tab-btn active" data-tab="editor">Edit</button>
        <button class="tab-btn" data-tab="preview">Preview</button>
      </div>
      <div class="notes-content">
        <div class="date-selector">
          <input type="date" id="note-date" />
          <button id="today-btn">Today</button>
        </div>
        <div id="editor-tab" class="tab-content active">
          <textarea 
            id="notes-textarea" 
            placeholder="Write your todos and plans for this day...&#10;&#10;Example:&#10;# Title&#10;&#10;**Bold text**&#10;* Bullet point&#10;- Another point&#10;+ Third point&#10;&#10;[Link](https://example.com)"
          ></textarea>
        </div>
        <div id="preview-tab" class="tab-content">
          <div id="notes-preview" class="markdown-preview"></div>
        </div>
        <div class="notes-footer">
          <button id="save-notes" class="save-btn">Save Notes</button>
          <span id="save-status"></span>
        </div>
      </div>
      <div class="resize-handle"></div>
    `;

    // Add panel to the page
    document.body.appendChild(panel);

    // Initialize time tracker
    TimeTracker.init().then(() => {
      // Load saved position and size
      loadPanelPosition(panel);

      // Set up event listeners
      setupEventListeners();
      makeDraggable(panel);
      makeResizable(panel);

      // Start timer update interval (update every second)
      startTimerUpdateLoop();
    });
  }

  // Make panel draggable
  function makeDraggable(panel: HTMLElement): void {
    const header = document.getElementById("drag-handle")!;
    let isDragging = false;
    let currentX: number;
    let currentY: number;
    let initialX: number;
    let initialY: number;

    header.style.cursor = "move";

    header.addEventListener("mousedown", (e) => {
      // Don't drag if clicking on buttons
      if ((e.target as HTMLElement).tagName === "BUTTON") return;

      isDragging = true;
      initialX = e.clientX - panel.offsetLeft;
      initialY = e.clientY - panel.offsetTop;
      panel.style.transition = "none";
    });

    document.addEventListener("mousemove", (e) => {
      if (!isDragging) return;

      e.preventDefault();
      currentX = e.clientX - initialX;
      currentY = e.clientY - initialY;

      // Keep panel within viewport
      const maxX = window.innerWidth - panel.offsetWidth;
      const maxY = window.innerHeight - panel.offsetHeight;
      currentX = Math.max(0, Math.min(currentX, maxX));
      currentY = Math.max(0, Math.min(currentY, maxY));

      panel.style.left = currentX + "px";
      panel.style.top = currentY + "px";
      panel.style.right = "auto";
    });

    document.addEventListener("mouseup", () => {
      if (isDragging) {
        isDragging = false;
        savePanelPosition(panel);
      }
    });
  }

  // Make panel resizable
  function makeResizable(panel: HTMLElement): void {
    const resizer = panel.querySelector(".resize-handle") as HTMLElement;
    let isResizing = false;
    let startX: number, startY: number, startWidth: number, startHeight: number;

    resizer.addEventListener("mousedown", (e) => {
      isResizing = true;
      startX = e.clientX;
      startY = e.clientY;
      startWidth = panel.offsetWidth;
      startHeight = panel.offsetHeight;
      panel.style.transition = "none";
      e.preventDefault();
    });

    document.addEventListener("mousemove", (e) => {
      if (!isResizing) return;

      const width = startWidth + (e.clientX - startX);
      const height = startHeight + (e.clientY - startY);

      // Set minimum and maximum sizes
      panel.style.width = Math.max(280, Math.min(600, width)) + "px";
      panel.style.height = Math.max(300, Math.min(800, height)) + "px";
    });

    document.addEventListener("mouseup", () => {
      if (isResizing) {
        isResizing = false;
        savePanelPosition(panel);
      }
    });
  }

  // Save panel position and size
  function savePanelPosition(panel: HTMLElement): void {
    const position = {
      left: panel.style.left,
      top: panel.style.top,
      width: panel.style.width,
      height: panel.style.height,
    };
    chrome.storage.local.set({ panelPosition: position });
  }

  // Load panel position and size
  function loadPanelPosition(panel: HTMLElement): void {
    chrome.storage.local.get(["panelPosition"], (result: StorageData) => {
      if (result.panelPosition) {
        const pos = result.panelPosition as PanelPosition;
        if (pos.left) panel.style.left = pos.left;
        if (pos.top) panel.style.top = pos.top;
        if (pos.width) panel.style.width = pos.width;
        if (pos.height) panel.style.height = pos.height;
        panel.style.right = "auto";
      }
    });
  }

  // Set up all event listeners
  function setupEventListeners(): void {
    // Toggle panel size (minimize/maximize)
    const toggleBtn = document.getElementById("toggle-panel")!;
    const panel = document.getElementById("calendar-notes-panel")!;
    const standardSize = {
      width: "320px",
      height: "500px",
    };
    let isMinimized = false;

    toggleBtn.addEventListener("click", () => {
      if (isMinimized) {
        // Expand to standard size
        panel.style.width = standardSize.width;
        panel.style.height = standardSize.height;
        toggleBtn.textContent = "−";
      } else {
        // Minimize
        panel.style.width = "320px";
        panel.style.height = "60px";
        toggleBtn.textContent = "+";
      }
      isMinimized = !isMinimized;
      savePanelPosition(panel);
    });

    // Tab switching
    const tabButtons = document.querySelectorAll(".tab-btn");
    tabButtons.forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const targetTab = (e.target as HTMLElement).dataset.tab!;

        // Update active button
        tabButtons.forEach((b) => b.classList.remove("active"));
        (e.target as HTMLElement).classList.add("active");

        // Update active content
        document.querySelectorAll(".tab-content").forEach((tab) => {
          tab.classList.remove("active");
        });
        document.getElementById(`${targetTab}-tab`)!.classList.add("active");

        // Update preview if switching to preview
        if (targetTab === "preview") {
          updatePreview();
        }
      });
    });

    // Today button
    const todayBtn = document.getElementById("today-btn")!;
    todayBtn.addEventListener("click", () => {
      const today = new Date().toISOString().split("T")[0];
      (document.getElementById("note-date") as HTMLInputElement).value = today;
      loadNotesForDate(today);
    });

    // Date selector
    const dateInput = document.getElementById("note-date")!;
    dateInput.addEventListener("change", (e) => {
      loadNotesForDate((e.target as HTMLInputElement).value);
    });

    // Save button
    const saveBtn = document.getElementById("save-notes")!;
    saveBtn.addEventListener("click", saveNotes);

    // Auto-save on blur
    const textarea = document.getElementById("notes-textarea")!;
    textarea.addEventListener("blur", saveNotes);

    // Update preview on textarea change
    textarea.addEventListener("input", updatePreview);

    // Handle @now macro on textarea
    textarea.addEventListener("keydown", handleNowMacro);
  }

  // Handle @now macro insertion
  function handleNowMacro(e: KeyboardEvent): void {
    const textarea = e.target as HTMLTextAreaElement;

    // Check if user pressed space after typing @now
    if (e.key === " " && textarea.value.endsWith("@now")) {
      e.preventDefault();

      const cursorPos = textarea.selectionStart;
      const textBefore = textarea.value.substring(0, cursorPos - 4); // Remove @now
      const textAfter = textarea.value.substring(cursorPos);
      const currentTime = markdownUtils.utils.getCurrentTime();

      textarea.value = textBefore + currentTime + " " + textAfter;

      // Set cursor after inserted time
      const newPos = textBefore.length + currentTime.length + 1;
      textarea.selectionStart = newPos;
      textarea.selectionEnd = newPos;

      updatePreview();
    }
  }

  // Update markdown preview
  function updatePreview(): void {
    const textarea = document.getElementById(
      "notes-textarea"
    ) as HTMLTextAreaElement;
    const preview = document.getElementById("notes-preview")!;
    const markdown = textarea.value;
    const html = markdownUtils.toHtml(markdown);
    preview.innerHTML = html;

    // Attach event listeners to interactive elements
    attachPreviewListeners();
  }

  // Attach event listeners to preview elements (checkboxes, timers)
  function attachPreviewListeners(): void {
    // Checkbox toggle handlers
    const checkboxes = document.querySelectorAll(".todo-checkbox");
    checkboxes.forEach((checkbox) => {
      checkbox.addEventListener("change", handleCheckboxToggle);
    });

    // Timer button handlers
    const timerBtns = document.querySelectorAll(".timer-btn");
    timerBtns.forEach((btn) => {
      btn.addEventListener("click", handleTimerToggle);
    });
  }

  // Handle checkbox toggle
  function handleCheckboxToggle(e: Event): void {
    const lineIndex = parseInt((e.target as HTMLElement).dataset.line!);
    const textarea = document.getElementById(
      "notes-textarea"
    ) as HTMLTextAreaElement;

    // Update markdown
    textarea.value = markdownUtils.toggleCheckbox(textarea.value, lineIndex);

    // Update preview
    updatePreview();

    // Save
    saveNotes();
  }

  // Handle timer start/stop
  function handleTimerToggle(e: Event): void {
    const lineIndex = parseInt((e.target as HTMLElement).dataset.line!);
    const textarea = document.getElementById(
      "notes-textarea"
    ) as HTMLTextAreaElement;
    const lines = textarea.value.split("\n");
    const line = lines[lineIndex];

    // Get current time from line
    const timeMatch = line.match(/\{time:([^}]+)\}/);
    const currentMinutes = timeMatch
      ? markdownUtils.utils.parseTime(timeMatch[1])
      : 0;

    // Toggle timer
    const result = TimeTracker.toggleTimer(lineIndex, currentMinutes);

    // Update markdown with new time if stopped
    if (result.action === "stopped") {
      textarea.value = markdownUtils.updateTaskTime(
        textarea.value,
        lineIndex,
        result.totalMinutes
      );
      saveNotes();
    }

    // Update preview
    updatePreview();
  }

  // Timer update loop - updates running timers every second
  function startTimerUpdateLoop(): void {
    // Clear existing interval if any
    if (timerUpdateInterval) {
      clearInterval(timerUpdateInterval);
    }

    // Update every second
    timerUpdateInterval = window.setInterval(() => {
      const activeTimers = TimeTracker.getActiveTimers();
      if (activeTimers.length === 0) return;

      // Update display for each active timer
      activeTimers.forEach((lineIndex) => {
        const currentTime = TimeTracker.getElapsedTime(lineIndex);
        const timerBtn = document.querySelector(
          `.timer-btn[data-line="${lineIndex}"]`
        );
        const timeDisplay = timerBtn?.previousElementSibling;

        if (timeDisplay && timeDisplay.classList.contains("todo-time")) {
          (timeDisplay as HTMLElement).textContent =
            markdownUtils.utils.formatTime(currentTime);
          timeDisplay.classList.add("running");
        }
      });
    }, 1000);
  }

  // Load notes from storage
  function loadNotes(): void {
    const today = new Date().toISOString().split("T")[0];
    (document.getElementById("note-date") as HTMLInputElement).value = today;
    loadNotesForDate(today);
  }

  // Load notes for a specific date
  function loadNotesForDate(date: string): void {
    chrome.storage.sync.get([date], (result: StorageData) => {
      const textarea = document.getElementById(
        "notes-textarea"
      ) as HTMLTextAreaElement;
      const noteValue = result[date];
      textarea.value = typeof noteValue === "string" ? noteValue : "";
      updatePreview();
    });
  }

  // Save notes to storage
  function saveNotes(): void {
    const date = (document.getElementById("note-date") as HTMLInputElement)
      .value;
    const notes = (
      document.getElementById("notes-textarea") as HTMLTextAreaElement
    ).value;
    const status = document.getElementById("save-status")!;

    if (!date) {
      status.textContent = "⚠️ Please select a date";
      status.className = "error";
      setTimeout(() => (status.textContent = ""), 2000);
      return;
    }

    chrome.storage.sync.set({ [date]: notes }, () => {
      status.textContent = "✓ Saved";
      status.className = "success";
      setTimeout(() => (status.textContent = ""), 2000);
    });
  }

  // Initialize when DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // Re-initialize if the page content changes (Google Calendar is a SPA)
  const observer = new MutationObserver(() => {
    if (!document.getElementById("calendar-notes-panel")) {
      init();
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: false,
  });
})();
