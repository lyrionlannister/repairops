import { socketUrl } from "@common/utils/socket-url";

export const chatSocketUrl = (): string | null => socketUrl("/ws/chats");
