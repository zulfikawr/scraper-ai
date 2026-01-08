import React, { useState, useEffect } from "react";
import {
  Eye,
  Code2,
  FileJson2,
  Copy,
  Check,
  ExternalLink,
  X,
  Maximize2,
  Minimize2,
  Activity,
  Zap,
} from "lucide-react";
import { TabType, ScrapeStatus } from "../types";
import { useAppContext } from "../context/AppContext";
import { renderMarkdown } from "../function/renderMarkdown";
import { CodeEditor } from "./CodeEditor";
import { renderHtml } from "@/function/renderHtml";
// IMPORT THE NEW TOOLS
import { scanComplexity, ComplexityResult } from "@/lib/complexityScanner";
import { optimizeHtmlForLLM } from "@/lib/htmlOptimizer";

type ResultsMode = "convert" | "scrape" | "clean";

interface ResultsSectionProps {
  mode?: ResultsMode;
}

// Extend TabType locally if needed, or just cast string
type ExtendedTabType = TabType | "complexity";

const ResultsSection: React.FC<ResultsSectionProps> = ({
  mode = "convert",
}) => {
  const {
    scrapeResult,
    html,
    markdown,
    isMaximized,
    status,
    setStatus,
    setScrapeResult,
    setHtml,
    setMarkdown,
    setIsMaximized,
  } = useAppContext();

  const [activeTab, setActiveTab] = useState<ExtendedTabType>("preview");
  const [copied, setCopied] = useState(false);
  const [complexityData, setComplexityData] = useState<ComplexityResult | null>(
    null,
  );

  useEffect(() => {
    if (status === ScrapeStatus.SUCCESS && scrapeResult) {
      setIsMaximized(true);

      const effectiveMode = scrapeResult.mode || mode;

      if (effectiveMode === "scrape") {
        setActiveTab("raw");
      } else if (effectiveMode === "clean") {
        setActiveTab("preview");
      } else {
        setActiveTab("preview");
      }
    }
  }, [status, scrapeResult, setIsMaximized, mode]);

  useEffect(() => {
    if (isMaximized) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
  }, [isMaximized]);

  const handleClose = () => {
    setStatus(ScrapeStatus.IDLE);
    setScrapeResult(null);
    setHtml("");
    setMarkdown("");
    setIsMaximized(false);
    setComplexityData(null);
  };

  const handleMaximize = () => {
    setIsMaximized(!isMaximized);
  };

  const handleCopy = () => {
    if (!scrapeResult) return;

    let textToCopy = "";

    if (activeTab === "markdown") {
      textToCopy = markdown;
    } else if (activeTab === "raw") {
      textToCopy = html;
    } else if (activeTab === "complexity" && complexityData) {
      textToCopy = JSON.stringify(complexityData, null, 2);
    } else if (activeTab === "preview") {
      const effectiveMode = scrapeResult.mode || mode;
      textToCopy = effectiveMode === "convert" ? markdown : html;
    }

    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // --- NEW HANDLERS ---

  const handleComplexityCheck = () => {
    const result = scanComplexity(html);
    setComplexityData(result);
    setActiveTab("complexity");
  };

  const handleOptimizeHtml = async () => {
    const optimized = await optimizeHtmlForLLM(html);
    setHtml(optimized);
    setActiveTab("raw");
  };

  if (!scrapeResult) return null;

  const effectiveMode = scrapeResult.mode || mode;
  const isMarkdownMode = effectiveMode === "convert";
  const isHtmlMode = effectiveMode === "clean" || effectiveMode === "scrape";

  return (
    <div
      className={`w-full bg-white flex flex-col overflow-hidden ${
        isMaximized
          ? "fixed inset-0 z-50 rounded-none h-full"
          : "relative h-[calc(100vh-4rem)] min-h-[500px] rounded-xl shadow-[0_4px_20px_-2px_rgba(0,0,0,0.1)] border border-zinc-200 mt-8"
      }`}
    >
      {/* Header */}
      <div className="flex flex-col border-b border-zinc-100 shrink-0 bg-white z-20">
        <div className="px-4 py-3 sm:px-6 sm:py-4 flex items-start justify-between gap-4">
          <div className="overflow-hidden flex-grow min-w-0">
            <h2
              className="text-base font-semibold text-zinc-900 truncate pr-4"
              title={scrapeResult.title}
            >
              {scrapeResult.title}
            </h2>

            <a
              href={scrapeResult.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-zinc-400 hover:text-zinc-600 flex items-center gap-1 mt-1 truncate font-mono transition-colors w-fit"
            >
              {(() => {
                try {
                  return new URL(scrapeResult.url).hostname;
                } catch {
                  return scrapeResult.url;
                }
              })()}{" "}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* --- NEW TEST BUTTONS (HTML MODE ONLY) --- */}
            {isHtmlMode && (
              <div className="hidden sm:flex items-center gap-2 mr-2 border-r border-zinc-200 pr-4">
                <button
                  onClick={handleComplexityCheck}
                  className="flex items-center gap-1.5 px-3 py-1.5 h-9 bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-medium rounded-lg transition-colors border border-purple-200"
                  title="Analyze HTML complexity"
                >
                  <Activity className="h-3.5 w-3.5" />
                  Check Score
                </button>
                <button
                  onClick={handleOptimizeHtml}
                  className="flex items-center gap-1.5 px-3 py-1.5 h-9 bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-medium rounded-lg transition-colors border border-amber-200"
                  title="Strip non-semantic tags"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Optimize
                </button>
              </div>
            )}

            <button
              onClick={handleCopy}
              className="flex items-center gap-2 px-3 py-1.5 h-9 bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 text-zinc-600 text-xs font-medium rounded-lg transition-colors mr-2"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied" : "Copy"}
            </button>

            <div className="flex items-center gap-1 bg-zinc-50 border border-zinc-200 p-1 h-9 rounded-lg border border-zinc-100">
              <button
                onClick={handleMaximize}
                className="p-1.5 hover:bg-zinc-100 text-zinc-600 rounded-md transition-all"
                title={isMaximized ? "Restore" : "Maximize"}
              >
                {isMaximized ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>

              <button
                onClick={handleClose}
                className="p-1.5 text-zinc-600 hover:text-red-600 hover:bg-red-50 rounded-md transition-all"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex px-4 sm:px-6 gap-6 overflow-x-auto no-scrollbar">
          {/* Preview Tab */}
          <TabButton
            active={activeTab === "preview"}
            onClick={() => setActiveTab("preview")}
            icon={<Eye className="h-4 w-4" />}
            label="Preview"
          />

          {/* Complexity Tab (Only visible when active) */}
          {activeTab === "complexity" && (
            <TabButton
              active={true}
              onClick={() => {}}
              icon={<Activity className="h-4 w-4" />}
              label="Complexity Analysis"
            />
          )}

          {/* Editor Tab (Context aware) */}
          {isMarkdownMode && (
            <TabButton
              active={activeTab === "markdown"}
              onClick={() => setActiveTab("markdown")}
              icon={<FileJson2 className="h-4 w-4" />}
              label="Markdown Editor"
            />
          )}

          {isHtmlMode && (
            <TabButton
              active={activeTab === "raw"}
              onClick={() => setActiveTab("raw")}
              icon={<Code2 className="h-4 w-4" />}
              label="HTML Editor"
            />
          )}
        </div>
      </div>

      {/* Content Area */}
      <div className="relative flex-grow bg-zinc-50/50 overflow-hidden flex flex-col">
        {/* --- PREVIEW TAB --- */}
        {activeTab === "preview" && (
          <div className="absolute inset-0 overflow-y-auto custom-scrollbar">
            <div className="max-w-3xl mx-auto p-6 sm:p-8">
              {isMarkdownMode ? (
                <div className="prose max-w-none">
                  {renderMarkdown(markdown)}
                </div>
              ) : (
                <div className="prose max-w-none">{renderHtml(html)}</div>
              )}
            </div>
          </div>
        )}

        {/* --- COMPLEXITY TAB --- */}
        {activeTab === "complexity" && complexityData && (
          <div className="absolute inset-0 overflow-y-auto custom-scrollbar bg-white p-8">
            <div className="max-w-2xl mx-auto">
              <div
                className={`p-6 rounded-xl border ${
                  complexityData.isComplex
                    ? "bg-red-50 border-red-200"
                    : "bg-green-50 border-green-200"
                } mb-8`}
              >
                <h3
                  className={`text-lg font-bold ${
                    complexityData.isComplex ? "text-red-800" : "text-green-800"
                  } mb-2`}
                >
                  Verdict:{" "}
                  {complexityData.isComplex ? "AI REQUIRED" : "TURNDOWN SAFE"}
                </h3>
                <p className="text-zinc-600">
                  Total Complexity Score:{" "}
                  <span className="font-mono font-bold text-zinc-900">
                    {complexityData.score}
                  </span>
                </p>
              </div>

              <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-wider mb-4">
                Detailed Breakdown
              </h4>
              <ul className="space-y-3">
                {complexityData.reason.length === 0 ? (
                  <li className="text-zinc-500 italic">
                    No complex elements detected.
                  </li>
                ) : (
                  complexityData.reason.map((reason, idx) => (
                    <li
                      key={idx}
                      className="flex items-center gap-3 p-3 bg-zinc-50 border border-zinc-100 rounded-lg"
                    >
                      <div className="h-2 w-2 rounded-full bg-orange-400 shrink-0" />
                      <span className="text-zinc-700">{reason}</span>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        )}

        {/* --- MARKDOWN EDITOR TAB --- */}
        {activeTab === "markdown" && isMarkdownMode && (
          <CodeEditor
            code={markdown}
            setCode={setMarkdown}
            language="markdown"
          />
        )}

        {/* --- HTML EDITOR TAB --- */}
        {activeTab === "raw" && isHtmlMode && (
          <CodeEditor code={html} setCode={setHtml} language="html" />
        )}
      </div>
    </div>
  );
};

const TabButton: React.FC<{
  active: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
}> = ({ active, onClick, label, icon }) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-2 py-3 text-sm font-medium border-b-2 transition-all ${
      active
        ? "border-zinc-900 text-zinc-900"
        : "border-transparent text-zinc-400 hover:text-zinc-600 hover:border-zinc-200"
    }`}
  >
    {icon}
    {label}
  </button>
);

export default ResultsSection;
