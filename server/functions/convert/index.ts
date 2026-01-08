import * as cheerio from "cheerio";
import { Element } from "domhandler";
import TurndownService from "turndown";
// @ts-ignore
import { gfm } from "turndown-plugin-gfm";
import { ScrapeOptions } from "@/types";
import { convertFragmentWithAI } from "./fragmentConvert";
import logger from "../../utils/logger";
import { HTMLElement } from "linkedom";

const MAX_AI_ELEMENTS = 3;
const AI_TIMEOUT_MS = 8000;
const MAX_TABLE_ROWS = 80;

/**
 * Fallback: Transforms vertical "Infobox" into a clean standard Table.
 * FLATTENS lists inside cells to ensure valid GFM table syntax.
 */
function transformInfoboxToHtml(
  $: cheerio.CheerioAPI,
  element: Element,
  pageTitle: string,
): void {
  const $table = $(element);
  const titleLower = pageTitle.toLowerCase();

  // Container for Image + Clean Table
  const $container = $("<div>").addClass("infobox-converted");

  // Clean Table
  const $cleanTable = $("<table>").append(
    "<thead><tr><th>Property</th><th>Value</th></tr></thead>",
  );
  const $tbody = $("<tbody>");

  $table.find("tr").each((_, tr) => {
    const $tr = $(tr);
    const cells = $tr.find("th, td");

    // TYPE 1: Header/Image Row
    if (cells.length === 1) {
      const $cell = $(cells[0]);
      const text = $cell.text().trim();

      // Remove Duplicate Title
      if (text.toLowerCase() === titleLower) return;

      // Extract Images (Move out of table)
      const $img = $cell.find("img");
      if ($img.length > 0) {
        const $imgDiv = $("<div>").append($cell.html() || "");
        $container.append($imgDiv);

        // Capture caption text if it exists (e.g. "Official brand logo")
        const caption = $cell.text().trim();
        if (caption && caption !== text) {
          $container.append(`<p><em>${caption}</em></p>`);
        }
        return;
      }

      // Section Header (Optional: keep or skip. Skipping is cleaner for key-value tables)
      // $tbody.append(`<tr><td colspan="2"><strong>${text}</strong></td></tr>`);
    }
    // TYPE 2: Key-Value Pair
    else if (cells.length >= 2) {
      const $key = $(cells[0]);
      const $val = $(cells[1]);
      const keyText = $key.text().trim();

      // --- CRITICAL FIX: FLATTEN LISTS ---
      // Markdown tables break if you put a list inside. We must convert <ul> to text.

      // 1. Replace <br> with commas/spaces
      $val.find("br").replaceWith(", ");

      // 2. Process Lists: Convert <li>Item</li> to "Item, "
      $val.find("li").each((_, li) => {
        $(li).append(", ");
      });

      // 3. Get HTML with links preserved
      let valHtml = $val.html() || "";

      // 4. Strip block tags but keep inline tags (a, strong, em, code)
      // This regex preserves links but removes <ul>, <p>, <div> wrappers
      valHtml = valHtml
        .replace(/<\/?(ul|ol|li|p|div)[^>]*>/gi, "")
        .replace(/,\s*,/g, ",") // Cleanup double commas
        .replace(/,\s*$/g, ""); // Remove trailing comma

      // 5. Final Trim
      valHtml = valHtml.trim();

      if (keyText && valHtml) {
        $tbody.append(
          `<tr><td><strong>${keyText}</strong></td><td>${valHtml}</td></tr>`,
        );
      }
    }
  });

  $cleanTable.append($tbody);

  if ($tbody.children().length > 0) {
    $container.append($cleanTable);
  }

  $table.replaceWith($container);
}

function normalizeDom($: cheerio.CheerioAPI, title: string) {
  const docTitle = title.toLowerCase();

  $(
    ".mw-editsection, .reference, .reflist, .navbox, .catlinks, #mw-navigation, #footer, .mw-references-wrap, .sidebar, script, style, noscript, iframe, button, input, nav, footer, .hatnote",
  ).remove();

  $("h1, h2, h3, h4, h5, h6").each((_, el) => {
    const $el = $(el);
    const $embeddedTable = $el.find("table");
    if ($embeddedTable.length > 0) {
      $el.after($embeddedTable);
      if ($el.text().trim().length === 0) $el.remove();
    }
  });

  $("h1, h2, .title, .mw-page-title-main, .infobox-title").each((_, el) => {
    const $el = $(el);
    if ($el.prevAll().length > 8) return;
    const text = $el.text().trim().toLowerCase();
    if (text === docTitle) $el.remove();
  });
}

function isInfobox($table: cheerio.Cheerio<Element>): boolean {
  const cls = $table.attr("class") || "";
  if (/infobox|biota|vcard/i.test(cls)) return true;
  const headerLeftCount = $table.find("tr > th:first-child").length;
  const rows = $table.find("tr").length;
  return rows > 2 && headerLeftCount / rows > 0.5;
}

function isComplexGrid($table: cheerio.Cheerio<Element>): boolean {
  const html = $table.html() || "";
  const rows = $table.find("tr").length;
  if (rows > MAX_TABLE_ROWS) return false;
  return html.includes("colspan") || html.includes("rowspan");
}

const convertWithTimeout = async (
  snippet: string,
  type: "table" | "math" | "code" | "svg",
): Promise<string | null> => {
  return new Promise((resolve) => {
    let isSettled = false;
    convertFragmentWithAI(snippet, type)
      .then((res) => {
        if (!isSettled) {
          isSettled = true;
          resolve(res);
        }
      })
      .catch(() => {
        if (!isSettled) {
          isSettled = true;
          resolve(null);
        }
      });
    setTimeout(() => {
      if (!isSettled) {
        isSettled = true;
        resolve(null);
      }
    }, AI_TIMEOUT_MS);
  });
};

export async function convertToMarkdown(
  html: string,
  options: ScrapeOptions,
): Promise<string> {
  const $ = cheerio.load(html, null, false);

  let title =
    $("meta[property='og:title']").attr("content") ||
    $("title").text().trim() ||
    $("h1").first().text().trim() ||
    "Untitled";
  title = title.split(" - ")[0].trim();

  normalizeDom($, title);

  const aiPromises: Promise<void>[] = [];
  let aiCount = 0;

  $("table").each((index, el) => {
    const $el = $(el as unknown as Element);
    const element = el as unknown as Element;
    const isBox = isInfobox($el);
    const isComplex = isComplexGrid($el);

    if (aiCount >= MAX_AI_ELEMENTS || (!isBox && !isComplex)) {
      return;
    }

    aiCount++;
    const snippet = $.html(element);
    const placeholderId = `ai-table-${index}`;

    const $placeholder = $(
      `<div id="${placeholderId}" data-ai-replacement="true"></div>`,
    );
    $el.replaceWith($placeholder);

    const promise = convertWithTimeout(snippet, "table").then((md) => {
      if (md) {
        $(`#${placeholderId}`).text(md);
      } else {
        // FALLBACK
        if (isBox) {
          const $temp = cheerio.load(snippet, null, false);
          transformInfoboxToHtml(
            $temp,
            $temp("table")[0] as unknown as Element,
            title,
          );
          $(`#${placeholderId}`).replaceWith($temp.html());
        } else {
          // Grid fallback
          const simpleSnippet = snippet
            .replace(/colspan="[^"]*"/gi, "")
            .replace(/rowspan="[^"]*"/gi, "");
          $(`#${placeholderId}`).replaceWith(simpleSnippet);
        }
      }
    });
    aiPromises.push(promise);
  });

  if (aiPromises.length > 0) {
    try {
      await Promise.all(aiPromises);
    } catch (e) {
      logger.error(e);
    }
  }

  const turndownService = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    hr: "---",
  });

  turndownService.use(gfm);

  turndownService.addRule("aiReplacements", {
    filter: (node) => {
      return (
        node.nodeType === 1 &&
        (node as HTMLElement).getAttribute("data-ai-replacement") === "true"
      );
    },
    replacement: (content, node) => {
      return `\n\n${node.textContent}\n\n`;
    },
  });

  turndownService.remove(["script", "style", "noscript", "iframe", "form"]);

  let markdown = turndownService.turndown($.html());

  const titleHeader = `# ${title}`;
  markdown = markdown.replace(/^# .+\n+/gm, (match) => {
    if (match.toLowerCase().includes(title.toLowerCase())) return "";
    return match;
  });

  return `${titleHeader}\n\n${markdown.trim()}`;
}
