import { api } from "./api";
import type { TeacherMessage, TeacherMessagePayload } from "./types";

export async function fetchTeacherMessages(profileId: number): Promise<TeacherMessage[]> {
  return api.listTeacherMessages(profileId);
}

export async function countUnreadTeacherMessages(profileId: number): Promise<number> {
  const messages = await api.listTeacherMessages(profileId, true);
  return messages.length;
}

export async function sendTeacherMessage(payload: TeacherMessagePayload): Promise<TeacherMessage> {
  return api.createTeacherMessage(payload);
}

export async function markTeacherMessagesRead(profileId: number) {
  return api.markTeacherMessagesRead(profileId);
}
