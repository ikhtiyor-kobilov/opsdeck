export const DOCUMENT_KINDS = ["note", "guide", "instruction", "reference"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
/** What the Documents section holds; notes have a section of their own. */
export const PAPER_KINDS = ["guide", "instruction", "reference"] as const satisfies readonly DocumentKind[];
export type PaperKind = (typeof PAPER_KINDS)[number];

export const VISIBILITIES = ["private", "team"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
