import mongoose from "mongoose";
import { AppError } from "./AppError";
import type { Filter } from "./helpers";

export interface PageInfo {
  isPaginated: boolean;
  page: number;
  limit: number;
  skip: number;
}

export interface Pagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CursorInfo {
  enabled: boolean;
  lastId?: string;
  lastObjectId?: mongoose.Types.ObjectId;
}

export interface CursorPaginationMeta {
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export type PagedResult<K extends string, T> = Record<K, T[]> & Pagination & { pagination: Pagination };
export type CursorPagedResult<K extends string, T> = Record<K, T[]> &
  CursorPaginationMeta & { pagination: CursorPaginationMeta };

export const LIST_TIEBREAKER_SORT = { createdAt: -1 as const, _id: -1 as const };

export const readPagination = (
  query: { page?: unknown; limit?: unknown },
  defaultLimit = 10,
  always = true
): PageInfo => {
  const isAll = query.limit === "all" || query.limit === "-1";
  if (isAll) {
    return { isPaginated: false, page: 1, limit: 1000, skip: 0 };
  }
  const isPaginated = always || query.page !== undefined || query.limit !== undefined;
  const page = Math.max(1, Number.parseInt(String(query.page ?? ""), 10) || 1);
  const limit = Math.min(Math.max(1, Number.parseInt(String(query.limit ?? ""), 10) || defaultLimit), 200);
  return { isPaginated, page, limit, skip: (page - 1) * limit };
};

export const readCursor = (rawLastId: unknown): CursorInfo => {
  if (rawLastId === undefined || rawLastId === null || rawLastId === "") {
    return { enabled: false };
  }
  const lastId = String(rawLastId).trim();
  if (!mongoose.Types.ObjectId.isValid(lastId)) {
    throw AppError.badRequest("Invalid lastId cursor");
  }
  return {
    enabled: true,
    lastId,
    lastObjectId: new mongoose.Types.ObjectId(lastId),
  };
};

export const buildCreatedAtCursorFilter = (
  anchorCreatedAt: unknown,
  lastObjectId: mongoose.Types.ObjectId,
  direction: 1 | -1 = -1
): Filter => {
  const op = direction === -1 ? "$lt" : "$gt";
  const parsedDate =
    anchorCreatedAt instanceof Date
      ? anchorCreatedAt
      : anchorCreatedAt
        ? new Date(String(anchorCreatedAt))
        : null;
  if (parsedDate && !Number.isNaN(parsedDate.getTime())) {
    return {
      $or: [
        { createdAt: { [op]: parsedDate } },
        { createdAt: parsedDate, _id: { [op]: lastObjectId } },
      ],
    };
  }
  return { _id: { [op]: lastObjectId } };
};

/** Appends a filter clause using `$and` so existing `$or` conditions (e.g., search or vendor scope) are preserved. */
export const appendAndFilter = (filter: Filter, clause: Filter | null | undefined): void => {
  if (!clause || Object.keys(clause).length === 0) return;
  if (Array.isArray(filter.$and)) {
    (filter.$and as Filter[]).push(clause);
  } else {
    filter.$and = [clause];
  }
};

export const resolveCursorFilter = async (
  model: {
    findById: (id: mongoose.Types.ObjectId) => {
      select: (proj: string) => { lean: () => Promise<{ createdAt?: unknown } | null> };
    };
  },
  cursor: CursorInfo,
  direction: 1 | -1 = -1
): Promise<Filter | null> => {
  if (!cursor.enabled || !cursor.lastObjectId) return null;
  const anchor = await model.findById(cursor.lastObjectId).select("createdAt").lean();
  return buildCreatedAtCursorFilter(anchor?.createdAt, cursor.lastObjectId, direction);
};

export const pagedResult = <K extends string, T>(
  key: K,
  items: T[],
  total: number,
  { page, limit }: Pick<PageInfo, "page" | "limit">
): PagedResult<K, T> => {
  const pagination: Pagination = { total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  return { [key]: items, ...pagination, pagination } as PagedResult<K, T>;
};

export const cursorResult = <K extends string, T>(
  key: K,
  rawItems: T[],
  limit: number
): CursorPagedResult<K, T> => {
  const hasMore = rawItems.length > limit;
  const items = hasMore ? rawItems.slice(0, limit) : rawItems;
  const lastItem = items[items.length - 1] as { _id?: unknown } | undefined;
  const nextCursor = hasMore && lastItem?._id ? String(lastItem._id) : null;
  const pagination: CursorPaginationMeta = { limit, hasMore, nextCursor };
  return { [key]: items, ...pagination, pagination } as CursorPagedResult<K, T>;
};
