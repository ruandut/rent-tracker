import { useAll, useList, useRemove, useSave } from "@/lib/queries";

import type { Tag, TagForm } from "./types";

const TAGS = "tags";

/** Those in the filters' range, with their totals for it. */
export const useTags = () => useList<Tag>(TAGS);

export const useAllTags = () => useAll<Tag>(TAGS);

export const useSaveTag = () => useSave<TagForm>(TAGS, "Tag");
export const useRemoveTag = () => useRemove(TAGS, "Tag");
