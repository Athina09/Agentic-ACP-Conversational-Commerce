"use client";

import React, { useState } from "react";

interface SamplePreset {
  name: string;
  category: string;
  color: string;
  image: string;
  description: string;
}

const PRESETS: SamplePreset[] = [
  {
    name: "Floral Silk Summer Dress",
    category: "clothing",
    color: "Pastel Blue",
    image: "https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?auto=format&fit=crop&w=400&q=80",
    description: "Lightweight A-line midi dress with delicate floral print and ruffle sleeves.",
  },
  {
    name: "Ruby Velvet Matte Lipstick",
    category: "lipstick",
    color: "Shade #404 Ruby Red",
    image: "https://images.unsplash.com/photo-1586495777744-4413f21062fa?auto=format&fit=crop&w=400&q=80",
    description: "Hydrating matte lipstick with rich pigment and 12-hour comfortable wear.",
  },
  {
    name: "Retro Cloud Runner Sneakers",
    category: "shoes",
    color: "White / Emerald",
    image: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=400&q=80",
    description: "Cushioned athletic running shoes featuring mesh upper and responsive sole.",
  },
  {
    name: "Classic Aviator Sunglasses",
    category: "accessories",
    color: "Gold Frame / Dark Grey Lens",
    image: "https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=400&q=80",
    description: "Timeless aviator sunglasses with UV400 protection and lightweight metal frame.",
  },
];

// Placeholder 1x1 neutral transparent PNG data URL for default user image if none uploaded
const SAMPLE_USER_IMAGE = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'><rect width='100%' height='100%' fill='%231f2937'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' fill='%239ca3af' font-family='sans-serif' font-size='14'>User Photo Preview</text></svg>";

interface ApiResponsePayload {
  generatedImageUrl?: string;
  description?: string;
  productName?: string;
  productCategory?: string;
  error?: string;
  message?: string;
  classifiedCategory?: string;
  descriptionPreview?: string;
  pipelineStatus?: string;
  note?: string;
}

export default function TryOnPreviewPage() {
  const [userImage, setUserImage] = useState<string>(SAMPLE_USER_IMAGE);
  const [productName, setProductName] = useState<string>(PRESETS[0].name);
  const [productCategory, setProductCategory] = useState<string>(PRESETS[0].category);
  const [productColor, setProductColor] = useState<string>(PRESETS[0].color);
  const [productImage, setProductImage] = useState<string>(PRESETS[0].image);
  const [productDescription, setProductDescription] = useState<string>(PRESETS[0].description);

  const [loading, setLoading] = useState<boolean>(false);
  const [apiResponse, setApiResponse] = useState<ApiResponsePayload | null>(null);
  const [responseStatus, setResponseStatus] = useState<number | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === "string") {
          setUserImage(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const applyPreset = (preset: SamplePreset) => {
    setProductName(preset.name);
    setProductCategory(preset.category);
    setProductColor(preset.color);
    setProductImage(preset.image);
    setProductDescription(preset.description);
    setApiResponse(null);
    setResponseStatus(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setApiResponse(null);
    setResponseStatus(null);

    try {
      const res = await fetch("/api/tryon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userImage,
          productName,
          productCategory,
          productColor,
          productImage,
          productDescription,
        }),
      });

      setResponseStatus(res.status);
      const data = (await res.json()) as ApiResponsePayload;
      setApiResponse(data);
    } catch (err: unknown) {
      setResponseStatus(500);
      const message = err instanceof Error ? err.message : "Failed to reach /api/tryon endpoint.";
      setApiResponse({ error: "Network Error", message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <div style={styles.headerBadge}>DEV PREVIEW</div>
        <h1 style={styles.title}>Virtual Try-On Agent Pipeline</h1>
        <p style={styles.subtitle}>
          Test category classification, preview text generation, and pipeline routing for fashion vs. makeup try-on.
        </p>
      </header>

      <div style={styles.presetSection}>
        <span style={styles.presetLabel}>Quick Presets:</span>
        <div style={styles.presetGrid}>
          {PRESETS.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => applyPreset(p)}
              style={{
                ...styles.presetButton,
                borderColor: productName === p.name ? "#3b82f6" : "#374151",
                backgroundColor: productName === p.name ? "#1e3a8a" : "#111827",
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <div style={styles.mainLayout}>
        {/* Form Card */}
        <form onSubmit={handleSubmit} style={styles.card}>
          <h2 style={styles.cardTitle}>1. Try-On Input Parameters</h2>

          <div style={styles.fieldGroup}>
            <label style={styles.label}>User Photo (In-Memory Processing Only):</label>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              style={styles.fileInput}
            />
            {userImage && (
              <div style={styles.imagePreviewContainer}>
                <img
                  src={userImage}
                  alt="User Preview"
                  style={styles.previewImage}
                />
              </div>
            )}
          </div>

          <div style={styles.fieldGroup}>
            <label style={styles.label}>Product Name *</label>
            <input
              type="text"
              required
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="e.g. Silk Summer Dress"
              style={styles.input}
            />
          </div>

          <div style={styles.row}>
            <div style={{ ...styles.fieldGroup, flex: 1 }}>
              <label style={styles.label}>Product Category *</label>
              <input
                type="text"
                required
                value={productCategory}
                onChange={(e) => setProductCategory(e.target.value)}
                placeholder="e.g. clothing, lipstick, shoes"
                style={styles.input}
              />
            </div>
            <div style={{ ...styles.fieldGroup, flex: 1 }}>
              <label style={styles.label}>Shade / Color</label>
              <input
                type="text"
                value={productColor}
                onChange={(e) => setProductColor(e.target.value)}
                placeholder="e.g. Ruby Red, Navy"
                style={styles.input}
              />
            </div>
          </div>

          <div style={styles.fieldGroup}>
            <label style={styles.label}>Product Image URL (Optional)</label>
            <input
              type="text"
              value={productImage}
              onChange={(e) => setProductImage(e.target.value)}
              placeholder="https://..."
              style={styles.input}
            />
          </div>

          <div style={styles.fieldGroup}>
            <label style={styles.label}>Product Description (Optional)</label>
            <textarea
              rows={2}
              value={productDescription}
              onChange={(e) => setProductDescription(e.target.value)}
              placeholder="Brief description of product features..."
              style={{ ...styles.input, resize: "vertical" }}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              ...styles.submitButton,
              opacity: loading ? 0.7 : 1,
              cursor: loading ? "not-allowed" : "pointer",
            }}
          >
            {loading ? "Routing Try-On Pipeline..." : "Run Virtual Try-On"}
          </button>
        </form>

        {/* Results Display */}
        <div style={styles.card}>
          <h2 style={styles.cardTitle}>2. Pipeline Routing Result</h2>

          {!apiResponse && !loading && (
            <div style={styles.emptyState}>
              <p>Submit the form to evaluate category classification and pipeline routing.</p>
            </div>
          )}

          {loading && (
            <div style={styles.loadingState}>
              <div style={styles.spinner}></div>
              <p style={{ marginTop: "1rem" }}>Evaluating Try-On Pipeline...</p>
            </div>
          )}

          {apiResponse && (
            <div>
              {/* Status Header */}
              <div style={styles.statusRow}>
                <span style={styles.statusLabel}>HTTP Status Code:</span>
                <span
                  style={{
                    ...styles.statusBadge,
                    backgroundColor:
                      responseStatus === 200
                        ? "#065f46"
                        : responseStatus === 501
                        ? "#9a3412"
                        : "#991b1b",
                  }}
                >
                  {responseStatus} {responseStatus === 501 ? "(Not Implemented — Stubbed Generation)" : responseStatus === 200 ? "OK" : "Error"}
                </span>
              </div>

              {/* Generated Image Preview */}
              {apiResponse.generatedImageUrl && (
                <div style={{ marginBottom: "1rem", textAlign: "center" }}>
                  <h3 style={styles.descTitle}>Generated Try-On Result Image:</h3>
                  <img
                    src={apiResponse.generatedImageUrl}
                    alt="Generated Try-On Result"
                    style={{
                      maxHeight: "300px",
                      maxWidth: "100%",
                      borderRadius: "8px",
                      border: "1px solid #3b82f6",
                      marginTop: "0.5rem",
                      objectFit: "cover",
                    }}
                  />
                </div>
              )}

              {/* Classification & Routing Info */}
              {apiResponse.classifiedCategory && (
                <div style={styles.infoBox}>
                  <div style={styles.infoItem}>
                    <strong>Classified Category:</strong>{" "}
                    <span style={styles.categoryChip}>{apiResponse.classifiedCategory}</span>
                  </div>
                  <div style={styles.infoItem}>
                    <strong>Target Pipeline:</strong>{" "}
                    <span style={styles.pipelineChip}>
                      {apiResponse.classifiedCategory === "makeup" || apiResponse.classifiedCategory === "lipstick"
                        ? "Makeup Virtual Try-On Pipeline"
                        : "Fashion Virtual Try-On Pipeline"}
                    </span>
                  </div>
                </div>
              )}

              {/* Generated AI Description Preview */}
              {apiResponse.descriptionPreview && (
                <div style={styles.descriptionCard}>
                  <h3 style={styles.descTitle}>Client AI Description Output:</h3>
                  <p style={styles.descText}>{apiResponse.descriptionPreview}</p>
                </div>
              )}

              {/* Stub explanation note */}
              {apiResponse.message && (
                <div style={styles.noteBox}>
                  <h4 style={styles.noteTitle}>Pipeline Verification Notice</h4>
                  <p style={styles.noteText}>{apiResponse.message}</p>
                  {apiResponse.note && <p style={styles.subNoteText}>{apiResponse.note}</p>}
                </div>
              )}

              {/* Raw JSON Payload Accordion */}
              <details style={styles.jsonDetails}>
                <summary style={styles.jsonSummary}>View Raw API JSON Response</summary>
                <pre style={styles.jsonPre}>{JSON.stringify(apiResponse, null, 2)}</pre>
              </details>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Visual styling tokens
const styles: Record<string, React.CSSProperties> = {
  container: {
    maxWidth: "1100px",
    margin: "0 auto",
    padding: "2rem 1.5rem",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    backgroundColor: "#0b0f19",
    color: "#f3f4f6",
    minHeight: "100vh",
  },
  header: {
    marginBottom: "2rem",
    borderBottom: "1px solid #1f2937",
    paddingBottom: "1.5rem",
  },
  headerBadge: {
    display: "inline-block",
    backgroundColor: "#374151",
    color: "#9ca3af",
    fontSize: "0.75rem",
    fontWeight: 700,
    letterSpacing: "0.05em",
    padding: "0.25rem 0.6rem",
    borderRadius: "4px",
    marginBottom: "0.5rem",
  },
  title: {
    fontSize: "1.875rem",
    fontWeight: 800,
    margin: 0,
    color: "#ffffff",
  },
  subtitle: {
    color: "#9ca3af",
    fontSize: "0.95rem",
    marginTop: "0.4rem",
  },
  presetSection: {
    marginBottom: "1.5rem",
    backgroundColor: "#111827",
    padding: "1rem",
    borderRadius: "8px",
    border: "1px solid #1f2937",
  },
  presetLabel: {
    fontSize: "0.85rem",
    fontWeight: 600,
    color: "#9ca3af",
    display: "block",
    marginBottom: "0.5rem",
  },
  presetGrid: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.5rem",
  },
  presetButton: {
    padding: "0.4rem 0.8rem",
    borderRadius: "6px",
    border: "1px solid",
    color: "#f3f4f6",
    fontSize: "0.85rem",
    cursor: "pointer",
    transition: "all 0.2s ease",
  },
  mainLayout: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "1.5rem",
  },
  card: {
    backgroundColor: "#111827",
    border: "1px solid #1f2937",
    borderRadius: "10px",
    padding: "1.5rem",
  },
  cardTitle: {
    fontSize: "1.1rem",
    fontWeight: 700,
    marginTop: 0,
    marginBottom: "1.25rem",
    borderBottom: "1px solid #1f2937",
    paddingBottom: "0.75rem",
    color: "#f3f4f6",
  },
  fieldGroup: {
    marginBottom: "1rem",
  },
  row: {
    display: "flex",
    gap: "1rem",
  },
  label: {
    display: "block",
    fontSize: "0.85rem",
    fontWeight: 600,
    marginBottom: "0.4rem",
    color: "#d1d5db",
  },
  input: {
    width: "100%",
    padding: "0.6rem 0.8rem",
    borderRadius: "6px",
    border: "1px solid #374151",
    backgroundColor: "#1f2937",
    color: "#ffffff",
    fontSize: "0.9rem",
    boxSizing: "border-box",
  },
  fileInput: {
    width: "100%",
    padding: "0.4rem",
    fontSize: "0.85rem",
    color: "#9ca3af",
  },
  imagePreviewContainer: {
    marginTop: "0.5rem",
    textAlign: "center",
  },
  previewImage: {
    maxHeight: "120px",
    maxWidth: "100%",
    borderRadius: "6px",
    border: "1px solid #374151",
    objectFit: "cover",
  },
  submitButton: {
    width: "100%",
    marginTop: "0.5rem",
    padding: "0.75rem",
    backgroundColor: "#2563eb",
    color: "#ffffff",
    border: "none",
    borderRadius: "6px",
    fontWeight: 700,
    fontSize: "0.95rem",
  },
  emptyState: {
    textAlign: "center",
    padding: "3rem 1rem",
    color: "#6b7280",
    fontSize: "0.9rem",
  },
  loadingState: {
    textAlign: "center",
    padding: "3rem 1rem",
    color: "#9ca3af",
  },
  spinner: {
    display: "inline-block",
    width: "2rem",
    height: "2rem",
    border: "3px solid #374151",
    borderTopColor: "#3b82f6",
    borderRadius: "50%",
    animation: "spin 1s linear infinite",
  },
  statusRow: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    marginBottom: "1rem",
  },
  statusLabel: {
    fontSize: "0.85rem",
    color: "#9ca3af",
  },
  statusBadge: {
    padding: "0.25rem 0.6rem",
    borderRadius: "4px",
    fontSize: "0.8rem",
    fontWeight: 700,
    color: "#ffffff",
  },
  infoBox: {
    backgroundColor: "#1f2937",
    padding: "0.9rem",
    borderRadius: "6px",
    marginBottom: "1rem",
    display: "flex",
    flexDirection: "column",
    gap: "0.5rem",
    fontSize: "0.9rem",
  },
  infoItem: {
    color: "#d1d5db",
  },
  categoryChip: {
    backgroundColor: "#374151",
    padding: "0.15rem 0.5rem",
    borderRadius: "4px",
    fontFamily: "monospace",
    color: "#60a5fa",
  },
  pipelineChip: {
    backgroundColor: "#374151",
    padding: "0.15rem 0.5rem",
    borderRadius: "4px",
    color: "#34d399",
    fontWeight: 600,
  },
  descriptionCard: {
    backgroundColor: "#1e293b",
    borderLeft: "4px solid #3b82f6",
    padding: "0.9rem",
    borderRadius: "4px",
    marginBottom: "1rem",
  },
  descTitle: {
    margin: 0,
    fontSize: "0.85rem",
    color: "#93c5fd",
    marginBottom: "0.3rem",
  },
  descText: {
    margin: 0,
    fontSize: "0.88rem",
    lineHeight: "1.4",
    color: "#e2e8f0",
  },
  noteBox: {
    backgroundColor: "#271e1b",
    border: "1px solid #7c2d12",
    padding: "0.9rem",
    borderRadius: "6px",
    marginBottom: "1rem",
  },
  noteTitle: {
    margin: 0,
    color: "#fdba74",
    fontSize: "0.85rem",
    fontWeight: 700,
    marginBottom: "0.3rem",
  },
  noteText: {
    margin: 0,
    fontSize: "0.85rem",
    color: "#fed7aa",
  },
  subNoteText: {
    margin: "0.4rem 0 0 0",
    fontSize: "0.8rem",
    color: "#fb923c",
  },
  jsonDetails: {
    marginTop: "1rem",
    backgroundColor: "#030712",
    borderRadius: "6px",
    padding: "0.5rem",
    fontSize: "0.8rem",
  },
  jsonSummary: {
    cursor: "pointer",
    color: "#9ca3af",
    fontWeight: 600,
    padding: "0.25rem",
  },
  jsonPre: {
    margin: "0.5rem 0 0 0",
    padding: "0.5rem",
    overflowX: "auto",
    color: "#a7f3d0",
    fontFamily: "monospace",
  },
};
