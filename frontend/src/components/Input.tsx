import { InputHTMLAttributes, forwardRef, useId } from "react";

/**
 * 输入框组件
 * 支持 label、hint、error 状态
 * 遵循 Claude 设计系统规范
 */

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  /** 输入框标签 */
  label?: string;
  /** 提示文本 */
  hint?: string;
  /** 错误信息 */
  error?: string;
  /** 输入框尺寸 */
  inputSize?: "sm" | "md" | "lg";
  /** 是否必填 */
  required?: boolean;
  /** 左侧图标 */
  leftIcon?: React.ReactNode;
  /** 右侧图标/按钮 */
  rightIcon?: React.ReactNode;
};

const sizeClasses: Record<NonNullable<InputProps["inputSize"]>, string> = {
  sm: "form-input-sm",
  md: "",
  lg: "form-input-lg",
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      hint,
      error,
      inputSize = "md",
      required,
      leftIcon,
      rightIcon,
      className = "",
      id: externalId,
      disabled,
      ...rest
    },
    ref,
  ) => {
    const autoId = useId();
    const id = externalId ?? autoId;
    const hintId = hint ? `${id}-hint` : undefined;
    const errorId = error ? `${id}-error` : undefined;

    // 构建输入框类名
    const inputClasses = [
      "form-input",
      sizeClasses[inputSize],
      error ? "form-input-error" : "",
      leftIcon ? "form-input-has-left-icon" : "",
      rightIcon ? "form-input-has-right-icon" : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <div className="form-group">
        {/* 标签 */}
        {label && (
          <label
            htmlFor={id}
            className={`form-label ${required ? "form-label-required" : ""}`}
          >
            {label}
          </label>
        )}

        {/* 输入框容器（支持图标定位） */}
        <div className="form-input-wrapper">
          {leftIcon && (
            <span className="form-input-icon form-input-icon-left">
              {leftIcon}
            </span>
          )}

          <input
            ref={ref}
            id={id}
            className={inputClasses}
            disabled={disabled}
            aria-invalid={!!error}
            aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
            aria-required={required}
            {...rest}
          />

          {rightIcon && (
            <span className="form-input-icon form-input-icon-right">
              {rightIcon}
            </span>
          )}
        </div>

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

Input.displayName = "Input";
