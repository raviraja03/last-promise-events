// Public API of the catalogue module. Other modules import from here only (ADR-004).
export { PUBLIC_LIMIT } from "./catalogue.controller.js";
export { CatalogueModule } from "./catalogue.module.js";
export { CatalogueService, venueView } from "./catalogue.service.js";
