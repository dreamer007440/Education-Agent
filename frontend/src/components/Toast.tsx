import { useState, useCallback, useEffect, useRef, type ReactNode } from "react";

/**
 * 提示框组件
 * 支持多种类型、自动关闭、手动关闭
 * 遵循 Claude 设计系统规范
 */

export type ToastType = "success" | "error" | "warning" | "info";

export type ToastItem = {
  /** 唯一标识 */
  id: string;
  /** 提示类型 */
  type: ToastType;
  /** 提示文本 */
  message: ReactNode;
  /** 自动关闭延迟（毫秒），0 表示不自动关闭 */
  duration?: number;
};

export type ToastProps = {
  /** 提示列表 */
  toasts: ToastItem[];
  /** 关闭回调 */
  onClose: (id: string) => void;
  /** 显示位置 */
  position?: "top-right" | "top-left" | "bottom-right" | "bottom-left" | "top-center" | "bottom-center";
  /** 自定义类名 */
  className?: string;
};

const typeIcons: Record<ToastType, ReactNode> = {
  success: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  ),
  error: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9" y1="9" x2="15" y2="15" />
    </svg>
  ),
  warning: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
  info: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  ),
};

export function Toast({
  toasts,
  onClose,
  position = "top-right",
  className = "",
}: ToastProps) {
  if (toasts.length === 0) return null;

  const containerClasses = [
    "toast-container",
    `toast-${position}`,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={containerClasses} role="alert" aria-live="polite">
      {toasts.map((toast) => (
        <ToastMessage key={toast.id} toast={toast} onClose={onClose} />
      ))}
    </div>
  );
}

/**
 * 单条提示消息（内部组件）
 */
type ToastMessageProps = {
  toast: ToastItem;
  onClose: (id: string) => void;
};

function ToastMessage({ toast, onClose }: ToastMessageProps) {
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    // 入场动画
    requestAnimationFrame(() => setVisible(true));

    // 自动关闭
    const duration = toast.duration ?? 4000;
    if (duration > 0) {
      timerRef.current = setTimeout(() => {
        setVisible(false);
        setTimeout(() => onClose(toast.id), 200);
      }, duration);
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [toast.id, toast.duration, onClose]);

  const handleClose = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setVisible(false);
    setTimeout(() => onClose(toast.id), 200);
  }, [toast.id, onClose]);

  const toastClasses = [
    "toast",
    `toast-${toast.type}`,
    visible ? "toast-visible" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={toastClasses}>
      <span className="toast-icon">{typeIcons[toast.type]}</span>
      <span className="toast-message">{toast.message}</span>
      <button
        className="toast-close"
        onClick={handleClose}
        aria-label="关闭提示"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  );
}

/**
 * 生成唯一 ID
 */
let toastCounter = 0;
export function generateToastId(): string {
  return `toast-${++toastCounter}-${Date.now()}`;
}
