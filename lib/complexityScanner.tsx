import * as cheerio from "cheerio";

export interface ComplexityResult {
  isComplex: boolean;
  score: number;
  reason: string[];
}

/**
 * Scans HTML to determine if it requires AI reasoning for conversion.
 * High complexity triggers the AI pipeline.
 * Low complexity routes to standard local Turndown.
 */
export function scanComplexity(html: string, threshold = 15): ComplexityResult {
  const $ = cheerio.load(html, null, false);
  let score = 0;
  const reason: string[] = [];

  // 1. Tables (Hard for standard converters, especially with merged cells)
  const tables = $("table");
  if (tables.length > 0) {
    let tableScore = 0;
    tables.each((_, el) => {
      const hasColspan = $(el).find("[colspan], [rowspan]").length > 0;
      // Simple tables are okay-ish, but merged cells are strict AI territory
      if (hasColspan) {
        tableScore += 10;
        reason.push("Table with merged cells");
      } else {
        tableScore += 4; // Simple table
      }
    });
    // Cap table score contribution
    score += Math.min(tableScore, 20);
    if (tableScore > 0 && !reason.includes("Table detected")) {
      reason.push(`Tables detected (${tables.length})`);
    }
  }

  // 2. Math / LaTeX (Standard converters fail these completely)
  const math = $("math, .math, .katex, [id^='MathJax']");
  if (math.length > 0) {
    score += 15;
    reason.push("Math/LaTeX notation");
  }
  // Check for inline latex delimiters often used in HTML
  if (/\\\[|\\\(|\$\$|\\begin\{/.test(html)) {
    score += 10;
    reason.push("Potential LaTeX patterns");
  }

  // 3. Code Blocks (Language detection is better with AI)
  const codeBlocks = $("pre code");
  if (codeBlocks.length > 0) {
    let codeScore = 0;
    codeBlocks.each((_, el) => {
      // If no class (language) is defined, AI is needed to guess it
      if (!$(el).attr("class")) {
        codeScore += 3;
      } else {
        codeScore += 1;
      }
    });
    score += Math.min(codeScore, 10);
    reason.push(`Code blocks (${codeBlocks.length})`);
  }

  // 4. SVG / Charts (Impossible for standard converters)
  const svgs = $("svg");
  if (svgs.length > 0) {
    // Only count if it looks like a chart (heuristic)
    if (svgs.length > 2 || html.includes("chart") || html.includes("graph")) {
      score += 10;
      reason.push("Complex SVG/Charts");
    }
  }

  // 5. Deep Nesting / Definition Lists (Hard to format cleanly)
  const dl = $("dl");
  if (dl.length > 0) {
    score += 5;
    reason.push("Definition Lists");
  }

  return {
    isComplex: score >= threshold,
    score,
    reason,
  };
}
