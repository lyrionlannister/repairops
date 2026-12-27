import { useState } from "react";
import { matchesSearch } from "@common/utils/fold-text";
import type { Conversation } from "../types/conversations";

export const useChatsPage = (conversations: Conversation[]) => {
  const [search, setSearch] = useState("");

  const filtered = conversations.filter((conversation) =>
    matchesSearch(search, conversation.contactName, conversation.phone, conversation.sessionId),
  );

  return { search, setSearch, filtered };
};
