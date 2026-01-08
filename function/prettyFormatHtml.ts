import * as prettier from "prettier";

/**
 * Safely formats HTML using Prettier with specific settings.
 * If formatting fails (e.g., due to malformed HTML), it falls back to returning the original string.
 *
 * @param html - The raw HTML string to format.
 * @returns The formatted HTML string or the original if an error occurs.
 */
export async function prettyFormatHtml(html: string): Promise<string> {
  try {
    return await prettier.format(html, {
      parser: "html",
      tabWidth: 2,
      printWidth: 120,
      htmlWhitespaceSensitivity: "css",
      endOfLine: "lf",
    });
  } catch (e) {
    // If the raw HTML is too malformed for Prettier, return as is
    return html;
  }
}
