const { STEAM } = require("./constants");
const { mapWithConcurrency } = require("./concurrency");

const STEAM_TIMEOUT_MS = 8000;
const DLC_FETCH_CONCURRENCY = 6;
const DLC_DEFAULT_LIMIT = 30;
const DLC_MAX_LIMIT = 100;

// Raw Steam storefront data for one app (null if not found / failed / timed out).
async function fetchAppDetails(appId) {
  if (!appId) return null;
  try {
    const res = await fetch(`${STEAM.APP_DETAILS}?appids=${appId}&cc=us`, {
      signal: AbortSignal.timeout(STEAM_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.log(`Steam appdetails HTTP ${res.status} for ${appId}`);
      return null;
    }
    const json = await res.json();
    const entry = Object.values(json)[0];
    return entry?.success && entry.data ? entry.data : null;
  } catch (error) {
    console.log(`Steam appdetails failed for ${appId}:`, error.message);
    return null;
  }
}

// Same shape as v1: "Free" | "Coming Soon" | { current, original, discount, onSale, editions } | null
function buildPrice(steamStore) {
  if (!steamStore) return null;
  if (steamStore.is_free) return "Free";

  if (steamStore.price_overview) {
    const po = steamStore.price_overview;
    const subs = steamStore.package_groups?.[0]?.subs ?? [];

    const editions = subs
      .filter((pkg) => pkg && typeof pkg.option_text === "string")
      .map((pkg) => ({
        name: pkg.option_text.replace(/<[^>]*>/g, "").trim(),
        price:
          typeof pkg.price_in_cents_with_discount === "number"
            ? (pkg.price_in_cents_with_discount / 100).toFixed(2)
            : null,
      }));

    return {
      current: po.final_formatted,
      original: po.initial_formatted,
      discount: po.discount_percent,
      onSale: po.discount_percent > 0,
      editions,
    };
  }

  if (steamStore.release_date?.coming_soon) return "Coming Soon";
  return null;
}

// Price for a DLC row (no editions).
function buildDlcPrice(data) {
  if (data.is_free) return "Free";
  if (data.price_overview) {
    const po = data.price_overview;
    return {
      current: po.final_formatted,
      original: po.initial_formatted,
      discount: po.discount_percent,
      onSale: po.discount_percent > 0,
    };
  }
  if (data.release_date?.coming_soon) return "Coming Soon";
  return null;
}

// Steam DLC list for a base app, paginated so huge catalogues don't fire 200+ requests.
// Returns null when the base app can't be read from Steam (caller should fall back).
async function fetchSteamDLCs(appId, { limit = DLC_DEFAULT_LIMIT, offset = 0 } = {}) {
  const base = await fetchAppDetails(appId);
  if (!base) return null;

  const ids = Array.isArray(base.dlc) ? base.dlc : [];
  const page = ids.slice(offset, offset + limit);

  const rows = await mapWithConcurrency(page, DLC_FETCH_CONCURRENCY, async (id) => {
    const data = await fetchAppDetails(id);
    if (!data) return null;
    return {
      appId: id,
      type: "dlc",
      name: data.name,
      description: data.short_description,
      image: data.header_image,
      released: data.release_date?.date || null,
      price: buildDlcPrice(data),
    };
  });

  return { total: ids.length, items: rows.filter(Boolean) };
}

module.exports = {
  fetchAppDetails,
  buildPrice,
  fetchSteamDLCs,
  DLC_DEFAULT_LIMIT,
  DLC_MAX_LIMIT,
};
