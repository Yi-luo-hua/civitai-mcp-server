// ─── Civitai API Configuration ───────────────────────────────────

export const CIVITAI_API_BASE = "https://civitai.com/api/v1";
export const CIVITAI_WEB_BASE = "https://civitai.com/models";

// API Key from environment
export const CIVITAI_API_KEY = process.env.CIVITAI_API_KEY || "";

// ─── Response Limits ─────────────────────────────────────────────

export const CHARACTER_LIMIT = 25000;
export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 100;

// ─── Model Types ─────────────────────────────────────────────────
// The Civitai API supports these types for filtering.
// LyCORIS models may appear as "LORA" or "LoCon" depending on the
// model uploader's classification.
//
// ⚠️ API QUIRK: The REST API's text search (query param) does NOT
//    reliably index model names containing '|' characters.
//    Always prefer username-based search for such models.

export enum ModelType {
    Checkpoint = "Checkpoint",
    TextualInversion = "TextualInversion",
    Hypernetwork = "Hypernetwork",
    AestheticGradient = "AestheticGradient",
    LORA = "LORA",
    LoCon = "LoCon",
    Controlnet = "Controlnet",
    Poses = "Poses",
}

// ─── Sort & Period ───────────────────────────────────────────────

export enum ModelSort {
    HighestRated = "Highest Rated",
    MostDownloaded = "Most Downloaded",
    Newest = "Newest",
}

export enum TimePeriod {
    AllTime = "AllTime",
    Year = "Year",
    Month = "Month",
    Week = "Week",
    Day = "Day",
}

// ─── ComfyUI Paths ──────────────────────────────────────────────
// These default to the user's local paths and can be overridden
// via environment variables.

export const COMFYUI_MODELS_PATH = process.env.COMFYUI_MODELS_PATH || "";

// Model type → ComfyUI subfolder mapping
export const MODEL_TYPE_FOLDERS: Record<string, string> = {
    Checkpoint: "checkpoints",
    LORA: "loras",
    LoCon: "loras", // LyCORIS goes to loras/
    TextualInversion: "embeddings",
    Hypernetwork: "hypernetworks",
    Controlnet: "controlnet",
    Poses: "poses",
    AestheticGradient: "aesthetic_gradients",
};
