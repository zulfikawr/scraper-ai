import { GoogleGenAI } from "@google/genai";
import logger from "../../utils/logger";

const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not defined");
  return new GoogleGenAI({ apiKey });
};

/**
 * Converts a specific HTML fragment (like a table or chart) to Markdown
 * using AI, because standard libraries fail at this specific task.
 */
export async function convertFragmentWithAI(
  htmlFragment: string,
  type: "table" | "math" | "code" | "svg",
): Promise<string> {
  try {
    const client = getGeminiClient();
    // Simplified prompt for fragments
    const prompt = `
      You are a specialized HTML-to-Markdown converter.
      Convert the following ${type.toUpperCase()} HTML snippet into clean, formatted Markdown.
      
      RULES:
      - Return ONLY the markdown. No intro, no outro, no "\`\`\`" wrappers.
      - For Tables: Preserve headers and alignment. If it has merged cells (colspan/rowspan) that Markdown doesn't support, approximate it using list format or a simplified table.
      - For Math: Use LaTeX format with $ or $$ delimiters.
      - For SVG: Describe the chart/image content briefly if possible, or extract text.
      
      SNIPPET:
      ${htmlFragment}
    `;

    const response = await client.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: { temperature: 0.1 },
    });

    return response.text?.trim() || "";
  } catch (error) {
    logger.error(`Fragment conversion failed for ${type}`, error);
    return ""; // Fail silently so the main converter just keeps the HTML or text
  }
}
