// Starting configuration only (editable in Settings). No business records live here.
export const DEFAULT_SETTINGS = {
  taxes: [
    { id: "t5", name: "GST 5%", rate: 5, inclusive: false },
    { id: "t12", name: "GST 12%", rate: 12, inclusive: false },
    { id: "t18", name: "GST 18%", rate: 18, inclusive: false },
  ],
  company: { name: "Design Book", address: "", phone: "" },
  units: ["pcs", "meters", "rolls", "kg", "sets", "boxes"],
  lowStockDefault: 10,
  allowNegativeOverride: true,
  invoice: { prefix: "INV", includeYear: true, digits: 4 },
};
export const SUPPLIER_CATEGORIES = ["Grey Fabric", "Printer", "Cutting", "Accessories / Lace", "Embroidery", "Stitching", "Finishing"];
export const STOCK_CATEGORIES = ["Finished Goods", "Accessories", "Raw Material"];
export const DESIGN_STAGES = ["Grey Fabric", "Printer", "Cutting", "Accessories / Lace", "Embroidery", "Manual Work", "Custom Work", "Stitching", "Finishing", "Stock"];
