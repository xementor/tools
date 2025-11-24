/**
 * Modular Markdown Parser with Todo & Time Tracking Support
 */

export interface TodoData {
  checked: boolean;
  text: string;
  time: string;
  timeMinutes: number;
}

export interface SectionData {
  headerIndex: number;
  headerText: string;
  tasks: Array<{ index: number; todo: TodoData }>;
  totalMinutes: number;
}

// ========== UTILITY FUNCTIONS ==========
export const utils = {
  escapeHtml(text: string): string {
    const map: { [key: string]: string } = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return text.replace(/[&<>"']/g, (m) => map[m]);
  },

  getCurrentTime(): string {
    const now = new Date();
    return now.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  },

  parseTime(timeStr: string): number {
    // Parse time like "30m", "1h 15m", "90m" to minutes
    if (!timeStr) return 0;
    let totalMinutes = 0;

    const hours = timeStr.match(/(\d+)h/);
    const minutes = timeStr.match(/(\d+)m/);

    if (hours) totalMinutes += parseInt(hours[1]) * 60;
    if (minutes) totalMinutes += parseInt(minutes[1]);

    return totalMinutes;
  },

  formatTime(minutes: number): string {
    // Format minutes to "1h 30m" or "45m"
    if (minutes < 60) return `${minutes}m`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  },
};

// ========== TODO PARSER ==========
export const todoParser = {
  parse(line: string): TodoData | null {
    // Match: - [ ] Task name {time:30m} or - [x] Task name {time:30m}
    const todoRegex =
      /^(-|\*|\+)\s*\[([ x])\]\s*(.*?)(?:\s*\{time:([^}]+)\})?$/;
    const match = line.match(todoRegex);

    if (!match) return null;

    return {
      checked: match[2] === "x",
      text: match[3].trim(),
      time: match[4] || "0m",
      timeMinutes: utils.parseTime(match[4] || "0m"),
    };
  },

  render(todoData: TodoData, lineIndex: number): string {
    const checkedClass = todoData.checked ? "checked" : "";
    const checkedAttr = todoData.checked ? "checked" : "";
    const taskId = `task-${lineIndex}`;

    return `
      <div class="todo-item ${checkedClass}" data-line="${lineIndex}">
        <input type="checkbox" 
               id="${taskId}" 
               class="todo-checkbox" 
               ${checkedAttr}
               data-line="${lineIndex}">
        <label for="${taskId}" class="todo-label">${utils.escapeHtml(
      todoData.text
    )}</label>
        <span class="todo-time">${todoData.time}</span>
        <button class="timer-btn" data-line="${lineIndex}" data-action="toggle">
          ${todoData.timeMinutes > 0 ? "⏸️" : "▶️"}
        </button>
      </div>
    `;
  },
};

// ========== SECTION PARSER (H3 with totals) ==========
export const sectionParser = {
  calculateSectionTotals(lines: string[]): SectionData[] {
    const sections: SectionData[] = [];
    let currentSection: SectionData | null = null;

    lines.forEach((line, index) => {
      // Check if it's an H3 header
      if (line.trim().startsWith("### ")) {
        if (currentSection) {
          sections.push(currentSection);
        }
        currentSection = {
          headerIndex: index,
          headerText: line.replace(/^###\s*/, "").trim(),
          tasks: [],
          totalMinutes: 0,
        };
      } else if (currentSection) {
        // Check if it's a todo
        const todo = todoParser.parse(line.trim());
        if (todo) {
          currentSection.tasks.push({ index, todo });
          currentSection.totalMinutes += todo.timeMinutes;
        }
      }
    });

    if (currentSection) {
      sections.push(currentSection);
    }

    return sections;
  },

  renderSectionTotal(totalMinutes: number): string {
    if (totalMinutes === 0) return "";
    return `<div class="section-total"><strong>Total: ${utils.formatTime(
      totalMinutes
    )}</strong></div>`;
  },
};

// ========== BASIC MARKDOWN PARSER ==========
export const basicMarkdown = {
  parse(text: string): string {
    if (!text) return "";

    let html = utils.escapeHtml(text);

    // Headers
    html = html.replace(/^### (.*?)$/gm, "<h3>$1</h3>");
    html = html.replace(/^## (.*?)$/gm, "<h2>$1</h2>");
    html = html.replace(/^# (.*?)$/gm, "<h1>$1</h1>");

    // Bold
    html = html.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/__(.*?)__/g, "<strong>$1</strong>");

    // Italic
    html = html.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    html = html.replace(/_([^_]+)_/g, "<em>$1</em>");

    // Code blocks
    html = html.replace(/```(.*?)```/gs, "<pre><code>$1</code></pre>");

    // Inline code
    html = html.replace(/`(.*?)`/g, "<code>$1</code>");

    // Links
    html = html.replace(
      /\[(.*?)\]\((.*?)\)/g,
      '<a href="$2" target="_blank">$1</a>'
    );

    return html;
  },
};

// ========== MAIN MARKDOWN CONVERTER ==========
export const markdownUtils = {
  toHtml(markdown: string): string {
    if (!markdown) return "";

    const lines = markdown.split("\n");
    const sections = sectionParser.calculateSectionTotals(lines);
    let html = "";
    let currentSectionIndex = 0;
    let currentSection = sections[currentSectionIndex];
    let inList = false;

    lines.forEach((line, index) => {
      const trimmed = line.trim();

      // Check if we've finished a section (next H3 or end)
      if (currentSection && index > currentSection.headerIndex) {
        const nextSection = sections[currentSectionIndex + 1];
        if (nextSection && index === nextSection.headerIndex) {
          // End current section with total
          if (inList) {
            html += "</ul>";
            inList = false;
          }
          html += sectionParser.renderSectionTotal(currentSection.totalMinutes);
          currentSectionIndex++;
          currentSection = nextSection;
        }
      }

      // Parse todo items
      const todo = todoParser.parse(trimmed);
      if (todo) {
        if (!inList) {
          html += '<ul class="todo-list">';
          inList = true;
        }
        html += "<li>" + todoParser.render(todo, index) + "</li>";
        return;
      }

      // Regular list items (non-todo)
      if (/^(-|\*|\+)\s+/.test(trimmed) && !trimmed.includes("[")) {
        if (!inList) {
          html += "<ul>";
          inList = true;
        }
        const text = trimmed.replace(/^(-|\*|\+)\s+/, "");
        html += "<li>" + basicMarkdown.parse(text) + "</li>";
        return;
      }

      // Close list if we're not in a list item anymore
      if (inList && !/^(-|\*|\+)/.test(trimmed)) {
        html += "</ul>";
        inList = false;
      }

      // Headers
      if (trimmed.startsWith("### ")) {
        html +=
          "<h3>" + utils.escapeHtml(trimmed.replace(/^###\s*/, "")) + "</h3>";
      } else if (trimmed.startsWith("## ")) {
        html +=
          "<h2>" + utils.escapeHtml(trimmed.replace(/^##\s*/, "")) + "</h2>";
      } else if (trimmed.startsWith("# ")) {
        html +=
          "<h1>" + utils.escapeHtml(trimmed.replace(/^#\s*/, "")) + "</h1>";
      } else if (trimmed === "") {
        html += "<br>";
      } else if (!todo) {
        // Regular paragraph
        html += "<p>" + basicMarkdown.parse(trimmed) + "</p>";
      }
    });

    // Close any remaining list
    if (inList) {
      html += "</ul>";
    }

    // Add section total for last section
    if (currentSection) {
      html += sectionParser.renderSectionTotal(currentSection.totalMinutes);
    }

    return html;
  },

  // Handle @now macro replacement in editor
  replaceNowMacro(text: string): string {
    return text.replace(/@now/g, utils.getCurrentTime());
  },

  // Update time metadata in markdown text
  updateTaskTime(markdown: string, lineIndex: number, newTime: number): string {
    const lines = markdown.split("\n");
    if (lineIndex >= lines.length) return markdown;

    const line = lines[lineIndex];
    const timeFormatted = utils.formatTime(newTime);

    // Update or add time metadata
    if (line.includes("{time:")) {
      lines[lineIndex] = line.replace(
        /\{time:[^}]+\}/,
        `{time:${timeFormatted}}`
      );
    } else {
      // Add time metadata before end of line
      const todoMatch = line.match(/^(-|\*|\+)\s*\[([ x])\]\s*(.*?)$/);
      if (todoMatch) {
        lines[
          lineIndex
        ] = `${todoMatch[1]} [${todoMatch[2]}] ${todoMatch[3]} {time:${timeFormatted}}`;
      }
    }

    return lines.join("\n");
  },

  // Toggle checkbox state
  toggleCheckbox(markdown: string, lineIndex: number): string {
    const lines = markdown.split("\n");
    if (lineIndex >= lines.length) return markdown;

    const line = lines[lineIndex];
    if (line.includes("[ ]")) {
      lines[lineIndex] = line.replace("[ ]", "[x]");
    } else if (line.includes("[x]")) {
      lines[lineIndex] = line.replace("[x]", "[ ]");
    }

    return lines.join("\n");
  },

  utils,
};

export default markdownUtils;
