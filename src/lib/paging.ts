/** Which part of a list is wanted. Without `strict` a page past the end becomes the last one. */
export type Slice = { page?: number; size?: number; strict?: boolean };
export type Paged<T> = { rows: T[]; total: number; page: number; pages: number; size: number };

export const PAGE_SIZE = 50;
/** Scripts read in larger steps than people do. */
export const API_PAGE_SIZE = 300;
/** Everything there is, for an export. */
export const EXPORT_SIZE = 10_000;

/** The page a list is on, from the address. */
export const pageOf = (value: string | null | undefined) => Math.min(Math.max(Math.trunc(Number(value)) || 1, 1), 10_000);

/** `?page=2` of an API list. A page past the end is empty, so a script that reads until nothing is left stops. */
export const apiSlice = (params: URLSearchParams): Slice => ({ page: pageOf(params.get("page")), size: API_PAGE_SIZE, strict: true });

/** What an API list says next to its records. */
export const pageFacts = ({ total, page, pages }: Paged<unknown>) => ({ total, page, pages });

export async function paged<T>({ page = 1, size = PAGE_SIZE, strict = false }: Slice, count: PromiseLike<{ total: number }[]>, read: (limit: number, offset: number) => PromiseLike<T[]>): Promise<Paged<T>> {
  const total = (await count)[0]?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / size));
  // Deleting the only record of the last page must not leave an empty screen.
  const at = strict ? page : Math.min(page, pages);
  return { rows: total > (at - 1) * size ? await read(size, (at - 1) * size) : [], total, page: at, pages, size };
}
