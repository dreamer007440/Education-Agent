import { SelectHTMLAttributes, forwardRef, useId } from "react";

/**
 * 选择框组件
 * 支持 label、hint、error 状态
 * 遵循 Claude 设计系统规范
 */

export type SelectOption = {
  /** 选项值 */
  value: string;
  /** 选项显示文本 */
  label: string;
  /** 是否禁用该选项 */
  disabled?: boolean;
};

export type SelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "size"
> & {
  /** 选择框标签 */
  label?: string;
  /** 提示文本 */
  hint?: string;
  /** 错误信息 */
  error?: string;
  /** 选择框尺寸 */
  selectSize?: "sm" | "md" | "lg";
  /** 是否必填 */
  required?: boolean;
  /** 选项列表（便捷方式，与 children 二选一） */
  options?: SelectOption[];
  /** 占位文本 */
  placeholder?: string;
};

const sizeClasses: Record<NonNullable<SelectProps["selectSize"]>, string> = {
  sm: "form-input-sm",
  md: "",
  lg: "form-input-lg",
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      hint,
      error,
      selectSize = "md",
      required,
      options,
      placeholder,
      className = "",
      id: externalId,
      disabled,
      children,
      ...rest
    },
    ref,
  ) => {
    const autoId = useId();
    const id = externalId ?? autoId;
    const hintId = hint ? `${id}-hint` : undefined;
    const errorId = error ? `${id}-error` : undefined;

    // 构建选择框类名
    const selectClasses = [
      "form-input form-select",
      sizeClasses[selectSize],
      error ? "form-input-error" : "",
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

        {/* 选择框 */}
        <select
          ref={ref}
          id={id}
          className={selectClasses}
          disabled={disabled}
          aria-invalid={!!error}
          aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
          aria-required={required}
          {...rest}
        >
          {/* 占位选项 */}
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}

          {/* 通过 options 属性传入的选项 */}
          {options?.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}

          {/* 通过 children 传入的自定义选项 */}
          {children}
        </select>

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

Select.displayName = "Select";
