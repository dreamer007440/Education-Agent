import { TextareaHTMLAttributes, forwardRef, useId } from "react";

/**
 * 文本域组件
 * 支持 label、hint、error 状态
 * 遵循 Claude 设计系统规范
 */

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  /** 文本域标签 */
  label?: string;
  /** 提示文本 */
  hint?: string;
  /** 错误信息 */
  error?: string;
  /** 是否必填 */
  required?: boolean;
  /** 是否显示字符计数 */
  showCount?: boolean;
};

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      label,
      hint,
      error,
      required,
      showCount = false,
      maxLength,
      className = "",
      id: externalId,
      disabled,
      value,
      ...rest
    },
    ref,
  ) => {
    const autoId = useId();
    const id = externalId ?? autoId;
    const hintId = hint ? `${id}-hint` : undefined;
    const errorId = error ? `${id}-error` : undefined;

    // 构建文本域类名
    const textareaClasses = [
      "form-input form-textarea",
      error ? "form-input-error" : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    // 计算当前字符数
    const currentLength = typeof value === "string" ? value.length : 0;

    return (
      <div className="form-group">
        {/* 标签行（标签 + 字符计数） */}
        {(label || showCount) && (
          <div className="form-label-row">
            {label && (
              <label
                htmlFor={id}
                className={`form-label ${required ? "form-label-required" : ""}`}
              >
                {label}
              </label>
            )}
            {showCount && maxLength && (
              <span className="form-count">
                {currentLength}/{maxLength}
              </span>
            )}
          </div>
        )}

        {/* 文本域 */}
        <textarea
          ref={ref}
          id={id}
          className={textareaClasses}
          disabled={disabled}
          maxLength={maxLength}
          value={value}
          aria-invalid={!!error}
          aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
          aria-required={required}
          {...rest}
        />

        {/* 提示文本 */}
        {hint && !error && (
          <p id={hintId} className="form-hint">
            {hint}
          </p>
        )}

        {/* 错误信息 */}
        {error && (
          <p id={errorId} className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  },
);

Textarea.displayName = "Textarea";
