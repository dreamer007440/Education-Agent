import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { fetchTeacherMessages, markTeacherMessagesRead } from "../teacherFeedback";
import type { TeacherMessage } from "../types";

type TeacherFeedbackPanelProps = {
  profileId: number | null | undefined;
  onRead?: () => void;
};

function formatTime(value: string) {
  try {
    return new Date(value).toLocaleString("zh-CN", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return value;
  }
}

function messageTypeLabel(message: TeacherMessage) {
  if (message.message_type === "resource_review") {
    if (message.review_status === "approved") return "审核通过";
    if (message.review_status === "rejected") return "需修改";
    return "资源审核";
  }
  return "学习提醒";
}

function messageTone(message: TeacherMessage) {
  if (message.message_type === "resource_review" && message.review_status === "approved") {
    return "border-emerald-100 bg-emerald-50/70";
  }
  if (message.message_type === "resource_review" && message.review_status === "rejected") {
    return "border-amber-100 bg-amber-50/70";
  }
  return "border-emerald-100 bg-emerald-50/70";
}

export function TeacherFeedbackPanel({ profileId, onRead }: TeacherFeedbackPanelProps) {
  const [messages, setMessages] = useState<TeacherMessage[]>([]);
  const [readMessageIds, setReadMessageIds] = useState<number[]>([]);

  const storageKey = profileId ? `teacher-feedback-read:${profileId}` : "";

  const loadMessages = useCallback(async () => {
    if (!profileId) {
      setMessages([]);
      return;
    }
    try {
      const data = await fetchTeacherMessages(profileId);
      setMessages(data);
      await markTeacherMessagesRead(profileId);
      onRead?.();
    } catch {
      setMessages([]);
    }
  }, [onRead, profileId]);

  useEffect(() => {
    if (!storageKey) {
      setReadMessageIds([]);
      return;
    }
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) || "[]");
      setReadMessageIds(Array.isArray(saved) ? saved.map(Number).filter(Number.isFinite) : []);
    } catch {
      setReadMessageIds([]);
    }
  }, [storageKey]);

  useEffect(() => {
    void loadMessages();
    const handleFocus = () => void loadMessages();
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [loadMessages]);

  const visibleMessages = messages.filter((message) => !readMessageIds.includes(message.id));

  function handleRead(messageId: number) {
    const nextIds = Array.from(new Set([...readMessageIds, messageId]));
    setReadMessageIds(nextIds);
    if (storageKey) {
      window.localStorage.setItem(storageKey, JSON.stringify(nextIds));
    }
    onRead?.();
  }

  if (!profileId || visibleMessages.length === 0) {
    return null;
  }

  return (
    <div className="rounded-[2rem] border border-violet-100 bg-white/92 p-6 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm tracking-[0.25em] text-violet-600">教师反馈</p>
          <h3 className="mt-2 text-xl font-semibold text-slate-900">来自教师的学习提醒与审核意见</h3>
        </div>
        <span className="rounded-full bg-violet-50 px-3 py-1 text-xs text-violet-700">
          {visibleMessages.length} 条
        </span>
      </div>

      <div className="mt-5 space-y-3">
        {visibleMessages.slice(0, 4).map((message) => (
          <div key={message.id} className={`rounded-2xl border p-4 ${messageTone(message)}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs text-slate-600">
                  {messageTypeLabel(message)}
                </span>
                <p className="text-sm font-medium text-slate-900">{message.title}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">{formatTime(message.created_at)}</span>
                <button
                  className="rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-violet-700 transition hover:bg-violet-50"
                  onClick={() => handleRead(message.id)}
                  type="button"
                >
                  已读
                </button>
              </div>
            </div>
            <p className="mt-2 text-sm leading-7 text-slate-700">{message.content}</p>
            {message.resource_id ? (
              <Link
                className="mt-3 inline-flex text-sm font-medium text-violet-700 hover:underline"
                to={`/resources?resource_id=${message.resource_id}`}
              >
                查看相关资源 →
              </Link>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
