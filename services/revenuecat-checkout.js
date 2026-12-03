// Bridges the app's existing plan / date-package objects to RevenueCat packages.
//
// Mapping strategy (first match wins):
//   1. Explicit RevenueCat package identifier on the backend item
//      (raw.rcPackageId / raw.revenueCatPackageId)
//   2. Explicit RevenueCat product id (raw.rcProductId / raw.revenueCatProductId)
//   3. Heuristic fallback:
//        - subscriptions: interval (month/year) -> packageType (MONTHLY/ANNUAL)
//        - dates: match by date amount encoded in product id, else by order
//
// Configure real product ids in the RevenueCat dashboard and, ideally, return an
// `rcPackageId` from your API so the mapping is explicit rather than heuristic.

import {
    getPackages,
    purchasePackage,
    getSubscriptionOfferingId,
    getDatesOfferingId,
} from "@/lib/revenuecat";

const DATE_PACKAGE_REVENUECAT_IDS = {
    "date-package-1": {
        packageId: "date-package-1",
        productIds: ["date_package_1", "com.nakhlah.dates.500"],
        dateAmount: 500,
    },
    "date-package-2": {
        packageId: "date-package-2",
        productIds: ["date_package_2", "com.nakhlah.dates.1000"],
        dateAmount: 1000,
    },
    "date-package-3": {
        packageId: "date-package-3",
        productIds: ["date_package_3", "com.nakhlah.dates.2500"],
        dateAmount: 2500,
    },
};

const SUBSCRIPTION_REVENUECAT_IDS = {
    month: {
        packageId: "$rc_monthly",
        productIds: ["monthly", "com.nakhlah.premium.monthly"],
    },
    year: {
        packageId: "$rc_annual",
        productIds: ["yearly", "com.nakhlah.premium.yearly"],
    },
};

function readIdentifierHints(item) {
    const raw = item?.raw || item || {};
    const configuredHints = {
        packageId: raw.rcPackageId || raw.revenueCatPackageId || null,
        productId: raw.rcProductId || raw.revenueCatProductId || null,
        productIds: null,
    };
    const knownDateHints = DATE_PACKAGE_REVENUECAT_IDS[raw.id || item?.id];
    const knownSubscriptionHints = SUBSCRIPTION_REVENUECAT_IDS[
        raw.interval || item?.interval
    ];
    const knownHints = knownDateHints || knownSubscriptionHints;

    return {
        packageId: configuredHints.packageId || knownHints?.packageId || null,
        productId: configuredHints.productId || knownHints?.productId || null,
        productIds: [
            configuredHints.productId,
            ...(knownHints?.productIds || []),
        ].filter(Boolean),
    };
}

function matchByHints(packages, hints) {
    // The product id identifies the actual Play/App Store SKU being purchased.
    // Prefer it over the RevenueCat package identifier, which can be configured
    // with a misleading label while pointing at a different store product.
    const productIds = hints.productIds || (hints.productId ? [hints.productId] : []);
    if (productIds.length) {
        const byProduct = packages.find((p) => productIds.includes(p.productId));
        if (byProduct) return byProduct;

        // Do not fall back to a package id when a product id was supplied but
        // is unavailable; that package could contain a different SKU.
        return null;
    }
    if (hints.packageId) {
        const byPkg = packages.find((p) => p.identifier === hints.packageId);
        if (byPkg) return byPkg;
    }
    return null;
}

function productIdHasExactAmount(productId, amount) {
    if (!productId || !amount) return false;
    return String(productId).match(/\d+/g)?.some((part) => Number(part) === amount) || false;
}

function titleConflictsWithDateAmount(title, amount) {
    const titleAmounts = String(title || "").match(/\d+/g)?.map(Number) || [];
    return titleAmounts.length > 0 && !titleAmounts.includes(amount);
}

function matchSubscriptionByInterval(packages, plan) {
    const interval = plan?.interval || plan?.raw?.interval;
    const wantAnnual = interval === "year";
    const wantMonthly = interval === "month";

    // RevenueCat standard package identifiers / types.
    return (
        packages.find((p) => {
            const type = (p.packageType || "").toUpperCase();
            const id = (p.identifier || "").toLowerCase();
            if (wantAnnual) return type === "ANNUAL" || id.includes("annual") || id.includes("year");
            if (wantMonthly) return type === "MONTHLY" || id.includes("monthly") || id.includes("month");
            return false;
        }) || null
    );
}

/** Resolve the store product used for both native price display and purchase. */
export function resolveSubscriptionPackage(packages, plan) {
    const hints = readIdentifierHints(plan);
    return (
        matchByHints(packages, hints) ||
        matchSubscriptionByInterval(packages, plan) ||
        null
    );
}

function matchDatePackage(packages, pkg) {
    const amount = Number(pkg?.amount) || Number(pkg?.raw?.dateAmount) || null;
    const knownHints = Object.values(DATE_PACKAGE_REVENUECAT_IDS).find(
        (entry) => entry.dateAmount === amount,
    );

    if (knownHints) {
        const byKnownId = matchByHints(packages, knownHints);
        if (byKnownId) return byKnownId;
    }

    if (amount) {
        const byAmount = packages.find(
            (p) =>
                productIdHasExactAmount(p.productId, amount) ||
                productIdHasExactAmount(p.identifier, amount),
        );
        if (byAmount) return byAmount;
    }
    return null;
}

/** Resolve the store product used for both native date price display and purchase. */
export function resolveDatePackage(packages, pkg) {
    const hints = readIdentifierHints(pkg);
    return matchByHints(packages, hints) || matchDatePackage(packages, pkg);
}

/**
 * Purchase a subscription plan through RevenueCat.
 * @returns {Promise<{success:boolean, cancelled?:boolean, customerInfo?:object, error?:string}>}
 */
export async function purchaseSubscriptionPlan(plan) {
    const { success, packages, error } = await getPackages(
        getSubscriptionOfferingId(),
    );
    if (!success) return { success: false, error };

    const target = resolveSubscriptionPackage(packages, plan);

    if (!target) {
        return {
            success: false,
            error: "No matching RevenueCat subscription package was found.",
        };
    }

    return purchasePackage(target);
}

/**
 * Purchase a one-time date/gem package through RevenueCat.
 * @returns {Promise<{success:boolean, cancelled?:boolean, customerInfo?:object, error?:string}>}
 */
export async function purchaseDatePackage(pkg) {
    const { success, packages, error } = await getPackages(getDatesOfferingId());
    if (!success) return { success: false, error };

    const target = resolveDatePackage(packages, pkg);

    if (!target) {
        return {
            success: false,
            error: "No matching RevenueCat date package was found.",
        };
    }

    const amount = Number(pkg?.amount) || Number(pkg?.raw?.dateAmount) || null;
    if (amount && titleConflictsWithDateAmount(target.title, amount)) {
        return {
            success: false,
            error: `The selected ${amount}-date package is linked to a different store product. Please try again later.`,
        };
    }

    return purchasePackage(target);
}
