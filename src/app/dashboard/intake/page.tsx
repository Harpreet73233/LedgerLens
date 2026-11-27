"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  UploadCloud,
  FileText,
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  X,
  Loader2,
  ArrowRight,
} from "lucide-react";

interface InvoiceRecord {
  id: string;
  fileName: string;
  fileType?: string;
  fileSize?: string;
  fileHash?: string;
  status: string;
  metadata?: string;
  clientName?: string;
  returnPeriod?: string;
  createdAt?: string;
}

interface UploadProgress {
  name: string;
  progress: number;
  stage: string;
}

export default function InvoiceIntakePage() {
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadProgressList, setUploadProgressList] = useState<UploadProgress[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [clientName, setClientName] = useState("Alpha CA Firm");
  const [returnPeriod, setReturnPeriod] = useState("Oct 2026");
  const [duplicateAlert, setDuplicateAlert] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Compute SHA-256 hash
  async function computeHash(file: File): Promise<string> {
    const arrayBuffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest("SHA-256", arrayBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  // Fetch persisted invoices from NeonDB
  async function loadInvoices() {
    try {
      const res = await fetch("/api/intake");
      if (res.ok) {
        const data = await res.json();
        setInvoices(data.invoices || []);
      } else {
        const data = await res.json();
        setErrorMessage(data.error || "Failed to load invoices");
      }
    } catch (err: any) {
      console.error("Failed to load invoices:", err);
      setErrorMessage(err?.message || "Failed to load invoices");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInvoices();
  }, []);

  // Handle files
  async function handleFiles(files: FileList | File[]) {
    setDuplicateAlert(null);
    setErrorMessage(null);
    const fileArray = Array.from(files);

    for (const file of fileArray) {
      const allowedExts = [".pdf", ".jpg", ".jpeg", ".png", ".zip"];
      const ext = "." + file.name.split(".").pop()?.toLowerCase();
      if (!allowedExts.includes(ext)) {
        setErrorMessage(`Unsupported format: ${file.name}. Only PDF, JPG, PNG, and ZIP allowed.`);
        continue;
      }

      // Add to progress list
      const progressItem: UploadProgress = {
        name: file.name,
        progress: 20,
        stage: "Calculating cryptographic SHA-256 hash...",
      };
      setUploadProgressList((prev) => [progressItem, ...prev]);

      try {
        const hash = await computeHash(file);

        // Update progress
        setUploadProgressList((prev) =>
          prev.map((p) =>
            p.name === file.name
              ? { ...p, progress: 60, stage: "Uploading & extracting line items..." }
              : p
          )
        );

        const formData = new FormData();
        formData.append("file", file);
        formData.append("fileName", file.name);
        formData.append("fileType", file.type || "application/octet-stream");
        formData.append("fileSize", `${(file.size / (1024 * 1024)).toFixed(2)} MB`);
        formData.append("fileHash", hash);
        formData.append("clientName", clientName);
        formData.append("returnPeriod", returnPeriod);

        const res = await fetch("/api/intake", {
          method: "POST",
          body: formData,
        });

        if (res.status === 409) {
          const data = await res.json();
          setDuplicateAlert(
            `Duplicate file detected: "${file.name}" has already been processed in this batch.`
          );
          setUploadProgressList((prev) => prev.filter((p) => p.name !== file.name));
          continue;
        }

        if (!res.ok) {
          const err = await res.json();
          setErrorMessage(err.error || "Failed to process invoice intake");
          setUploadProgressList((prev) => prev.filter((p) => p.name !== file.name));
          continue;
        }

        // Finish progress
        setUploadProgressList((prev) =>
          prev.map((p) =>
            p.name === file.name
              ? { ...p, progress: 100, stage: "Validation complete" }
              : p
          )
        );

        setTimeout(async () => {
          setUploadProgressList((prev) => prev.filter((p) => p.name !== file.name));
          await loadInvoices();
        }, 500);
      } catch (err: any) {
        console.error("Upload error:", err);
        setErrorMessage(`Error processing ${file.name}: ${err?.message || "Unknown error"}`);
        setUploadProgressList((prev) => prev.filter((p) => p.name !== file.name));
      }
    }
  }

  // Delete single invoice
  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/intake/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        setErrorMessage(data.error || "Failed to delete record");
        return;
      }
      await loadInvoices();
    } catch (err: any) {
      console.error("Failed to delete record:", err);
      setErrorMessage(err?.message || "Failed to delete record");
    }
  }

  // Clear all invoices
  async function handleClearAll() {
    try {
      const res = await fetch("/api/intake?all=true", { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        setErrorMessage(data.error || "Failed to clear records");
        return;
      }
      await loadInvoices();
    } catch (err: any) {
      console.error("Failed to clear records:", err);
      setErrorMessage(err?.message || "Failed to clear records");
    }
  }

  // Dynamic real counts from NeonDB
  const totalUploaded = invoices.length;
  const verifiedCount = invoices.filter((i) => i.status === "PARSED").length;
  const failedCount = invoices.filter((i) => i.status === "FAILED").length;

  return (
    <div className="flex-1 flex flex-col bg-slate-50 min-h-screen overflow-y-auto">
      {/* Top Header */}
      <header className="px-8 pt-8 pb-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/60 bg-white">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Invoice Intake
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Upload purchase invoices to parse and extract data (PDF, JPG, PNG, or ZIP)
          </p>
          <div className="flex items-center gap-3 mt-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 transition-colors cursor-pointer">
              <span>Client: <strong className="text-slate-900">{clientName}</strong></span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 transition-colors cursor-pointer">
              <span>Return period: <strong className="text-slate-900">{returnPeriod}</strong></span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/reconciliation"
            className="inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors shadow-sm"
          >
            Run Reconciliation Queue
            <ArrowRight className="w-4 h-4 text-slate-300" />
          </Link>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="p-8 max-w-7xl w-full mx-auto space-y-6">
        {/* Duplicate or Error Alerts */}
        {duplicateAlert && (
          <div className="flex items-center justify-between p-4 bg-amber-50/80 border border-amber-200 rounded-xl text-amber-800 text-xs">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
              <span>{duplicateAlert}</span>
            </div>
            <button
              onClick={() => setDuplicateAlert(null)}
              className="text-amber-600 hover:text-amber-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="flex items-center justify-between p-4 bg-rose-50/80 border border-rose-200 rounded-xl text-rose-800 text-xs">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              onClick={() => setErrorMessage(null)}
              className="text-rose-600 hover:text-rose-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Bulk Intake Workspace Card */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-6 sm:p-8">
          <h2 className="text-base font-semibold text-slate-900 mb-4">
            Bulk Intake Workspace
          </h2>

          {/* Drag & Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files) {
                handleFiles(e.dataTransfer.files);
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-8 sm:p-10 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
              isDragging
                ? "border-slate-900 bg-slate-100/60 scale-[0.99]"
                : "border-slate-200 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300"
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.zip"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  handleFiles(e.target.files);
                }
              }}
            />

            <div className="w-12 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-700 shadow-sm mb-3">
              <UploadCloud className="w-6 h-6 stroke-[1.6]" />
            </div>

            <h3 className="text-sm sm:text-base font-semibold text-slate-900">
              Drag and drop invoices here
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              or click to browse your files
            </p>
            <p className="text-xs text-slate-400 mt-3 font-normal">
              Supports bulk PDF uploads, ZIP archives, image photos, and scans
            </p>
            <p className="text-[11px] text-slate-400 mt-1 font-mono">
              Duplicates are detected automatically by file hash.
            </p>
          </div>

          {/* Recent Upload Batch Section */}
          <div className="mt-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Recent Upload Batch
              </h3>
              <span className="text-xs text-slate-400 font-mono">
                {invoices.length} {invoices.length === 1 ? "item" : "items"} logged
              </span>
            </div>

            <div className="divide-y divide-slate-100 mt-2">
              {/* Dynamic Active Uploading Progress Items */}
              {uploadProgressList.map((item, idx) => (
                <div
                  key={`upload-${idx}`}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-slate-50/40 px-2 rounded-lg"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Loader2 className="w-4 h-4 animate-spin text-slate-700 flex-shrink-0" />
                    <span className="font-medium text-slate-900 truncate">
                      {item.name}
                    </span>
                    <div className="w-36 h-2 bg-slate-200/80 rounded-full overflow-hidden flex-shrink-0">
                      <div
                        className="h-full bg-slate-900 rounded-full transition-all duration-300"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                    <span className="text-slate-500 font-mono text-[11px]">
                      {item.progress}%
                    </span>
                  </div>
                  <span className="text-slate-500 text-right sm:text-left truncate font-normal text-[11px]">
                    {item.stage}
                  </span>
                </div>
              ))}

              {/* Uploaded Invoices from NeonDB */}
              {invoices.map((inv, idx) => {
                const rowNumber = idx + 1;
                return (
                  <div
                    key={inv.id}
                    className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs hover:bg-slate-50/60 px-2 rounded-lg transition-colors group"
                  >
                    {/* Left: Index & File Info */}
                    <div className="flex items-center gap-3 min-w-0 md:w-1/3">
                      <span className="text-slate-400 font-mono w-5">
                        {rowNumber}.
                      </span>
                      <div className="truncate flex items-center gap-2">
                        <span className="font-medium text-slate-900 truncate">
                          {inv.fileName}
                        </span>
                        {inv.fileType && (
                          <span className="text-[11px] text-slate-400 flex-shrink-0">
                            ({inv.fileType})
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Middle: Monochrome Status Pill with Semantic Dot */}
                    <div className="flex items-center gap-2 md:w-1/4">
                      {inv.status === "PARSED" && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-slate-200 bg-white text-slate-700 text-[11px] font-medium shadow-2xs">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 flex-shrink-0" />
                          <span>Parsed & Validated</span>
                        </div>
                      )}
                      {inv.status === "LOW_CONFIDENCE" && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-slate-200 bg-white text-slate-700 text-[11px] font-medium shadow-2xs">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 flex-shrink-0" />
                          <span>Low Confidence</span>
                        </div>
                      )}
                      {inv.status === "FAILED" && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-slate-200 bg-white text-slate-700 text-[11px] font-medium shadow-2xs">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 flex-shrink-0" />
                          <span>Validation failed</span>
                        </div>
                      )}
                    </div>

                    {/* Right: Metadata Notes & Actions */}
                    <div className="flex items-center justify-between md:justify-end gap-4 md:w-2/5">
                      <span className="text-slate-500 text-[11px] truncate">
                        {inv.metadata || "Ready for review"}
                      </span>
                      <button
                        onClick={() => handleDelete(inv.id)}
                        className="text-slate-400 hover:text-rose-600 transition-colors p-1 rounded cursor-pointer"
                        title="Remove record"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Clean Empty State */}
              {invoices.length === 0 && uploadProgressList.length === 0 && (
                <div className="py-12 text-center text-xs text-slate-400">
                  {loading ? (
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                      <span>Loading records from database...</span>
                    </div>
                  ) : (
                    <span>No invoices uploaded yet. Drag and drop files above to begin.</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Footer of Card */}
          <div className="mt-8 pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs text-slate-500 font-medium">
              <span>{totalUploaded} files uploaded</span>
              <span className="mx-2 text-slate-300">•</span>
              <span className="text-slate-700">{verifiedCount} verified</span>
              <span className="mx-2 text-slate-300">•</span>
              <span className="text-slate-700">{failedCount} failed</span>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={handleClearAll}
                disabled={invoices.length === 0}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                Clear All
              </button>
              <Link
                href="/dashboard/reconciliation"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors shadow-sm inline-flex items-center gap-1.5"
              >
                <span>Save and Go to Queue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
