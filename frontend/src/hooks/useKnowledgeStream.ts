import { useCallback, useRef, useState } from "react";

import type { KnowledgeAnswer } from "../types";

const AUTH_STORAGE_KEY = "learning-auth-session";

type StreamProgress = {
  stage?: string;
  message?: string;
};

type RetrievalPayload = {
  count?: number;
  sources?: KnowledgeAnswer["sources"];
  evidence_map?: KnowledgeAnswer["evidence_map"];
  coverage_percent?: number;
};

export type KnowledgeStreamCallbacks = {
  onProgress?: (progress: StreamProgress) => void;
  onRetrieval?: (payload: RetrievalPayload) => void;
  onToken?: (content: string, accumulated: string) => void;
  onResult?: (answer: KnowledgeAnswer) => void;
  onError?: (message: string) => void;
  onDone?: () => void;
};

function readAuthToken() {
  if (typeof window === "undefined") {
    return null;
  }
  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as { token?: string };
    return parsed.token ?? null;
  } catch {
    return null;
  }
}

function resolveApiBase() {
  const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string> }).env;
  const origin =
    (typeof import.meta !== "undefined" && viteEnv?.VITE_API_BASE_URL
      ? String(viteEnv.VITE_API_BASE_URL)
      : typeof window !== "undefined"
        ? window.location.origin
        : "") || "";
  return origin ? `${origin.replace(/\/$/, "")}/api` : "/api";
}

export function useKnowledgeStream() {
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const cancelStream = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }, []);

  const askStream = useCallback(
    async (
      payload: { question: string; course_id?: number; limit?: number },
      callbacks: KnowledgeStreamCallbacks = {}
    ) => {
      cancelStream();
      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);

      let accumulated = "";

      try {
        const token = readAuthToken();
        const response = await fetch(`${resolveApiBase()}/knowledge/ask/stream`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          throw new Error(`知识问答流式请求失败（${response.status}）`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) {
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";

          for (const rawEvent of events) {
            const eventType = rawEvent
              .split("\n")
              .find((line) => line.startsWith("event:"))
              ?.replace("event:", "")
              .trim();
            const dataLine = rawEvent
              .split("\n")
              .find((line) => line.startsWith("data:"))
              ?.replace("data:", "")
              .trim();

            if (!eventType || !dataLine) {
              continue;
            }

            const parsed = JSON.parse(dataLine) as Record<string, unknown>;

            if (eventType === "progress") {
              callbacks.onProgress?.({
                stage: typeof parsed.stage === "string" ? parsed.stage : undefined,
                message: typeof parsed.message === "string" ? parsed.message : undefined,
              });
            }

            if (eventType === "retrieval") {
              callbacks.onRetrieval?.(parsed as RetrievalPayload);
            }

            if (eventType === "token" && typeof parsed.content === "string") {
              accumulated += parsed.content;
              callbacks.onToken?.(parsed.content, accumulated);
            }

            if (eventType === "result") {
              callbacks.onResult?.(parsed as KnowledgeAnswer);
            }

            if (eventType === "error" && typeof parsed.message === "string") {
              callbacks.onError?.(parsed.message);
            }

            if (eventType === "done") {
              callbacks.onDone?.();
            }
          }
        }
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        callbacks.onError?.(error instanceof Error ? error.message : "知识问答流式请求失败");
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setStreaming(false);
      }
    },
    [cancelStream]
  );

  return { streaming, askStream, cancelStream };
}
