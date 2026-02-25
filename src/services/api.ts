import axios, { AxiosError } from "axios";
import { CIVITAI_API_BASE, CIVITAI_API_KEY } from "../constants.js";

// ─── Request Mutex ───────────────────────────────────────────────
// Serialize API requests to prevent interleaved output on stdio.
// MCP uses stdout for protocol messages; concurrent writes can
// corrupt the JSON-RPC stream.
let requestQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const task = requestQueue.then(fn, fn); // run even if previous rejected
    requestQueue = task.catch(() => { }); // swallow to keep chain alive
    return task;
}

// ─── Logging ─────────────────────────────────────────────────────
// IMPORTANT: MCP stdio transport uses stdout for protocol messages.
// ALL logging MUST go to stderr, NEVER stdout.
function log(msg: string): void {
    process.stderr.write(`[civitai-mcp] ${msg}\n`);
}

// ─── Query Sanitization ─────────────────────────────────────────
/**
 * Sanitize a search query string for the Civitai API.
 *
 * Civitai model names often use '|' as a visual separator
 * (e.g. "shu | artist style"), but the API search doesn't handle
 * the '|' character well — it can cause empty results or errors.
 *
 * This function:
 * 1. Replaces '|' with spaces
 * 2. Collapses multiple spaces into one
 * 3. Trims whitespace
 */
export function sanitizeQuery(query: string): string {
    return query
        .replace(/\|/g, " ")   // pipe → space
        .replace(/[[\]{}()]/g, " ")  // brackets → space
        .replace(/\s+/g, " ")  // collapse whitespace
        .trim();
}

// ─── API Client ──────────────────────────────────────────────────
/**
 * Make an authenticated request to the Civitai API.
 * Requests are serialized through a mutex to prevent interleaved
 * stdout output (critical for MCP stdio transport).
 */
export async function civitaiRequest<T>(
    endpoint: string,
    params?: Record<string, unknown>
): Promise<T> {
    return enqueue(async () => {
        const url = `${CIVITAI_API_BASE}/${endpoint}`;
        const headers: Record<string, string> = {
            "Content-Type": "application/json",
            Accept: "application/json",
        };

        if (CIVITAI_API_KEY) {
            headers["Authorization"] = `Bearer ${CIVITAI_API_KEY}`;
        }

        log(`→ GET ${endpoint} ${params ? JSON.stringify(params) : ""}`);

        try {
            const response = await axios.get<T>(url, {
                headers,
                params,
                timeout: 30000,
            });
            log(`← ${endpoint} OK`);
            return response.data;
        } catch (error) {
            log(`← ${endpoint} ERROR: ${error instanceof Error ? error.message : String(error)}`);
            throw error;
        }
    });
}

/**
 * Provide actionable error messages for Civitai API errors.
 */
export function handleApiError(error: unknown): string {
    if (error instanceof AxiosError) {
        if (error.response) {
            switch (error.response.status) {
                case 401:
                    return "Error: Unauthorized. Please check your Civitai API key is valid.";
                case 403:
                    return "Error: Forbidden. This resource requires authentication or special permissions.";
                case 404:
                    return "Error: Model not found. Please verify the model ID is correct.";
                case 429:
                    return "Error: Rate limit exceeded. Please wait a moment before making more requests.";
                case 500:
                    return "Error: Civitai server error. The service may be temporarily unavailable.";
                default:
                    return `Error: Civitai API returned status ${error.response.status}: ${error.response.statusText}`;
            }
        } else if (error.code === "ECONNABORTED") {
            return "Error: Request timed out. Civitai may be experiencing high load. Try again.";
        } else if (error.code === "ENOTFOUND") {
            return "Error: Cannot reach Civitai. Please check your internet connection.";
        }
    }
    return `Error: Unexpected error - ${error instanceof Error ? error.message : String(error)}`;
}

/**
 * Format file size from KB to human-readable.
 */
export function formatFileSize(sizeKB: number): string {
    if (sizeKB < 1024) return `${sizeKB.toFixed(1)} KB`;
    const sizeMB = sizeKB / 1024;
    if (sizeMB < 1024) return `${sizeMB.toFixed(1)} MB`;
    const sizeGB = sizeMB / 1024;
    return `${sizeGB.toFixed(2)} GB`;
}

/**
 * Strip HTML tags from description text.
 */
export function stripHtml(html: string | undefined): string {
    if (!html) return "";
    return html
        .replace(/<[^>]*>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * Get tags as a string array (handles both formats from the API).
 */
export function normalizeTags(tags: string[] | Array<{ name: string }>): string[] {
    if (!tags || tags.length === 0) return [];
    if (typeof tags[0] === "string") return tags as string[];
    return (tags as Array<{ name: string }>).map((t) => t.name);
}
