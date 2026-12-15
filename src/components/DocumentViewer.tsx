"use client";

import React, { useRef, useState } from "react";
import {
  UploadCloud,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  RefreshCw,
  FileText,
  Image as ImageIcon,
  Loader2,
  Maximize2,
} from "lucide-react";

interface DocumentViewerProps {
  file: File | null;
  previewUrl: string | null;
  isAnalyzing: boolean;
  onFileSelected: (file: File) => void;
}

export function DocumentViewer({
  file,
  previewUrl,
  isAnalyzing,
  onFileSelected,
}: DocumentViewerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  const isPdf =
    file?.type === "application/pdf" ||
    file?.name.toLowerCase().endsWith(".pdf");

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      setZoom(1);
      setRotation(0);
      onFileSelected(droppedFile);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) {
      setZoom(1);
      setRotation(0);
      onFileSelected(picked);
    }
    e.target.value = "";
  };

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Pane Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex items-center gap-2">
          {isPdf ? (
            <FileText className="h-4 w-4 text-slate-600" />
          ) : (
            <ImageIcon className="h-4 w-4 text-slate-600" />
          )}
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
              Document Inspector
            </h2>
            {file && (
              <p className="max-w-[260px] truncate font-mono text-[11px] text-slate-500">
                {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {file && !isPdf && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))}
                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                title="Zoom Out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[44px] text-center font-mono text-[11px] font-medium text-slate-600">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.2).toFixed(2))))}
                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                title="Zoom In"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => r - 5)}
                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                title="Straighten Counter-Clockwise (-5°)"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => r + 90)}
                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                title="Rotate +90°"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setRotation(0);
                }}
                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                title="Reset View"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{file ? "Upload Another" : "Browse File"}</span>
          </button>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
        onChange={handleInputChange}
        className="hidden"
      />

      {/* Viewer / Drop Zone Body */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative flex min-h-[540px] flex-1 flex-col items-center justify-center overflow-auto bg-slate-100/80 p-4 transition ${
          isDragging ? "ring-2 ring-inset ring-sky-500 bg-sky-50/70" : ""
        }`}
      >
        {isAnalyzing && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-slate-900/45 backdrop-blur-[2px]">
            <div className="flex items-center gap-2.5 rounded-xl bg-white px-5 py-3.5 shadow-lg">
              <Loader2 className="h-5 w-5 animate-spin text-sky-600" />
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Analyzing with Gemini 2.5 Flash...
                </p>
                <p className="text-xs text-slate-500">
                  Extracting structured fields & running deterministic AP guardrails
                </p>
              </div>
            </div>
          </div>
        )}

        {!file || !previewUrl ? (
          <div
            onClick={() => inputRef.current?.click()}
            className="flex max-w-md cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center shadow-2xs transition hover:border-sky-400 hover:bg-sky-50/30"
          >
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-700">
              <UploadCloud className="h-7 w-7" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">
              Drop Supplier Invoice Here
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              Supports native digital <strong>PDFs</strong> and scanned{" "}
              <strong>PNG, JPG, or WebP</strong> documents up to 15 MB. Or pick
              one of the 6 test scenarios from{" "}
              <span className="font-semibold text-sky-700">
                Load Sample Test Invoice
              </span>{" "}
              above.
            </p>
            <span className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] px-4 py-2 text-xs font-semibold text-white shadow-sm">
              <UploadCloud className="h-4 w-4" />
              Select Invoice File
            </span>
          </div>
        ) : isPdf ? (
          <div className="h-full min-h-[600px] w-full overflow-hidden rounded-lg border border-slate-300 bg-white shadow-inner">
            <object
              data={previewUrl}
              type="application/pdf"
              className="h-full min-h-[600px] w-full"
            >
              <iframe
                src={previewUrl}
                title={file.name}
                className="h-full min-h-[600px] w-full border-0"
              />
            </object>
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center overflow-auto p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={file.name}
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                transformOrigin: "center center",
              }}
              className="max-h-[640px] max-w-full rounded border border-slate-300 bg-white object-contain shadow-md transition-transform duration-150"
            />
          </div>
        )}
      </div>
    </section>
  );
}
