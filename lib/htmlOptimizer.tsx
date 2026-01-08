import * as cheerio from "cheerio";
import { prettyFormatHtml } from "@/function/prettyFormatHtml";

/**
 * Optimizes HTML for LLM consumption by stripping non-semantic tags
 * and attributes that consume tokens but add no value to the markdown conversion.
 */
export async function optimizeHtmlForLLM(html: string): Promise<string> {
  const $ = cheerio.load(html, null, false);

  // =========================================================================
  // 1. REMOVE NON-SEMANTIC / NOISE ELEMENTS
  // =========================================================================
  // Remove hidden inputs, forms, scripts, styles, etc. if they slipped through
  $(
    "script, style, noscript, form, input, button, select, textarea, iframe, meta, link",
  ).remove();

  // =========================================================================
  // 2. ATTRIBUTE PURGE
  // =========================================================================
  // We remove ALL attributes first, then restore only the critical ones.
  // This is more efficient/safer than trying to remove blacklisted attributes.
  $("*").each((_, el) => {
    const $el = $(el);
    const tagName = $el.prop("tagName")?.toLowerCase() || "";

    // Store essential attributes
    const href = tagName === "a" ? $el.attr("href") : null;
    const src = tagName === "img" ? $el.attr("src") : null;
    const alt = tagName === "img" ? $el.attr("alt") : null;
    const colspan =
      tagName === "td" || tagName === "th" ? $el.attr("colspan") : null;
    const rowspan =
      tagName === "td" || tagName === "th" ? $el.attr("rowspan") : null;

    // Clear all attributes (The "Nuclear Option")
    // @ts-ignore - Cheerio types sometimes complain about accessing attribs directly
    if (el.attribs) el.attribs = {};

    // Restore Essentials
    if (href) $el.attr("href", href);
    if (src) $el.attr("src", src);
    if (alt) $el.attr("alt", alt);
    if (colspan) $el.attr("colspan", colspan);
    if (rowspan) $el.attr("rowspan", rowspan);
  });

  // =========================================================================
  // 3. SEMANTIC UNWRAP
  // =========================================================================
  // Unwrap containers that don't map to Markdown (div, section, span, etc.)
  // We keep: p, h1-6, ul, ol, li, table, tr, td, th, blockquote, pre, code, a, img, b, i, strong, em
  const UNWRAP_SELECTORS = [
    "div",
    "section",
    "article",
    "main",
    "aside",
    "header",
    "footer",
    "nav",
    "span",
    "figure", // We unwrap figure but might want to keep content
    "figcaption",
  ].join(",");

  // Repeatedly unwrap until no more match.
  // This handles nested divs like <div><div>Content</div></div>
  let hasUnwrapped = true;
  while (hasUnwrapped) {
    hasUnwrapped = false;
    $(UNWRAP_SELECTORS).each((_, el) => {
      const $el = $(el);
      // Only unwrap if it doesn't have complex siblings that might break structure
      // For now, we aggressively unwrap.
      $el.replaceWith($el.contents());
      hasUnwrapped = true;
    });
  }

  // =========================================================================
  // 4. WHITESPACE MINIFICATION
  // =========================================================================
  // LLMs understand structure without excessive newlines.
  // This removes empty text nodes and collapses whitespace.
  let optimized = $.html();

  // Collapse multiple newlines into max 2
  optimized = optimized.replace(/\n\s*\n\s*\n/g, "\n\n");

  // Remove spaces between tags (e.g. </p> <p> -> </p><p>) to save tokens
  // Be careful not to merge words.
  // We assume semantic block tags handle their own spacing in the LLM's mind.

  const pretty = await prettyFormatHtml(optimized.trim());

  // Remove leading whitespace from each line to save tokens
  return pretty
    .split("\n")
    .map((line) => line.trimStart())
    .join("\n")
    .trim();
}
