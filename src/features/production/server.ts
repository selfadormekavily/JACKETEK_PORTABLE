/**
 * Everything the Node server (server/) uses from the website's source,
 * in one entry: compiled for Node on demand (server/tsModule.mjs), never
 * imported by the browser app.
 */
export { orderToProductionOrder, productionPdfName } from "./orderToProductionOrder";
export { DELIVERY_FEE_IQD, DEPOSIT_RATE, EMBROIDERY_SURCHARGES, GROUP_BASE_PRICE_IQD, GROUP_MINIMUM, INDIVIDUAL_BASE_PRICE_IQD, orderAmounts, PRICING, priceJacket } from "@/features/cart/pricing";
export { GROUP_PRICING, quoteGroup } from "@/features/cart/groupPricing";
export { formatPaymentReference, PAYMENT_METHODS, PAYMENT_POINT, QI_CARD_WALLET, RECEIPT_MAX_BYTES, RECEIPT_TYPES } from "@/features/cart/payment";
export { MAX_QUANTITY, PRODUCT } from "@/features/cart/types";
export { summariseDesign } from "@/features/configurator/model/summary";
export { digitizeJob, embroideryJobs } from "@/features/embroidery/fromOrder";
export { decodeDst, encodeDst } from "@/features/embroidery/dst";
export { stitchPreviewSvg } from "@/features/embroidery/preview";
export { packStitches, unpackStitches } from "@/features/embroidery/stitchData";
export { colourSections, colourSeparationSvg, digitizingDetailSvg, digitizingMapSvg, mapCellMm, pickDetailWindow, verifyAgainstDst } from "@/features/embroidery/stitchMap";
export { DIGITIZER_ENGINE, DIGITIZING_STATUS } from "@/features/embroidery/types";
export { EMBROIDERY_FONTS, fontStack, getEmbroideryFont } from "@/features/embroidery/fonts/fontLibrary";
export { ALL_BUTTON_FINISHES, ALL_COLOURS, BUTTON_FINISHES, FITS, FIXED_MATERIALS, JACKET_COLOURS, MATERIALS, paletteFor, SIZES, THREADS } from "@/features/configurator/model/catalog";
export { normalizeChoices } from "@/features/configurator/model/config";
export { buildManufacturingSpec, MASTER_SCHEMA, OPEN_WORDING, STATUSES, validateManufacturingSpec } from "@/features/techpack";
export { EMBROIDERY_ZONES_BY_ID, LEGACY_ZONES, REFERENCE_HPS_Y, REFERENCE_SP_Y, TEXT_MAX_CHARS, TEXT_MAX_LINES } from "@/features/configurator/model/embroideryGeometry";
