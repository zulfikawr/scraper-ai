import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import * as cheerio from "cheerio";
import { prettyFormatHtml } from "@/function/prettyFormatHtml";
import type { ScrapeOptions } from "@/types";

interface CleanedResult {
  title: string;
  cleanedHtml: string;
}

export async function cleanHtml(
  rawHtml: string,
  url?: string,
  options: ScrapeOptions = {},
): Promise<CleanedResult> {
  // =========================================================================
  // 1. PRE-PROCESSING (Cheerio)
  // =========================================================================
  const $pre = cheerio.load(rawHtml);

  // A. Remove Noise
  $pre(
    "script, style, noscript, nav, footer, header, aside, iframe, [hidden]",
  ).remove();

  // B. CRITICAL FIX: Flatten Code Blocks
  // We remove all the <span> tags inside <code> blocks but keep the text.
  // This lowers the "tag density", forcing Readability to treat it as meaningful content.
  $pre("pre code").each((_, el) => {
    const $el = $pre(el);
    // Get the raw text (removes <span class="text-blue-500">...</span>)
    const rawCode = $el.text();
    // Replace the inner HTML with the clean raw text
    $el.text(rawCode);
  });

  // C. Wrap naked pre tags to boost score
  // Readability sometimes ignores <pre> if it's a direct child of body or weird divs.
  // Wrapping it in <p> or <figure> helps.
  $pre("pre").each((_, el) => {
    const $el = $pre(el);
    if ($el.parent().prop("tagName") !== "FIGURE") {
      $el.wrap("<figure></figure>");
    }
  });

  const preCleanedHtml = $pre.html();

  // =========================================================================
  // 2. MOZILLA READABILITY
  // =========================================================================
  const { document } = parseHTML(preCleanedHtml);

  const reader = new Readability(document, {
    charThreshold: 0, // Ensure short code snippets aren't skipped
    keepClasses: false, // We do NOT want Tailwind classes
    nbTopCandidates: 5,
  });

  const article = reader.parse();

  // Fallback
  let title = article?.title || document.title || "Untitled Page";
  let contentHtml = article?.content || "";

  // If Readability failed (returned null or empty), fallback to our pre-cleaned version
  if (!contentHtml || contentHtml.length < 50) {
    // If our pre-cleaned version has content, use it.
    // We strip the outer <html><body> tags here to match Readability's output style
    contentHtml = $pre("body").html() || preCleanedHtml;
  }

  // =========================================================================
  // 3. CHEERIO POST-PROCESSING
  // =========================================================================
  // Now we clean up the result one last time
  if (contentHtml) {
    const $ = cheerio.load(contentHtml, null, false);

    // Restore H1 if missing (Readability often strips it)
    if (title) {
      const h1 = $("h1").first();
      const h1Text = h1.text().trim();

      const isTitlePresent =
        h1.length > 0 &&
        h1Text.length > 0 &&
        (title.toLowerCase().includes(h1Text.toLowerCase()) ||
          h1Text.toLowerCase().includes(title.toLowerCase()));

      if (!isTitlePresent) {
        $.root().prepend(`<h1>${title}</h1>`);
      }
    }

    // A. Resolve Relative URLs
    if (url) {
      if (options.includeLinks) {
        $("a").each((_, el) => {
          const href = $(el).attr("href");
          if (href) {
            try {
              $(el).attr("href", new URL(href, url).href);
            } catch (_) {}
          }
        });
      }

      if (options.includeImages) {
        $("img").each((_, el) => {
          const src = $(el).attr("src");
          if (src) {
            try {
              $(el).attr("src", new URL(src, url).href);
            } catch (_) {}
          }
        });
      }
    }

    // B. Clean Images
    if (!options.includeImages) {
      $("img").remove();
    }

    // C. Clean Links
    if (!options.includeLinks) {
      $("a").each((_, el) => {
        const $el = $(el);
        $el.replaceWith($el.contents());
      });
    }

    // D. FINAL CLEANUP: Remove ALL remaining classes/IDs/Attributes
    // This ensures no Tailwind garbage is left for the AI tokens.
    $("*").each((_, el) => {
      // We only keep 'src' and 'href'. Remove everything else.
      const attribs = (el as any).attribs;
      Object.keys(attribs).forEach((attr) => {
        if (attr !== "src" && attr !== "href") {
          $(el).removeAttr(attr);
        }
      });
    });

    // E. Remove redundant nested divs (<div><div>...</div></div>)
    // We repeatedly unwrap divs that contain only a single div child until no more changes are made.
    let changed = true;
    while (changed) {
      changed = false;
      $("div").each((_, el) => {
        const $el = $(el);
        const children = $el.children();
        // Check if there is exactly one element child and it is a div
        if (children.length === 1 && children.get(0)?.tagName === "div") {
          // Ensure there is no significant text content alongside the child div
          const textContent = $el
            .contents()
            .filter((_, node) => node.type === "text")
            .text()
            .trim();

          if (!textContent) {
            $el.replaceWith(children);
            changed = true;
            // Break the loop to restart scanning (simplifies handling live DOM changes)
            return false;
          }
        }
      });
    }

    contentHtml = $.html();
  }

  // =========================================================================
  // 4. FINAL FORMATTING
  // =========================================================================
  const finalHtml = `<!DOCTYPE html>
<html>
<head>
<title>${title}</title>
</head>
<body>
${contentHtml}
</body>
</html>`;

  const prettyHtml = await prettyFormatHtml(finalHtml);

  return { title, cleanedHtml: prettyHtml };
}
